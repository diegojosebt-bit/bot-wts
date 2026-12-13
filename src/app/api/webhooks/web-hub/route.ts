import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPlanLimits } from "@/lib/constants";
import { verifyWebHubWebhookSecret } from "@/lib/web-hub";

export const dynamic = "force-dynamic";

const webHubWebhookSchema = z.object({
  event: z.enum(["subscription.updated", "subscription.paused", "subscription.deleted"]),
  workspaceId: z.string().trim().min(1, "workspaceId requerido"),
  plan: z.enum(["FREE", "PRO", "ENTERPRISE"]).optional(),
  status: z.string().trim().optional().nullable(),
  isPaused: z.boolean().optional(),
  planExpiresAt: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

/**
 * POST /api/webhooks/web-hub
 * Receptor seguro desde WEB-HUB (tuappideal.store) para actualizar suscripciones,
 * pausar/reactivar workspaces o eliminar cuentas (sin tocar TrialHistory).
 */
export async function POST(request: Request) {
  try {
    const headerSecret = request.headers.get("x-webhook-secret");
    if (!verifyWebHubWebhookSecret(headerSecret)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 });
    }

    const parsed = webHubWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const { event, workspaceId, plan, status, isPaused, planExpiresAt } = parsed.data;

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, plan: true, active: true },
    });

    if (!workspace) {
      return NextResponse.json({ error: "Workspace no encontrado" }, { status: 404 });
    }

    if (event === "subscription.updated") {
      if (!plan) {
        return NextResponse.json(
          { error: "El campo plan es obligatorio en subscription.updated" },
          { status: 400 }
        );
      }

      const limits = getPlanLimits(plan);
      const normalizedStatus = (status || "").toLowerCase();
      const nextActive =
        !Boolean(isPaused) &&
        (normalizedStatus === "active" ||
          normalizedStatus === "trial" ||
          normalizedStatus === "grace");

      const parsedExpiresAt = planExpiresAt ? new Date(planExpiresAt) : null;
      const validExpiresAt =
        parsedExpiresAt && !Number.isNaN(parsedExpiresAt.getTime()) ? parsedExpiresAt : null;

      await prisma.workspace.update({
        where: { id: workspaceId },
        data: {
          plan,
          active: nextActive,
          planExpiresAt: validExpiresAt,
          monthlyAiLimit: limits.monthlyAiLimit,
          ...(plan !== "FREE" && workspace.plan === "FREE"
            ? { monthlyAiUsed: 0, monthlyAiResetAt: new Date() }
            : {}),
        },
      });

      // Eliminar sesiones UserSession sobrantes si superan limits.maxUsers
      const now = new Date();
      const activeSessions = await prisma.userSession.findMany({
        where: { workspaceId, expiresAt: { gt: now } },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });

      const excess = activeSessions.length - limits.maxUsers;
      if (excess > 0) {
        const idsToEvict = activeSessions.slice(0, excess).map((s) => s.id);
        await prisma.userSession.deleteMany({
          where: { id: { in: idsToEvict } },
        });
      }

      return NextResponse.json({ ok: true });
    }

    if (event === "subscription.paused") {
      await prisma.workspace.update({
        where: { id: workspaceId },
        data: { active: !Boolean(isPaused) },
      });
      return NextResponse.json({ ok: true });
    }

    if (event === "subscription.deleted") {
      // Borra workspace, usuarios y sesiones en cascada SIN tocar TrialHistory
      await prisma.workspace.delete({
        where: { id: workspaceId },
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[WEB-HUB] Webhook error:", error);
    return NextResponse.json(
      { error: "Error procesando webhook de WEB-HUB" },
      { status: 500 }
    );
  }
}
