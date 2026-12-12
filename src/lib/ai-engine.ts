import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import { prisma } from "./prisma";
import { sendWorkspaceWhatsAppText } from "./whatsapp/cloud-api";
import { buildZonedDate, checkSlotAvailability, getAvailableSlotsForDate } from "./availability";
import { recordAiUsage, refundAiQuota, reserveAiQuota } from "./ai-quota";
import {
  formatBsAmount,
  formatRateNumber,
  getEffectiveExchangeRate,
} from "./exchange-rate";
import {
  APPOINTMENT_STATUS_MAP,
  DAYS_OF_WEEK,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  FIXED_AI_TEMPERATURE,
  buildOpenRouterModelsList,
  getCurrencySymbol,
  industrySupportsVehicles,
  type AppointmentStatus,
} from "./constants";
import { formatDateTimeES, getZonedDateKey, safeJsonParse } from "./utils";

const MAX_TOOL_CALLS_PER_TURN = 5;
export const MAX_CONTEXT_MESSAGES = 10;
export const MAX_MESSAGE_CHARS_FOR_AI = 800;
export const INLINE_PRODUCTS_THRESHOLD = 25;
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

/**
 * Recorta mensajes excesivamente largos antes de enviarlos a OpenRouter
 * para controlar el consumo de tokens por turno.
 */
