import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin } from "@/lib/auth";

const updateServiceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  durationMinutes: z.coerce.number().int().min(5).max(480).optional(),
  priceFrom: z.coerce.number().min(0).nullable().optional(),
  requiresAssessment: z.boolean().optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const { id } = await params;

    const existing = await prisma.service.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Servicio no encontrado" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateServiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const service = await prisma.service.update({
      where: { id },
      data: {
        ...parsed.data,
        ...(parsed.data.requiresAssessment ? { priceFrom: null } : {}),
      },
    });
    return NextResponse.json({ service });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "FORBIDDEN" ||
        error.message === "UNAUTHORIZED" ||
        error.message === "NO_WORKSPACE" ||
        error.message === "PLAN_EXPIRED")
    ) {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al actualizar servicio" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const { id } = await params;
    const deleted = await prisma.service.deleteMany({ where: { id, workspaceId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Servicio no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar servicio" }, { status: 500 });
  }
}
