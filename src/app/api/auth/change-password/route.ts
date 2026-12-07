import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  requireSession,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";

const changePasswordSchema = z.object({
  name: z.string().min(2, "El nombre debe tener al menos 2 caracteres").optional(),
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(6, "La nueva contraseña debe tener al menos 6 caracteres")
    .optional()
    .or(z.literal("")),
});

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const body = await request.json();
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: session.id },
      select: { id: true, name: true, passwordHash: true },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name && parsed.data.name.trim() !== dbUser.name) {
      data.name = parsed.data.name.trim();
    }

    const wantsPasswordChange = Boolean(parsed.data.newPassword && parsed.data.newPassword.length > 0);
    if (wantsPasswordChange) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: "Debes introducir tu contraseña actual para cambiarla" },
          { status: 400 }
        );
      }
      const validCurrent = await verifyPassword(
        parsed.data.currentPassword,
        dbUser.passwordHash
      );
      if (!validCurrent) {
        return NextResponse.json(
          { error: "La contraseña actual es incorrecta" },
          { status: 400 }
        );
      }
      data.passwordHash = await hashPassword(parsed.data.newPassword!);
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ ok: true, message: "Sin cambios que guardar" });
    }

    const updated = await prisma.user.update({
      where: { id: session.id },
      data,
      select: { id: true, name: true },
    });

    await setSessionCookie({
      ...session,
      name: updated.name,
    });

    return NextResponse.json({
      ok: true,
      name: updated.name,
      passwordChanged: wantsPasswordChange,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    return NextResponse.json({ error: "Error al actualizar perfil" }, { status: 500 });
  }
}
