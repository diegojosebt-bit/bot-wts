import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";

const updateVehicleSchema = z.object({
  plate: z.string().min(3).optional(),
  brand: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  year: z.coerce.number().int().min(1950).max(2035).optional().nullable(),
  mileage: z.coerce.number().int().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { id } = await params;
    const existing = await prisma.vehicle.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Vehículo no encontrado" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateVehicleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.update({
      where: { id },
      data: {
        ...(parsed.data.plate !== undefined && { plate: parsed.data.plate.trim().toUpperCase() }),
        ...(parsed.data.brand !== undefined && { brand: parsed.data.brand.trim() }),
        ...(parsed.data.model !== undefined && { model: parsed.data.model.trim() }),
        ...(parsed.data.year !== undefined && { year: parsed.data.year }),
        ...(parsed.data.mileage !== undefined && { mileage: parsed.data.mileage }),
        ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
      },
    });

    return NextResponse.json({ vehicle });
  } catch {
    return NextResponse.json({ error: "Error al actualizar vehículo" }, { status: 500 });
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
    const deleted = await prisma.vehicle.deleteMany({ where: { id, workspaceId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Vehículo no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar vehículo" }, { status: 500 });
  }
}
