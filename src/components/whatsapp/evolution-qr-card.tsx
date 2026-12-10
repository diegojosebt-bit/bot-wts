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

interface EvolutionStatusResponse {
  configured: boolean;
  connectionType: string;
  instanceName: string | null;
  qrStatus: "disconnected" | "connecting" | "connected" | "banned_risk" | string;
  connectedPhone: string | null;
  qrCodeBase64: string | null;
  dailyOutboundCount: number;
}

const QR_REFRESH_SECONDS = 35;

export function EvolutionQrCard({ onConnected }: { onConnected?: () => void }) {
  const [status, setStatus] = useState<EvolutionStatusResponse | null>(null);
  const [qrBase64, setQrBase64] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(QR_REFRESH_SECONDS);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const wasConnectedRef = useRef(false);

  const fetchStatus = useCallback(
    async (refreshQr = false) => {
      try {
        const res = await fetch(
          `/api/evolution/instance/status${refreshQr ? "?refreshQr=1" : ""}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as EvolutionStatusResponse;
        setStatus(data);

        if (data.qrCodeBase64) {
          setQrBase64(data.qrCodeBase64);
          setCountdown(QR_REFRESH_SECONDS);
        }

        if (data.qrStatus === "connected") {
          setQrBase64(null);
          if (!wasConnectedRef.current) {
            wasConnectedRef.current = true;
            onConnected?.();
          }
        } else {
          wasConnectedRef.current = false;
        }
      } finally {
        setLoading(false);
      }
    },
    [onConnected]
  );

  useEffect(() => {
    fetchStatus(false);
  }, [fetchStatus]);

  // Polling de estado cada 4s mientras el QR esté visible en pantalla
  useEffect(() => {
    if (!qrBase64 || status?.qrStatus === "connected") return;

    const statusTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchStatus(false);
      }
    }, 4000);

    return () => clearInterval(statusTimer);
  }, [qrBase64, status?.qrStatus, fetchStatus]);

  // Temporizador visual de renovación automática cada 35 segundos
  useEffect(() => {
    if (!qrBase64 || status?.qrStatus === "connected") return;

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
  }, [qrBase64, status?.qrStatus, fetchStatus]);

  async function handleGenerateQr() {
    setGenerating(true);
    try {
      const res = await fetch("/api/evolution/instance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo generar el código QR");
        return;
      }
      if (data.qrCodeBase64) {
        setQrBase64(data.qrCodeBase64);
        setCountdown(QR_REFRESH_SECONDS);
        toast.success("Código QR listo. Escanéalo desde WhatsApp.");
      } else {
        await fetchStatus(true);
      }
      setStatus((prev) => ({
        configured: true,
        connectionType: "evolution_qr",
        instanceName: data.instanceName || prev?.instanceName || null,
        qrStatus: "connecting",
        connectedPhone: prev?.connectedPhone || null,
        qrCodeBase64: data.qrCodeBase64 || null,
        dailyOutboundCount: prev?.dailyOutboundCount || 0,
      }));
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
      setQrBase64(null);
      wasConnectedRef.current = false;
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
          variant={isConnected ? "success" : qrBase64 ? "default" : "secondary"}
          className="gap-1.5 py-1 px-2.5 self-start sm:self-center shrink-0"
        >
          {isConnected ? (
            <>
              <Wifi className="h-3 w-3" />
              Conectado
            </>
          ) : qrBase64 ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" />
              Esperando escaneo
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
                <div className="text-xs text-emerald-800">
                  Número activo:{" "}
                  <strong>
                    {status?.connectedPhone
                      ? formatPhoneDisplay(status.connectedPhone)
                      : "Vinculado por QR"}
                  </strong>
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
        ) : qrBase64 ? (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/30 p-4 sm:p-6 flex flex-col md:flex-row items-center gap-6">
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              <div className="rounded-2xl bg-white p-3 border border-slate-200 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrBase64}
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
                  onClick={() => fetchStatus(true)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refrescar QR ahora
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-9 text-slate-500"
                  onClick={() => setQrBase64(null)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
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
                  Generar Código QR
                </>
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
