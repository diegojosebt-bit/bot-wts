export interface StaticServiceTemplateItem {
  name: string;
  durationMinutes: number;
  priceFrom: number | null;
  requiresAssessment: boolean;
  description: string;
}

export interface IndustryServiceTemplatePack {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  services: StaticServiceTemplateItem[];
}

export const SERVICE_TEMPLATE_PACKS: IndustryServiceTemplatePack[] = [
  {
    id: "celulares",
    label: "Servicio Técnico de Celulares",
    shortLabel: "Celulares",
    description: "Reparaciones frecuentes de smartphones, pantallas, baterías y mantenimiento.",
    services: [
      {
        name: "Diagnóstico técnico",
        durationMinutes: 30,
        priceFrom: 0,
        requiresAssessment: false,
        description: "Revisión completa de hardware y software para detectar fallas exactas.",
      },
      {
        name: "Cambio de pantalla",
        durationMinutes: 60,
        priceFrom: 25,
        requiresAssessment: false,
        description: "Reemplazo de módulo display/táctil con prueba de brillo y tacto.",
      },
      {
        name: "Pin de carga",
        durationMinutes: 45,
        priceFrom: 10,
        requiresAssessment: false,
        description: "Sustitución o reparación de puerto de carga y verificación de amperaje.",
      },
      {
        name: "Cambio de batería",
        durationMinutes: 45,
        priceFrom: 15,
        requiresAssessment: false,
        description: "Instalación de batería nueva con calibración y sellado limpio.",
      },
      {
        name: "Mantenimiento por humedad",
        durationMinutes: 90,
        priceFrom: 15,
        requiresAssessment: true,
        description: "Limpieza ultrasónica de placa y sulfatación por equipos mojados.",
      },
      {
        name: "Instalación de vidrio templado",
        durationMinutes: 10,
        priceFrom: 3,
        requiresAssessment: false,
        description: "Colocación de protector de pantalla libre de burbujas.",
      },
    ],
  },
  {
    id: "barberia",
    label: "Barbería y Peluquería",
    shortLabel: "Barbería",
    description: "Servicios de corte, barba, perfilado y cuidado capilar.",
    services: [
      {
        name: "Corte clásico",
        durationMinutes: 30,
        priceFrom: 8,
        requiresAssessment: false,
        description: "Corte a tijera o degradado limpio con acabado a navaja.",
      },
      {
        name: "Corte + Barba",
        durationMinutes: 45,
        priceFrom: 12,
        requiresAssessment: false,
        description: "Combo completo de corte personalizado, perfilado de barba y toalla caliente.",
      },
      {
        name: "Perfilado de cejas",
        durationMinutes: 15,
        priceFrom: 4,
        requiresAssessment: false,
        description: "Diseño y limpieza precisa de cejas con navaja o cera.",
      },
      {
        name: "Tinte / Iluminaciones",
        durationMinutes: 90,
        priceFrom: 25,
        requiresAssessment: true,
        description: "Coloración o mechas personalizadas según largo y tono del cabello.",
      },
      {
        name: "Lavado e hidratación",
        durationMinutes: 30,
        priceFrom: 10,
        requiresAssessment: false,
        description: "Lavado capilar con mascarilla nutritiva y masaje relajante.",
      },
      {
        name: "Afeitado y diseño de barba",
        durationMinutes: 25,
        priceFrom: 6,
        requiresAssessment: false,
        description: "Recorte, delineado y aplicación de bálsamo hidratante.",
      },
    ],
  },
  {
    id: "taller",
    label: "Taller Mecánico",
    shortLabel: "Taller Mecánico",
    description: "Mantenimiento preventivo, diagnóstico computarizado y mecánica ligera.",
    services: [
      {
        name: "Diagnóstico y escaneo",
        durationMinutes: 45,
        priceFrom: 15,
        requiresAssessment: false,
        description: "Lectura de códigos OBD-II y chequeo general de fallas electrónicas.",
      },
      {
        name: "Cambio de aceite y filtro",
        durationMinutes: 45,
        priceFrom: 25,
        requiresAssessment: false,
        description: "Sustitución de aceite de motor, filtro y revisión rápida de niveles.",
      },
      {
        name: "Revisión de frenos",
        durationMinutes: 60,
        priceFrom: 20,
        requiresAssessment: false,
        description: "Inspección de pastillas, discos, líquido y calibración del sistema de frenado.",
      },
      {
        name: "Tren delantero",
        durationMinutes: 90,
        priceFrom: 35,
        requiresAssessment: true,
        description: "Revisión y ajuste de amortiguadores, terminales, rótulas y bujes.",
      },
      {
        name: "Sincronización",
        durationMinutes: 90,
        priceFrom: 40,
        requiresAssessment: false,
        description: "Limpieza de inyectores, cuerpo de aceleración y chequeo de bujías.",
      },
      {
        name: "Revisión de aire acondicionado",
        durationMinutes: 60,
        priceFrom: 20,
        requiresAssessment: true,
        description: "Prueba de fugas, presión de gas refrigerante y rendimiento del compresor.",
      },
    ],
  },
  {
    id: "estetica",
    label: "Estética, Uñas y Spa",
    shortLabel: "Estética y Spa",
    description: "Manicure, sistemas de uñas, cuidado facial y depilación.",
    services: [
      {
        name: "Manicure semipermanente",
        durationMinutes: 45,
        priceFrom: 12,
        requiresAssessment: false,
        description: "Limpieza de cutícula, limado y esmaltado en gel de larga duración.",
      },
      {
        name: "Sistema acrílico / gel",
        durationMinutes: 90,
        priceFrom: 25,
        requiresAssessment: false,
        description: "Esculpido y extensión de uñas en acrílico o gel con acabado personalizado.",
      },
      {
        name: "Pedicure clínico",
        durationMinutes: 60,
        priceFrom: 18,
        requiresAssessment: false,
        description: "Limpieza profunda de pies, exfoliación, cuidado de uñas y masaje.",
      },
      {
        name: "Limpieza facial profunda",
        durationMinutes: 60,
        priceFrom: 25,
        requiresAssessment: false,
        description: "Exfoliación, extracción de impurezas, mascarilla calmante e hidratación.",
      },
      {
        name: "Depilación",
        durationMinutes: 30,
        priceFrom: 10,
        requiresAssessment: false,
        description: "Depilación con cera tibia hipoalergénica en zona a elegir.",
      },
      {
        name: "Lifting y laminado de cejas",
        durationMinutes: 45,
        priceFrom: 18,
        requiresAssessment: false,
        description: "Diseño, fijación y nutrición para unas cejas definidas y naturales.",
      },
    ],
  },
  {
    id: "odontologia",
    label: "Consultorio / Odontología",
    shortLabel: "Odontología",
    description: "Consultas, profilaxis dental, restauraciones y estética odontológica.",
    services: [
      {
        name: "Consulta general",
        durationMinutes: 30,
        priceFrom: 20,
        requiresAssessment: false,
        description: "Evaluación odontológica integral y plan de tratamiento personalizado.",
      },
      {
        name: "Limpieza dental con ultrasonido",
        durationMinutes: 45,
        priceFrom: 30,
        requiresAssessment: false,
        description: "Remoción de sarro, placa bacteriana y pulido dental completo.",
      },
      {
        name: "Resina estética",
        durationMinutes: 45,
        priceFrom: 35,
        requiresAssessment: false,
        description: "Restauración dental con resina fotocurada del tono natural del diente.",
      },
      {
        name: "Blanqueamiento",
        durationMinutes: 60,
        priceFrom: 80,
        requiresAssessment: true,
        description: "Aclaramiento dental profesional en consultorio previa evaluación.",
      },
      {
        name: "Extracción simple",
        durationMinutes: 45,
        priceFrom: 40,
        requiresAssessment: true,
        description: "Exodoncia simple con anestesia local e indicaciones postoperatorias.",
      },
      {
        name: "Control de ortodoncia",
        durationMinutes: 30,
        priceFrom: 25,
        requiresAssessment: false,
        description: "Ajuste mensual de brackets, cambio de ligaduras y revisión de avance.",
      },
    ],
  },
];
