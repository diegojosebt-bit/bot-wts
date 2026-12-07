import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireWorkspaceAdmin } from "@/lib/auth";

const updateUserSchema = z.object({
  name: z.string().min(2).optional(),
  role: z.enum(["ADMIN", "EMPLOYEE"]).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).optional().or(z.literal("")),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user: admin, workspaceId } = await requireWorkspaceAdmin();
    const { id } = await params;

    const existing = await prisma.user.findFirst({
      where: { id, workspaceId },
      select: { id: true, role: true, isOwner: true, active: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    // Protección del propietario (isOwner): otro ADMIN no puede editarlo, cambiarle el rol ni desactivarlo
    if (existing.isOwner && existing.id !== admin.id && admin.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "No puedes modificar, cambiar el rol ni desactivar al propietario del negocio" },
        { status: 403 }
      );
    }

    // Prohibir que un ADMIN se desactive o se degrade a sí mismo a EMPLOYEE
    if (id === admin.id && parsed.data.active === false) {
      return NextResponse.json(
        { error: "No puedes desactivar tu propia cuenta de administrador" },
        { status: 400 }
      );
    }

    if (id === admin.id && parsed.data.role === "EMPLOYEE") {
      return NextResponse.json(
        { error: "No puedes degradar tu propio rol de administrador a empleado" },
        { status: 400 }
      );
    }

    // Tampoco puede el propietario perder su rol ADMIN
    if (existing.isOwner && parsed.data.role === "EMPLOYEE") {
      return NextResponse.json(
        { error: "El propietario del negocio no puede perder el rol de administrador" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
    if (parsed.data.role !== undefined) data.role = parsed.data.role;
    if (parsed.data.active !== undefined) data.active = parsed.data.active;
    if (parsed.data.password && parsed.data.password.length >= 6) {
      data.passwordHash = await hashPassword(parsed.data.password);
    }

    const user = await prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isOwner: true,
        active: true,
        avatarColor: true,
        createdAt: true,
      },
    });
    return NextResponse.json({ user });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    return NextResponse.json({ error: "Error al actualizar usuario" }, { status: 500 });
  }
}
