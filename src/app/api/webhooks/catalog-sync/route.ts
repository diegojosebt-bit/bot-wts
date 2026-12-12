import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export function verifyCatalogSyncSecret(headerSecret: string | null): boolean {
  const expected = process.env.CATALOG_SYNC_SECRET?.trim();
  if (!expected || !headerSecret) return false;

  const received = headerSecret.trim();
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function normalizeCatalogSyncSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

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
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Precio inválido (>= 0)");

const optionalNullableStock = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : NaN;
  })
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Cantidad inválida (entero >= 0)");

const syncProductSchema = z.object({
  sku: optionalNullableString(80),
  nombre: z.string().trim().min(2, "nombre obligatorio").max(160),
  categoria: optionalNullableString(80),
  precio_usd: z.coerce.number().min(0, "precio_usd debe ser >= 0"),
  precio_oferta_usd: optionalNullablePrice,
  precio_mayor_usd: optionalNullablePrice,
  cantidad: optionalNullableStock,
  activo: z.boolean().default(true),
  descripcion: optionalNullableString(600),
  url_producto: optionalNullableString(500),
});

const catalogSyncPayloadSchema = z.object({
  storeSlug: z.string().trim().min(2, "storeSlug obligatorio").max(80),
  mode: z.enum(["upsert", "replace", "delete"]).default("upsert"),
  products: z.array(syncProductSchema).max(500).default([]),
  deletedSkus: z
    .array(z.string().trim().min(1).max(80))
    .max(500)
    .default([]),
});

/**
 * POST /api/webhooks/catalog-sync
 * Receptor server-to-server para sincronizar productos desde Mi Catálogo hacia BOT WTS.
 * Autenticado estrictamente por cabecera `x-sync-secret` con timingSafeEqual.
 */
export async function POST(request: Request) {
  try {
    const headerSecret = request.headers.get("x-sync-secret");
    if (!verifyCatalogSyncSecret(headerSecret)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Payload JSON inválido" }, { status: 400 });
    }

    const parsed = catalogSyncPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos de sincronización inválidos" },
        { status: 400 }
      );
    }

    const { storeSlug, mode, products: incoming, deletedSkus } = parsed.data;
    const normalizedSlug = normalizeCatalogSyncSlug(storeSlug);
    if (!normalizedSlug) {
      return NextResponse.json({ error: "storeSlug inválido" }, { status: 400 });
    }

    const workspace = await prisma.workspace.findUnique({
      where: { catalogSyncSlug: normalizedSlug },
      select: { id: true, active: true, planExpiresAt: true },
    });

    if (!workspace) {
      return NextResponse.json(
        { error: `No existe un negocio vinculado al slug '${normalizedSlug}'` },
        { status: 404 }
      );
    }

    const now = new Date();
    if (!workspace.active || (workspace.planExpiresAt && now > workspace.planExpiresAt)) {
      return NextResponse.json(
        { error: "El negocio está inactivo o su plan ha expirado", code: "PLAN_EXPIRED" },
        { status: 403 }
      );
    }

    const workspaceId = workspace.id;
    let createdCount = 0;
    let updatedCount = 0;
    let deletedCount = 0;

    await prisma.$transaction(
      async (tx) => {
        if (mode === "replace") {
          const prevDeleted = await tx.product.deleteMany({ where: { workspaceId } });
          deletedCount = prevDeleted.count;

          if (incoming.length > 0) {
            await tx.product.createMany({
              data: incoming.map((p) => ({
                workspaceId,
                externalSku: p.sku,
                name: p.nombre,
                category: p.categoria,
                description: p.descripcion,
                priceUsd: Math.round(p.precio_usd * 100) / 100,
                offerPriceUsd: p.precio_oferta_usd,
                wholesalePriceUsd: p.precio_mayor_usd,
                stockQty: p.cantidad,
                isActive: p.activo,
                productUrl: p.url_producto,
              })),
            });
            createdCount = incoming.length;
          }
        } else if (mode === "delete") {
          if (deletedSkus.length > 0) {
            const del = await tx.product.deleteMany({
              where: { workspaceId, externalSku: { in: deletedSkus } },
            });
            deletedCount = del.count;
          }
        } else {
          // mode === "upsert"
          if (deletedSkus.length > 0) {
            const del = await tx.product.deleteMany({
              where: { workspaceId, externalSku: { in: deletedSkus } },
            });
            deletedCount = del.count;
          }

          if (incoming.length > 0) {
            const skus = Array.from(
              new Set(
                incoming
                  .map((p) => p.sku)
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

            for (const p of incoming) {
              const existingId = p.sku ? existingBySku.get(p.sku) : undefined;
              const roundedPrice = Math.round(p.precio_usd * 100) / 100;

              if (existingId) {
                await tx.product.update({
                  where: { id: existingId },
                  data: {
                    name: p.nombre,
                    category: p.categoria,
                    description: p.descripcion,
                    priceUsd: roundedPrice,
                    offerPriceUsd: p.precio_oferta_usd,
                    wholesalePriceUsd: p.precio_mayor_usd,
                    stockQty: p.cantidad,
                    isActive: p.activo,
                    productUrl: p.url_producto,
                  },
                });
                updatedCount += 1;
              } else {
                toCreate.push({
                  workspaceId,
                  externalSku: p.sku,
                  name: p.nombre,
                  category: p.categoria,
                  description: p.descripcion,
                  priceUsd: roundedPrice,
                  offerPriceUsd: p.precio_oferta_usd,
                  wholesalePriceUsd: p.precio_mayor_usd,
                  stockQty: p.cantidad,
                  isActive: p.activo,
                  productUrl: p.url_producto,
                });
              }
            }

            if (toCreate.length > 0) {
              await tx.product.createMany({ data: toCreate });
              createdCount = toCreate.length;
            }
          }
        }

        await tx.workspace.update({
          where: { id: workspaceId },
          data: { catalogLastSyncedAt: now },
        });
      },
      { timeout: 25000 }
    );

    return NextResponse.json({
      ok: true,
      workspaceId,
      storeSlug: normalizedSlug,
      mode,
      createdCount,
      updatedCount,
      deletedCount,
      syncedAt: now.toISOString(),
    });
  } catch (error) {
    console.error("Catalog sync webhook error:", error);
    return NextResponse.json(
      { error: "Error procesando sincronización de Mi Catálogo" },
      { status: 500 }
    );
  }
}
