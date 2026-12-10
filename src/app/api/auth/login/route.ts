import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createUserSessionAndEnforceLimit,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { UserRole, WorkspaceIndustry } from "@/lib/constants";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido")
    .max(160, "El correo es demasiado largo"),
  password: z
    .string()
    .min(1, "Introduce tu contraseña")
    .max(128, "La contraseña es demasiado larga"),
  website: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Demasiados intentos de inicio de sesión. Intenta de nuevo en ${Math.ceil(rl.retryAfterSeconds / 60)} min.`,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    if (typeof body.website === "string" && body.website.trim().length > 0) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            industry: true,
            active: true,
            plan: true,
            planExpiresAt: true,
            onboardingCompleted: true,
          },
        },
      },
    });

    if (!user || !user.active) {
      return NextResponse.json(
        { error: "Credenciales incorrectas o usuario desactivado" },
        { status: 401 }
      );
    }

    if (user.workspace && !user.workspace.active && user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Tu cuenta de negocio está suspendida. Contacta con soporte en tuappideal.store." },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Credenciales incorrectas o usuario desactivado" },
        { status: 401 }
      );
    }

    const sessionId = await createUserSessionAndEnforceLimit({
      userId: user.id,
      workspaceId: user.workspaceId,
      plan: user.workspace?.plan ?? null,
      userAgent: request.headers.get("user-agent"),
    });

    const sessionUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as UserRole,
      avatarColor: user.avatarColor,
      workspaceId: user.workspaceId,
      workspaceName: user.workspace?.name ?? null,
      workspaceIndustry: (user.workspace?.industry as WorkspaceIndustry) ?? null,
      onboardingCompleted: user.workspace?.onboardingCompleted ?? true,
      plan: user.workspace?.plan ?? null,
      planExpiresAt: user.workspace?.planExpiresAt
        ? user.workspace.planExpiresAt.toISOString()
        : null,
      sessionId,
    };

    await setSessionCookie(sessionUser, sessionId);

    const redirectTo =
      sessionUser.role === "SUPER_ADMIN" && !sessionUser.workspaceId
        ? "/superadmin"
        : !sessionUser.onboardingCompleted
          ? "/onboarding"
          : "/";

    return NextResponse.json({ user: sessionUser, redirectTo });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Error interno al iniciar sesión" },
      { status: 500 }
    );
  }
}
