import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceSession } from "@/lib/auth";

const STAGES = ["NEW", "IN_CONVERSATION", "QUOTE_SENT", "APPOINTMENT_SCHEDULED", "WON", "LOST"] as const;

const createLeadSchema = z.object({
  contactId: z.string().min(1, "Selecciona un contacto"),
  stage: z.enum(STAGES).default("NEW"),
  serviceInterest: z.string().optional().nullable(),
  estimatedValue: z.coerce.number().min(0).optional().nullable(),
  assignedToId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function GET() {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const leads = await prisma.lead.findMany({
      where: { workspaceId },
      include: {
        contact: {
          include: {
            vehicles: { take: 2 },
            conversation: { select: { id: true } },
          },
        },
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
      orderBy: { lastActivityAt: "desc" },
    });
    return NextResponse.json({ leads });
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const body = await request.json();
    const parsed = createLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const contact = await prisma.contact.findFirst({
      where: { id: parsed.data.contactId, workspaceId },
      select: { id: true },
    });
    if (!contact) {
      return NextResponse.json({ error: "Contacto no encontrado" }, { status: 404 });
    }

    const lead = await prisma.lead.create({
      data: {
        workspaceId,
        contactId: parsed.data.contactId,
        stage: parsed.data.stage,
        serviceInterest: parsed.data.serviceInterest?.trim() || null,
        estimatedValue: parsed.data.estimatedValue ?? null,
        assignedToId: parsed.data.assignedToId || null,
        notes: parsed.data.notes?.trim() || null,
        lastActivityAt: new Date(),
      },
      include: {
        contact: {
          include: {
            vehicles: { take: 2 },
            conversation: { select: { id: true } },
          },
        },
        assignedTo: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    return NextResponse.json({ lead }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "PLAN_EXPIRED") {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al crear potencial" }, { status: 500 });
  }
}
