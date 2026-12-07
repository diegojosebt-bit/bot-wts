import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";

export async function GET() {
  try {
    const { workspaceId, industry } = await requireWorkspaceSession();
    const [services, users, settings, schedules] = await Promise.all([
      prisma.service.findMany({
        where: { workspaceId, active: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.user.findMany({
        where: { workspaceId, active: true },
        select: { id: true, name: true, email: true, role: true, avatarColor: true },
        orderBy: { name: "asc" },
      }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
      prisma.workshopSchedule.findMany({
        where: { workspaceId },
        orderBy: { dayOfWeek: "asc" },
      }),
    ]);

    return NextResponse.json({ services, users, settings, schedules, industry });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
