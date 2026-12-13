import crypto from "crypto";
import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { processInboundWebhookForAi } from "@/lib/ai-engine";
import { checkRateLimit } from "@/lib/rate-limit";
import { normalizePhone } from "@/lib/utils";
import { enforceTrialPhoneProtection } from "@/lib/web-hub";
import {
  extractEvolutionMessageContent,
  extractPhoneFromJid,
  fetchEvolutionInstanceDetails,
  getDefaultEvolutionConfig,
  resolveEvolutionSender,
  type EvolutionWebhookPayload,
} from "@/lib/whatsapp/evolution-types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGE_AGE_SECONDS = 60;
const ABSURD_PAST_SECONDS = 24 * 60 * 60; // 24 horas respecto al último evento de Evolution
const DEBOUNCE_WINDOW_MS = 3500; // Agrupa ráfagas de mensajes consecutivos en 3.5 s
const BOT_ECHO_GRACE_MS = 15000; // Ventana de 15 s tras lastBotReplyAt para reconocer eco del bot (composing + chunks)
const CONTACT_MAX_MSGS_PER_MINUTE = 8;

// Último timestamp recibido por Evolution para cada instancia (evita falsos stale_message por reloj local desfasado)
const latestInstanceTimestampSec = new Map<string, number>();

const ALLOWED_EVENTS = new Set([
  "MESSAGES_UPSERT",
  "CONNECTION_UPDATE",
  "QRCODE_UPDATED",
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function verifyEvolutionWebhookSecret(request: Request, bodyApiKey?: string): boolean {
  const expected = process.env.EVOLUTION_WEBHOOK_SECRET?.trim();
  if (!expected) {
    return process.env.NODE_ENV !== "production";
  }

  const { searchParams } = new URL(request.url);
  const candidates = [
    request.headers.get("x-evolution-webhook-secret"),
    request.headers.get("x-webhook-secret"),
    request.headers.get("apikey"),
    searchParams.get("secret"),
    bodyApiKey,
  ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);

  const expectedBuf = Buffer.from(expected, "utf8");
  return candidates.some((candidate) => {
    const buf = Buffer.from(candidate.trim(), "utf8");
    return buf.length === expectedBuf.length && crypto.timingSafeEqual(buf, expectedBuf);
  });
}

/**
 * POST /api/webhooks/evolution
 * Webhook multi-tenant blindado para Evolution API v2:
 * - Filtrado temprano PRE-BD (0 queries para ruido, grupos, estados, stickers, reacciones y eventos internos).
 * - Human Handover seguro en fromMe:true con salvaguarda de contenido real + eco del bot (lastBotReplyAt <= 4s).
 * - Rate Limit por contacto (máx. 8 mensajes/min).
 * - Debounce serverless-safe (3.5 s) usando debounceToken en PostgreSQL + next/server after().
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as EvolutionWebhookPayload | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 });
    }

    if (!verifyEvolutionWebhookSecret(request, body.apikey)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const instanceName = body.instance?.trim();
    const eventName = (body.event || "").toUpperCase().replace(/\./g, "_");

    // 1. FILTRADO TEMPRANO PRE-BD (0 consultas a Supabase para eventos no permitidos)
    if (!instanceName || !ALLOWED_EVENTS.has(eventName)) {
      return NextResponse.json({ received: true, ignored: "event_filtered" });
    }

    // Pre-validación completa de MESSAGES_UPSERT ANTES de consultar la base de datos
    let extractedContent: { text: string; mediaType: string | null } | null = null;
    let isFromMe = false;
    let remoteJid = "";
    let phone = "";
    let replyTarget = "";
    let rawKeyId = "";

    if (eventName === "MESSAGES_UPSERT") {
      const data = body.data;
      const key = data?.key;
      remoteJid = key?.remoteJid || "";
      isFromMe = key?.fromMe === true;
      rawKeyId = key?.id || "";

      // Descartar grupos, estados y broadcasts antes de tocar BD
      if (
        !key ||
        !remoteJid ||
        remoteJid.endsWith("@g.us") ||
        remoteJid === "status@broadcast" ||
        remoteJid.endsWith("@broadcast")
      ) {
        return NextResponse.json({ received: true, ignored: "anti_ban_filter" });
      }

      // Validación inteligente de timestamp basada en el reloj de Evolution (inmune a reloj de PC local desfasado):
      // Solo descarta si el mensaje es >60s (o >24h) más antiguo que el último evento recibido en esa instancia.
      const rawTs = Number(data?.messageTimestamp || 0);
      if (rawTs > 0) {
        const tsSeconds = rawTs > 1_000_000_000_000 ? Math.floor(rawTs / 1000) : rawTs;
        const latestTs = latestInstanceTimestampSec.get(instanceName);
        if (latestTs !== undefined) {
          const lagFromLatest = latestTs - tsSeconds;
          if (lagFromLatest > MAX_MESSAGE_AGE_SECONDS || lagFromLatest > ABSURD_PAST_SECONDS) {
            return NextResponse.json({ received: true, ignored: "stale_message" });
          }
          if (tsSeconds > latestTs) {
            latestInstanceTimestampSec.set(instanceName, tsSeconds);
          }
        } else {
          latestInstanceTimestampSec.set(instanceName, tsSeconds);
        }
      }

      // Salvaguarda #1: desenvolver ephemeralMessage / viewOnceMessage y descartar stickers, reacciones,
      // protocolMessage, senderKeyDistributionMessage y mensajes vacíos antes de tocar BD
      const parsedMsg = extractEvolutionMessageContent(data?.message);
      if (!parsedMsg.text) {
        return NextResponse.json({
          received: true,
          ignored: parsedMsg.ignoredReason || "empty_message",
        });
      }

      // Soporte completo para @lid en Evolution v2.3.8: extrae teléfono real de remoteJidAlt/participant
      const resolvedSender = resolveEvolutionSender(key);
      phone = normalizePhone(resolvedSender.rawPhone);
      replyTarget = resolvedSender.isLid && resolvedSender.replyTarget.endsWith("@lid")
        ? resolvedSender.replyTarget
        : phone;

      if (!phone) {
        return NextResponse.json({ received: true, ignored: "invalid_phone" });
      }

      extractedContent = { text: parsedMsg.text, mediaType: parsedMsg.mediaType };
    }

    // 2. Aislamiento total: identificar el negocio exacto por evolution_instance_name
    const workspace = await prisma.workspace.findUnique({
      where: { evolutionInstanceName: instanceName },
      select: {
        id: true,
        active: true,
        planExpiresAt: true,
        qrStatus: true,
        connectedPhone: true,
        connectedProfileName: true,
        evolutionServerUrl: true,
        evolutionApiKey: true,
        aiConfig: {
          select: {
            enabled: true,
            humanHandoverMinutes: true,
          },
        },
      },
    });

    if (!workspace || !workspace.active) {
      return NextResponse.json({ received: true });
    }

    // 3. Evento CONNECTION_UPDATE
    if (eventName === "CONNECTION_UPDATE") {
      const state = (body.data?.state || "").toLowerCase();
      if (state === "open") {
        const nestedInst =
          body.data?.instance && typeof body.data.instance === "object"
            ? body.data.instance
            : undefined;

        let resolvedPhone = extractPhoneFromJid(
          body.data?.ownerJid ||
            body.data?.wuid ||
            body.data?.number ||
            nestedInst?.ownerJid ||
            nestedInst?.wuid ||
            nestedInst?.owner ||
            ""
        );

        const rawProfile = body.data?.profileName || nestedInst?.profileName;
        let resolvedProfileName =
          typeof rawProfile === "string" && rawProfile.trim().length > 0
            ? rawProfile.trim()
            : null;

        // Si el evento no incluyó ownerJid/wuid o profileName, consultar /instance/fetchInstances
        if (!resolvedPhone || !resolvedProfileName) {
          const defaults = getDefaultEvolutionConfig();
          const serverUrl = (
            body.server_url?.trim() ||
            workspace.evolutionServerUrl ||
            defaults.serverUrl ||
            ""
          ).replace(/\/+$/, "");
          const apiKey = workspace.evolutionApiKey || defaults.apiKey || "";

          if (serverUrl && apiKey) {
            const details = await fetchEvolutionInstanceDetails(serverUrl, apiKey, instanceName);
            if (!resolvedPhone && details.phone) {
              resolvedPhone = details.phone;
            }
            if (!resolvedProfileName && details.profileName) {
              resolvedProfileName = details.profileName;
            }
          }
        }

        // Validación anti-abuso de prueba gratis por número de WhatsApp antes de marcar como conectado
        if (resolvedPhone) {
          const trialCheck = await enforceTrialPhoneProtection(workspace.id, resolvedPhone);
          if (!trialCheck.allowed) {
            return NextResponse.json({
              received: true,
              blocked: trialCheck.code,
              error: trialCheck.message,
            });
          }
        }

        // Sobrescribir siempre número real, profileName y estado (limpiando cualquier dato del número anterior)
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: {
            connectionType: "evolution_qr",
            qrStatus: "connected",
            whatsappConnected: true,
            connectedPhone: resolvedPhone,
            connectedProfileName: resolvedProfileName,
            whatsappDisplayPhone: resolvedPhone ? `+${resolvedPhone}` : null,
          },
        });
      } else if (
        state === "close" ||
        state === "closed" ||
        state === "disconnected" ||
        state === "logout"
      ) {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: {
            qrStatus: "disconnected",
            whatsappConnected: false,
            connectedPhone: null,
            connectedProfileName: null,
            whatsappDisplayPhone: null,
          },
        });
      } else if (state === "connecting") {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: {
            qrStatus: "connecting",
            whatsappConnected: false,
          },
        });
      }
      return NextResponse.json({ received: true });
    }

    // 4. Evento QRCODE_UPDATED
    if (eventName === "QRCODE_UPDATED") {
      if (workspace.qrStatus !== "connected") {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: { qrStatus: "connecting" },
        });
      }
      return NextResponse.json({ received: true });
    }

    // 5. Evento MESSAGES_UPSERT (ya pre-validado)
    if (!extractedContent) {
      return NextResponse.json({ received: true });
    }

    const { text: textContent, mediaType } = extractedContent;
    const wamid = rawKeyId ? `evo_${instanceName}_${rawKeyId}` : undefined;

    // Deduplicación por wamid (también captura ecos exactos de mensajes ya guardados por el bot)
    if (wamid || rawKeyId) {
      const existing = await prisma.message.findFirst({
        where: {
          workspaceId: workspace.id,
          OR: [
            ...(wamid ? [{ waMessageId: wamid }] : []),
            ...(rawKeyId ? [{ waMessageId: rawKeyId }] : []),
          ],
        },
        select: { id: true },
      });
      if (existing) {
        return NextResponse.json({ received: true, deduplicated: true });
      }
    }

    // 5A. HUMAN HANDOVER desde el WhatsApp del dueño (fromMe === true)
    if (isFromMe) {
      const contact = await prisma.contact.findUnique({
        where: { workspaceId_phone: { workspaceId: workspace.id, phone } },
        select: { id: true },
      });
      if (!contact) {
        return NextResponse.json({ received: true, ignored: "from_me_unknown_contact" });
      }

      const conversation = await prisma.conversation.findFirst({
        where: { workspaceId: workspace.id, contactId: contact.id },
        select: { id: true, lastBotReplyAt: true, firstResponseAt: true },
      });
      if (!conversation) {
        return NextResponse.json({ received: true, ignored: "from_me_no_conversation" });
      }

      // Salvaguarda #2A: verificar contra TODOS los waMessageIds recientes del bot en la conversación
      if (rawKeyId || wamid) {
        const recentBotMessages = await prisma.message.findMany({
          where: {
            workspaceId: workspace.id,
            conversationId: conversation.id,
            senderType: "AI",
            waMessageId: { not: null },
          },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { waMessageId: true },
        });
        const knownBotIds = new Set<string>();
        for (const bm of recentBotMessages) {
          if (!bm.waMessageId) continue;
          for (const part of bm.waMessageId.split(",")) {
            const clean = part.trim();
            if (clean) knownBotIds.add(clean);
          }
        }
        if ((rawKeyId && knownBotIds.has(rawKeyId)) || (wamid && knownBotIds.has(wamid))) {
          return NextResponse.json({ received: true, ignored: "bot_echo_wamid_match" });
        }
      }

      // Salvaguarda #2B: si lastBotReplyAt ocurrió en los últimos 15 segundos, es eco del propio bot
      const now = new Date();
      if (
        conversation.lastBotReplyAt &&
        now.getTime() - conversation.lastBotReplyAt.getTime() <= BOT_ECHO_GRACE_MS
      ) {
        return NextResponse.json({ received: true, ignored: "bot_echo_grace_window" });
      }

      // Intervención humana real del dueño desde WhatsApp -> silenciar IA por X minutos
      const handoverMinutes = workspace.aiConfig?.humanHandoverMinutes ?? 30;
      const aiPausedUntil =
        handoverMinutes > 0 ? new Date(now.getTime() + handoverMinutes * 60_000) : null;

      await Promise.all([
        prisma.message.create({
          data: {
            workspaceId: workspace.id,
            conversationId: conversation.id,
            waMessageId: wamid ?? null,
            direction: "OUTBOUND",
            senderType: "EMPLOYEE",
            content: textContent,
            mediaType,
            status: "SENT",
          },
        }),
        prisma.conversation.update({
          where: { id: conversation.id },
          data: {
            ...(aiPausedUntil ? { aiPausedUntil } : {}),
            debounceToken: null,
            firstResponseAt: conversation.firstResponseAt ?? now,
            lastMessageAt: now,
            lastMessagePreview: textContent.slice(0, 140),
          },
        }),
      ]);

      return NextResponse.json({ received: true, humanHandoverActivated: Boolean(aiPausedUntil) });
    }

    // 5B. Mensaje entrante de CLIENTE (fromMe === false)
    const pushName = body.data?.pushName?.trim() || `Cliente ${phone.slice(-4)}`;

    let contact = await prisma.contact.findUnique({
      where: { workspaceId_phone: { workspaceId: workspace.id, phone } },
    });

    let isNewContact = false;
    if (!contact) {
      isNewContact = true;
      contact = await prisma.contact.create({
        data: {
          workspaceId: workspace.id,
          name: pushName,
          phone,
          tagsJson: JSON.stringify(["WhatsApp"]),
        },
      });
    }

    if (isNewContact) {
      await prisma.lead.create({
        data: {
          workspaceId: workspace.id,
          contactId: contact.id,
          stage: "NEW",
          serviceInterest: textContent.slice(0, 120),
          lastActivityAt: new Date(),
        },
      });
    }

    const now = new Date();
    const myDebounceToken = crypto.randomUUID();
    let conversation = await prisma.conversation.findFirst({
      where: { workspaceId: workspace.id, contactId: contact.id },
    });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          workspaceId: workspace.id,
          contactId: contact.id,
          whatsappWaId: replyTarget || phone,
          status: "OPEN",
          aiEnabled: true,
          debounceToken: myDebounceToken,
          unreadCount: 1,
          firstInboundAt: now,
          lastMessageAt: now,
          lastMessagePreview: textContent.slice(0, 140),
        },
      });
    } else {
      conversation = await prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          whatsappWaId: replyTarget || phone,
          status: "OPEN",
          debounceToken: myDebounceToken,
          unreadCount: { increment: 1 },
          firstInboundAt: conversation.firstInboundAt ?? now,
          lastMessageAt: now,
          lastMessagePreview: textContent.slice(0, 140),
        },
      });
    }

    await prisma.message.create({
      data: {
        workspaceId: workspace.id,
        conversationId: conversation.id,
        waMessageId: wamid ?? null,
        direction: "INBOUND",
        senderType: "CUSTOMER",
        content: textContent,
        mediaType,
        status: "DELIVERED",
      },
    });

    // Verificar vigencia del plan antes de disparar IA (protege saldo OpenRouter)
    if (workspace.planExpiresAt && now > workspace.planExpiresAt) {
      await prisma.aiErrorLog.create({
        data: {
          workspaceId: workspace.id,
          conversationId: conversation.id,
          errorType: "PLAN_EXPIRED",
          message:
            "Tu prueba gratuita de 7 días ha vencido. Activa tu plan para reactivar el asistente IA.",
        },
      });
      return NextResponse.json({ received: true });
    }

    // Rate Limit por contacto (máx. 8 mensajes por minuto) para frenar bucles/spam
    const memRl = checkRateLimit(
      `contact:${workspace.id}:${phone}`,
      CONTACT_MAX_MSGS_PER_MINUTE,
      60_000
    );
    const recentCount = memRl.allowed
      ? await prisma.message.count({
          where: {
            workspaceId: workspace.id,
            conversationId: conversation.id,
            direction: "INBOUND",
            createdAt: { gte: new Date(now.getTime() - 60_000) },
          },
        })
      : CONTACT_MAX_MSGS_PER_MINUTE + 1;

    if (!memRl.allowed || recentCount > CONTACT_MAX_MSGS_PER_MINUTE) {
      await prisma.aiErrorLog.create({
        data: {
          workspaceId: workspace.id,
          conversationId: conversation.id,
          errorType: "CONTACT_RATE_LIMIT",
          message: `Límite anti-spam activado: +${phone} envió más de ${CONTACT_MAX_MSGS_PER_MINUTE} mensajes en 1 minuto.`,
        },
      });
      return NextResponse.json({ received: true, rateLimited: true });
    }

    // Respetar pausa manual o pausa temporal por intervención humana
    const isTemporarilyPaused =
      Boolean(conversation.aiPausedUntil) && conversation.aiPausedUntil! > now;

    if (!workspace.aiConfig?.enabled || !conversation.aiEnabled || isTemporarilyPaused) {
      return NextResponse.json({ received: true, aiPaused: true });
    }

    // Debounce serverless-safe (3.5 s) usando next/server after():
    // Responde 200 OK inmediato a Evolution API y espera 3.5 s para agrupar ráfagas de mensajes.
    const workspaceId = workspace.id;
    const conversationId = conversation.id;
    const contactId = contact.id;

    after(async () => {
      try {
        await sleep(DEBOUNCE_WINDOW_MS);

        const latest = await prisma.conversation.findUnique({
          where: { id: conversationId },
          select: {
            debounceToken: true,
            aiEnabled: true,
            aiPausedUntil: true,
            status: true,
          },
        });

        // Si llegó otro mensaje después de este o un humano tomó el chat, salir silenciosamente
        if (
          !latest ||
          latest.debounceToken !== myDebounceToken ||
          !latest.aiEnabled ||
          latest.status === "RESOLVED" ||
          (latest.aiPausedUntil && latest.aiPausedUntil > new Date())
        ) {
          return;
        }

        await processInboundWebhookForAi({
          workspaceId,
          conversationId,
          contactId,
          phone: replyTarget || phone,
          mediaType,
          readReceipt: {
            messageId: rawKeyId || null,
            remoteJid: remoteJid || null,
          },
        });
      } catch (bgErr) {
        console.error("Evolution debounced AI error:", bgErr);
      }
    });

    return NextResponse.json({ received: true, queued: true });
  } catch (error) {
    console.error("Evolution webhook error:", error);
    return NextResponse.json({ error: "Error procesando webhook Evolution" }, { status: 500 });
  }
}
