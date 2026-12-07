import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";

const STAGES = ["NEW", "IN_CONVERSATION", "QUOTE_SENT", "APPOINTMENT_SCHEDULED", "WON", "LOST"] as const;

const updateLeadSchema = z.object({
  stage: z.enum(STAGES).optional(),
  serviceInterest: z.string().optional().nullable(),
  estimatedValue: z.coerce.number().min(0).optional().nullable(),
  assignedToId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { id } = await params;

    const existing = await prisma.lead.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Potencial no encontrado" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const lead = await prisma.lead.update({
      where: { id },
      data: {
        ...(parsed.data.stage !== undefined && { stage: parsed.data.stage }),
        ...(parsed.data.serviceInterest !== undefined && {
          serviceInterest: parsed.data.serviceInterest?.trim() || null,
        }),
        ...(parsed.data.estimatedValue !== undefined && {
          estimatedValue: parsed.data.estimatedValue,
        }),
        ...(parsed.data.assignedToId !== undefined && {
          assignedToId: parsed.data.assignedToId || null,
        }),
        ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
        lastActivityAt: new Date(),
      },
      include: {
        contact: {
          include: {
            vehicles: { take: 2 },
            conversation: { select: { id: true } },
          },
        },
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    return NextResponse.json({ lead });
  } catch {
    return NextResponse.json({ error: "Error al actualizar potencial" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, workspaceId } = await requireWorkspaceSession();
    if (user.role === "EMPLOYEE") {
      return NextResponse.json(
        { error: "Solo el administrador puede eliminar registros" },
        { status: 403 }
      );
    }
    const { id } = await params;
    const deleted = await prisma.lead.deleteMany({ where: { id, workspaceId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Potencial no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar potencial" }, { status: 500 });
  }
}
