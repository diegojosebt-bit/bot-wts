export const DEFAULT_TIMEZONE = "America/Caracas";
export const DEFAULT_CURRENCY = "USD";

export const PRIMARY_AI_MODEL = "google/gemini-2.5-flash";
export const FALLBACK_AI_MODEL = "deepseek/deepseek-chat";
export const FIXED_AI_TEMPERATURE = 0.2;

/**
 * Resuelve el modelo principal de OpenRouter:
 * - Prioriza process.env.OPENROUTER_MODEL (con fallback a "google/gemini-2.5-flash").
 * - Ignora cualquier valor viejo de OpenAI (ej. "openai/gpt-4o-mini") almacenado en BD.
 */
export function resolvePrimaryAiModel(dbModel?: string | null): string {
  const envModel = process.env.OPENROUTER_MODEL?.trim();
  if (envModel && !envModel.toLowerCase().startsWith("openai/")) {
    return envModel;
  }
  const candidate = dbModel?.trim();
  if (candidate && !candidate.toLowerCase().startsWith("openai/")) {
    return candidate;
  }
  return PRIMARY_AI_MODEL;
}

/**
 * Construye la lista ordenada de modelos para enrutamiento automático de OpenRouter:
 * [primaryModel, "deepseek/deepseek-chat"].
 */
export function buildOpenRouterModelsList(dbModel?: string | null): string[] {
  const primary = resolvePrimaryAiModel(dbModel);
  return primary === FALLBACK_AI_MODEL ? [primary] : [primary, FALLBACK_AI_MODEL];
}

export const LATAM_TIMEZONES = [
  { id: "America/Caracas", label: "Venezuela (Caracas, UTC-4)" },
  { id: "America/Bogota", label: "Colombia (Bogotá, UTC-5)" },
  { id: "America/Mexico_City", label: "México (CDMX, UTC-6)" },
  { id: "America/Lima", label: "Perú (Lima, UTC-5)" },
  { id: "America/Santiago", label: "Chile (Santiago, UTC-4/-3)" },
  { id: "America/Argentina/Buenos_Aires", label: "Argentina (Buenos Aires, UTC-3)" },
  { id: "America/Santo_Domingo", label: "Rep. Dominicana (Santo Domingo, UTC-4)" },
  { id: "America/Panama", label: "Panamá (UTC-5)" },
  { id: "Europe/Madrid", label: "España (Madrid, UTC+1/+2)" },
] as const;

export const CURRENCIES = [
  { code: "USD", symbol: "$", label: "Dólar estadounidense (USD $)" },
  { code: "VES", symbol: "Bs.", label: "Bolívar venezolano (VES Bs.)" },
  { code: "COP", symbol: "$", label: "Peso colombiano (COP $)" },
  { code: "MXN", symbol: "$", label: "Peso mexicano (MXN $)" },
  { code: "PEN", symbol: "S/", label: "Sol peruano (PEN S/)" },
  { code: "CLP", symbol: "$", label: "Peso chileno (CLP $)" },
  { code: "ARS", symbol: "$", label: "Peso argentino (ARS $)" },
  { code: "EUR", symbol: "€", label: "Euro (EUR €)" },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

export const CURRENCY_MAP = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c])
) as Record<string, (typeof CURRENCIES)[number]>;

export function getCurrencySymbol(currency?: string | null): string {
  return CURRENCY_MAP[currency || DEFAULT_CURRENCY]?.symbol || "$";
}

export const BRAND_NAME = "BOT WTS";
export const PARENT_BRAND = "tuappideal.store";
export const PARENT_BRAND_URL = "https://tuappideal.store";
export const SUPPORT_WHATSAPP_URL =
  "https://wa.me/584241765136?text=Hola,%20necesito%20ayuda%20para%20conectar%20mi%20WhatsApp%20en%20BOT%20WTS";
