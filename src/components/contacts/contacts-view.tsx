"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Search,
  Plus,
  Car,
  Phone,
  Mail,
  MessageSquare,
  CalendarPlus,
  Trash2,
  Save,
  X,
  Bot,
  Tag,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  cn,
  formatPhoneDisplay,
  formatDateTimeES,
  getInitials,
  safeJsonParse,
} from "@/lib/utils";
import {
  APPOINTMENT_STATUS_MAP,
  LEAD_STAGE_MAP,
  type AppointmentStatus,
  type LeadStage,
} from "@/lib/constants";

interface Vehicle {
  id: string;
  plate: string;
  brand: string;
  model: string;
  year: number | null;
  mileage: number | null;
  notes: string | null;
}

interface ContactSummary {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  tagsJson: string;
  notes: string;
  vehicles: Vehicle[];
  leads: Array<{ id: string; stage: string }>;
  conversation: { id: string; status: string; unreadCount: number } | null;
  _count: { appointments: number };
}

interface ContactDetail extends Omit<ContactSummary, "_count"> {
  whatsappLid: string | null;
  appointments: Array<{
    id: string;
    serviceName: string;
    startTime: string;
    durationMinutes: number;
    origin: string;
    status: string;
    vehicle: { plate: string; brand: string; model: string } | null;
    assignedTo: { id: string; name: string } | null;
  }>;
}

