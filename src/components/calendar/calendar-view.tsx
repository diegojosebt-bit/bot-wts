"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Bot,
  Car,
  Clock,
  Trash2,
  Loader2,
  Wrench,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_MAP,
  type AppointmentStatus,
} from "@/lib/constants";
import { cn, formatTimeES, getZonedDateKey } from "@/lib/utils";

interface AppointmentItem {
  id: string;
  contactId: string;
  vehicleId: string | null;
  serviceId: string | null;
  serviceName: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  assignedToId: string | null;
  notes: string | null;
  origin: string;
  status: AppointmentStatus;
  contact: { id: string; name: string; phone: string };
  vehicle: { id: string; plate: string; brand: string; model: string } | null;
  service: { id: string; name: string; durationMinutes: number } | null;
  assignedTo: { id: string; name: string; avatarColor: string } | null;
}

interface ContactOption {
  id: string;
  name: string;
  phone: string;
  vehicles: Array<{ id: string; plate: string; brand: string; model: string }>;
}

interface MetaData {
  services: Array<{ id: string; name: string; durationMinutes: number }>;
  users: Array<{ id: string; name: string; avatarColor: string }>;
  settings: { maxConcurrentAppointments: number } | null;
}

type ViewMode = "month" | "week" | "day";

const WEEKDAYS_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function getStartOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function toDateKeyLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function CalendarView({
  showVehicles = true,
  capacityLabel = "puestos / citas simultáneas",
  canDelete = true,
  canForce = true,
}: {
  showVehicles?: boolean;
  capacityLabel?: string;
  canDelete?: boolean;
  canForce?: boolean;
}) {
  const searchParams = useSearchParams();
  const [view, setView] = useState<ViewMode>("week");
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [meta, setMeta] = useState<MetaData>({ services: [], users: [], settings: null });

  // Modal state (create or edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppointmentItem | null>(null);
  const [contactId, setContactId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [dateStr, setDateStr] = useState(() => getZonedDateKey());
  const [timeStr, setTimeStr] = useState("10:00");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [assignedToId, setAssignedToId] = useState("");
  const [status, setStatus] = useState<AppointmentStatus>("CONFIRMED");
  const [notes, setNotes] = useState("");
  const [forceSave, setForceSave] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [availableSlots, setAvailableSlots] = useState<Array<{ label: string; availableLifts: number }>>([]);
  const [slotsReason, setSlotsReason] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadMetaAndContacts = useCallback(async () => {
    const [mRes, cRes] = await Promise.all([fetch("/api/meta"), fetch("/api/contacts?minimal=1")]);
    if (mRes.ok) {
      const m = await mRes.json();
      setMeta({ services: m.services || [], users: m.users || [], settings: m.settings || null });
    }
    if (cRes.ok) {
      const c = await cRes.json();
      setContacts(c.contacts || []);
    }
  }, []);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const from = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
      const to = new Date(cursor.getFullYear(), cursor.getMonth() + 2, 0, 23, 59, 59);
      const res = await fetch(
        `/api/appointments?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
      );
      if (res.ok) {
        const d = await res.json();
        setAppointments(d.appointments || []);
      }
    } finally {
      setLoading(false);
    }
  }, [cursor]);

  useEffect(() => {
    loadMetaAndContacts();
  }, [loadMetaAndContacts]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  // Open new modal if ?newFor=contactId is provided
  useEffect(() => {
    const newFor = searchParams.get("newFor");
    if (newFor && contacts.length > 0 && !modalOpen) {
      openCreateModal(getZonedDateKey(), "10:00", newFor);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, contacts.length]);

  // Load available slots when modal date/duration changes
  useEffect(() => {
    if (!modalOpen || !dateStr) return;
    fetch(`/api/availability?date=${dateStr}&duration=${durationMinutes}`)
      .then((r) => r.json())
      .then((d) => {
        setAvailableSlots(d.slots || []);
        setSlotsReason(d.isOpen === false ? d.reason || "Taller cerrado" : null);
      })
      .catch(() => {});
  }, [modalOpen, dateStr, durationMinutes]);

  function openCreateModal(initialDate?: string, initialTime = "10:00", preContactId = "") {
    setEditing(null);
    setContactId(preContactId);
    const contactObj = contacts.find((c) => c.id === preContactId);
    setVehicleId(contactObj?.vehicles[0]?.id || "");
    const defaultSvc = meta.services[0];
    setServiceId(defaultSvc?.id || "");
    setDurationMinutes(defaultSvc?.durationMinutes || 60);
    setDateStr(initialDate || getZonedDateKey());
    setTimeStr(initialTime);
    setAssignedToId("");
    setStatus("CONFIRMED");
    setNotes("");
    setForceSave(false);
    setSlotError(null);
    setModalOpen(true);
  }

  function openEditModal(appt: AppointmentItem) {
    setEditing(appt);
    setContactId(appt.contactId);
    setVehicleId(appt.vehicleId || "");
    setServiceId(appt.serviceId || "");
    setDateStr(getZonedDateKey(new Date(appt.startTime)));
    setTimeStr(formatTimeES(appt.startTime));
    setDurationMinutes(appt.durationMinutes);
    setAssignedToId(appt.assignedToId || "");
    setStatus(appt.status);
    setNotes(appt.notes || "");
    setForceSave(false);
    setSlotError(null);
    setModalOpen(true);
  }

  function handleContactChange(newCid: string) {
    setContactId(newCid);
    const found = contacts.find((c) => c.id === newCid);
    setVehicleId(found?.vehicles[0]?.id || "");
  }

  function handleServiceChange(newSid: string) {
    setServiceId(newSid);
    const found = meta.services.find((s) => s.id === newSid);
    if (found) setDurationMinutes(found.durationMinutes);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSlotError(null);
    try {
      // Build ISO string preserving Madrid wall-clock time
      const localDateTime = new Date(`${dateStr}T${timeStr}:00`);
      const payload = {
        contactId,
        vehicleId: vehicleId || null,
        serviceId: serviceId || null,
        startTime: localDateTime.toISOString(),
        durationMinutes: Number(durationMinutes),
        assignedToId: assignedToId || null,
        status,
        notes: notes || null,
        force: forceSave,
      };

      const url = editing ? `/api/appointments/${editing.id}` : "/api/appointments";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setSlotError(data.error || "No se pudo guardar la cita");
        return;
      }
      toast.success(editing ? "Cita actualizada" : "Cita creada");
      setModalOpen(false);
      loadAppointments();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editing) return;
    const res = await fetch(`/api/appointments/${editing.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Cita eliminada");
      setModalOpen(false);
      loadAppointments();
    }
  }

  function navigate(dir: -1 | 1) {
    const next = new Date(cursor);
    if (view === "month") next.setMonth(next.getMonth() + dir);
    else if (view === "week") next.setDate(next.getDate() + dir * 7);
    else next.setDate(next.getDate() + dir);
    setCursor(next);
  }

  const todayKey = getZonedDateKey();
  const apptsByDate = (key: string) =>
    appointments.filter((a) => getZonedDateKey(new Date(a.startTime)) === key);

  // Month grid days
  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const gridStart = getStartOfWeek(monthStart);
  const monthDays: Date[] = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    return d;
  });

  // Week days
  const weekStart = getStartOfWeek(cursor);
  const weekDays: Date[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const headerTitle =
    view === "month"
      ? new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(cursor)
      : view === "week"
        ? `Semana del ${new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(weekDays[0])} al ${new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(weekDays[6])}`
        : new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(cursor);

  const selectedContact = contacts.find((c) => c.id === contactId);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Calendario de citas</h1>
          <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
            <Wrench className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
            Capacidad configurada: {meta.settings?.maxConcurrentAppointments ?? 2} {capacityLabel}
          </p>
        </div>
        <Button className="min-h-10 sm:min-h-9 w-full sm:w-auto" onClick={() => openCreateModal()}>
          <Plus className="h-4 w-4" />
          Nueva cita
        </Button>
      </div>

      {/* Controls */}
      <Card className="p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" className="min-h-10 sm:min-h-8" onClick={() => setCursor(new Date())}>
            Hoy
          </Button>
          <div className="flex items-center rounded-lg border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 flex items-center justify-center hover:bg-slate-50 text-slate-600 cursor-pointer"
              aria-label="Anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate(1)}
              className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 flex items-center justify-center hover:bg-slate-50 text-slate-600 border-l border-slate-200 cursor-pointer"
              aria-label="Siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="text-sm font-semibold text-slate-900 capitalize ml-1">
            {headerTitle}
          </h2>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-1 w-full sm:w-auto">
          {(
            [
              { id: "month", label: "Mes" },
              { id: "week", label: "Semana" },
              { id: "day", label: "Día" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={cn(
                "flex-1 sm:flex-none px-3 min-h-10 sm:min-h-8 rounded-md text-xs font-medium transition-colors cursor-pointer",
                view === tab.id
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Calendar body */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando agenda...
        </div>
      ) : view === "month" ? (
        <Card className="overflow-x-auto">
          <div className="min-w-[640px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS_ES.map((d) => (
              <div
                key={d}
                className="px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {monthDays.map((day) => {
              const key = toDateKeyLocal(day);
              const isCurrentMonth = day.getMonth() === cursor.getMonth();
              const isToday = key === todayKey;
              const dayAppts = apptsByDate(key);

              return (
                <div
                  key={key}
                  onClick={() => openCreateModal(key)}
                  className={cn(
                    "min-h-[112px] p-1.5 transition-colors cursor-pointer hover:bg-slate-50/70",
                    !isCurrentMonth && "bg-slate-50/50 text-slate-400"
                  )}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium",
                        isToday
                          ? "bg-indigo-600 text-white font-semibold"
                          : "text-slate-700"
                      )}
                    >
                      {day.getDate()}
                    </span>
                    {dayAppts.length > 0 && (
                      <span className="text-[10px] text-slate-400 font-medium">
                        {dayAppts.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayAppts.slice(0, 3).map((a) => {
                      const st = APPOINTMENT_STATUS_MAP[a.status];
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(a);
                          }}
                          className={cn(
                            "w-full text-left rounded px-1.5 py-0.5 text-[11px] border truncate flex items-center gap-1 cursor-pointer",
                            st?.color || "bg-slate-100 text-slate-700"
                          )}
                        >
                          <span className="font-semibold shrink-0">{formatTimeES(a.startTime)}</span>
                          <span className="truncate">{a.contact.name}</span>
                          {a.origin === "AI" && (
                            <Bot className="h-3 w-3 shrink-0 text-indigo-600 ml-auto" />
                          )}
                        </button>
                      );
                    })}
                    {dayAppts.length > 3 && (
                      <div className="text-[10px] text-indigo-600 font-medium pl-1">
                        +{dayAppts.length - 3} más
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </Card>
      ) : view === "week" ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
          {weekDays.map((day, idx) => {
            const key = toDateKeyLocal(day);
            const isToday = key === todayKey;
            const dayAppts = apptsByDate(key);

            const statusBorderMap: Record<AppointmentStatus, string> = {
              CONFIRMED: "border-l-[#2563EB]",
              PENDING: "border-l-amber-500",
              IN_WORKSHOP: "border-l-indigo-500",
              READY_FOR_PICKUP: "border-l-emerald-500",
              DELIVERED: "border-l-emerald-600",
              NO_SHOW: "border-l-orange-500",
              CANCELLED: "border-l-rose-500",
            };

            return (
              <Card
                key={key}
                className={cn(
                  "flex flex-col min-w-0 min-h-[420px] overflow-hidden transition-shadow",
                  isToday
                    ? "ring-2 ring-blue-500/30 border-blue-300 bg-blue-50/15 shadow-sm"
                    : "border-slate-200/90 bg-white"
                )}
              >
                <div
                  className={cn(
                    "px-2.5 py-2.5 border-b flex items-center justify-between gap-1.5",
                    isToday ? "border-blue-100 bg-blue-50/50" : "border-slate-100 bg-slate-50/60"
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                        isToday
                          ? "bg-[#2563EB] text-white shadow-xs"
                          : "bg-white text-slate-800 border border-slate-200"
                      )}
                    >
                      {day.getDate()}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={cn(
                          "text-[11px] font-bold uppercase tracking-wide truncate",
                          isToday ? "text-[#1A5FAD]" : "text-slate-600"
                        )}
                      >
                        {WEEKDAYS_ES[idx]}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {dayAppts.length === 0
                          ? "Libre"
                          : dayAppts.length === 1
                            ? "1 cita"
                            : `${dayAppts.length} citas`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(key)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-[#2563EB] transition-colors cursor-pointer shrink-0"
                    title="Añadir cita este día"
                    aria-label={`Añadir cita el ${WEEKDAYS_ES[idx]} ${day.getDate()}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="p-2 space-y-2 flex-1 flex flex-col min-w-0">
                  {dayAppts.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => openCreateModal(key)}
                      className="flex-1 min-h-[120px] rounded-xl border border-dashed border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/20 flex flex-col items-center justify-center gap-1 text-[11px] text-slate-400 hover:text-[#2563EB] transition-colors cursor-pointer p-3 text-center"
                    >
                      <span>Sin citas</span>
                      <span className="text-[10px] opacity-75">+ Agendar</span>
                    </button>
                  ) : (
                    dayAppts.map((a) => {
                      const st = APPOINTMENT_STATUS_MAP[a.status];
                      const leftBorder = statusBorderMap[a.status] || "border-l-slate-300";
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => openEditModal(a)}
                          className={cn(
                            "w-full min-w-0 text-left rounded-lg border border-slate-200/90 border-l-[3px] bg-white hover:border-blue-300 hover:shadow-sm p-2.5 space-y-1.5 transition-all cursor-pointer",
                            leftBorder
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="inline-flex items-center rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-[#1A5FAD] shrink-0">
                              {formatTimeES(a.startTime)}
                            </span>
                            {a.origin === "AI" && (
                              <Badge variant="default" className="text-[9px] px-1.5 py-0 shrink-0">
                                <Bot className="h-2.5 w-2.5" /> IA
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {a.contact.name}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate">
                            {a.serviceName}
                          </div>
                          {a.vehicle && (
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              {a.vehicle.plate} · {a.vehicle.brand}
                            </div>
                          )}
                          {st && (
                            <div className="pt-0.5">
                              <span
                                className={cn(
                                  "inline-block rounded-full border px-2 py-0.5 text-[9px] font-semibold",
                                  st.color
                                )}
                              >
                                {st.label}
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* Day View */
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              Citas del día ({apptsByDate(toDateKeyLocal(cursor)).length})
            </h3>
            <Button size="sm" variant="outline" onClick={() => openCreateModal(toDateKeyLocal(cursor))}>
              <Plus className="h-3.5 w-3.5" />
              Añadir cita hoy
            </Button>
          </div>
          {apptsByDate(toDateKeyLocal(cursor)).length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No hay citas programadas para este día.
            </div>
          ) : (
            <div className="space-y-2.5">
              {apptsByDate(toDateKeyLocal(cursor)).map((a) => {
                const st = APPOINTMENT_STATUS_MAP[a.status];
                return (
                  <div
                    key={a.id}
                    onClick={() => openEditModal(a)}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 hover:border-indigo-300 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-4">
                      <div className="text-center min-w-[64px] rounded-lg bg-indigo-50 px-2.5 py-2">
                        <div className="text-sm font-bold text-indigo-700">
                          {formatTimeES(a.startTime)}
                        </div>
                        <div className="text-[10px] text-indigo-500 flex items-center justify-center gap-0.5">
                          <Clock className="h-2.5 w-2.5" /> {a.durationMinutes}m
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900">
                            {a.contact.name}
                          </span>
                          {a.origin === "AI" && (
                            <Badge variant="default" className="text-[10px]">
                              <Bot className="h-3 w-3" /> Creada por IA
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
                        <div className="text-xs font-medium text-slate-700">{a.serviceName}</div>
                        <div className="text-xs text-slate-500 flex items-center gap-3 flex-wrap">
                          {a.vehicle && (
                            <span className="inline-flex items-center gap-1">
                              <Car className="h-3.5 w-3.5 text-slate-400" />
                              {a.vehicle.plate} · {a.vehicle.brand} {a.vehicle.model}
                            </span>
                          )}
                          {a.assignedTo && <span>Responsable: {a.assignedTo.name}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Create / Edit Appointment Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {editing ? "Editar cita" : "Nueva cita"}
              {editing?.origin === "AI" && (
                <Badge variant="default" className="text-[10px]">
                  <Bot className="h-3 w-3" /> Creada por IA
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              Respeta el horario del negocio, festivos y puestos / citas simultáneas.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3.5">
            {slotError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-2">
                <div className="flex items-start gap-2 font-medium">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{slotError}</span>
                </div>
                {canForce && (
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={forceSave}
                      onChange={(e) => setForceSave(e.target.checked)}
                    />
                    Forzar cita manualmente (ignorar límite de horario o capacidad)
                  </label>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Contacto *</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={contactId}
                  onChange={(e) => handleContactChange(e.target.value)}
                  required
                  disabled={!!editing}
                >
                  <option value="">Selecciona contacto...</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {showVehicles && (
                <div className="space-y-1">
                  <Label>Vehículo</Label>
                  <select
                    className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
                  >
                    <option value="">Sin vehículo asignado</option>
                    {(selectedContact?.vehicles || []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} · {v.brand} {v.model}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <Label>Servicio</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={serviceId}
                  onChange={(e) => handleServiceChange(e.target.value)}
                >
                  <option value="">Servicio personalizado</option>
                  {meta.services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.durationMinutes} min)
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Duración (min)</Label>
                <Input
                  type="number"
                  min={15}
                  max={480}
                  step={15}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Hora de inicio *</Label>
                <Input
                  type="time"
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Available slots helper */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">
                Huecos libres el {dateStr}:
              </div>
              {slotsReason ? (
                <div className="text-xs text-amber-700 bg-amber-50 rounded-md px-2.5 py-1.5">
                  {slotsReason}
                </div>
              ) : availableSlots.length === 0 ? (
                <div className="text-xs text-slate-400">
                  No quedan huecos disponibles para esta duración.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {availableSlots.map((slot) => (
                    <button
                      key={slot.label}
                      type="button"
                      onClick={() => setTimeStr(slot.label)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
                        timeStr === slot.label
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50"
                      )}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Empleado responsable</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={assignedToId}
                  onChange={(e) => setAssignedToId(e.target.value)}
                >
                  <option value="">Sin asignar</option>
                  {meta.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Estado</Label>
                <select
                  className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                >
                  {APPOINTMENT_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observaciones de la intervención..."
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              {editing && canDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={handleDelete}
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </Button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Guardando..." : editing ? "Guardar cambios" : "Crear cita"}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
