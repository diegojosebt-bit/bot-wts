import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAdmin } from "@/lib/auth";
import { fetchLiveBcvRate } from "@/lib/exchange-rate";

export async function POST() {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const live = await fetchLiveBcvRate();

    const updated = await prisma.businessSettings.upsert({
      where: { workspaceId },
      update: {
        cachedBcvRate: live.rate,
        bcvUpdatedAt: live.updatedAt,
      },
      create: {
        workspaceId,
        cachedBcvRate: live.rate,
        bcvUpdatedAt: live.updatedAt,
      },
      select: {
        cachedBcvRate: true,
        bcvUpdatedAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      rate: updated.cachedBcvRate,
      updatedAt: updated.bcvUpdatedAt,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo consultar la tasa BCV en este momento",
      },
      { status: 502 }
    );
  }
}
