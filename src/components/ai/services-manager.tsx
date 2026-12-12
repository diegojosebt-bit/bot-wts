"use client";

import { useState, useRef, useEffect } from "react";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Copy,
  Loader2,
  ChevronDown,
  FileSpreadsheet,
  Upload,
  Sparkles,
  Check,
  X,
  AlertCircle,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SERVICE_TEMPLATE_PACKS,
  type IndustryServiceTemplatePack,
} from "@/lib/service-templates";
import { cn, formatCurrency } from "@/lib/utils";

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceFrom: number | null;
  requiresAssessment: boolean;
  active: boolean;
}

interface ParsedExcelRow {
  rowNumber: number;
  name: string;
  durationMinutes: number;
  priceFrom: number | null;
  requiresAssessment: boolean;
  description: string;
  error?: string;
}

interface ServicesManagerProps {
  services: ServiceItem[];
  onServicesChange: React.Dispatch<React.SetStateAction<ServiceItem[]>>;
  exchangeRate: { rate: number; source: string } | null;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseYesNo(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  const v = String(raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return v === "si" || v === "yes" || v === "true" || v === "1" || v === "x";
}

function parseNumeric(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .trim()
    .replace(/[$€\s]/g, "")
    .replace(",", ".");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function ServicesManager({
  services,
  onServicesChange,
  exchangeRate,
}: ServicesManagerProps) {
  // Fast-entry bar state
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [duration, setDuration] = useState("30");
  const [price, setPrice] = useState("");
  const [requiresAssessment, setRequiresAssessment] = useState(false);
  const [description, setDescription] = useState("");
  const [showDescInput, setShowDescInput] = useState(false);
  const [adding, setAdding] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Inline editing state
  const [editingCell, setEditingCell] = useState<{
    id: string;
    field: "name" | "durationMinutes" | "priceFrom";
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingCellId, setSavingCellId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  // Template pack confirmation state
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const templateMenuRef = useRef<HTMLDivElement>(null);
  const [pendingPack, setPendingPack] = useState<IndustryServiceTemplatePack | null>(null);
  const [applyingBatch, setApplyingBatch] = useState(false);

  // Excel import preview modal state
  const [importRows, setImportRows] = useState<ParsedExcelRow[] | null>(null);
  const [importFileName, setImportFileName] = useState("");
  const [importMode, setImportMode] = useState<"append" | "replace">("append");
  const [parsingExcel, setParsingExcel] = useState(false);

  useEffect(() => {
    // Auto-focus en Nombre al abrir la pestaña de Servicios
    const t = setTimeout(() => {
      nameInputRef.current?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!templateMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (templateMenuRef.current && !templateMenuRef.current.contains(event.target as Node)) {
        setTemplateMenuOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === "Escape") setTemplateMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [templateMenuOpen]);

  async function handleQuickAdd(e?: React.FormEvent) {
    e?.preventDefault();
    if (adding) return;

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      toast.error("Escribe un nombre de servicio (mínimo 2 caracteres)");
      nameInputRef.current?.focus();
      return;
    }

    const parsedDuration = duration.trim() === "" ? 30 : Math.round(Number(duration));
    if (!Number.isFinite(parsedDuration) || parsedDuration < 5 || parsedDuration > 480) {
      toast.error("La duración debe estar entre 5 y 480 minutos");
      return;
    }

    let parsedPrice: number | null = null;
    if (!requiresAssessment && price.trim() !== "") {
      const n = Number(price);
      if (!Number.isFinite(n) || n < 0) {
        toast.error("El precio debe ser un número mayor o igual a 0");
        return;
      }
      parsedPrice = Math.round(n * 100) / 100;
    }

    setAdding(true);
    try {
      const res = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          description: description.trim(),
          durationMinutes: parsedDuration,
          priceFrom: requiresAssessment ? null : parsedPrice,
          requiresAssessment,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo añadir el servicio");
        return;
      }

      if (data.service) {
        const created = data.service as ServiceItem;
        onServicesChange((prev) => [...prev, created]);
        setJustAddedId(created.id);
        setTimeout(() => {
          setJustAddedId((curr) => (curr === created.id ? null : curr));
        }, 1800);
      }

      toast.success(`«${cleanName}» añadido`);
      setName("");
      setDuration("30");
      setPrice("");
      setRequiresAssessment(false);
      setDescription("");
      setShowDescInput(false);

      // Devolver foco automáticamente al campo Nombre para seguir cargando con teclado
      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
      });
    } finally {
      setAdding(false);
    }
  }

  function handleQuickKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleQuickAdd();
    }
  }

  function startInlineEdit(svc: ServiceItem, field: "name" | "durationMinutes" | "priceFrom") {
    if (field === "priceFrom" && svc.requiresAssessment) return;
    setEditingCell({ id: svc.id, field });
    if (field === "name") setEditValue(svc.name);
    else if (field === "durationMinutes") setEditValue(String(svc.durationMinutes));
    else setEditValue(svc.priceFrom !== null ? String(svc.priceFrom) : "");
  }

  async function commitInlineEdit(svc: ServiceItem) {
    if (!editingCell || editingCell.id !== svc.id) return;
    const { field } = editingCell;
    const raw = editValue.trim();
    setEditingCell(null);

    const payload: Record<string, unknown> = {};
    if (field === "name") {
      if (raw.length < 2 || raw === svc.name) return;
      payload.name = raw;
    } else if (field === "durationMinutes") {
      const n = Math.round(Number(raw));
      if (!Number.isFinite(n) || n < 5 || n > 480) {
        toast.error("Duración inválida (5 a 480 min)");
        return;
      }
      if (n === svc.durationMinutes) return;
      payload.durationMinutes = n;
    } else if (field === "priceFrom") {
      const nextPrice = raw === "" ? null : Number(raw);
      if (nextPrice !== null && (!Number.isFinite(nextPrice) || nextPrice < 0)) {
        toast.error("Precio inválido (debe ser >= 0)");
        return;
      }
      const rounded = nextPrice !== null ? Math.round(nextPrice * 100) / 100 : null;
      if (rounded === svc.priceFrom) return;
      payload.priceFrom = rounded;
    }

    const prevSnapshot = services;
    setSavingCellId(svc.id);
    onServicesChange((curr) =>
      curr.map((s) => (s.id === svc.id ? { ...s, ...payload } : s))
    );

    try {
      const res = await fetch(`/api/services/${svc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        onServicesChange(prevSnapshot);
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || "No se pudo actualizar");
      }
    } catch {
      onServicesChange(prevSnapshot);
      toast.error("Error de red al actualizar");
    } finally {
      setSavingCellId(null);
    }
  }

  async function handleToggleAssessment(svc: ServiceItem) {
    const nextVal = !svc.requiresAssessment;
    const prevSnapshot = services;
    onServicesChange((curr) =>
      curr.map((s) =>
        s.id === svc.id
          ? { ...s, requiresAssessment: nextVal, priceFrom: nextVal ? null : s.priceFrom }
          : s
      )
    );
    const res = await fetch(`/api/services/${svc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requiresAssessment: nextVal }),
    });
    if (!res.ok) {
      onServicesChange(prevSnapshot);
      toast.error("No se pudo actualizar el servicio");
    }
  }

