import { after, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createUserSessionAndEnforceLimit, setSessionCookie } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createWorkspaceWithOwner } from "@/lib/workspace-bootstrap";
import { syncWorkspaceToWebHub } from "@/lib/web-hub";
import type { UserRole, WorkspaceIndustry } from "@/lib/constants";

const registerSchema = z.object({
  ownerName: z
    .string()
    .trim()
    .min(2, "Introduce tu nombre")
    .max(100, "El nombre es demasiado largo"),
  email: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido")
    .max(160, "El correo es demasiado largo"),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(100, "La contraseña es demasiado larga"),
  businessName: z
    .string()
    .trim()
    .min(2, "Introduce el nombre de tu negocio")
    .max(120, "El nombre del negocio es demasiado largo"),
  industry: z.enum(["WORKSHOP", "CLINIC", "GENERAL"]).default("WORKSHOP"),
  ownerPhone: z
    .string()
    .trim()
    .max(25, "El teléfono es demasiado largo")
    .refine(
      (v) => !v || /^[+\d\s\-()]{7,25}$/.test(v),
      "Introduce un número de teléfono válido"
    )
    .optional(),
  inviteCode: z.string().trim().max(64, "Código de invitación inválido").optional(),
  website: z.string().optional(),
});

export async function GET() {
  return NextResponse.json({
    inviteRequired: Boolean(process.env.REGISTRATION_INVITE_CODE?.trim()),
  });
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`register:${ip}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Demasiados intentos de registro. Intenta de nuevo en ${Math.ceil(rl.retryAfterSeconds / 60)} min.`,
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

    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const requiredInvite = process.env.REGISTRATION_INVITE_CODE?.trim();
    if (requiredInvite) {
      const provided = (parsed.data.inviteCode || "").trim();
      if (!provided || provided !== requiredInvite) {
        return NextResponse.json(
          { error: "Código de invitación inválido o requerido" },
          { status: 403 }
        );
      }
    }

    const email = parsed.data.email.trim().toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      return NextResponse.json(
        { error: "Ya existe una cuenta registrada con ese correo electrónico" },
        { status: 409 }
      );
    }

    const { workspace, user } = await createWorkspaceWithOwner({
      ownerName: parsed.data.ownerName,
      email,
      password: parsed.data.password,
      businessName: parsed.data.businessName,
      industry: parsed.data.industry as WorkspaceIndustry,
      ownerPhone: parsed.data.ownerPhone,
    });

    // Control permanente anti-abuso de prueba gratis por correo (TrialHistory nunca se borra)
    let effectivePlanExpiresAt = workspace.planExpiresAt;
    const existingTrial = await prisma.trialHistory.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingTrial) {
      effectivePlanExpiresAt = new Date();
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { planExpiresAt: effectivePlanExpiresAt },
      });
    } else {
      await prisma.trialHistory.create({
        data: { email, workspaceId: workspace.id },
      });
    }

    // Sincronización no bloqueante hacia WEB-HUB
    after(async () => {
      await syncWorkspaceToWebHub(workspace.id, "workspace.created");
    });

    const sessionId = await createUserSessionAndEnforceLimit({
      userId: user.id,
      workspaceId: workspace.id,
      plan: workspace.plan,
      userAgent: request.headers.get("user-agent"),
    });

    const sessionUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as UserRole,
      avatarColor: user.avatarColor,
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceIndustry: workspace.industry as WorkspaceIndustry,
      onboardingCompleted: false,
      plan: workspace.plan,
      planExpiresAt: effectivePlanExpiresAt ? effectivePlanExpiresAt.toISOString() : null,
      sessionId,
    };

    await setSessionCookie(sessionUser, sessionId);

    return NextResponse.json({ user: sessionUser, redirectTo: "/onboarding" }, { status: 201 });
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json(
      { error: "No se pudo completar el registro" },
      { status: 500 }
    );
  }
}
