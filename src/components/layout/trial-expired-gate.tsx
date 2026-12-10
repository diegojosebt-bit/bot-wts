"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Crown, LogOut, ShieldAlert, Sparkles, Clock } from "lucide-react";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BRAND_NAME, PARENT_BRAND, PARENT_BRAND_URL, getPlanLimits } from "@/lib/constants";
import { formatDateES } from "@/lib/utils";

const PlansDialog = dynamic(
  () => import("@/components/plans/plans-modal").then((m) => m.PlansDialog),
  { ssr: false }
);

interface TrialExpiredGateProps {
  businessName: string;
  userName: string;
  userEmail: string;
  plan: string;
  monthlyAiUsed: number;
  monthlyAiLimit: number;
  expiredAt: string;
}

export function TrialExpiredGate({
  businessName,
  userName,
  userEmail,
  plan,
  monthlyAiUsed,
  monthlyAiLimit,
  expiredAt,
}: TrialExpiredGateProps) {
  const [plansOpen, setPlansOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const planMeta = getPlanLimits(plan);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BotWtsLogo size={52} className="shadow-sm rounded-2xl" />
          <div className="text-lg font-bold tracking-tight text-slate-900">
            {BRAND_NAME} · {businessName}
          </div>
          <p className="text-xs text-slate-500">
            Sesión iniciada como <strong>{userName}</strong> ({userEmail})
          </p>
        </div>

        <Card className="border-rose-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-rose-600 to-rose-500 px-5 py-3.5 text-white flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span className="text-sm font-semibold">
              Acceso al panel pausado por vencimiento de prueba
            </span>
          </div>

          <CardHeader className="pb-3">
            <CardTitle className="text-lg text-slate-900">
              Tu prueba gratuita de 7 días ha finalizado
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm leading-relaxed">
              Tus contactos, citas, conversaciones y configuración están guardados de forma segura.
              Activa un plan para recuperar inmediatamente el acceso al CRM y reactivar el asistente de WhatsApp IA.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Plan actual</span>
                <span className="font-semibold text-slate-900">{planMeta.label}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-rose-500" /> Fecha de vencimiento
                </span>
                <span className="font-semibold text-rose-700">{formatDateES(expiredAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" /> Respuestas IA usadas
                </span>
                <span className="font-semibold text-slate-900">
                  {monthlyAiUsed} / {monthlyAiLimit}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPlansOpen(true)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 min-h-11 text-sm font-semibold text-white bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-600 shadow-md shadow-emerald-600/20 ring-1 ring-emerald-400/30 transition-all cursor-pointer"
              >
                <Crown className="h-4 w-4 shrink-0" />
                Activar Plan
              </button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                <LogOut className="h-4 w-4" />
                {loggingOut ? "Saliendo..." : "Cerrar sesión"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-slate-400">
          ¿Necesitas ayuda con tu activación?{" "}
          <a
            href={PARENT_BRAND_URL}
            target="_blank"
            rel="noreferrer"
            className="text-[#2563EB] hover:underline"
          >
            {PARENT_BRAND}
          </a>
        </p>
      </div>

      {plansOpen && (
        <PlansDialog
          open={plansOpen}
          onOpenChange={setPlansOpen}
          currentPlan={plan}
          businessName={businessName}
          userEmail={userEmail}
        />
      )}
    </div>
  );
}
