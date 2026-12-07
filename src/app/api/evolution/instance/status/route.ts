import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { getDefaultEvolutionConfig } from "@/lib/whatsapp/evolution-types";
import { normalizePhone } from "@/lib/utils";

export const dynamic = "force-dynamic";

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
 * GET /api/evolution/instance/status?businessId=...&refreshQr=1
 * Consulta connectionState en Evolution API, sincroniza qr_status y connected_phone en Supabase
 * y opcionalmente refresca el QR si aún está en estado "connecting".
 */
export async function GET(request: Request) {
  try {
    const { workspaceId, user } = await requireWorkspaceSession();
    const { searchParams } = new URL(request.url);
    const requestedBusinessId = searchParams.get("businessId");
    const refreshQr = searchParams.get("refreshQr") === "1";

    const targetWorkspaceId =
      requestedBusinessId && user.role === "SUPER_ADMIN" ? requestedBusinessId : workspaceId;

    const workspace = await prisma.workspace.findUnique({
      where: { id: targetWorkspaceId },
      select: {
        id: true,
        connectionType: true,
        evolutionServerUrl: true,
        evolutionApiKey: true,
        evolutionInstanceName: true,
        qrStatus: true,
        connectedPhone: true,
        whatsappConnected: true,
        dailyOutboundCount: true,
        lastMessageSentAt: true,
      },
    });

    if (!workspace) {
      return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 });
    }

    const defaults = getDefaultEvolutionConfig();
    const serverUrl = (workspace.evolutionServerUrl || defaults.serverUrl || "").replace(/\/+$/, "");
    const apiKey = workspace.evolutionApiKey || defaults.apiKey || "";
    const instanceName = workspace.evolutionInstanceName;
    const evolutionConfigured = Boolean(serverUrl && apiKey);

    if (!evolutionConfigured || !instanceName) {
      return NextResponse.json({
        configured: evolutionConfigured,
        connectionType: workspace.connectionType,
        instanceName: instanceName || null,
        qrStatus: workspace.qrStatus,
        connectedPhone: workspace.connectedPhone,
        qrCodeBase64: null,
        dailyOutboundCount: workspace.dailyOutboundCount,
      });
    }

    let qrStatus = workspace.qrStatus;
    let connectedPhone = workspace.connectedPhone;
    let qrCodeBase64: string | null = null;

    try {
      const stateRes = await fetch(
        `${serverUrl}/instance/connectionState/${encodeURIComponent(instanceName)}`,
        {
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(8000),
        }
      );

      if (stateRes.ok) {
        const stateData = (await stateRes.json().catch(() => ({}))) as {
          instance?: { state?: string };
          state?: string;
        };
        const rawState = (stateData.instance?.state || stateData.state || "").toLowerCase();

        if (rawState === "open") {
          qrStatus = "connected";
          // Consultar datos de la instancia para capturar el número vinculado si aún no lo tenemos
          if (!connectedPhone) {
            const infoRes = await fetch(
              `${serverUrl}/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`,
              {
                headers: { apikey: apiKey },
                signal: AbortSignal.timeout(6000),
              }
            ).catch(() => null);

            if (infoRes?.ok) {
              const infoData = (await infoRes.json().catch(() => [])) as Array<{
                ownerJid?: string;
                number?: string;
                instance?: { owner?: string };
              }>;
              const entry = Array.isArray(infoData) ? infoData[0] : null;
              const rawOwner = entry?.ownerJid || entry?.number || entry?.instance?.owner || "";
              const cleanPhone = normalizePhone(rawOwner.split("@")[0] || "");
              if (cleanPhone) connectedPhone = cleanPhone;
            }
          }
        } else if (rawState === "connecting") {
          qrStatus = "connecting";
        } else if (rawState === "close" || rawState === "closed") {
          qrStatus = "disconnected";
        }

        // Sincronizar cambios con Supabase si hubo actualización
        if (
          qrStatus !== workspace.qrStatus ||
          connectedPhone !== workspace.connectedPhone ||
          (qrStatus === "connected" && !workspace.whatsappConnected)
        ) {
          await prisma.workspace.update({
            where: { id: workspace.id },
            data: {
              qrStatus,
              connectedPhone,
              whatsappConnected: qrStatus === "connected",
              whatsappDisplayPhone: connectedPhone ? `+${connectedPhone}` : null,
            },
          });
        }
      }

      // Si aún está conectando y el frontend solicitó refrescar el QR
      if (refreshQr && qrStatus !== "connected") {
        const qrRes = await fetch(
          `${serverUrl}/instance/connect/${encodeURIComponent(instanceName)}`,
          {
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (qrRes.ok) {
          const qrData = (await qrRes.json().catch(() => ({}))) as Record<string, unknown>;
          qrCodeBase64 = extractQrBase64(qrData);
        }
      }
    } catch {
      // Si el nodo Evolution tarda en responder, devolvemos el último estado persistido en Supabase
    }

    return NextResponse.json({
      configured: evolutionConfigured,
      connectionType: workspace.connectionType,
      instanceName,
      qrStatus,
      connectedPhone,
      qrCodeBase64,
      dailyOutboundCount: workspace.dailyOutboundCount,
    });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
