"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Building2, Clock, MessageSquare, CheckCircle2, ArrowRight, ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WhatsAppConnectionCard } from "@/components/whatsapp/whatsapp-connection-card";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  INDUSTRY_MAP,
  LATAM_TIMEZONES,
  type WorkspaceIndustry,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

interface OnboardingWizardProps {
  initialBusinessName: string;
  initialPhone: string;
  initialAddress: string;
  initialTimezone?: string;
  initialCurrency?: string;
  maxCapacityAllowed?: number;
  planLabel?: string;
  industry: WorkspaceIndustry;
  servicesCount: number;
}

export function OnboardingWizard({
  initialBusinessName,
  initialPhone,
  initialAddress,
  initialTimezone = DEFAULT_TIMEZONE,
  initialCurrency = DEFAULT_CURRENCY,
  maxCapacityAllowed = 2,
  planLabel = "Prueba 7 días",
  industry,
  servicesCount,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [businessName, setBusinessName] = useState(initialBusinessName);
  const [phone, setPhone] = useState(initialPhone);
  const [address, setAddress] = useState(initialAddress);
  const [timezone, setTimezone] = useState(initialTimezone);
  const [currency, setCurrency] = useState(initialCurrency);
  const [assistantName, setAssistantName] = useState("Lucía");
  const [maxConcurrent, setMaxConcurrent] = useState(2);
  const [saving, setSaving] = useState(false);

  const industryMeta = INDUSTRY_MAP[industry] || INDUSTRY_MAP.GENERAL;

  async function saveStepAndGo(nextStep: 2 | 3 | "done") {
    setSaving(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          phone,
          address,
          timezone,
          currency,
          assistantName,
          maxConcurrentAppointments: Number(maxConcurrent),
          complete: nextStep === "done",
        }),
      });
      if (!res.ok) {
        toast.error("No se pudo guardar el progreso");
        return;
      }
      if (nextStep === "done") {
        toast.success("¡Espacio configurado! Bienvenido a BOT WTS.");
        window.location.href = "/";
      } else {
        setStep(nextStep);
      }
    } finally {
      setSaving(false);
    }
  }

  const steps = [
    { num: 1, title: "Tu negocio", icon: Building2 },
    { num: 2, title: "Capacidad e IA", icon: Clock },
    { num: 3, title: "WhatsApp Cloud API", icon: MessageSquare },
  ] as const;

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col items-center space-y-2 text-center">
        <BotWtsLogo size={44} className="shadow-sm rounded-2xl" />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Configura tu espacio en 3 pasos
        </h1>
        <p className="text-xs text-slate-500">
          Rubro seleccionado: <strong>{industryMeta.label}</strong> · Podrás cambiar todo más adelante.
        </p>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-2">
        {steps.map((s) => {
          const Icon = s.icon;
          const active = step === s.num;
          const done = step > s.num;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num)}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer",
                active
                  ? "border-indigo-600 bg-indigo-50/70 text-indigo-800"
                  : done
                    ? "border-emerald-200 bg-emerald-50/50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500"
              )}
            >
              {done ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <Icon className="h-4 w-4 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-semibold opacity-70">Paso {s.num}</div>
                <div className="text-xs font-semibold truncate">{s.title}</div>
              </div>
            </button>
          );
        })}
      </div>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Datos de tu negocio</CardTitle>
            <CardDescription>
              El asistente virtual usará estos datos, tu zona horaria y tu moneda para atender clientes y agendar citas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Nombre del negocio *</Label>
                <Input
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Teléfono de contacto / urgencias</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+58 412 123 4567"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Dirección</Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Av. Principal, Caracas"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Zona horaria</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {LATAM_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Moneda</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <Button onClick={() => saveStepAndGo(2)} disabled={saving || !businessName.trim()}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Capacidad y asistente de IA</CardTitle>
            <CardDescription>
              Hemos precargado {servicesCount} servicios base y horario estándar L-V/S para {industryMeta.label}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Nombre de tu asistente virtual</Label>
                <Input
                  value={assistantName}
                  onChange={(e) => setAssistantName(e.target.value)}
                  placeholder="Lucía"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Capacidad ({industryMeta.capacityLabel})</Label>
                <Input
                  type="number"
                  min={1}
                  max={maxCapacityAllowed}
                  value={maxConcurrent}
                  onChange={(e) =>
                    setMaxConcurrent(Math.min(maxCapacityAllowed, Math.max(1, Number(e.target.value))))
                  }
                />
                <p className="text-[11px] text-slate-400">
                  Máximo permitido en tu plan {planLabel}: {maxCapacityAllowed}
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Tu prueba gratuita incluye <strong>7 días</strong> y <strong>25 respuestas de IA</strong> para validar tu bot. Cuando estés listo, podrás ampliar tu plan desde <em>tuappideal.store</em>.
            </div>
            <div className="flex justify-between pt-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4" /> Anterior
              </Button>
              <Button onClick={() => saveStepAndGo(3)} disabled={saving}>
                Siguiente
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <WhatsAppConnectionCard onConnected={() => saveStepAndGo("done")} />
          <div className="flex items-center justify-between">
            <Button variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4" /> Anterior
            </Button>
            <Button variant="secondary" onClick={() => saveStepAndGo("done")} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Saltar por ahora e ir al panel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
