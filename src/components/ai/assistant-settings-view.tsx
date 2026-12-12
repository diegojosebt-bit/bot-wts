"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Bot,
  QrCode,
  Sparkles,
  Wrench,
  Package,
  Clock,
  BookOpen,
  MessageSquare,
  AlertTriangle,
  Save,
  Plus,
  Trash2,
  Send,
  Loader2,
  RotateCcw,
  ChevronDown,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WhatsAppConnectionCard } from "@/components/whatsapp/whatsapp-connection-card";
import { ServicesManager, type ServiceItem } from "@/components/ai/services-manager";
import { ProductsManager, type ProductItem } from "@/components/ai/products-manager";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { DAYS_OF_WEEK } from "@/lib/constants";
import { cn, formatDateTimeES, safeJsonParse } from "@/lib/utils";

type MainTab = "whatsapp" | "comportamiento" | "catalogo" | "conocimiento" | "horarios";
type CatalogSubTab = "servicios" | "productos";

interface AiConfigData {
  enabled: boolean;
  assistantName: string;
  tone: string;
  systemPrompt: string;
  instructions: string;
  knowledgeBase: string;
  faqsJson: string;
  outOfHoursMessage: string;
  humanHandoverMinutes: number;
}

interface ScheduleRow {
  dayOfWeek: number;
  isOpen: boolean;
  morningStart: string;
  morningEnd: string;
  afternoonStart: string | null;
  afternoonEnd: string | null;
}

interface HolidayItem {
  id: string;
  date: string;
  name: string;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

interface ErrorLogItem {
  id: string;
  errorType: string;
  message: string;
  createdAt: string;
}

interface SimMessage {
  role: "user" | "assistant";
  content: string;
  toolsUsed?: Array<{ name: string; args: Record<string, unknown>; result: unknown }>;
}

export function AssistantSettingsView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<AiConfigData | null>(null);
  const [errorLogs, setErrorLogs] = useState<ErrorLogItem[]>([]);
  const [errorsExpanded, setErrorsExpanded] = useState(false);
  const [waConnected, setWaConnected] = useState(false);

  // Services & Products
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [catalogSyncSlug, setCatalogSyncSlug] = useState<string | null>(null);
  const [catalogLastSyncedAt, setCatalogLastSyncedAt] = useState<string | null>(null);
  const [exchangeRate, setExchangeRate] = useState<{ rate: number; source: string } | null>(null);

