import { prisma } from "./prisma";
import { DEFAULT_TIMEZONE } from "./constants";
import { getZonedDateKey } from "./utils";
import { fromZonedTime, toZonedTime } from "date-fns-tz";

export interface TimeSlot {
  start: string;
  end: string;
  label: string;
  availableLifts: number;
}

export interface AvailabilityCheckResult {
  available: boolean;
  reason?: string;
  concurrentCount: number;
  maxConcurrent: number;
}

function parseHHMM(hhmm: string): { hour: number; minute: number } {
  const [h, m] = hhmm.split(":").map(Number);
  return { hour: h || 0, minute: m || 0 };
}

export function buildZonedDate(
  dateStr: string,
  hhmm: string,
  timezone: string = DEFAULT_TIMEZONE
): Date {
  return fromZonedTime(`${dateStr}T${hhmm}:00`, timezone);
}

export async function checkSlotAvailability(params: {
  workspaceId: string;
  startTime: Date;
  durationMinutes: number;
  excludeAppointmentId?: string;
}): Promise<AvailabilityCheckResult> {
  const { workspaceId, startTime, durationMinutes, excludeAppointmentId } = params;
  const endTime = new Date(startTime.getTime() + durationMinutes * 60000);

  const [settings, schedules, holidays] = await Promise.all([
    prisma.businessSettings.findUnique({ where: { workspaceId } }),
    prisma.workshopSchedule.findMany({ where: { workspaceId } }),
    prisma.workshopHoliday.findMany({ where: { workspaceId } }),
  ]);

  const timezone = settings?.timezone || DEFAULT_TIMEZONE;
  const maxConcurrent = settings?.maxConcurrentAppointments ?? 2;
  const dateStr = getZonedDateKey(startTime, timezone);

  const holiday = holidays.find((h) => h.date === dateStr);
  if (holiday) {
    return {
      available: false,
      reason: `Cerrado el ${dateStr} por festivo (${holiday.name}).`,
      concurrentCount: 0,
      maxConcurrent,
    };
  }

  const zonedStart = toZonedTime(startTime, timezone);
  const zonedEnd = toZonedTime(endTime, timezone);
  const dayOfWeek = zonedStart.getDay();
  const schedule = schedules.find((s) => s.dayOfWeek === dayOfWeek);

  if (!schedule || !schedule.isOpen) {
    return {
      available: false,
      reason: "El negocio permanece cerrado ese día.",
      concurrentCount: 0,
      maxConcurrent,
    };
  }

  const startMin = zonedStart.getHours() * 60 + zonedStart.getMinutes();
  const endMin = zonedEnd.getHours() * 60 + zonedEnd.getMinutes();

  const mStart = parseHHMM(schedule.morningStart);
  const mEnd = parseHHMM(schedule.morningEnd);
  const inMorning =
    startMin >= mStart.hour * 60 + mStart.minute &&
    endMin <= mEnd.hour * 60 + mEnd.minute;

  let inAfternoon = false;
  if (schedule.afternoonStart && schedule.afternoonEnd) {
    const aStart = parseHHMM(schedule.afternoonStart);
    const aEnd = parseHHMM(schedule.afternoonEnd);
    inAfternoon =
      startMin >= aStart.hour * 60 + aStart.minute &&
      endMin <= aEnd.hour * 60 + aEnd.minute;
  }

  if (!inMorning && !inAfternoon) {
    const horarioText = schedule.afternoonStart
      ? `${schedule.morningStart}-${schedule.morningEnd} y ${schedule.afternoonStart}-${schedule.afternoonEnd}`
      : `${schedule.morningStart}-${schedule.morningEnd}`;
    return {
      available: false,
      reason: `Fuera de horario (${horarioText}).`,
      concurrentCount: 0,
      maxConcurrent,
    };
  }

  const overlapping = await prisma.appointment.findMany({
    where: {
      workspaceId,
      id: excludeAppointmentId ? { not: excludeAppointmentId } : undefined,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      startTime: { lt: endTime },
      endTime: { gt: startTime },
    },
    select: { id: true, startTime: true, endTime: true },
  });

  let maxPeak = 0;
  for (let t = startTime.getTime(); t < endTime.getTime(); t += 15 * 60000) {
    const stepEnd = Math.min(t + 15 * 60000, endTime.getTime());
    const count = overlapping.filter(
      (a) => a.startTime.getTime() < stepEnd && a.endTime.getTime() > t
    ).length;
    if (count > maxPeak) maxPeak = count;
  }

  if (maxPeak >= maxConcurrent) {
    return {
      available: false,
      reason: `Capacidad completa en esa franja (${maxConcurrent} puestos / citas simultáneas ocupadas).`,
      concurrentCount: maxPeak,
      maxConcurrent,
    };
  }

  return {
    available: true,
    concurrentCount: maxPeak,
    maxConcurrent,
  };
}

