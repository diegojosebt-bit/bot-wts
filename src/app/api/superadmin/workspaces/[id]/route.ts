import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSession();
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    if (user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Acceso denegado: solo Super-Admin" },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id || !id.trim()) {
      return NextResponse.json({ error: "ID de empresa inválido" }, { status: 400 });
    }

    const existing = await prisma.workspace.findUnique({
      where: { id },
      select: { id: true, name: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Empresa no encontrada" },
        { status: 404 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // 1. Limpieza en orden seguro de dependencias para evitar errores de llaves foráneas
      await tx.message.deleteMany({ where: { workspaceId: id } });
      await tx.conversation.deleteMany({ where: { workspaceId: id } });
      await tx.appointment.deleteMany({ where: { workspaceId: id } });
      await tx.lead.deleteMany({ where: { workspaceId: id } });
      await tx.vehicle.deleteMany({ where: { workspaceId: id } });
      await tx.contact.deleteMany({ where: { workspaceId: id } });
      await tx.service.deleteMany({ where: { workspaceId: id } });
      await tx.product.deleteMany({ where: { workspaceId: id } });
      await tx.workshopSchedule.deleteMany({ where: { workspaceId: id } });
      await tx.workshopHoliday.deleteMany({ where: { workspaceId: id } });
      await tx.aiErrorLog.deleteMany({ where: { workspaceId: id } });
      await tx.aiUsageLog.deleteMany({ where: { workspaceId: id } });
      await tx.aiConfig.deleteMany({ where: { workspaceId: id } });
      await tx.businessSettings.deleteMany({ where: { workspaceId: id } });
      await tx.userSession.deleteMany({ where: { workspaceId: id } });

      // Nunca eliminar usuarios SUPER_ADMIN; si alguno estuviera vinculado, solo desvincularlo
      await tx.user.updateMany({
        where: { workspaceId: id, role: "SUPER_ADMIN" },
        data: { workspaceId: null },
      });

      // Eliminar usuarios pertenecientes exclusivamente a este workspace
      await tx.user.deleteMany({
        where: {
          workspaceId: id,
          role: { not: "SUPER_ADMIN" },
        },
      });

      // 2. Eliminar finalmente el Workspace
      await tx.workspace.delete({ where: { id } });
    });

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    console.error("SuperAdmin delete workspace error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la empresa" },
      { status: 500 }
    );
  }
}
