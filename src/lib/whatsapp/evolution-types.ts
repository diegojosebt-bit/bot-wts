import { normalizePhone } from "@/lib/utils";

export type WhatsAppConnectionType = "meta_cloud" | "evolution_qr";
export type EvolutionQrStatus = "disconnected" | "connecting" | "connected" | "banned_risk";

export interface EvolutionInstanceRecord {
  id: string;
  connectionType: string;
  evolutionServerUrl: string | null;
  evolutionApiKey: string | null;
  evolutionInstanceName: string | null;
  qrStatus: string;
  connectedPhone: string | null;
  connectedProfileName: string | null;
  lastMessageSentAt: Date | null;
  dailyOutboundCount: number;
  dailyOutboundResetAt: Date | null;
}

export interface EvolutionInboundMessageBody {
  conversation?: string;
  extendedTextMessage?: { text?: string };
  imageMessage?: { caption?: string };
  videoMessage?: { caption?: string };
  audioMessage?: Record<string, unknown>;
  documentMessage?: { caption?: string; fileName?: string };
  // Envoltorios de Evolution API v2.3.8 / Baileys (mensajes temporales y viewOnce)
  ephemeralMessage?: { message?: EvolutionInboundMessageBody };
  viewOnceMessage?: { message?: EvolutionInboundMessageBody };
  viewOnceMessageV2?: { message?: EvolutionInboundMessageBody };
  // Tipos de ruido / sincronización interna de Baileys que deben descartarse antes de BD
  stickerMessage?: Record<string, unknown>;
  reactionMessage?: Record<string, unknown>;
  protocolMessage?: Record<string, unknown>;
  senderKeyDistributionMessage?: Record<string, unknown>;
  pollCreationMessage?: Record<string, unknown>;
  locationMessage?: Record<string, unknown>;
  liveLocationMessage?: Record<string, unknown>;
  contactMessage?: Record<string, unknown>;
  contactsArrayMessage?: Record<string, unknown>;
}

export interface EvolutionMessageKey {
  remoteJid?: string;
  remoteJidAlt?: string;
  fromMe?: boolean;
  id?: string;
  participant?: string;
}

export interface EvolutionWebhookPayload {
  event?: string;
  instance?: string;
  server_url?: string;
  apikey?: string;
  data?: {
    state?: string;
    statusReason?: number;
    wuid?: string;
    ownerJid?: string;
    number?: string;
    profileName?: string;
    instance?:
      | string
      | {
          wuid?: string;
          owner?: string;
          ownerJid?: string;
          profileName?: string;
          state?: string;
        };
    qrcode?: {
      base64?: string;
      code?: string;
      pairingCode?: string;
    };
    key?: EvolutionMessageKey;
    pushName?: string;
    messageTimestamp?: number | string;
    messageType?: string;
    message?: EvolutionInboundMessageBody;
  };
}

/**
 * Desenvuelve recursivamente envoltorios de mensajes temporales o de una sola vista
 * (ephemeralMessage, viewOnceMessage, viewOnceMessageV2) usados en Evolution v2.3.8 / Baileys.
 */
export function unwrapEvolutionMessage(
  msg?: EvolutionInboundMessageBody | null,
  depth = 0
): EvolutionInboundMessageBody | null {
  if (!msg || typeof msg !== "object" || depth > 4) return msg ?? null;
  if (msg.ephemeralMessage?.message) {
    return unwrapEvolutionMessage(msg.ephemeralMessage.message, depth + 1);
  }
  if (msg.viewOnceMessage?.message) {
    return unwrapEvolutionMessage(msg.viewOnceMessage.message, depth + 1);
  }
  if (msg.viewOnceMessageV2?.message) {
    return unwrapEvolutionMessage(msg.viewOnceMessageV2.message, depth + 1);
  }
  return msg;
}

/**
 * Resuelve el número telefónico real y el JID de respuesta.
 * En Evolution v2.3.8, si remoteJid termina en "@lid", prioriza remoteJidAlt (o participant)
 * para obtener el teléfono real conservando el JID original si hace falta responderle.
 */
