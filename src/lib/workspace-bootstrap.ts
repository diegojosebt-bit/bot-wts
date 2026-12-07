import { prisma } from "./prisma";
import { hashPassword } from "./auth";
import { PLAN_LIMITS, type WorkspaceIndustry } from "./constants";

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 40) || "negocio"
  );
}

export function getIndustryServicesTemplate(industry: WorkspaceIndustry) {
  if (industry === "WORKSHOP") {
    return [
      {
        name: "Cambio de aceite y filtros",
        description: "Sustitución de aceite sintético, filtro de aceite y revisión de niveles.",
        durationMinutes: 60,
        priceFrom: 95,
        requiresAssessment: false,
      },
      {
        name: "Frenos",
        description: "Revisión y cambio de pastillas, discos y líquido de frenos.",
        durationMinutes: 90,
        priceFrom: 120,
        requiresAssessment: false,
      },
      {
        name: "Neumáticos",
        description: "Montaje, equilibrado y alineación de dirección.",
        durationMinutes: 60,
        priceFrom: 75,
        requiresAssessment: false,
      },
      {
        name: "Revisión técnico-mecánica / diagnóstico",
        description: "Inspección completa de seguridad, frenos, suspensión y emisiones.",
        durationMinutes: 45,
        priceFrom: 35,
        requiresAssessment: false,
      },
      {
        name: "Diagnosis electrónica",
        description: "Lectura de centralita y detección de averías electrónicas.",
        durationMinutes: 45,
        priceFrom: 40,
        requiresAssessment: false,
      },
      {
        name: "Mecánica general",
        description: "Averías de motor, embrague, distribución y suspensión.",
        durationMinutes: 120,
        priceFrom: null,
        requiresAssessment: true,
      },
    ];
  }

  if (industry === "CLINIC") {
    return [
      {
        name: "Primera consulta / Valoración",
        description: "Evaluación inicial personalizada y plan recomendado.",
        durationMinutes: 30,
        priceFrom: 35,
        requiresAssessment: false,
      },
      {
        name: "Revisión y seguimiento",
        description: "Consulta de control y seguimiento del tratamiento.",
        durationMinutes: 30,
        priceFrom: 30,
        requiresAssessment: false,
      },
      {
        name: "Tratamiento estándar",
        description: "Sesión principal de tratamiento en cabina o consulta.",
        durationMinutes: 60,
        priceFrom: 65,
        requiresAssessment: false,
      },
      {
        name: "Tratamiento avanzado",
        description: "Procedimiento especializado sujeto a valoración previa.",
        durationMinutes: 90,
        priceFrom: null,
        requiresAssessment: true,
      },
    ];
  }

  return [
    {
      name: "Consulta informativa",
      description: "Reunión breve para entender tus necesidades.",
      durationMinutes: 30,
      priceFrom: 0,
      requiresAssessment: false,
    },
    {
      name: "Servicio estándar",
      description: "Atención presencial o cita estándar.",
      durationMinutes: 60,
      priceFrom: 50,
      requiresAssessment: false,
    },
    {
      name: "Presupuesto a medida",
      description: "Evaluación personalizada de tu caso.",
      durationMinutes: 45,
      priceFrom: null,
      requiresAssessment: true,
    },
  ];
}

export function getIndustryPromptDefaults(industry: WorkspaceIndustry, businessName: string) {
  if (industry === "WORKSHOP") {
    return {
      systemPrompt: `Eres el asistente virtual de ${businessName}. Ayudas a los clientes por WhatsApp a consultar servicios automotrices, comprobar disponibilidad real, pedir o modificar citas y consultar el estado de su vehículo.`,
      instructions:
        "- Usa mensajes cortos y naturales para WhatsApp.\n- Pide la placa o el modelo del vehículo cuando vayan a pedir cita.\n- Si el cliente describe una falla grave o urgencia en carretera, deriva a una persona y da el teléfono de contacto.",
      readyNoticeTemplate:
        "Hola {nombre}, tu vehículo {vehiculo} ya está listo para retirar en {negocio}. ¡Te esperamos!",
    };
  }
  if (industry === "CLINIC") {
    return {
      systemPrompt: `Eres el asistente virtual de ${businessName}. Ayudas a los pacientes por WhatsApp a informarse sobre tratamientos, consultar huecos disponibles y reservar o cambiar citas.`,
      instructions:
        "- Usa un tono cercano, respetuoso y profesional.\n- No des diagnósticos médicos ni recomendaciones clínicas definitivas.\n- Ante cualquier urgencia médica o duda clínica específica, deriva a una persona del equipo.",
      readyNoticeTemplate:
        "Hola {nombre}, te confirmamos que todo está listo en {negocio}. ¡Te esperamos!",
    };
  }
  return {
    systemPrompt: `Eres el asistente virtual de ${businessName}. Ayudas a los clientes por WhatsApp a consultar servicios, comprobar disponibilidad y agendar o modificar citas.`,
    instructions:
      "- Responde de forma clara, breve y natural.\n- Confirma siempre servicio, fecha y hora antes de crear la cita.\n- Si el cliente pide hablar con una persona o tiene una incidencia compleja, deriva al equipo.",
    readyNoticeTemplate:
      "Hola {nombre}, tu solicitud ya está lista en {negocio}. ¡Gracias por confiar en nosotros!",
  };
}

