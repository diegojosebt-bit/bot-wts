import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authErrorResponse, requireWorkspaceAdmin } from "@/lib/auth";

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
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Precio inválido");

const optionalNullableStock = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : NaN;
  })
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Cantidad inválida");

const batchProductItemSchema = z.object({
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

const batchSchema = z.object({
  mode: z.enum(["upsert", "replace"]).default("upsert"),
  products: z.array(batchProductItemSchema).min(1, "Agrega al menos un producto").max(500),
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

    const { mode, products: incoming } = parsed.data;

    let createdCount = 0;
    let updatedCount = 0;

    const allProducts = await prisma.$transaction(
      async (tx) => {
        if (mode === "replace") {
          await tx.product.deleteMany({ where: { workspaceId } });
          await tx.product.createMany({
            data: incoming.map((item) => ({
              workspaceId,
              externalSku: item.externalSku,
              name: item.name,
              category: item.category,
              description: item.description,
              priceUsd: Math.round(item.priceUsd * 100) / 100,
              offerPriceUsd: item.offerPriceUsd,
              wholesalePriceUsd: item.wholesalePriceUsd,
              stockQty: item.stockQty,
              isActive: item.isActive,
              productUrl: item.productUrl,
            })),
          });
          createdCount = incoming.length;
        } else {
          // Modo upsert: precargar SKUs existentes del workspace en una sola consulta
          const skus = Array.from(
            new Set(
              incoming
                .map((i) => i.externalSku)
                .filter((sku): sku is string => typeof sku === "string" && sku.length > 0)
            )
          );

          const existingBySku = new Map<string, string>();
          if (skus.length > 0) {
            const existingRows = await tx.product.findMany({
              where: { workspaceId, externalSku: { in: skus } },
              select: { id: true, externalSku: true },
            });
            for (const row of existingRows) {
              if (row.externalSku) existingBySku.set(row.externalSku, row.id);
            }
          }

          const toCreate: Array<{
            workspaceId: string;
            externalSku: string | null;
            name: string;
            category: string | null;
            description: string | null;
            priceUsd: number;
            offerPriceUsd: number | null;
            wholesalePriceUsd: number | null;
            stockQty: number | null;
            isActive: boolean;
            productUrl: string | null;
          }> = [];

          for (const item of incoming) {
            const existingId = item.externalSku ? existingBySku.get(item.externalSku) : undefined;
            const roundedPrice = Math.round(item.priceUsd * 100) / 100;

            if (existingId) {
              await tx.product.update({
                where: { id: existingId },
                data: {
                  name: item.name,
                  category: item.category,
                  description: item.description,
                  priceUsd: roundedPrice,
                  offerPriceUsd: item.offerPriceUsd,
                  wholesalePriceUsd: item.wholesalePriceUsd,
                  stockQty: item.stockQty,
                  isActive: item.isActive,
                  productUrl: item.productUrl,
                },
              });
              updatedCount += 1;
            } else {
              toCreate.push({
                workspaceId,
                externalSku: item.externalSku,
                name: item.name,
                category: item.category,
                description: item.description,
                priceUsd: roundedPrice,
                offerPriceUsd: item.offerPriceUsd,
                wholesalePriceUsd: item.wholesalePriceUsd,
                stockQty: item.stockQty,
                isActive: item.isActive,
                productUrl: item.productUrl,
              });
            }
          }

          if (toCreate.length > 0) {
            await tx.product.createMany({ data: toCreate });
            createdCount += toCreate.length;
          }
        }

        return tx.product.findMany({
          where: { workspaceId },
          orderBy: { createdAt: "desc" },
        });
      },
      { timeout: 25000 }
    );

    return NextResponse.json(
      { products: allProducts, createdCount, updatedCount },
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
    console.error("Batch products error:", error);
    return NextResponse.json(
      { error: "Error al importar productos en lote" },
      { status: 500 }
    );
  }
}
