import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin } from "@/lib/auth";
import { normalizeCatalogSyncSlug } from "@/app/api/webhooks/catalog-sync/route";

const syncConfigSchema = z.object({
  catalogSyncSlug: z.string().trim().max(80).nullable(),
});

export async function PATCH(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = syncConfigSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Identificador inválido" },
        { status: 400 }
      );
    }

    const rawSlug = parsed.data.catalogSyncSlug;
    const normalized = rawSlug ? normalizeCatalogSyncSlug(rawSlug) : null;

    if (rawSlug && (!normalized || normalized.length < 2)) {
      return NextResponse.json(
        { error: "El código de tienda debe tener al menos 2 caracteres (letras, números o guiones)" },
        { status: 400 }
      );
    }

    if (normalized) {
      const conflict = await prisma.workspace.findFirst({
        where: {
          catalogSyncSlug: normalized,
          id: { not: workspaceId },
        },
        select: { id: true },
      });
      if (conflict) {
        return NextResponse.json(
          { error: "Ese código de Mi Catálogo ya está vinculado a otro negocio" },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        catalogSyncSlug: normalized,
        ...(normalized === null ? { catalogLastSyncedAt: null } : {}),
      },
      select: {
        catalogSyncSlug: true,
        catalogLastSyncedAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      catalogSyncSlug: updated.catalogSyncSlug,
      catalogLastSyncedAt: updated.catalogLastSyncedAt?.toISOString() ?? null,
    });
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
    console.error("Update catalog sync config error:", error);
    return NextResponse.json(
      { error: "Error al guardar la vinculación con Mi Catálogo" },
      { status: 500 }
    );
  }
}
