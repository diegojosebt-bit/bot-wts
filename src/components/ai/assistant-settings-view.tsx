"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Bot,
  QrCode,
  Sparkles,
  FileText,
  Wrench,
  Clock,
  BookOpen,
  MessageSquareCode,
  AlertTriangle,
  Save,
  Plus,
  Trash2,
  Send,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WhatsAppConnectionCard } from "@/components/whatsapp/whatsapp-connection-card";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { DAYS_OF_WEEK } from "@/lib/constants";
import { cn, formatCurrency, formatDateTimeES, safeJsonParse } from "@/lib/utils";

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

interface ServiceItem {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceFrom: number | null;
  requiresAssessment: boolean;
  active: boolean;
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
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<AiConfigData | null>(null);
  const [errorLogs, setErrorLogs] = useState<ErrorLogItem[]>([]);

  // Services
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [exchangeRate, setExchangeRate] = useState<{ rate: number; source: string } | null>(null);
  const [svcName, setSvcName] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcDuration, setSvcDuration] = useState("60");
  const [svcPrice, setSvcPrice] = useState("");
  const [svcAssessment, setSvcAssessment] = useState(false);
  const [addingService, setAddingService] = useState(false);
  const [justAddedServiceId, setJustAddedServiceId] = useState<string | null>(null);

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

  // Simulator
  const [simMessages, setSimMessages] = useState<SimMessage[]>([]);
  const [simInput, setSimInput] = useState("");
  const [simLoading, setSimLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("whatsapp");

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [cfgRes, svcRes, schRes] = await Promise.all([
        fetch("/api/ai/config"),
        fetch("/api/services"),
        fetch("/api/schedule"),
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
      if (schRes.ok) {
        const d = await schRes.json();
        setSchedules(d.schedules || []);
        setHolidays(d.holidays || []);
        setMaxConcurrent(d.maxConcurrentAppointments ?? 2);
        setMaxCapacityAllowed(d.maxCapacityAllowed ?? 2);
        setPlanLabel(d.planLabel || "Prueba 7 días");
        setOutOfHours(d.outOfHoursMessage || "");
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

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    if (addingService) return;
    setAddingService(true);
    try {
      const res = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: svcName,
          description: svcDesc,
          durationMinutes: Math.max(5, Math.min(480, Number(svcDuration) || 60)),
          priceFrom: svcAssessment || !svcPrice ? null : Number(svcPrice),
          requiresAssessment: svcAssessment,
        }),
      });
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        if (d.service) {
          const created = d.service as ServiceItem;
          setServices((prev) => [...prev, created]);
          setJustAddedServiceId(created.id);
          setTimeout(() => {
            setJustAddedServiceId((curr) => (curr === created.id ? null : curr));
          }, 2200);
        } else {
          void loadAll(true);
        }
        toast.success("Servicio añadido");
        setSvcName("");
        setSvcDesc("");
        setSvcDuration("60");
        setSvcPrice("");
        setSvcAssessment(false);
      } else {
        const d = await res.json();
        toast.error(d.error || "No se pudo añadir");
      }
    } finally {
      setAddingService(false);
    }
  }

  async function handleDeleteService(id: string) {
    const prev = services;
    setServices((curr) => curr.filter((s) => s.id !== id));
    const res = await fetch(`/api/services/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Servicio eliminado");
    } else {
      setServices(prev);
      toast.error("No se pudo eliminar el servicio");
    }
  }

  async function handleToggleAssessment(svc: ServiceItem) {
    const nextVal = !svc.requiresAssessment;
    setServices((curr) =>
      curr.map((s) => (s.id === svc.id ? { ...s, requiresAssessment: nextVal } : s))
    );
    const res = await fetch(`/api/services/${svc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requiresAssessment: nextVal }),
    });
    if (!res.ok) {
      setServices((curr) =>
        curr.map((s) => (s.id === svc.id ? { ...s, requiresAssessment: svc.requiresAssessment } : s))
      );
      toast.error("No se pudo actualizar el servicio");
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

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Header + Master AI Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Asistente de IA</h1>
          <p className="text-xs text-slate-500">
            Configura WhatsApp, personalidad, instrucciones, servicios, horarios y prueba tu asistente
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
          <BotWtsLogo size={24} />
          <div className="text-xs flex-1">
            <div className="font-semibold text-slate-900">Interruptor general de IA</div>
            <div className="text-slate-500">
              {config.enabled ? "Respondiendo por WhatsApp" : "Desactivado globalmente"}
            </div>
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={(checked) =>
              saveConfig(
                { enabled: checked },
                checked ? "Asistente de IA encendido" : "Asistente de IA apagado"
              )
            }
          />
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid grid-cols-2 sm:flex sm:flex-wrap w-full gap-1.5 p-1.5">
          <TabsTrigger value="whatsapp" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <QrCode className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">WhatsApp</span>
          </TabsTrigger>
          <TabsTrigger value="personalidad" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Personalidad</span>
          </TabsTrigger>
          <TabsTrigger value="instrucciones" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Instrucciones</span>
          </TabsTrigger>
          <TabsTrigger value="servicios" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Servicios ({services.length})</span>
          </TabsTrigger>
          <TabsTrigger value="horario" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Horario y capacidad</span>
          </TabsTrigger>
          <TabsTrigger value="conocimiento" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Conocimiento</span>
          </TabsTrigger>
          <TabsTrigger value="probar" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <BotWtsLogo size={15} />
            <span className="truncate">Probar asistente</span>
          </TabsTrigger>
          <TabsTrigger value="errores" className="justify-start sm:justify-center min-h-10 sm:min-h-8 px-2.5 sm:px-3">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Errores</span>
            {errorLogs.length > 0 && (
              <span className="ml-auto sm:ml-1 rounded-full bg-rose-100 text-rose-700 px-1.5 text-[10px] font-bold shrink-0">
                {errorLogs.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: WhatsApp */}
        <TabsContent value="whatsapp">
          <WhatsAppConnectionCard />
        </TabsContent>

        {/* TAB 2: Personalidad */}
        <TabsContent value="personalidad">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Personalidad del asistente</CardTitle>
              <CardDescription>
                Define cómo se presenta, el tono de voz y el prompt principal del sistema.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Nombre del asistente</Label>
                  <Input
                    value={config.assistantName}
                    onChange={(e) => setConfig({ ...config, assistantName: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Tono</Label>
                  <Input
                    value={config.tone}
                    onChange={(e) => setConfig({ ...config, tone: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Prompt principal</Label>
                <Textarea
                  rows={6}
                  value={config.systemPrompt}
                  onChange={(e) => setConfig({ ...config, systemPrompt: e.target.value })}
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <Label htmlFor="handover-minutes" className="text-xs font-semibold text-slate-900">
                      Pausa automática al intervenir un humano (minutos)
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      Cuando tú o un agente respondan manualmente desde WhatsApp o la Bandeja, la IA guardará silencio en ese chat durante este tiempo.
                    </p>
                  </div>
                  <Input
                    id="handover-minutes"
                    type="number"
                    min={0}
                    max={240}
                    className="w-28 bg-white"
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
              <Button
                onClick={() =>
                  saveConfig({
                    assistantName: config.assistantName,
                    tone: config.tone,
                    systemPrompt: config.systemPrompt,
                    humanHandoverMinutes: config.humanHandoverMinutes ?? 30,
                  })
                }
                disabled={saving}
              >
                <Save className="h-4 w-4" />
                Guardar personalidad
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: Instrucciones */}
        <TabsContent value="instrucciones">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Instrucciones y reglas de comportamiento</CardTitle>
              <CardDescription>
                Qué hacer, qué evitar y cuándo derivar a un mecánico o recepcionista.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3.5 text-xs text-indigo-900 space-y-1">
                <div className="font-semibold">Reglas fijas siempre activas:</div>
                <ul className="list-disc list-inside space-y-0.5 text-indigo-800">
                  <li>En el primer mensaje se presenta siempre como asistente virtual del negocio.</li>
                  <li>Nunca inventa precios; si requiere valoración previa, ofrece cita para revisarlo.</li>
                  <li>No da diagnósticos técnicos ni médicos como definitivos.</li>
                  <li>Ante urgencias deriva a una persona y facilita el teléfono de contacto del negocio.</li>
                </ul>
              </div>
              <div className="space-y-1.5">
                <Label>Reglas personalizadas</Label>
                <Textarea
                  rows={8}
                  value={config.instructions}
                  onChange={(e) => setConfig({ ...config, instructions: e.target.value })}
                />
              </div>
              <Button
                onClick={() => saveConfig({ instructions: config.instructions })}
                disabled={saving}
              >
                <Save className="h-4 w-4" />
                Guardar instrucciones
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: Servicios */}
        <TabsContent value="servicios" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Añadir servicio</CardTitle>
              <CardDescription>
                La IA consulta esta lista para informar precios «desde», duración y reservar citas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddService} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <Label>Nombre del servicio *</Label>
                    <Input
                      value={svcName}
                      onChange={(e) => setSvcName(e.target.value)}
                      placeholder="Ej. Cambio de batería"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Duración (min)</Label>
                    <Input
                      type="number"
                      min={5}
                      max={480}
                      step={1}
                      placeholder="60"
                      value={svcDuration}
                      onChange={(e) => setSvcDuration(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Precio «desde» ($)</Label>
                    <Input
                      type="number"
                      min={0}
                      disabled={svcAssessment}
                      value={svcPrice}
                      onChange={(e) => setSvcPrice(e.target.value)}
                      placeholder="45"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div className="sm:col-span-2">
                    <Input
                      value={svcDesc}
                      onChange={(e) => setSvcDesc(e.target.value)}
                      placeholder="Descripción breve del servicio..."
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={svcAssessment}
                      onChange={(e) => setSvcAssessment(e.target.checked)}
                    />
                    Requiere valoración previa
                  </label>
                </div>
                <Button type="submit" size="sm" disabled={addingService}>
                  {addingService ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Añadiendo servicio...
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      Añadir servicio
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="divide-y divide-slate-100 overflow-hidden">
            {services.map((s) => (
              <div
                key={s.id}
                className={cn(
                  "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-500",
                  justAddedServiceId === s.id && "bg-emerald-50/70 ring-1 ring-inset ring-emerald-300"
                )}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900">{s.name}</span>
                    {justAddedServiceId === s.id && (
                      <Badge variant="success" className="text-[10px] animate-pulse">
                        Nuevo
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px]">
                      {s.durationMinutes} min
                    </Badge>
                    {s.requiresAssessment ? (
                      <Badge variant="warning" className="text-[10px]">
                        Requiere valoración previa
                      </Badge>
                    ) : (
                      <>
                        <Badge variant="success" className="text-[10px]">
                          Desde {formatCurrency(s.priceFrom)}
                        </Badge>
                        {exchangeRate && s.priceFrom !== null && (
                          <Badge variant="secondary" className="text-[10px]">
                            ≈ Bs.{" "}
                            {new Intl.NumberFormat("es-VE", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            }).format(s.priceFrom * exchangeRate.rate)}
                          </Badge>
                        )}
                      </>
                    )}
                  </div>
                  {s.description && (
                    <p className="text-xs text-slate-500">{s.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s.requiresAssessment}
                      onChange={() => handleToggleAssessment(s)}
                    />
                    Valoración previa
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDeleteService(s.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="Eliminar servicio"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            {addingService && (
              <div className="p-4 flex items-center justify-between gap-3 bg-blue-50/50 animate-pulse">
                <div className="flex items-center gap-2.5 text-xs font-medium text-[#1A5FAD]">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>Guardando «{svcName || "nuevo servicio"}» en el catálogo...</span>
                </div>
                <div className="h-5 w-20 rounded-full bg-blue-100" />
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 6: Horario y capacidad */}
        <TabsContent value="horario" className="space-y-4">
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
        </TabsContent>

        {/* TAB 7: Conocimiento */}
        <TabsContent value="conocimiento" className="space-y-4">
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
        </TabsContent>

        {/* TAB 8: Probar asistente */}
        <TabsContent value="probar">
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100">
              <div>
                <CardTitle className="text-base">Probar asistente (simulador)</CardTitle>
                <CardDescription>
                  Prueba el prompt, los servicios, los horarios y las herramientas reales sin enviar mensajes a WhatsApp.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSimMessages([])}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reiniciar chat
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="h-96 overflow-y-auto p-4 space-y-3 bg-slate-50">
                {simMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 space-y-2">
                    <Bot className="h-8 w-8 text-indigo-300" />
                    <p>Escribe un mensaje como si fueras un cliente de WhatsApp.</p>
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {[
                        "Hola, ¿cuánto cuesta el servicio principal y qué disponibilidad tienen mañana?",
                        "¿Aceptan pago en Bolívares o Pago Móvil?",
                        "Quiero agendar una cita para este viernes por la mañana",
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => setSimInput(prompt)}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-600 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer"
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
                          "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap",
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
                className="p-3 border-t border-slate-200 bg-white flex gap-2"
              >
                <Input
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                  placeholder="Escribe como cliente..."
                  disabled={simLoading}
                />
                <Button type="submit" disabled={simLoading || !simInput.trim()}>
                  <Send className="h-4 w-4" />
                  Enviar
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 9: Registro de errores */}
        <TabsContent value="errores">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Registro de errores de IA</CardTitle>
                <CardDescription>
                  Errores recientes de OpenRouter, configuración o ejecución de herramientas.
                </CardDescription>
              </div>
              {errorLogs.length > 0 && (
                <Button variant="outline" size="sm" onClick={handleClearErrors}>
                  Limpiar registro
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {errorLogs.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No hay errores registrados.
                </p>
              ) : (
                <div className="space-y-2">
                  {errorLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-rose-200 bg-rose-50/50 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <Badge variant="destructive" className="text-[10px]">
                          {log.errorType}
                        </Badge>
                        <span className="text-slate-500">{formatDateTimeES(log.createdAt)}</span>
                      </div>
                      <p className="text-rose-900 font-medium">{log.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
