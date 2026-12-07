import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { verifyMetaCredentials } from "@/lib/whatsapp/cloud-api";

const configureSchema = z.object({
  phoneNumberId: z.string().min(5, "Introduce el Phone Number ID de Meta"),
  wabaId: z.string().optional().nullable(),
  accessToken: z.string().min(10, "Introduce el Access Token permanente de Meta"),
});

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = configureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const phoneNumberId = parsed.data.phoneNumberId.trim();
    const accessToken = parsed.data.accessToken.trim();
    const wabaId = parsed.data.wabaId?.trim() || null;

    // Check uniqueness across workspaces
    const taken = await prisma.workspace.findFirst({
      where: {
        metaPhoneNumberId: phoneNumberId,
        id: { not: workspaceId },
      },
      select: { id: true },
    });
    if (taken) {
      return NextResponse.json(
        { error: "Ese Phone Number ID ya está vinculado a otro negocio en BOT WTS." },
        { status: 409 }
      );
    }

    const verification = await verifyMetaCredentials(phoneNumberId, accessToken);
    if (!verification.valid) {
      return NextResponse.json(
        { error: verification.error || "Meta rechazó las credenciales proporcionadas" },
        { status: 400 }
      );
    }

    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        connectionType: "meta_cloud",
        metaPhoneNumberId: phoneNumberId,
        metaWabaId: wabaId,
        metaAccessToken: accessToken,
        whatsappDisplayPhone: verification.displayPhoneNumber || phoneNumberId,
        whatsappConnected: true,
      },
      select: {
        whatsappConnected: true,
        whatsappDisplayPhone: true,
        metaPhoneNumberId: true,
        metaWabaId: true,
      },
    });

    return NextResponse.json({
      ok: true,
      connected: updated.whatsappConnected,
      displayPhone: updated.whatsappDisplayPhone,
      verifiedName: verification.verifiedName,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    return NextResponse.json({ error: "Error al configurar WhatsApp Cloud API" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        metaPhoneNumberId: null,
        metaWabaId: null,
        metaAccessToken: null,
        whatsappDisplayPhone: null,
        whatsappConnected: false,
      },
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
}
