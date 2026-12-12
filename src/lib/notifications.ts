import { prisma } from "./prisma";
import { sendWorkspaceWhatsAppText } from "./whatsapp/cloud-api";
import { DEFAULT_TIMEZONE } from "./constants";
import { formatDateES, formatTimeES } from "./utils";
import { buildZonedDate } from "./availability";
import { toZonedTime } from "date-fns-tz";

function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? "");
}

async function sendAndLogSystemWhatsApp(
  workspaceId: string,
  contactId: string,
  phone: string,
  text: string,
  options?: { allowAppointmentReminder?: boolean }
): Promise<boolean> {
  const result = await sendWorkspaceWhatsAppText(workspaceId, phone, text, {
    allowAppointmentReminder: options?.allowAppointmentReminder,
  });
  if (!result.sent) return false;

  const now = result.sentAt ?? new Date();
  const storedWaMessageId =
    result.waMessageIds && result.waMessageIds.length > 0
      ? result.waMessageIds.join(",")
      : (result.waMessageId ?? null);

  let conversation = await prisma.conversation.findFirst({
    where: { workspaceId, contactId },
  });

  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        workspaceId,
        contactId,
        whatsappWaId: phone,
        status: "OPEN",
        aiEnabled: true,
        lastBotReplyAt: now,
        lastMessageAt: now,
        lastMessagePreview: text.slice(0, 140),
      },
    });
  } else {
    conversation = await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastBotReplyAt: now,
        lastMessageAt: now,
        lastMessagePreview: text.slice(0, 140),
      },
    });
  }

  await prisma.message.create({
    data: {
      workspaceId,
      conversationId: conversation.id,
      waMessageId: storedWaMessageId,
      direction: "OUTBOUND",
      senderType: "AI",
      content: text,
      status: "SENT",
    },
  });

  return true;
}

export async function sendReadyForPickupNotice(
  workspaceId: string,
  appointmentId: string
): Promise<{ sent: boolean; reason?: string }> {
  const [business, appt] = await Promise.all([
    prisma.businessSettings.findUnique({ where: { workspaceId } }),
    prisma.appointment.findFirst({
      where: { id: appointmentId, workspaceId },
      include: { contact: true, vehicle: true },
    }),
  ]);

  if (!business?.readyNoticeEnabled || !appt || appt.readyNoticeSentAt) {
    return { sent: false, reason: "Aviso desactivado o ya enviado" };
  }

  const tz = business.timezone || DEFAULT_TIMEZONE;
  const vehicleText = appt.vehicle
    ? `${appt.vehicle.brand} ${appt.vehicle.model} (${appt.vehicle.plate})`
    : "tu servicio";

  const text = renderTemplate(business.readyNoticeTemplate, {
    nombre: appt.contact.name.split(" ")[0],
    vehiculo: vehicleText,
    negocio: business.name,
    taller: business.name,
    fecha: formatDateES(appt.startTime, undefined, tz),
    hora: formatTimeES(appt.startTime, tz),
    servicio: appt.serviceName,
  });

  const ok = await sendAndLogSystemWhatsApp(
    workspaceId,
    appt.contactId,
    appt.contact.phone,
    text
  );
  if (ok) {
    await prisma.appointment.update({
      where: { id: appt.id },
      data: { readyNoticeSentAt: new Date() },
    });
    return { sent: true };
  }
  return { sent: false, reason: "WhatsApp no conectado" };
}

export async function runAllWorkspacesReminders(): Promise<{
  checkedWorkspaces: number;
  remindersSent: number;
}> {
  const now = new Date();
  const workspaces = await prisma.workspace.findMany({
    where: {
      active: true,
      whatsappConnected: true,
      OR: [{ planExpiresAt: null }, { planExpiresAt: { gt: now } }],
    },
    include: { businessSettings: true },
  });

  let remindersSent = 0;

  for (const ws of workspaces) {
    const business = ws.businessSettings;
    if (!business?.reminderEnabled) continue;

    // Evaluar fecha y hora local según la zona horaria individual de cada negocio (ventana amplia hasta 20:00)
    const tz = business.timezone || DEFAULT_TIMEZONE;
    const nowZoned = toZonedTime(now, tz);
    const localHour = nowZoned.getHours();
    if (localHour < business.reminderHour || localHour > 20) continue;

    const tomorrow = new Date(nowZoned);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const y = tomorrow.getFullYear();
    const m = String(tomorrow.getMonth() + 1).padStart(2, "0");
    const d = String(tomorrow.getDate()).padStart(2, "0");
    const tomorrowKey = `${y}-${m}-${d}`;
    const dayStart = buildZonedDate(tomorrowKey, "00:00", tz);
    const dayEnd = buildZonedDate(tomorrowKey, "23:59", tz);

    const upcoming = await prisma.appointment.findMany({
      where: {
        workspaceId: ws.id,
        startTime: { gte: dayStart, lte: dayEnd },
        status: { in: ["PENDING", "CONFIRMED"] },
        reminderSentAt: null,
      },
      include: { contact: true, vehicle: true },
    });

    for (const appt of upcoming) {
      const vehicleText = appt.vehicle
        ? `${appt.vehicle.brand} ${appt.vehicle.model} (${appt.vehicle.plate})`
        : "tu servicio";
      const text = renderTemplate(business.reminderTemplate, {
        nombre: appt.contact.name.split(" ")[0],
        vehiculo: vehicleText,
        negocio: business.name,
        taller: business.name,
        fecha: formatDateES(appt.startTime, undefined, tz),
        hora: formatTimeES(appt.startTime, tz),
        servicio: appt.serviceName,
      });

      const ok = await sendAndLogSystemWhatsApp(
        ws.id,
        appt.contactId,
        appt.contact.phone,
        text,
        { allowAppointmentReminder: true }
      );
      if (ok) {
        await prisma.appointment.update({
          where: { id: appt.id },
          data: { reminderSentAt: new Date() },
        });
        remindersSent += 1;
      }
    }
  }

  return { checkedWorkspaces: workspaces.length, remindersSent };
}
