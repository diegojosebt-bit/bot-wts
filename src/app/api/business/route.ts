import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin } from "@/lib/auth";
import { getPlanLimits } from "@/lib/constants";
import { getEffectiveExchangeRate } from "@/lib/exchange-rate";

export const dynamic = "force-dynamic";

const businessSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  address: z.string().max(240).optional(),
  phone: z.string().max(30).optional(),
  logoUrl: z.string().nullable().optional(),
  timezone: z.string().min(3).max(60).optional(),
  currency: z.string().min(3).max(5).optional(),
  maxConcurrentAppointments: z.coerce.number().int().min(1).optional(),
  showBsEquivalent: z.boolean().optional(),
  exchangeRateMode: z.enum(["BCV", "CUSTOM"]).optional(),
  customExchangeRate: z.coerce.number().positive().nullable().optional(),
  readyNoticeEnabled: z.boolean().optional(),
  readyNoticeTemplate: z.string().max(1000).optional(),
  reminderEnabled: z.boolean().optional(),
  reminderTemplate: z.string().max(1000).optional(),
  reminderHour: z.coerce.number().int().min(7).max(21).optional(),
});

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const [workspace, business] = await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } }),
      prisma.businessSettings.upsert({
        where: { workspaceId },
        update: {},
        create: { workspaceId },
      }),
    ]);

    const effectiveRate = await getEffectiveExchangeRate(business);
    const mergedBusiness =
      effectiveRate?.mode === "BCV"
        ? {
            ...business,
            cachedBcvRate: effectiveRate.rate,
            bcvUpdatedAt: effectiveRate.updatedAt ? new Date(effectiveRate.updatedAt) : business.bcvUpdatedAt,
          }
        : business;
    const limits = getPlanLimits(workspace?.plan);

    return NextResponse.json({
      business: mergedBusiness,
      effectiveRate,
      planLimits: {
        maxCapacity: limits.maxCapacity,
        planLabel: limits.label,
      },
    });
  } catch {
    return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = businessSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    if (parsed.data.maxConcurrentAppointments !== undefined) {
      const ws = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { plan: true },
      });
      const limits = getPlanLimits(ws?.plan);
      if (parsed.data.maxConcurrentAppointments > limits.maxCapacity) {
        return NextResponse.json(
          {
            error: `Tu plan ${limits.label} permite máximo ${limits.maxCapacity} puestos / citas simultáneas.`,
          },
          { status: 400 }
        );
      }
    }

    const business = await prisma.businessSettings.upsert({
      where: { workspaceId },
      update: parsed.data,
      create: { workspaceId, ...parsed.data },
    });

    if (parsed.data.name) {
      await prisma.workspace.update({
        where: { id: workspaceId },
        data: { name: parsed.data.name.trim() },
      });
    }

    const effectiveRate = await getEffectiveExchangeRate(business);

    return NextResponse.json({ business, effectiveRate });
  } catch (error) {
    if (error instanceof Error && error.message === "PLAN_EXPIRED") {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al guardar datos del negocio" }, { status: 500 });
  }
}
