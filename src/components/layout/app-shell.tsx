"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Kanban,
  CalendarDays,
  Bot,
  UserCog,
  Building2,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LifeBuoy,
  ArrowUpRight,
  Crown,
} from "lucide-react";
import { cn, getInitials } from "@/lib/utils";
import {
  BRAND_NAME,
  PARENT_BRAND,
  PARENT_BRAND_URL,
  ROLE_LABELS,
  type UserRole,
} from "@/lib/constants";
import type { SessionUser } from "@/lib/auth";
import { BotWtsLogo } from "@/components/brand/bot-wts-icon";

const PlansDialog = dynamic(
  () => import("@/components/plans/plans-modal").then((m) => m.PlansDialog),
  { ssr: false }
);

interface TrialInfo {
  plan: string;
  planExpiresAt: string | null;
  monthlyAiUsed: number;
  monthlyAiLimit: number;
}

interface AppShellProps {
  user: SessionUser;
  businessName: string;
  businessLogo?: string | null;
  unreadCount: number;
  attentionCount: number;
  trialInfo?: TrialInfo | null;
  children: React.ReactNode;
}

const MAIN_NAV = [
  { href: "/", label: "Panel", icon: LayoutDashboard },
  { href: "/bandeja", label: "Bandeja", icon: MessageSquare, hasBadge: true },
  { href: "/contactos", label: "Contactos", icon: Users },
  { href: "/potenciales", label: "Potenciales", icon: Kanban },
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
];

const ADMIN_NAV = [
  { href: "/asistente", label: "Asistente de IA", icon: Bot },
  { href: "/usuarios", label: "Usuarios", icon: UserCog },
  { href: "/negocio", label: "Negocio", icon: Building2 },
];

