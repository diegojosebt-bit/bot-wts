import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, getCurrencySymbol } from "./constants";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(
  value: number | null | undefined,
  currency: string = DEFAULT_CURRENCY
): string {
  if (value === null || value === undefined) return "A valorar";
  const symbol = getCurrencySymbol(currency);
  const formatted = new Intl.NumberFormat("es-419", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);

  if (currency === "EUR") return `${formatted} €`;
  return `${symbol}${formatted}`;
}

export function formatDateES(
  date: Date | string,
  options?: Intl.DateTimeFormatOptions,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("es-419", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...options,
  }).format(d);
}

export function formatTimeES(
  date: Date | string,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("es-419", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatDateTimeES(
  date: Date | string,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("es-419", {
    timeZone: timezone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatRelativeTimeES(
  date: Date | string,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Ahora";
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Hace ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD === 1) return "Ayer";
  if (diffD < 7) return `Hace ${diffD} días`;
  return formatDateES(d, { day: "2-digit", month: "short" }, timezone);
}

/**
 * Normaliza teléfonos al formato E.164 sin '+' (ideal para WhatsApp Cloud API).
 * Soporta números locales venezolanos (0412, 0414, 0424, 0416, 0426, 0212 -> 58...)
 * y números internacionales de LATAM / EE. UU. / España (+58, +57, +52, +51, +56, +54, +1, +34).
 */
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  // Venezuela local de 11 dígitos (ej. 04121234567, 04241234567, 02121234567 -> 584121234567)
  if (
    digits.length === 11 &&
    /^(0412|0414|0424|0416|0426|0212)/.test(digits)
  ) {
    return `58${digits.slice(1)}`;
  }

  // Venezuela sin 0 inicial de 10 dígitos (ej. 4121234567 -> 584121234567)
  if (
    digits.length === 10 &&
    /^(412|414|424|416|426|212)/.test(digits)
  ) {
    return `58${digits}`;
  }

  // España local de 9 dígitos (6/7/8/9...)
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    return `34${digits}`;
  }

  return digits;
}

export function formatPhoneDisplay(phone: string): string {
  const clean = phone.replace(/\D/g, "");
  // Venezuela: +58 412-1234567
  if (clean.startsWith("58") && clean.length === 12) {
    return `+58 ${clean.slice(2, 5)}-${clean.slice(5)}`;
  }
  // Colombia: +57 300 123 4567
  if (clean.startsWith("57") && clean.length === 12) {
    return `+57 ${clean.slice(2, 5)} ${clean.slice(5, 8)} ${clean.slice(8)}`;
  }
  // México: +52 55 1234 5678
  if (clean.startsWith("52") && clean.length === 12) {
    return `+52 ${clean.slice(2, 4)} ${clean.slice(4, 8)} ${clean.slice(8)}`;
  }
  // Perú: +51 999 123 456
  if (clean.startsWith("51") && clean.length === 11) {
    return `+51 ${clean.slice(2, 5)} ${clean.slice(5, 8)} ${clean.slice(8)}`;
  }
  // Chile: +56 9 1234 5678
  if (clean.startsWith("56") && clean.length === 11) {
    return `+56 ${clean.slice(2, 3)} ${clean.slice(3, 7)} ${clean.slice(7)}`;
  }
  // España: +34 600 123 456
  if (clean.startsWith("34") && clean.length === 11) {
    return `+34 ${clean.slice(2, 5)} ${clean.slice(5, 8)} ${clean.slice(8)}`;
  }
  return phone.startsWith("+") ? phone : `+${clean}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function safeJsonParse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback;
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

export function getZonedDateKey(
  date: Date = new Date(),
  timezone: string = DEFAULT_TIMEZONE
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}