export function resolveEvolutionSender(
  key?: EvolutionMessageKey | null
): { rawPhone: string; replyTarget: string; isLid: boolean } {
  const remoteJid = (key?.remoteJid || "").trim();
  const remoteJidAlt = (key?.remoteJidAlt || "").trim();
  const participant = (key?.participant || "").trim();
  const isLid = remoteJid.endsWith("@lid");

  if (isLid) {
    const altCandidate =
      remoteJidAlt && !remoteJidAlt.endsWith("@lid") && !remoteJidAlt.endsWith("@g.us")
        ? remoteJidAlt
        : participant && !participant.endsWith("@lid") && !participant.endsWith("@g.us")
          ? participant
          : "";

    if (altCandidate) {
      const rawPhone = altCandidate.split("@")[0] || "";
      return { rawPhone, replyTarget: rawPhone, isLid: true };
    }

    // Sin teléfono alternativo disponible: conservar el JID original @lid para responder
    const lidDigits = remoteJid.split("@")[0] || "";
    return { rawPhone: lidDigits, replyTarget: remoteJid, isLid: true };
  }

  const rawPhone = remoteJid.split("@")[0] || "";
  return { rawPhone, replyTarget: rawPhone, isLid: false };
}

/**
 * Extrae texto real o tipo de media soportada tras desenvolver ephemeralMessage / viewOnceMessage.
 * Ignora explícitamente eventos internos de sincronización de Baileys y ruido
 * (protocolMessage, senderKeyDistributionMessage, stickerMessage, reactionMessage, etc.).
 */
export function extractEvolutionMessageContent(
  rawMsg?: EvolutionInboundMessageBody | null
): { text: string; mediaType: string | null; ignoredReason?: string } {
  const msg = unwrapEvolutionMessage(rawMsg);
  if (!msg || typeof msg !== "object") {
    return { text: "", mediaType: null, ignoredReason: "empty_message" };
  }

  // Salvaguarda anti-ruido y anti-sincronización interna de Baileys
  if (
    msg.protocolMessage ||
    msg.senderKeyDistributionMessage ||
    msg.reactionMessage ||
    msg.stickerMessage ||
    msg.pollCreationMessage ||
    msg.locationMessage ||
    msg.liveLocationMessage ||
    msg.contactMessage ||
    msg.contactsArrayMessage
  ) {
    const hasExplicitText =
      (typeof msg.conversation === "string" && msg.conversation.trim().length > 0) ||
      Boolean(msg.extendedTextMessage?.text?.trim());
    if (!hasExplicitText) {
      return { text: "", mediaType: null, ignoredReason: "unsupported_or_protocol_event" };
    }
  }

  if (typeof msg.conversation === "string" && msg.conversation.trim()) {
    return { text: msg.conversation.trim(), mediaType: null };
  }
  if (msg.extendedTextMessage?.text?.trim()) {
    return { text: msg.extendedTextMessage.text.trim(), mediaType: null };
  }
  if (msg.audioMessage) {
    return { text: "[Mensaje de voz recibido]", mediaType: "AUDIO" };
  }
  if (msg.imageMessage) {
    return {
      text: msg.imageMessage.caption?.trim() || "[Imagen recibida]",
      mediaType: "IMAGE",
    };
  }
  if (msg.videoMessage) {
    return {
      text: msg.videoMessage.caption?.trim() || "[Vídeo recibido]",
      mediaType: "VIDEO",
    };
  }
  if (msg.documentMessage) {
    return {
      text:
        msg.documentMessage.caption?.trim() ||
        `[Documento: ${msg.documentMessage.fileName || "archivo"}]`,
      mediaType: "DOCUMENT",
    };
  }

  return { text: "", mediaType: null, ignoredReason: "empty_message" };
}

export function buildEvolutionInstanceName(workspaceId: string): string {
  const clean = workspaceId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `botwts_${clean}`;
}

