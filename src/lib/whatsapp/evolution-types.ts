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
    qrcode?: {
      base64?: string;
      code?: string;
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
