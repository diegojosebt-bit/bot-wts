"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  Circle,
  Loader2,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { AuthAmbientIcons } from "@/components/auth/AuthAmbientIcons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BRAND_NAME, PARENT_BRAND, PARENT_BRAND_URL } from "@/lib/constants";
import { cn } from "@/lib/utils";

const TOKEN_HEX_64_REGEX = /^[a-f0-9]{64}$/;

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();
  const tokenFormatValid = TOKEN_HEX_64_REGEX.test(token);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const hasMinLen = password.length >= 8 && password.length <= 72;
  const hasLetter = /[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const canSubmit = tokenFormatValid && hasMinLen && hasLetter && hasNumber && passwordsMatch;

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => {
      router.push("/login");
    }, 2500);
    return () => clearTimeout(t);
  }, [success, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "No se pudo restablecer la contraseña");
        setLoading(false);
        return;
      }
      setSuccess(true);
    } catch {
      setError("Error de conexión con el servidor");
      setLoading(false);
    }
  }

  return (
    <Card className="bg-white border-slate-200/90 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
      <CardHeader className="pb-4">
        <CardTitle className="text-base flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
          Restablecer contraseña
        </CardTitle>
        <CardDescription>
          Crea una nueva contraseña segura para acceder a tu cuenta de {BRAND_NAME}.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {!tokenFormatValid ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700">
              El enlace de recuperación es inválido o está incompleto. Solicita uno nuevo desde la pantalla de inicio de sesión.
            </div>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3B4DF8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#3142E0] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Ir a iniciar sesión
            </Link>
          </div>
        ) : success ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">¡Contraseña actualizada correctamente!</p>
                <p>Te redirigiremos a iniciar sesión en unos segundos...</p>
              </div>
            </div>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3B4DF8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#3142E0] transition-colors"
            >
              Iniciar sesión ahora
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="new-password">Nueva contraseña</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Mínimo 8 caracteres"
                  minLength={8}
                  maxLength={72}
                  className="pl-9 pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  id="confirm-password"
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Repite tu contraseña"
                  minLength={8}
                  maxLength={72}
                  className="pl-9 pr-10"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showConfirm ? "Ocultar confirmación" : "Ver confirmación"}
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Checklist visual de requisitos */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-1.5 text-[11px]">
              {[
                { ok: hasMinLen, label: "Entre 8 y 72 caracteres" },
                { ok: hasLetter, label: "Al menos una letra" },
                { ok: hasNumber, label: "Al menos un número" },
                { ok: passwordsMatch, label: "Las contraseñas coinciden" },
              ].map((rule) => (
                <div
                  key={rule.label}
                  className={cn(
                    "flex items-center gap-2 transition-colors",
                    rule.ok ? "text-emerald-700 font-medium" : "text-slate-500"
                  )}
                >
                  {rule.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                  )}
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>

            <Button
              type="submit"
              className="w-full h-11 sm:h-10 bg-[#3B4DF8] hover:bg-[#3142E0] text-white"
              disabled={!canSubmit || loading}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Guardando nueva contraseña...
                </>
              ) : (
                "Guardar nueva contraseña"
              )}
            </Button>

            <div className="pt-2 text-center text-xs text-slate-500">
              <Link
                href="/login"
                className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline"
              >
                <ArrowLeft className="h-3 w-3" />
                Volver a iniciar sesión
              </Link>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export default function RestablecerClavePage() {
  return (
    <div
      className="relative min-h-screen w-full flex flex-col items-center justify-center px-4 py-8 overflow-hidden"
      style={{
        backgroundColor: "#06070A",
        backgroundImage:
          "radial-gradient(120% 75% at 50% 105%, rgba(59, 77, 248, 0.78) 0%, rgba(37, 99, 235, 0.28) 42%, #06070A 82%)",
      }}
    >
      <AuthAmbientIcons accentHex="#3B4DF8" />

      <div className="relative z-10 w-full flex flex-col items-center">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center space-y-2">
            <BotWtsLogo size={48} className="shadow-sm rounded-2xl" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {BRAND_NAME}
            </h1>
            <p className="text-sm text-slate-400">
              Recuperación segura de acceso ·{" "}
              <a
                href={PARENT_BRAND_URL}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[#7C8BFF] hover:underline"
              >
                {PARENT_BRAND}
              </a>
            </p>
          </div>

          <Suspense
            fallback={
              <Card className="p-8 bg-white border-slate-200/90 rounded-2xl flex items-center justify-center text-xs text-slate-400 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando formulario...
              </Card>
            }
          >
            <ResetPasswordForm />
          </Suspense>

          <p className="text-center text-xs text-slate-400">
            Micro-app SaaS de{" "}
            <a
              href={PARENT_BRAND_URL}
              target="_blank"
              rel="noreferrer"
              className="text-[#7C8BFF] hover:underline"
            >
              {PARENT_BRAND}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
