import { prisma } from "./prisma";

export interface QuotaReservationResult {
  allowed: boolean;
  reason?: string;
  used: number;
  limit: number;
}

function getStartOfCurrentMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
}

/**
 * Atomic monthly AI quota reservation.
 * Prevents race conditions under concurrent Vercel serverless invocations by using
 * a conditional PostgreSQL UPDATE (`monthlyAiUsed < monthlyAiLimit`).
 */
export async function reserveAiQuota(
  workspaceId: string
): Promise<QuotaReservationResult> {
  const now = new Date();
  const monthStart = getStartOfCurrentMonth(now);

  // 1. Reset counter atomically if monthlyAiResetAt is from a previous month
  await prisma.workspace.updateMany({
    where: {
      id: workspaceId,
      monthlyAiResetAt: { lt: monthStart },
    },
    data: {
      monthlyAiUsed: 0,
      monthlyAiResetAt: now,
    },
  });

  // 2. Read current workspace plan & limits
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      active: true,
      planExpiresAt: true,
      monthlyAiLimit: true,
      monthlyAiUsed: true,
      monthlyTokenLimit: true,
    },
  });

  if (!ws || !ws.active) {
    return { allowed: false, reason: "Cuenta desactivada", used: 0, limit: 0 };
  }

  if (ws.planExpiresAt && now > ws.planExpiresAt) {
    return {
      allowed: false,
      reason:
        "Tu prueba gratuita de 7 días ha vencido. Activa tu plan para reactivar el asistente IA.",
      used: ws.monthlyAiUsed,
      limit: ws.monthlyAiLimit,
    };
  }

  // Optional monthly token budget cap per workspace
  if (ws.monthlyTokenLimit && ws.monthlyTokenLimit > 0) {
    const tokenAgg = await prisma.aiUsageLog.aggregate({
      where: {
        workspaceId,
        createdAt: { gte: monthStart },
      },
      _sum: { totalTokens: true },
    });
    const tokensUsedThisMonth = tokenAgg._sum.totalTokens ?? 0;
    if (tokensUsedThisMonth >= ws.monthlyTokenLimit) {
      return {
        allowed: false,
        reason: `Has alcanzado el tope mensual de tokens de IA (${ws.monthlyTokenLimit.toLocaleString("es-VE")}). Amplía tu plan en tuappideal.store.`,
        used: ws.monthlyAiUsed,
        limit: ws.monthlyAiLimit,
      };
    }
  }

  // 3. Atomic increment guarded by `monthlyAiUsed < ws.monthlyAiLimit`
  const updated = await prisma.workspace.updateMany({
    where: {
      id: workspaceId,
      active: true,
      monthlyAiUsed: { lt: ws.monthlyAiLimit },
    },
    data: {
      monthlyAiUsed: { increment: 1 },
    },
  });

  if (updated.count === 0) {
    return {
      allowed: false,
      reason: `Has alcanzado el límite mensual de ${ws.monthlyAiLimit} respuestas de IA. Amplía tu plan en tuappideal.store.`,
      used: ws.monthlyAiLimit,
      limit: ws.monthlyAiLimit,
    };
  }

  return {
    allowed: true,
    used: ws.monthlyAiUsed + 1,
    limit: ws.monthlyAiLimit,
  };
}

export async function refundAiQuota(workspaceId: string): Promise<void> {
  await prisma.workspace.updateMany({
    where: {
      id: workspaceId,
      monthlyAiUsed: { gt: 0 },
    },
    data: {
      monthlyAiUsed: { decrement: 1 },
    },
  });
}

export async function recordAiUsage(params: {
  workspaceId: string;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}) {
  try {
    await prisma.aiUsageLog.create({
      data: {
        workspaceId: params.workspaceId,
        model: params.model,
        promptTokens: params.promptTokens ?? 0,
        completionTokens: params.completionTokens ?? 0,
        totalTokens: params.totalTokens ?? 0,
      },
    });
  } catch (err) {
    console.error("[BOT WTS] Error guardando AiUsageLog:", err);
  }
}
