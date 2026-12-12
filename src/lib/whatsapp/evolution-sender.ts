import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/utils";
import { getDefaultEvolutionConfig } from "./evolution-types";

const REACTIVE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 horas
const MIN_INTERVAL_BETWEEN_MESSAGES_MS = 3000; // 1 mensaje cada 3 segundos por instancia
const DEFAULT_DAILY_OUTBOUND_LIMIT = Number(process.env.EVOLUTION_DAILY_LIMIT || 600);
const NATURAL_SPLIT_THRESHOLD = 450;
const INTER_CHUNK_PAUSE_MS = 1500;

const BLOCKED_SHORT_URL_REGEX =
  /https?:\/\/(?:www\.)?(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|shorturl\.at|rebrand\.ly|is\.gd|cutt\.ly|rb\.gy)\/[^\s)]+/gi;

export interface EvolutionSendResult {
  sent: boolean;
  waMessageId?: string;
  waMessageIds?: string[];
  sentAt?: Date;
  chunksSent?: number;
  blockedReason?:
    | "NOT_CONFIGURED"
    | "NOT_CONNECTED"
    | "REACTIVE_WINDOW_24H"
    | "DAILY_LIMIT_REACHED"
    | "RATE_LIMITED"
    | "BLOCKED_URL"
    | "UPSTREAM_ERROR";
  error?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calcula un retardo dinámico humano aleatorio proporcional al largo del mensaje (entre 1.5 s y 4.0 s).
 */
export function calculateTypingDelayMs(text: string): number {
  const len = text.trim().length;
  const baseMs = 1500 + Math.min(2000, Math.round(len * 6.5));
  const jitterMs = Math.floor(Math.random() * 500);
  return Math.max(1500, Math.min(4000, baseMs + jitterMs));
}

/**
 * Detecta enlaces acortados sospechosos (bit.ly, tinyurl, etc.) prohibidos por políticas anti-baneo.
 */
export function containsBlockedShortUrl(text: string): boolean {
  BLOCKED_SHORT_URL_REGEX.lastIndex = 0;
  return BLOCKED_SHORT_URL_REGEX.test(text);
}

/**
 * Elimina URLs acortadas sospechosas antes de enviar respuestas automáticas.
 */
export function sanitizeAntiBanText(text: string): string {
  BLOCKED_SHORT_URL_REGEX.lastIndex = 0;
  return text.replace(BLOCKED_SHORT_URL_REGEX, "[enlace removido por seguridad]").trim();
}

/**
 * Fragmenta naturalmente textos > 450 caracteres por párrafos en un máximo de 2 mensajes cortos.
 */
export function splitIntoNaturalChunks(
  text: string,
  maxChars = NATURAL_SPLIT_THRESHOLD
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length >= 2) {
    let first = "";
    let splitIdx = 0;
    for (let i = 0; i < paragraphs.length; i++) {
      const candidate = first ? `${first}\n\n${paragraphs[i]}` : paragraphs[i];
      if (candidate.length <= maxChars || i === 0) {
        first = candidate;
        splitIdx = i + 1;
      } else {
        break;
      }
    }
    const second = paragraphs.slice(splitIdx).join("\n\n").trim();
    return second ? [first, second] : [first];
  }

  // Fallback por salto de línea simple o fin de oración
  const cutArea = cleaned.slice(0, maxChars);
  const lastBreak = Math.max(
    cutArea.lastIndexOf("\n"),
    cutArea.lastIndexOf(". "),
    cutArea.lastIndexOf("? "),
    cutArea.lastIndexOf("! ")
  );
  const splitAt = lastBreak > 120 ? lastBreak + 1 : maxChars;
  const part1 = cleaned.slice(0, splitAt).trim();
  const part2 = cleaned.slice(splitAt).trim();
  return part2 ? [part1, part2] : [part1];
}

function isSameUtcDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/**
 * Verifica que el cliente haya enviado un mensaje entrante en las últimas 24 horas (atención 100% reactiva).
 */
export async function hasInboundWithin24h(
  workspaceId: string,
  phone: string
): Promise<boolean> {
  const isLid = phone.endsWith("@lid");
  const normalized = normalizePhone(phone);
  const since = new Date(Date.now() - REACTIVE_WINDOW_MS);

  const recentInbound = await prisma.message.findFirst({
    where: {
      workspaceId,
      direction: "INBOUND",
      createdAt: { gte: since },
      conversation: {
        OR: [
          ...(isLid ? [{ whatsappWaId: phone }] : []),
          { whatsappWaId: normalized },
          { whatsappWaId: `${normalized}@s.whatsapp.net` },
          { contact: { phone: normalized } },
        ],
      },
    },
    select: { id: true },
  });

  return Boolean(recentInbound);
}

/**
 * Verifica si el contacto tiene al menos una cita CONFIRMED o PENDING en el negocio
 * para autorizar explícitamente el envío de recordatorios automáticos fuera de la ventana de 24h.
 */