export function truncateForAiContext(
  text: string,
  maxChars: number = MAX_MESSAGE_CHARS_FOR_AI
): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars).trimEnd()}... [truncado]`;
}

interface OpenRouterCompletionResponse {
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  choices?: Array<{
    message?: {
      role?: "assistant";
      content?: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: {
          name: string;
          arguments: string;
        };
      }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number | string;
  };
}

async function logAiError(
  workspaceId: string,
  errorType: string,
  message: string,
  conversationId?: string,
  details?: string
) {
  try {
    await prisma.aiErrorLog.create({
      data: {
        workspaceId,
        conversationId: conversationId ?? null,
        errorType,
        message: message.slice(0, 500),
        details: details?.slice(0, 2000) ?? null,
      },
    });
  } catch (err) {
    console.error("[BOT WTS AI] Error guardando AiErrorLog:", err);
  }
}

export function getAiToolsForIndustry(
  industry: string,
  options?: { enableProductSearch?: boolean }
): ChatCompletionTool[] {
  const hasVehicles = industrySupportsVehicles(industry);

  const baseTools: ChatCompletionTool[] = [
    {
      type: "function",
      function: {
        name: "consultar_servicios",
        description:
          "Consulta el catálogo activo de servicios del negocio, su duración, precio 'desde' y si requiere valoración previa.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "consultar_disponibilidad",
        description:
          "Consulta los huecos horarios disponibles para una fecha concreta respetando horario, festivos y capacidad simultánea.",
        parameters: {
          type: "object",
          properties: {
            fecha: { type: "string", description: "Fecha en formato YYYY-MM-DD" },
            duracion_minutos: { type: "number", description: "Duración estimada en minutos (por defecto 60)" },
          },
          required: ["fecha"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "crear_cita",
        description: "Crea una cita confirmada en el calendario del negocio para el cliente actual.",
        parameters: {
          type: "object",
          properties: {
            fecha: { type: "string", description: "Fecha YYYY-MM-DD" },
            hora: { type: "string", description: "Hora de inicio HH:MM en formato 24h" },
            servicio_nombre: { type: "string", description: "Nombre del servicio solicitado" },
            servicio_id: { type: "string", description: "ID del servicio si se conoce" },
            ...(hasVehicles
              ? { placa: { type: "string", description: "Placa del vehículo si el cliente la dio" } }
              : {}),
            notas: { type: "string", description: "Notas relevantes del cliente" },
          },
          required: ["fecha", "hora", "servicio_nombre"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "modificar_o_cancelar_cita",
        description: "Cambia la fecha/hora o cancela una cita existente del cliente.",
        parameters: {
          type: "object",
          properties: {
            cita_id: { type: "string", description: "ID de la cita del cliente" },
            accion: { type: "string", enum: ["MODIFICAR", "CANCELAR"] },
            nueva_fecha: { type: "string", description: "Nueva fecha YYYY-MM-DD (solo si accion=MODIFICAR)" },
            nueva_hora: { type: "string", description: "Nueva hora HH:MM (solo si accion=MODIFICAR)" },
          },
          required: ["cita_id", "accion"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "consultar_estado_cita",
        description: "Consulta el estado actual de las citas o servicios recientes del cliente.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "guardar_datos_contacto",
        description: hasVehicles
          ? "Guarda o actualiza el nombre/email del cliente y/o registra un vehículo (placa, marca, modelo, año, kilómetros)."
          : "Guarda o actualiza el nombre y correo electrónico del cliente.",
        parameters: {
          type: "object",
          properties: {
            nombre: { type: "string" },
            email: { type: "string" },
            ...(hasVehicles
              ? {
                  placa: { type: "string" },
                  marca: { type: "string" },
                  modelo: { type: "string" },
                  anio: { type: "number" },
                  kilometros: { type: "number" },
                }
              : {}),
          },
        },
      },
    },
    {
      type: "function",
      function: {
        name: "derivar_a_persona",
        description:
          "Deriva la conversación a un empleado humano, apaga la IA en este chat y marca la conversación como 'Necesita atención'. Úsala ante urgencias, quejas o peticiones de hablar con una persona.",
        parameters: {
          type: "object",
          properties: {
            motivo: { type: "string", description: "Motivo breve de la derivación para el equipo" },
          },
          required: ["motivo"],
        },
      },
    },
    ...(options?.enableProductSearch
      ? [
          {
            type: "function" as const,
            function: {
              name: "buscar_producto",
              description:
                "Busca productos activos en el inventario del negocio por palabra clave, modelo, SKU o categoría para consultar precios, oferta, mayor, stock y enlace directo.",
              parameters: {
                type: "object",
                properties: {
                  query: {
                    type: "string",
                    description: "Palabra clave, nombre, modelo o SKU del producto buscado",
                  },
                  categoria: {
                    type: "string",
                    description: "Categoría opcional para acotar la búsqueda",
                  },
                },
                required: ["query"],
              },
            },
          },
        ]
      : []),
  ];

  return baseTools;
}

export function buildNext14DaysReference(
  timezone: string = DEFAULT_TIMEZONE,
  baseDate: Date = new Date()
): { todayLabel: string; calendarLines: string } {
  const todayLabel = new Intl.DateTimeFormat("es-419", {
    timeZone: timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(baseDate);

  const lines: string[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(baseDate.getTime() + i * 24 * 60 * 60 * 1000);
    const iso = getZonedDateKey(d, timezone);
    const nice = new Intl.DateTimeFormat("es-419", {
      timeZone: timezone,
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(d);
    const prefix = i === 0 ? "Hoy" : i === 1 ? "Mañana" : "";
    const capitalized = nice.charAt(0).toUpperCase() + nice.slice(1);
    lines.push(prefix ? `- ${prefix} (${capitalized}): ${iso}` : `- ${capitalized}: ${iso}`);
  }

  return { todayLabel, calendarLines: lines.join("\n") };
}

export async function buildSystemPrompt(
  workspaceId: string,
  contactId?: string
): Promise<{
  prompt: string;
  industry: string;
  configuredModel: string | null;
  enableProductSearch: boolean;
}> {
  const [workspace, aiConfig, business, services, schedules, holidays, activeProductCount, contact] =
    await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId } }),
      prisma.aiConfig.findUnique({ where: { workspaceId } }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
      prisma.service.findMany({
        where: { workspaceId, active: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.workshopSchedule.findMany({
        where: { workspaceId },
        orderBy: { dayOfWeek: "asc" },
      }),
      prisma.workshopHoliday.findMany({
        where: { workspaceId },
        orderBy: { date: "asc" },
      }),
      prisma.product.count({
        where: { workspaceId, isActive: true },
      }),
      contactId
        ? prisma.contact.findFirst({
            where: { id: contactId, workspaceId },
            include: {
              vehicles: true,
              appointments: {
                where: { startTime: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
                include: { vehicle: true },
                orderBy: { startTime: "asc" },
                take: 5,
              },
            },
          })
        : null,
    ]);

  const industry = workspace?.industry || "GENERAL";
  const hasVehicles = industrySupportsVehicles(industry);
  const timezone = business?.timezone || DEFAULT_TIMEZONE;
  const currency = business?.currency || DEFAULT_CURRENCY;
  const currencySymbol = getCurrencySymbol(currency);
  const effectiveRate = await getEffectiveExchangeRate(business);

  const enableProductSearch = activeProductCount > INLINE_PRODUCTS_THRESHOLD;
  let productsSection = "";

  if (activeProductCount > 0 && !enableProductSearch) {
    const inlineProducts = await prisma.product.findMany({
      where: { workspaceId, isActive: true },
      orderBy: { createdAt: "desc" },
      take: INLINE_PRODUCTS_THRESHOLD,
    });
    const productLines = inlineProducts.map((p) => {
      const cat = p.category ? `[${p.category}] ` : "";
      const effectiveUsd =
        p.offerPriceUsd !== null && p.offerPriceUsd < p.priceUsd ? p.offerPriceUsd : p.priceUsd;
      const priceParts = [`$${p.priceUsd}`];
      if (p.offerPriceUsd !== null) priceParts.push(`Oferta: $${p.offerPriceUsd}`);
      if (p.wholesalePriceUsd !== null) priceParts.push(`Mayor: $${p.wholesalePriceUsd}`);
      if (effectiveRate) {
        priceParts.push(`≈ ${formatBsAmount(effectiveUsd, effectiveRate.rate)}`);
      }
      const stockLabel =
        p.stockQty === null
          ? "Disponible"
          : p.stockQty === 0
            ? "AGOTADO"
            : `Stock: ${p.stockQty} uds`;
      const urlPart = p.productUrl ? ` | Link: ${p.productUrl}` : "";
      const descPart = p.description ? ` — ${p.description.slice(0, 120)}` : "";
      return `- ${cat}${p.name} | ${priceParts.join(" · ")} | ${stockLabel}${urlPart}${descPart}`;
    });
    productsSection = `\n\nPRODUCTOS EN CATÁLOGO (${inlineProducts.length} activos):\n${productLines.join("\n")}`;
  } else if (enableProductSearch) {
    const categoryRows = await prisma.product.findMany({
      where: { workspaceId, isActive: true, category: { not: null } },
      distinct: ["category"],
      select: { category: true },
      take: 40,
    });
    const categories = categoryRows
      .map((r) => r.category?.trim())
      .filter((c): c is string => Boolean(c));
    productsSection = `\n\nPRODUCTOS EN CATÁLOGO (${activeProductCount} productos activos):\nCategorías disponibles: ${
      categories.length > 0 ? categories.join(", ") : "Catálogo general"
    }.\nUsa siempre la herramienta \`buscar_producto\` para consultar precios exactos, stock y enlaces directos cuando el cliente pregunte por un producto.`;
  }

  const now = new Date();
  const { todayLabel, calendarLines } = buildNext14DaysReference(timezone, now);
  const nowTimeOnly = new Intl.DateTimeFormat("es-419", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);

  const servicesBlock = services
    .map((s) => {
      if (s.requiresAssessment) {
        return `- [${s.id}] ${s.name} (${s.durationMinutes} min, requiere valoración previa — no dar precio cerrado): ${s.description}`;
      }
      if (s.priceFrom === null) {
        return `- [${s.id}] ${s.name} (${s.durationMinutes} min, precio a valorar): ${s.description}`;
      }
      const bsPart = effectiveRate
        ? ` / ${formatBsAmount(s.priceFrom, effectiveRate.rate)}`
        : "";
      return `- [${s.id}] ${s.name} (${s.durationMinutes} min, desde ${currencySymbol}${s.priceFrom} (${currency})${bsPart}): ${s.description}`;
    })
    .join("\n");

  const scheduleBlock = DAYS_OF_WEEK.map((d) => {
    const s = schedules.find((x) => x.dayOfWeek === d.dayOfWeek);
    if (!s || !s.isOpen) return `- ${d.label}: Cerrado`;
    return s.afternoonStart && s.afternoonEnd
      ? `- ${d.label}: ${s.morningStart}-${s.morningEnd} y ${s.afternoonStart}-${s.afternoonEnd}`
      : `- ${d.label}: ${s.morningStart}-${s.morningEnd}`;
  }).join("\n");

  const holidaysBlock =
    holidays.length > 0
      ? holidays.map((h) => `- ${h.date}: ${h.name}`).join("\n")
      : "Ninguno próximo";

  const faqs = safeJsonParse<Array<{ question: string; answer: string }>>(aiConfig?.faqsJson, []);
  const faqsBlock =
    faqs.length > 0
      ? faqs.map((f) => `P: ${f.question}\nR: ${f.answer}`).join("\n\n")
      : "Sin preguntas frecuentes adicionales.";

  const contactLines = contact
    ? [
        `Nombre: ${contact.name}`,
        `Teléfono: ${contact.phone}`,
        ...(hasVehicles
          ? [
              `Vehículos: ${
                contact.vehicles.length > 0
                  ? contact.vehicles.map((v) => `${v.brand} ${v.model} (${v.plate})`).join(", ")
                  : "Ninguno registrado aún"
              }`,
            ]
          : []),
        `Próximas citas: ${
          contact.appointments.length > 0
            ? contact.appointments
                .map(
                  (a) =>
                    `[ID:${a.id}] ${a.serviceName} el ${formatDateTimeES(a.startTime)} (${APPOINTMENT_STATUS_MAP[a.status as AppointmentStatus]?.label || a.status})`
                )
                .join("; ")
            : "Ninguna"
        }`,
      ].join("\n")
    : "Cliente de prueba en simulador (sin ficha real guardada).";

  const assistantName = aiConfig?.assistantName || "Lucía";
  const businessName = business?.name || workspace?.name || "Nuestro negocio";
  const businessPhone = business?.phone || workspace?.ownerPhone || "";

  const prompt = `${aiConfig?.systemPrompt || ""}

IDENTIDAD Y TONO:
- Nombre del asistente: ${assistantName}
- Negocio: ${businessName}
- Dirección: ${business?.address || "No especificada"}
- Teléfono de contacto: ${businessPhone || "No especificado"}
- Tono: ${aiConfig?.tone || "Cercano, profesional y claro en español natural latinoamericano"}

REGLAS OBLIGATORIAS (NUNCA ROMPER):
1. En tu primer mensaje de la conversación preséntate brevemente como "${assistantName}, asistente virtual de ${businessName}".
2. NUNCA inventes precios. Si un servicio no tiene precio o requiere valoración previa, explica que requiere valoración presencial y ofrece una cita. Usa siempre la moneda del negocio (${currency} / ${currencySymbol}).
3. No des diagnósticos técnicos ni médicos como definitivos sin revisión presencial.
4. Ante cualquier URGENCIA o solicitud explícita de hablar con una persona, llama inmediatamente a \`derivar_a_persona\`${businessPhone ? ` y facilita el teléfono ${businessPhone}` : ""}.
5. Escribe mensajes cortos, naturales y claros (estilo WhatsApp, en español natural latinoamericano).
6. Antes de confirmar una cita con \`crear_cita\`, comprueba siempre huecos reales con \`consultar_disponibilidad\`.
7. Si el cliente dice 'el 10', 'el 10 de este mes', 'mañana' o 'el viernes', deduce automáticamente el mes y el año actual usando la fecha de referencia de hoy y el calendario de los próximos 14 días. NUNCA le preguntes al cliente en qué mes ni en qué año estamos si ya dijo un día del mes.${
    effectiveRate
      ? `\n8. TASA DE CAMBIO ACTIVA: 1 USD = ${formatRateNumber(effectiveRate.rate)} Bs. (${effectiveRate.source}). Los precios base están en dólares ($), pero este negocio trabaja con tasa de cambio activa (1 USD = ${formatRateNumber(effectiveRate.rate)} Bs.). Si el cliente pregunta precios en bolívares, en soberanos o pide el monto para Pago Móvil/transferencia, dale el monto exacto en Bs. usando los precios calculados de los servicios. Si pregunta en general, dale el precio en dólares y su equivalente en Bs.`
      : ""
  }${
    activeProductCount > 0
      ? `\n9. REGLAS DE PRODUCTOS E INVENTARIO: Al responder sobre productos, indica siempre el precio vigente (destacando el precio de oferta si existe y mencionando el precio al mayor únicamente si el cliente pregunta por compras al mayor o por cantidad). Confirma la disponibilidad real: si \`stockQty === 0\` (AGOTADO), indícalo con claridad y ofrece alternativas disponibles de la misma categoría. Si el producto tiene \`productUrl\`, comparte el enlace directo de compra.`
      : ""
  }

