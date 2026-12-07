"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  MessageSquare,
  Bot,
  CalendarDays,
  Sparkles,
  Kanban,
  Clock,
  AlertTriangle,
  Wifi,
  WifiOff,
  QrCode,
  ArrowRight,
  Loader2,
  Car,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { APPOINTMENT_STATUS_MAP, type AppointmentStatus } from "@/lib/constants";
import { cn, formatDateTimeES, formatRelativeTimeES } from "@/lib/utils";

interface DashboardData {
  kpis: {
    conversationsToday: number;
    conversationsWeek: number;
    aiHandledPct: number;
    appointmentsToday: number;
    appointmentsUpcoming: number;
    appointmentsByAi: number;
    leadsNewCount: number;
    avgFirstResponseSec: number;
    waitingHuman: number;
  };
  quota: {
    used: number;
    limit: number;
    plan: string;
  };
  status: {
    whatsappConnected: boolean;
    whatsappDisplayPhone: string | null;
    aiEnabled: boolean;
  };
  chart30Days: Array<{
    date: string;
    label: string;
    conversaciones: number;
    citas: number;
  }>;
  attentionConversations: Array<{
    id: string;
    contactId: string;
    attentionReason: string | null;
    lastMessageAt: string;
    contact: { id: string; name: string; phone: string };
  }>;
  upcomingAppointments: Array<{
    id: string;
    serviceName: string;
    startTime: string;
    origin: string;
    status: AppointmentStatus;
    contact: { id: string; name: string };
    vehicle: { plate: string; brand: string; model: string } | null;
  }>;
}

