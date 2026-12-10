import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceSession } from "@/lib/auth";
import { checkSlotAvailability } from "@/lib/availability";

const STATUSES = [
  "PENDING",
  "CONFIRMED",
  "IN_WORKSHOP",
  "READY_FOR_PICKUP",
  "DELIVERED",
  "NO_SHOW",
  "CANCELLED",
] as const;

const createAppointmentSchema = z.object({
  contactId: z.string().min(1, "Selecciona un contacto"),
  vehicleId: z.string().optional().nullable(),
  serviceId: z.string().optional().nullable(),
  serviceName: z.string().optional(),
  startTime: z.string().min(1, "Indica fecha y hora de inicio"),
  durationMinutes: z.coerce.number().int().min(15).max(480).default(60),
  assignedToId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(STATUSES).default("CONFIRMED"),
  force: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    const where: Record<string, unknown> = { workspaceId };
    if (from && to) {
      where.startTime = {
        gte: new Date(from),
        lte: new Date(to),
      };
    }

    const appointments = await prisma.appointment.findMany({
      where,
      include: {
        contact: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        service: { select: { id: true, name: true, durationMinutes: true } },
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
      orderBy: { startTime: "asc" },
    });

    return NextResponse.json({ appointments });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  try {
    const { user, workspaceId } = await requireWorkspaceSession();
    const body = await request.json();
    const parsed = createAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    if (parsed.data.force && user.role === "EMPLOYEE") {
      return NextResponse.json(
        { error: "Solo el administrador puede forzar citas fuera de horario o capacidad" },
        { status: 403 }
      );
    }

    const contact = await prisma.contact.findFirst({
      where: { id: parsed.data.contactId, workspaceId },
      select: { id: true },
    });
    if (!contact) {
      return NextResponse.json({ error: "Contacto no encontrado" }, { status: 404 });
    }

    let serviceName = parsed.data.serviceName?.trim() || "";
    let durationMinutes = parsed.data.durationMinutes;

    if (parsed.data.serviceId) {
      const svc = await prisma.service.findFirst({
        where: { id: parsed.data.serviceId, workspaceId },
      });
      if (svc) {
        if (!serviceName) serviceName = svc.name;
        if (!body.durationMinutes) durationMinutes = svc.durationMinutes;
      }
    }
    if (!serviceName) serviceName = "Cita de servicio";

    const startTime = new Date(parsed.data.startTime);
    const endTime = new Date(startTime.getTime() + durationMinutes * 60000);

    if (!parsed.data.force) {
      const check = await checkSlotAvailability({ workspaceId, startTime, durationMinutes });
      if (!check.available) {
        return NextResponse.json(
          { error: check.reason || "Franja no disponible", availability: check },
          { status: 409 }
        );
      }
    }

    const appointment = await prisma.appointment.create({
      data: {
        workspaceId,
        contactId: parsed.data.contactId,
        vehicleId: parsed.data.vehicleId || null,
        serviceId: parsed.data.serviceId || null,
        serviceName,
        startTime,
        endTime,
        durationMinutes,
        assignedToId: parsed.data.assignedToId || null,
        notes: parsed.data.notes?.trim() || null,
        origin: "MANUAL",
        status: parsed.data.status,
      },
      include: {
        contact: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        service: { select: { id: true, name: true, durationMinutes: true } },
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    const existingLead = await prisma.lead.findFirst({
      where: {
        workspaceId,
        contactId: parsed.data.contactId,
        stage: { in: ["NEW", "IN_CONVERSATION", "QUOTE_SENT"] },
      },
      orderBy: { updatedAt: "desc" },
    });
    if (existingLead) {
      await prisma.lead.update({
        where: { id: existingLead.id },
        data: { stage: "APPOINTMENT_SCHEDULED", lastActivityAt: new Date() },
      });
    }

    return NextResponse.json({ appointment }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "PLAN_EXPIRED") {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al crear cita" }, { status: 500 });
  }
}