export function ContactsView({
  showVehicles = true,
  canDelete = true,
}: {
  showVehicles?: boolean;
  canDelete?: boolean;
}) {
  const [contacts, setContacts] = useState<ContactSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Edit contact form
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Add vehicle inline form
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [vPlate, setVPlate] = useState("");
  const [vBrand, setVBrand] = useState("");
  const [vModel, setVModel] = useState("");
  const [vYear, setVYear] = useState("");
  const [vMileage, setVMileage] = useState("");

  // Create contact modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newPlate, setNewPlate] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [newModel, setNewModel] = useState("");
  const [creating, setCreating] = useState(false);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const PAGE_SIZE = 25;

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));
      if (search.trim()) params.set("q", search.trim());
      if (selectedTag) params.set("tag", selectedTag);
      const res = await fetch(`/api/contacts?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setContacts(data.items || data.contacts || []);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);
        if (Array.isArray(data.availableTags)) {
          setAvailableTags(data.availableTags);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [search, selectedTag, page]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadContacts();
    }, search.trim() ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadContacts, search]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/contacts/${id}`);
      const data = await res.json();
      if (res.ok && data.contact) {
        const c: ContactDetail = data.contact;
        setDetail(c);
        setEditName(c.name);
        setEditPhone(c.phone);
        setEditEmail(c.email || "");
        setEditTags(safeJsonParse<string[]>(c.tagsJson, []).join(", "));
        setEditNotes(c.notes || "");
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  const allTags = availableTags;

  async function handleCreateContact(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const tags = newTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const payload: Record<string, unknown> = {
        name: newName,
        phone: newPhone,
        email: newEmail,
        tags,
        notes: newNotes,
      };
      if (newPlate.trim() && newBrand.trim() && newModel.trim()) {
        payload.vehicle = {
          plate: newPlate.trim(),
          brand: newBrand.trim(),
          model: newModel.trim(),
        };
      }
      const res = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "No se pudo crear el contacto");
        return;
      }
      toast.success("Contacto creado correctamente");
      setCreateOpen(false);
      setNewName("");
      setNewPhone("");
      setNewEmail("");
      setNewTags("");
      setNewNotes("");
      setNewPlate("");
      setNewBrand("");
      setNewModel("");
      await loadContacts();
      setSelectedId(data.contact.id);
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveContact(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      const tags = editTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await fetch(`/api/contacts/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          phone: editPhone,
          email: editEmail,
          tags,
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Error al guardar");
        return;
      }
      toast.success("Ficha actualizada");
      await loadDetail(detail.id);
      await loadContacts();
    } finally {
      setSaving(false);
    }
  }

  async function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contactId: detail.id,
        plate: vPlate,
        brand: vBrand,
        model: vModel,
        year: vYear ? Number(vYear) : null,
        mileage: vMileage ? Number(vMileage) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "No se pudo añadir el vehículo");
      return;
    }
    toast.success("Vehículo añadido");
    setShowAddVehicle(false);
    setVPlate("");
    setVBrand("");
    setVModel("");
    setVYear("");
    setVMileage("");
    await loadDetail(detail.id);
    await loadContacts();
  }

  async function handleDeleteVehicle(vehicleId: string) {
    if (!detail) return;
    const res = await fetch(`/api/vehicles/${vehicleId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Vehículo eliminado");
      await loadDetail(detail.id);
      await loadContacts();
    }
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Contactos</h1>
          <p className="text-xs text-slate-500">
            {showVehicles
              ? "Directorio de clientes, vehículos registrados e historial de citas"
              : "Directorio de clientes e historial de citas"}
          </p>
        </div>
        <Button className="min-h-10 sm:min-h-9 w-full sm:w-auto" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Nuevo contacto
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder={
              showVehicles
                ? "Buscar por nombre, teléfono, correo o placa..."
                : "Buscar por nombre, teléfono o correo..."
            }
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedTag("");
              setPage(1);
            }}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer",
              selectedTag === ""
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            )}
          >
            Todos ({total})
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setSelectedTag(selectedTag === tag ? "" : tag);
                setPage(1);
              }}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer",
                selectedTag === tag
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              )}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Split layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Contacts table/list */}
        <Card className={cn("overflow-hidden", detail ? "lg:col-span-7" : "lg:col-span-12")}>
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400 gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Cargando contactos...
            </div>
          ) : contacts.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No se encontraron contactos con ese filtro.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {contacts.map((c) => {
                const tags = safeJsonParse<string[]>(c.tagsJson, []);
                const latestLead = c.leads[0];
                const stageMeta = latestLead
                  ? LEAD_STAGE_MAP[latestLead.stage as LeadStage]
                  : null;
                const active = selectedId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={cn(
                      "w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer",
                      active ? "bg-indigo-50/70" : "hover:bg-slate-50"
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-9 w-9 rounded-full bg-indigo-100 text-indigo-700 font-semibold text-xs flex items-center justify-center shrink-0">
                        {getInitials(c.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {c.name}
                          </span>
                          {stageMeta && (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                stageMeta.color
                              )}
                            >
                              {stageMeta.label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5 flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {formatPhoneDisplay(c.phone)}
                          </span>
                          {c.vehicles.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                              <Car className="h-3 w-3 text-indigo-500" />
                              {c.vehicles[0].plate} · {c.vehicles[0].brand} {c.vehicles[0].model}
                              {c.vehicles.length > 1 && ` (+${c.vehicles.length - 1})`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                      {tags.slice(0, 2).map((t) => (
                        <Badge key={t} variant="secondary" className="text-[10px]">
                          {t}
                        </Badge>
                      ))}
                      <Badge variant="outline" className="text-[10px]">
                        {c._count.appointments} citas
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {total > 0 && (
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Mostrando <strong>{contacts.length}</strong> de <strong>{total}</strong> contactos · Página{" "}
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

        {/* Contact detail panel */}
        {selectedId && (
          <Card className="lg:col-span-5 p-5 space-y-5 sticky top-4">
            {detailLoading || !detail ? (
              <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando ficha...
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center">
                      {getInitials(detail.name)}
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">{detail.name}</h2>
                      <p className="text-xs text-slate-500">{formatPhoneDisplay(detail.phone)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Quick actions */}
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline" className="flex-1">
                    <Link href={`/bandeja?contactId=${detail.id}`}>
                      <MessageSquare className="h-3.5 w-3.5" />
                      Conversación
                    </Link>
                  </Button>
                  <Button asChild size="sm" className="flex-1">
                    <Link href={`/calendario?newFor=${detail.id}`}>
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Nueva cita
                    </Link>
                  </Button>
                </div>

                {/* Edit contact form */}
                <form onSubmit={handleSaveContact} className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Nombre</Label>
                      <Input value={editName} onChange={(e) => setEditName(e.target.value)} required />
                    </div>
                    <div className="space-y-1">
                      <Label>Teléfono</Label>
                      <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} required />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" /> Correo
                      </Label>
                      <Input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="cliente@correo.es"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="inline-flex items-center gap-1">
                        <Tag className="h-3 w-3" /> Etiquetas (comas)
                      </Label>
                      <Input
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        placeholder="VIP, Frecuente"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Notas</Label>
                    <Textarea
                      rows={2}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Observaciones del cliente..."
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={saving}>
                    <Save className="h-3.5 w-3.5" />
                    {saving ? "Guardando..." : "Guardar cambios"}
                  </Button>
                </form>

                {/* Vehicles (only for WORKSHOP industry) */}
                {showVehicles && (
                  <div className="space-y-2.5 border-t border-slate-100 pt-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Vehículos ({detail.vehicles.length})
                      </h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowAddVehicle(!showAddVehicle)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Añadir
                      </Button>
                    </div>

                    {showAddVehicle && (
                      <form
                        onSubmit={handleAddVehicle}
                        className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3 space-y-2.5"
                      >
                        <div className="grid grid-cols-3 gap-2">
                          <Input
                            placeholder="Placa *"
                            value={vPlate}
                            onChange={(e) => setVPlate(e.target.value)}
                            required
                          />
                          <Input
                            placeholder="Marca *"
                            value={vBrand}
                            onChange={(e) => setVBrand(e.target.value)}
                            required
                          />
                          <Input
                            placeholder="Modelo *"
                            value={vModel}
                            onChange={(e) => setVModel(e.target.value)}
                            required
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            type="number"
                            placeholder="Año (ej. 2020)"
                            value={vYear}
                            onChange={(e) => setVYear(e.target.value)}
                          />
                          <Input
                            type="number"
                            placeholder="Kilómetros"
                            value={vMileage}
                            onChange={(e) => setVMileage(e.target.value)}
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setShowAddVehicle(false)}
                          >
                            Cancelar
                          </Button>
                          <Button type="submit" size="sm">
                            Guardar vehículo
                          </Button>
                        </div>
                      </form>
                    )}

                    {detail.vehicles.length === 0 ? (
                      <p className="text-xs text-slate-400">Sin vehículos registrados.</p>
                    ) : (
                      <div className="space-y-2">
                        {detail.vehicles.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2"
                          >
                            <div>
                              <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                                <span className="rounded bg-white border border-slate-300 px-1.5 py-0.5 font-mono text-[11px]">
                                  {v.plate}
                                </span>
                                <span>
                                  {v.brand} {v.model}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {v.year ? `Año ${v.year}` : "Año s/d"}
                                {v.mileage ? ` · ${v.mileage.toLocaleString("es-ES")} km` : ""}
                              </div>
                            </div>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVehicle(v.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Eliminar vehículo"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Appointments history */}
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Historial de citas ({detail.appointments.length})
                  </h3>
                  {detail.appointments.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin citas registradas.</p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {detail.appointments.map((a) => {
                        const st = APPOINTMENT_STATUS_MAP[a.status as AppointmentStatus];
                        return (
                          <div
                            key={a.id}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 truncate">
                                {a.serviceName}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {a.origin === "AI" && (
                                  <Badge variant="default" className="text-[10px] px-1.5 py-0">
                                    <Bot className="h-2.5 w-2.5" /> IA
                                  </Badge>
                                )}
                                {st && (
                                  <span
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                      st.color
                                    )}
                                  >
                                    {st.label}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {formatDateTimeES(a.startTime)} · {a.durationMinutes} min
                              {a.vehicle ? ` · ${a.vehicle.plate}` : ""}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </Card>
        )}
      </div>

      {/* Create Contact Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo contacto</DialogTitle>
            <DialogDescription>
              Registra un cliente manualmente y añade su vehículo principal si lo conoces.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateContact} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Nombre completo *</Label>
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Roberto Díaz"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Teléfono *</Label>
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+58 412 123 4567"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Correo electrónico</Label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="roberto@correo.es"
                />
              </div>
              <div className="space-y-1">
                <Label>Etiquetas (separadas por coma)</Label>
                <Input
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  placeholder="Cliente frecuente, VIP"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
              />
            </div>

            {showVehicles && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Vehículo inicial (opcional)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    placeholder="Placa"
                    value={newPlate}
                    onChange={(e) => setNewPlate(e.target.value)}
                  />
                  <Input
                    placeholder="Marca"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                  />
                  <Input
                    placeholder="Modelo"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Creando..." : "Crear contacto"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