export function getDefaultEvolutionConfig(): {
  serverUrl: string | null;
  apiKey: string | null;
} {
  const serverUrl = process.env.DEFAULT_EVOLUTION_SERVER_URL?.trim().replace(/\/+$/, "") || null;
  const apiKey = process.env.DEFAULT_EVOLUTION_API_KEY?.trim() || null;
  return { serverUrl, apiKey };
}

/**
 * Extrae el número telefónico real desde un JID o wuid de WhatsApp/Baileys
 * (ej. "584121234567:42@s.whatsapp.net" -> "584121234567").
 */
export function extractPhoneFromJid(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const beforeAt = trimmed.split("@")[0] || "";
  const beforeColon = beforeAt.split(":")[0] || "";
  const normalized = normalizePhone(beforeColon);
  return normalized && normalized.length >= 7 ? normalized : null;
}

/**
 * Normaliza un QR en Base64 asegurando exactamente un prefijo `data:image/png;base64,`
 * (evita prefijos duplicados como `data:image/png;base64,data:image/png;base64,...`).
 */
export function normalizeQrBase64(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Eliminar cualquier repetición del prefijo data:image/...;base64,
  const stripped = trimmed.replace(/^(?:data:image\/[a-zA-Z0-9.+-]+;base64,\s*)+/i, "").trim();
  if (stripped.length < 30) return null;

  const mimeMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  const mime = mimeMatch ? mimeMatch[1] : "image/png";
  return `data:${mime};base64,${stripped}`;
}

/**
 * Extrae el QR en Base64 (sanitizado), el string `code` crudo y `pairingCode`
 * desde respuestas de `/instance/create` o `/instance/connect/{instance}`.
 */
export function extractEvolutionQr(payload: Record<string, unknown>): {
  qrCodeBase64: string | null;
  qrCode: string | null;
  pairingCode: string | null;
} {
  const qrcodeObj =
    payload.qrcode && typeof payload.qrcode === "object"
      ? (payload.qrcode as Record<string, unknown>)
      : undefined;

  const qrCodeBase64 =
    normalizeQrBase64(payload.base64) || normalizeQrBase64(qrcodeObj?.base64) || null;

  const rawCodeCandidate =
    typeof payload.code === "string" && payload.code.trim().length > 10
      ? payload.code.trim()
      : typeof qrcodeObj?.code === "string" && qrcodeObj.code.trim().length > 10
        ? qrcodeObj.code.trim()
        : null;

  const pairingCode =
    typeof payload.pairingCode === "string" && payload.pairingCode.trim()
      ? payload.pairingCode.trim()
      : typeof qrcodeObj?.pairingCode === "string" && qrcodeObj.pairingCode.trim()
        ? qrcodeObj.pairingCode.trim()
        : null;

  return { qrCodeBase64, qrCode: rawCodeCandidate, pairingCode };
}

/**
 * Construye el `src` seguro para renderizar el QR en `<img>`:
 * - Si hay `qrCodeBase64`, lo normaliza sin duplicar el prefijo `data:image/png;base64,`.
 * - Si viene vacío y existe el string `qrCode` crudo, aplica `encodeURIComponent()`
 *   para que caracteres como `+`, `/`, `=` o `,` no corten el código QR.
 */
export function buildQrImageSrc(
  qrCodeBase64?: string | null,
  qrCode?: string | null
): string | null {
  const normalizedBase64 = normalizeQrBase64(qrCodeBase64);
  if (normalizedBase64) return normalizedBase64;
  if (typeof qrCode === "string" && qrCode.trim().length > 10) {
    return `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=10&data=${encodeURIComponent(
      qrCode.trim()
    )}`;
  }
  return null;
}

export function resolveEvolutionWebhookUrl(request?: Request): string {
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
    request?.headers.get("origin") ||
    "https://tuappideal.store";
  const normalized = rawBase.startsWith("http") ? rawBase : `https://${rawBase}`;
  return `${normalized.replace(/\/+$/, "")}/api/webhooks/evolution`;
}

