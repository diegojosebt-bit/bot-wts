"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock, Mail, ArrowRight, Loader2, CheckCircle2, ShieldAlert } from "lucide-react";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BRAND_NAME, PARENT_BRAND, PARENT_BRAND_URL } from "@/lib/constants";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Modal de recuperación de contraseña
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotWebsite, setForgotWebsite] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (forgotLoading) return;
    setForgotError(null);
    setForgotMessage(null);
    setForgotLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: forgotEmail.trim().toLowerCase(),
          website: forgotWebsite,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setForgotError(data.error || "No se pudo procesar la solicitud");
        return;
      }
      setForgotMessage(
        data.message ||
          "Si el correo está registrado y disponible para recuperación, enviamos un enlace válido por 30 minutos."
      );
    } catch {
      setForgotError("Error de conexión con el servidor");
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, website }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo iniciar sesión");
        setLoading(false);
        return;
      }
      window.location.href = data.redirectTo || "/";
    } catch {
      setError("Error de conexión con el servidor");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BotWtsLogo size={48} className="shadow-sm rounded-2xl" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {BRAND_NAME}
          </h1>
          <p className="text-sm text-slate-500">
            CRM, citas y asistente WhatsApp IA ·{" "}
            <a
              href={PARENT_BRAND_URL}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-indigo-600 hover:underline"
            >
              {PARENT_BRAND}
            </a>
          </p>
        </div>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">Iniciar sesión</CardTitle>
            <CardDescription>
              Accede a tu espacio de negocio o al panel de administración
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />
              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">Correo electrónico</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="tu@negocio.com"
                    maxLength={160}
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password">Contraseña</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setForgotError(null);
                      setForgotMessage(null);
                      setForgotOpen(true);
                    }}
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    maxLength={128}
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              <Button type="submit" className="w-full h-11 sm:h-10" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Entrando...
                  </>
                ) : (
                  <>
                    <BotWtsLogo size={18} variant="mono" />
                    Entrar a BOT WTS
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <div className="pt-3 border-t border-slate-100 text-center text-xs text-slate-500">
              ¿Aún no tienes tu bot de WhatsApp?{" "}
              <Link href="/registro" className="font-semibold text-indigo-600 hover:underline">
                Crear cuenta gratis
              </Link>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-slate-400">
          Micro-app SaaS de{" "}
          <a href={PARENT_BRAND_URL} target="_blank" rel="noreferrer" className="hover:underline">
            {PARENT_BRAND}
          </a>
        </p>
      </div>

      {/* Modal de recuperación de contraseña */}
      <Dialog
        open={forgotOpen}
        onOpenChange={(open) => {
          if (!forgotLoading) setForgotOpen(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Recuperar contraseña</DialogTitle>
            <DialogDescription className="text-xs">
              Introduce el correo de tu cuenta y te enviaremos un enlace seguro válido por 30 minutos.
            </DialogDescription>
          </DialogHeader>

          {forgotMessage ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{forgotMessage}</p>
              </div>
              <Button
                type="button"
                className="w-full"
                onClick={() => setForgotOpen(false)}
              >
                Volver a iniciar sesión
              </Button>
            </div>
          ) : (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <input
                type="text"
                name="website"
                value={forgotWebsite}
                onChange={(e) => setForgotWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />

              {forgotError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                  {forgotError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="forgot-email">Correo electrónico</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="tu@negocio.com"
                    maxLength={120}
                    className="pl-9"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    disabled={forgotLoading}
                    required
                  />
                </div>
              </div>

              <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px] text-slate-600 flex items-start gap-2">
                <ShieldAlert className="h-3.5 w-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                <span>
                  Por seguridad, solo se permite <strong>una solicitud cada 24 horas</strong> por cuenta.
                </span>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={forgotLoading}
                  onClick={() => setForgotOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={forgotLoading || !forgotEmail.trim()}>
                  {forgotLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Enviando enlace...
                    </>
                  ) : (
                    "Enviar enlace"
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
