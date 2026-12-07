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
    key?: {
      remoteJid?: string;
      fromMe?: boolean;
      id?: string;
      participant?: string;
    };
    pushName?: string;
    messageTimestamp?: number | string;
    messageType?: string;
    message?: {
      conversation?: string;
      extendedTextMessage?: { text?: string };
      imageMessage?: { caption?: string };
      videoMessage?: { caption?: string };
      audioMessage?: Record<string, unknown>;
      documentMessage?: { caption?: string; fileName?: string };
    };
  };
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
