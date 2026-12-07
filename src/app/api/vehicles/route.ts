import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { industrySupportsVehicles } from "@/lib/constants";

const vehicleSchema = z.object({
  contactId: z.string().min(1),
  plate: z.string().min(3, "La matrícula es obligatoria"),
  brand: z.string().min(1, "La marca es obligatoria"),
  model: z.string().min(1, "El modelo es obligatorio"),
  year: z.coerce.number().int().min(1950).max(2035).optional().nullable(),
  mileage: z.coerce.number().int().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const { workspaceId, industry } = await requireWorkspaceSession();
    if (!industrySupportsVehicles(industry)) {
      return NextResponse.json(
        { error: "El módulo de vehículos solo está activo para talleres mecánicos" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = vehicleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const contact = await prisma.contact.findFirst({
      where: { id: parsed.data.contactId, workspaceId },
      select: { id: true },
    });
    if (!contact) {
      return NextResponse.json({ error: "Contacto no encontrado" }, { status: 404 });
    }

    const vehicle = await prisma.vehicle.create({
      data: {
        workspaceId,
        contactId: parsed.data.contactId,
        plate: parsed.data.plate.trim().toUpperCase(),
        brand: parsed.data.brand.trim(),
        model: parsed.data.model.trim(),
        year: parsed.data.year ?? null,
        mileage: parsed.data.mileage ?? null,
        notes: parsed.data.notes?.trim() || null,
      },
    });

    return NextResponse.json({ vehicle }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Error al añadir vehículo" }, { status: 500 });
  }
}