export function buildEvolutionWebhookConfig(webhookUrl: string, webhookSecret?: string) {
  const secret = (webhookSecret ?? process.env.EVOLUTION_WEBHOOK_SECRET ?? "").trim();
  return {
    enabled: true,
    url: webhookUrl,
    webhookByEvents: false,
    webhookBase64: false,
    ...(secret ? { headers: { "x-evolution-webhook-secret": secret } } : {}),
    events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE", "QRCODE_UPDATED"],
  };
}

export interface EvolutionInstanceDetails {
  phone: string | null;
  profileName: string | null;
  state: string | null;
  notFound: boolean;
}

/**
 * Consulta `/instance/fetchInstances?instanceName=...` para obtener el número real
 * (`ownerJid` / `wuid` / `number`) y `profileName` actuales de la instancia.
 */
export async function fetchEvolutionInstanceDetails(
  serverUrl: string,
  apiKey: string,
  instanceName: string
): Promise<EvolutionInstanceDetails> {
  try {
    const res = await fetch(
      `${serverUrl.replace(/\/+$/, "")}/instance/fetchInstances?instanceName=${encodeURIComponent(
        instanceName
      )}`,
      {
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(6000),
      }
    );

    if (res.status === 404) {
      return { phone: null, profileName: null, state: null, notFound: true };
    }
    if (!res.ok) {
      return { phone: null, profileName: null, state: null, notFound: false };
    }

    const raw = (await res.json().catch(() => [])) as unknown;
    const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
    const entry = list.find((item) => {
      if (!item || typeof item !== "object") return false;
      const rec = item as Record<string, unknown>;
      const nested =
        rec.instance && typeof rec.instance === "object"
          ? (rec.instance as Record<string, unknown>)
          : undefined;
      const name = (rec.name || rec.instanceName || nested?.instanceName || "") as string;
      return !name || name === instanceName;
    }) as Record<string, unknown> | undefined;

    if (!entry) {
      return { phone: null, profileName: null, state: null, notFound: list.length === 0 };
    }

    const nested =
      entry.instance && typeof entry.instance === "object"
        ? (entry.instance as Record<string, unknown>)
        : undefined;

    const rawOwner =
      entry.ownerJid ||
      entry.wuid ||
      entry.number ||
      nested?.ownerJid ||
      nested?.wuid ||
      nested?.owner ||
      "";
    const phone = extractPhoneFromJid(rawOwner);

    const rawProfile = entry.profileName || nested?.profileName;
    const profileName =
      typeof rawProfile === "string" && rawProfile.trim().length > 0 ? rawProfile.trim() : null;

    const rawState = entry.connectionStatus || entry.state || nested?.state || nested?.status;
    const state = typeof rawState === "string" ? rawState.toLowerCase() : null;

    return { phone, profileName, state, notFound: false };
  } catch {
    return { phone: null, profileName: null, state: null, notFound: false };
  }
}

/**
 * Crea una instancia en Evolution API v2 con la configuración anti-baneo y webhook estándar.
 */
export async function createEvolutionInstanceOnServer(params: {
  serverUrl: string;
  apiKey: string;
  instanceName: string;
  webhookUrl: string;
  webhookSecret?: string;
}): Promise<{
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
  qrCodeBase64: string | null;
  qrCode: string | null;
  pairingCode: string | null;
}> {
  const cleanUrl = params.serverUrl.replace(/\/+$/, "");
  const webhookConfig = buildEvolutionWebhookConfig(params.webhookUrl, params.webhookSecret);

  const res = await fetch(`${cleanUrl}/instance/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: params.apiKey,
    },
    body: JSON.stringify({
      instanceName: params.instanceName,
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

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const extracted = extractEvolutionQr(data);

  return {
    ok: res.ok,
    status: res.status,
    data,
    ...extracted,
  };
}
