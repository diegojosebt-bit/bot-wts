import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user, workspaceId } = await requireWorkspaceSession();
    const { searchParams } = new URL(request.url);
    const filter = searchParams.get("filter") || "all";
    const statusParam = (searchParams.get("status") || "").toUpperCase();
    const q = (searchParams.get("q") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get("pageSize") || "30", 10) || 30)
    );

    const where: Record<string, unknown> = { workspaceId };

    // Soporte explícito para status (OPEN, PENDING, RESOLVED, ALL) + filter (mine, unassigned, ai, attention, resolved, all)
    if (statusParam === "RESOLVED" || filter === "resolved") {
      where.status = "RESOLVED";
    } else if (statusParam === "OPEN" || (!statusParam && filter !== "resolved")) {
      where.status = "OPEN";
    }

    if (filter === "mine") {
      where.status = "OPEN";
      where.assignedToId = user.id;
    } else if (filter === "unassigned") {
      where.status = "OPEN";
      where.assignedToId = null;
    } else if (filter === "ai") {
      where.status = "OPEN";
      where.aiEnabled = true;
    } else if (filter === "attention" || statusParam === "PENDING") {
      where.status = "OPEN";
      where.needsAttention = true;
    }

    if (q) {
      where.contact = {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
          {
            vehicles: {
              some: {
                plate: { contains: q, mode: "insensitive" },
              },
            },
          },
        ],
      };
    }

    const [
      total,
      items,
      mineCount,
      unassignedCount,
      allOpenCount,
      aiCount,
      attentionCount,
      resolvedCount,
      unreadAgg,
    ] = await Promise.all([
      prisma.conversation.count({ where }),
      prisma.conversation.findMany({
        where,
        select: {
          id: true,
          contactId: true,
          status: true,
          aiEnabled: true,
          needsAttention: true,
          attentionReason: true,
          assignedToId: true,
          unreadCount: true,
          lastMessageAt: true,
          lastMessagePreview: true,
          contact: {
            select: {
              id: true,
              name: true,
              phone: true,
              vehicles: { select: { id: true, plate: true, brand: true, model: true } },
              leads: {
                select: { id: true, stage: true },
                orderBy: { updatedAt: "desc" },
                take: 1,
              },
            },
          },
          assignedTo: { select: { id: true, name: true, avatarColor: true } },
        },
        orderBy: { lastMessageAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "OPEN", assignedToId: user.id },
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "OPEN", assignedToId: null },
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "OPEN" },
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "OPEN", aiEnabled: true },
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "OPEN", needsAttention: true },
      }),
      prisma.conversation.count({
        where: { workspaceId, status: "RESOLVED" },
      }),
      prisma.conversation.aggregate({
        where: { workspaceId, status: "OPEN" },
        _sum: { unreadCount: true },
      }),
    ]);

    const counts = {
      mine: mineCount,
      unassigned: unassignedCount,
      all: allOpenCount,
      ai: aiCount,
      attention: attentionCount,
      resolved: resolvedCount,
      unreadTotal: unreadAgg._sum.unreadCount || 0,
    };

    const hasMore = page * pageSize < total;

    return NextResponse.json({
      items,
      conversations: items,
      total,
      page,
      pageSize,
      hasMore,
      counts,
    });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
