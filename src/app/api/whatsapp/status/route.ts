import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        name: true,
        ownerPhone: true,
        whatsappConnected: true,
        whatsappDisplayPhone: true,
        metaPhoneNumberId: true,
        metaWabaId: true,
        businessSettings: { select: { phone: true } },
      },
    });

    const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
    return NextResponse.json({
      connected: Boolean(ws?.whatsappConnected),
      displayPhone: ws?.whatsappDisplayPhone ?? null,
      phoneNumberId: ws?.metaPhoneNumberId ?? null,
      wabaId: ws?.metaWabaId ?? null,
      ownerPhone: ws?.ownerPhone || ws?.businessSettings?.phone || "",
      businessName: ws?.name || "Mi Negocio",
      webhookUrl: `${appUrl}/api/webhooks/whatsapp`,
      verifyToken:
        process.env.META_WEBHOOK_VERIFY_TOKEN || "bot-wts-tuappideal-verify-token",
    });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