export async function createWorkspaceWithOwner(params: {
  ownerName: string;
  email: string;
  password: string;
  businessName: string;
  industry: WorkspaceIndustry;
  ownerPhone?: string;
}) {
  const email = params.email.trim().toLowerCase();
  const baseSlug = slugify(params.businessName);
  const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  const passwordHash = await hashPassword(params.password);
  const promptDefaults = getIndustryPromptDefaults(params.industry, params.businessName.trim());
  const defaultServices = getIndustryServicesTemplate(params.industry);

  const schedules = [
    { dayOfWeek: 1, isOpen: true, morningStart: "09:00", morningEnd: "14:00", afternoonStart: "16:00", afternoonEnd: "19:30" },
    { dayOfWeek: 2, isOpen: true, morningStart: "09:00", morningEnd: "14:00", afternoonStart: "16:00", afternoonEnd: "19:30" },
    { dayOfWeek: 3, isOpen: true, morningStart: "09:00", morningEnd: "14:00", afternoonStart: "16:00", afternoonEnd: "19:30" },
    { dayOfWeek: 4, isOpen: true, morningStart: "09:00", morningEnd: "14:00", afternoonStart: "16:00", afternoonEnd: "19:30" },
    { dayOfWeek: 5, isOpen: true, morningStart: "09:00", morningEnd: "14:00", afternoonStart: "16:00", afternoonEnd: "19:30" },
    { dayOfWeek: 6, isOpen: true, morningStart: "09:00", morningEnd: "13:30", afternoonStart: null, afternoonEnd: null },
    { dayOfWeek: 0, isOpen: false, morningStart: "09:00", morningEnd: "14:00", afternoonStart: null, afternoonEnd: null },
  ];

  return prisma.$transaction(async (tx) => {
    const trialExpiresAt = new Date(
      Date.now() + PLAN_LIMITS.FREE.trialDays * 24 * 60 * 60 * 1000
    );

    const workspace = await tx.workspace.create({
      data: {
        slug,
        name: params.businessName.trim(),
        industry: params.industry,
        plan: "FREE",
        active: true,
        onboardingCompleted: false,
        ownerPhone: params.ownerPhone?.trim() || null,
        planExpiresAt: trialExpiresAt,
        monthlyAiLimit: PLAN_LIMITS.FREE.monthlyAiLimit,
        monthlyAiUsed: 0,
        monthlyAiResetAt: new Date(),
      },
    });

    const user = await tx.user.create({
      data: {
        workspaceId: workspace.id,
        name: params.ownerName.trim(),
        email,
        passwordHash,
        role: "ADMIN",
        isOwner: true,
        active: true,
        avatarColor: "#4f46e5",
      },
    });

    await tx.businessSettings.create({
      data: {
        workspaceId: workspace.id,
        name: params.businessName.trim(),
        phone: params.ownerPhone?.trim() || "",
        readyNoticeTemplate: promptDefaults.readyNoticeTemplate,
      },
    });

    await tx.aiConfig.create({
      data: {
        workspaceId: workspace.id,
        enabled: true,
        model: "google/gemini-2.5-flash-lite",
        temperature: 0.4,
        assistantName: "Lucía",
        systemPrompt: promptDefaults.systemPrompt,
        instructions: promptDefaults.instructions,
      },
    });

    await tx.workshopSchedule.createMany({
      data: schedules.map((s) => ({ ...s, workspaceId: workspace.id })),
    });

    await tx.service.createMany({
      data: defaultServices.map((s, idx) => ({
        ...s,
        workspaceId: workspace.id,
        sortOrder: idx + 1,
      })),
    });

    return { workspace, user };
  });
}
