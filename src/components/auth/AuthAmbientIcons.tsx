"use client";

import type { CSSProperties } from "react";
import {
  MessageCircle,
  Bot,
  Sparkles,
  CalendarCheck,
  QrCode,
  Users,
  ShoppingBag,
  Store,
  Bell,
  Zap,
  Send,
  Smartphone,
  Clock,
  CheckCircle2,
  BarChart3,
  FileText,
  Tag,
  ShieldCheck,
  Package,
  Wallet,
  CreditCard,
  Building2,
  TrendingUp,
  Layers,
  type LucideIcon,
} from "lucide-react";

interface AmbientNode {
  Icon: LucideIcon;
  top: string;
  left: string;
  size: number;
  opacity: number;
  rot: number;
  dx1: number;
  dy1: number;
  dx2: number;
  dy2: number;
  duration: number;
  delay: number;
  hideOnMobile?: boolean;
}

const AMBIENT_NODES: AmbientNode[] = [
  // Franja 1 — Superior
  { Icon: MessageCircle, top: "6%", left: "7%", size: 26, opacity: 0.1, rot: -10, dx1: 8, dy1: -10, dx2: -7, dy2: 8, duration: 15, delay: 0 },
  { Icon: Bot, top: "8%", left: "26%", size: 22, opacity: 0.08, rot: 8, dx1: -7, dy1: -8, dx2: 8, dy2: 7, duration: 18, delay: -3, hideOnMobile: true },
  { Icon: Sparkles, top: "5%", left: "48%", size: 20, opacity: 0.09, rot: -5, dx1: 6, dy1: 9, dx2: -6, dy2: -8, duration: 16, delay: -6 },
  { Icon: CalendarCheck, top: "9%", left: "70%", size: 24, opacity: 0.08, rot: 12, dx1: -9, dy1: -7, dx2: 7, dy2: 9, duration: 19, delay: -2, hideOnMobile: true },
  { Icon: QrCode, top: "6%", left: "88%", size: 28, opacity: 0.11, rot: -8, dx1: -8, dy1: 10, dx2: 9, dy2: -7, duration: 17, delay: -5 },

  // Franja 2 — Media-alta
  { Icon: Users, top: "23%", left: "12%", size: 22, opacity: 0.09, rot: 6, dx1: 9, dy1: -8, dx2: -8, dy2: 6, duration: 20, delay: -4 },
  { Icon: ShoppingBag, top: "21%", left: "32%", size: 19, opacity: 0.07, rot: -12, dx1: -6, dy1: 8, dx2: 7, dy2: -9, duration: 17, delay: -8, hideOnMobile: true },
  { Icon: Store, top: "24%", left: "66%", size: 21, opacity: 0.07, rot: 9, dx1: 7, dy1: -9, dx2: -6, dy2: 7, duration: 21, delay: -1, hideOnMobile: true },
  { Icon: Bell, top: "22%", left: "86%", size: 24, opacity: 0.1, rot: -6, dx1: -10, dy1: -6, dx2: 8, dy2: 9, duration: 16, delay: -7 },

  // Franja 3 — Bordes laterales
  { Icon: Zap, top: "43%", left: "4%", size: 30, opacity: 0.11, rot: -14, dx1: 10, dy1: -11, dx2: -8, dy2: 9, duration: 18, delay: -2 },
  { Icon: Send, top: "46%", left: "19%", size: 20, opacity: 0.07, rot: 11, dx1: -7, dy1: 7, dx2: 6, dy2: -8, duration: 22, delay: -9, hideOnMobile: true },
  { Icon: Smartphone, top: "44%", left: "80%", size: 22, opacity: 0.08, rot: -9, dx1: 8, dy1: 8, dx2: -9, dy2: -7, duration: 19, delay: -5, hideOnMobile: true },
  { Icon: Clock, top: "42%", left: "92%", size: 28, opacity: 0.1, rot: 10, dx1: -9, dy1: -10, dx2: 8, dy2: 8, duration: 17, delay: -3 },

  // Franja 4 — Media-baja
  { Icon: CheckCircle2, top: "64%", left: "8%", size: 24, opacity: 0.1, rot: 7, dx1: 8, dy1: 9, dx2: -7, dy2: -10, duration: 16, delay: -6 },
  { Icon: BarChart3, top: "66%", left: "24%", size: 22, opacity: 0.08, rot: -8, dx1: -8, dy1: -7, dx2: 9, dy2: 6, duration: 20, delay: -1, hideOnMobile: true },
  { Icon: FileText, top: "68%", left: "46%", size: 18, opacity: 0.07, rot: 5, dx1: 6, dy1: -8, dx2: -7, dy2: 7, duration: 23, delay: -10, hideOnMobile: true },
  { Icon: Tag, top: "65%", left: "73%", size: 21, opacity: 0.08, rot: -11, dx1: -7, dy1: 9, dx2: 8, dy2: -6, duration: 18, delay: -4, hideOnMobile: true },
  { Icon: ShieldCheck, top: "63%", left: "89%", size: 26, opacity: 0.11, rot: 9, dx1: -10, dy1: -8, dx2: 7, dy2: 9, duration: 15, delay: -8 },

  // Franja 5 — Inferior bañada por el resplandor
  { Icon: Package, top: "82%", left: "6%", size: 28, opacity: 0.12, rot: -7, dx1: 9, dy1: -11, dx2: -8, dy2: 8, duration: 17, delay: -3 },
  { Icon: Wallet, top: "86%", left: "21%", size: 24, opacity: 0.11, rot: 10, dx1: -8, dy1: -9, dx2: 9, dy2: 7, duration: 19, delay: -7 },
  { Icon: CreditCard, top: "88%", left: "38%", size: 26, opacity: 0.1, rot: -6, dx1: 7, dy1: -10, dx2: -8, dy2: 9, duration: 21, delay: -2, hideOnMobile: true },
  { Icon: Building2, top: "87%", left: "58%", size: 25, opacity: 0.1, rot: 8, dx1: -9, dy1: -8, dx2: 8, dy2: 8, duration: 18, delay: -5, hideOnMobile: true },
  { Icon: TrendingUp, top: "84%", left: "76%", size: 32, opacity: 0.12, rot: -9, dx1: 8, dy1: -12, dx2: -7, dy2: 7, duration: 16, delay: -9 },
  { Icon: Layers, top: "81%", left: "91%", size: 26, opacity: 0.11, rot: 12, dx1: -9, dy1: -10, dx2: 8, dy2: 9, duration: 20, delay: -4 },
];

