import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { checkSlotAvailability } from "@/lib/availability";
import { sendReadyForPickupNotice } from "@/lib/notifications";

const STATUSES = [
  "PENDING",
  "CONFIRMED",
  "IN_WORKSHOP",
  "READY_FOR_PICKUP",
  "DELIVERED",
  "NO_SHOW",
  "CANCELLED",
] as const;

const updateAppointmentSchema = z.object({
  vehicleId: z.string().optional().nullable(),
  serviceId: z.string().optional().nullable(),
  serviceName: z.string().optional(),
  startTime: z.string().optional(),
  durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
  assignedToId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(STATUSES).optional(),
  force: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, workspaceId } = await requireWorkspaceSession();
    const { id } = await params;
    const existing = await prisma.appointment.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Cita no encontrada" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    if (parsed.data.force && user.role === "EMPLOYEE") {
      return NextResponse.json(
        { error: "Solo el administrador puede forzar citas fuera de horario o capacidad" },
        { status: 403 }
      );
    }

    const newStart = parsed.data.startTime ? new Date(parsed.data.startTime) : existing.startTime;
    const newDuration = parsed.data.durationMinutes ?? existing.durationMinutes;
    const newEnd = new Date(newStart.getTime() + newDuration * 60000);
    const newStatus = parsed.data.status ?? existing.status;

    const timeChanged =
      parsed.data.startTime !== undefined || parsed.data.durationMinutes !== undefined;

    if (timeChanged && !parsed.data.force && !["CANCELLED", "NO_SHOW"].includes(newStatus)) {
      const check = await checkSlotAvailability({
        workspaceId,
        startTime: newStart,
        durationMinutes: newDuration,
        excludeAppointmentId: id,
      });
      if (!check.available) {
        return NextResponse.json(
          { error: check.reason || "Franja no disponible", availability: check },
          { status: 409 }
        );
      }
    }

    let serviceName = parsed.data.serviceName;
    if (parsed.data.serviceId && !serviceName) {
      const svc = await prisma.service.findFirst({
        where: { id: parsed.data.serviceId, workspaceId },
      });
      if (svc) serviceName = svc.name;
    }

    const appointment = await prisma.appointment.update({
      where: { id },
      data: {
        ...(parsed.data.vehicleId !== undefined && { vehicleId: parsed.data.vehicleId || null }),
        ...(parsed.data.serviceId !== undefined && { serviceId: parsed.data.serviceId || null }),
        ...(serviceName !== undefined && { serviceName }),
        startTime: newStart,
        endTime: newEnd,
        durationMinutes: newDuration,
        ...(parsed.data.assignedToId !== undefined && { assignedToId: parsed.data.assignedToId || null }),
        ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
        status: newStatus,
      },
      include: {
        contact: { select: { id: true, name: true, phone: true } },
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        service: { select: { id: true, name: true, durationMinutes: true } },
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    let readyNoticeResult: { sent: boolean; reason?: string } | undefined;
    if (existing.status !== "READY_FOR_PICKUP" && newStatus === "READY_FOR_PICKUP") {
      readyNoticeResult = await sendReadyForPickupNotice(workspaceId, id);
    }

    return NextResponse.json({ appointment, readyNoticeResult });
  } catch {
    return NextResponse.json({ error: "Error al actualizar cita" }, { status: 500 });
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
    const deleted = await prisma.appointment.deleteMany({ where: { id, workspaceId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Cita no encontrada" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar cita" }, { status: 500 });
  }
}
