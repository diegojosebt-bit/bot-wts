import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { normalizePhone } from "@/lib/utils";

const updateContactSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().min(6).optional(),
  email: z.string().email().optional().or(z.literal("")).nullable(),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { id } = await params;
    const contact = await prisma.contact.findFirst({
      where: { id, workspaceId },
      include: {
        vehicles: { orderBy: { createdAt: "desc" } },
        appointments: {
          include: {
            vehicle: true,
            service: true,
            assignedTo: { select: { id: true, name: true, avatarColor: true } },
          },
          orderBy: { startTime: "desc" },
        },
        leads: {
          include: { assignedTo: { select: { id: true, name: true, avatarColor: true } } },
          orderBy: { updatedAt: "desc" },
        },
        conversation: { select: { id: true, status: true, aiEnabled: true, needsAttention: true } },
      },
    });
    if (!contact) {
      return NextResponse.json({ error: "Contacto no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ contact });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { id } = await params;

    const existing = await prisma.contact.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Contacto no encontrado" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateContactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
    if (parsed.data.phone !== undefined) data.phone = normalizePhone(parsed.data.phone);
    if (parsed.data.email !== undefined) data.email = parsed.data.email?.trim() || null;
    if (parsed.data.tags !== undefined) data.tagsJson = JSON.stringify(parsed.data.tags);
    if (parsed.data.notes !== undefined) data.notes = parsed.data.notes;

    const contact = await prisma.contact.update({
      where: { id },
      data,
      include: {
        vehicles: true,
        appointments: {
          include: { vehicle: true, service: true, assignedTo: { select: { id: true, name: true, avatarColor: true } } },
          orderBy: { startTime: "desc" },
        },
        leads: { orderBy: { updatedAt: "desc" } },
        conversation: { select: { id: true, status: true } },
      },
    });

    return NextResponse.json({ contact });
  } catch {
    return NextResponse.json({ error: "Error al actualizar contacto" }, { status: 500 });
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
    const deleted = await prisma.contact.deleteMany({ where: { id, workspaceId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Contacto no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar contacto" }, { status: 500 });
  }
}