  // Schedule & holidays
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [maxConcurrent, setMaxConcurrent] = useState(2);
  const [maxCapacityAllowed, setMaxCapacityAllowed] = useState(2);
  const [planLabel, setPlanLabel] = useState("Prueba 7 días");
  const [outOfHours, setOutOfHours] = useState("");
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayName, setNewHolidayName] = useState("");

  // FAQs
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [faqQ, setFaqQ] = useState("");
  const [faqA, setFaqA] = useState("");

  // Simulator drawer
  const [simOpen, setSimOpen] = useState(false);
  const [simMessages, setSimMessages] = useState<SimMessage[]>([]);
  const [simInput, setSimInput] = useState("");
  const [simLoading, setSimLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>("whatsapp");
  const [catalogSubTab, setCatalogSubTab] = useState<CatalogSubTab>("servicios");

  // Sincronizar query params (?tab=...) y redirigir aliases antiguos (?tab=servicios|productos)
  useEffect(() => {
    const raw = (searchParams.get("tab") || "").toLowerCase();
    if (!raw) return;

    if (raw === "servicios" || raw === "productos") {
      setActiveTab("catalogo");
      setCatalogSubTab(raw);
      router.replace("/asistente?tab=catalogo", { scroll: false });
      return;
    }
    if (raw === "personalidad" || raw === "instrucciones") {
      setActiveTab("comportamiento");
      router.replace("/asistente?tab=comportamiento", { scroll: false });
      return;
    }
    if (raw === "horario") {
      setActiveTab("horarios");
      router.replace("/asistente?tab=horarios", { scroll: false });
      return;
    }
    if (raw === "probar") {
      setSimOpen(true);
      router.replace("/asistente?tab=whatsapp", { scroll: false });
      return;
    }
    if (raw === "errores") {
      setActiveTab("whatsapp");
      setErrorsExpanded(true);
      router.replace("/asistente?tab=whatsapp", { scroll: false });
      return;
    }
    if (
      raw === "whatsapp" ||
      raw === "comportamiento" ||
      raw === "catalogo" ||
      raw === "conocimiento" ||
      raw === "horarios"
    ) {
      setActiveTab(raw);
    }
  }, [searchParams, router]);

  function handleSelectTab(tab: MainTab) {
    setActiveTab(tab);
    router.replace(`/asistente?tab=${tab}`, { scroll: false });
  }

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [cfgRes, svcRes, prodRes, schRes, waRes] = await Promise.all([
        fetch("/api/ai/config"),
        fetch("/api/services"),
        fetch("/api/products"),
        fetch("/api/schedule"),
        fetch("/api/whatsapp/status"),
      ]);
      if (cfgRes.ok) {
        const d = await cfgRes.json();
        setConfig(d.config);
        setErrorLogs(d.errorLogs || []);
        setFaqs(safeJsonParse<FaqItem[]>(d.config?.faqsJson, []));
      }
      if (svcRes.ok) {
        const d = await svcRes.json();
        setServices(d.services || []);
        setExchangeRate(d.exchangeRate || null);
      }
      if (prodRes.ok) {
        const d = await prodRes.json();
        setProducts(d.products || []);
        setCatalogSyncSlug(d.catalogSyncSlug ?? null);
        setCatalogLastSyncedAt(d.catalogLastSyncedAt ?? null);
      }
      if (schRes.ok) {
        const d = await schRes.json();
        setSchedules(d.schedules || []);
        setHolidays(d.holidays || []);
        setMaxConcurrent(d.maxConcurrentAppointments ?? 2);
        setMaxCapacityAllowed(d.maxCapacityAllowed ?? 2);
        setPlanLabel(d.planLabel || "Prueba 7 días");
        setOutOfHours(d.outOfHoursMessage || "");
      }
      if (waRes.ok) {
        const d = await waRes.json();
        setWaConnected(Boolean(d.connected));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  async function saveConfig(partial: Partial<AiConfigData>, msg = "Configuración guardada") {
    setSaving(true);
    try {
      const res = await fetch("/api/ai/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partial),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "Error al guardar");
        return;
      }
      setConfig(d.config);
      toast.success(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxConcurrentAppointments: Number(maxConcurrent),
          outOfHoursMessage: outOfHours,
          schedules,
        }),
      });
      if (res.ok) toast.success("Horario y capacidad guardados");
      else toast.error("Error al guardar horario");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddHoliday(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: newHolidayDate, name: newHolidayName }),
    });
    if (res.ok) {
      toast.success("Festivo añadido");
      setNewHolidayDate("");
      setNewHolidayName("");
      void loadAll(true);
    } else {
      const d = await res.json();
      toast.error(d.error || "Error al añadir festivo");
    }
  }

  async function handleDeleteHoliday(id: string) {
    setHolidays((curr) => curr.filter((h) => h.id !== id));
    const res = await fetch(`/api/schedule?holidayId=${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Festivo eliminado");
    } else {
      void loadAll(true);
    }
  }

  async function handleAddFaq(e: React.FormEvent) {
    e.preventDefault();
    if (!faqQ.trim() || !faqA.trim()) return;
    const next = [...faqs, { id: `faq-${Date.now()}`, question: faqQ.trim(), answer: faqA.trim() }];
    setFaqs(next);
    setFaqQ("");
    setFaqA("");
    await saveConfig({ faqsJson: JSON.stringify(next) }, "Pregunta frecuente añadida");
  }

  async function handleDeleteFaq(id: string) {
    const next = faqs.filter((f) => f.id !== id);
    setFaqs(next);
    await saveConfig({ faqsJson: JSON.stringify(next) }, "Pregunta eliminada");
  }

  async function handleSendSim(e: React.FormEvent) {
    e.preventDefault();
    if (!simInput.trim() || simLoading) return;
    const nextMsgs: SimMessage[] = [...simMessages, { role: "user", content: simInput.trim() }];
    setSimMessages(nextMsgs);
    setSimInput("");
    setSimLoading(true);
    try {
      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMsgs.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setSimMessages([
          ...nextMsgs,
          { role: "assistant", content: `⚠️ ${d.error || "Error al consultar OpenRouter"}` },
        ]);
        // Refresh error logs badge immediately
        fetch("/api/ai/config")
          .then((r) => (r.ok ? r.json() : null))
          .then((cfg) => cfg?.errorLogs && setErrorLogs(cfg.errorLogs))
          .catch(() => {});
      } else {
        setSimMessages([
          ...nextMsgs,
          { role: "assistant", content: d.reply, toolsUsed: d.toolsUsed },
        ]);
      }
    } finally {
      setSimLoading(false);
    }
  }

  async function handleClearErrors() {
    const res = await fetch("/api/ai/config", { method: "DELETE" });
    if (res.ok) {
      setErrorLogs([]);
      toast.success("Registro de errores limpiado");
    }
  }

  if (loading || !config) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando configuración del asistente...
      </div>
    );
  }

  const activeProductsCount = products.filter((p) => p.isActive).length;

  const NAV_TABS: Array<{ id: MainTab; label: string }> = [
    { id: "whatsapp", label: "WhatsApp" },
    { id: "comportamiento", label: "Comportamiento" },
    { id: "catalogo", label: "Catálogo" },
    { id: "conocimiento", label: "Conocimiento" },
    { id: "horarios", label: "Horarios" },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Cabecera superior compacta */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Asistente de IA</h1>
          <p className="text-xs text-slate-500 truncate">
            Conecta WhatsApp, define cómo responde tu asistente y gestiona tu catálogo y horarios.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => setSimOpen(true)}
            className="inline-flex items-center justify-center h-9 px-3 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 gap-1.5 transition-all duration-150 active:scale-[0.98] cursor-pointer shadow-2xs"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Probar chat</span>
          </button>

          <div className="inline-flex items-center gap-2.5 h-9 rounded-lg border border-slate-200/80 bg-white px-3 shadow-2xs">
            <BotWtsLogo size={18} />
            <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
              {config.enabled ? "IA activa" : "IA pausada"}
            </span>
            <Switch
              checked={config.enabled}
              aria-label="Interruptor general de IA"
              onCheckedChange={(checked) =>
                saveConfig(
                  { enabled: checked },
                  checked ? "Asistente de IA encendido" : "Asistente de IA apagado"
                )
              }
            />
          </div>
        </div>
      </div>

      {/* Barra única de 5 pestañas limpias en una sola línea */}
      <div
        role="tablist"
        aria-label="Secciones del asistente"
        className="flex items-center gap-1 border-b border-slate-200/80 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {NAV_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectTab(tab.id)}
              className={cn(
                "whitespace-nowrap h-10 px-3.5 text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 -mb-px border-b-2",
                isActive
                  ? "text-blue-600 font-semibold border-blue-600"
                  : "text-slate-600 font-medium border-transparent hover:text-slate-900"
              )}
            >
              {tab.id === "whatsapp" && (
                <>
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full shrink-0",
                      waConnected ? "bg-emerald-500" : "bg-amber-400"
                    )}
                    title={waConnected ? "WhatsApp conectado" : "Pendiente por vincular"}
                  />
                </>
              )}
              {tab.id === "comportamiento" && (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </>
              )}
              {tab.id === "catalogo" && (
                <>
                  <Package className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  <span className="text-[11px] tabular-nums text-slate-400">
                    ({services.length + activeProductsCount})
                  </span>
                </>
              )}
              {tab.id === "conocimiento" && (
                <>
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </>
              )}
              {tab.id === "horarios" && (
                <>
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: WhatsApp + Registro de errores colapsable */}
      {activeTab === "whatsapp" && (
        <div className="space-y-4">
          <WhatsAppConnectionCard onConnected={() => setWaConnected(true)} />

          <Card className="border-slate-200/80 shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setErrorsExpanded((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle
                  className={cn(
                    "w-4 h-4 shrink-0",
                    errorLogs.length > 0 ? "text-rose-500" : "text-slate-400"
                  )}
                />
                <span className="text-sm font-semibold tracking-tight text-slate-900">
                  Registro de errores
                </span>
                {errorLogs.length > 0 && (
                  <span className="rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                    {errorLogs.length}
                  </span>
                )}
              </div>
              <ChevronDown
                className={cn(
                  "w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0",
                  errorsExpanded && "rotate-180"
                )}
              />
            </button>

            {errorsExpanded && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Eventos recientes de IA, cuota o ejecución de herramientas.
                  </p>
                  {errorLogs.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleClearErrors}
                      className="h-8 px-2.5 text-xs font-medium rounded-lg"
                    >
                      Limpiar registro
                    </Button>
                  )}
                </div>
                {errorLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No hay errores registrados.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {errorLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-lg border border-rose-200 bg-rose-50/50 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="destructive" className="text-[10px]">
                            {log.errorType}
                          </Badge>
                          <span className="text-slate-500 tabular-nums">
                            {formatDateTimeES(log.createdAt)}
                          </span>
                        </div>
                        <p className="text-rose-900 font-medium">{log.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: Comportamiento (Personalidad + Instrucciones) */}
      {activeTab === "comportamiento" && (
        <div className="space-y-4">
          <Card className="border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base tracking-tight font-semibold">
                Personalidad del asistente
              </CardTitle>
              <CardDescription className="text-xs">
                Define cómo se presenta, el tono de voz, el prompt principal y la pausa por intervención humana.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Nombre del asistente</Label>
                  <Input
                    value={config.assistantName}
                    onChange={(e) => setConfig({ ...config, assistantName: e.target.value })}
                    className="h-9 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Tono</Label>
                  <Input
                    value={config.tone}
                    onChange={(e) => setConfig({ ...config, tone: e.target.value })}
                    className="h-9 text-sm"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Prompt principal</Label>
                <Textarea
                  rows={5}
                  value={config.systemPrompt}
                  onChange={(e) => setConfig({ ...config, systemPrompt: e.target.value })}
                  className="text-sm"
                />
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <Label htmlFor="handover-minutes" className="text-xs font-semibold text-slate-900">
                      Pausa automática al intervenir un humano (minutos)
                    </Label>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Cuando tú o un agente respondan manualmente desde WhatsApp o la Bandeja, la IA guardará silencio en ese chat durante este tiempo.
                    </p>
                  </div>
                  <Input
                    id="handover-minutes"
                    type="number"
                    min={0}
                    max={240}
                    className="h-9 w-24 bg-white text-sm tabular-nums shrink-0"
                    value={config.humanHandoverMinutes ?? 30}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        humanHandoverMinutes: Math.max(0, Math.min(240, Number(e.target.value) || 0)),
                      })
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base tracking-tight font-semibold">
                Instrucciones y reglas
              </CardTitle>
              <CardDescription className="text-xs">
                Qué hacer, qué evitar y cuándo derivar a una persona del equipo.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-slate-800 space-y-1">
                <div className="font-semibold text-[#1A5FAD]">Reglas fijas siempre activas:</div>
                <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                  <li>En el primer mensaje se presenta siempre como asistente virtual del negocio.</li>
                  <li>Nunca inventa precios; si requiere valoración previa, ofrece cita para revisarlo.</li>
                  <li>No da diagnósticos técnicos ni médicos como definitivos.</li>
                  <li>Ante urgencias deriva a una persona y facilita el teléfono de contacto del negocio.</li>
                </ul>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Reglas personalizadas</Label>
                <Textarea
                  rows={6}
                  value={config.instructions}
                  onChange={(e) => setConfig({ ...config, instructions: e.target.value })}
                  className="text-sm"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  onClick={() =>
                    saveConfig(
                      {
                        assistantName: config.assistantName,
                        tone: config.tone,
                        systemPrompt: config.systemPrompt,
                        humanHandoverMinutes: config.humanHandoverMinutes ?? 30,
                        instructions: config.instructions,
                      },
                      "Comportamiento guardado"
                    )
                  }
                  disabled={saving}
                  className="h-9 px-4 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1A5FAD] text-white transition-all duration-150 active:scale-[0.98]"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Guardar cambios
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: Catálogo (Segmented control: Servicios | Productos) */}
      {activeTab === "catalogo" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center h-8 p-0.5 bg-slate-100 rounded-lg border border-slate-200/70">
              <button
                type="button"
                onClick={() => setCatalogSubTab("servicios")}
                className={cn(
                  "inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-all duration-150 cursor-pointer",
                  catalogSubTab === "servicios"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Wrench className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Servicios</span>
                <span className="text-[11px] tabular-nums text-slate-400">({services.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setCatalogSubTab("productos")}
                className={cn(
                  "inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-all duration-150 cursor-pointer",
                  catalogSubTab === "productos"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Package className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Productos</span>
                <span className="text-[11px] tabular-nums text-slate-400">
                  ({activeProductsCount})
                </span>
              </button>
            </div>
          </div>

          {catalogSubTab === "servicios" ? (
            <ServicesManager
              services={services}
              onServicesChange={setServices}
              exchangeRate={exchangeRate}
            />
          ) : (
            <ProductsManager
              products={products}
              onProductsChange={setProducts}
              exchangeRate={exchangeRate}
              catalogSyncSlug={catalogSyncSlug}
              catalogLastSyncedAt={catalogLastSyncedAt}
              onSyncConfigChange={(next) => {
                setCatalogSyncSlug(next.catalogSyncSlug);
                setCatalogLastSyncedAt(next.catalogLastSyncedAt);
              }}
            />
          )}
        </div>
      )}

      {/* TAB 5: Horarios */}
      {activeTab === "horarios" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Horario semanal y puestos / citas simultáneas</CardTitle>
              <CardDescription>
                Tanto el calendario como la IA respetan este horario y la capacidad máxima simultánea.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveSchedule} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Puestos / citas simultáneas máximas</Label>
                    <Input
                      type="number"
                      min={1}
                      max={maxCapacityAllowed}
                      value={maxConcurrent}
                      onChange={(e) =>
                        setMaxConcurrent(
                          Math.min(maxCapacityAllowed, Math.max(1, Number(e.target.value)))
                        )
                      }
                    />
                    <p className="text-[11px] text-slate-400">
                      Máximo permitido en tu plan actual ({planLabel}): {maxCapacityAllowed}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {DAYS_OF_WEEK.map((d) => {
                    const row = schedules.find((s) => s.dayOfWeek === d.dayOfWeek) || {
                      dayOfWeek: d.dayOfWeek,
                      isOpen: false,
                      morningStart: "09:00",
                      morningEnd: "14:00",
                      afternoonStart: null,
                      afternoonEnd: null,
                    };
                    const updateRow = (patch: Partial<ScheduleRow>) => {
                      setSchedules((prev) => {
                        const exists = prev.some((x) => x.dayOfWeek === d.dayOfWeek);
                        if (!exists) return [...prev, { ...row, ...patch }];
                        return prev.map((x) =>
                          x.dayOfWeek === d.dayOfWeek ? { ...x, ...patch } : x
                        );
                      });
                    };
                    return (
                      <div
                        key={d.dayOfWeek}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div className="md:col-span-2 flex items-center gap-2 font-semibold text-slate-800">
                          <Switch
                            checked={row.isOpen}
                            onCheckedChange={(v) => updateRow({ isOpen: v })}
                          />
                          <span>{d.label}</span>
                        </div>
                        {row.isOpen ? (
                          <>
                            <div className="md:col-span-5 flex items-center gap-1.5">
                              <span className="text-slate-400">Mañana:</span>
                              <Input
                                type="time"
                                className="h-8 text-xs"
                                value={row.morningStart}
                                onChange={(e) => updateRow({ morningStart: e.target.value })}
                              />
                              <span>a</span>
                              <Input
                                type="time"
                                className="h-8 text-xs"
                                value={row.morningEnd}
                                onChange={(e) => updateRow({ morningEnd: e.target.value })}
                              />
                            </div>
                            <div className="md:col-span-5 flex items-center gap-1.5">
                              <span className="text-slate-400">Tarde:</span>
                              <Input
                                type="time"
                                className="h-8 text-xs"
                                value={row.afternoonStart || ""}
                                onChange={(e) =>
                                  updateRow({ afternoonStart: e.target.value || null })
                                }
                              />
                              <span>a</span>
                              <Input
                                type="time"
                                className="h-8 text-xs"
                                value={row.afternoonEnd || ""}
                                onChange={(e) =>
                                  updateRow({ afternoonEnd: e.target.value || null })
                                }
                              />
                            </div>
                          </>
                        ) : (
                          <div className="md:col-span-10 text-slate-400 italic">Cerrado</div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <Label>Mensaje fuera de horario</Label>
                  <Textarea
                    rows={2}
                    value={outOfHours}
                    onChange={(e) => setOutOfHours(e.target.value)}
                  />
                </div>

                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  Guardar horario y capacidad
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Holidays */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Días festivos</CardTitle>
              <CardDescription>Fechas en las que el negocio no admite citas.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddHoliday} className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="date"
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  required
                  className="sm:w-44"
                />
                <Input
                  placeholder="Nombre del festivo (ej. San Isidro)"
                  value={newHolidayName}
                  onChange={(e) => setNewHolidayName(e.target.value)}
                  required
                />
                <Button type="submit" size="sm">
                  <Plus className="h-4 w-4" /> Añadir
                </Button>
              </form>
              <div className="flex flex-wrap gap-2">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                  >
                    <span className="font-mono font-semibold text-slate-800">{h.date}</span>
                    <span className="text-slate-600">{h.name}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(h.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: Conocimiento */}
      {activeTab === "conocimiento" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Información general del negocio</CardTitle>
              <CardDescription>
                Texto libre con garantías, formas de pago, estacionamiento, políticas, etc.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={5}
                value={config.knowledgeBase}
                onChange={(e) => setConfig({ ...config, knowledgeBase: e.target.value })}
              />
              <Button
                onClick={() => saveConfig({ knowledgeBase: config.knowledgeBase })}
                disabled={saving}
              >
                <Save className="h-4 w-4" />
                Guardar conocimiento
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Preguntas frecuentes (FAQs)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddFaq} className="space-y-2.5">
                <Input
                  placeholder="Pregunta frecuente..."
                  value={faqQ}
                  onChange={(e) => setFaqQ(e.target.value)}
                  required
                />
                <Textarea
                  rows={2}
                  placeholder="Respuesta..."
                  value={faqA}
                  onChange={(e) => setFaqA(e.target.value)}
                  required
                />
                <Button type="submit" size="sm">
                  <Plus className="h-4 w-4" /> Añadir FAQ
                </Button>
              </form>
              <div className="space-y-2">
                {faqs.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-lg border border-slate-200 p-3 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900">{f.question}</div>
                      <div className="text-slate-600">{f.answer}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFaq(f.id)}
                      className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Drawer lateral deslizable para Probar chat (Simulador) */}
      {simOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setSimOpen(false)}
          />
          <div className="relative z-10 flex h-full w-full max-w-md sm:max-w-lg flex-col bg-white border-l border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200/80">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold tracking-tight text-slate-900 flex items-center gap-2">
                  <BotWtsLogo size={18} />
                  Probar asistente (simulador)
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  Prueba prompt, servicios, productos y horarios sin enviar mensajes reales.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSimMessages([])}
                  className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reiniciar
                </Button>
                <button
                  type="button"
                  onClick={() => setSimOpen(false)}
                  aria-label="Cerrar simulador"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {simMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 space-y-3">
                  <Bot className="h-8 w-8 text-blue-300" />
                  <p>Escribe un mensaje como si fueras un cliente de WhatsApp.</p>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1 max-w-sm">
                    {[
                      "Hola, ¿qué productos o servicios tienen disponibles?",
                      "¿Aceptan pago en Bolívares o Pago Móvil?",
                      "Quiero agendar una cita para mañana por la mañana",
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => setSimInput(prompt)}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700 cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                simMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "flex flex-col gap-1",
                      m.role === "user" ? "items-end" : "items-start"
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap",
                        m.role === "user"
                          ? "bg-slate-800 text-white rounded-tr-sm"
                          : "bg-white border border-slate-200 text-slate-900 rounded-tl-sm"
                      )}
                    >
                      {m.content}
                    </div>
                    {m.toolsUsed && m.toolsUsed.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {m.toolsUsed.map((t, tidx) => (
                          <Badge key={tidx} variant="secondary" className="text-[10px] font-mono">
                            tool: {t.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
              {simLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {config.assistantName} está escribiendo...
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendSim}
              className="p-3 border-t border-slate-200/80 bg-white flex gap-2"
            >
              <Input
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Escribe como cliente..."
                disabled={simLoading}
                className="h-9 text-sm"
              />
              <Button
                type="submit"
                disabled={simLoading || !simInput.trim()}
                className="h-9 px-3.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1A5FAD] text-white shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Enviar
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
