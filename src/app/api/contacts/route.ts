import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceSession } from "@/lib/auth";
import { industrySupportsVehicles } from "@/lib/constants";
import { normalizePhone } from "@/lib/utils";

const createContactSchema = z.object({
  name: z.string().min(2, "El nombre es obligatorio"),
  phone: z.string().min(6, "El teléfono es obligatorio"),
  email: z.string().email("Correo inválido").optional().or(z.literal("")),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
  vehicle: z
    .object({
      plate: z.string().min(3),
      brand: z.string().min(1),
      model: z.string().min(1),
      year: z.coerce.number().int().min(1950).max(2035).optional().nullable(),
      mileage: z.coerce.number().int().min(0).optional().nullable(),
    })
    .optional(),
});

export async function GET(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { searchParams } = new URL(request.url);
    const minimal = searchParams.get("minimal") === "1";

    if (minimal) {
      const items = await prisma.contact.findMany({
        where: { workspaceId },
        select: {
          id: true,
          name: true,
          phone: true,
          vehicles: { select: { id: true, plate: true, brand: true, model: true } },
        },
        orderBy: { name: "asc" },
        take: 150,
      });
      return NextResponse.json({ items, contacts: items, total: items.length });
    }

    const q = (searchParams.get("q") || "").trim();
    const tag = (searchParams.get("tag") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get("pageSize") || "25", 10) || 25)
    );

    const where: Record<string, unknown> = { workspaceId };
    if (tag) {
      where.tagsJson = { contains: JSON.stringify(tag) };
    }
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        {
          vehicles: {
            some: {
              OR: [
                { plate: { contains: q, mode: "insensitive" } },
                { brand: { contains: q, mode: "insensitive" } },
                { model: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    const [total, items, tagRows] = await Promise.all([
      prisma.contact.count({ where }),
      prisma.contact.findMany({
        where,
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          tagsJson: true,
          notes: true,
          updatedAt: true,
          vehicles: {
            select: { id: true, plate: true, brand: true, model: true },
            orderBy: { createdAt: "desc" },
          },
          leads: {
            select: { id: true, stage: true, estimatedValue: true },
            orderBy: { updatedAt: "desc" },
            take: 1,
          },
          conversation: { select: { id: true, status: true, unreadCount: true } },
          _count: { select: { appointments: true } },
        },
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.contact.findMany({
        where: { workspaceId, tagsJson: { not: "[]" } },
        select: { tagsJson: true },
        take: 200,
      }),
    ]);

    const tagSet = new Set<string>();
    for (const row of tagRows) {
      try {
        const parsedTags = JSON.parse(row.tagsJson || "[]");
        if (Array.isArray(parsedTags)) {
          for (const t of parsedTags) {
            if (typeof t === "string" && t.trim()) tagSet.add(t.trim());
          }
        }
      } catch {
        // ignore malformed tagsJson
      }
    }

    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    return NextResponse.json({
      items,
      contacts: items,
      total,
      page,
      pageSize,
      totalPages,
      availableTags: Array.from(tagSet).sort(),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" ||
        error.message === "NO_WORKSPACE" ||
        error.message === "PLAN_EXPIRED")
    ) {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al cargar contactos" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId, industry } = await requireWorkspaceSession();
    const body = await request.json();
    const parsed = createContactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const phone = normalizePhone(parsed.data.phone);
    const existing = await prisma.contact.findUnique({
      where: { workspaceId_phone: { workspaceId, phone } },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Ya existe un contacto con ese número de teléfono" },
        { status: 409 }
      );
    }

    const contact = await prisma.contact.create({
      data: {
        workspaceId,
        name: parsed.data.name.trim(),
        phone,
        email: parsed.data.email?.trim() || null,
        tagsJson: JSON.stringify(parsed.data.tags || []),
        notes: parsed.data.notes?.trim() || "",
        vehicles:
          industrySupportsVehicles(industry) && parsed.data.vehicle
            ? {
                create: {
                  workspaceId,
                  plate: parsed.data.vehicle.plate.trim().toUpperCase(),
                  brand: parsed.data.vehicle.brand.trim(),
                  model: parsed.data.vehicle.model.trim(),
                  year: parsed.data.vehicle.year ?? null,
                  mileage: parsed.data.vehicle.mileage ?? null,
                },
              }
            : undefined,
      },
      include: {
        vehicles: true,
        leads: true,
        conversation: true,
        _count: { select: { appointments: true } },
      },
    });

    return NextResponse.json({ contact }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" ||
        error.message === "NO_WORKSPACE" ||
        error.message === "PLAN_EXPIRED")
    ) {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al crear contacto" }, { status: 500 });
  }
}