export const ACTIVATE_PLAN_WHATSAPP_URL =
  "https://wa.me/584241765136?text=Hola,%20quiero%20activar%20mi%20plan%20de%20BOT%20WTS";

export const USER_ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  EMPLOYEE: "EMPLOYEE",
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Administrador",
  EMPLOYEE: "Empleado",
};

export const WORKSPACE_INDUSTRIES = [
  {
    id: "WORKSHOP",
    label: "Taller / Servicio automotriz",
    description: "Incluye gestión de vehículos, placas, puestos simultáneos y servicios mecánicos.",
    capacityLabel: "puestos / citas simultáneas",
  },
  {
    id: "CLINIC",
    label: "Clínica / Estética / Salud",
    description: "Agenda de pacientes, consultas, cabinas/salas y recordatorios por WhatsApp.",
    capacityLabel: "salas o profesionales simultáneos",
  },
  {
    id: "GENERAL",
    label: "Negocio de servicios general",
    description: "CRM de clientes, citas, presupuestos y atención automática por WhatsApp.",
    capacityLabel: "puestos / citas simultáneas",
  },
] as const;

export type WorkspaceIndustry = (typeof WORKSPACE_INDUSTRIES)[number]["id"];

export const INDUSTRY_MAP = Object.fromEntries(
  WORKSPACE_INDUSTRIES.map((i) => [i.id, i])
) as Record<WorkspaceIndustry, (typeof WORKSPACE_INDUSTRIES)[number]>;

export function industrySupportsVehicles(industry: string | null | undefined): boolean {
  return industry === "WORKSHOP";
}

export const PLAN_LIMITS = {
  FREE: {
    id: "FREE",
    label: "Prueba Gratis 7 días",
    priceUsd: 0,
    priceLabel: "$0",
    periodLabel: "7 días",
    popular: false,
    description: "Ideal para probar el CRM, la agenda y el asistente WhatsApp IA.",
    trialDays: 7,
    monthlyAiLimit: 25,
    maxCapacity: 2,
    maxUsers: 2,
    features: [
      "7 días de acceso completo",
      "25 respuestas IA de prueba",
      "Hasta 2 puestos simultáneos",
      "Hasta 2 usuarios en el equipo",
    ],
  },
  PRO: {
    id: "PRO",
    label: "Plan Negocio Pro",
    priceUsd: 25,
    priceLabel: "$25",
    periodLabel: "/ mes",
    popular: true,
    description: "Para negocios activos que atienden y agendan clientes todos los días.",
    trialDays: null,
    monthlyAiLimit: 1500,
    maxCapacity: 10,
    maxUsers: 8,
    features: [
      "1.500 respuestas IA al mes",
      "Hasta 10 puestos simultáneos",
      "Hasta 8 usuarios en el equipo",
      "Tasa BCV automática + recordatorios WhatsApp",
    ],
  },
  ENTERPRISE: {
    id: "ENTERPRISE",
    label: "Plan Empresa",
    priceUsd: 45,
    priceLabel: "$45",
    periodLabel: "/ mes",
    popular: false,
    description: "Para equipos grandes con alto volumen de mensajes y citas diarias.",
    trialDays: null,
    monthlyAiLimit: 5000,
    maxCapacity: 30,
    maxUsers: 25,
    features: [
      "5.000 respuestas IA al mes",
      "Hasta 30 puestos simultáneos",
      "Hasta 25 usuarios en el equipo",
      "Soporte prioritario y tasa BCV automática",
    ],
  },
} as const;

export type WorkspacePlan = keyof typeof PLAN_LIMITS;

