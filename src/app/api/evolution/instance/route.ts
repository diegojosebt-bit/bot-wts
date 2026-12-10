import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import {
  buildEvolutionInstanceName,
  getDefaultEvolutionConfig,
} from "@/lib/whatsapp/evolution-types";

export const dynamic = "force-dynamic";

function resolveWebhookUrl(request: Request): string {
  const explicitWebhook = process.env.EVOLUTION_WEBHOOK_URL?.trim();
  if (explicitWebhook) {
    const normalized = explicitWebhook.startsWith("http")
      ? explicitWebhook
      : `https://${explicitWebhook}`;
    const clean = normalized.replace(/\/+$/, "");
    return clean.endsWith("/api/webhooks/evolution")
      ? clean
      : `${clean}/api/webhooks/evolution`;
  }

  const rawBase =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    request.headers.get("origin") ||
    "https://tuappideal.store";
  const normalized = rawBase.startsWith("http") ? rawBase : `https://${rawBase}`;
  return `${normalized.replace(/\/+$/, "")}/api/webhooks/evolution`;
}

function extractQrBase64(payload: Record<string, unknown>): string | null {
  const direct = payload.base64;
  if (typeof direct === "string" && direct.length > 30) {
    return direct.startsWith("data:image") ? direct : `data:image/png;base64,${direct}`;
  }
  const qrcodeObj = payload.qrcode as Record<string, unknown> | undefined;
  if (qrcodeObj && typeof qrcodeObj.base64 === "string" && qrcodeObj.base64.length > 30) {
    return qrcodeObj.base64.startsWith("data:image")
      ? qrcodeObj.base64
      : `data:image/png;base64,${qrcodeObj.base64}`;
  }
  return null;
}

/**
 * POST /api/evolution/instance
 * Crea una instancia aislada en Evolution API v2 (WHATSAPP-BAILEYS),
 * configura el webhook y devuelve el código QR en Base64.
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
    const webhookUrl = resolveWebhookUrl(request);
    const webhookSecret = process.env.EVOLUTION_WEBHOOK_SECRET?.trim() || "";

    // Payload estricto compatible con Evolution API v2.3.8 (sin claves extra que disparen 400)
    const webhookConfig = {
      enabled: true,
      url: webhookUrl,
      webhookByEvents: false,
      webhookBase64: false,
      ...(webhookSecret ? { headers: { "x-evolution-webhook-secret": webhookSecret } } : {}),
      events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE", "QRCODE_UPDATED"],
    };

    // 1. Intentar crear instancia nueva en Evolution API v2 (sin binarios Base64 en webhooks)
    const createRes = await fetch(`${serverUrl}/instance/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: apiKey,
      },
      body: JSON.stringify({
        instanceName,
        qrcode: true,
        integration: "WHATSAPP-BAILEYS",
        rejectCall: true,
        groupsIgnore: true,
        alwaysOnline: false,
        readMessages: false,
        readStatus: false,
        syncFullHistory: false,
        webhook: webhookConfig,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const createData = (await createRes.json().catch(() => ({}))) as Record<string, unknown>;
    let qrCodeBase64 = extractQrBase64(createData);
    let pairingCode = typeof createData.pairingCode === "string" ? createData.pairingCode : null;

    // Si la instancia ya existía en el nodo Evolution, pedimos un QR fresco y reforzamos el webhook
    if (!createRes.ok || !qrCodeBase64) {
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
        qrCodeBase64 = extractQrBase64(connectData) || qrCodeBase64;
        if (typeof connectData.pairingCode === "string") {
          pairingCode = connectData.pairingCode;
        }
      } else if (!createRes.ok) {
        const errMsg =
          (typeof createData.message === "string" && createData.message) ||
          (typeof createData.error === "string" && createData.error) ||
          `Error creando instancia en Evolution API (${createRes.status})`;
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

    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        connectionType: "evolution_qr",
        evolutionServerUrl: serverUrl,
        evolutionApiKey: apiKey,
        evolutionInstanceName: instanceName,
        qrStatus: "connecting",
      },
    });

    return NextResponse.json({
      ok: true,
      instanceName,
      qrStatus: "connecting",
      qrCodeBase64,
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
 * Desconecta (logout) y elimina limpiamente la instancia en Evolution API.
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