export async function hasActiveAppointmentForContact(
  workspaceId: string,
  phone: string
): Promise<boolean> {
  const normalized = normalizePhone(phone);
  if (!normalized) return false;

  const activeAppt = await prisma.appointment.findFirst({
    where: {
      workspaceId,
      status: { in: ["CONFIRMED", "PENDING"] },
      contact: { phone: normalized },
    },
    select: { id: true },
  });

  return Boolean(activeAppt);
}

async function markEvolutionMessageAsRead(params: {
  serverUrl: string;
  apiKey: string;
  instanceName: string;
  remoteJid: string;
  messageId: string;
}): Promise<void> {
  try {
    await fetch(
      `${params.serverUrl}/chat/markMessageAsRead/${encodeURIComponent(params.instanceName)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: params.apiKey,
        },
        body: JSON.stringify({
          readMessages: [
            {
              remoteJid: params.remoteJid,
              fromMe: false,
              id: params.messageId,
            },
          ],
        }),
        signal: AbortSignal.timeout(3000),
      }
    );
  } catch {
    // No fatal: cualquier fallo se ignora silenciosamente para no interrumpir el envío del texto
  }
}

async function sendPresenceComposing(params: {
  serverUrl: string;
  apiKey: string;
  instanceName: string;
  phone: string;
  delayMs: number;
}): Promise<void> {
  try {
    await fetch(
      `${params.serverUrl}/chat/sendPresence/${encodeURIComponent(params.instanceName)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: params.apiKey,
        },
        body: JSON.stringify({
          number: params.phone,
          presence: "composing",
          delay: params.delayMs,
        }),
        signal: AbortSignal.timeout(4000),
      }
    );
  } catch {
    // No fatal: si el nodo no soporta sendPresence, continuamos respetando el retardo humano
  }
}

/**
 * Envío seguro centralizado vía Evolution API v2 con todas las protecciones anti-baneo:
 * 1) Ventana reactiva de 24h (prohíbe frío / spam masivo).
 * 2) Rate-limit de 1 msg / 3s por instancia + tope diario configurable (default 600/día).
 * 3) Simulación de escritura humana (composing + 2.0s–4.5s).
 * 4) Fragmentación natural en máx. 2 mensajes si supera 450 caracteres (1.5s pausa).
 * 5) Sanitización de URLs acortadas sospechosas (bit.ly, tinyurl, etc.).
 */
