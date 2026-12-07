import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { sendWorkspaceWhatsAppText } from "@/lib/whatsapp/cloud-api";
import { normalizePhone } from "@/lib/utils";

const testMsgSchema = z.object({
  to: z.string().min(7, "Introduce un número de WhatsApp destino válido"),
});

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = testMsgSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Número destino inválido" },
        { status: 400 }
      );
    }

    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { name: true, whatsappConnected: true, qrStatus: true },
    });

    if (!ws?.whatsappConnected && ws?.qrStatus !== "connected") {
      return NextResponse.json(
        { error: "Primero debes conectar tu WhatsApp por Código QR o Meta Cloud API" },
        { status: 400 }
      );
    }

    const normalizedTo = normalizePhone(parsed.data.to);
    const text = `¡Hola! Tu asistente BOT WTS de ${ws.name} ya está conectado y listo para atender clientes.`;
    const result = await sendWorkspaceWhatsAppText(workspaceId, normalizedTo, text, {
      bypassReactiveWindowForSelfTest: true,
    });

    if (!result.sent) {
      return NextResponse.json(
        { error: result.error || "Meta rechazó el envío del mensaje de prueba" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      waMessageId: result.waMessageId,
      sentTo: normalizedTo,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json({ error: "Error enviando mensaje de prueba" }, { status: 500 });
  }
}
