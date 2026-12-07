import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const TOKEN_HEX_64_REGEX = /^[a-f0-9]{64}$/;
const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;
const HAS_LETTER_REGEX = /[A-Za-zÁÉÍÓÚáéíóúÑñ]/;
const HAS_NUMBER_REGEX = /\d/;
const MAX_RESET_ATTEMPTS = 5;

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`reset-password:${ip}`, 5, 15 * 60 * 1000);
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

    const token = typeof body.token === "string" ? body.token.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    // Validación estricta del token (64 hex) sin tocar la base de datos si no cumple formato
    if (!TOKEN_HEX_64_REGEX.test(token)) {
      return NextResponse.json(
        { error: "El enlace es inválido o ha expirado. Solicita uno nuevo." },
        { status: 400 }
      );
    }

    // Validación estricta de contraseña (8-72 chars por límite seguro de bcrypt + letra y número)
    if (
      password.length < 8 ||
      password.length > 72 ||
      CONTROL_CHARS_REGEX.test(password) ||
      !HAS_LETTER_REGEX.test(password) ||
      !HAS_NUMBER_REGEX.test(password)
    ) {
      return NextResponse.json(
        {
          error:
            "La contraseña debe tener entre 8 y 72 caracteres e incluir al menos una letra y un número.",
        },
        { status: 400 }
      );
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const now = new Date();

    const user = await prisma.user.findFirst({
      where: {
        resetTokenHash: tokenHash,
        active: true,
        resetTokenExpires: { gt: now },
      },
      select: {
        id: true,
        resetTokenHash: true,
        resetAttempts: true,
      },
    });

    if (!user || !user.resetTokenHash) {
      return NextResponse.json(
        { error: "El enlace es inválido o ha expirado. Solicita uno nuevo." },
        { status: 400 }
      );
    }

    // Si superó el máximo de intentos fallidos sobre el token, lo invalidamos de inmediato
    if (user.resetAttempts >= MAX_RESET_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetTokenHash: null,
          resetTokenExpires: null,
        },
      });
      return NextResponse.json(
        { error: "Demasiados intentos. Espera 15 minutos antes de volver a intentarlo." },
        { status: 429 }
      );
    }

    // Comparación en tiempo constante (timing-safe)
    const storedBuf = Buffer.from(user.resetTokenHash, "hex");
    const receivedBuf = Buffer.from(tokenHash, "hex");
    const hashesMatch =
      storedBuf.length === receivedBuf.length &&
      crypto.timingSafeEqual(storedBuf, receivedBuf);

    if (!hashesMatch) {
      const nextAttempts = user.resetAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data:
          nextAttempts >= MAX_RESET_ATTEMPTS
            ? {
                resetAttempts: nextAttempts,
                resetTokenHash: null,
                resetTokenExpires: null,
              }
            : {
                resetAttempts: nextAttempts,
              },
      });
      return NextResponse.json(
        { error: "El enlace es inválido o ha expirado. Solicita uno nuevo." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);

    // Operación atómica: guarda la nueva contraseña, invalida el token y marca cooldown de 24h
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetTokenHash: null,
        resetTokenExpires: null,
        resetAttempts: 0,
        lastPasswordResetAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json(
      { error: "No se pudo restablecer la contraseña" },
      { status: 500 }
    );
  }
}
