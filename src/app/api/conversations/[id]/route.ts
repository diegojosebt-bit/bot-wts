import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";

const patchSchema = z.object({
  assignToMe: z.boolean().optional(),
  assignedToId: z.string().nullable().optional(),
  aiEnabled: z.boolean().optional(),
  status: z.enum(["OPEN", "RESOLVED"]).optional(),
  needsAttention: z.boolean().optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      150,
      Math.max(10, parseInt(searchParams.get("limit") || "60", 10) || 60)
    );
    const beforeParam = searchParams.get("before");
    const beforeDate = beforeParam ? new Date(beforeParam) : null;
    const validBefore = beforeDate && !Number.isNaN(beforeDate.getTime()) ? beforeDate : null;

    const messageWhere: Record<string, unknown> = {
      workspaceId,
      conversationId: id,
    };
    if (validBefore) {
      messageWhere.createdAt = { lt: validBefore };
    }

    const [conversation, rawMessages] = await Promise.all([
      prisma.conversation.findFirst({
        where: { id, workspaceId },
        include: {
          contact: {
            include: {
              vehicles: { orderBy: { createdAt: "desc" } },
              leads: { orderBy: { updatedAt: "desc" }, take: 1 },
              appointments: {
                where: {
                  startTime: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
                  status: { notIn: ["CANCELLED"] },
                },
                include: { vehicle: true },
                orderBy: { startTime: "asc" },
                take: 5,
              },
            },
          },
          assignedTo: { select: { id: true, name: true, avatarColor: true } },
        },
      }),
      prisma.message.findMany({
        where: messageWhere,
        include: {
          senderUser: { select: { id: true, name: true, avatarColor: true } },
        },
        orderBy: { createdAt: "desc" },
        take: limit + 1,
      }),
    ]);

    if (!conversation) {
      return NextResponse.json({ error: "Conversación no encontrada" }, { status: 404 });
    }

    const hasMoreMessages = rawMessages.length > limit;
    const messages = rawMessages.slice(0, limit).reverse();
    const nextBefore = hasMoreMessages && messages[0] ? messages[0].createdAt.toISOString() : null;

    // Actualización no bloqueante de unreadCount cuando se abre la conversación (sin frenar la respuesta)
    if (!validBefore && conversation.unreadCount > 0) {
      void prisma.conversation
        .update({
          where: { id },
          data: { unreadCount: 0 },
        })
        .catch(() => {});
      conversation.unreadCount = 0;
    }

    return NextResponse.json({
      conversation: {
        ...conversation,
        messages,
      },
      hasMoreMessages,
      nextBefore,
    });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, workspaceId } = await requireWorkspaceSession();
    const { id } = await params;

    const existing = await prisma.conversation.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Conversación no encontrada" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const data: Record<string, unknown> = {};

    const isEmployee = user.role === "EMPLOYEE";
    const assignedToOther =
      existing.assignedToId !== null && existing.assignedToId !== user.id;

    if (parsed.data.assignToMe) {
      if (isEmployee && assignedToOther) {
        return NextResponse.json(
          { error: "Esta conversación ya está asignada a otro compañero" },
          { status: 403 }
        );
      }
      data.assignedToId = user.id;
    } else if (parsed.data.assignedToId !== undefined) {
      if (isEmployee) {
        if (assignedToOther) {
          return NextResponse.json(
            { error: "No puedes desasignar ni reasignar una conversación asignada a otro compañero" },
            { status: 403 }
          );
        }
        if (parsed.data.assignedToId !== user.id && parsed.data.assignedToId !== null) {
          return NextResponse.json(
            { error: "Solo el administrador puede asignar conversaciones a otros empleados" },
            { status: 403 }
          );
        }
      }
      data.assignedToId = parsed.data.assignedToId;
    }

    if (parsed.data.aiEnabled !== undefined) data.aiEnabled = parsed.data.aiEnabled;
    if (parsed.data.status !== undefined) {
      data.status = parsed.data.status;
      if (parsed.data.status === "RESOLVED") data.needsAttention = false;
    }
    if (parsed.data.needsAttention !== undefined) {
      data.needsAttention = parsed.data.needsAttention;
      if (!parsed.data.needsAttention) data.attentionReason = null;
    }

    const updated = await prisma.conversation.update({
      where: { id },
      data,
      include: {
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    return NextResponse.json({ conversation: updated });
  } catch {
    return NextResponse.json({ error: "Error al actualizar conversación" }, { status: 500 });
  }
}
