import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin } from "@/lib/auth";

const optionalNullableString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .optional();

const updateProductSchema = z.object({
  externalSku: optionalNullableString(80),
  name: z.string().trim().min(2, "Nombre muy corto").max(160).optional(),
  category: optionalNullableString(80),
  description: optionalNullableString(600),
  priceUsd: z.coerce.number().min(0, "Precio USD debe ser >= 0").optional(),
  offerPriceUsd: z
    .union([z.number(), z.string(), z.null()])
    .transform((v) => {
      if (v === null || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
    })
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Precio de oferta inválido")
    .optional(),
  wholesalePriceUsd: z
    .union([z.number(), z.string(), z.null()])
    .transform((v) => {
      if (v === null || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
    })
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Precio al mayor inválido")
    .optional(),
  stockQty: z
    .union([z.number(), z.string(), z.null()])
    .transform((v) => {
      if (v === null || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? Math.trunc(n) : NaN;
    })
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Cantidad inválida")
    .optional(),
  isActive: z.boolean().optional(),
  productUrl: optionalNullableString(500),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const { id } = await params;

    const existing = await prisma.product.findFirst({ where: { id, workspaceId } });
    if (!existing) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const product = await prisma.product.update({
      where: { id },
      data: {
        ...(d.externalSku !== undefined ? { externalSku: d.externalSku } : {}),
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.category !== undefined ? { category: d.category } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.priceUsd !== undefined ? { priceUsd: Math.round(d.priceUsd * 100) / 100 } : {}),
        ...(d.offerPriceUsd !== undefined ? { offerPriceUsd: d.offerPriceUsd } : {}),
        ...(d.wholesalePriceUsd !== undefined ? { wholesalePriceUsd: d.wholesalePriceUsd } : {}),
        ...(d.stockQty !== undefined ? { stockQty: d.stockQty } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.productUrl !== undefined ? { productUrl: d.productUrl } : {}),
      },
    });

    return NextResponse.json({ product });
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
    console.error("Update product error:", error);
    return NextResponse.json({ error: "Error al actualizar producto" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const { id } = await params;
    const deleted = await prisma.product.deleteMany({ where: { id, workspaceId } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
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
    return NextResponse.json({ error: "Error al eliminar producto" }, { status: 500 });
  }
}
