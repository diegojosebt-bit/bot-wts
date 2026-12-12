import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/utils";
import { sendEvolutionSafeText } from "./evolution-sender";

const META_GRAPH_VERSION = "v21.0";
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export interface MetaVerifyResult {
  valid: boolean;
  displayPhoneNumber?: string;
  verifiedName?: string;
  error?: string;
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appSecret) {
    // Allow local/dev testing when META_APP_SECRET is not configured yet
    return true;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const receivedHex = signatureHeader.slice("sha256=".length);
  const expectedHex = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const a = Buffer.from(receivedHex, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function verifyMetaCredentials(
  phoneNumberId: string,
  accessToken: string
): Promise<MetaVerifyResult> {
  try {
    const url = `${META_GRAPH_BASE}/${encodeURIComponent(phoneNumberId.trim())}?fields=display_phone_number,verified_name,quality_rating`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken.trim()}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    const data = (await res.json()) as {
      display_phone_number?: string;
      verified_name?: string;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        valid: false,
        error: data.error?.message || `Error HTTP ${res.status} al verificar con Meta`,
      };
    }

    return {
      valid: true,
      displayPhoneNumber: data.display_phone_number || phoneNumberId,
      verifiedName: data.verified_name,
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "No se pudo conectar con Graph API de Meta",
    };
  }
}

export async function sendCloudApiText(params: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  text: string;
}): Promise<{ sent: boolean; waMessageId?: string; error?: string }> {
  try {
    const url = `${META_GRAPH_BASE}/${encodeURIComponent(params.phoneNumberId)}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizePhone(params.to),
        type: "text",
        text: {
          preview_url: false,
          body: params.text,
        },
      }),
      signal: AbortSignal.timeout(12000),
    });

    const data = (await res.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        sent: false,
        error: data.error?.message || `Error Meta Cloud API (${res.status})`,
      };
    }

    return {
      sent: true,
      waMessageId: data.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Error de red enviando por Meta Cloud API",
    };
  }
}

export async function markCloudApiMessageAsRead(params: {
  phoneNumberId: string;
  accessToken: string;
  messageId: string;
}) {
  try {
    const url = `${META_GRAPH_BASE}/${encodeURIComponent(params.phoneNumberId)}/messages`;
    await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: params.messageId,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Non-fatal
  }
}

export async function sendWorkspaceWhatsAppText(
  workspaceId: string,
  to: string,
  text: string,
  options?: {
    bypassReactiveWindowForSelfTest?: boolean;
    allowAppointmentReminder?: boolean;
    readReceipt?: { messageId?: string | null; remoteJid?: string | null };
  }
): Promise<{
  sent: boolean;
  waMessageId?: string;
  waMessageIds?: string[];
  sentAt?: Date;
  error?: string;
}> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      connectionType: true,
      whatsappConnected: true,
      qrStatus: true,
      evolutionInstanceName: true,
      metaPhoneNumberId: true,
      metaAccessToken: true,
    },
  });

  if (!workspace) {
    return { sent: false, error: "Espacio de negocio no encontrado" };
  }

  // Enrutamiento automático a Evolution API v2 (Código QR) con protecciones anti-baneo
  if (
    workspace.connectionType === "evolution_qr" &&
    workspace.evolutionInstanceName &&
    workspace.qrStatus === "connected"
  ) {
    const evoResult = await sendEvolutionSafeText({
      workspaceId,
      to,
      text,
      bypassReactiveWindowForSelfTest: options?.bypassReactiveWindowForSelfTest,
      allowAppointmentReminder: options?.allowAppointmentReminder,
      readReceipt: options?.readReceipt,
    });
    return {
      sent: evoResult.sent,
      waMessageId: evoResult.waMessageId,
      waMessageIds: evoResult.waMessageIds,
      sentAt: evoResult.sentAt,
      error: evoResult.error,
    };
  }

  // Respaldo / modo oficial Meta Cloud API
  if (
    !workspace.whatsappConnected ||
    !workspace.metaPhoneNumberId ||
    !workspace.metaAccessToken
  ) {
    return { sent: false, error: "WhatsApp no está conectado en este espacio" };
  }

  const metaRes = await sendCloudApiText({
    phoneNumberId: workspace.metaPhoneNumberId,
    accessToken: workspace.metaAccessToken,
    to,
    text,
  });
  return {
    ...metaRes,
    waMessageIds: metaRes.waMessageId ? [metaRes.waMessageId] : [],
    sentAt: metaRes.sent ? new Date() : undefined,
  };
}
