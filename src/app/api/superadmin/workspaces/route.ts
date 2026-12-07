import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth";
import { getPlanLimits } from "@/lib/constants";

export const dynamic = "force-dynamic";

const patchWorkspaceSchema = z.object({
  workspaceId: z.string().min(1),
  active: z.boolean().optional(),
  plan: z.enum(["FREE", "PRO", "ENTERPRISE"]).optional(),
  monthlyAiLimit: z.coerce.number().int().min(0).max(1000000).optional(),
  resetMonthlyUsed: z.boolean().optional(),
  planExpiresAt: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    await requireSuperAdmin();

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const planFilter = (searchParams.get("plan") || "").trim().toUpperCase();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get("pageSize") || "20", 10) || 20)
    );

    const where: Record<string, unknown> = {};
    if (planFilter === "FREE" || planFilter === "PRO" || planFilter === "ENTERPRISE") {
      where.plan = planFilter;
    }
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
        { whatsappDisplayPhone: { contains: q, mode: "insensitive" } },
        {
          users: {
            some: {
              email: { contains: q, mode: "insensitive" },
            },
          },
        },
      ];
    }

    const [
      total,
      workspaces,
      totalWorkspaces,
      activeWorkspaces,
      connectedWhatsApps,
      aiUsedAgg,
      tokenAgg,
    ] = await Promise.all([
      prisma.workspace.count({ where }),
      prisma.workspace.findMany({
        where,
        include: {
          _count: {
            select: {
              users: true,
              contacts: true,
              appointments: true,
              conversations: true,
            },
          },
          users: {
            where: { role: "ADMIN" },
            select: { name: true, email: true },
            take: 1,
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.workspace.count(),
      prisma.workspace.count({ where: { active: true } }),
      prisma.workspace.count({ where: { whatsappConnected: true } }),
      prisma.workspace.aggregate({ _sum: { monthlyAiUsed: true } }),
      prisma.aiUsageLog.aggregate({
        _sum: { totalTokens: true },
        _count: { id: true },
      }),
    ]);

    const mapped = workspaces.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      industry: w.industry,
      plan: w.plan,
      active: w.active,
      onboardingCompleted: w.onboardingCompleted,
      ownerPhone: w.ownerPhone,
      ownerEmail: w.users[0]?.email ?? null,
      ownerName: w.users[0]?.name ?? null,
      planExpiresAt: w.planExpiresAt,
      monthlyAiUsed: w.monthlyAiUsed,
      monthlyAiLimit: w.monthlyAiLimit,
      whatsappConnected: w.whatsappConnected,
      whatsappDisplayPhone: w.whatsappDisplayPhone,
      createdAt: w.createdAt,
      counts: w._count,
    }));

    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    return NextResponse.json({
      items: mapped,
      workspaces: mapped,
      total,
      page,
      pageSize,
      totalPages,
      totals: {
        totalWorkspaces,
        activeWorkspaces,
        connectedWhatsApps,
        totalAiUsedThisMonth: aiUsedAgg._sum.monthlyAiUsed ?? 0,
        totalTokensAllTime: tokenAgg._sum.totalTokens ?? 0,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo Super-Admin" }, { status: 403 });
    }
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function PATCH(request: Request) {
  try {
    await requireSuperAdmin();
    const body = await request.json();
    const parsed = patchWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.active !== undefined) data.active = parsed.data.active;
    if (parsed.data.plan !== undefined) {
      data.plan = parsed.data.plan;
      const limits = getPlanLimits(parsed.data.plan);
      if (parsed.data.monthlyAiLimit === undefined) {
        data.monthlyAiLimit = limits.monthlyAiLimit;
      }
      if (parsed.data.planExpiresAt === undefined) {
        data.planExpiresAt =
          parsed.data.plan === "FREE"
            ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            : null;
      }
    }
    if (parsed.data.monthlyAiLimit !== undefined) data.monthlyAiLimit = parsed.data.monthlyAiLimit;
    if (parsed.data.resetMonthlyUsed) {
      data.monthlyAiUsed = 0;
      data.monthlyAiResetAt = new Date();
    }
    if (parsed.data.planExpiresAt !== undefined) {
      data.planExpiresAt = parsed.data.planExpiresAt ? new Date(parsed.data.planExpiresAt) : null;
    }

    const updated = await prisma.workspace.update({
      where: { id: parsed.data.workspaceId },
      data,
    });

    return NextResponse.json({ workspace: updated });
  } catch {
    return NextResponse.json({ error: "Error actualizando negocio" }, { status: 500 });
  }
}