  async function handleDuplicate(svc: ServiceItem) {
    if (duplicatingId) return;
    setDuplicatingId(svc.id);
    try {
      const res = await fetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${svc.name} (copia)`.slice(0, 120),
          description: svc.description,
          durationMinutes: svc.durationMinutes,
          priceFrom: svc.requiresAssessment ? null : svc.priceFrom,
          requiresAssessment: svc.requiresAssessment,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.service) {
        const created = data.service as ServiceItem;
        onServicesChange((prev) => [...prev, created]);
        setJustAddedId(created.id);
        setTimeout(() => setJustAddedId((curr) => (curr === created.id ? null : curr)), 1600);
        toast.success("Servicio duplicado");
      } else {
        toast.error(data.error || "No se pudo duplicar");
      }
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleDelete(id: string) {
    const prevSnapshot = services;
    onServicesChange((curr) => curr.filter((s) => s.id !== id));
    const res = await fetch(`/api/services/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Servicio eliminado");
    } else {
      onServicesChange(prevSnapshot);
      toast.error("No se pudo eliminar el servicio");
    }
  }

  async function applyBatch(
    items: Array<{
      name: string;
      description: string;
      durationMinutes: number;
      priceFrom: number | null;
      requiresAssessment: boolean;
    }>,
    mode: "append" | "replace",
    successLabel: string
  ) {
    setApplyingBatch(true);
    try {
      const res = await fetch("/api/services/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, services: items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo completar la carga en lote");
        return false;
      }
      if (Array.isArray(data.services)) {
        onServicesChange(data.services as ServiceItem[]);
      }
      toast.success(successLabel);
      return true;
    } finally {
      setApplyingBatch(false);
    }
  }

  function handleSelectTemplatePack(pack: IndustryServiceTemplatePack) {
    if (services.length === 0) {
      void applyBatch(
        pack.services,
        "append",
        `Plantilla «${pack.shortLabel}» cargada (${pack.services.length} servicios)`
      );
    } else {
      setPendingPack(pack);
    }
  }

  async function handleDownloadExcelTemplate() {
    try {
      const XLSX = await import("xlsx");
      const rows = [
        {
          nombre: "Cambio de pantalla",
          duracion_min: 60,
          precio_usd: 25,
          requiere_valoracion: "NO",
          descripcion: "Reemplazo de módulo display con prueba de tacto y brillo.",
        },
        {
          nombre: "Diagnóstico técnico avanzado",
          duracion_min: 30,
          precio_usd: 0,
          requiere_valoracion: "SI",
          descripcion: "Revisión de placa base y presupuesto personalizado.",
        },
      ];
      const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: ["nombre", "duracion_min", "precio_usd", "requiere_valoracion", "descripcion"],
      });
      worksheet["!cols"] = [
        { wch: 30 },
        { wch: 14 },
        { wch: 12 },
        { wch: 20 },
        { wch: 46 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Servicios");
      XLSX.writeFile(workbook, "plantilla-servicios-botwts.xlsx");
      toast.success("Plantilla Excel descargada");
    } catch (err) {
      console.error("Error generating Excel template:", err);
      toast.error("No se pudo generar la plantilla Excel");
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setParsingExcel(true);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        toast.error("El archivo no contiene hojas válidas");
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
      });

      if (rawRows.length === 0) {
        toast.error("El archivo está vacío. Usa la plantilla Excel de ejemplo.");
        return;
      }

      const parsed: ParsedExcelRow[] = rawRows.slice(0, 200).map((raw, idx) => {
        const normalized: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw)) {
          normalized[normalizeHeaderKey(k)] = v;
        }

        const rowName = String(
          normalized.nombre ?? normalized.servicio ?? normalized.name ?? ""
        ).trim();

        const rawDur =
          normalized.duracion_min ??
          normalized.duracion ??
          normalized.minutos ??
          normalized.duration_minutes ??
          "";
        const parsedDurNum = parseNumeric(rawDur);
        const durationMinutes =
          rawDur === "" || rawDur === null || rawDur === undefined
            ? 30
            : parsedDurNum !== null
              ? Math.round(parsedDurNum)
              : NaN;

        const requiresAssess = parseYesNo(
          normalized.requiere_valoracion ??
            normalized.valoracion ??
            normalized.requires_assessment ??
            "NO"
        );

        const rawPrice =
          normalized.precio_usd ??
          normalized.precio ??
          normalized.price ??
          normalized.price_from ??
          "";
        const parsedPriceNum = parseNumeric(rawPrice);

        const desc = String(
          normalized.descripcion ?? normalized.description ?? normalized.notas ?? ""
        ).trim();

        let error: string | undefined;
        if (rowName.length < 2) {
          error = "Falta el nombre del servicio";
        } else if (!Number.isFinite(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
          error = "Duración inválida (5–480 min)";
        } else if (!requiresAssess && rawPrice !== "" && (parsedPriceNum === null || parsedPriceNum < 0)) {
          error = "Precio inválido (debe ser >= 0)";
        }

        return {
          rowNumber: idx + 2,
          name: rowName,
          durationMinutes: Number.isFinite(durationMinutes) ? durationMinutes : 30,
          priceFrom:
            requiresAssess || parsedPriceNum === null
              ? null
              : Math.round(parsedPriceNum * 100) / 100,
          requiresAssessment: requiresAssess,
          description: desc.slice(0, 500),
          error,
        };
      });

      setImportFileName(file.name);
      setImportMode("append");
      setImportRows(parsed);
    } catch (err) {
      console.error("Error parsing Excel/CSV:", err);
      toast.error("No se pudo leer el archivo. Verifica que sea .xlsx, .xls o .csv válido.");
    } finally {
      setParsingExcel(false);
    }
  }

  const validImportRows = (importRows ?? []).filter((r) => !r.error);
  const invalidImportRows = (importRows ?? []).filter((r) => Boolean(r.error));

  async function handleConfirmImport() {
    if (validImportRows.length === 0) return;
    const ok = await applyBatch(
      validImportRows.map((r) => ({
        name: r.name,
        description: r.description,
        durationMinutes: r.durationMinutes,
        priceFrom: r.priceFrom,
        requiresAssessment: r.requiresAssessment,
      })),
      importMode,
      `${validImportRows.length} servicio${validImportRows.length === 1 ? "" : "s"} importado${validImportRows.length === 1 ? "" : "s"} correctamente`
    );
    if (ok) {
      setImportRows(null);
      setImportFileName("");
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-slate-200/80 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base tracking-tight font-semibold flex items-center gap-2">
                <Wrench className="h-4 w-4 text-[#2563EB]" />
                Catálogo de servicios
                <Badge variant="secondary" className="text-[11px] tabular-nums font-medium">
                  {services.length}
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Añade con Enter, carga una plantilla por rubro o importa tu lista desde Excel sin gastar IA.
              </CardDescription>
            </div>

            {/* Acciones secundarias compactas en cabecera */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div ref={templateMenuRef} className="relative">
                <Button
                  type="button"
                  variant="outline"
                  disabled={applyingBatch}
                  onClick={() => setTemplateMenuOpen((v) => !v)}
                  aria-expanded={templateMenuOpen}
                  className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5 border-slate-200/80 text-slate-700 hover:bg-slate-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Plantilla por rubro</span>
                  <ChevronDown
                    className={cn(
                      "w-3.5 h-3.5 text-slate-400 transition-transform duration-150",
                      templateMenuOpen && "rotate-180"
                    )}
                  />
                </Button>

                {templateMenuOpen && (
                  <div className="absolute right-0 mt-1.5 z-40 w-64 rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-lg">
                    <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-500 border-b border-slate-100 mb-1">
                      Carga instantánea (6 servicios · 0 IA)
                    </div>
                    {SERVICE_TEMPLATE_PACKS.map((pack) => (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => {
                          setTemplateMenuOpen(false);
                          handleSelectTemplatePack(pack);
                        }}
                        className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-slate-50 transition-colors cursor-pointer flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-xs font-medium text-slate-900">{pack.label}</span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {pack.services.length}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 line-clamp-1">
                          {pack.description}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadExcelTemplate}
                className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5 border-slate-200/80 text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Plantilla Excel</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={parsingExcel || applyingBatch}
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5 border-slate-200/80 text-slate-700 hover:bg-slate-50"
              >
                {parsingExcel ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                )}
                <span>Importar Excel</span>
              </Button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={handleFileSelected}
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Diálogo inline compacto al elegir plantilla cuando ya existen servicios */}
          {pendingPack && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-xs text-slate-800">
                <span className="font-semibold text-[#1A5FAD]">
                  Plantilla «{pendingPack.label}»
                </span>{" "}
                ({pendingPack.services.length} servicios): ¿Añadir a tu lista o reemplazar los actuales?
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  disabled={applyingBatch}
                  onClick={async () => {
                    const pack = pendingPack;
                    const ok = await applyBatch(
                      pack.services,
                      "append",
                      `${pack.services.length} servicios añadidos desde «${pack.shortLabel}»`
                    );
                    if (ok) setPendingPack(null);
                  }}
                  className="h-8 px-2.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1A5FAD] text-white"
                >
                  {applyingBatch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Añadir a mi lista"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={applyingBatch}
                  onClick={async () => {
                    const pack = pendingPack;
                    const ok = await applyBatch(
                      pack.services,
                      "replace",
                      `Catálogo reemplazado con «${pack.shortLabel}» (${pack.services.length} servicios)`
                    );
                    if (ok) setPendingPack(null);
                  }}
                  className="h-8 px-2.5 text-xs font-medium rounded-lg border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  Reemplazar actuales
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={applyingBatch}
                  onClick={() => setPendingPack(null)}
                  className="h-8 px-2 text-xs text-slate-500"
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}

          {/* Barra rápida en fila única con tecla Enter */}
          <form onSubmit={handleQuickAdd} className="space-y-2">
            <div className="flex flex-col md:flex-row md:items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2">
              <div className="flex-1 min-w-0">
                <Input
                  ref={nameInputRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={handleQuickKeyDown}
                  placeholder="Nombre del servicio * (Enter para guardar)"
                  aria-label="Nombre del servicio"
                  className="h-9 bg-white text-sm border-slate-200/80"
                />
              </div>

              <div className="grid grid-cols-2 md:flex md:items-center gap-2">
                <div className="relative md:w-24">
                  <Input
                    type="number"
                    min={5}
                    max={480}
                    step={1}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="30"
                    aria-label="Duración en minutos"
                    className="h-9 bg-white pr-9 text-sm tabular-nums border-slate-200/80"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                    min
                  </span>
                </div>

                <div className="relative md:w-28">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    $
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={requiresAssessment}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="0.00"
                    aria-label="Precio desde en dólares"
                    className="h-9 bg-white pl-6 text-sm tabular-nums border-slate-200/80 disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between md:justify-start gap-2.5">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none px-1 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={requiresAssessment}
                    onChange={(e) => setRequiresAssessment(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  Valoración
                </label>

                <Button
                  type="submit"
                  disabled={adding}
                  className="h-9 min-w-[96px] px-3.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1A5FAD] text-white transition-all duration-150 active:scale-[0.98] shrink-0"
                >
                  {adding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Añadir
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Toggle discreto para descripción opcional */}
            <div className="flex flex-col gap-1.5 px-0.5">
              <button
                type="button"
                onClick={() => setShowDescInput((v) => !v)}
                className="self-start text-[11px] font-medium text-slate-500 hover:text-[#2563EB] transition-colors cursor-pointer"
              >
                {showDescInput ? "− Ocultar descripción opcional" : "+ Descripción opcional"}
              </button>
              {showDescInput && (
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onKeyDown={handleQuickKeyDown}
                  placeholder="Descripción breve para la IA (ej. Incluye diagnóstico y garantía de 30 días)"
                  className="h-8 text-xs bg-white border-slate-200/80"
                />
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Lista compacta con edición inline al hacer clic */}
      <Card className="border-slate-200/80 shadow-xs overflow-hidden">
        {services.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              Aún no tienes servicios cargados
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Escribe tu primer servicio arriba y pulsa <strong>Enter</strong>, o usa{" "}
              <strong>Plantilla por rubro</strong> para cargar 6 servicios en un clic.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            <div className="hidden md:grid md:grid-cols-[1fr_92px_130px_108px_68px] items-center gap-2 px-4 py-2 bg-slate-50/70 text-[11px] font-medium text-slate-500">
              <span>Servicio (clic para editar)</span>
              <span>Duración</span>
              <span>Precio «desde»</span>
              <span>Valoración</span>
              <span className="text-right">Acciones</span>
            </div>

            {services.map((s) => {
              const isEditingName = editingCell?.id === s.id && editingCell.field === "name";
              const isEditingDuration =
                editingCell?.id === s.id && editingCell.field === "durationMinutes";
              const isEditingPrice =
                editingCell?.id === s.id && editingCell.field === "priceFrom";

              return (
                <div
                  key={s.id}
                  className={cn(
                    "px-4 py-2.5 flex flex-col md:grid md:grid-cols-[1fr_92px_130px_108px_68px] md:items-center gap-2 transition-colors duration-300 hover:bg-slate-50/50",
                    justAddedId === s.id && "bg-emerald-50/70 ring-1 ring-inset ring-emerald-300"
                  )}
                >
                  {/* Nombre + descripción */}
                  <div className="min-w-0">
                    {isEditingName ? (
                      <Input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => void commitInlineEdit(s)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void commitInlineEdit(s);
                          } else if (e.key === "Escape") {
                            setEditingCell(null);
                          }
                        }}
                        className="h-8 text-sm font-medium bg-white"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => startInlineEdit(s, "name")}
                        className="text-left group w-full cursor-text"
                        title="Clic para editar nombre"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900 truncate group-hover:text-[#2563EB] transition-colors">
                            {s.name}
                          </span>
                          {savingCellId === s.id && (
                            <Loader2 className="w-3 h-3 animate-spin text-[#2563EB] shrink-0" />
                          )}
                          {justAddedId === s.id && (
                            <Badge variant="success" className="text-[10px] py-0">
                              Nuevo
                            </Badge>
                          )}
                        </div>
                        {s.description && (
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {s.description}
                          </p>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Controles numéricos y acciones en móvil/desktop */}
                  <div className="flex flex-wrap items-center gap-2 md:contents">
                    {/* Duración inline */}
                    <div>
                      {isEditingDuration ? (
                        <Input
                          autoFocus
                          type="number"
                          min={5}
                          max={480}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onBlur={() => void commitInlineEdit(s)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitInlineEdit(s);
                            } else if (e.key === "Escape") {
                              setEditingCell(null);
                            }
                          }}
                          className="h-7 w-20 text-xs tabular-nums bg-white"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => startInlineEdit(s, "durationMinutes")}
                          className="inline-flex items-center rounded-md border border-slate-200/80 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 tabular-nums hover:border-[#2563EB]/50 hover:text-[#2563EB] transition-colors cursor-text"
                          title="Clic para editar duración"
                        >
                          {s.durationMinutes} min
                        </button>
                      )}
                    </div>

                    {/* Precio inline + equivalente Bs */}
                    <div className="flex flex-col items-start">
                      {s.requiresAssessment ? (
                        <Badge variant="warning" className="text-[10px] font-medium">
                          A valorar
                        </Badge>
                      ) : isEditingPrice ? (
                        <Input
                          autoFocus
                          type="number"
                          min={0}
                          step="0.01"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onBlur={() => void commitInlineEdit(s)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitInlineEdit(s);
                            } else if (e.key === "Escape") {
                              setEditingCell(null);
                            }
                          }}
                          className="h-7 w-24 text-xs tabular-nums bg-white"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => startInlineEdit(s, "priceFrom")}
                          className="inline-flex items-center rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 text-xs font-semibold text-emerald-800 tabular-nums hover:border-emerald-400 transition-colors cursor-text"
                          title="Clic para editar precio"
                        >
                          {s.priceFrom !== null ? formatCurrency(s.priceFrom) : "Sin precio"}
                        </button>
                      )}
                      {!s.requiresAssessment && exchangeRate && s.priceFrom !== null && (
                        <span className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                          ≈ Bs.{" "}
                          {new Intl.NumberFormat("es-VE", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          }).format(s.priceFrom * exchangeRate.rate)}
                        </span>
                      )}
                    </div>

                    {/* Checkbox Valoración */}
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none ml-auto md:ml-0">
                      <input
                        type="checkbox"
                        checked={s.requiresAssessment}
                        onChange={() => void handleToggleAssessment(s)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#2563EB]"
                      />
                      <span className="md:hidden">Valoración</span>
                      <span className="hidden md:inline text-[11px] text-slate-500">
                        {s.requiresAssessment ? "Sí" : "No"}
                      </span>
                    </label>

                    {/* Duplicar y Eliminar */}
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => void handleDuplicate(s)}
                        disabled={duplicatingId === s.id}
                        className="p-1.5 rounded-md text-slate-400 hover:text-[#2563EB] hover:bg-blue-50/70 transition-colors cursor-pointer"
                        title="Duplicar servicio"
                      >
                        {duplicatingId === s.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(s.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50/70 transition-colors cursor-pointer"
                        title="Eliminar servicio"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Modal compacto de Vista Previa para Importación Excel/CSV */}
      <Dialog
        open={importRows !== null}
        onOpenChange={(open) => {
          if (!open && !applyingBatch) {
            setImportRows(null);
            setImportFileName("");
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base tracking-tight font-semibold flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Vista previa de importación
            </DialogTitle>
            <DialogDescription className="text-xs">
              Archivo: <strong>{importFileName}</strong> · Procesado localmente en tu navegador (0 tokens IA).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 tabular-nums">
                  <Check className="w-3.5 h-3.5" />
                  {validImportRows.length} servicios listos para importar
                </span>
                {invalidImportRows.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-rose-600 tabular-nums">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {invalidImportRows.length} con error (se omitirán)
                  </span>
                )}
              </div>

              {services.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImportMode("append")}
                    className={cn(
                      "px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                      importMode === "append"
                        ? "bg-[#2563EB] text-white"
                        : "bg-white border border-slate-200 text-slate-600"
                    )}
                  >
                    Añadir a existentes
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode("replace")}
                    className={cn(
                      "px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                      importMode === "replace"
                        ? "bg-rose-600 text-white"
                        : "bg-white border border-slate-200 text-slate-600"
                    )}
                  >
                    Reemplazar catálogo
                  </button>
                </div>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200/80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-medium">Fila</th>
                    <th className="px-3 py-2 font-medium">Nombre</th>
                    <th className="px-3 py-2 font-medium">Duración</th>
                    <th className="px-3 py-2 font-medium">Precio</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(importRows ?? []).map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={row.error ? "bg-rose-50/70 text-rose-900" : "bg-white"}
                    >
                      <td className="px-3 py-2 tabular-nums text-slate-400">#{row.rowNumber}</td>
                      <td className="px-3 py-2 font-medium">
                        {row.name || <span className="italic text-rose-600">(vacío)</span>}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{row.durationMinutes} min</td>
                      <td className="px-3 py-2 tabular-nums">
                        {row.requiresAssessment
                          ? "Valoración"
                          : row.priceFrom !== null
                            ? formatCurrency(row.priceFrom)
                            : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {row.error ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700">
                            <X className="w-3 h-3" />
                            {row.error}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <Check className="w-3 h-3" />
                            Válido
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={applyingBatch}
              onClick={() => {
                setImportRows(null);
                setImportFileName("");
              }}
              className="h-9 px-3.5 text-xs font-medium rounded-lg"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={applyingBatch || validImportRows.length === 0}
              onClick={() => void handleConfirmImport()}
              className="h-9 px-4 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1A5FAD] text-white transition-all duration-150 active:scale-[0.98]"
            >
              {applyingBatch ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Importando...
                </>
              ) : (
                `Confirmar importación (${validImportRows.length})`
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