export const WORKSPACE_PLANS = [
  {
    id: "FREE" as const,
    label: PLAN_LIMITS.FREE.label,
    priceLabel: PLAN_LIMITS.FREE.priceLabel,
    defaultLimit: PLAN_LIMITS.FREE.monthlyAiLimit,
  },
  {
    id: "PRO" as const,
    label: PLAN_LIMITS.PRO.label,
    priceLabel: `${PLAN_LIMITS.PRO.priceLabel}/mes`,
    defaultLimit: PLAN_LIMITS.PRO.monthlyAiLimit,
  },
  {
    id: "ENTERPRISE" as const,
    label: PLAN_LIMITS.ENTERPRISE.label,
    priceLabel: `${PLAN_LIMITS.ENTERPRISE.priceLabel}/mes`,
    defaultLimit: PLAN_LIMITS.ENTERPRISE.monthlyAiLimit,
  },
] as const;

export function getPlanLimits(plan?: string | null) {
  if (plan === "PRO") return PLAN_LIMITS.PRO;
  if (plan === "ENTERPRISE") return PLAN_LIMITS.ENTERPRISE;
  return PLAN_LIMITS.FREE;
}

export function buildPlanRequestWhatsAppUrl(params: {
  planLabel: string;
  businessName?: string | null;
  userEmail?: string | null;
}): string {
  const parts = [
    `Hola, quiero solicitar el *${params.planLabel}* de BOT WTS.`,
  ];
  if (params.businessName) parts.push(`Negocio: ${params.businessName}`);
  if (params.userEmail) parts.push(`Correo: ${params.userEmail}`);
  return `https://wa.me/584241765136?text=${encodeURIComponent(parts.join("\n"))}`;
}

export const LEAD_STAGES = [
  { id: "NEW", label: "Nuevo", color: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400" },
  { id: "IN_CONVERSATION", label: "En conversación", color: "bg-indigo-50 text-indigo-700 border-indigo-200", dot: "bg-indigo-500" },
  { id: "QUOTE_SENT", label: "Presupuesto enviado", color: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500" },
  { id: "APPOINTMENT_SCHEDULED", label: "Cita agendada", color: "bg-violet-50 text-violet-700 border-violet-200", dot: "bg-violet-500" },
  { id: "WON", label: "Ganado", color: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  { id: "LOST", label: "Perdido", color: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
] as const;

export type LeadStage = (typeof LEAD_STAGES)[number]["id"];

export const LEAD_STAGE_MAP = Object.fromEntries(
  LEAD_STAGES.map((s) => [s.id, s])
) as Record<LeadStage, (typeof LEAD_STAGES)[number]>;

export const APPOINTMENT_STATUSES = [
  { id: "PENDING", label: "Pendiente", color: "bg-amber-50 text-amber-700 border-amber-200" },
  { id: "CONFIRMED", label: "Confirmada", color: "bg-blue-50 text-blue-700 border-blue-200" },
  { id: "IN_WORKSHOP", label: "En proceso", color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { id: "READY_FOR_PICKUP", label: "Listo para retirar", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { id: "DELIVERED", label: "Completado", color: "bg-slate-100 text-slate-600 border-slate-200" },
  { id: "NO_SHOW", label: "No se presentó", color: "bg-orange-50 text-orange-700 border-orange-200" },
  { id: "CANCELLED", label: "Cancelada", color: "bg-rose-50 text-rose-700 border-rose-200" },
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]["id"];

export const APPOINTMENT_STATUS_MAP = Object.fromEntries(
  APPOINTMENT_STATUSES.map((s) => [s.id, s])
) as Record<AppointmentStatus, (typeof APPOINTMENT_STATUSES)[number]>;

export const DAYS_OF_WEEK = [
  { dayOfWeek: 1, label: "Lunes", short: "Lun" },
  { dayOfWeek: 2, label: "Martes", short: "Mar" },
  { dayOfWeek: 3, label: "Miércoles", short: "Mié" },
  { dayOfWeek: 4, label: "Jueves", short: "Jue" },
  { dayOfWeek: 5, label: "Viernes", short: "Vie" },
  { dayOfWeek: 6, label: "Sábado", short: "Sáb" },
  { dayOfWeek: 0, label: "Domingo", short: "Dom" },
] as const;
