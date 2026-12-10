import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const updateAiSchema = z.object({
  enabled: z.boolean().optional(),
  model: z.string().min(1).optional(),
  temperature: z.coerce.number().min(0).max(2).optional(),
  assistantName: z.string().min(1).optional(),
  tone: z.string().optional(),
  systemPrompt: z.string().optional(),
  instructions: z.string().optional(),
  knowledgeBase: z.string().optional(),
  faqsJson: z.string().optional(),
  outOfHoursMessage: z.string().optional(),
  humanHandoverMinutes: z.coerce.number().int().min(0).max(240).optional(),
});

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const [config, workspace, errorLogs] = await Promise.all([
      prisma.aiConfig.upsert({
        where: { workspaceId },
        update: {},
        create: { workspaceId },
      }),
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { monthlyAiUsed: true, monthlyAiLimit: true, plan: true },
      }),
      prisma.aiErrorLog.findMany({
        where: { workspaceId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    return NextResponse.json({
      config,
      quota: workspace ?? { monthlyAiUsed: 0, monthlyAiLimit: 500, plan: "FREE" },
      openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      errorLogs,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function PATCH(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = updateAiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const config = await prisma.aiConfig.upsert({
      where: { workspaceId },
      update: parsed.data,
      create: { workspaceId, ...parsed.data },
    });

    return NextResponse.json({ config });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json({ error: "Error al guardar configuración IA" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    await prisma.aiErrorLog.deleteMany({ where: { workspaceId } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
}
