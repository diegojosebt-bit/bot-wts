"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Search,
  Bot,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Send,
  Lock,
  UserCheck,
  Car,
  CalendarPlus,
  Phone,
  Mail,
  ArrowLeft,
  Info,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  cn,
  formatDateTimeES,
  formatPhoneDisplay,
  formatRelativeTimeES,
  formatTimeES,
  getInitials,
  safeJsonParse,
} from "@/lib/utils";
import {
  APPOINTMENT_STATUS_MAP,
  LEAD_STAGES,
  type AppointmentStatus,
  type LeadStage,
  type UserRole,
} from "@/lib/constants";

interface ConversationListItem {
  id: string;
  contactId: string;
  status: "OPEN" | "RESOLVED";
  aiEnabled: boolean;
  needsAttention: boolean;
  attentionReason: string | null;
  assignedToId: string | null;
  unreadCount: number;
  lastMessageAt: string;
  lastMessagePreview: string;
  contact: {
    id: string;
    name: string;
    phone: string;
    vehicles: Array<{ id: string; plate: string; brand: string; model: string }>;
    leads: Array<{ id: string; stage: string }>;
  };
  assignedTo: { id: string; name: string; avatarColor: string } | null;
}

interface MessageItem {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  senderType: "CUSTOMER" | "AI" | "EMPLOYEE" | "SYSTEM";
  content: string;
  mediaType: string | null;
  isInternalNote: boolean;
  status: string;
  createdAt: string;
  senderUser: { id: string; name: string; avatarColor: string } | null;
}

interface ConversationDetail extends ConversationListItem {
  contact: {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    tagsJson: string;
    notes: string;
    vehicles: Array<{
      id: string;
      plate: string;
      brand: string;
      model: string;
      year: number | null;
      mileage: number | null;
    }>;
    leads: Array<{ id: string; stage: LeadStage }>;
    appointments: Array<{
      id: string;
      serviceName: string;
      startTime: string;
      status: AppointmentStatus;
      origin: string;
      vehicle: { plate: string } | null;
    }>;
  };
  messages: MessageItem[];
}

interface FilterCounts {
  mine: number;
  unassigned: number;
  all: number;
  ai: number;
  attention: number;
  resolved: number;
  unreadTotal: number;
}

type FilterKey = "mine" | "unassigned" | "all" | "ai" | "attention" | "resolved";

const FILTERS: Array<{ id: FilterKey; label: string }> = [
  { id: "all", label: "Todas" },
  { id: "mine", label: "Mías" },
  { id: "unassigned", label: "Sin asignar" },
  { id: "ai", label: "Con IA" },
  { id: "attention", label: "Atención" },
  { id: "resolved", label: "Resueltas" },
];

