"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  User,
  Mail,
  Lock,
  Building2,
  Phone,
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
  Briefcase,
  ChevronDown,
  Check,
} from "lucide-react";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { AuthAmbientIcons } from "@/components/auth/AuthAmbientIcons";
import { Button } from "@/components/ui/button";
import {
  PARENT_BRAND,
  PARENT_BRAND_URL,
  WORKSPACE_INDUSTRIES,
  type WorkspaceIndustry,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

export default function RegisterPage() {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [industry, setIndustry] = useState<WorkspaceIndustry>("WORKSHOP");
  const [industryOpen, setIndustryOpen] = useState(false);
  const industryDropdownRef = useRef<HTMLDivElement>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteRequired, setInviteRequired] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    router.prefetch("/login");
    fetch("/api/auth/register")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setInviteRequired(Boolean(d.inviteRequired)))
      .catch(() => {});
  }, [router]);

  function handleSwitchToLogin() {
    if (exiting) return;
    setExiting(true);
    setTimeout(() => router.push("/login"), 75);
  }

  useEffect(() => {
    if (!industryOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        industryDropdownRef.current &&
        !industryDropdownRef.current.contains(e.target as Node)
      ) {
        setIndustryOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setIndustryOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [industryOpen]);

  const selectedIndustry =
    WORKSPACE_INDUSTRIES.find((i) => i.id === industry) ?? WORKSPACE_INDUSTRIES[0];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerName,
          businessName,
          ownerPhone,
          email,
          password,
          industry,
          website,
          ...(inviteRequired ? { inviteCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo crear la cuenta");
        setLoading(false);
        return;
      }
      window.location.href = data.redirectTo || "/onboarding";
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
        <div className="w-full max-w-xl">
          <div
            className={`${exiting ? "auth-card-exit" : "auth-card-enter"} bg-[#0F1218]/95 backdrop-blur-xl border border-white/[0.08] rounded-3xl shadow-[0_24px_70px_rgba(0,0,0,0.65)] overflow-visible`}
          >
            <div className="p-7 sm:p-8 space-y-6">
              {/* Fila superior: Switch Crear cuenta / Iniciar sesión + Icono TWS a la derecha */}
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-full bg-[#090B0F] p-1 border border-white/[0.06]">
                  <span className="rounded-full bg-[#1F2430] px-4 py-1.5 text-sm font-semibold text-white">
                    Crear cuenta
                  </span>
                  <button
                    type="button"
                    onClick={handleSwitchToLogin}
                    className="rounded-full px-4 py-1.5 text-sm font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Iniciar sesión
                  </button>
                </div>
                <BotWtsLogo size={42} className="rounded-xl shrink-0" />
              </div>

              <p className="text-sm text-slate-400">
                BOT WTS · Activa tu prueba gratuita de 7 días al instante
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

                {/* 2 columnas × 3 filas */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Fila 1 */}
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="ownerName"
                      aria-label="Tu nombre"
                      placeholder="Tu nombre"
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      maxLength={100}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="businessName"
                      aria-label="Nombre del negocio"
                      placeholder="Nombre del negocio"
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      maxLength={120}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      required
                    />
                  </div>

                  {/* Fila 2 */}
                  <div className="relative" ref={industryDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setIndustryOpen((v) => !v)}
                      aria-expanded={industryOpen}
                      aria-label="Tipo de negocio"
                      className={cn(
                        "flex h-12 w-full items-center justify-between gap-2 rounded-xl border pl-10 pr-3.5 text-left text-sm transition-colors cursor-pointer",
                        industryOpen
                          ? "border-[#3B4DF8] bg-[#1E232E] ring-2 ring-[#3B4DF8]/25"
                          : "border-white/[0.09] bg-[#181C24] hover:border-white/20"
                      )}
                    >
                      <Briefcase className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                      <span className="truncate font-medium text-white">
                        {selectedIndustry.label}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 text-slate-400 shrink-0 transition-transform duration-150",
                          industryOpen && "rotate-180 text-[#6B7CFF]"
                        )}
                      />
                    </button>

                    {industryOpen && (
                      <div className="absolute left-0 right-0 z-30 mt-1.5 rounded-xl border border-white/[0.1] bg-[#151822] p-1.5 shadow-2xl space-y-1">
                        {WORKSPACE_INDUSTRIES.map((item) => {
                          const active = industry === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setIndustry(item.id);
                                setIndustryOpen(false);
                              }}
                              className={cn(
                                "w-full text-left rounded-lg px-2.5 py-2 transition-colors cursor-pointer flex items-start justify-between gap-2",
                                active
                                  ? "bg-[#3B4DF8]/20 text-white"
                                  : "hover:bg-white/[0.05] text-slate-200"
                              )}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold">{item.label}</div>
                                <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                  {item.description}
                                </div>
                              </div>
                              {active && (
                                <Check className="h-3.5 w-3.5 text-[#6B7CFF] shrink-0 mt-0.5" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="ownerPhone"
                      aria-label="Teléfono del negocio"
                      placeholder="Teléfono del negocio"
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      maxLength={25}
                      value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                    />
                  </div>

                  {/* Fila 3 */}
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="email"
                      type="email"
                      aria-label="Correo electrónico"
                      placeholder="Correo electrónico"
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      maxLength={160}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>

                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      aria-label="Contraseña"
                      placeholder="Contraseña"
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-10 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      minLength={8}
                      maxLength={100}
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
                </div>

                {inviteRequired && (
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-slate-400" />
                    <input
                      id="inviteCode"
                      aria-label="Código de invitación"
                      placeholder="Código de invitación"
                      className="auth-dark-input flex h-12 w-full rounded-xl border border-white/[0.09] bg-[#181C24] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400/75 transition-colors focus:outline-none focus:bg-[#1E232E] focus:border-[#3B4DF8] focus:ring-2 focus:ring-[#3B4DF8]/25"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      required
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-gradient-to-r from-[#3B4DF8] to-[#2563EB] hover:from-[#4758FA] hover:to-[#2E6DF0] text-white text-sm font-semibold shadow-lg shadow-[#3B4DF8]/25 transition-all duration-150 active:scale-[0.98]"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creando tu espacio...
                    </>
                  ) : (
                    "Crear cuenta gratis"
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
    </div>
  );
}