function formatDurationSec(sec: number): string {
  if (!sec || sec <= 0) return "—";
  if (sec < 60) return `${sec} s`;
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h} h ${rem} min` : `${h} h`;
}

const DashboardChart = dynamic(() => import("./dashboard-chart"), {
  ssr: false,
  loading: () => (
    <div className="h-72 w-full rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-xs text-slate-400">
      Cargando gráfico...
    </div>
  ),
});

export function DashboardView() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 60000);
    return () => clearInterval(interval);
  }, [load]);

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando panel de control...
      </div>
    );
  }

  const { kpis, quota, status, chart30Days, attentionConversations, upcomingAppointments } = data;

  const waBadge = status.whatsappConnected
    ? {
        label: `WhatsApp: ${status.whatsappDisplayPhone || "Conectado"}`,
        variant: "success" as const,
        icon: Wifi,
      }
    : {
        label: "WhatsApp: Sin conectar",
        variant: "secondary" as const,
        icon: WifiOff,
      };

  const WaIcon = waBadge.icon;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Live Status */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Panel de control</h1>
          <p className="text-xs text-slate-500">
            Actividad en tiempo real del negocio, bandeja de WhatsApp y rendimiento de la IA
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className="gap-1.5 py-1 px-3">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            Cuota IA: {quota.used}/{quota.limit} este mes
          </Badge>
          <Badge variant={waBadge.variant} className="gap-1.5 py-1 px-3">
            <WaIcon className="h-3.5 w-3.5" />
            {waBadge.label}
          </Badge>
          <Badge variant={status.aiEnabled ? "default" : "secondary"} className="gap-1.5 py-1 px-3">
            <Bot className="h-3.5 w-3.5" />
            IA: {status.aiEnabled ? "Encendida" : "Apagada"}
          </Badge>
        </div>
      </div>

      {/* Primary KPI Row (Dealstack-inspired crisp metric cards with subtle progress bars) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">
              Conversaciones
            </CardTitle>
            <MessageSquare className="h-4 w-4 text-indigo-500" />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{kpis.conversationsToday}</span>
              <span className="text-xs text-slate-500">hoy</span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-sm font-semibold text-indigo-600">{kpis.conversationsWeek}</span>
              <span className="text-xs text-slate-500">esta semana</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600"
                style={{
                  width: `${Math.min(100, kpis.conversationsWeek > 0 ? Math.max(15, (kpis.conversationsToday / kpis.conversationsWeek) * 100) : 0)}%`,
                }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">
              Atendido por la IA
            </CardTitle>
            <Bot className="h-4 w-4 text-indigo-500" />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{kpis.aiHandledPct}%</span>
              <span className="text-xs text-slate-500">de conversaciones</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-violet-600"
                style={{ width: `${kpis.aiHandledPct}%` }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">
              Citas (hoy / próximas)
            </CardTitle>
            <CalendarDays className="h-4 w-4 text-indigo-500" />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{kpis.appointmentsToday}</span>
              <span className="text-xs text-slate-500">hoy</span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-sm font-semibold text-indigo-600">{kpis.appointmentsUpcoming}</span>
              <span className="text-xs text-slate-500">próximas</span>
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-indigo-500" />
              <strong>{kpis.appointmentsByAi}</strong> citas creadas por la IA
            </div>
          </CardContent>
        </Card>

        <Card className={cn(kpis.waitingHuman > 0 && "border-rose-200 bg-rose-50/30")}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">
              Esperan a una persona
            </CardTitle>
            <AlertTriangle
              className={cn("h-4 w-4", kpis.waitingHuman > 0 ? "text-rose-500" : "text-slate-400")}
            />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span
                className={cn(
                  "text-2xl font-bold",
                  kpis.waitingHuman > 0 ? "text-rose-600" : "text-slate-900"
                )}
              >
                {kpis.waitingHuman}
              </span>
              <Link
                href="/bandeja"
                className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-0.5"
              >
                Ir a bandeja <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Kanban className="h-3 w-3 text-slate-400" /> {kpis.leadsNewCount} potenciales nuevos
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3 text-slate-400" /> 1ª resp: {formatDurationSec(kpis.avgFirstResponseSec)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 30-Day Activity Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Actividad de los últimos 30 días</CardTitle>
          <CardDescription>
            Evolución diaria de conversaciones atendidas y citas registradas
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DashboardChart data={chart30Days} />
        </CardContent>
      </Card>

      {/* Actionable Lists: Attention needed & Upcoming appointments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm">Conversaciones que necesitan atención</CardTitle>
              <CardDescription>Derivadas por la IA o con archivo multimedia</CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/bandeja">Ver bandeja</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {attentionConversations.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No hay conversaciones esperando a una persona.
              </p>
            ) : (
              <div className="space-y-2.5">
                {attentionConversations.map((c) => (
                  <Link
                    key={c.id}
                    href={`/bandeja?contactId=${c.contactId}`}
                    className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/50 p-3 hover:bg-rose-50 transition-colors"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-slate-900">{c.contact.name}</div>
                      <div className="text-xs text-rose-800 truncate">
                        {c.attentionReason || "Requiere atención humana"}
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0">
                      {formatRelativeTimeES(c.lastMessageAt)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm">Próximas citas</CardTitle>
              <CardDescription>Agenda inmediata de hoy y próximos días</CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/calendario">Ver calendario</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {upcomingAppointments.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No hay citas próximas programadas.
              </p>
            ) : (
              <div className="space-y-2">
                {upcomingAppointments.map((a) => {
                  const st = APPOINTMENT_STATUS_MAP[a.status];
                  return (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900 truncate">
                            {a.contact.name}
                          </span>
                          {a.origin === "AI" && (
                            <Badge variant="default" className="text-[9px] px-1.5 py-0">
                              <Bot className="h-2.5 w-2.5" /> IA
                            </Badge>
                          )}
                        </div>
                        <div className="text-slate-500 truncate flex items-center gap-1.5">
                          <span>{a.serviceName}</span>
                          {a.vehicle && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-[10px]">
                              · <Car className="h-3 w-3" /> {a.vehicle.plate}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="font-semibold text-indigo-700">
                          {formatDateTimeES(a.startTime)}
                        </div>
                        {st && (
                          <span
                            className={cn(
                              "inline-block rounded-full border px-2 py-0 text-[10px] font-medium",
                              st.color
                            )}
                          >
                            {st.label}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
