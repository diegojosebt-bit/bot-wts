import crypto from "crypto";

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
