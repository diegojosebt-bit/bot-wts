"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Save, Loader2, Upload, Building2, Bell, Globe, ArrowLeftRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CURRENCIES, LATAM_TIMEZONES } from "@/lib/constants";
import { formatDateTimeES } from "@/lib/utils";

interface BusinessData {
  name: string;
  address: string;
  phone: string;
  logoUrl: string | null;
  timezone: string;
  currency: string;
  showBsEquivalent: boolean;
  exchangeRateMode: "BCV" | "CUSTOM";
  customExchangeRate: number | null;
  cachedBcvRate: number | null;
  bcvUpdatedAt: string | null;
  readyNoticeEnabled: boolean;
  readyNoticeTemplate: string;
  reminderEnabled: boolean;
  reminderTemplate: string;
  reminderHour: number;
}

function formatBsPreview(usd: number, rate: number): string {
  return `Bs. ${new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(usd * rate)}`;
}

export function BusinessView() {
  const [data, setData] = useState<BusinessData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingRate, setRefreshingRate] = useState(false);

  useEffect(() => {
    fetch("/api/business")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.business && setData(d.business))
      .finally(() => setLoading(false));
  }, []);

  async function handleRefreshBcvRate() {
    setRefreshingRate(true);
    try {
      const res = await fetch("/api/business/refresh-rate", { method: "POST" });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "No se pudo actualizar la tasa BCV");
        return;
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              cachedBcvRate: d.rate,
              bcvUpdatedAt: d.updatedAt,
            }
          : prev
      );
      toast.success(`Tasa BCV actualizada: 1 USD = Bs. ${Number(d.rate).toFixed(2)}`);
    } finally {
      setRefreshingRate(false);
    }
  }

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !data) return;
    if (file.size > 1024 * 1024) {
      toast.error("El logotipo no puede superar 1 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setData({ ...data, logoUrl: String(reader.result) });
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    try {
      const res = await fetch("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        toast.success("Configuración del negocio guardada");
      } else {
        toast.error("Error al guardar");
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando datos del negocio...
      </div>
    );
  }

  return (
    <div className="p-6 pb-12 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Negocio</h1>
        <p className="text-xs text-slate-500">
          Datos del negocio, zona horaria, moneda y avisos automáticos por WhatsApp
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="h-4 w-4 text-indigo-600" />
              Datos del negocio
            </CardTitle>
            <CardDescription>
              Esta información aparece en la aplicación y la utiliza el asistente de IA.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              {data.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.logoUrl}
                  alt="Logotipo del negocio"
                  className="h-16 w-16 rounded-xl object-cover border border-slate-200"
                />
              ) : (
                <div className="h-16 w-16 rounded-xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-400">
                  Sin logo
                </div>
              )}
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  Subir logotipo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                </label>
                {data.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setData({ ...data, logoUrl: null })}
                    className="block text-[11px] text-rose-600 hover:underline cursor-pointer"
                  >
                    Quitar logotipo
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Nombre del negocio *</Label>
                <Input
                  value={data.name}
                  onChange={(e) => setData({ ...data, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Teléfono de contacto / urgencias</Label>
                <Input
                  value={data.phone}
                  onChange={(e) => setData({ ...data, phone: e.target.value })}
                  placeholder="+58 412 123 4567"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Dirección completa</Label>
              <Input
                value={data.address}
                onChange={(e) => setData({ ...data, address: e.target.value })}
                placeholder="Av. Principal, Caracas"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <Label className="inline-flex items-center gap-1">
                  <Globe className="h-3.5 w-3.5 text-indigo-500" /> Zona horaria
                </Label>
                <select
                  className="flex h-10 sm:h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm"
                  value={data.timezone || "America/Caracas"}
                  onChange={(e) => setData({ ...data, timezone: e.target.value })}
                >
                  {LATAM_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Moneda del negocio</Label>
                <select
                  className="flex h-10 sm:h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm"
                  value={data.currency || "USD"}
                  onChange={(e) => setData({ ...data, currency: e.target.value })}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Tasa de Cambio y Precios en Bolívares (Bs.) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-indigo-600" />
              Tasa de Cambio y Precios en Bolívares (Bs.)
            </CardTitle>
            <CardDescription>
              Permite que tu catálogo y tu asistente de IA coticen automáticamente precios en Bolívares para Pago Móvil o transferencias.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Mostrar y calcular precios en Bolívares (Bs.)
                </div>
                <div className="text-xs text-slate-500">
                  Activa la conversión automática desde tus precios base en USD ($)
                </div>
              </div>
              <Switch
                checked={Boolean(data.showBsEquivalent)}
                onCheckedChange={(v) => setData({ ...data, showBsEquivalent: v })}
              />
            </div>

            {data.showBsEquivalent && (
              <div className="space-y-4 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setData({ ...data, exchangeRateMode: "BCV" })}
                    className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      data.exchangeRateMode !== "CUSTOM"
                        ? "border-indigo-600 bg-white ring-1 ring-indigo-600"
                        : "border-slate-200 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">
                      Tasa BCV Automática
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Obtiene la tasa oficial del BCV automáticamente cada 2 horas.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setData({ ...data, exchangeRateMode: "CUSTOM" })}
                    className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      data.exchangeRateMode === "CUSTOM"
                        ? "border-indigo-600 bg-white ring-1 ring-indigo-600"
                        : "border-slate-200 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">
                      Tasa de Reposición / Personalizada
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Define tu propia tasa fija en Bs. por cada $1 USD.
                    </div>
                  </button>
                </div>

                {data.exchangeRateMode !== "CUSTOM" ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3.5">
                    <div className="space-y-0.5">
                      <div className="text-xs text-slate-500">Tasa oficial BCV vigente</div>
                      <div className="text-base font-bold text-slate-900">
                        {data.cachedBcvRate
                          ? `1 USD = ${formatBsPreview(1, data.cachedBcvRate)}`
                          : "Sin sincronizar aún"}
                      </div>
                      {data.bcvUpdatedAt && (
                        <div className="text-[11px] text-slate-400">
                          Última actualización: {formatDateTimeES(data.bcvUpdatedAt, data.timezone)}
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleRefreshBcvRate}
                      disabled={refreshingRate}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${refreshingRate ? "animate-spin" : ""}`}
                      />
                      {refreshingRate ? "Actualizando..." : "Actualizar tasa ahora"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-w-xs">
                    <Label htmlFor="customExchangeRate">
                      Tasa de reposición (Bs. por $1 USD)
                    </Label>
                    <Input
                      id="customExchangeRate"
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="bg-white"
                      placeholder="Ej. 68.50"
                      value={data.customExchangeRate ?? ""}
                      onChange={(e) =>
                        setData({
                          ...data,
                          customExchangeRate: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    />
                  </div>
                )}

                {(() => {
                  const previewRate =
                    data.exchangeRateMode === "CUSTOM"
                      ? data.customExchangeRate
                      : data.cachedBcvRate;
                  if (!previewRate || previewRate <= 0) return null;
                  return (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                      <strong>Vista previa:</strong> Un servicio de <strong>$20,00</strong> se cotizará en{" "}
                      <strong>{formatBsPreview(20, previewRate)}</strong>.
                    </div>
                  );
                })()}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600" />
              Avisos automáticos por WhatsApp
            </CardTitle>
            <CardDescription>
              Variables disponibles: {"{nombre}"}, {"{vehiculo}"}, {"{negocio}"}, {"{fecha}"}, {"{hora}"}, {"{servicio}"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2.5 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Aviso de «Listo para retirar»
                  </div>
                  <div className="text-xs text-slate-500">
                    Se envía automáticamente por WhatsApp al cambiar una cita a estado «Listo para retirar».
                  </div>
                </div>
                <Switch
                  checked={data.readyNoticeEnabled}
                  onCheckedChange={(v) => setData({ ...data, readyNoticeEnabled: v })}
                />
              </div>
              <Textarea
                rows={3}
                className="resize-none"
                value={data.readyNoticeTemplate}
                onChange={(e) => setData({ ...data, readyNoticeTemplate: e.target.value })}
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Recordatorio de cita el día anterior
                  </div>
                  <div className="text-xs text-slate-500">
                    Envía un recordatorio automático por WhatsApp a los clientes con cita al día siguiente.
                  </div>
                </div>
                <Switch
                  checked={data.reminderEnabled}
                  onCheckedChange={(v) => setData({ ...data, reminderEnabled: v })}
                />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Label>Hora de envío ({data.timezone || "America/Caracas"}):</Label>
                <Input
                  type="number"
                  min={7}
                  max={21}
                  className="w-20 h-8"
                  value={data.reminderHour}
                  onChange={(e) => setData({ ...data, reminderHour: Number(e.target.value) })}
                />
                <span className="text-slate-400">:00 h</span>
              </div>
              <Textarea
                rows={3}
                className="resize-none"
                value={data.reminderTemplate}
                onChange={(e) => setData({ ...data, reminderTemplate: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        <Button type="submit" disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar cambios"}
        </Button>
      </form>
    </div>
  );
}
