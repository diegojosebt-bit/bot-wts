import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import {
  buildEvolutionInstanceName,
  buildEvolutionWebhookConfig,
  createEvolutionInstanceOnServer,
  extractEvolutionQr,
  getDefaultEvolutionConfig,
  resolveEvolutionWebhookUrl,
} from "@/lib/whatsapp/evolution-types";

export const dynamic = "force-dynamic";

/**
 * POST /api/evolution/instance
 * Crea (o recrea si fue eliminada) una instancia aislada en Evolution API v2 (WHATSAPP-BAILEYS),
 * configura el webhook, limpia cualquier dato de número previo y devuelve el QR (base64 y/o code).
 */
export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = (await request.json().catch(() => ({}))) as {
      serverUrl?: string;
      apiKey?: string;
    };

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        evolutionServerUrl: true,
        evolutionApiKey: true,
        evolutionInstanceName: true,
      },
    });
    if (!workspace) {
      return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 });
    }

    const defaults = getDefaultEvolutionConfig();
    const serverUrl = (
      body.serverUrl?.trim() ||
      workspace.evolutionServerUrl ||
      defaults.serverUrl ||
      ""
    ).replace(/\/+$/, "");
    const apiKey = body.apiKey?.trim() || workspace.evolutionApiKey || defaults.apiKey || "";

    if (!serverUrl || !apiKey) {
      return NextResponse.json(
        {
          error:
            "El servidor Evolution API no está configurado todavía. Define DEFAULT_EVOLUTION_SERVER_URL y DEFAULT_EVOLUTION_API_KEY en el entorno.",
        },
        { status: 503 }
      );
    }

    const instanceName = workspace.evolutionInstanceName || buildEvolutionInstanceName(workspaceId);
    const webhookUrl = resolveEvolutionWebhookUrl(request);
    const webhookSecret = process.env.EVOLUTION_WEBHOOK_SECRET?.trim() || "";
    const webhookConfig = buildEvolutionWebhookConfig(webhookUrl, webhookSecret);

    // 1. Intentar crear instancia nueva en Evolution API v2 (sin binarios Base64 en webhooks)
    let createResult = await createEvolutionInstanceOnServer({
      serverUrl,
      apiKey,
      instanceName,
      webhookUrl,
      webhookSecret,
    });

    let qrCodeBase64 = createResult.qrCodeBase64;
    let qrCode = createResult.qrCode;
    let pairingCode = createResult.pairingCode;

    // 2. Si la instancia ya existía o no devolvió QR en el primer segundo, consultar /instance/connect
    if (!createResult.ok || (!qrCodeBase64 && !qrCode)) {
      const connectRes = await fetch(
        `${serverUrl}/instance/connect/${encodeURIComponent(instanceName)}`,
        {
          method: "GET",
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(12000),
        }
      );

      if (connectRes.ok) {
        const connectData = (await connectRes.json().catch(() => ({}))) as Record<string, unknown>;
        const extracted = extractEvolutionQr(connectData);
        qrCodeBase64 = extracted.qrCodeBase64 || qrCodeBase64;
        qrCode = extracted.qrCode || qrCode;
        pairingCode = extracted.pairingCode || pairingCode;
      } else if (connectRes.status === 404) {
        // La instancia fue borrada manualmente en Evolution API: recrearla automáticamente
        createResult = await createEvolutionInstanceOnServer({
          serverUrl,
          apiKey,
          instanceName,
          webhookUrl,
          webhookSecret,
        });
        qrCodeBase64 = createResult.qrCodeBase64 || qrCodeBase64;
        qrCode = createResult.qrCode || qrCode;
        pairingCode = createResult.pairingCode || pairingCode;

        if (!createResult.ok) {
          const errMsg =
            (typeof createResult.data.message === "string" && createResult.data.message) ||
            (typeof createResult.data.error === "string" && createResult.data.error) ||
            `Error recreando instancia en Evolution API (${createResult.status})`;
          return NextResponse.json({ error: errMsg }, { status: 502 });
        }
      } else if (!createResult.ok) {
        const errMsg =
          (typeof createResult.data.message === "string" && createResult.data.message) ||
          (typeof createResult.data.error === "string" && createResult.data.error) ||
          `Error creando instancia en Evolution API (${createResult.status})`;
        return NextResponse.json({ error: errMsg }, { status: 502 });
      }

      // Asegurar webhook actualizado en la instancia existente y loguear si falla
      try {
        const setRes = await fetch(`${serverUrl}/webhook/set/${encodeURIComponent(instanceName)}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: apiKey,
          },
          body: JSON.stringify({ webhook: webhookConfig }),
          signal: AbortSignal.timeout(8000),
        });
        if (!setRes.ok) {
          const errBody = await setRes.text().catch(() => "");
          console.error(
            `[Evolution] Error configurando webhook en ${instanceName} (HTTP ${setRes.status}):`,
            errBody.slice(0, 500)
          );
        }
      } catch (err) {
        console.error(`[Evolution] Error de red configurando webhook en ${instanceName}:`, err);
      }
    }

    // Limpiar cualquier dato residual de un número anterior al iniciar nueva vinculación
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        connectionType: "evolution_qr",
        evolutionServerUrl: serverUrl,
        evolutionApiKey: apiKey,
        evolutionInstanceName: instanceName,
        qrStatus: "connecting",
        whatsappConnected: false,
        connectedPhone: null,
        connectedProfileName: null,
        whatsappDisplayPhone: null,
      },
    });

    return NextResponse.json({
      ok: true,
      instanceName,
      qrStatus: "connecting",
      qrCodeBase64,
      qrCode,
      pairingCode,
      webhookUrl,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "NO_WORKSPACE")) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    console.error("Evolution create instance error:", error);
    return NextResponse.json(
      { error: "No se pudo generar el código QR en el servidor de WhatsApp" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/evolution/instance?businessId=...
 * Desconecta (logout) y elimina limpiamente la instancia en Evolution API,
 * borrando cualquier dato del número anterior en la base de datos.
 */
export async function DELETE(request: Request) {
  try {
    const { workspaceId, user } = await requireWorkspaceAdmin();
    const { searchParams } = new URL(request.url);
    const requestedBusinessId = searchParams.get("businessId");
    const targetWorkspaceId =
      requestedBusinessId && user.role === "SUPER_ADMIN" ? requestedBusinessId : workspaceId;

    const workspace = await prisma.workspace.findUnique({
      where: { id: targetWorkspaceId },
      select: {
        id: true,
        evolutionServerUrl: true,
        evolutionApiKey: true,
        evolutionInstanceName: true,
      },
    });

    if (!workspace) {
      return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 });
    }

    const defaults = getDefaultEvolutionConfig();
    const serverUrl = (workspace.evolutionServerUrl || defaults.serverUrl || "").replace(/\/+$/, "");
    const apiKey = workspace.evolutionApiKey || defaults.apiKey || "";
    const instanceName = workspace.evolutionInstanceName;

    if (serverUrl && apiKey && instanceName) {
      // 1. Logout limpio de WhatsApp Web
      await fetch(`${serverUrl}/instance/logout/${encodeURIComponent(instanceName)}`, {
        method: "DELETE",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(8000),
      }).catch(() => {});

      // 2. Eliminar instancia del nodo Evolution para liberar memoria RAM
      await fetch(`${serverUrl}/instance/delete/${encodeURIComponent(instanceName)}`, {
        method: "DELETE",
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(8000),
      }).catch(() => {});
    }

    await prisma.workspace.update({
      where: { id: targetWorkspaceId },
      data: {
        qrStatus: "disconnected",
        connectedPhone: null,
        connectedProfileName: null,
        whatsappConnected: false,
        whatsappDisplayPhone: null,
      },
    });

    return NextResponse.json({ ok: true, qrStatus: "disconnected" });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json({ error: "Error al desconectar WhatsApp" }, { status: 500 });
  }
}
