import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { getPlanLimits } from "@/lib/constants";

export const dynamic = "force-dynamic";

const scheduleSchema = z.object({
  maxConcurrentAppointments: z.coerce.number().int().min(1, "La capacidad mínima es 1"),
  outOfHoursMessage: z.string().max(1000),
  schedules: z.array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      isOpen: z.boolean(),
      morningStart: z.string(),
      morningEnd: z.string(),
      afternoonStart: z.string().nullable().optional(),
      afternoonEnd: z.string().nullable().optional(),
    })
  ),
});

const holidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD"),
  name: z.string().min(2, "Indica el nombre del festivo"),
});

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const [workspace, schedules, holidays, settings, aiConfig] = await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } }),
      prisma.workshopSchedule.findMany({
        where: { workspaceId },
        orderBy: { dayOfWeek: "asc" },
      }),
      prisma.workshopHoliday.findMany({
        where: { workspaceId },
        orderBy: { date: "asc" },
      }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
      prisma.aiConfig.findUnique({ where: { workspaceId } }),
    ]);

    const limits = getPlanLimits(workspace?.plan);

    return NextResponse.json({
      schedules,
      holidays,
      maxConcurrentAppointments: settings?.maxConcurrentAppointments ?? 2,
      maxCapacityAllowed: limits.maxCapacity,
      planLabel: limits.label,
      outOfHoursMessage: aiConfig?.outOfHoursMessage ?? "",
    });
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
}

export async function PUT(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = scheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { plan: true },
    });
    const limits = getPlanLimits(workspace?.plan);
    if (parsed.data.maxConcurrentAppointments > limits.maxCapacity) {
      return NextResponse.json(
        {
          error: `Tu plan ${limits.label} permite máximo ${limits.maxCapacity} puestos / citas simultáneas. Amplía tu plan para aumentar la capacidad.`,
        },
        { status: 400 }
      );
    }

    await prisma.businessSettings.upsert({
      where: { workspaceId },
      update: { maxConcurrentAppointments: parsed.data.maxConcurrentAppointments },
      create: { workspaceId, maxConcurrentAppointments: parsed.data.maxConcurrentAppointments },
    });

    await prisma.aiConfig.upsert({
      where: { workspaceId },
      update: { outOfHoursMessage: parsed.data.outOfHoursMessage },
      create: { workspaceId, outOfHoursMessage: parsed.data.outOfHoursMessage },
    });

    for (const s of parsed.data.schedules) {
      await prisma.workshopSchedule.upsert({
        where: { workspaceId_dayOfWeek: { workspaceId, dayOfWeek: s.dayOfWeek } },
        update: {
          isOpen: s.isOpen,
          morningStart: s.morningStart,
          morningEnd: s.morningEnd,
          afternoonStart: s.afternoonStart || null,
          afternoonEnd: s.afternoonEnd || null,
        },
        create: {
          workspaceId,
          dayOfWeek: s.dayOfWeek,
          isOpen: s.isOpen,
          morningStart: s.morningStart,
          morningEnd: s.morningEnd,
          afternoonStart: s.afternoonStart || null,
          afternoonEnd: s.afternoonEnd || null,
        },
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al guardar horario" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = holidaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const holiday = await prisma.workshopHoliday.upsert({
      where: { workspaceId_date: { workspaceId, date: parsed.data.date } },
      update: { name: parsed.data.name.trim() },
      create: { workspaceId, date: parsed.data.date, name: parsed.data.name.trim() },
    });
    return NextResponse.json({ holiday }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Error al añadir festivo" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("holidayId");
    if (!id) return NextResponse.json({ error: "Falta holidayId" }, { status: 400 });
    await prisma.workshopHoliday.deleteMany({ where: { id, workspaceId } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar festivo" }, { status: 500 });
  }
}
