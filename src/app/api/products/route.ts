import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin, requireWorkspaceSession } from "@/lib/auth";
import { getEffectiveExchangeRate } from "@/lib/exchange-rate";

const optionalNullableString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalNullablePrice = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  })
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Precio inválido (debe ser >= 0)");

const optionalNullableStock = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : NaN;
  })
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Cantidad inválida (entero >= 0)");

const createProductSchema = z.object({
  externalSku: optionalNullableString(80),
  name: z.string().trim().min(2, "Nombre obligatorio").max(160),
  category: optionalNullableString(80),
  description: optionalNullableString(600),
  priceUsd: z.coerce.number().min(0, "Precio USD debe ser >= 0"),
  offerPriceUsd: optionalNullablePrice,
  wholesalePriceUsd: optionalNullablePrice,
  stockQty: optionalNullableStock,
  isActive: z.boolean().default(true),
  productUrl: optionalNullableString(500),
});

export async function GET(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";

    const where = {
      workspaceId,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              { category: { contains: q, mode: "insensitive" as const } },
              { externalSku: { contains: q, mode: "insensitive" as const } },
              { description: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [products, business, workspace] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { createdAt: "desc" },
      }),
      prisma.businessSettings.findUnique({ where: { workspaceId } }),
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { catalogSyncSlug: true, catalogLastSyncedAt: true },
      }),
    ]);

    const exchangeRate = await getEffectiveExchangeRate(business);
    return NextResponse.json({
      products,
      exchangeRate,
      catalogSyncSlug: workspace?.catalogSyncSlug ?? null,
      catalogLastSyncedAt: workspace?.catalogLastSyncedAt?.toISOString() ?? null,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" ||
        error.message === "NO_WORKSPACE" ||
        error.message === "PLAN_EXPIRED")
    ) {
      return authErrorResponse(error);
    }
    return NextResponse.json({ error: "Error al cargar productos" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceAdmin();
    const body = await request.json();
    const parsed = createProductSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const product = await prisma.product.create({
      data: {
        workspaceId,
        externalSku: d.externalSku,
        name: d.name,
        category: d.category,
        description: d.description,
        priceUsd: Math.round(d.priceUsd * 100) / 100,
        offerPriceUsd: d.offerPriceUsd,
        wholesalePriceUsd: d.wholesalePriceUsd,
        stockQty: d.stockQty,
        isActive: d.isActive,
        productUrl: d.productUrl,
      },
    });

    return NextResponse.json({ product }, { status: 201 });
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
    console.error("Create product error:", error);
    return NextResponse.json({ error: "Error al crear producto" }, { status: 500 });
  }
}
