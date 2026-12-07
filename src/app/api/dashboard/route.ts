import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getZonedDateKey } from "@/lib/utils";
import { buildZonedDate } from "@/lib/availability";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceSession();

    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);

    // Primera tanda en paralelo (incluye workspace + businessSettings.timezone + aiConfig.enabled + conteos SQL)
    const [
      workspace,
      recentConversations,
      recentAppointments,
      waitingHuman,
      appointmentsByAi,
      leadsNewCount,
      aiMessageConvIds,
      allOutboundConvIds,
      attentionConversations,
    ] = await Promise.all([
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: {
          whatsappConnected: true,
          whatsappDisplayPhone: true,
          monthlyAiUsed: true,
          monthlyAiLimit: true,
          plan: true,
          industry: true,
          businessSettings: { select: { timezone: true, currency: true } },
          aiConfig: { select: { enabled: true } },
        },
      }),
      // Solo últimos 30 días para gráfico, KPIs recientes y promedio de 1ª respuesta
      prisma.conversation.findMany({
        where: { workspaceId, lastMessageAt: { gte: thirtyDaysAgo } },
        select: {
          firstInboundAt: true,
          firstResponseAt: true,
          lastMessageAt: true,
        },
      }),
      // Solo citas de los últimos 30 días o futuras (no canceladas)
      prisma.appointment.findMany({
        where: {
          workspaceId,
          status: { notIn: ["CANCELLED"] },
          OR: [{ startTime: { gte: thirtyDaysAgo } }, { createdAt: { gte: thirtyDaysAgo } }],
        },
        select: {
          startTime: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "OPEN", needsAttention: true },
      }),
      prisma.appointment.count({
        where: { workspaceId, status: { notIn: ["CANCELLED"] }, origin: "AI" },
      }),
      prisma.lead.count({ where: { workspaceId, stage: "NEW" } }),
      prisma.message.findMany({
        where: {
          workspaceId,
          direction: "OUTBOUND",
          senderType: "AI",
          isInternalNote: false,
          createdAt: { gte: thirtyDaysAgo },
        },
        select: { conversationId: true },
        distinct: ["conversationId"],
      }),
      prisma.message.findMany({
        where: {
          workspaceId,
          direction: "OUTBOUND",
          isInternalNote: false,
          createdAt: { gte: thirtyDaysAgo },
        },
        select: { conversationId: true },
        distinct: ["conversationId"],
      }),
      prisma.conversation.findMany({
        where: { workspaceId, status: "OPEN", needsAttention: true },
        select: {
          id: true,
          contactId: true,
          attentionReason: true,
          lastMessageAt: true,
          contact: { select: { id: true, name: true, phone: true } },
        },
        orderBy: { lastMessageAt: "desc" },
        take: 5,
      }),
    ]);

    const tz = workspace?.businessSettings?.timezone || DEFAULT_TIMEZONE;
    const todayKey = getZonedDateKey(now, tz);
    const todayStart = buildZonedDate(todayKey, "00:00", tz);
    const todayEnd = buildZonedDate(todayKey, "23:59", tz);

    const upcomingAppointments = await prisma.appointment.findMany({
      where: {
        workspaceId,
        startTime: { gte: todayStart },
        status: { notIn: ["CANCELLED", "DELIVERED", "NO_SHOW"] },
      },
      select: {
        id: true,
        serviceName: true,
        startTime: true,
        origin: true,
        status: true,
        contact: { select: { id: true, name: true } },
        vehicle: { select: { plate: true, brand: true, model: true } },
      },
      orderBy: { startTime: "asc" },
      take: 6,
    });

    const conversationsToday = recentConversations.filter(
      (c) => c.lastMessageAt >= todayStart && c.lastMessageAt <= todayEnd
    ).length;
    const conversationsWeek = recentConversations.filter((c) => c.lastMessageAt >= weekAgo).length;

    const aiHandledPct =
      allOutboundConvIds.length > 0
        ? Math.round((aiMessageConvIds.length / allOutboundConvIds.length) * 100)
        : 0;

    const responseDiffs = recentConversations
      .filter((c) => c.firstInboundAt && c.firstResponseAt && c.firstResponseAt >= c.firstInboundAt)
      .map((c) => (c.firstResponseAt!.getTime() - c.firstInboundAt!.getTime()) / 1000);
    const avgFirstResponseSec =
      responseDiffs.length > 0
        ? Math.round(responseDiffs.reduce((a, b) => a + b, 0) / responseDiffs.length)
        : 0;

    const appointmentsToday = recentAppointments.filter(
      (a) => a.startTime >= todayStart && a.startTime <= todayEnd
    ).length;
    const appointmentsUpcoming = recentAppointments.filter(
      (a) => a.startTime >= todayStart && !["DELIVERED", "NO_SHOW"].includes(a.status)
    ).length;

    const chartMap = new Map<string, { date: string; label: string; conversaciones: number; citas: number }>();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = getZonedDateKey(d, tz);
      const label = new Intl.DateTimeFormat("es-419", {
        day: "2-digit",
        month: "short",
      }).format(d);
      chartMap.set(key, { date: key, label, conversaciones: 0, citas: 0 });
    }

    for (const c of recentConversations) {
      const key = getZonedDateKey(c.lastMessageAt, tz);
      const entry = chartMap.get(key);
      if (entry) entry.conversaciones += 1;
    }

    for (const a of recentAppointments) {
      const refDate = a.startTime >= thirtyDaysAgo && a.startTime <= todayEnd ? a.startTime : a.createdAt;
      if (refDate >= thirtyDaysAgo) {
        const key = getZonedDateKey(refDate, tz);
        const entry = chartMap.get(key);
        if (entry) entry.citas += 1;
      }
    }

    return NextResponse.json({
      kpis: {
        conversationsToday,
        conversationsWeek,
        aiHandledPct,
        appointmentsToday,
        appointmentsUpcoming,
        appointmentsByAi,
        leadsNewCount,
        avgFirstResponseSec,
        waitingHuman,
      },
      quota: {
        used: workspace?.monthlyAiUsed ?? 0,
        limit: workspace?.monthlyAiLimit ?? 25,
        plan: workspace?.plan ?? "FREE",
      },
      status: {
        whatsappConnected: Boolean(workspace?.whatsappConnected),
        whatsappDisplayPhone: workspace?.whatsappDisplayPhone ?? null,
        aiEnabled: Boolean(workspace?.aiConfig?.enabled),
      },
      chart30Days: Array.from(chartMap.values()),
      attentionConversations,
      upcomingAppointments,
    });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