export async function getAvailableSlotsForDate(
  workspaceId: string,
  dateStr: string,
  durationMinutes = 60
): Promise<{
  date: string;
  isOpen: boolean;
  reason?: string;
  slots: TimeSlot[];
}> {
  const [settings, schedules, holidays] = await Promise.all([
    prisma.businessSettings.findUnique({ where: { workspaceId } }),
    prisma.workshopSchedule.findMany({ where: { workspaceId } }),
    prisma.workshopHoliday.findMany({ where: { workspaceId } }),
  ]);

  const timezone = settings?.timezone || DEFAULT_TIMEZONE;
  const maxConcurrent = settings?.maxConcurrentAppointments ?? 2;
  const holiday = holidays.find((h) => h.date === dateStr);
  if (holiday) {
    return { date: dateStr, isOpen: false, reason: `Festivo: ${holiday.name}`, slots: [] };
  }

  const sampleStart = buildZonedDate(dateStr, "12:00", timezone);
  const dayOfWeek = toZonedTime(sampleStart, timezone).getDay();
  const schedule = schedules.find((s) => s.dayOfWeek === dayOfWeek);

  if (!schedule || !schedule.isOpen) {
    return { date: dateStr, isOpen: false, reason: "Cerrado", slots: [] };
  }

  const dayStart = buildZonedDate(dateStr, "00:00", timezone);
  const dayEnd = buildZonedDate(dateStr, "23:59", timezone);

  const dayAppointments = await prisma.appointment.findMany({
    where: {
      workspaceId,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      startTime: { gte: dayStart, lte: dayEnd },
    },
    select: { startTime: true, endTime: true },
  });

  const blocks: Array<{ start: string; end: string }> = [
    { start: schedule.morningStart, end: schedule.morningEnd },
  ];
  if (schedule.afternoonStart && schedule.afternoonEnd) {
    blocks.push({ start: schedule.afternoonStart, end: schedule.afternoonEnd });
  }

  const now = Date.now();
  const slots: TimeSlot[] = [];

  for (const block of blocks) {
    const bStart = parseHHMM(block.start);
    const bEnd = parseHHMM(block.end);
    const startMins = bStart.hour * 60 + bStart.minute;
    const endMins = bEnd.hour * 60 + bEnd.minute;

    for (let m = startMins; m + durationMinutes <= endMins; m += 30) {
      const hh = String(Math.floor(m / 60)).padStart(2, "0");
      const mm = String(m % 60).padStart(2, "0");
      const slotStart = buildZonedDate(dateStr, `${hh}:${mm}`, timezone);
      const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60000);

      if (slotStart.getTime() < now + 15 * 60000) continue;

      let maxPeak = 0;
      for (let t = slotStart.getTime(); t < slotEnd.getTime(); t += 15 * 60000) {
        const stepEnd = Math.min(t + 15 * 60000, slotEnd.getTime());
        const count = dayAppointments.filter(
          (a) => a.startTime.getTime() < stepEnd && a.endTime.getTime() > t
        ).length;
        if (count > maxPeak) maxPeak = count;
      }

      if (maxPeak < maxConcurrent) {
        slots.push({
          start: slotStart.toISOString(),
          end: slotEnd.toISOString(),
          label: `${hh}:${mm}`,
          availableLifts: maxConcurrent - maxPeak,
        });
      }
    }
  }

  return { date: dateStr, isOpen: true, slots };
}
