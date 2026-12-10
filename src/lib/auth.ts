import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { getPlanLimits, type UserRole, type WorkspaceIndustry } from "./constants";

export const SESSION_COOKIE_NAME = "bot_wts_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarColor: string;
  workspaceId: string | null;
  workspaceName: string | null;
  workspaceIndustry: WorkspaceIndustry | null;
  onboardingCompleted: boolean;
  plan?: string | null;
  planExpiresAt?: string | null;
  sessionId?: string | null;
}

export interface WorkspaceSession {
  user: SessionUser;
  workspaceId: string;
  industry: WorkspaceIndustry;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Configuración de seguridad incompleta: define AUTH_SECRET o JWT_SECRET en las variables de entorno de producción."
      );
    }
    return new TextEncoder().encode("bot-wts-dev-fallback-secret-key-change-me");
  }
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(
  user: SessionUser,
  sessionId?: string | null
): Promise<string> {
  const jwt = new SignJWT({
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarColor: user.avatarColor,
    workspaceId: user.workspaceId,
    workspaceIndustry: user.workspaceIndustry,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d");

  if (sessionId) {
    jwt.setJti(sessionId);
  }

  return jwt.sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<{
  id: string;
  email: string;
  role: UserRole;
  workspaceId: string | null;
  jti: string | null;
} | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub || !payload.email || !payload.role) return null;
    return {
      id: String(payload.sub),
      email: String(payload.email),
      role: payload.role as UserRole,
      workspaceId: payload.workspaceId ? String(payload.workspaceId) : null,
      jti: typeof payload.jti === "string" && payload.jti.trim() ? payload.jti.trim() : null,
    };
  } catch {
    return null;
  }
}

/**
 * Crea una nueva sesión en UserSession y aplica el límite de sesiones activas simultáneas
 * del plan del workspace (expulsando automáticamente las sesiones más antiguas si se excede).
 */
export async function createUserSessionAndEnforceLimit(params: {
  userId: string;
  workspaceId: string | null;
  plan?: string | null;
  userAgent?: string | null;
}): Promise<string> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const created = await prisma.userSession.create({
    data: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      userAgent: params.userAgent ? params.userAgent.slice(0, 240) : null,
      lastSeenAt: now,
      expiresAt,
    },
    select: { id: true },
  });

  if (params.workspaceId) {
    const maxConcurrentSessions = getPlanLimits(params.plan).maxUsers;

    // 1. Limpiar sesiones ya vencidas del workspace
    await prisma.userSession
      .deleteMany({
        where: {
          workspaceId: params.workspaceId,
          expiresAt: { lte: now },
        },
      })
      .catch(() => {});

    // 2. Consultar sesiones activas ordenadas de más antigua a más reciente
    const activeSessions = await prisma.userSession.findMany({
      where: {
        workspaceId: params.workspaceId,
        expiresAt: { gt: now },
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });

    // 3. Si superan el límite del plan (ej. 2 en FREE), expulsar las más antiguas excedentes
    const excessCount = activeSessions.length - maxConcurrentSessions;
    if (excessCount > 0) {
      const idsToEvict = activeSessions
        .slice(0, excessCount)
        .map((s) => s.id)
        .filter((id) => id !== created.id);

      if (idsToEvict.length > 0) {
        await prisma.userSession.deleteMany({
          where: { id: { in: idsToEvict } },
        });
      }
    }
  }

  return created.id;
}

export async function setSessionCookie(
  user: SessionUser,
  sessionId?: string | null
): Promise<void> {
  const token = await createSessionToken(user, sessionId ?? user.sessionId);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function revokeCurrentSession(): Promise<void> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return;
    const decoded = await verifySessionToken(token);
    if (decoded?.jti) {
      await prisma.userSession.deleteMany({
        where: { id: decoded.jti },
      });
    }
  } catch {
    // Silencioso en logout
  }
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export const getSession = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const decoded = await verifySessionToken(token);
  if (!decoded) return null;

  // Validar que la sesión (jti) siga viva en UserSession y no haya sido expulsada
  if (!decoded.jti) {
    try {
      cookieStore.delete(SESSION_COOKIE_NAME);
    } catch {
      // En Server Component de solo lectura no se puede mutar cookies; basta con retornar null
    }
    return null;
  }

  const now = new Date();
  const [sessionRecord, user] = await Promise.all([
    prisma.userSession.findUnique({
      where: { id: decoded.jti },
      select: { id: true, userId: true, expiresAt: true },
    }),
    prisma.user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        avatarColor: true,
        workspaceId: true,
        workspace: {
          select: {
            id: true,
            name: true,
            industry: true,
            active: true,
            onboardingCompleted: true,
            plan: true,
            planExpiresAt: true,
          },
        },
      },
    }),
  ]);

  if (
    !sessionRecord ||
    sessionRecord.userId !== decoded.id ||
    sessionRecord.expiresAt <= now
  ) {
    try {
      cookieStore.delete(SESSION_COOKIE_NAME);
    } catch {
      // Ignorado en RSC
    }
    return null;
  }

  if (!user || !user.active) return null;
  if (user.workspace && !user.workspace.active && user.role !== "SUPER_ADMIN") {
    return null;
  }

  return {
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
    sessionId: sessionRecord.id,
  };
});

export function isWorkspacePlanExpired(user: {
  role: string;
  planExpiresAt?: string | Date | null;
}): boolean {
  if (user.role === "SUPER_ADMIN") return false;
  if (!user.planExpiresAt) return false;
  return new Date() > new Date(user.planExpiresAt);
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHORIZED");
  return session;
}

export async function requireWorkspaceSession(): Promise<WorkspaceSession> {
  const user = await requireSession();
  if (!user.workspaceId) throw new Error("NO_WORKSPACE");
  if (isWorkspacePlanExpired(user)) {
    throw new Error("PLAN_EXPIRED");
  }
  return {
    user,
    workspaceId: user.workspaceId,
    industry: user.workspaceIndustry || "GENERAL",
  };
}

export async function requireWorkspaceAdmin(): Promise<WorkspaceSession> {
  const ctx = await requireWorkspaceSession();
  if (ctx.user.role !== "ADMIN" && ctx.user.role !== "SUPER_ADMIN") {
    throw new Error("FORBIDDEN");
  }
  return ctx;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
  const user = await requireSession();
  if (user.role !== "SUPER_ADMIN") throw new Error("FORBIDDEN");
  return user;
}

export function authErrorResponse(error: unknown, fallbackMessage = "No autenticado") {
  if (error instanceof Error) {
    if (error.message === "PLAN_EXPIRED") {
      return NextResponse.json(
        {
          error: "Tu prueba gratuita o suscripción ha vencido. Activa tu plan para continuar.",
          code: "PLAN_EXPIRED",
        },
        { status: 403 }
      );
    }
    if (error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 401 });
}
