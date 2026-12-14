"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, Eye, EyeOff, Loader2, CheckCircle2, ShieldAlert } from "lucide-react";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { AuthAmbientIcons } from "@/components/auth/AuthAmbientIcons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PARENT_BRAND, PARENT_BRAND_URL } from "@/lib/constants";

export default function LoginPage() {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    router.prefetch("/registro");
  }, [router]);

  function handleSwitchToRegister() {
    if (exiting) return;
    setExiting(true);
    setTimeout(() => router.push("/registro"), 75);
  }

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
        <div className="w-full max-w-md">
          <div
            className={`${exiting ? "auth-card-exit" : "auth-card-enter"} bg-[#0F1218]/95 backdrop-blur-xl border border-white/[0.08] rounded-3xl shadow-[0_24px_70px_rgba(0,0,0,0.65)] overflow-hidden`}
          >
            <div className="p-7 sm:p-8 space-y-6">
              {/* Fila superior: Switch Crear cuenta / Iniciar sesión + Icono TWS a la derecha */}
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-full bg-[#090B0F] p-1 border border-white/[0.06]">
                  <button
                    type="button"
                    onClick={handleSwitchToRegister}
                    className="rounded-full px-4 py-1.5 text-sm font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Crear cuenta
                  </button>
                  <span className="rounded-full bg-[#1F2430] px-4 py-1.5 text-sm font-semibold text-white">
                    Iniciar sesión
                  </span>
                </div>
                <BotWtsLogo size={42} className="rounded-xl shrink-0" />
              </div>

              <p className="text-sm text-slate-400">
                BOT WTS · Asistente de WhatsApp con IA y CRM para tu negocio
              </p>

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
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
                    {error}
                  </div>
                )}

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    aria-label="Correo electrónico"
                    placeholder="Correo electrónico"
                    maxLength={160}
                    className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      aria-label="Contraseña"
                      placeholder="Contraseña"
                      maxLength={128}
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-10 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3.5 top-4 text-slate-400 hover:text-slate-200 cursor-pointer"
                      aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(email);
                        setForgotError(null);
                        setForgotMessage(null);
                        setForgotOpen(true);
                      }}
                      className="text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-gradient-to-r from-[#3B4DF8] to-[#2563EB] hover:from-[#4758FA] hover:to-[#2E6DF0] text-white text-sm font-semibold shadow-lg shadow-[#3B4DF8]/25 transition-all duration-150 active:scale-[0.98]"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Entrando...
                    </>
                  ) : (
                    "Entrar al panel"
                  )}
                </Button>
              </form>

              <div className="pt-5 border-t border-white/[0.07] text-center text-xs text-slate-400">
                Parte del ecosistema{" "}
                <a
                  href={PARENT_BRAND_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-white hover:text-[#6B7CFF] hover:underline"
                >
                  {PARENT_BRAND}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de recuperación de contraseña */}
      <Dialog
        open={forgotOpen}
        onOpenChange={(open) => {
          if (!forgotLoading) setForgotOpen(open);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl border-white/[0.09] bg-[#0F1218] text-white shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
          <DialogHeader>
            <DialogTitle className="text-base text-white">Recuperar contraseña</DialogTitle>
            <DialogDescription className="text-xs text-slate-400">
              Introduce el correo de tu cuenta y te enviaremos un enlace seguro válido por 30 minutos.
            </DialogDescription>
          </DialogHeader>

          {forgotMessage ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{forgotMessage}</p>
              </div>
              <Button
                type="button"
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#3B4DF8] to-[#2563EB] hover:from-[#4758FA] hover:to-[#2E6DF0] text-white font-semibold"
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
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-300">
                  {forgotError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="forgot-email" className="text-xs text-slate-400">
                  Correo electrónico
                </Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="Correo electrónico"
                    maxLength={120}
                    className="auth-dark-input flex h-11 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25 disabled:opacity-50"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    disabled={forgotLoading}
                    required
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#3B4DF8]/25 bg-[#3B4DF8]/10 px-3 py-2.5 text-[11px] text-slate-300 flex items-start gap-2">
                <ShieldAlert className="h-3.5 w-3.5 text-[#6B7CFF] shrink-0 mt-0.5" />
                <span>
                  Por seguridad, solo se permite <strong className="text-white">una solicitud cada 24 horas</strong> por cuenta.
                </span>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl border-white/[0.1] bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white"
                  disabled={forgotLoading}
                  onClick={() => setForgotOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-[#3B4DF8] to-[#2563EB] hover:from-[#4758FA] hover:to-[#2E6DF0] text-white font-semibold"
                  disabled={forgotLoading || !forgotEmail.trim()}
                >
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