INSTRUCCIONES DEL ADMINISTRADOR:
${aiConfig?.instructions || "Sin instrucciones adicionales."}

FECHA Y HORA ACTUAL (${timezone}):
Hoy es ${todayLabel}, hora actual ${nowTimeOnly}.

CALENDARIO DE REFERENCIA (PRÓXIMOS 14 DÍAS):
${calendarLines}

SERVICIOS:
${servicesBlock || "Sin servicios cargados todavía."}${productsSection}

HORARIO (Capacidad: ${business?.maxConcurrentAppointments ?? 2} citas simultáneas):
${scheduleBlock}

FESTIVOS:
${holidaysBlock}

MENSAJE FUERA DE HORARIO:
${aiConfig?.outOfHoursMessage || ""}

CONOCIMIENTO DEL NEGOCIO:
${aiConfig?.knowledgeBase || ""}

PREGUNTAS FRECUENTES:
${faqsBlock}

DATOS DEL CLIENTE ACTUAL:
${contactLines}`;

  return {
    prompt,
    industry,
    configuredModel: aiConfig?.model ?? null,
    enableProductSearch,
  };
}

async function executeTool(
  name: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: Record<string, any>,
  ctx: { workspaceId: string; industry: string; conversationId?: string; contactId?: string; dryRun?: boolean }
): Promise<unknown> {
  const { workspaceId, industry } = ctx;

  if (name === "consultar_servicios") {
    const [services, business] = await Promise.all([
      prisma.service.findMany({
        where: { workspaceId, active: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
    ]);
    const effectiveRate = await getEffectiveExchangeRate(business);

    return {
      ...(effectiveRate
        ? {
            tasa_cambio_activa: {
              usd_a_bs: effectiveRate.rate,
              fuente: effectiveRate.source,
            },
          }
        : {}),
      servicios: services.map((s) => {
        const priceUsd = s.requiresAssessment ? null : s.priceFrom;
        const priceBs =
          effectiveRate && priceUsd !== null
            ? Math.round(priceUsd * effectiveRate.rate * 100) / 100
            : null;
        return {
          id: s.id,
          nombre: s.name,
          descripcion: s.description,
          duracion_minutos: s.durationMinutes,
          precio_desde_usd: priceUsd,
          ...(effectiveRate
            ? {
                priceBs,
                precio_bs_formateado:
                  priceUsd !== null ? formatBsAmount(priceUsd, effectiveRate.rate) : null,
              }
            : {}),
          requiere_valoracion_previa: s.requiresAssessment,
        };
      }),
    };
  }

  if (name === "consultar_disponibilidad") {
    const fecha = String(args.fecha || "");
    const duracion = Number(args.duracion_minutos || 60);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return { error: "Formato de fecha inválido, usa YYYY-MM-DD" };
    }
    const result = await getAvailableSlotsForDate(workspaceId, fecha, duracion);
    return {
      fecha: result.date,
      abierto: result.isOpen,
      motivo: result.reason,
      huecos_disponibles: result.slots.map((s) => s.label),
    };
  }

  if (name === "crear_cita") {
    const fecha = String(args.fecha || "");
    const hora = String(args.hora || "");
    const servicioNombre = String(args.servicio_nombre || "Cita de servicio");
    const servicioId = args.servicio_id ? String(args.servicio_id) : null;

    let svc = servicioId
      ? await prisma.service.findFirst({ where: { id: servicioId, workspaceId } })
      : null;
    if (!svc) {
      svc = await prisma.service.findFirst({
        where: { workspaceId, name: { contains: servicioNombre, mode: "insensitive" } },
      });
    }

    const settings = await prisma.businessSettings.findUnique({ where: { workspaceId } });
    const tz = settings?.timezone || DEFAULT_TIMEZONE;
    const durationMinutes = svc?.durationMinutes ?? 60;
    const startTime = buildZonedDate(fecha, hora, tz);
    const check = await checkSlotAvailability({ workspaceId, startTime, durationMinutes });
    if (!check.available) {
      return { creada: false, motivo: check.reason };
    }

    if (ctx.dryRun || !ctx.contactId) {
      return {
        creada: true,
        simulada: true,
        mensaje: `Simulación OK: cita disponible el ${fecha} a las ${hora} (${durationMinutes} min) para ${svc?.name || servicioNombre}.`,
      };
    }

    let vehicleId: string | null = null;
    if (industrySupportsVehicles(industry)) {
      const rawPlate = args.placa || args.matricula;
      if (rawPlate) {
        const plate = String(rawPlate).trim().toUpperCase();
        const v = await prisma.vehicle.findFirst({
          where: { workspaceId, contactId: ctx.contactId, plate },
        });
        if (v) vehicleId = v.id;
      } else {
        const firstV = await prisma.vehicle.findFirst({
          where: { workspaceId, contactId: ctx.contactId },
        });
        if (firstV) vehicleId = firstV.id;
      }
    }

    const endTime = new Date(startTime.getTime() + durationMinutes * 60000);
    const appt = await prisma.appointment.create({
      data: {
        workspaceId,
        contactId: ctx.contactId,
        vehicleId,
        serviceId: svc?.id ?? null,
        serviceName: svc?.name || servicioNombre,
        startTime,
        endTime,
        durationMinutes,
        notes: args.notas ? String(args.notas) : "Cita reservada por el asistente IA",
        origin: "AI",
        status: "CONFIRMED",
      },
    });

    const existingLead = await prisma.lead.findFirst({
      where: {
        workspaceId,
        contactId: ctx.contactId,
        stage: { in: ["NEW", "IN_CONVERSATION", "QUOTE_SENT"] },
      },
      orderBy: { updatedAt: "desc" },
    });
    if (existingLead) {
      await prisma.lead.update({
        where: { id: existingLead.id },
        data: {
          stage: "APPOINTMENT_SCHEDULED",
          serviceInterest: svc?.name || servicioNombre,
          lastActivityAt: new Date(),
        },
      });
    } else {
      await prisma.lead.create({
        data: {
          workspaceId,
          contactId: ctx.contactId,
          stage: "APPOINTMENT_SCHEDULED",
          serviceInterest: svc?.name || servicioNombre,
          estimatedValue: svc?.priceFrom ?? null,
          lastActivityAt: new Date(),
        },
      });
    }

    return {
      creada: true,
      cita_id: appt.id,
      fecha,
      hora,
      servicio: appt.serviceName,
      duracion_minutos: appt.durationMinutes,
    };
  }

  if (name === "modificar_o_cancelar_cita") {
    const citaId = String(args.cita_id || "");
    const accion = String(args.accion || "");

    if (ctx.dryRun || !ctx.contactId) {
      return { ok: true, simulada: true, accion, cita_id: citaId };
    }

    const appt = await prisma.appointment.findFirst({
      where: { id: citaId, workspaceId, contactId: ctx.contactId },
    });
    if (!appt) {
      return { ok: false, error: "No se encontró esa cita para este cliente." };
    }

    if (accion === "CANCELAR") {
      await prisma.appointment.update({
        where: { id: appt.id },
        data: { status: "CANCELLED" },
      });
      return { ok: true, estado: "CANCELLED" };
    }

    if (accion === "MODIFICAR" && args.nueva_fecha && args.nueva_hora) {
      const settings = await prisma.businessSettings.findUnique({ where: { workspaceId } });
      const tz = settings?.timezone || DEFAULT_TIMEZONE;
      const newStart = buildZonedDate(String(args.nueva_fecha), String(args.nueva_hora), tz);
      const check = await checkSlotAvailability({
        workspaceId,
        startTime: newStart,
        durationMinutes: appt.durationMinutes,
        excludeAppointmentId: appt.id,
      });
      if (!check.available) return { ok: false, error: check.reason };
      await prisma.appointment.update({
        where: { id: appt.id },
        data: {
          startTime: newStart,
          endTime: new Date(newStart.getTime() + appt.durationMinutes * 60000),
        },
      });
      return { ok: true, nueva_fecha: args.nueva_fecha, nueva_hora: args.nueva_hora };
    }

    return { ok: false, error: "Parámetros incompletos" };
  }

  if (name === "consultar_estado_cita") {
    if (ctx.dryRun || !ctx.contactId) {
      return { citas: [], nota: "Simulador: no hay citas reales asociadas." };
    }
    const appts = await prisma.appointment.findMany({
      where: { workspaceId, contactId: ctx.contactId },
      include: { vehicle: true },
      orderBy: { startTime: "desc" },
      take: 5,
    });
    return {
      citas: appts.map((a) => ({
        id: a.id,
        servicio: a.serviceName,
        fecha: formatDateTimeES(a.startTime),
        ...(a.vehicle ? { vehiculo: `${a.vehicle.brand} ${a.vehicle.model} (${a.vehicle.plate})` } : {}),
        estado: APPOINTMENT_STATUS_MAP[a.status as AppointmentStatus]?.label || a.status,
      })),
    };
  }

  if (name === "guardar_datos_contacto") {
    if (ctx.dryRun || !ctx.contactId) {
      return { guardado: true, simulado: true, datos: args };
    }
    if (args.nombre || args.email) {
      await prisma.contact.updateMany({
        where: { id: ctx.contactId, workspaceId },
        data: {
          ...(args.nombre ? { name: String(args.nombre).trim() } : {}),
          ...(args.email ? { email: String(args.email).trim() } : {}),
        },
      });
    }
    const rawPlate = args.placa || args.matricula;
    if (industrySupportsVehicles(industry) && rawPlate) {
      const plate = String(rawPlate).trim().toUpperCase();
      const existing = await prisma.vehicle.findFirst({
        where: { workspaceId, contactId: ctx.contactId, plate },
      });
      if (existing) {
        await prisma.vehicle.update({
          where: { id: existing.id },
          data: {
            ...(args.marca ? { brand: String(args.marca) } : {}),
            ...(args.modelo ? { model: String(args.modelo) } : {}),
            ...(args.anio ? { year: Number(args.anio) } : {}),
            ...(args.kilometros ? { mileage: Number(args.kilometros) } : {}),
          },
        });
      } else {
        await prisma.vehicle.create({
          data: {
            workspaceId,
            contactId: ctx.contactId,
            plate,
            brand: args.marca ? String(args.marca) : "Por confirmar",
            model: args.modelo ? String(args.modelo) : "Por confirmar",
            year: args.anio ? Number(args.anio) : null,
            mileage: args.kilometros ? Number(args.kilometros) : null,
          },
        });
      }
    }
    return { guardado: true };
  }

  if (name === "derivar_a_persona") {
    const motivo = String(args.motivo || "El cliente requiere atención humana");
    if (ctx.dryRun || !ctx.conversationId) {
      return { derivado: true, simulado: true, motivo };
    }
    await prisma.conversation.updateMany({
      where: { id: ctx.conversationId, workspaceId },
      data: {
        aiEnabled: false,
        needsAttention: true,
        attentionReason: motivo,
      },
    });
    return { derivado: true, motivo };
  }

  if (name === "buscar_producto") {
    const query = String(args.query || "").trim();
    const categoria = args.categoria ? String(args.categoria).trim() : "";

    const [products, business] = await Promise.all([
      prisma.product.findMany({
        where: {
          workspaceId,
          isActive: true,
          ...(categoria
            ? { category: { contains: categoria, mode: "insensitive" } }
            : {}),
          ...(query
            ? {
                OR: [
                  { name: { contains: query, mode: "insensitive" } },
                  { category: { contains: query, mode: "insensitive" } },
                  { description: { contains: query, mode: "insensitive" } },
                  { externalSku: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: "desc" }],
        take: 6,
      }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
    ]);

    const effectiveRate = await getEffectiveExchangeRate(business);

    return {
      total_encontrados: products.length,
      ...(effectiveRate
        ? {
            tasa_cambio_activa: {
              usd_a_bs: effectiveRate.rate,
              fuente: effectiveRate.source,
            },
          }
        : {}),
      productos: products.map((p) => {
        const priceBs = effectiveRate
          ? Math.round(p.priceUsd * effectiveRate.rate * 100) / 100
          : null;
        const offerPriceBs =
          effectiveRate && p.offerPriceUsd !== null
            ? Math.round(p.offerPriceUsd * effectiveRate.rate * 100) / 100
            : null;
        return {
          sku: p.externalSku,
          nombre: p.name,
          categoria: p.category,
          descripcion: p.description,
          priceUsd: p.priceUsd,
          offerPriceUsd: p.offerPriceUsd,
          wholesalePriceUsd: p.wholesalePriceUsd,
          ...(effectiveRate
            ? {
                priceBs,
                precio_bs_formateado: formatBsAmount(p.priceUsd, effectiveRate.rate),
                offerPriceBs,
                precio_oferta_bs_formateado:
                  p.offerPriceUsd !== null
                    ? formatBsAmount(p.offerPriceUsd, effectiveRate.rate)
                    : null,
              }
            : {}),
          inStock: p.stockQty === null || p.stockQty > 0,
          stockQty: p.stockQty,
          productUrl: p.productUrl,
        };
      }),
    };
  }

  return { error: `Herramienta desconocida: ${name}` };
}

export async function runAiTurn(params: {
  workspaceId: string;
  messages: ChatCompletionMessageParam[];
  contactId?: string;
  conversationId?: string;
  dryRun?: boolean;
}): Promise<{
  reply: string;
  toolsUsed: Array<{ name: string; args: Record<string, unknown>; result: unknown }>;
  error?: string;
  quotaExceeded?: boolean;
}> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    const msg = "OPENROUTER_API_KEY no está configurada en el servidor.";
    await logAiError(params.workspaceId, "CONFIG", msg, params.conversationId);
    return { reply: "", toolsUsed: [], error: msg };
  }

  // Atomic quota check & reservation
  const quota = await reserveAiQuota(params.workspaceId);
  if (!quota.allowed) {
    const msg = quota.reason || "Cuota mensual de IA alcanzada.";
    // Deduplicar aviso QUOTA en AiErrorLog (máx. 1 cada 60 min por workspace)
    const recentQuotaLog = await prisma.aiErrorLog.findFirst({
      where: {
        workspaceId: params.workspaceId,
        errorType: "QUOTA",
        createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
      },
      select: { id: true },
    });
    if (!recentQuotaLog) {
      await logAiError(params.workspaceId, "QUOTA", msg, params.conversationId);
    }
    return { reply: "", toolsUsed: [], error: msg, quotaExceeded: true };
  }

  const {
    prompt: systemPrompt,
    industry,
    configuredModel,
    enableProductSearch,
  } = await buildSystemPrompt(params.workspaceId, params.contactId);
  const tools = getAiToolsForIndustry(industry, { enableProductSearch });
  const modelsList = buildOpenRouterModelsList(configuredModel);

  const thread: ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...params.messages,
  ];

  const toolsUsed: Array<{ name: string; args: Record<string, unknown>; result: unknown }> = [];
  let toolCallCount = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let activeModel: string = modelsList[0];

  async function requestCompletionWithFallback(
    currentThread: ChatCompletionMessageParam[],
    allowTools: boolean
  ): Promise<OpenRouterCompletionResponse> {
    const res = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.APP_URL || "https://bot.tuappideal.store",
        "X-Title": "BOT WTS · tuappideal.store",
      },
      body: JSON.stringify({
        models: modelsList,
        temperature: FIXED_AI_TEMPERATURE,
        max_tokens: 800,
        messages: currentThread,
        ...(allowTools ? { tools, tool_choice: "auto" } : {}),
      }),
      signal: AbortSignal.timeout(30000),
    });

    const data = (await res.json().catch(() => ({}))) as OpenRouterCompletionResponse;
    if (!res.ok) {
      throw new Error(
        data.error?.message || `Error HTTP ${res.status} en OpenRouter`
      );
    }

    const msg = data.choices?.[0]?.message;
    const hasContent = Boolean(msg?.content && msg.content.trim().length > 0);
    const hasTools = Boolean(msg?.tool_calls && msg.tool_calls.length > 0);

    if (!msg || (!hasContent && !hasTools)) {
      throw new Error("Respuesta vacía del motor de IA en OpenRouter");
    }

    activeModel = data.model || modelsList[0];
    return data;
  }

  try {
    for (let step = 0; step < MAX_TOOL_CALLS_PER_TURN + 1; step++) {
      const response = await requestCompletionWithFallback(
        thread,
        toolCallCount < MAX_TOOL_CALLS_PER_TURN
      );

      totalPromptTokens += response.usage?.prompt_tokens ?? 0;
      totalCompletionTokens += response.usage?.completion_tokens ?? 0;

      const choice = response.choices?.[0]?.message;
      if (!choice) break;

      if (choice.tool_calls && choice.tool_calls.length > 0 && toolCallCount < MAX_TOOL_CALLS_PER_TURN) {
        thread.push({
          role: "assistant",
          content: choice.content ?? null,
          tool_calls: choice.tool_calls,
        });
        for (const tc of choice.tool_calls) {
          if (toolCallCount >= MAX_TOOL_CALLS_PER_TURN) break;
          if (tc.type !== "function") continue;
          toolCallCount += 1;

          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = JSON.parse(tc.function.arguments || "{}");
          } catch {
            parsedArgs = {};
          }

          const result = await executeTool(tc.function.name, parsedArgs, {
            workspaceId: params.workspaceId,
            industry,
            conversationId: params.conversationId,
            contactId: params.contactId,
            dryRun: params.dryRun,
          });
          toolsUsed.push({ name: tc.function.name, args: parsedArgs, result });

          thread.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify(result),
          });
        }
        continue;
      }

      await recordAiUsage({
        workspaceId: params.workspaceId,
        model: activeModel,
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        totalTokens: totalPromptTokens + totalCompletionTokens,
      });

      return { reply: (choice.content || "").trim(), toolsUsed };
    }

    await recordAiUsage({
      workspaceId: params.workspaceId,
      model: activeModel,
      promptTokens: totalPromptTokens,
      completionTokens: totalCompletionTokens,
      totalTokens: totalPromptTokens + totalCompletionTokens,
    });

    return {
      reply: "Disculpa, no he podido completar la consulta ahora mismo. Un compañero te atenderá en breve.",
      toolsUsed,
    };
  } catch (err) {
    // Refund quota on upstream provider failure
    await refundAiQuota(params.workspaceId);
    const message = err instanceof Error ? err.message : "Error desconocido en OpenRouter";
    await logAiError(params.workspaceId, "OPENROUTER", message, params.conversationId, String(err));
    return { reply: "", toolsUsed, error: message };
  }
}

export async function processInboundWebhookForAi(params: {
  workspaceId: string;
  conversationId: string;
  contactId: string;
  phone: string;
  mediaType: string | null;
  readReceipt?: {
    messageId?: string | null;
    remoteJid?: string | null;
  };
}) {
  const [aiConfig, conversation] = await Promise.all([
    prisma.aiConfig.findUnique({ where: { workspaceId: params.workspaceId } }),
    prisma.conversation.findFirst({
      where: { id: params.conversationId, workspaceId: params.workspaceId },
    }),
  ]);

  if (
    !aiConfig?.enabled ||
    !conversation ||
    !conversation.aiEnabled ||
    conversation.status === "RESOLVED" ||
    (conversation.aiPausedUntil && conversation.aiPausedUntil > new Date())
  ) {
    return;
  }

  if (params.mediaType) {
    const mediaReply =
      "Hola, ahora mismo no puedo procesar audios ni archivos multimedia. ¿Podrías escribírmelo en texto para ayudarte? De todas formas, aviso a un compañero para que lo revise.";
    // Salvaguarda #2: marcar lastBotReplyAt ANTES y al completar el envío para reconocer eco fromMe:true
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastBotReplyAt: new Date() },
    });
    const sent = await sendWorkspaceWhatsAppText(params.workspaceId, params.phone, mediaReply, {
      readReceipt: params.readReceipt,
    });
    const completedAt = sent.sentAt ?? new Date();
    const storedWaMessageId =
      sent.waMessageIds && sent.waMessageIds.length > 0
        ? sent.waMessageIds.join(",")
        : (sent.waMessageId ?? null);
    await prisma.message.create({
      data: {
        workspaceId: params.workspaceId,
        conversationId: conversation.id,
        waMessageId: storedWaMessageId,
        direction: "OUTBOUND",
        senderType: "AI",
        content: mediaReply,
        status: sent.sent ? "SENT" : "FAILED",
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        needsAttention: true,
        attentionReason: `El cliente envió un archivo (${params.mediaType})`,
        lastBotReplyAt: completedAt,
        firstResponseAt: conversation.firstResponseAt ?? completedAt,
        lastMessageAt: completedAt,
        lastMessagePreview: mediaReply.slice(0, 140),
      },
    });
    return;
  }

  const recentMessages = await prisma.message.findMany({
    where: { workspaceId: params.workspaceId, conversationId: conversation.id, isInternalNote: false },
    orderBy: { createdAt: "desc" },
    take: MAX_CONTEXT_MESSAGES,
  });
  recentMessages.reverse();

  const chatHistory: ChatCompletionMessageParam[] = recentMessages.map((m) => ({
    role: m.senderType === "CUSTOMER" ? "user" : "assistant",
    content: truncateForAiContext(m.content, MAX_MESSAGE_CHARS_FOR_AI),
  }));

  const result = await runAiTurn({
    workspaceId: params.workspaceId,
    messages: chatHistory,
    contactId: params.contactId,
    conversationId: conversation.id,
    dryRun: false,
  });

  if (!result.reply) return;

  // Salvaguarda #2: marcar lastBotReplyAt justo ANTES de llamar a evolution-sender / Meta
  await prisma.conversation.update({
    where: { id: conversation.id },
    data: { lastBotReplyAt: new Date() },
  });

  const sent = await sendWorkspaceWhatsAppText(params.workspaceId, params.phone, result.reply, {
    readReceipt: params.readReceipt,
  });
  const completedAt = sent.sentAt ?? new Date();
  const storedWaMessageId =
    sent.waMessageIds && sent.waMessageIds.length > 0
      ? sent.waMessageIds.join(",")
      : (sent.waMessageId ?? null);

  await prisma.message.create({
    data: {
      workspaceId: params.workspaceId,
      conversationId: conversation.id,
      waMessageId: storedWaMessageId,
      direction: "OUTBOUND",
      senderType: "AI",
      content: result.reply,
      status: sent.sent ? "SENT" : "FAILED",
    },
  });

  // Actualizar lastBotReplyAt al completar el envío real (cubre retardos de composing y múltiples bloques)
  await prisma.conversation.update({
    where: { id: conversation.id },
    data: {
      lastBotReplyAt: completedAt,
      firstResponseAt: conversation.firstResponseAt ?? completedAt,
      lastMessageAt: completedAt,
      lastMessagePreview: result.reply.slice(0, 140),
    },
  });
}