export function InboxView({
  currentUser,
  showVehicles = true,
}: {
  currentUser: { id: string; name: string; role: UserRole };
  showVehicles?: boolean;
}) {
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [counts, setCounts] = useState<FilterCounts>({
    mine: 0,
    unassigned: 0,
    all: 0,
    ai: 0,
    attention: 0,
    resolved: 0,
    unreadTotal: 0,
  });
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMoreConvs, setLoadingMoreConvs] = useState(false);
  const [convPage, setConvPage] = useState(1);
  const [hasMoreConvs, setHasMoreConvs] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [users, setUsers] = useState<Array<{ id: string; name: string; avatarColor: string }>>([]);

  // Mobile responsive state
  const [mobilePane, setMobilePane] = useState<"list" | "chat" | "info">("list");
  const [showInfoDesktop, setShowInfoDesktop] = useState(true);

  // Composer
  const [composerMode, setComposerMode] = useState<"reply" | "note">("reply");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const skipAutoScrollRef = useRef(false);

  const loadConversations = useCallback(
    async (pageToLoad = 1, append = false) => {
      if (append) setLoadingMoreConvs(true);
      try {
        const params = new URLSearchParams({
          filter,
          page: String(pageToLoad),
          pageSize: "30",
        });
        if (search.trim()) params.set("q", search.trim());
        const res = await fetch(`/api/conversations?${params.toString()}`);
        if (res.ok) {
          const d = await res.json();
          const incoming: ConversationListItem[] = d.items || d.conversations || [];
          setConversations((prev) => {
            if (!append) return incoming;
            const seen = new Set(prev.map((c) => c.id));
            return [...prev, ...incoming.filter((c) => !seen.has(c.id))];
          });
          setConvPage(pageToLoad);
          setHasMoreConvs(Boolean(d.hasMore));
          if (d.counts) setCounts(d.counts);
        }
      } finally {
        setLoadingList(false);
        setLoadingMoreConvs(false);
      }
    },
    [filter, search]
  );

  const loadDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setLoadingDetail(true);
    try {
      const res = await fetch(`/api/conversations/${id}?limit=60`);
      if (res.ok) {
        const d = await res.json();
        setDetail((prev) => {
          if (silent && prev && prev.id === id && prev.messages.length > d.conversation.messages.length) {
            // Preserva mensajes anteriores ya cargados manualmente y fusiona nuevos
            const existingIds = new Set(prev.messages.map((m) => m.id));
            const newMsgs = (d.conversation.messages as MessageItem[]).filter(
              (m) => !existingIds.has(m.id)
            );
            return {
              ...d.conversation,
              messages: [...prev.messages, ...newMsgs],
            };
          }
          return d.conversation;
        });
        if (!silent) {
          setHasMoreMessages(Boolean(d.hasMoreMessages));
          setNextBefore(d.nextBefore || null);
        }
      }
    } finally {
      if (!silent) setLoadingDetail(false);
    }
  }, []);

  async function handleLoadOlderMessages() {
    if (!detail || !nextBefore || loadingOlderMessages) return;
    setLoadingOlderMessages(true);
    skipAutoScrollRef.current = true;
    try {
      const res = await fetch(
        `/api/conversations/${detail.id}?limit=60&before=${encodeURIComponent(nextBefore)}`
      );
      if (res.ok) {
        const d = await res.json();
        const older: MessageItem[] = d.conversation?.messages || [];
        setDetail((prev) => {
          if (!prev) return prev;
          const existingIds = new Set(prev.messages.map((m) => m.id));
          return {
            ...prev,
            messages: [...older.filter((m) => !existingIds.has(m.id)), ...prev.messages],
          };
        });
        setHasMoreMessages(Boolean(d.hasMoreMessages));
        setNextBefore(d.nextBefore || null);
      }
    } finally {
      setLoadingOlderMessages(false);
    }
  }

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.users && setUsers(d.users))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const delay = search.trim() ? 300 : 0;
    const t = setTimeout(() => {
      loadConversations(1, false);
    }, delay);
    return () => clearTimeout(t);
  }, [loadConversations, search]);

  // Pre-select by ?contactId= or first conversation
  useEffect(() => {
    const contactId = searchParams.get("contactId");
    if (contactId && conversations.length > 0) {
      const match = conversations.find((c) => c.contactId === contactId);
      if (match && match.id !== selectedId) {
        setSelectedId(match.id);
        setMobilePane("chat");
      }
    } else if (!selectedId && conversations.length > 0) {
      setSelectedId(conversations[0].id);
    }
  }, [conversations, searchParams, selectedId]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [detail?.messages.length]);

  // Polling inteligente cada 6 s con bloqueo inFlightRef + refresco inmediato en visibilitychange
  useEffect(() => {
    const poll = async () => {
      if (document.visibilityState !== "visible" || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const tasks: Promise<unknown>[] = [loadConversations(1, false)];
        if (selectedId) tasks.push(loadDetail(selectedId, true));
        await Promise.all(tasks);
      } finally {
        inFlightRef.current = false;
      }
    };

    const interval = setInterval(() => {
      void poll();
    }, 6000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [loadConversations, loadDetail, selectedId]);

  async function patchConversation(body: Record<string, unknown>, successMsg?: string) {
    if (!detail) return;
    const res = await fetch(`/api/conversations/${detail.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "No se pudo actualizar");
      return;
    }
    if (successMsg) toast.success(successMsg);
    loadDetail(detail.id);
    loadConversations();
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    if (!detail || !draft.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch(`/api/conversations/${detail.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: draft.trim(),
          isInternalNote: composerMode === "note",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "No se pudo enviar");
        return;
      }
      setDraft("");
      if (data.waWarning) {
        toast.warning("Guardado en bandeja (WhatsApp no conectado)", {
          description: "Conecta WhatsApp por QR en Asistente de IA para enviar mensajes reales.",
        });
      } else if (composerMode === "reply" && detail.aiEnabled) {
        toast.info("IA pausada en esta conversación al responder manualmente");
      }
      loadDetail(detail.id);
      loadConversations();
    } finally {
      setSending(false);
    }
  }

  async function handleChangeLeadStage(stage: LeadStage) {
    if (!detail) return;
    const lead = detail.contact.leads[0];
    if (lead) {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      if (res.ok) {
        toast.success("Etapa de potencial actualizada");
        loadDetail(detail.id);
      }
    } else {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: detail.contact.id, stage }),
      });
      if (res.ok) {
        toast.success("Potencial creado");
        loadDetail(detail.id);
      }
    }
  }

  return (
    <div className="flex h-full overflow-hidden bg-white">
      {/* COLUMN 1: Conversation List */}
      <section
        className={cn(
          "w-full md:w-80 lg:w-84 shrink-0 border-r border-slate-200 flex flex-col h-full bg-slate-50/50",
          mobilePane !== "list" && "hidden md:flex"
        )}
      >
        <div className="p-3 border-b border-slate-200 bg-white space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="text-base font-bold text-slate-900">Bandeja de entrada</h1>
            {counts.unreadTotal > 0 && (
              <Badge variant="default">{counts.unreadTotal} sin leer</Badge>
            )}
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              placeholder={showVehicles ? "Nombre, teléfono o placa..." : "Nombre o teléfono..."}
              className="pl-8 h-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {FILTERS.map((f) => {
              const count = counts[f.id];
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-all duration-150 cursor-pointer min-w-0",
                    active
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : f.id === "attention" && count > 0
                        ? "bg-rose-50 text-rose-700 hover:bg-rose-100 ring-1 ring-inset ring-rose-200/80"
                        : "bg-slate-100/90 text-slate-600 hover:bg-slate-200/70"
                  )}
                >
                  <span className="truncate">{f.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums shrink-0",
                        active ? "bg-white/20 text-white" : "bg-white text-slate-700"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {loadingList ? (
            <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-xs">
              <Loader2 className="h-4 w-4 animate-spin" />
              Cargando...
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No hay conversaciones en este filtro.
            </div>
          ) : (
            conversations.map((conv) => {
              const active = conv.id === selectedId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(conv.id);
                    setMobilePane("chat");
                  }}
                  className={cn(
                    "w-full text-left px-3.5 py-3 transition-colors cursor-pointer space-y-1.5",
                    active ? "bg-indigo-50/80 border-l-2 border-l-indigo-600" : "bg-white hover:bg-slate-50"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {conv.contact.name}
                      </span>
                      {conv.needsAttention && (
                        <span
                          className="h-2 w-2 rounded-full bg-rose-500 shrink-0"
                          title="Necesita atención humana"
                        />
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {formatRelativeTimeES(conv.lastMessageAt)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 line-clamp-1">
                    {conv.lastMessagePreview || "Sin mensajes"}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {conv.aiEnabled ? (
                        <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                          <Bot className="h-2.5 w-2.5" /> IA
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          Manual
                        </span>
                      )}
                      {conv.assignedTo && (
                        <span className="text-[10px] text-slate-500 truncate max-w-[100px]">
                          {conv.assignedTo.name.split(" ")[0]}
                        </span>
                      )}
                    </div>
                    {conv.unreadCount > 0 && (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
          {hasMoreConvs && (
            <div className="p-3 bg-slate-50/70">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full min-h-10 sm:min-h-8 text-xs"
                disabled={loadingMoreConvs}
                onClick={() => loadConversations(convPage + 1, true)}
              >
                {loadingMoreConvs ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Cargando más...
                  </>
                ) : (
                  "Cargar más conversaciones"
                )}
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* COLUMN 2: Active Chat */}
      <section
        className={cn(
          "flex-1 flex flex-col min-w-0 h-full bg-slate-50",
          mobilePane === "list" && "hidden md:flex",
          mobilePane === "info" && "hidden xl:flex"
        )}
      >
        {!detail ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 p-6 text-center">
            <MessageSquare className="h-10 w-10 text-slate-300" />
            <p className="text-sm font-medium text-slate-600">
              Selecciona una conversación
            </p>
            <p className="text-xs text-slate-400">
              Aquí verás los mensajes del cliente, las respuestas de la IA y las notas internas.
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <header className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePane("list")}
                  className="md:hidden inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 min-h-10 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Volver a chats</span>
                </button>
                <div className="h-9 w-9 rounded-full bg-indigo-100 text-indigo-700 font-semibold text-xs flex items-center justify-center shrink-0">
                  {getInitials(detail.contact.name)}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {detail.contact.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {formatPhoneDisplay(detail.contact.phone)}
                    {detail.assignedTo ? ` · Lleva: ${detail.assignedTo.name}` : " · Sin asignar"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Assignment control */}
                {currentUser.role === "ADMIN" ? (
                  <select
                    aria-label="Asignar empleado"
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                    value={detail.assignedToId || ""}
                    onChange={(e) =>
                      patchConversation(
                        { assignedToId: e.target.value || null },
                        "Asignación actualizada"
                      )
                    }
                  >
                    <option value="">Sin asignar</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                ) : !detail.assignedToId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      patchConversation({ assignToMe: true }, "Conversación asignada a ti")
                    }
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Asignarme
                  </Button>
                ) : detail.assignedToId === currentUser.id ? (
                  <Badge variant="secondary" className="text-[11px]">
                    Asignada a ti
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[11px]">
                    Lleva: {detail.assignedTo?.name}
                  </Badge>
                )}

                {/* AI Toggle */}
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                  <Bot
                    className={cn(
                      "h-3.5 w-3.5",
                      detail.aiEnabled ? "text-indigo-600" : "text-slate-400"
                    )}
                  />
                  <span className="text-xs font-medium text-slate-700">IA</span>
                  <Switch
                    checked={detail.aiEnabled}
                    onCheckedChange={(checked) =>
                      patchConversation(
                        { aiEnabled: checked },
                        checked ? "IA reactivada en esta conversación" : "IA pausada"
                      )
                    }
                  />
                </div>

                {/* Resolve / Reopen */}
                {detail.status === "OPEN" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      patchConversation({ status: "RESOLVED" }, "Conversación marcada como resuelta")
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="hidden sm:inline">Resolver</span>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      patchConversation({ status: "OPEN" }, "Conversación reabierta")
                    }
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Reabrir</span>
                  </Button>
                )}

                {/* Toggle info panel */}
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-10 sm:min-h-8 gap-1.5"
                  onClick={() => {
                    if (window.innerWidth < 1280) setMobilePane("info");
                    else setShowInfoDesktop(!showInfoDesktop);
                  }}
                  title="Ficha del contacto y notas"
                >
                  <Info className="h-4 w-4" />
                  <span className="xl:hidden text-xs">Ficha</span>
                </Button>
              </div>
            </header>

            {/* Attention Banner */}
            {detail.needsAttention && (
              <div className="shrink-0 bg-rose-50 border-b border-rose-200 px-4 py-2 flex items-center justify-between gap-3 text-xs text-rose-800">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>
                    <strong>Necesita atención:</strong>{" "}
                    {detail.attentionReason || "Conversación derivada a una persona."}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-rose-700 hover:bg-rose-100"
                  onClick={() => patchConversation({ needsAttention: false })}
                >
                  Marcar atendida
                </Button>
              </div>
            )}

            {/* Messages Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {!loadingDetail && hasMoreMessages && (
                <div className="flex justify-center pb-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs bg-white"
                    disabled={loadingOlderMessages}
                    onClick={handleLoadOlderMessages}
                  >
                    {loadingOlderMessages ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Cargando historial...
                      </>
                    ) : (
                      "Cargar mensajes anteriores"
                    )}
                  </Button>
                </div>
              )}
              {loadingDetail ? (
                <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Cargando mensajes...
                </div>
              ) : (
                detail.messages.map((m) => {
                  if (m.isInternalNote) {
                    return (
                      <div key={m.id} className="flex justify-center">
                        <div className="max-w-lg w-full rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950 shadow-2xs space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-semibold text-amber-700">
                            <span className="inline-flex items-center gap-1">
                              <Lock className="h-3 w-3" />
                              Nota interna · {m.senderUser?.name || "Equipo"} (el cliente no la ve)
                            </span>
                            <span>{formatTimeES(m.createdAt)}</span>
                          </div>
                          <p className="whitespace-pre-wrap">{m.content}</p>
                        </div>
                      </div>
                    );
                  }

                  const isCustomer = m.senderType === "CUSTOMER";
                  const isAi = m.senderType === "AI";

                  return (
                    <div
                      key={m.id}
                      className={cn("flex", isCustomer ? "justify-start" : "justify-end")}
                    >
                      <div
                        className={cn(
                          "max-w-[82%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 text-sm shadow-2xs space-y-1",
                          isCustomer
                            ? "bg-white border border-slate-200 text-slate-900 rounded-tl-sm"
                            : isAi
                              ? "bg-indigo-600 text-white rounded-tr-sm"
                              : "bg-slate-800 text-white rounded-tr-sm"
                        )}
                      >
                        <div
                          className={cn(
                            "flex items-center justify-between gap-3 text-[10px] font-medium",
                            isCustomer
                              ? "text-slate-400"
                              : isAi
                                ? "text-indigo-200"
                                : "text-slate-300"
                          )}
                        >
                          <span className="inline-flex items-center gap-1">
                            {isCustomer ? (
                              detail.contact.name
                            ) : isAi ? (
                              <>
                                <Bot className="h-3 w-3" /> Asistente IA
                              </>
                            ) : (
                              m.senderUser?.name || "Empleado"
                            )}
                          </span>
                          <span>{formatTimeES(m.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[13px] leading-relaxed">
                          {m.content}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className={cn(
                "shrink-0 border-t border-slate-200 p-3 space-y-2 transition-colors",
                composerMode === "note" ? "bg-amber-50/60" : "bg-white"
              )}
            >
              <div className="flex items-center justify-between">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setComposerMode("reply")}
                    className={cn(
                      "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                      composerMode === "reply"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500"
                    )}
                  >
                    Responder por WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode("note")}
                    className={cn(
                      "px-2.5 py-1 rounded-md font-medium transition-colors inline-flex items-center gap-1 cursor-pointer",
                      composerMode === "note"
                        ? "bg-amber-200/80 text-amber-950 shadow-2xs"
                        : "text-slate-500"
                    )}
                  >
                    <Lock className="h-3 w-3" /> Nota interna
                  </button>
                </div>
                {composerMode === "reply" && detail.aiEnabled && (
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    Si respondes a mano, la IA se pausará en este chat
                  </span>
                )}
              </div>

              <div className="flex items-end gap-2">
                <Textarea
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={
                    composerMode === "note"
                      ? "Escribe una nota interna visible solo para el equipo..."
                      : "Escribe un mensaje para enviar por WhatsApp..."
                  }
                  className={cn(
                    "min-h-[44px] max-h-32 resize-none",
                    composerMode === "note" && "border-amber-300 bg-white"
                  )}
                />
                <Button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className={cn(
                    "shrink-0",
                    composerMode === "note" && "bg-amber-600 hover:bg-amber-700"
                  )}
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {composerMode === "note" ? "Guardar nota" : "Enviar"}
                  </span>
                </Button>
              </div>
            </form>
          </>
        )}
      </section>

      {/* COLUMN 3: Contact Sidebar (slide-over drawer on mobile/tablet, docked on xl) */}
      {detail && (
        <aside
          className={cn(
            "w-full xl:w-80 shrink-0 border-l border-slate-200 bg-white overflow-y-auto p-4 space-y-5",
            mobilePane === "info"
              ? "fixed inset-0 z-40 xl:static xl:z-auto block"
              : showInfoDesktop
                ? "hidden xl:block"
                : "hidden"
          )}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 xl:border-0 xl:pb-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Ficha del contacto
            </h2>
            <button
              type="button"
              onClick={() => setMobilePane("chat")}
              className="xl:hidden inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 min-h-9 text-xs font-semibold text-indigo-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver al chat
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-bold text-slate-900">{detail.contact.name}</div>
            <div className="text-xs text-slate-600 flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              {formatPhoneDisplay(detail.contact.phone)}
            </div>
            {detail.contact.email && (
              <div className="text-xs text-slate-600 flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                {detail.contact.email}
              </div>
            )}
            <div className="flex flex-wrap gap-1 pt-1">
              {safeJsonParse<string[]>(detail.contact.tagsJson, []).map((t) => (
                <Badge key={t} variant="secondary" className="text-[10px]">
                  {t}
                </Badge>
              ))}
            </div>
          </div>

          {/* Lead stage */}
          <div className="space-y-1.5 border-t border-slate-100 pt-4">
            <label className="text-xs font-semibold text-slate-700 block">
              Etapa como potencial
            </label>
            <select
              className="flex h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              value={detail.contact.leads[0]?.stage || "NEW"}
              onChange={(e) => handleChangeLeadStage(e.target.value as LeadStage)}
            >
              {LEAD_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Vehicles (only for WORKSHOP industry) */}
          {showVehicles && (
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Car className="h-3.5 w-3.5 text-indigo-500" />
                Vehículos ({detail.contact.vehicles.length})
              </div>
              {detail.contact.vehicles.length === 0 ? (
                <p className="text-xs text-slate-400">Sin vehículos registrados.</p>
              ) : (
                <div className="space-y-2">
                  {detail.contact.vehicles.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                    >
                      <div className="font-mono font-semibold text-slate-900">{v.plate}</div>
                      <div className="text-slate-600">
                        {v.brand} {v.model} {v.year ? `(${v.year})` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Upcoming Appointments */}
          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Próximas citas
              </span>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs px-2">
                <Link href={`/calendario?newFor=${detail.contact.id}`}>
                  <CalendarPlus className="h-3 w-3" />
                  Crear cita
                </Link>
              </Button>
            </div>
            {detail.contact.appointments.length === 0 ? (
              <p className="text-xs text-slate-400">No tiene citas próximas.</p>
            ) : (
              <div className="space-y-2">
                {detail.contact.appointments.map((a) => {
                  const st = APPOINTMENT_STATUS_MAP[a.status];
                  return (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-900 truncate">
                          {a.serviceName}
                        </span>
                        {a.origin === "AI" && (
                          <Badge variant="default" className="text-[9px] px-1 py-0">
                            IA
                          </Badge>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTimeES(a.startTime)}
                      </div>
                      {st && (
                        <span
                          className={cn(
                            "inline-block rounded-full border px-2 py-0 text-[10px] font-medium",
                            st.color
                          )}
                        >
                          {st.label}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
