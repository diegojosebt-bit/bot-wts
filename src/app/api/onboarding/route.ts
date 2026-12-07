import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { getPlanLimits } from "@/lib/constants";

const onboardingSchema = z.object({
  businessName: z.string().min(2).max(120).optional(),
  address: z.string().max(240).optional(),
  phone: z.string().max(30).optional(),
  timezone: z.string().min(3).max(60).optional(),
  currency: z.string().min(3).max(5).optional(),
  maxConcurrentAppointments: z.coerce.number().int().min(1).optional(),
  assistantName: z.string().min(1).max(60).optional(),
  complete: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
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

    if (
      parsed.data.businessName ||
      parsed.data.address !== undefined ||
      parsed.data.phone !== undefined ||
      parsed.data.timezone !== undefined ||
      parsed.data.currency !== undefined ||
      parsed.data.maxConcurrentAppointments !== undefined
    ) {
      await prisma.businessSettings.upsert({
        where: { workspaceId },
        update: {
          ...(parsed.data.businessName ? { name: parsed.data.businessName.trim() } : {}),
          ...(parsed.data.address !== undefined ? { address: parsed.data.address.trim() } : {}),
          ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone.trim() } : {}),
          ...(parsed.data.timezone ? { timezone: parsed.data.timezone } : {}),
          ...(parsed.data.currency ? { currency: parsed.data.currency } : {}),
          ...(parsed.data.maxConcurrentAppointments !== undefined
            ? { maxConcurrentAppointments: parsed.data.maxConcurrentAppointments }
            : {}),
        },
        create: {
          workspaceId,
          name: parsed.data.businessName?.trim() || "Mi Negocio",
          address: parsed.data.address?.trim() || "",
          phone: parsed.data.phone?.trim() || "",
          timezone: parsed.data.timezone || "America/Caracas",
          currency: parsed.data.currency || "USD",
          maxConcurrentAppointments: parsed.data.maxConcurrentAppointments ?? 2,
        },
      });
    }

    if (parsed.data.assistantName) {
      await prisma.aiConfig.upsert({
        where: { workspaceId },
        update: { assistantName: parsed.data.assistantName.trim() },
        create: { workspaceId, assistantName: parsed.data.assistantName.trim() },
      });
    }

    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        ...(parsed.data.businessName ? { name: parsed.data.businessName.trim() } : {}),
        ...(parsed.data.phone !== undefined ? { ownerPhone: parsed.data.phone.trim() || null } : {}),
        ...(parsed.data.complete ? { onboardingCompleted: true } : {}),
      },
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error guardando onboarding" }, { status: 500 });
  }
}
