"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { User, Mail, Lock, Building2, Phone, KeyRound, ArrowRight, Loader2 } from "lucide-react";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BRAND_NAME,
  PARENT_BRAND,
  PARENT_BRAND_URL,
  WORKSPACE_INDUSTRIES,
  type WorkspaceIndustry,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

export default function RegisterPage() {
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [industry, setIndustry] = useState<WorkspaceIndustry>("WORKSHOP");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteRequired, setInviteRequired] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/register")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setInviteRequired(Boolean(d.inviteRequired)))
      .catch(() => {});
  }, []);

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
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BotWtsLogo size={48} className="shadow-sm rounded-2xl" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Crea tu {BRAND_NAME}
          </h1>
          <p className="text-sm text-slate-500">
            Configura tu CRM y asistente de WhatsApp oficial en 3 minutos ·{" "}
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
            <CardTitle className="text-base">Registro de negocio</CardTitle>
            <CardDescription>
              Prueba gratuita de 7 días · Incluye espacio aislado, calendario, bandeja compartida y 25 respuestas IA.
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ownerName">Tu nombre *</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="ownerName"
                      className="pl-9"
                      placeholder="Ej. Laura García"
                      maxLength={100}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="businessName">Nombre del negocio *</Label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="businessName"
                      className="pl-9"
                      placeholder="Ej. AutoServicios Caracas"
                      maxLength={120}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Tipo de negocio *</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {WORKSPACE_INDUSTRIES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setIndustry(item.id)}
                      className={cn(
                        "text-left rounded-lg border p-2.5 transition-all cursor-pointer",
                        industry === item.id
                          ? "border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      )}
                    >
                      <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">
                        {item.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Correo electrónico *</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="email"
                      type="email"
                      className="pl-9"
                      placeholder="contacto@tunegocio.com"
                      maxLength={160}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ownerPhone">Teléfono del negocio</Label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="ownerPhone"
                      className="pl-9"
                      placeholder="+58 412 123 4567"
                      maxLength={25}
                      value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Contraseña *</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="password"
                    type="password"
                    className="pl-9"
                    placeholder="Mínimo 8 caracteres"
                    minLength={8}
                    maxLength={100}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              {inviteRequired && (
                <div className="space-y-1.5">
                  <Label htmlFor="inviteCode">Código de invitación *</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="inviteCode"
                      className="pl-9"
                      placeholder="Introduce tu código de invitación"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <Button type="submit" className="w-full h-11 sm:h-10" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creando tu espacio...
                  </>
                ) : (
                  <>
                    <BotWtsLogo size={18} variant="mono" />
                    Crear mi cuenta y empezar
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <div className="pt-3 border-t border-slate-100 text-center text-xs text-slate-500">
              ¿Ya tienes cuenta?{" "}
              <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
                Iniciar sesión
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