export function AppShell({
  user,
  businessName,
  businessLogo,
  unreadCount,
  attentionCount,
  trialInfo,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const hasWorkspace = Boolean(user.workspaceId);
  const showTrialBanner = Boolean(
    trialInfo && trialInfo.plan === "FREE" && trialInfo.planExpiresAt
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Brand */}
      <div className="flex h-14 items-center gap-2.5 px-4 border-b border-slate-100">
        {businessLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={businessLogo}
            alt={businessName}
            className="h-8 w-8 rounded-lg object-cover border border-slate-200"
          />
        ) : (
          <BotWtsLogo size={32} className="shadow-xs rounded-lg" />
        )}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold tracking-tight text-slate-900 truncate">
            {BRAND_NAME}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {hasWorkspace ? businessName : PARENT_BRAND}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDesktopCollapsed(true)}
          className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
          aria-label="Ocultar menú lateral"
          title="Ocultar menú"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          aria-label="Cerrar menú"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {user.role === "SUPER_ADMIN" && (
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#2563EB]">
              Plataforma SaaS
            </div>
            <Link
              href="/superadmin"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-all duration-150",
                isActive("/superadmin")
                  ? "bg-gradient-to-r from-blue-50/95 to-indigo-50/70 text-[#1A5FAD] font-semibold ring-1 ring-inset ring-blue-200/80 shadow-sm"
                  : "font-medium text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 hover:shadow-xs"
              )}
            >
              {isActive("/superadmin") && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-[#2563EB]" />
              )}
              <ShieldCheck
                className={cn(
                  "h-4 w-4 transition-colors",
                  isActive("/superadmin") ? "text-[#2563EB]" : "text-slate-400"
                )}
              />
              Super Admin
            </Link>
          </div>
        )}

        {hasWorkspace && (
          <>
            <div className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Operaciones
              </div>
              {MAIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                const totalBadge = item.hasBadge ? unreadCount + attentionCount : 0;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "relative flex items-center justify-between rounded-xl px-3 py-2 text-sm transition-all duration-150",
                      active
                        ? "bg-gradient-to-r from-blue-50/95 to-indigo-50/70 text-[#1A5FAD] font-semibold ring-1 ring-inset ring-blue-200/80 shadow-sm"
                        : "font-medium text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 hover:shadow-xs"
                    )}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-[#2563EB]" />
                    )}
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={cn(
                          "h-4 w-4 transition-colors",
                          active ? "text-[#2563EB]" : "text-slate-400"
                        )}
                      />
                      {item.label}
                    </span>
                    {totalBadge > 0 && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2563EB] px-1.5 text-[11px] font-semibold text-white shadow-xs">
                        {totalBadge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>

            {(user.role === "ADMIN" || user.role === "SUPER_ADMIN") && (
              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Administración
                </div>
                {ADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-all duration-150",
                        active
                          ? "bg-gradient-to-r from-blue-50/95 to-indigo-50/70 text-[#1A5FAD] font-semibold ring-1 ring-inset ring-blue-200/80 shadow-sm"
                          : "font-medium text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 hover:shadow-xs"
                      )}
                    >
                      {active && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-[#2563EB]" />
                      )}
                      <Icon
                        className={cn(
                          "h-4 w-4 transition-colors",
                          active ? "text-[#2563EB]" : "text-slate-400"
                        )}
                      />
                      {item.label}
                    </Link>
                  );
                })}
                <a
                  href={
                    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP_URL ||
                    "https://wa.me/584241765136?text=Hola%2C%20necesito%20ayuda%20con%20mi%20cuenta%20de%20BOT%20WTS"
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="group w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition-all duration-150 hover:text-emerald-700 hover:bg-emerald-50/70 hover:shadow-xs"
                >
                  <LifeBuoy className="h-4 w-4 text-emerald-600/80 group-hover:text-emerald-600 transition-colors shrink-0" />
                  <span className="truncate">Soporte</span>
                  <ArrowUpRight className="h-3 w-3 ml-auto text-slate-400 group-hover:text-emerald-600 transition-colors shrink-0" />
                </a>
              </div>
            )}
          </>
        )}
      </nav>

      {/* Footer / User */}
      <div className="border-t border-slate-100 p-3 space-y-2">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <Link
            href="/perfil"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0 flex-1 rounded-md hover:bg-slate-100/70 -mx-1 px-1 py-0.5 transition-colors"
            title="Mi perfil"
          >
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              style={{ backgroundColor: user.avatarColor || "#4f46e5" }}
            >
              {getInitials(user.name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {user.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {ROLE_LABELS[user.role as UserRole]} · Mi perfil
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <div className="px-2 text-[10px] text-slate-400">
          Micro-app de{" "}
          <a
            href={PARENT_BRAND_URL}
            target="_blank"
            rel="noreferrer"
            className="text-indigo-500 hover:underline"
          >
            {PARENT_BRAND}
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-slate-50">
      {/* Sidebar Desktop con transición suave al esconderse/mostrarse */}
      <aside
        className={cn(
          "hidden lg:block shrink-0 h-full overflow-hidden transition-[width] duration-300 ease-in-out",
          desktopCollapsed ? "w-0" : "w-60"
        )}
      >
        <div
          className={cn(
            "w-60 h-full transition-all duration-300 ease-in-out",
            desktopCollapsed ? "-translate-x-full opacity-0" : "translate-x-0 opacity-100"
          )}
        >
          {sidebarContent}
        </div>
      </aside>

      {/* Botón flotante para reabrir el menú en PC cuando NO hay banner superior */}
      {!showTrialBanner && (
        <button
          type="button"
          onClick={() => setDesktopCollapsed(false)}
          aria-label="Mostrar menú lateral"
          title="Mostrar menú"
          className={cn(
            "hidden lg:inline-flex fixed top-3 left-3 z-40 h-9 w-9 items-center justify-center rounded-lg border border-slate-200/90 bg-white/95 text-slate-600 shadow-sm backdrop-blur-xs hover:bg-slate-50 hover:text-slate-900 transition-all duration-300 ease-in-out cursor-pointer active:scale-95",
            desktopCollapsed
              ? "opacity-100 translate-x-0 pointer-events-auto"
              : "opacity-0 -translate-x-3 pointer-events-none"
          )}
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      )}

      {/* Drawer Móvil con suavizado al abrir y cerrar */}
      <div
        className={cn(
          "fixed inset-0 z-50 lg:hidden flex transition-opacity duration-300 ease-in-out",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
        />
        <div
          className={cn(
            "relative z-10 w-64 max-w-[80vw] h-full transition-transform duration-300 ease-in-out",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {sidebarContent}
        </div>
      </div>

      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        <header className="lg:hidden flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 active:bg-slate-200"
            aria-label="Abrir menú de navegación"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <BotWtsLogo size={26} />
            <span className="text-sm font-bold text-slate-900 truncate">{BRAND_NAME}</span>
          </div>
          <Link
            href="/perfil"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[11px] font-semibold text-white shrink-0"
            style={{ backgroundColor: user.avatarColor || "#4f46e5" }}
            aria-label="Mi perfil"
          >
            {getInitials(user.name)}
          </Link>
        </header>

        {/* Banner de Prueba Gratuita (plan FREE) */}
        {showTrialBanner && trialInfo?.planExpiresAt && (() => {
          const msLeft = new Date(trialInfo.planExpiresAt).getTime() - Date.now();
          const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
          const expired = msLeft <= 0;
          const remainingMsgs = Math.max(0, trialInfo.monthlyAiLimit - trialInfo.monthlyAiUsed);
          return (
            <div
              className={cn(
                "shrink-0 px-3 sm:px-4 py-2 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs",
                expired
                  ? "bg-rose-50 border-rose-200 text-rose-900"
                  : "bg-blue-50/80 border-blue-100 text-slate-900"
              )}
            >
              <div className="flex items-center gap-2 font-medium min-w-0">
                {desktopCollapsed && (
                  <button
                    type="button"
                    onClick={() => setDesktopCollapsed(false)}
                    aria-label="Mostrar menú lateral"
                    title="Mostrar menú"
                    className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-all duration-200 cursor-pointer shrink-0 active:scale-95"
                  >
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                  </button>
                )}
                {expired ? (
                  <span className="leading-snug">
                    Tu prueba gratuita de 7 días ha vencido — Activa tu plan para reactivar el asistente IA
                  </span>
                ) : (
                  <span className="leading-snug">
                    Prueba gratuita: te {daysLeft === 1 ? "queda 1 día" : `quedan ${daysLeft} días`} y{" "}
                    <strong>{remainingMsgs}</strong> mensajes IA
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPlansOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 min-h-9 sm:min-h-8 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-600 shadow-md shadow-emerald-600/20 ring-1 ring-emerald-400/30 transition-all duration-150 shrink-0 cursor-pointer w-full sm:w-auto"
              >
                <Crown className="h-3.5 w-3.5 shrink-0" />
                Activar Plan
              </button>
            </div>
          );
        })()}

        <main
          className={cn(
            "flex-1 min-h-0 overflow-y-auto overflow-x-hidden transition-[padding] duration-300 ease-in-out",
            desktopCollapsed && !showTrialBanner && "lg:pl-12"
          )}
        >
          {children}
        </main>
      </div>

      {plansOpen && (
        <PlansDialog
          open={plansOpen}
          onOpenChange={setPlansOpen}
          currentPlan={trialInfo?.plan}
          businessName={businessName}
          userEmail={user.email}
        />
      )}
    </div>
  );
}
