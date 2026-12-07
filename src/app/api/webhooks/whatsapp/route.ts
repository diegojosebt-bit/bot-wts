import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  markCloudApiMessageAsRead,
  verifyMetaWebhookSignature,
} from "@/lib/whatsapp/cloud-api";
import { processInboundWebhookForAi } from "@/lib/ai-engine";
import { normalizePhone } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * GET /api/webhooks/whatsapp
 * Verificación inicial del webhook oficial de Meta Cloud API.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.META_WEBHOOK_VERIFY_TOKEN || "bot-wts-tuappideal-verify-token";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new Response(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Verificación fallida" }, { status: 403 });
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: {
          phone_number_id?: string;
          display_phone_number?: string;
        };
        contacts?: Array<{
          wa_id?: string;
          profile?: { name?: string };
        }>;
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          image?: { caption?: string };
          video?: { caption?: string };
          audio?: Record<string, unknown>;
          document?: { filename?: string; caption?: string };
        }>;
      };
    }>;
  }>;
}

/**
 * POST /api/webhooks/whatsapp
 * Recepción stateless de mensajes entrantes desde Meta Cloud API.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-hub-signature-256");

    if (!verifyMetaWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as MetaWebhookPayload;

    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (!phoneNumberId || !value?.messages?.length) continue;

        const workspace = await prisma.workspace.findUnique({
          where: { metaPhoneNumberId: phoneNumberId },
          select: {
            id: true,
            active: true,
            planExpiresAt: true,
            metaPhoneNumberId: true,
            metaAccessToken: true,
          },
        });
        if (!workspace || !workspace.active) continue;

        const profileMap = new Map<string, string>();
        for (const c of value.contacts || []) {
          if (c.wa_id && c.profile?.name) {
            profileMap.set(normalizePhone(c.wa_id), c.profile.name);
          }
        }

        for (const msg of value.messages) {
          const wamid = msg.id;
          const rawFrom = msg.from;
          if (!rawFrom) continue;

          // Deduplicación por wamid de Meta
          if (wamid) {
            const existing = await prisma.message.findUnique({
              where: { waMessageId: wamid },
              select: { id: true },
            });
            if (existing) continue;
          }

          let textContent = "";
          let mediaType: string | null = null;

          if (msg.type === "text") {
            textContent = msg.text?.body || "";
          } else if (msg.type === "audio") {
            mediaType = "AUDIO";
            textContent = "[Mensaje de voz recibido]";
          } else if (msg.type === "image") {
            mediaType = "IMAGE";
            textContent = msg.image?.caption || "[Imagen recibida]";
          } else if (msg.type === "video") {
            mediaType = "VIDEO";
            textContent = msg.video?.caption || "[Vídeo recibido]";
          } else if (msg.type === "document") {
            mediaType = "DOCUMENT";
            textContent = msg.document?.caption || `[Documento: ${msg.document?.filename || "archivo"}]`;
          } else {
            continue;
          }

          if (!textContent) continue;

          const phone = normalizePhone(rawFrom);
          const pushName = profileMap.get(phone) || `Cliente ${phone.slice(-4)}`;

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
                whatsappWaId: rawFrom,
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
                whatsappWaId: rawFrom,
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

          if (wamid && workspace.metaPhoneNumberId && workspace.metaAccessToken) {
            await markCloudApiMessageAsRead({
              phoneNumberId: workspace.metaPhoneNumberId,
              accessToken: workspace.metaAccessToken,
              messageId: wamid,
            });
          }

          // Verificar vencimiento del plan antes de invocar a la IA (ahorra saldo de OpenRouter)
          if (workspace.planExpiresAt && new Date() > workspace.planExpiresAt) {
            await prisma.aiErrorLog.create({
              data: {
                workspaceId: workspace.id,
                conversationId: conversation.id,
                errorType: "PLAN_EXPIRED",
                message:
                  "Tu prueba gratuita de 7 días ha vencido. Activa tu plan para que el asistente IA vuelva a responder automáticamente.",
              },
            });
            continue;
          }

          await processInboundWebhookForAi({
            workspaceId: workspace.id,
            conversationId: conversation.id,
            contactId: contact.id,
            phone,
            mediaType,
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[BOT WTS Webhook] Error:", error);
    return NextResponse.json({ error: "Error procesando webhook" }, { status: 500 });
  }
}
