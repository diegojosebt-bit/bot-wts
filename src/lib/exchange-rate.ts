import { prisma } from "./prisma";

const BCV_API_URL = "https://ve.dolarapi.com/v1/dolares/oficial";
const BCV_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas
const BCV_FETCH_TIMEOUT_MS = 1800;

// Evita disparar múltiples refrescos SWR concurrentes para el mismo workspace
const inFlightRefreshes = new Set<string>();

export interface ExchangeRateSettingsInput {
  workspaceId: string;
  showBsEquivalent: boolean;
  exchangeRateMode: string;
  customExchangeRate: number | null;
  cachedBcvRate: number | null;
  bcvUpdatedAt: Date | null;
}

export interface EffectiveExchangeRate {
  rate: number;
  source: string;
  mode: "BCV" | "CUSTOM";
  updatedAt: string | null;
}

export function formatBsAmount(usdAmount: number, rate: number): string {
  const bs = usdAmount * rate;
  const formatted = new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(bs);
  return `Bs. ${formatted}`;
}

export function formatRateNumber(rate: number): string {
  return new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rate);
}

export async function fetchLiveBcvRate(): Promise<{
  rate: number;
  updatedAt: Date;
}> {
  const res = await fetch(BCV_API_URL, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(BCV_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`Error HTTP ${res.status} consultando tasa BCV`);
  }

  const data = (await res.json()) as {
    promedio?: number;
    venta?: number;
    compra?: number;
    fechaActualizacion?: string;
  };

  const numericRate = Number(data.promedio ?? data.venta ?? data.compra);
  if (!Number.isFinite(numericRate) || numericRate <= 0) {
    throw new Error("Respuesta inválida de la API de tasa BCV");
  }

  return {
    rate: Math.round(numericRate * 100) / 100,
    updatedAt: new Date(),
  };
}

export async function getEffectiveExchangeRate(
  businessSettings: ExchangeRateSettingsInput | null | undefined,
  options?: { forceRefresh?: boolean }
): Promise<EffectiveExchangeRate | null> {
  if (!businessSettings || !businessSettings.showBsEquivalent) {
    return null;
  }

  if (businessSettings.exchangeRateMode === "CUSTOM") {
    if (businessSettings.customExchangeRate && businessSettings.customExchangeRate > 0) {
      return {
        rate: businessSettings.customExchangeRate,
        source: "Tasa de reposición del negocio",
        mode: "CUSTOM",
        updatedAt: null,
      };
    }
    return null;
  }

  // Modo BCV automático con estrategia Stale-While-Revalidate (SWR) de 2 horas
  const now = Date.now();
  const hasCachedRate =
    typeof businessSettings.cachedBcvRate === "number" && businessSettings.cachedBcvRate > 0;
  const isFresh =
    hasCachedRate &&
    businessSettings.bcvUpdatedAt &&
    now - new Date(businessSettings.bcvUpdatedAt).getTime() < BCV_CACHE_TTL_MS;

  if (!options?.forceRefresh && hasCachedRate) {
    // Si la caché superó las 2 horas, refresca en segundo plano sin bloquear el renderizado
    if (!isFresh && !inFlightRefreshes.has(businessSettings.workspaceId)) {
      inFlightRefreshes.add(businessSettings.workspaceId);
      void fetchLiveBcvRate()
        .then((live) =>
          prisma.businessSettings.update({
            where: { workspaceId: businessSettings.workspaceId },
            data: { cachedBcvRate: live.rate, bcvUpdatedAt: live.updatedAt },
          })
        )
        .catch(() => {})
        .finally(() => {
          inFlightRefreshes.delete(businessSettings.workspaceId);
        });
    }

    return {
      rate: businessSettings.cachedBcvRate!,
      source: "Tasa oficial BCV",
      mode: "BCV",
      updatedAt: businessSettings.bcvUpdatedAt
        ? new Date(businessSettings.bcvUpdatedAt).toISOString()
        : null,
    };
  }

  try {
    const live = await fetchLiveBcvRate();
    await prisma.businessSettings.update({
      where: { workspaceId: businessSettings.workspaceId },
      data: {
        cachedBcvRate: live.rate,
        bcvUpdatedAt: live.updatedAt,
      },
    });
    return {
      rate: live.rate,
      source: "Tasa oficial BCV",
      mode: "BCV",
      updatedAt: live.updatedAt.toISOString(),
    };
  } catch {
    if (hasCachedRate) {
      return {
        rate: businessSettings.cachedBcvRate!,
        source: "Tasa oficial BCV (caché)",
        mode: "BCV",
        updatedAt: businessSettings.bcvUpdatedAt
          ? new Date(businessSettings.bcvUpdatedAt).toISOString()
          : null,
      };
    }
    return null;
  }
}
