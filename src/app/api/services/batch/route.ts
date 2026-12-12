import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin } from "@/lib/auth";

const batchServiceItemSchema = z.object({
  name: z.string().trim().min(2, "Nombre obligatorio").max(120),
  description: z.string().trim().max(500).default(""),
  durationMinutes: z.coerce.number().int().min(5).max(480).default(30),
  priceFrom: z.coerce.number().min(0).nullable().optional(),
  requiresAssessment: z.boolean().default(false),
  active: z.boolean().default(true),
});

const batchSchema = z.object({
  mode: z.enum(["append", "replace"]).default("append"),
  services: z.array(batchServiceItemSchema).min(1, "Agrega al menos un servicio").max(200),
});

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = batchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos para importación" },
        { status: 400 }
      );
    }

    const { mode, services: incoming } = parsed.data;

    const allServices = await prisma.$transaction(async (tx) => {
      let baseOrder = 0;
      if (mode === "replace") {
        await tx.service.deleteMany({ where: { workspaceId } });
      } else {
        baseOrder = await tx.service.count({ where: { workspaceId } });
      }

      await tx.service.createMany({
        data: incoming.map((item, idx) => ({
          workspaceId,
          name: item.name,
          description: item.description,
          durationMinutes: item.durationMinutes,
          priceFrom: item.requiresAssessment ? null : (item.priceFrom ?? null),
          requiresAssessment: item.requiresAssessment,
          active: item.active,
          sortOrder: baseOrder + idx + 1,
        })),
      });

      return tx.service.findMany({
        where: { workspaceId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      });
    });

    return NextResponse.json(
      { services: allServices, insertedCount: incoming.length },
      { status: 201 }
    );
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "FORBIDDEN" ||
        error.message === "UNAUTHORIZED" ||
        error.message === "NO_WORKSPACE" ||
        error.message === "PLAN_EXPIRED")
    ) {
      return authErrorResponse(error);
    }
    console.error("Batch services error:", error);
    return NextResponse.json(
      { error: "Error al guardar los servicios en lote" },
      { status: 500 }
    );
  }
}
