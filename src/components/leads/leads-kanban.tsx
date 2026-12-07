"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  Plus,
  Clock,
  DollarSign,
  Car,
  MessageSquare,
  Trash2,
  Loader2,
  GripVertical,
  LayoutGrid,
  List,
  Phone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { LEAD_STAGES, LEAD_STAGE_MAP, type LeadStage } from "@/lib/constants";
import {
  cn,
  formatCurrency,
  formatPhoneDisplay,
  formatRelativeTimeES,
  getInitials,
} from "@/lib/utils";

interface LeadItem {
  id: string;
  contactId: string;
  stage: LeadStage;
  serviceInterest: string | null;
  estimatedValue: number | null;
  assignedToId: string | null;
  notes: string | null;
  lastActivityAt: string;
  contact: {
    id: string;
    name: string;
    phone: string;
    vehicles: Array<{ plate: string; brand: string; model: string }>;
    conversation: { id: string } | null;
  };
  assignedTo: { id: string; name: string; avatarColor: string } | null;
}

interface MetaOption {
  services: Array<{ id: string; name: string; priceFrom: number | null }>;
  users: Array<{ id: string; name: string; avatarColor: string }>;
}

function LeadCardContent({
  lead,
  onClick,
  isOverlay,
}: {
  lead: LeadItem;
  onClick?: () => void;
  isOverlay?: boolean;
}) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "rounded-lg border border-slate-200 bg-white p-3 shadow-xs transition-all space-y-2 select-none",
        isOverlay
          ? "shadow-lg ring-2 ring-blue-500/40 rotate-1 cursor-grabbing"
          : "border-slate-200/90 hover:border-blue-300 hover:shadow-md hover:-translate-y-0.5 cursor-grab"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 truncate">
            {lead.contact.name}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
            <Phone className="h-2.5 w-2.5 text-slate-400 shrink-0" />
            {formatPhoneDisplay(lead.contact.phone)}
          </div>
          {lead.contact.vehicles[0] && (
            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
              <Car className="h-3 w-3 text-slate-400 shrink-0" />
              {lead.contact.vehicles[0].plate} · {lead.contact.vehicles[0].brand}{" "}
              {lead.contact.vehicles[0].model}
            </div>
          )}
        </div>
        <GripVertical className="h-3.5 w-3.5 text-slate-300 shrink-0 mt-0.5" />
      </div>

      {lead.serviceInterest && (
        <div className="text-xs font-medium text-indigo-700 bg-indigo-50/70 rounded-md px-2 py-1 truncate">
          {lead.serviceInterest}
        </div>
      )}

      <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
          <DollarSign className="h-3 w-3 text-slate-400" />
          {lead.estimatedValue !== null ? formatCurrency(lead.estimatedValue) : "Sin estimar"}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3 text-slate-400" />
          {formatRelativeTimeES(lead.lastActivityAt)}
        </span>
      </div>

      <div className="flex items-center justify-between">
        {lead.assignedTo ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="h-5 w-5 rounded-full text-[10px] font-semibold text-white flex items-center justify-center shrink-0"
              style={{ backgroundColor: lead.assignedTo.avatarColor }}
            >
              {getInitials(lead.assignedTo.name)}
            </span>
            <span className="text-[11px] text-slate-600 truncate">
              {lead.assignedTo.name}
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400 italic">Sin asignar</span>
        )}
        {lead.contact.conversation && (
          <Link
            href={`/bandeja?contactId=${lead.contact.id}`}
            onClick={(e) => e.stopPropagation()}
            className="text-slate-400 hover:text-indigo-600 p-1"
            title="Ir a la conversación"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

function DraggableLeadCard({
  lead,
  onSelect,
}: {
  lead: LeadItem;
  onSelect: (lead: LeadItem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: lead.id,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={cn(isDragging && "opacity-35")}
    >
      <LeadCardContent lead={lead} onClick={() => onSelect(lead)} />
    </div>
  );
}

function KanbanColumn({
  stage,
  leads,
  onSelectLead,
}: {
  stage: (typeof LEAD_STAGES)[number];
  leads: LeadItem[];
  onSelectLead: (lead: LeadItem) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const totalValue = leads.reduce((sum, l) => sum + (l.estimatedValue || 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex flex-col min-w-0 rounded-xl border bg-slate-100/70 transition-colors",
        isOver ? "border-blue-400 bg-blue-50/50 ring-1 ring-blue-400/30" : "border-slate-200/80"
      )}
    >
      <div className="p-3 border-b border-slate-200/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", stage.dot)} />
          <h2 className="text-xs font-semibold text-slate-800 truncate">{stage.label}</h2>
          <span className="rounded-full bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 shrink-0">
            {leads.length}
          </span>
        </div>
        {totalValue > 0 && (
          <span className="text-[11px] font-medium text-slate-500 shrink-0">
            {formatCurrency(totalValue)}
          </span>
        )}
      </div>

      <div className="p-2.5 space-y-2 min-h-[210px] flex-1">
        {leads.length === 0 ? (
          <div className="h-20 rounded-lg border border-dashed border-slate-300/80 flex items-center justify-center text-[11px] text-slate-400">
            Arrastra una tarjeta aquí
          </div>
        ) : (
          leads.map((lead) => (
            <DraggableLeadCard key={lead.id} lead={lead} onSelect={onSelectLead} />
          ))
        )}
      </div>
    </div>
  );
}

export function LeadsKanban({ canDelete = true }: { canDelete?: boolean }) {
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [activeLead, setActiveLead] = useState<LeadItem | null>(null);
  const [contacts, setContacts] = useState<Array<{ id: string; name: string; phone: string }>>([]);
  const [meta, setMeta] = useState<MetaOption>({ services: [], users: [] });

  // Edit modal
  const [editingLead, setEditingLead] = useState<LeadItem | null>(null);
  const [editStage, setEditStage] = useState<LeadStage>("NEW");
  const [editService, setEditService] = useState("");
  const [editValue, setEditValue] = useState("");
  const [editAssigned, setEditAssigned] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newContactId, setNewContactId] = useState("");
  const [newStage, setNewStage] = useState<LeadStage>("NEW");
  const [newService, setNewService] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newAssigned, setNewAssigned] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [leadsRes, metaRes, contactsRes] = await Promise.all([
        fetch("/api/leads"),
        fetch("/api/meta"),
        fetch("/api/contacts?minimal=1"),
      ]);
      if (leadsRes.ok) {
        const d = await leadsRes.json();
        setLeads(d.leads || []);
      }
      if (metaRes.ok) {
        const d = await metaRes.json();
        setMeta({ services: d.services || [], users: d.users || [] });
      }
      if (contactsRes.ok) {
        const d = await contactsRes.json();
        setContacts(d.contacts || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function handleDragStart(event: DragStartEvent) {
    const found = leads.find((l) => l.id === event.active.id) || null;
    setActiveLead(found);
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveLead(null);
    const { active, over } = event;
    if (!over) return;

    const leadId = String(active.id);
    const targetStage = String(over.id) as LeadStage;
    const current = leads.find((l) => l.id === leadId);
    if (!current || current.stage === targetStage) return;

    // Optimistic update
    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId
          ? { ...l, stage: targetStage, lastActivityAt: new Date().toISOString() }
          : l
      )
    );

    const res = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: targetStage }),
    });
    if (!res.ok) {
      toast.error("No se pudo mover el potencial");
      loadData();
    } else {
      toast.success("Etapa actualizada");
    }
  }

  function openEdit(lead: LeadItem) {
    setEditingLead(lead);
    setEditStage(lead.stage);
    setEditService(lead.serviceInterest || "");
    setEditValue(lead.estimatedValue !== null ? String(lead.estimatedValue) : "");
    setEditAssigned(lead.assignedToId || "");
    setEditNotes(lead.notes || "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLead) return;
    const res = await fetch(`/api/leads/${editingLead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stage: editStage,
        serviceInterest: editService || null,
        estimatedValue: editValue ? Number(editValue) : null,
        assignedToId: editAssigned || null,
        notes: editNotes || null,
      }),
    });
    if (res.ok) {
      toast.success("Potencial actualizado");
      setEditingLead(null);
      loadData();
    } else {
      toast.error("Error al guardar");
    }
  }

  async function handleDeleteLead(id: string) {
    const res = await fetch(`/api/leads/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Potencial eliminado");
      setEditingLead(null);
      loadData();
    }
  }

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contactId: newContactId,
        stage: newStage,
        serviceInterest: newService || null,
        estimatedValue: newValue ? Number(newValue) : null,
        assignedToId: newAssigned || null,
        notes: newNotes || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "No se pudo crear");
      return;
    }
    toast.success("Potencial creado");
    setCreateOpen(false);
    setNewContactId("");
    setNewService("");
    setNewValue("");
    setNewAssigned("");
    setNewNotes("");
    loadData();
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Potenciales</h1>
          <p className="text-xs text-slate-500">
            Organiza y arrastra las oportunidades entre etapas sin scroll horizontal
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                viewMode === "grid"
                  ? "bg-white text-[#1A5FAD] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cuadrícula
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
                viewMode === "list"
                  ? "bg-white text-[#1A5FAD] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              <List className="h-3.5 w-3.5" />
              Lista compacta
            </button>
          </div>
          <Button className="min-h-10 sm:min-h-9 w-full sm:w-auto" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Nuevo potencial
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando tablero...
        </div>
      ) : viewMode === "grid" ? (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-start">
            {LEAD_STAGES.map((stage) => (
              <KanbanColumn
                key={stage.id}
                stage={stage}
                leads={leads.filter((l) => l.stage === stage.id)}
                onSelectLead={openEdit}
              />
            ))}
          </div>
          <DragOverlay>
            {activeLead ? <LeadCardContent lead={activeLead} isOverlay /> : null}
          </DragOverlay>
        </DndContext>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-2xs">
          {leads.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">
              No hay oportunidades registradas todavía.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {leads.map((lead) => {
                const st = LEAD_STAGE_MAP[lead.stage];
                return (
                  <div
                    key={lead.id}
                    onClick={() => openEdit(lead)}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {lead.contact.name}
                        </span>
                        <span className="text-xs text-slate-500">
                          {formatPhoneDisplay(lead.contact.phone)}
                        </span>
                        {lead.serviceInterest && (
                          <span className="text-[11px] font-medium text-indigo-700 bg-indigo-50 rounded-md px-2 py-0.5 truncate max-w-[220px]">
                            {lead.serviceInterest}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-3 flex-wrap">
                        {lead.contact.vehicles[0] && (
                          <span className="inline-flex items-center gap-1">
                            <Car className="h-3 w-3 text-slate-400" />
                            {lead.contact.vehicles[0].plate} · {lead.contact.vehicles[0].brand}
                          </span>
                        )}
                        <span className="font-semibold text-slate-700">
                          {lead.estimatedValue !== null
                            ? formatCurrency(lead.estimatedValue)
                            : "Sin estimar"}
                        </span>
                        <span>{formatRelativeTimeES(lead.lastActivityAt)}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Cambiar etapa de ${lead.contact.name}`}
                        value={lead.stage}
                        onChange={async (e) => {
                          const targetStage = e.target.value as LeadStage;
                          setLeads((prev) =>
                            prev.map((l) =>
                              l.id === lead.id ? { ...l, stage: targetStage } : l
                            )
                          );
                          const res = await fetch(`/api/leads/${lead.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ stage: targetStage }),
                          });
                          if (!res.ok) {
                            toast.error("No se pudo mover el potencial");
                            loadData();
                          } else {
                            toast.success(`Movido a ${LEAD_STAGE_MAP[targetStage]?.label}`);
                          }
                        }}
                        className={cn(
                          "h-8 rounded-lg border px-2 text-xs font-medium cursor-pointer",
                          st?.color || "border-slate-200 bg-white text-slate-700"
                        )}
                      >
                        {LEAD_STAGES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      {lead.contact.conversation && (
                        <Link
                          href={`/bandeja?contactId=${lead.contact.id}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-indigo-600 hover:border-indigo-200"
                          title="Ir a la conversación"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Edit Lead Modal */}
      <Dialog open={!!editingLead} onOpenChange={(o) => !o && setEditingLead(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingLead?.contact.name}</DialogTitle>
            <DialogDescription>Editar oportunidad y etapa comercial</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Etapa</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value as LeadStage)}
                >
                  {LEAD_STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Responsable</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={editAssigned}
                  onChange={(e) => setEditAssigned(e.target.value)}
                >
                  <option value="">Sin asignar</option>
                  {meta.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Servicio de interés</Label>
                <Input
                  list="services-datalist"
                  value={editService}
                  onChange={(e) => setEditService(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Valor estimado ($)</Label>
                <Input
                  type="number"
                  min={0}
                  step="1"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              {editingLead && canDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleDeleteLead(editingLead.id)}
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </Button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setEditingLead(null)}>
                  Cancelar
                </Button>
                <Button type="submit">Guardar cambios</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Lead Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo potencial</DialogTitle>
            <DialogDescription>
              Añade una nueva oportunidad al tablero comercial
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLead} className="space-y-3.5">
            <div className="space-y-1">
              <Label>Contacto *</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                value={newContactId}
                onChange={(e) => setNewContactId(e.target.value)}
                required
              >
                <option value="">Selecciona un contacto...</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Etapa inicial</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value as LeadStage)}
                >
                  {LEAD_STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Responsable</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={newAssigned}
                  onChange={(e) => setNewAssigned(e.target.value)}
                >
                  <option value="">Sin asignar</option>
                  {meta.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Servicio de interés</Label>
                <Input
                  list="services-datalist"
                  value={newService}
                  onChange={(e) => setNewService(e.target.value)}
                  placeholder="Ej. Frenos"
                />
              </div>
              <div className="space-y-1">
                <Label>Valor estimado ($)</Label>
                <Input
                  type="number"
                  min={0}
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="180"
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
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Crear potencial</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <datalist id="services-datalist">
        {meta.services.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
    </div>
  );
}
