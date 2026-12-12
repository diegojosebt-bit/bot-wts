"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Package,
  Plus,
  Trash2,
  Loader2,
  FileSpreadsheet,
  Upload,
  Check,
  X,
  AlertCircle,
  Search,
  ExternalLink,
  Link2,
  Unlink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatCurrency, formatDateTimeES } from "@/lib/utils";

export interface ProductItem {
  id: string;
  externalSku: string | null;
  name: string;
  category: string | null;
  description: string | null;
  priceUsd: number;
  offerPriceUsd: number | null;
  wholesalePriceUsd: number | null;
  stockQty: number | null;
  isActive: boolean;
  productUrl: string | null;
}

interface ParsedExcelProductRow {
  rowNumber: number;
  externalSku: string | null;
  name: string;
  category: string | null;
  priceUsd: number;
  offerPriceUsd: number | null;
  wholesalePriceUsd: number | null;
  stockQty: number | null;
  isActive: boolean;
  description: string | null;
  productUrl: string | null;
  error?: string;
}

interface ProductsManagerProps {
  products: ProductItem[];
  onProductsChange: React.Dispatch<React.SetStateAction<ProductItem[]>>;
  exchangeRate: { rate: number; source: string } | null;
  catalogSyncSlug: string | null;
  catalogLastSyncedAt: string | null;
  onSyncConfigChange: (next: {
    catalogSyncSlug: string | null;
    catalogLastSyncedAt: string | null;
  }) => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isDisplayableShortSku(sku: string | null | undefined): boolean {
  if (!sku) return false;
  const trimmed = sku.trim();
  if (!trimmed || trimmed.length > 20) return false;
  if (UUID_REGEX.test(trimmed)) return false;
  return true;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseActiveFlag(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  const v = String(raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!v) return true;
  if (v === "no" || v === "false" || v === "0" || v === "inactivo") return false;
  return true;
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

export function ProductsManager({
  products,
  onProductsChange,
  exchangeRate,
  catalogSyncSlug,
  catalogLastSyncedAt,
  onSyncConfigChange,
}: ProductsManagerProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Mi Catálogo sync link state
  const [slugDraft, setSlugDraft] = useState(catalogSyncSlug || "");
  const [editingSync, setEditingSync] = useState(false);
  const [savingSync, setSavingSync] = useState(false);

  useEffect(() => {
    setSlugDraft(catalogSyncSlug || "");
  }, [catalogSyncSlug]);

  // Fast-entry bar state
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [priceUsd, setPriceUsd] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [offerPriceUsd, setOfferPriceUsd] = useState("");
  const [wholesalePriceUsd, setWholesalePriceUsd] = useState("");
  const [externalSku, setExternalSku] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [description, setDescription] = useState("");
  const [adding, setAdding] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Search & inline editing
  const [search, setSearch] = useState("");
  const [editingCell, setEditingCell] = useState<{
    id: string;
    field: "name" | "priceUsd" | "stockQty";
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingCellId, setSavingCellId] = useState<string | null>(null);

  // Excel preview modal
  const [importRows, setImportRows] = useState<ParsedExcelProductRow[] | null>(null);
  const [importFileName, setImportFileName] = useState("");
  const [importMode, setImportMode] = useState<"upsert" | "replace">("upsert");
  const [parsingExcel, setParsingExcel] = useState(false);
  const [applyingBatch, setApplyingBatch] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      nameInputRef.current?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, []);

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const activeCount = useMemo(
    () => products.filter((p) => p.isActive).length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.externalSku && p.externalSku.toLowerCase().includes(q))
    );
  }, [products, search]);

  async function handleSaveSyncSlug(nextValue: string | null) {
    setSavingSync(true);
    try {
      const res = await fetch("/api/products/sync-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalogSyncSlug: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo guardar el código de tienda");
        return;
      }
      onSyncConfigChange({
        catalogSyncSlug: data.catalogSyncSlug ?? null,
        catalogLastSyncedAt: data.catalogLastSyncedAt ?? null,
      });
      setEditingSync(false);
      toast.success(
        data.catalogSyncSlug
          ? `Tienda «${data.catalogSyncSlug}» vinculada con Mi Catálogo`
          : "Vinculación con Mi Catálogo desconectada"
      );
    } finally {
      setSavingSync(false);
    }
  }

  async function handleQuickAdd(e?: React.FormEvent) {
    e?.preventDefault();
    if (adding) return;

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      toast.error("Escribe el nombre del producto (mínimo 2 caracteres)");
      nameInputRef.current?.focus();
      return;
    }

    const parsedPrice = parseNumeric(priceUsd);
    if (parsedPrice === null || parsedPrice < 0) {
      toast.error("Ingresa un precio USD válido (>= 0)");
      return;
    }

    let parsedStock: number | null = null;
    if (stockQty.trim() !== "") {
      const s = Number(stockQty);
      if (!Number.isFinite(s) || s < 0 || !Number.isInteger(s)) {
        toast.error("La cantidad debe ser un número entero mayor o igual a 0");
        return;
      }
      parsedStock = s;
    }

    const parsedOffer = offerPriceUsd.trim() ? parseNumeric(offerPriceUsd) : null;
    if (offerPriceUsd.trim() && (parsedOffer === null || parsedOffer < 0)) {
      toast.error("Precio de oferta inválido");
      return;
    }

    const parsedWholesale = wholesalePriceUsd.trim() ? parseNumeric(wholesalePriceUsd) : null;
    if (wholesalePriceUsd.trim() && (parsedWholesale === null || parsedWholesale < 0)) {
      toast.error("Precio al mayor inválido");
      return;
    }

    setAdding(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          category: category.trim() || null,
          priceUsd: Math.round(parsedPrice * 100) / 100,
          stockQty: parsedStock,
          offerPriceUsd: parsedOffer !== null ? Math.round(parsedOffer * 100) / 100 : null,
          wholesalePriceUsd:
            parsedWholesale !== null ? Math.round(parsedWholesale * 100) / 100 : null,
          externalSku: externalSku.trim() || null,
          productUrl: productUrl.trim() || null,
          description: description.trim() || null,
          isActive: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo añadir el producto");
        return;
      }

      if (data.product) {
        const created = data.product as ProductItem;
        onProductsChange((prev) => [created, ...prev]);
        setJustAddedId(created.id);
        setTimeout(() => {
          setJustAddedId((curr) => (curr === created.id ? null : curr));
        }, 1800);
      }

      toast.success(`«${cleanName}» añadido`);
      setName("");
      setPriceUsd("");
      setStockQty("");
      setOfferPriceUsd("");
      setWholesalePriceUsd("");
      setExternalSku("");
      setProductUrl("");
      setDescription("");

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

  function startInlineEdit(prod: ProductItem, field: "name" | "priceUsd" | "stockQty") {
    setEditingCell({ id: prod.id, field });
    if (field === "name") setEditValue(prod.name);
    else if (field === "priceUsd") setEditValue(String(prod.priceUsd));
    else setEditValue(prod.stockQty !== null ? String(prod.stockQty) : "");
  }

  async function commitInlineEdit(prod: ProductItem) {
    if (!editingCell || editingCell.id !== prod.id) return;
    const { field } = editingCell;
    const raw = editValue.trim();
    setEditingCell(null);

    const payload: Record<string, unknown> = {};
    if (field === "name") {
      if (raw.length < 2 || raw === prod.name) return;
      payload.name = raw;
    } else if (field === "priceUsd") {
      const n = parseNumeric(raw);
      if (n === null || n < 0) {
        toast.error("Precio inválido (debe ser >= 0)");
        return;
      }
      const rounded = Math.round(n * 100) / 100;
      if (rounded === prod.priceUsd) return;
      payload.priceUsd = rounded;
    } else if (field === "stockQty") {
      const nextStock = raw === "" ? null : Number(raw);
      if (nextStock !== null && (!Number.isInteger(nextStock) || nextStock < 0)) {
        toast.error("Cantidad inválida (entero >= 0 o vacío para ilimitado)");
        return;
      }
      if (nextStock === prod.stockQty) return;
      payload.stockQty = nextStock;
    }

    const prevSnapshot = products;
    setSavingCellId(prod.id);
    onProductsChange((curr) =>
      curr.map((p) => (p.id === prod.id ? { ...p, ...payload } : p))
    );

    try {
      const res = await fetch(`/api/products/${prod.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        onProductsChange(prevSnapshot);
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || "No se pudo actualizar");
      }
    } catch {
      onProductsChange(prevSnapshot);
      toast.error("Error de red al actualizar");
    } finally {
      setSavingCellId(null);
    }
  }

  async function handleToggleActive(prod: ProductItem) {
    const nextVal = !prod.isActive;
    const prevSnapshot = products;
    onProductsChange((curr) =>
      curr.map((p) => (p.id === prod.id ? { ...p, isActive: nextVal } : p))
    );
    const res = await fetch(`/api/products/${prod.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: nextVal }),
    });
    if (!res.ok) {
      onProductsChange(prevSnapshot);
      toast.error("No se pudo actualizar el estado");
    }
  }

  async function handleDelete(id: string) {
    const prevSnapshot = products;
    onProductsChange((curr) => curr.filter((p) => p.id !== id));
    const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Producto eliminado");
    } else {
      onProductsChange(prevSnapshot);
      toast.error("No se pudo eliminar el producto");
    }
  }

  async function handleDownloadExcelTemplate() {
    try {
      const XLSX = await import("xlsx");
      const headers = [
        "sku",
        "nombre",
        "categoria",
        "precio_usd",
        "precio_oferta_usd",
        "precio_mayor_usd",
        "cantidad",
        "activo",
        "descripcion",
        "url_producto",
      ];
      const rows = [
        {
          sku: "ACC-001",
          nombre: "Cargador Rápido USB-C 25W Original",
          categoria: "Accesorios",
          precio_usd: 15,
          precio_oferta_usd: 12.5,
          precio_mayor_usd: 9.5,
          cantidad: 20,
          activo: "SI",
          descripcion: "Cargador carga rápida compatible con Samsung y iPhone, garantía 30 días.",
          url_producto: "https://micatalogo.tuappideal.store/ejemplo/cargador-25w",
        },
        {
          sku: "AUD-002",
          nombre: "Audífonos Bluetooth TWS Pro",
          categoria: "Audio",
          precio_usd: 22,
          precio_oferta_usd: "",
          precio_mayor_usd: 16,
          cantidad: "",
          activo: "SI",
          descripcion: "Cancelación de ruido ambiental, estuche de carga USB-C.",
          url_producto: "https://micatalogo.tuappideal.store/ejemplo/audifonos-tws",
        },
      ];

      const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
      worksheet["!cols"] = [
        { wch: 14 },
        { wch: 32 },
        { wch: 16 },
        { wch: 12 },
        { wch: 18 },
        { wch: 18 },
        { wch: 11 },
        { wch: 9 },
        { wch: 42 },
        { wch: 44 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Productos");
      XLSX.writeFile(workbook, "plantilla-productos-botwts.xlsx");
      toast.success("Plantilla Excel de productos descargada");
    } catch (err) {
      console.error("Error generating products Excel template:", err);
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

      const parsed: ParsedExcelProductRow[] = rawRows.slice(0, 500).map((raw, idx) => {
        const norm: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw)) {
          norm[normalizeHeaderKey(k)] = v;
        }

        const skuVal = String(
          norm.sku ?? norm.codigo ?? norm.external_sku ?? norm.id ?? ""
        ).trim();
        const nameVal = String(norm.nombre ?? norm.producto ?? norm.name ?? "").trim();
        const catVal = String(norm.categoria ?? norm.category ?? "").trim();
        const descVal = String(norm.descripcion ?? norm.description ?? "").trim();
        const urlVal = String(norm.url_producto ?? norm.url ?? norm.link ?? "").trim();

        const rawPrice = norm.precio_usd ?? norm.precio ?? norm.price_usd ?? norm.price ?? "";
        const priceNum = parseNumeric(rawPrice);

        const rawOffer =
          norm.precio_oferta_usd ?? norm.precio_oferta ?? norm.oferta ?? norm.offer_price_usd ?? "";
        const offerNum = rawOffer === "" ? null : parseNumeric(rawOffer);

        const rawWholesale =
          norm.precio_mayor_usd ??
          norm.precio_mayor ??
          norm.mayor ??
          norm.wholesale_price_usd ??
          "";
        const wholesaleNum = rawWholesale === "" ? null : parseNumeric(rawWholesale);

        const rawStock = norm.cantidad ?? norm.stock ?? norm.inventario ?? norm.stock_qty ?? "";
        const stockNum = rawStock === "" ? null : parseNumeric(rawStock);

        const isActive = parseActiveFlag(norm.activo ?? norm.active ?? norm.disponible ?? "SI");

        let error: string | undefined;
        if (nameVal.length < 2) {
          error = "Falta nombre del producto";
        } else if (priceNum === null || priceNum < 0) {
          error = "precio_usd inválido (>= 0)";
        } else if (rawOffer !== "" && (offerNum === null || offerNum < 0)) {
          error = "precio_oferta_usd inválido";
        } else if (rawWholesale !== "" && (wholesaleNum === null || wholesaleNum < 0)) {
          error = "precio_mayor_usd inválido";
        } else if (rawStock !== "" && (stockNum === null || stockNum < 0)) {
          error = "cantidad inválida (>= 0)";
        }

        return {
          rowNumber: idx + 2,
          externalSku: skuVal || null,
          name: nameVal,
          category: catVal || null,
          priceUsd: priceNum !== null ? Math.round(priceNum * 100) / 100 : 0,
          offerPriceUsd: offerNum !== null ? Math.round(offerNum * 100) / 100 : null,
          wholesalePriceUsd:
            wholesaleNum !== null ? Math.round(wholesaleNum * 100) / 100 : null,
          stockQty: stockNum !== null ? Math.trunc(stockNum) : null,
          isActive,
          description: descVal ? descVal.slice(0, 600) : null,
          productUrl: urlVal ? urlVal.slice(0, 500) : null,
          error,
        };
      });

      setImportFileName(file.name);
      setImportMode("upsert");
      setImportRows(parsed);
    } catch (err) {
      console.error("Error parsing products Excel:", err);
      toast.error("No se pudo leer el archivo. Verifica que sea .xlsx, .xls o .csv válido.");
    } finally {
      setParsingExcel(false);
    }
  }

  const validImportRows = (importRows ?? []).filter((r) => !r.error);
  const invalidImportRows = (importRows ?? []).filter((r) => Boolean(r.error));

  async function handleConfirmImport() {
    if (validImportRows.length === 0) return;
    setApplyingBatch(true);
    try {
      const res = await fetch("/api/products/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: importMode,
          products: validImportRows.map((r) => ({
            externalSku: r.externalSku,
            name: r.name,
            category: r.category,
            description: r.description,
            priceUsd: r.priceUsd,
            offerPriceUsd: r.offerPriceUsd,
            wholesalePriceUsd: r.wholesalePriceUsd,
            stockQty: r.stockQty,
            isActive: r.isActive,
            productUrl: r.productUrl,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo importar el catálogo");
        return;
      }

      if (Array.isArray(data.products)) {
        onProductsChange(data.products as ProductItem[]);
      }

      const created = Number(data.createdCount || 0);
      const updated = Number(data.updatedCount || 0);
      toast.success(
        importMode === "replace"
          ? `Catálogo reemplazado con ${created} productos`
          : `Importación lista: ${created} nuevos${updated > 0 ? `, ${updated} actualizados` : ""}`
      );
      setImportRows(null);
      setImportFileName("");
    } finally {
      setApplyingBatch(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 1. Barra compacta «Puente con Mi Catálogo» */}
      {catalogSyncSlug && !editingSync ? (
        <div className="px-3.5 py-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-md">
              Mi Catálogo conectado
            </span>
            <span className="font-mono text-xs font-semibold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200/80">
              {catalogSyncSlug}
            </span>
            {catalogLastSyncedAt && (
              <span className="text-[11px] text-slate-500 tabular-nums">
                Última sync: {formatDateTimeES(catalogLastSyncedAt)}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSlugDraft(catalogSyncSlug);
              setEditingSync(true);
            }}
            className="h-7 px-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg"
          >
            Cambiar
          </Button>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Link2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <span className="text-xs font-semibold tracking-tight text-slate-800">
              Puente con Mi Catálogo
            </span>
            <span className="text-[11px] text-slate-500 truncate hidden md:inline">
              · Sincroniza precios y stock automáticamente usando tu slug de tienda
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleaned = slugDraft.trim();
              if (!cleaned) {
                toast.error("Escribe el slug de tu tienda (ej. mariche-movil)");
                return;
              }
              void handleSaveSyncSlug(cleaned);
            }}
            className="flex flex-wrap items-center gap-1.5 shrink-0"
          >
            <Input
              value={slugDraft}
              onChange={(e) =>
                setSlugDraft(
                  e.target.value
                    .toLowerCase()
                    .replace(/\s+/g, "-")
                    .replace(/[^a-z0-9-]/g, "")
                )
              }
              placeholder="ej. mariche-movil"
              aria-label="Código slug de Mi Catálogo"
              className="h-8 w-44 sm:w-48 text-xs font-mono bg-white border-slate-200/80"
            />
            <Button
              type="submit"
              disabled={savingSync || !slugDraft.trim()}
              className="h-8 px-3 text-xs font-medium rounded-lg gap-1.5 bg-[#2563EB] hover:bg-[#1A5FAD] text-white transition-all duration-150 active:scale-[0.98]"
            >
              {savingSync ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Vincular"}
            </Button>
            {catalogSyncSlug && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingSync}
                  onClick={() => void handleSaveSyncSlug(null)}
                  className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1 border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Desvincular
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={savingSync}
                  onClick={() => {
                    setSlugDraft(catalogSyncSlug);
                    setEditingSync(false);
                  }}
                  className="h-8 px-2 text-xs text-slate-500 hover:text-slate-800 rounded-lg"
                >
                  Cancelar
                </Button>
              </>
            )}
          </form>
        </div>
      )}

      {/* 2. Tarjeta «Productos e inventario» + Formulario de carga rápida */}
      <Card className="bg-white border border-slate-200/80 shadow-xs rounded-xl">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base tracking-tight font-semibold text-slate-900 flex items-center gap-2">
                <Package className="w-4 h-4 text-[#2563EB]" />
                Productos e inventario
                <Badge variant="secondary" className="text-[11px] tabular-nums font-medium">
                  {activeCount} {activeCount === 1 ? "activo" : "activos"}
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5 text-slate-500">
                Añade con Enter o importa tu Excel (0 IA). Clic en cualquier celda para editar al instante.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadExcelTemplate}
                className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5 border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 transition-all duration-150 active:scale-[0.98]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Plantilla Excel</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={parsingExcel || applyingBatch}
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-2.5 text-xs font-medium rounded-lg gap-1.5 border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 transition-all duration-150 active:scale-[0.98]"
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
          {/* Contenedor matizado para separar visualmente la carga rápida de la tabla */}
          <form
            onSubmit={handleQuickAdd}
            className="bg-slate-50/70 p-3 rounded-lg border border-slate-200/70 space-y-2"
          >
            <div className="flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex-1 min-w-0">
                <Input
                  ref={nameInputRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={handleQuickKeyDown}
                  placeholder="Nombre del producto * (Enter para guardar)"
                  aria-label="Nombre del producto"
                  className="h-9 bg-white text-xs border-slate-200/80"
                />
              </div>

              <div className="md:w-36">
                <Input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  onKeyDown={handleQuickKeyDown}
                  list="botwts-product-categories"
                  placeholder="Categoría"
                  aria-label="Categoría del producto"
                  className="h-9 bg-white text-xs border-slate-200/80"
                />
                <datalist id="botwts-product-categories">
                  {existingCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 md:flex md:items-center gap-2">
                <div className="relative md:w-28">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    $
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={priceUsd}
                    onChange={(e) => setPriceUsd(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="Precio *"
                    aria-label="Precio en USD"
                    className="h-9 bg-white pl-6 text-xs tabular-nums border-slate-200/80"
                  />
                </div>

                <div className="md:w-24">
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="Ilimitado"
                    aria-label="Cantidad en stock"
                    className="h-9 bg-white text-xs tabular-nums border-slate-200/80"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={adding}
                className="h-9 min-w-[92px] px-3.5 text-xs font-medium rounded-lg gap-1.5 bg-[#2563EB] hover:bg-[#1A5FAD] text-white transition-all duration-150 active:scale-[0.98] shrink-0"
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

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setShowExtra((v) => !v)}
                className="self-start text-[11px] font-medium text-slate-500 hover:text-[#2563EB] transition-colors cursor-pointer"
              >
                {showExtra
                  ? "− Ocultar campos opcionales"
                  : "+ Oferta, Mayor, SKU, URL y Descripción"}
              </button>

              {showExtra && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      Oferta $
                    </span>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={offerPriceUsd}
                      onChange={(e) => setOfferPriceUsd(e.target.value)}
                      onKeyDown={handleQuickKeyDown}
                      placeholder="0.00"
                      className="h-8 pl-14 text-xs tabular-nums bg-white border-slate-200/80"
                    />
                  </div>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      Mayor $
                    </span>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={wholesalePriceUsd}
                      onChange={(e) => setWholesalePriceUsd(e.target.value)}
                      onKeyDown={handleQuickKeyDown}
                      placeholder="0.00"
                      className="h-8 pl-14 text-xs tabular-nums bg-white border-slate-200/80"
                    />
                  </div>
                  <Input
                    value={externalSku}
                    onChange={(e) => setExternalSku(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="SKU corto (ej. ACC-001)"
                    className="h-8 text-xs bg-white border-slate-200/80"
                  />
                  <Input
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="URL directa del producto"
                    className="h-8 text-xs bg-white border-slate-200/80"
                  />
                  <Input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    onKeyDown={handleQuickKeyDown}
                    placeholder="Descripción breve para la IA (tallas, garantía, detalles...)"
                    className="h-8 text-xs bg-white border-slate-200/80 sm:col-span-2 lg:col-span-4"
                  />
                </div>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 3. Tabla de Productos con Columnas Claras y Sin UUIDs Largos */}
      <div className="border border-slate-200/80 rounded-xl overflow-hidden bg-white shadow-xs">
        {products.length > 8 && (
          <div className="px-4 py-2.5 border-b border-slate-200/80 bg-slate-50/60 flex items-center justify-between gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre, categoría o SKU..."
                className="h-8 pl-8 text-xs bg-white border-slate-200/80"
              />
            </div>
            <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
              {filteredProducts.length} de {products.length}
            </span>
          </div>
        )}

        {products.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-700">
              Aún no tienes productos cargados
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Añade tu primer producto arriba con <strong>Enter</strong>, vincula tu tienda de{" "}
              <strong>Mi Catálogo</strong> o importa un archivo Excel.
            </p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No se encontraron productos para «{search}».
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-2.5">Producto</th>
                  <th className="px-3 py-2.5 w-32 hidden sm:table-cell">Categoría</th>
                  <th className="px-3 py-2.5 w-40 text-right">Precio USD</th>
                  <th className="px-3 py-2.5 w-28 text-center">Stock</th>
                  <th className="px-3 py-2.5 w-24 text-center">Estado</th>
                  <th className="px-3 py-2.5 w-14 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filteredProducts.map((p) => {
                  const isEditingName = editingCell?.id === p.id && editingCell.field === "name";
                  const isEditingPrice = editingCell?.id === p.id && editingCell.field === "priceUsd";
                  const isEditingStock = editingCell?.id === p.id && editingCell.field === "stockQty";
                  const hasValidOffer =
                    p.offerPriceUsd !== null && p.offerPriceUsd < p.priceUsd;
                  const effectiveUsd = hasValidOffer ? p.offerPriceUsd! : p.priceUsd;
                  const showShortSku = isDisplayableShortSku(p.externalSku);

                  return (
                    <tr
                      key={p.id}
                      className={cn(
                        "hover:bg-slate-50/70 transition-colors align-middle",
                        !p.isActive && "opacity-60",
                        justAddedId === p.id && "bg-emerald-50/60"
                      )}
                    >
                      {/* Columna Producto */}
                      <td className="px-4 py-3 min-w-[200px]">
                        {isEditingName ? (
                          <Input
                            autoFocus
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => void commitInlineEdit(p)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void commitInlineEdit(p);
                              } else if (e.key === "Escape") {
                                setEditingCell(null);
                              }
                            }}
                            className="h-8 text-xs font-medium bg-white"
                          />
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => startInlineEdit(p, "name")}
                                className="text-left text-sm font-semibold text-slate-900 leading-snug hover:text-[#2563EB] transition-colors cursor-text"
                                title="Clic para editar nombre"
                              >
                                {p.name}
                              </button>
                              {savingCellId === p.id && (
                                <Loader2 className="w-3 h-3 animate-spin text-[#2563EB] shrink-0" />
                              )}
                              {showShortSku && (
                                <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  {p.externalSku}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              {p.category && (
                                <span className="sm:hidden inline-flex items-center px-2 py-0.5 text-[10px] font-medium rounded-md bg-slate-100 text-slate-700">
                                  {p.category}
                                </span>
                              )}
                              {p.productUrl && (
                                <a
                                  href={p.productUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 hover:underline"
                                >
                                  <span>Ver en catálogo</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              )}
                            </div>

                            {p.description && (
                              <p className="text-xs text-slate-500 line-clamp-1">
                                {p.description}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Columna Categoría */}
                      <td className="px-3 py-3 w-32 hidden sm:table-cell">
                        {p.category ? (
                          <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-100 text-slate-700 truncate max-w-[116px]">
                            {p.category}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      {/* Columna Precio USD */}
                      <td className="px-3 py-3 w-40 text-right tabular-nums">
                        {isEditingPrice ? (
                          <div className="flex justify-end">
                            <Input
                              autoFocus
                              type="number"
                              min={0}
                              step="0.01"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => void commitInlineEdit(p)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void commitInlineEdit(p);
                                } else if (e.key === "Escape") {
                                  setEditingCell(null);
                                }
                              }}
                              className="h-7 w-24 text-xs text-right tabular-nums bg-white"
                            />
                          </div>
                        ) : (
                          <div className="flex flex-col items-end">
                            <button
                              type="button"
                              onClick={() => startInlineEdit(p, "priceUsd")}
                              className="inline-flex items-baseline gap-1.5 hover:opacity-80 transition-opacity cursor-text"
                              title="Clic para editar precio base"
                            >
                              {hasValidOffer ? (
                                <>
                                  <span className="text-sm font-bold text-emerald-700">
                                    {formatCurrency(p.offerPriceUsd!)}
                                  </span>
                                  <span className="text-xs text-slate-400 line-through">
                                    {formatCurrency(p.priceUsd)}
                                  </span>
                                </>
                              ) : (
                                <span className="text-sm font-semibold text-slate-900">
                                  {formatCurrency(p.priceUsd)}
                                </span>
                              )}
                            </button>

                            {p.wholesalePriceUsd !== null && (
                              <span className="text-[11px] text-slate-500 mt-0.5">
                                Mayor: {formatCurrency(p.wholesalePriceUsd)}
                              </span>
                            )}

                            {exchangeRate && (
                              <span className="text-[10px] text-slate-400 mt-0.5">
                                ≈ Bs.{" "}
                                {new Intl.NumberFormat("es-VE", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                }).format(effectiveUsd * exchangeRate.rate)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Columna Stock */}
                      <td className="px-3 py-3 w-28 text-center tabular-nums">
                        {isEditingStock ? (
                          <div className="flex justify-center">
                            <Input
                              autoFocus
                              type="number"
                              min={0}
                              step={1}
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => void commitInlineEdit(p)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void commitInlineEdit(p);
                                } else if (e.key === "Escape") {
                                  setEditingCell(null);
                                }
                              }}
                              placeholder="Ilimitado"
                              className="h-7 w-20 text-xs text-center tabular-nums bg-white"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startInlineEdit(p, "stockQty")}
                            title="Clic para editar stock (vacío = ilimitado)"
                            className={cn(
                              "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-text whitespace-nowrap",
                              p.stockQty === null
                                ? "bg-slate-100 text-slate-600 border-slate-200/70 hover:border-slate-300"
                                : p.stockQty === 0
                                  ? "bg-rose-50 text-rose-700 border-rose-200/70 hover:border-rose-300"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200/60 hover:border-emerald-300"
                            )}
                          >
                            {p.stockQty === null
                              ? "Ilimitado"
                              : p.stockQty === 0
                                ? "Agotado"
                                : p.stockQty === 1
                                  ? "1 ud."
                                  : `${p.stockQty} uds.`}
                          </button>
                        )}
                      </td>

                      {/* Columna Estado */}
                      <td className="px-3 py-3 w-24 text-center">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <Switch
                            checked={p.isActive}
                            onCheckedChange={() => void handleToggleActive(p)}
                            aria-label={`Activar o desactivar ${p.name}`}
                          />
                        </div>
                      </td>

                      {/* Columna Acciones */}
                      <td className="px-3 py-3 w-14 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDelete(p.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Eliminar producto"
                          aria-label={`Eliminar ${p.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Vista Previa para Importación Excel/CSV */}
      <Dialog
        open={importRows !== null}
        onOpenChange={(open) => {
          if (!open && !applyingBatch) {
            setImportRows(null);
            setImportFileName("");
          }
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-base tracking-tight font-semibold flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Vista previa de importación de productos
            </DialogTitle>
            <DialogDescription className="text-xs">
              Archivo: <strong>{importFileName}</strong> · Compatible con Mi Catálogo (procesado localmente, 0 IA).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 tabular-nums">
                  <Check className="w-3.5 h-3.5" />
                  {validImportRows.length} productos listos para importar
                </span>
                {invalidImportRows.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-rose-600 tabular-nums">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {invalidImportRows.length} con error (se omitirán)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setImportMode("upsert")}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                    importMode === "upsert"
                      ? "bg-[#2563EB] text-white"
                      : "bg-white border border-slate-200 text-slate-600"
                  )}
                >
                  Actualizar / Añadir
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode("replace")}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                    importMode === "replace"
                      ? "bg-rose-600 text-white"
                      : "bg-white border border-slate-200 text-slate-600"
                  )}
                >
                  Reemplazar catálogo
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200/80">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2 font-medium">Fila</th>
                    <th className="px-2.5 py-2 font-medium">SKU</th>
                    <th className="px-2.5 py-2 font-medium">Nombre</th>
                    <th className="px-2.5 py-2 font-medium">Precio $</th>
                    <th className="px-2.5 py-2 font-medium">Stock</th>
                    <th className="px-2.5 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(importRows ?? []).map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={row.error ? "bg-rose-50/70 text-rose-900" : "bg-white"}
                    >
                      <td className="px-2.5 py-2 tabular-nums text-slate-400">#{row.rowNumber}</td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-slate-500">
                        {isDisplayableShortSku(row.externalSku) ? row.externalSku : "—"}
                      </td>
                      <td className="px-2.5 py-2 font-medium">
                        {row.name || <span className="italic text-rose-600">(vacío)</span>}
                      </td>
                      <td className="px-2.5 py-2 tabular-nums">
                        {row.error ? "—" : formatCurrency(row.priceUsd)}
                        {!row.error && row.offerPriceUsd !== null && (
                          <span className="ml-1 text-[10px] text-emerald-700">
                            (Of: {formatCurrency(row.offerPriceUsd)})
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 tabular-nums">
                        {row.stockQty === null ? "Ilimitado" : row.stockQty}
                      </td>
                      <td className="px-2.5 py-2">
                        {row.error ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700">
                            <X className="w-3 h-3" />
                            {row.error}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <Check className="w-3 h-3" />
                            {row.isActive ? "Activo" : "Oculto"}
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