export async function sendEvolutionSafeText(params: {
  workspaceId: string;
  to: string;
  text: string;
  skipTypingDelay?: boolean;
  bypassReactiveWindowForSelfTest?: boolean;
  allowAppointmentReminder?: boolean;
  readReceipt?: {
    messageId?: string | null;
    remoteJid?: string | null;
  };
}): Promise<EvolutionSendResult> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: params.workspaceId },
    select: {
      id: true,
      active: true,
      connectionType: true,
      evolutionServerUrl: true,
      evolutionApiKey: true,
      evolutionInstanceName: true,
      qrStatus: true,
      lastMessageSentAt: true,
      dailyOutboundCount: true,
      dailyOutboundResetAt: true,
    },
  });

  const defaults = getDefaultEvolutionConfig();
  const serverUrl = (workspace?.evolutionServerUrl || defaults.serverUrl || "").replace(/\/+$/, "");
  const apiKey = workspace?.evolutionApiKey || defaults.apiKey || "";
  const instanceName = workspace?.evolutionInstanceName || "";

  if (!workspace || !workspace.active || !serverUrl || !apiKey || !instanceName) {
    return {
      sent: false,
      blockedReason: "NOT_CONFIGURED",
      error: "Instancia Evolution API no configurada para este negocio.",
    };
  }

  if (workspace.qrStatus !== "connected") {
    return {
      sent: false,
      blockedReason: "NOT_CONNECTED",
      error: "WhatsApp QR no está conectado. Escanea el código QR primero.",
    };
  }

  const isLidTarget = params.to.trim().endsWith("@lid");
  const normalizedPhone = normalizePhone(params.to);
  const targetNumber = isLidTarget ? params.to.trim() : normalizedPhone;
  if (!normalizedPhone) {
    return {
      sent: false,
      blockedReason: "UPSTREAM_ERROR",
      error: "Número de destino inválido.",
    };
  }

  // 1. Solo atención reactiva (Ventana de 24 horas), con excepción explícita para recordatorios de citas activas
  if (!params.bypassReactiveWindowForSelfTest) {
    const canReply = await hasInboundWithin24h(workspace.id, targetNumber);
    if (!canReply) {
      const reminderAllowed = params.allowAppointmentReminder
        ? await hasActiveAppointmentForContact(workspace.id, targetNumber)
        : false;
      if (!reminderAllowed) {
        return {
          sent: false,
          blockedReason: "REACTIVE_WINDOW_24H",
          error:
            "Bloqueado por seguridad anti-baneo: solo se permiten respuestas a clientes que escribieron en las últimas 24 horas.",
        };
      }
    }
  }

  // 2. Rate limiting por instancia (tope diario + mínimo 3 segundos entre envíos)
  const now = new Date();
  const shouldResetDaily =
    !workspace.dailyOutboundResetAt || !isSameUtcDay(workspace.dailyOutboundResetAt, now);
  const currentDailyCount = shouldResetDaily ? 0 : workspace.dailyOutboundCount;

  if (currentDailyCount >= DEFAULT_DAILY_OUTBOUND_LIMIT) {
    return {
      sent: false,
      blockedReason: "DAILY_LIMIT_REACHED",
      error: `Límite diario de seguridad alcanzado (${DEFAULT_DAILY_OUTBOUND_LIMIT} mensajes/día) para proteger tu número de WhatsApp.`,
    };
  }

  if (workspace.lastMessageSentAt) {
    const elapsedMs = now.getTime() - workspace.lastMessageSentAt.getTime();
    if (elapsedMs < MIN_INTERVAL_BETWEEN_MESSAGES_MS) {
      await sleep(MIN_INTERVAL_BETWEEN_MESSAGES_MS - elapsedMs);
    }
  }

  // 3. Sanitización de enlaces acortados sospechosos
  const safeText = sanitizeAntiBanText(params.text);
  if (!safeText) {
    return {
      sent: false,
      blockedReason: "BLOCKED_URL",
      error: "El mensaje quedó vacío tras el filtro de seguridad.",
    };
  }

  // 4. Fragmentación natural (máx. 2 bloques si > 450 caracteres)
  const chunks = splitIntoNaturalChunks(safeText, NATURAL_SPLIT_THRESHOLD);
  const waMessageIds: string[] = [];
  let lastWaMessageId: string | undefined;

  // 4b. Marcar último mensaje entrante como leído (doble check azul natural antes de "escribiendo...")
  let readMessageId = params.readReceipt?.messageId?.trim() || "";
  let readRemoteJid = params.readReceipt?.remoteJid?.trim() || "";
  if (!readMessageId) {
    try {
      const latestInbound = await prisma.message.findFirst({
        where: {
          workspaceId: workspace.id,
          direction: "INBOUND",
          waMessageId: { not: null },
          conversation: {
            OR: [
              ...(isLidTarget ? [{ whatsappWaId: targetNumber }] : []),
              { whatsappWaId: normalizedPhone },
              { whatsappWaId: `${normalizedPhone}@s.whatsapp.net` },
              { contact: { phone: normalizedPhone } },
            ],
          },
        },
        select: { waMessageId: true },
        orderBy: { createdAt: "desc" },
      });
      const rawStoredId = latestInbound?.waMessageId || "";
      const prefix = `evo_${instanceName}_`;
      if (rawStoredId.startsWith(prefix)) {
        readMessageId = rawStoredId.slice(prefix.length);
      } else if (rawStoredId && !rawStoredId.startsWith("wamid.")) {
        readMessageId = rawStoredId;
      }
    } catch {
      // Silencioso
    }
  }
  if (!readRemoteJid && readMessageId) {
    readRemoteJid = targetNumber.includes("@")
      ? targetNumber
      : `${targetNumber}@s.whatsapp.net`;
  }
  if (readMessageId && readRemoteJid) {
    await markEvolutionMessageAsRead({
      serverUrl,
      apiKey,
      instanceName,
      remoteJid: readRemoteJid,
      messageId: readMessageId,
    });
  }

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const delayMs = params.skipTypingDelay ? 0 : calculateTypingDelayMs(chunk);

    // 5. Presencia humana "composing" + pausa proporcional
    if (delayMs > 0) {
      await sendPresenceComposing({
        serverUrl,
        apiKey,
        instanceName,
        phone: targetNumber,
        delayMs,
      });
      await sleep(delayMs);
    }

    try {
      const res = await fetch(
        `${serverUrl}/message/sendText/${encodeURIComponent(instanceName)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: apiKey,
          },
          body: JSON.stringify({
            number: targetNumber,
            text: chunk,
            linkPreview: false,
          }),
          signal: AbortSignal.timeout(12000),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        key?: { id?: string };
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        return {
          sent: false,
          blockedReason: "UPSTREAM_ERROR",
          error: data.message || data.error || `Error Evolution API (${res.status})`,
        };
      }

      if (data.key?.id) {
        lastWaMessageId = data.key.id;
        waMessageIds.push(data.key.id);
      }

      if (i < chunks.length - 1) {
        await sleep(INTER_CHUNK_PAUSE_MS);
      }
    } catch (err) {
      return {
        sent: false,
        waMessageId: lastWaMessageId,
        waMessageIds,
        blockedReason: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? err.message
            : "Error de conexión enviando mensaje vía Evolution API",
      };
    }
  }

  // Actualizar métricas de rate-limit en Supabase y registrar timestamp real de fin de envío
  const sentAt = new Date();
  await prisma.workspace
    .update({
      where: { id: workspace.id },
      data: {
        lastMessageSentAt: sentAt,
        dailyOutboundCount: shouldResetDaily ? chunks.length : { increment: chunks.length },
        dailyOutboundResetAt: shouldResetDaily ? now : workspace.dailyOutboundResetAt,
      },
    })
    .catch(() => {});

  return {
    sent: true,
    waMessageId: lastWaMessageId,
    waMessageIds,
    sentAt,
    chunksSent: chunks.length,
  };
}
