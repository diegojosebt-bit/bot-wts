import { NextResponse } from "next/server";
import { z } from "zod";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { runAiTurn } from "@/lib/ai-engine";

const testSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1),
      })
    )
    .min(1),
});

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Mensajes inválidos" }, { status: 400 });
    }

    const result = await runAiTurn({
      workspaceId,
      messages: parsed.data.messages.slice(-20),
      dryRun: true,
    });

    if (result.error) {
      return NextResponse.json(
        { error: result.error, toolsUsed: result.toolsUsed, quotaExceeded: result.quotaExceeded },
        { status: result.quotaExceeded ? 429 : 400 }
      );
    }

    return NextResponse.json({
      reply: result.reply,
      toolsUsed: result.toolsUsed,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json({ error: "Error en prueba del asistente" }, { status: 500 });
  }
}
