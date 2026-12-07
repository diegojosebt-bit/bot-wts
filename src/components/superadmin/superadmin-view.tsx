"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  Building2,
  Wifi,
  WifiOff,
  Sparkles,
  Search,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FALLBACK_AI_MODEL,
  FIXED_AI_TEMPERATURE,
  INDUSTRY_MAP,
  PARENT_BRAND,
  PRIMARY_AI_MODEL,
  WORKSPACE_PLANS,
  type WorkspaceIndustry,
  type WorkspacePlan,
} from "@/lib/constants";
import { formatDateES } from "@/lib/utils";

interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  industry: WorkspaceIndustry;
  plan: WorkspacePlan;
  active: boolean;
  onboardingCompleted: boolean;
  ownerPhone: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  monthlyAiUsed: number;
  monthlyAiLimit: number;
  whatsappConnected: boolean;
  whatsappDisplayPhone: string | null;
  createdAt: string;
  counts: {
    users: number;
    contacts: number;
    appointments: number;
    conversations: number;
  };
}

interface Totals {
  totalWorkspaces: number;
  activeWorkspaces: number;
  connectedWhatsApps: number;
  totalAiUsedThisMonth: number;
  totalTokensAllTime: number;
}

export function SuperAdminView() {
  const [workspaces, setWorkspaces] = useState<WorkspaceRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceRow | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "20",
      });
      if (search.trim()) params.set("q", search.trim());
      if (planFilter) params.set("plan", planFilter);
      const res = await fetch(`/api/superadmin/workspaces?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setWorkspaces(d.items || d.workspaces || []);
        setTotals(d.totals || null);
        setTotal(d.total ?? 0);
        setTotalPages(d.totalPages ?? 1);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, planFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      load();
    }, search.trim() ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  async function patchWorkspace(body: Record<string, unknown>, msg: string) {
    const res = await fetch("/api/superadmin/workspaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      toast.success(msg);
      load();
    } else {
      toast.error("No se pudo actualizar el negocio");
    }
  }

  function openDeleteModal(w: WorkspaceRow) {
    setDeleteTarget(w);
    setConfirmText("");
  }

  const canConfirmDelete = Boolean(
    deleteTarget &&
      (confirmText.trim().toUpperCase() === "ELIMINAR" ||
        confirmText.trim().toLowerCase() === deleteTarget.name.trim().toLowerCase())
  );

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!deleteTarget || !canConfirmDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/superadmin/workspaces/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "No se pudo eliminar la empresa");
        return;
      }
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      setConfirmText("");
      toast.success(`Empresa "${deletedName}" eliminada permanentemente`);
      if (workspaces.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        load();
      }
    } finally {
      setDeleting(false);
    }
  }

  const filtered = workspaces;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            Panel Super-Admin · BOT WTS
          </h1>
          <p className="text-xs text-slate-500">
            Gestión global de negocios registrados, cuotas de OpenRouter y conexiones Cloud API ({PARENT_BRAND})
          </p>
        </div>
        <Badge variant="outline" className="gap-1.5 py-1 px-3 text-[11px] font-mono">
          <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
          IA: {PRIMARY_AI_MODEL} (respaldo: {FALLBACK_AI_MODEL} · T={FIXED_AI_TEMPERATURE})
        </Badge>
      </div>

      {totals && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">Negocios registrados</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900">{totals.totalWorkspaces}</div>
              <p className="text-xs text-slate-500 mt-1">{totals.activeWorkspaces} activos</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">WhatsApps conectados</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600">{totals.connectedWhatsApps}</div>
              <p className="text-xs text-slate-500 mt-1">Vía Meta Cloud API oficial</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">Respuestas IA este mes</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-indigo-600">{totals.totalAiUsedThisMonth}</div>
              <p className="text-xs text-slate-500 mt-1">Cuenta única OpenRouter</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">Tokens acumulados</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-slate-900">
                {totals.totalTokensAllTime.toLocaleString("es-ES")}
              </div>
              <p className="text-xs text-slate-500 mt-1">Histórico global</p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Buscar negocio, correo o slug..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          aria-label="Filtrar por plan"
          className="h-10 sm:h-9 rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700"
          value={planFilter}
          onChange={(e) => {
            setPlanFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos los planes</option>
          {WORKSPACE_PLANS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label} ({p.priceLabel})
            </option>
          ))}
        </select>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400 gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando negocios...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Aún no hay negocios registrados. Comparte <code>/registro</code> para dar de alta el primero.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((w) => (
              <div
                key={w.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Building2 className="h-4 w-4 text-indigo-500 shrink-0" />
                    <span className="text-sm font-bold text-slate-900">{w.name}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {INDUSTRY_MAP[w.industry]?.label || w.industry}
                    </Badge>
                    <Badge variant={w.whatsappConnected ? "success" : "secondary"} className="text-[10px]">
                      {w.whatsappConnected ? (
                        <>
                          <Wifi className="h-2.5 w-2.5" /> {w.whatsappDisplayPhone || "WA Conectado"}
                        </>
                      ) : (
                        <>
                          <WifiOff className="h-2.5 w-2.5" /> WA Sin conectar
                        </>
                      )}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                    <span>{w.ownerName} ({w.ownerEmail})</span>
                    <span>Alta: {formatDateES(w.createdAt)}</span>
                    <span>{w.counts.contacts} contactos · {w.counts.appointments} citas</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {/* Plan */}
                  <select
                    aria-label="Plan"
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    value={w.plan}
                    onChange={(e) => {
                      const nextPlan = e.target.value as WorkspacePlan;
                      const defLimit =
                        WORKSPACE_PLANS.find((p) => p.id === nextPlan)?.defaultLimit ?? 500;
                      patchWorkspace(
                        { workspaceId: w.id, plan: nextPlan, monthlyAiLimit: defLimit },
                        `Plan actualizado a ${nextPlan}`
                      );
                    }}
                  >
                    {WORKSPACE_PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.priceLabel} ({p.defaultLimit}/mes)
                      </option>
                    ))}
                  </select>

                  {/* Quota display & reset */}
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    <span className="font-semibold">
                      {w.monthlyAiUsed}/{w.monthlyAiLimit}
                    </span>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      title="Reiniciar cuota mensual"
                      onClick={() =>
                        patchWorkspace(
                          { workspaceId: w.id, resetMonthlyUsed: true },
                          "Cuota mensual reiniciada"
                        )
                      }
                    >
                      <RotateCcw className="h-3 w-3" />
                    </Button>
                  </div>

                  {/* Active toggle */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">{w.active ? "Activo" : "Suspendido"}</span>
                    <Switch
                      checked={w.active}
                      onCheckedChange={(v) =>
                        patchWorkspace(
                          { workspaceId: w.id, active: v },
                          v ? "Negocio activado" : "Negocio suspendido"
                        )
                      }
                    />
                  </div>

                  {/* Delete workspace */}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200/70"
                    onClick={() => openDeleteModal(w)}
                    title={`Eliminar ${w.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {total > 0 && (
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Mostrando <strong>{workspaces.length}</strong> de <strong>{total}</strong> negocios · Página{" "}
              <strong>{page}</strong> de <strong>{totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9 sm:min-h-8"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9 sm:min-h-8"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Modal de confirmación de eliminación permanente */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null);
            setConfirmText("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
              Eliminar empresa permanentemente
            </DialogTitle>
            <DialogDescription>
              Esta acción no se puede deshacer. Se eliminarán todos los datos asociados a{" "}
              <strong className="text-slate-900">{deleteTarget?.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          {deleteTarget && (
            <form onSubmit={handleConfirmDelete} className="space-y-4">
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2 text-xs text-rose-900">
                <div className="font-semibold">Datos que se borrarán de forma irreversible:</div>
                <ul className="grid grid-cols-2 gap-1.5 text-rose-800">
                  <li>
                    • <strong>{deleteTarget.counts.users}</strong> usuario(s)
                  </li>
                  <li>
                    • <strong>{deleteTarget.counts.contacts}</strong> contacto(s)
                  </li>
                  <li>
                    • <strong>{deleteTarget.counts.conversations}</strong> conversación(es)
                  </li>
                  <li>
                    • <strong>{deleteTarget.counts.appointments}</strong> cita(s)
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-delete-workspace" className="text-xs">
                  Escribe <strong>ELIMINAR</strong> o el nombre exacto de la empresa (
                  <strong>{deleteTarget.name}</strong>) para confirmar:
                </Label>
                <Input
                  id="confirm-delete-workspace"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="ELIMINAR"
                  autoComplete="off"
                  disabled={deleting}
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteTarget(null);
                    setConfirmText("");
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={!canConfirmDelete || deleting}
                >
                  {deleting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Eliminando...
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-4 w-4" />
                      Eliminar permanentemente
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
