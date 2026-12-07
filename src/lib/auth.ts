import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import type { UserRole, WorkspaceIndustry } from "./constants";

export const SESSION_COOKIE_NAME = "bot_wts_session";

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

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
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
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<{
  id: string;
  email: string;
  role: UserRole;
  workspaceId: string | null;
} | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub || !payload.email || !payload.role) return null;
    return {
      id: String(payload.sub),
      email: String(payload.email),
      role: payload.role as UserRole,
      workspaceId: payload.workspaceId ? String(payload.workspaceId) : null,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = await createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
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

  const user = await prisma.user.findUnique({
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
        },
      },
    },
  });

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
  };
});

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHORIZED");
  return session;
}

export async function requireWorkspaceSession(): Promise<WorkspaceSession> {
  const user = await requireSession();
  if (!user.workspaceId) throw new Error("NO_WORKSPACE");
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
