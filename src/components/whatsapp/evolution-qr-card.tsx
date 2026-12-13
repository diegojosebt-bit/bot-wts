"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  QrCode,
  Wifi,
  WifiOff,
  Loader2,
  RefreshCw,
  Power,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";
import { formatPhoneDisplay } from "@/lib/utils";
import { buildQrImageSrc } from "@/lib/whatsapp/evolution-types";

interface EvolutionStatusResponse {
  configured: boolean;
  connectionType: string;
  instanceName: string | null;
  qrStatus: "disconnected" | "connecting" | "connected" | "banned_risk" | string;
  connectedPhone: string | null;
  connectedProfileName: string | null;
  qrCodeBase64: string | null;
  qrCode: string | null;
  dailyOutboundCount: number;
  code?: string;
  error?: string;
}

const QR_REFRESH_SECONDS = 35;
const QR_POLL_INTERVAL_MS = 3000;

export function EvolutionQrCard({ onConnected }: { onConnected?: () => void }) {
  const [status, setStatus] = useState<EvolutionStatusResponse | null>(null);
  const [qrImageSrc, setQrImageSrc] = useState<string | null>(null);
  const [waitingForQr, setWaitingForQr] = useState(false);
  const [countdown, setCountdown] = useState<number>(QR_REFRESH_SECONDS);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const wasConnectedRef = useRef(false);
  const pollInFlightRef = useRef(false);

  const fetchStatus = useCallback(
    async (refreshQr = false) => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const res = await fetch(
          `/api/evolution/instance/status${refreshQr ? "?refreshQr=1" : ""}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as EvolutionStatusResponse;
        setStatus(data);

        if (data.code === "TRIAL_PHONE_ALREADY_USED") {
          setQrImageSrc(null);
          setWaitingForQr(false);
          wasConnectedRef.current = false;
          toast.error(
            data.error ||
              "Este número de WhatsApp ya utilizó su prueba gratuita de 7 días. Activa un plan para continuar."
          );
          return;
        }

        const nextQrSrc = buildQrImageSrc(data.qrCodeBase64, data.qrCode);
        if (nextQrSrc) {
          setQrImageSrc(nextQrSrc);
          setWaitingForQr(false);
          setCountdown(QR_REFRESH_SECONDS);
        }

        if (data.qrStatus === "connected") {
          setQrImageSrc(null);
          setWaitingForQr(false);
          if (!wasConnectedRef.current) {
            wasConnectedRef.current = true;
            onConnected?.();
          }
        } else {
          wasConnectedRef.current = false;
        }
      } finally {
        pollInFlightRef.current = false;
        setLoading(false);
      }
    },
    [onConnected]
  );

  useEffect(() => {
    void fetchStatus(false);
  }, [fetchStatus]);

  // Polling cada 3s a /instance/connect/{instance} cuando Evolution devolvió base64 vacío en el primer segundo
  useEffect(() => {
    if (!waitingForQr || qrImageSrc || status?.qrStatus === "connected") return;

    const qrWaitTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchStatus(true);
      }
    }, QR_POLL_INTERVAL_MS);

    return () => clearInterval(qrWaitTimer);
  }, [waitingForQr, qrImageSrc, status?.qrStatus, fetchStatus]);

  // Polling de estado cada 3s mientras el QR esté visible en pantalla para detectar el escaneo
  useEffect(() => {
    if (!qrImageSrc || status?.qrStatus === "connected") return;

    const statusTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchStatus(false);
      }
    }, QR_POLL_INTERVAL_MS);

    return () => clearInterval(statusTimer);
  }, [qrImageSrc, status?.qrStatus, fetchStatus]);

  // Temporizador visual de renovación automática cada 35 segundos
  useEffect(() => {
    if (!qrImageSrc || status?.qrStatus === "connected") return;

    const tick = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void fetchStatus(true);
          return QR_REFRESH_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(tick);
  }, [qrImageSrc, status?.qrStatus, fetchStatus]);

  async function handleGenerateQr() {
    setGenerating(true);
    setQrImageSrc(null);
    setWaitingForQr(true);
    try {
      const res = await fetch("/api/evolution/instance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWaitingForQr(false);
        toast.error(data.error || "No se pudo generar el código QR");
        return;
      }

      const initialQrSrc = buildQrImageSrc(data.qrCodeBase64, data.qrCode);
      if (initialQrSrc) {
        setQrImageSrc(initialQrSrc);
        setWaitingForQr(false);
        setCountdown(QR_REFRESH_SECONDS);
        toast.success("Código QR listo. Escanéalo desde WhatsApp.");
      } else {
        // Evolution API devolvió base64 vacío en el primer segundo: el polling cada 3s pedirá /instance/connect
        toast.info("Preparando código QR... aparecerá en unos segundos.");
      }

      setStatus((prev) => ({
        configured: true,
        connectionType: "evolution_qr",
        instanceName: data.instanceName || prev?.instanceName || null,
        qrStatus: "connecting",
        connectedPhone: null,
        connectedProfileName: null,
        qrCodeBase64: data.qrCodeBase64 || null,
        qrCode: data.qrCode || null,
        dailyOutboundCount: prev?.dailyOutboundCount || 0,
      }));
    } catch {
      setWaitingForQr(false);
      toast.error("Error de conexión al generar el código QR");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/evolution/instance", { method: "DELETE" });
      if (!res.ok) {
        toast.error("No se pudo desconectar WhatsApp");
        return;
      }
      setQrImageSrc(null);
      setWaitingForQr(false);
      wasConnectedRef.current = false;
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              qrStatus: "disconnected",
              connectedPhone: null,
              connectedProfileName: null,
              qrCodeBase64: null,
              qrCode: null,
            }
          : prev
      );
      toast.success("WhatsApp desconectado y sesión limpiada");
      await fetchStatus(false);
    } finally {
      setDisconnecting(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Consultando estado de WhatsApp QR...
        </CardContent>
      </Card>
    );
  }

  const isConnected = status?.qrStatus === "connected";
  const isWaitingScan = Boolean(qrImageSrc || waitingForQr);

  return (
    <Card className="border-slate-200 shadow-xs">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#2563EB]" />
            Conectar WhatsApp con Código QR (Rápido)
          </CardTitle>
          <CardDescription>
            Vincula el WhatsApp de tu negocio en menos de 1 minuto escaneando un código QR, sin configuraciones técnicas.
          </CardDescription>
        </div>
        <Badge
          variant={isConnected ? "success" : isWaitingScan ? "default" : "secondary"}
          className="gap-1.5 py-1 px-2.5 self-start sm:self-center shrink-0"
        >
          {isConnected ? (
            <>
              <Wifi className="h-3 w-3" />
              Conectado
            </>
          ) : isWaitingScan ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" />
              {qrImageSrc ? "Esperando escaneo" : "Generando QR..."}
            </>
          ) : (
            <>
              <WifiOff className="h-3 w-3" />
              Desconectado
            </>
          )}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Tarjeta destacada de Recomendaciones de Seguridad Anti-Baneo */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-950 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-amber-900">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Recomendaciones de Seguridad Anti-Baneo</span>
          </div>
          <ul className="space-y-1.5 pl-5 list-disc text-amber-900/90 leading-relaxed">
            <li>
              Vincula un número con al menos <strong>15 días de uso real</strong>, perfil completo y chats activos.
            </li>
            <li>
              No uses chips recién comprados ni envíes mensajes masivos o promociones en frío desde esta línea.
            </li>
            <li>
              Evita desvincular y volver a escanear el QR repetidamente en un mismo día.
            </li>
          </ul>
        </div>

        {isConnected ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-emerald-900 flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-emerald-600" />
                  WhatsApp vinculado y respondiendo
                </div>
                <div className="text-xs text-emerald-800 space-y-0.5">
                  <div>
                    Número activo:{" "}
                    <strong>
                      {status?.connectedPhone
                        ? formatPhoneDisplay(status.connectedPhone)
                        : "Vinculado por QR"}
                    </strong>
                  </div>
                  {status?.connectedProfileName && (
                    <div>
                      Perfil de WhatsApp: <strong>{status.connectedProfileName}</strong>
                    </div>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-rose-200 text-rose-700 hover:bg-rose-50 min-h-10 sm:min-h-9 shrink-0"
                onClick={handleDisconnect}
                disabled={disconnecting}
              >
                {disconnecting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Desconectando...
                  </>
                ) : (
                  <>
                    <Power className="h-3.5 w-3.5" />
                    Desconectar WhatsApp
                  </>
                )}
              </Button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-600 flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Protección anti-baneo activa:</strong> respuestas solo dentro de ventana
                reactiva de 24h, pausa humana simulada y control diario ({status?.dailyOutboundCount ?? 0}{" "}
                respuestas hoy).
              </span>
            </div>
          </div>
        ) : qrImageSrc ? (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/30 p-4 sm:p-6 flex flex-col md:flex-row items-center gap-6">
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              <div className="rounded-2xl bg-white p-3 border border-slate-200 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrImageSrc}
                  alt="Código QR para vincular WhatsApp"
                  className="h-56 w-56 sm:h-60 sm:w-60 object-contain"
                />
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-[11px] font-medium text-slate-600">
                <Clock className="h-3 w-3 text-[#2563EB]" />
                Se renueva en <strong>{countdown}s</strong>
              </div>
            </div>

            <div className="space-y-4 flex-1 text-left">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  Escanea este código desde tu teléfono
                </h3>
                <p className="text-xs text-slate-500">
                  La conexión se detectará automáticamente en unos segundos.
                </p>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white text-[11px] font-bold">
                    1
                  </span>
                  <span>
                    Abre <strong>WhatsApp</strong> en tu teléfono.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white text-[11px] font-bold">
                    2
                  </span>
                  <span>
                    Toca menú (⋮) o <strong>Configuración</strong> →{" "}
                    <strong>Dispositivos vinculados</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white text-[11px] font-bold">
                    3
                  </span>
                  <span>
                    Pulsa <strong>Vincular un dispositivo</strong> y apunta la cámara a este código.
                  </span>
                </li>
              </ol>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9"
                  onClick={() => void fetchStatus(true)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refrescar QR ahora
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-9 text-slate-500"
                  onClick={() => {
                    setQrImageSrc(null);
                    setWaitingForQr(false);
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          </div>
        ) : waitingForQr ? (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-6 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                Preparando tu código QR...
              </div>
              <p className="text-xs text-slate-500 max-w-sm">
                Estamos iniciando la sesión en el servidor de WhatsApp. Consultaremos automáticamente cada 3 segundos hasta que el código esté listo.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-slate-500"
              onClick={() => setWaitingForQr(false)}
            >
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                Listo para vincular tu número de WhatsApp
              </div>
              <p className="text-xs text-slate-500">
                Cada negocio cuenta con su propia instancia aislada y protecciones automáticas anti-baneo.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleGenerateQr}
              disabled={generating}
              className="min-h-10 bg-[#2563EB] hover:bg-[#1A5FAD] text-white shrink-0 w-full sm:w-auto"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generando QR...
                </>
              ) : (
                <>
                  <BotWtsLogo size={16} variant="mono" />
                  Generar QR
                </>
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
