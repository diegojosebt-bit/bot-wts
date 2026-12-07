import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { sendWorkspaceWhatsAppText } from "@/lib/whatsapp/cloud-api";

const sendMessageSchema = z.object({
  content: z.string().min(1, "Escribe un mensaje"),
  isInternalNote: z.boolean().default(false),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, workspaceId } = await requireWorkspaceSession();
    const { id } = await params;
    const body = await request.json();
    const parsed = sendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Mensaje inválido" },
        { status: 400 }
      );
    }

    const conversation = await prisma.conversation.findFirst({
      where: { id, workspaceId },
      include: { contact: true },
    });
    if (!conversation) {
      return NextResponse.json({ error: "Conversación no encontrada" }, { status: 404 });
    }

    const content = parsed.data.content.trim();
    const isInternalNote = parsed.data.isInternalNote;

    let waMessageId: string | undefined;
    let waWarning: string | undefined;

    if (!isInternalNote) {
      const target = conversation.whatsappWaId || conversation.contact.phone;
      const waResult = await sendWorkspaceWhatsAppText(workspaceId, target, content);
      if (waResult.sent) {
        waMessageId = waResult.waMessageId;
      } else {
        waWarning = waResult.error;
      }
    }

    const now = new Date();
    const message = await prisma.message.create({
      data: {
        workspaceId,
        conversationId: id,
        waMessageId: waMessageId ?? null,
        direction: "OUTBOUND",
        senderType: "EMPLOYEE",
        senderUserId: user.id,
        content,
        isInternalNote,
        status: isInternalNote ? "SENT" : waWarning ? "PENDING" : "SENT",
      },
      include: {
        senderUser: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    if (!isInternalNote) {
      await prisma.conversation.update({
        where: { id },
        data: {
          aiEnabled: false,
          needsAttention: false,
          attentionReason: null,
          status: "OPEN",
          assignedToId: conversation.assignedToId ?? user.id,
          firstResponseAt: conversation.firstResponseAt ?? now,
          lastMessageAt: now,
          lastMessagePreview: content.slice(0, 140),
        },
      });
    }

    return NextResponse.json({ message, waWarning }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Error al enviar mensaje" }, { status: 500 });
  }
}
