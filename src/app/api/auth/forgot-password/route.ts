import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { sendPasswordResetEmail } from "@/lib/mailer";

export const dynamic = "force-dynamic";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;
const COOLDOWN_24H_MS = 24 * 60 * 60 * 1000;
const TOKEN_TTL_30M_MS = 30 * 60 * 1000;

const UNIFORM_SUCCESS_MESSAGE =
  "Si el correo está registrado y disponible para recuperación, enviamos un enlace válido por 30 minutos. Por seguridad, solo se permite una solicitud cada 24 horas.";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`forgot-password:${ip}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Demasiados intentos. Espera 15 minutos antes de volver a intentarlo." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    // Honeypot anti-bot
    if (typeof body.website === "string" && body.website.trim().length > 0) {
      return NextResponse.json({ ok: true, message: UNIFORM_SUCCESS_MESSAGE });
    }

    if (typeof body.email !== "string") {
      return NextResponse.json(
        { error: "Introduce un correo electrónico válido" },
        { status: 400 }
      );
    }

    if (CONTROL_CHARS_REGEX.test(body.email)) {
      return NextResponse.json(
        { error: "Correo electrónico inválido" },
        { status: 400 }
      );
    }

    const email = body.email.trim().toLowerCase();
    if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Introduce un correo electrónico válido" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        active: true,
        lastPasswordResetAt: true,
      },
    });

    // Respuesta uniforme anti-enumeración si no existe o está desactivado
    if (!user || !user.active) {
      return NextResponse.json({ ok: true, message: UNIFORM_SUCCESS_MESSAGE });
    }

    // Regla estricta de enfriamiento de 24 horas (protege cuota SMTP Gmail y buzón del cliente)
    if (
      user.lastPasswordResetAt &&
      Date.now() - new Date(user.lastPasswordResetAt).getTime() < COOLDOWN_24H_MS
    ) {
      return NextResponse.json({ ok: true, message: UNIFORM_SUCCESS_MESSAGE });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const resetTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const now = new Date();
    const resetTokenExpires = new Date(now.getTime() + TOKEN_TTL_30M_MS);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetTokenHash,
        resetTokenExpires,
        resetAttempts: 0,
        lastPasswordResetAt: now,
      },
    });

    const baseUrl = (
      process.env.APP_URL ||
      request.headers.get("origin") ||
      "https://tuappideal.store"
    ).replace(/\/+$/, "");
    const resetUrl = `${baseUrl}/restablecer-clave?token=${rawToken}`;

    try {
      await sendPasswordResetEmail(user.email, user.name, resetUrl);
    } catch (mailError) {
      console.error("Error enviando correo de recuperación:", mailError);
      // Si el correo falló por configuración SMTP, revertimos el cooldown para no bloquear 24h al usuario
      await prisma.user
        .update({
          where: { id: user.id },
          data: {
            resetTokenHash: null,
            resetTokenExpires: null,
            lastPasswordResetAt: user.lastPasswordResetAt,
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({ ok: true, message: UNIFORM_SUCCESS_MESSAGE });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json(
      { error: "No se pudo procesar la solicitud" },
      { status: 500 }
    );
  }
}
