import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { processInboundWebhookForAi } from "@/lib/ai-engine";
import { normalizePhone } from "@/lib/utils";
import type { EvolutionWebhookPayload } from "@/lib/whatsapp/evolution-types";

export const dynamic = "force-dynamic";

const MAX_MESSAGE_AGE_SECONDS = 60;

function verifyEvolutionWebhookSecret(request: Request, bodyApiKey?: string): boolean {
  const expected = process.env.EVOLUTION_WEBHOOK_SECRET?.trim();
  if (!expected) {
    // En desarrollo local sin EVOLUTION_WEBHOOK_SECRET se permite recibir pruebas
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

function extractInboundMessageContent(
  msg: NonNullable<EvolutionWebhookPayload["data"]>["message"]
): { text: string; mediaType: string | null } {
  if (!msg) return { text: "", mediaType: null };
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
  return { text: "", mediaType: null };
}

/**
 * POST /api/webhooks/evolution
 * Webhook unificado multi-tenant para Evolution API v2 (MESSAGES_UPSERT, CONNECTION_UPDATE, QRCODE_UPDATED).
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
    if (!instanceName) {
      return NextResponse.json({ received: true });
    }

    const eventName = (body.event || "").toUpperCase().replace(/\./g, "_");

    // 1. Aislamiento total: identificar el negocio exacto por evolution_instance_name
    const workspace = await prisma.workspace.findUnique({
      where: { evolutionInstanceName: instanceName },
      select: {
        id: true,
        active: true,
        planExpiresAt: true,
        qrStatus: true,
        connectedPhone: true,
      },
    });

    if (!workspace || !workspace.active) {
      return NextResponse.json({ received: true });
    }

    // 2. Evento CONNECTION_UPDATE
    if (eventName === "CONNECTION_UPDATE") {
      const state = (body.data?.state || "").toLowerCase();
      if (state === "open") {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: {
            connectionType: "evolution_qr",
            qrStatus: "connected",
            whatsappConnected: true,
          },
        });
      } else if (state === "close" || state === "closed") {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: {
            qrStatus: "disconnected",
            whatsappConnected: false,
          },
        });
      } else if (state === "connecting") {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: { qrStatus: "connecting" },
        });
      }
      return NextResponse.json({ received: true });
    }

    // 3. Evento QRCODE_UPDATED
    if (eventName === "QRCODE_UPDATED") {
      if (workspace.qrStatus !== "connected") {
        await prisma.workspace.update({
          where: { id: workspace.id },
          data: { qrStatus: "connecting" },
        });
      }
      return NextResponse.json({ received: true });
    }

    // 4. Evento MESSAGES_UPSERT
    if (eventName !== "MESSAGES_UPSERT") {
      return NextResponse.json({ received: true });
    }

    const data = body.data;
    const key = data?.key;
    const remoteJid = key?.remoteJid || "";

    // FILTRO ANTI-BANEO CRÍTICO:
    // Ignorar mensajes propios (fromMe), grupos (@g.us) y estados (status@broadcast)
    if (
      !key ||
      key.fromMe === true ||
      !remoteJid ||
      remoteJid.endsWith("@g.us") ||
      remoteJid === "status@broadcast" ||
      remoteJid.endsWith("@broadcast")
    ) {
      return NextResponse.json({ received: true, ignored: "anti_ban_filter" });
    }

    // Ignorar mensajes antiguos (> 60 segundos) para evitar tormenta de respuestas al reconectar Baileys
    const rawTs = Number(data?.messageTimestamp || 0);
    if (rawTs > 0) {
      const tsSeconds = rawTs > 1_000_000_000_000 ? Math.floor(rawTs / 1000) : rawTs;
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (nowSeconds - tsSeconds > MAX_MESSAGE_AGE_SECONDS) {
        return NextResponse.json({ received: true, ignored: "stale_message" });
      }
    }

    const { text: textContent, mediaType } = extractInboundMessageContent(data?.message);
    if (!textContent) {
      return NextResponse.json({ received: true, ignored: "empty_message" });
    }

    const wamid = key.id ? `evo_${instanceName}_${key.id}` : undefined;
    if (wamid) {
      const existing = await prisma.message.findUnique({
        where: { waMessageId: wamid },
        select: { id: true },
      });
      if (existing) {
        return NextResponse.json({ received: true, deduplicated: true });
      }
    }

    const rawPhone = remoteJid.split("@")[0] || "";
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      return NextResponse.json({ received: true });
    }

    const pushName = data?.pushName?.trim() || `Cliente ${phone.slice(-4)}`;

    // Upsert Contacto aislado por workspace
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
    let conversation = await prisma.conversation.findFirst({
      where: { workspaceId: workspace.id, contactId: contact.id },
    });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          workspaceId: workspace.id,
          contactId: contact.id,
          whatsappWaId: phone,
          status: "OPEN",
          aiEnabled: true,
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
          whatsappWaId: phone,
          status: "OPEN",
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
    if (workspace.planExpiresAt && new Date() > workspace.planExpiresAt) {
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

    // Disparar IA si está habilitada en la conversación (el motor también verifica aiConfig.enabled)
    if (conversation.aiEnabled) {
      await processInboundWebhookForAi({
        workspaceId: workspace.id,
        conversationId: conversation.id,
        contactId: contact.id,
        phone,
        mediaType,
      });
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Evolution webhook error:", error);
    return NextResponse.json({ error: "Error procesando webhook Evolution" }, { status: 500 });
  }
}
