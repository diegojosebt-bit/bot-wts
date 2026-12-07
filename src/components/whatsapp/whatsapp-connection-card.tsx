"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Wifi,
  WifiOff,
  Loader2,
  Power,
  Copy,
  Check,
  Smartphone,
  ShieldCheck,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  OctagonAlert,
  Send,
  LifeBuoy,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SUPPORT_WHATSAPP_URL } from "@/lib/constants";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { EvolutionQrCard } from "@/components/whatsapp/evolution-qr-card";
import { cn } from "@/lib/utils";

interface CloudApiStatus {
  connected: boolean;
  displayPhone: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  ownerPhone: string;
  businessName: string;
  webhookUrl: string;
  verifyToken: string;
}

export function WhatsAppConnectionCard({
  onConnected,
}: {
  onConnected?: () => void;
}) {
  const [mode, setMode] = useState<"evolution_qr" | "meta_cloud">("evolution_qr");
  const [status, setStatus] = useState<CloudApiStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);

  // Test message state
  const [testPhone, setTestPhone] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/status");
      if (res.ok) {
        const d = (await res.json()) as CloudApiStatus;
        setStatus(d);
        if (d.phoneNumberId) setPhoneNumberId(d.phoneNumberId);
        if (d.wabaId) setWabaId(d.wabaId);
        if (d.ownerPhone) setTestPhone((prev) => prev || d.ownerPhone);
        if (d.connected) setGuideOpen(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  function copyValue(key: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    toast.success("Copiado al portapapeles");
    setTimeout(() => setCopiedField(null), 1800);
  }

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/whatsapp/configure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumberId,
          wabaId: wabaId || null,
          accessToken,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "No se pudo verificar con Meta");
        return;
      }
      toast.success("WhatsApp Cloud API verificado y conectado");
      setAccessToken("");
      await loadStatus();
      onConnected?.();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDisconnect() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/whatsapp/configure", { method: "DELETE" });
      if (res.ok) {
        toast.success("Conexión de WhatsApp desvinculada");
        setPhoneNumberId("");
        setWabaId("");
        setAccessToken("");
        await loadStatus();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendTestMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!testPhone.trim()) return;
    setSendingTest(true);
    try {
      const res = await fetch("/api/whatsapp/test-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testPhone.trim() }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "Meta rechazó el envío del mensaje de prueba");
        return;
      }
      toast.success(`Mensaje de prueba enviado a +${d.sentTo}`);
    } finally {
      setSendingTest(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-100/80 p-1.5">
        <button
          type="button"
          onClick={() => setMode("evolution_qr")}
          className={cn(
            "rounded-lg px-3 py-2 text-xs font-semibold transition-all cursor-pointer text-left sm:text-center",
            mode === "evolution_qr"
              ? "bg-white text-[#1A5FAD] shadow-sm ring-1 ring-blue-200/80"
              : "text-slate-600 hover:text-slate-900"
          )}
        >
          Código QR (Rápido · Recomendado)
        </button>
        <button
          type="button"
          onClick={() => setMode("meta_cloud")}
          className={cn(
            "rounded-lg px-3 py-2 text-xs font-semibold transition-all cursor-pointer text-left sm:text-center",
            mode === "meta_cloud"
              ? "bg-white text-[#1A5FAD] shadow-sm ring-1 ring-blue-200/80"
              : "text-slate-600 hover:text-slate-900"
          )}
        >
          Meta Cloud API (Oficial)
        </button>
      </div>

      {mode === "evolution_qr" ? (
        <EvolutionQrCard onConnected={onConnected} />
      ) : loading || !status ? (
        <Card className="p-6 flex items-center justify-center text-slate-400 gap-2 text-xs">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando estado de WhatsApp Cloud API...
        </Card>
      ) : (
        <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="text-base">WhatsApp Cloud API oficial (Meta)</CardTitle>
          <CardDescription>
            Conexión oficial sin riesgo de baneo y 100 % compatible con Vercel.
          </CardDescription>
        </div>
        <Badge variant={status.connected ? "success" : "secondary"} className="gap-1.5 px-3 py-1">
          {status.connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {status.connected ? "Conectado" : "Sin conectar"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Connected Status + Send Test Message */}
        {status.connected && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-emerald-950">
                    Número oficial vinculado y activo
                  </div>
                  <div className="text-xs text-emerald-700 font-mono">
                    {status.displayPhone} · ID: {status.phoneNumberId}
                  </div>
                </div>
              </div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleDisconnect}
                disabled={submitting}
              >
                <Power className="h-4 w-4" />
                Desconectar
              </Button>
            </div>

            <form
              onSubmit={handleSendTestMessage}
              className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5"
            >
              <div className="text-xs font-semibold text-slate-800">
                Enviar WhatsApp de prueba real
              </div>
              <p className="text-[11px] text-slate-500">
                Verifica que tu número envía mensajes correctamente recibiendo un saludo de prueba en tu móvil.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="+58 412 123 4567"
                  className="bg-white sm:max-w-xs"
                  required
                />
                <Button
                  type="submit"
                  size="sm"
                  className="min-h-10 sm:min-h-9 shrink-0"
                  disabled={sendingTest || !testPhone.trim()}
                >
                  {sendingTest ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    <>
                      <BotWtsLogo size={16} variant="mono" />
                      Enviar WhatsApp de prueba
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Interactive 5-Step Guide Accordion */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <button
            type="button"
            onClick={() => setGuideOpen(!guideOpen)}
            className="w-full flex items-center justify-between gap-2 bg-slate-50 hover:bg-slate-100/80 px-4 py-3 text-left transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <BookOpen className="h-4 w-4 text-indigo-600 shrink-0" />
              ¿Cómo obtener tus credenciales de Meta WhatsApp? (Guía en 5 pasos)
            </span>
            {guideOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
            )}
          </button>

          {guideOpen && (
            <div className="p-4 space-y-4 bg-white text-xs text-slate-700 border-t border-slate-100">
              {/* Step 1 */}
              <div className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px]">
                  1
                </span>
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900">Crea tu App en Meta Developers</div>
                  <p className="text-slate-600">
                    Entra a{" "}
                    <a
                      href="https://developers.facebook.com/apps/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-600 font-medium hover:underline inline-flex items-center gap-0.5"
                    >
                      developers.facebook.com <ExternalLink className="h-3 w-3" />
                    </a>{" "}
                    → <strong>Mis apps → Crear app</strong> → elige tipo <strong>Empresa (Business)</strong>.
                  </p>
                </div>
              </div>

              {/* Step 2 */}
              <div className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px]">
                  2
                </span>
                <div className="space-y-2 flex-1">
                  <div className="font-semibold text-slate-900">
                    Copia el Phone Number ID y el WABA ID
                  </div>
                  <p className="text-slate-600">
                    Añade el producto <strong>WhatsApp</strong> → entra en <strong>Configuración de la API</strong> y copia el <strong>Identificador de número de teléfono (Phone Number ID)</strong> y el <strong>Identificador de la cuenta de WhatsApp Business (WABA ID)</strong>.
                  </p>
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Atención:</strong> No copies tu número de teléfono ni confundas el <strong>Phone Number ID</strong> con el <strong>WABA ID</strong>.
                    </span>
                  </div>
                </div>
              </div>

              {/* Step 3 */}
              <div className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px]">
                  3
                </span>
                <div className="space-y-2 flex-1">
                  <div className="font-semibold text-slate-900">Genera un Token Permanente</div>
                  <p className="text-slate-600">
                    Ve a <strong>Configuración del negocio en Meta → Usuarios del sistema</strong>, crea un usuario <strong>Administrador</strong>, asígnale tu app con permiso <code>whatsapp_business_messaging</code> y genera un <strong>Token Permanente</strong>.
                  </p>
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-900">
                    <OctagonAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Importante:</strong> No uses el token temporal de 24 horas de pruebas o el bot dejará de responder mañana.
                    </span>
                  </div>
                </div>
              </div>

              {/* Step 4 */}
              <div className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px]">
                  4
                </span>
                <div className="space-y-2.5 flex-1">
                  <div className="font-semibold text-slate-900">
                    Configura el Webhook y activa «messages»
                  </div>
                  <p className="text-slate-600">
                    En Meta Developers → <strong>WhatsApp → Configuración → Webhook</strong>, pega estos dos valores, pulsa <em>Verificar y guardar</em>, luego entra en <strong>Administrar</strong> y activa el interruptor del campo <code>messages</code>:
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-indigo-950 flex items-center gap-1">
                        <ShieldCheck className="h-3 w-3 text-indigo-600" /> URL del Webhook
                      </Label>
                      <div className="flex gap-1.5">
                        <Input readOnly value={status.webhookUrl} className="bg-white font-mono text-[11px] h-8" />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-2.5 shrink-0"
                          onClick={() => copyValue("webhook", status.webhookUrl)}
                        >
                          {copiedField === "webhook" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] text-indigo-950">Token de verificación</Label>
                      <div className="flex gap-1.5">
                        <Input readOnly value={status.verifyToken} className="bg-white font-mono text-[11px] h-8" />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-2.5 shrink-0"
                          onClick={() => copyValue("token", status.verifyToken)}
                        >
                          {copiedField === "token" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 5 */}
              <div className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px]">
                  5
                </span>
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900">Verifica, conecta y prueba</div>
                  <p className="text-slate-600">
                    Pega abajo tus credenciales, pulsa <strong>Verificar y Conectar</strong> y envía un mensaje de prueba para confirmar que todo está listo.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Credentials Form */}
        <form onSubmit={handleConnect} className="space-y-3.5 border-t border-slate-100 pt-4">
          <div className="text-xs font-semibold text-slate-800">
            Credenciales de Meta Cloud API
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="phoneNumberId">Phone Number ID *</Label>
              <Input
                id="phoneNumberId"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                placeholder="Ej. 109876543210987"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wabaId">WABA ID (opcional)</Label>
              <Input
                id="wabaId"
                value={wabaId}
                onChange={(e) => setWabaId(e.target.value)}
                placeholder="Ej. 101234567890123"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="accessToken">Access Token permanente de Meta *</Label>
            <Input
              id="accessToken"
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="EAAG..."
              required
            />
            <p className="text-[11px] text-slate-400">
              Se valida directamente contra Graph API v21.0 de Meta y se guarda en tu espacio aislado de Supabase.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verificando con Meta...
                </>
              ) : (
                "Verificar y Conectar"
              )}
            </Button>

            <a
              href={SUPPORT_WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              <LifeBuoy className="h-3.5 w-3.5" />
              ¿Necesitas ayuda configurando Meta? Escríbenos por WhatsApp
            </a>
          </div>
        </form>
      </CardContent>
    </Card>
      )}
    </div>
  );
}
