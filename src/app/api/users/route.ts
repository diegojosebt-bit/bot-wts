import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireWorkspaceAdmin } from "@/lib/auth";
import { getPlanLimits } from "@/lib/constants";

const createUserSchema = z.object({
  name: z.string().min(2, "Nombre obligatorio").max(100),
  email: z.string().email("Correo inválido").max(160),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(100),
  role: z.enum(["ADMIN", "EMPLOYEE"]).default("EMPLOYEE"),
  avatarColor: z.string().optional(),
});

const PALETTE = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6"];

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const [workspace, users] = await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } }),
      prisma.user.findMany({
        where: { workspaceId },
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
        orderBy: [{ role: "asc" }, { name: "asc" }],
      }),
    ]);
    const limits = getPlanLimits(workspace?.plan);
    return NextResponse.json({
      users,
      planLimits: {
        maxUsers: limits.maxUsers,
        currentUsers: users.length,
        planLabel: limits.label,
      },
    });
  } catch {
    return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();

    const [workspace, currentUserCount] = await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } }),
      prisma.user.count({ where: { workspaceId } }),
    ]);
    const limits = getPlanLimits(workspace?.plan);
    if (currentUserCount >= limits.maxUsers) {
      return NextResponse.json(
        {
          error: `Tu plan ${limits.label} permite máximo ${limits.maxUsers} usuarios. Amplía tu plan para añadir más empleados.`,
        },
        { status: 403 }
      );
    }
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      return NextResponse.json({ error: "Ya existe un usuario con ese correo" }, { status: 409 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.user.create({
      data: {
        workspaceId,
        name: parsed.data.name.trim(),
        email,
        passwordHash,
        role: parsed.data.role,
        active: true,
        avatarColor: parsed.data.avatarColor || PALETTE[Math.floor(Math.random() * PALETTE.length)],
      },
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
    return NextResponse.json({ user }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Error al crear usuario" }, { status: 500 });
  }
}
