import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin, requireWorkspaceSession } from "@/lib/auth";
import { getEffectiveExchangeRate } from "@/lib/exchange-rate";

const serviceSchema = z.object({
  name: z.string().min(2, "Nombre obligatorio"),
  description: z.string().default(""),
  durationMinutes: z.coerce.number().int().min(5).max(480).default(60),
  priceFrom: z.coerce.number().min(0).nullable().optional(),
  requiresAssessment: z.boolean().default(false),
  active: z.boolean().default(true),
});

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const [services, business] = await Promise.all([
      prisma.service.findMany({
        where: { workspaceId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
    ]);
    const exchangeRate = await getEffectiveExchangeRate(business);
    return NextResponse.json({ services, exchangeRate });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = serviceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const count = await prisma.service.count({ where: { workspaceId } });
    const service = await prisma.service.create({
      data: {
        workspaceId,
        name: parsed.data.name.trim(),
        description: parsed.data.description.trim(),
        durationMinutes: parsed.data.durationMinutes,
        priceFrom: parsed.data.requiresAssessment ? null : (parsed.data.priceFrom ?? null),
        requiresAssessment: parsed.data.requiresAssessment,
        active: parsed.data.active,
        sortOrder: count + 1,
      },
    });
    return NextResponse.json({ service }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && (error.message === "FORBIDDEN" || error.message === "PLAN_EXPIRED")) {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al crear servicio" }, { status: 500 });
  }
}