export function AuthAmbientIcons({ accentHex = "#3B4DF8" }: { accentHex?: string }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
      data-accent={accentHex}
    >
      {AMBIENT_NODES.map((node, idx) => {
        const { Icon } = node;
        const style = {
          top: node.top,
          left: node.left,
          opacity: node.opacity,
          boxShadow: "0 0 28px rgba(59, 77, 248, 0.16)",
          animation: `authIconDrift ${node.duration}s ease-in-out ${node.delay}s infinite`,
          "--icon-rot": `${node.rot}deg`,
          "--dx1": `${node.dx1}px`,
          "--dy1": `${node.dy1}px`,
          "--dx2": `${node.dx2}px`,
          "--dy2": `${node.dy2}px`,
        } as CSSProperties;

        return (
          <div
            key={idx}
            style={style}
            className={`auth-ambient-icon absolute rounded-2xl border border-white/[0.06] bg-white/[0.025] p-2.5 sm:p-3 backdrop-blur-[1px]${
              node.hideOnMobile ? " hidden sm:flex" : " flex"
            } items-center justify-center`}
          >
            <Icon
              size={node.size}
              strokeWidth={1.5}
              color="#FFFFFF"
              className="shrink-0"
            />
          </div>
        );
      })}
    </div>
  );
}
