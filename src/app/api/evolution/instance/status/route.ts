import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { enforceTrialPhoneProtection } from "@/lib/web-hub";
import {
  buildEvolutionInstanceName,
  createEvolutionInstanceOnServer,
  extractEvolutionQr,
  fetchEvolutionInstanceDetails,
  getDefaultEvolutionConfig,
  resolveEvolutionWebhookUrl,
} from "@/lib/whatsapp/evolution-types";

export const dynamic = "force-dynamic";

/**
 * GET /api/evolution/instance/status?businessId=...&refreshQr=1
 * Consulta connectionState en Evolution API, sincroniza qr_status, connected_phone y connected_profile_name
 * en Supabase, recrea automáticamente la instancia si fue borrada manualmente (404) al conectar,
 * y refresca el QR (/instance/connect/{instance}) cuando refreshQr=1.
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
        connectedProfileName: true,
        whatsappConnected: true,
        whatsappDisplayPhone: true,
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
    const instanceName = workspace.evolutionInstanceName || buildEvolutionInstanceName(workspace.id);
    const evolutionConfigured = Boolean(serverUrl && apiKey);

    if (!evolutionConfigured || !workspace.evolutionInstanceName) {
      return NextResponse.json({
        configured: evolutionConfigured,
        connectionType: workspace.connectionType,
        instanceName: workspace.evolutionInstanceName || null,
        qrStatus: workspace.qrStatus,
        connectedPhone: workspace.connectedPhone,
        connectedProfileName: workspace.connectedProfileName,
        qrCodeBase64: null,
        qrCode: null,
        dailyOutboundCount: workspace.dailyOutboundCount,
      });
    }

    let qrStatus = workspace.qrStatus;
    let connectedPhone = workspace.connectedPhone;
    let connectedProfileName = workspace.connectedProfileName;
    let qrCodeBase64: string | null = null;
    let qrCode: string | null = null;
    let recreatedNow = false;

    const recreateDeletedInstance = async () => {
      const webhookUrl = resolveEvolutionWebhookUrl(request);
      const webhookSecret = process.env.EVOLUTION_WEBHOOK_SECRET?.trim() || "";
      const created = await createEvolutionInstanceOnServer({
        serverUrl,
        apiKey,
        instanceName,
        webhookUrl,
        webhookSecret,
      });
      recreatedNow = true;
      qrStatus = "connecting";
      connectedPhone = null;
      connectedProfileName = null;
      if (created.ok) {
        qrCodeBase64 = created.qrCodeBase64;
        qrCode = created.qrCode;
      }
    };

    try {
      const stateRes = await fetch(
        `${serverUrl}/instance/connectionState/${encodeURIComponent(instanceName)}`,
        {
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(8000),
        }
      );

      if (stateRes.status === 404) {
        // La instancia fue borrada manualmente en Evolution API
        if (refreshQr) {
          await recreateDeletedInstance();
        } else {
          qrStatus = "disconnected";
          connectedPhone = null;
          connectedProfileName = null;
        }
      } else if (stateRes.ok) {
        const stateData = (await stateRes.json().catch(() => ({}))) as {
          instance?: { state?: string };
          state?: string;
        };
        const rawState = (stateData.instance?.state || stateData.state || "").toLowerCase();

        if (rawState === "open") {
          qrStatus = "connected";
          // Consultar siempre el ownerJid/wuid y profileName reales para detectar cambios de número
          const details = await fetchEvolutionInstanceDetails(serverUrl, apiKey, instanceName);
          if (details.phone) {
            connectedPhone = details.phone;
          }
          if (details.profileName !== null) {
            connectedProfileName = details.profileName;
          } else if (details.phone && details.phone !== workspace.connectedPhone) {
            // Cambió el número y no trajo profileName: limpiar el nombre del número anterior
            connectedProfileName = null;
          }

          // Validación anti-abuso de prueba gratis por número de WhatsApp
          if (connectedPhone) {
            const trialCheck = await enforceTrialPhoneProtection(workspace.id, connectedPhone);
            if (!trialCheck.allowed) {
              return NextResponse.json({
                configured: evolutionConfigured,
                connectionType: workspace.connectionType,
                instanceName,
                connected: false,
                qrStatus: "disconnected",
                connectedPhone: null,
                connectedProfileName: null,
                qrCodeBase64: null,
                qrCode: null,
                dailyOutboundCount: workspace.dailyOutboundCount,
                code: trialCheck.code,
                error: trialCheck.message,
              });
            }
          }
        } else if (rawState === "connecting") {
          qrStatus = "connecting";
        } else if (
          rawState === "close" ||
          rawState === "closed" ||
          rawState === "disconnected" ||
          rawState === "logout"
        ) {
          qrStatus = "disconnected";
          connectedPhone = null;
          connectedProfileName = null;
        }
      }

      // Si el frontend solicitó refrescar/obtener el QR y todavía no está conectado
      if (refreshQr && qrStatus !== "connected" && !qrCodeBase64 && !qrCode) {
        const qrRes = await fetch(
          `${serverUrl}/instance/connect/${encodeURIComponent(instanceName)}`,
          {
            headers: { apikey: apiKey },
            signal: AbortSignal.timeout(10000),
          }
        );

        if (qrRes.status === 404 && !recreatedNow) {
          await recreateDeletedInstance();
        } else if (qrRes.ok) {
          const qrData = (await qrRes.json().catch(() => ({}))) as Record<string, unknown>;
          const extracted = extractEvolutionQr(qrData);
          qrCodeBase64 = extracted.qrCodeBase64;
          qrCode = extracted.qrCode;
        }
      }

      // Sincronizar cambios con Supabase (sobrescribiendo número, profileName y estado)
      const nextWhatsappConnected = qrStatus === "connected";
      const nextDisplayPhone = nextWhatsappConnected && connectedPhone ? `+${connectedPhone}` : null;
      const nextPhone = nextWhatsappConnected ? connectedPhone : null;
      const nextProfileName = nextWhatsappConnected ? connectedProfileName : null;

      if (
        qrStatus !== workspace.qrStatus ||
        nextPhone !== workspace.connectedPhone ||
        nextProfileName !== workspace.connectedProfileName ||
        nextWhatsappConnected !== workspace.whatsappConnected ||
        nextDisplayPhone !== workspace.whatsappDisplayPhone
      ) {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: {
            qrStatus,
            connectedPhone: nextPhone,
            connectedProfileName: nextProfileName,
            whatsappConnected: nextWhatsappConnected,
            whatsappDisplayPhone: nextDisplayPhone,
          },
        });
      }

      connectedPhone = nextPhone;
      connectedProfileName = nextProfileName;
    } catch {
      // Si el nodo Evolution tarda en responder, devolvemos el último estado persistido en Supabase
    }

    return NextResponse.json({
      configured: evolutionConfigured,
      connectionType: workspace.connectionType,
      instanceName,
      qrStatus,
      connectedPhone,
      connectedProfileName,
      qrCodeBase64,
      qrCode,
      dailyOutboundCount: workspace.dailyOutboundCount,
    });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
