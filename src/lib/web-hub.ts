import crypto from "crypto";
import { prisma } from "./prisma";
import { getDefaultEvolutionConfig } from "./whatsapp/evolution-types";

export type WebHubSyncEvent =
  | "workspace.created"
  | "workspace.updated"
  | "whatsapp.connected";

export interface TrialPhoneProtectionResult {
  allowed: boolean;
  code?: "TRIAL_PHONE_ALREADY_USED";
  message?: string;
}

/**
 * Normaliza teléfonos a formato numérico estándar (LATAM / Venezuela):
 * - Elimina todo carácter no numérico (\D).
 * - Si tiene 11 dígitos y empieza por 0 (ej. 04121234567) -> 584121234567.
 * - Si tiene 10 dígitos y empieza por 4 (ej. 4121234567) -> 584121234567.
 */
export function normalizePhone(raw?: string | null): string {
  if (!raw) return "";
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    return `58${digits.slice(1)}`;
  }
  if (digits.length === 10 && digits.startsWith("4")) {
    return `58${digits}`;
  }
  return digits;
}

/**
 * Valida la cabecera x-webhook-secret contra WEB_HUB_WEBHOOK_SECRET en tiempo constante.
 */
export function verifyWebHubWebhookSecret(headerSecret: string | null): boolean {
  const expected = process.env.WEB_HUB_WEBHOOK_SECRET?.trim();
  if (!expected || !headerSecret) return false;

  const received = headerSecret.trim();
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Sincroniza un Workspace hacia WEB-HUB (tuappideal.store) de forma segura y tolerante a fallos.
 */
export async function syncWorkspaceToWebHub(
  workspaceId: string,
  event: WebHubSyncEvent,
  overrides?: { connectedPhone?: string | null }
): Promise<{ ok: boolean; status?: number; skipped?: boolean; error?: string }> {
  const syncUrl = process.env.WEB_HUB_SYNC_URL?.trim();
  const webhookSecret = process.env.WEB_HUB_WEBHOOK_SECRET?.trim();

  if (!syncUrl || !webhookSecret) {
    console.warn(
      `[WEB-HUB] Sincronización omitida (${event}): define WEB_HUB_SYNC_URL y WEB_HUB_WEBHOOK_SECRET.`
    );
    return { ok: false, skipped: true };
  }

  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        slug: true,
        name: true,
        ownerPhone: true,
        connectedPhone: true,
        plan: true,
        active: true,
        planExpiresAt: true,
        monthlyAiLimit: true,
        users: {
          where: { isOwner: true },
          take: 1,
          select: { name: true, email: true },
        },
      },
    });

    if (!workspace) {
      return { ok: false, error: "Workspace no encontrado" };
    }

    const owner = workspace.users[0] ?? null;

    const payload = {
      event,
      workspaceId: workspace.id,
      workspaceSlug: workspace.slug,
      businessName: workspace.name,
      ownerName: owner?.name ?? workspace.name,
      ownerEmail: owner?.email ?? "",
      ownerPhone: workspace.ownerPhone ?? null,
      connectedPhone: overrides?.connectedPhone ?? workspace.connectedPhone ?? null,
      plan: workspace.plan,
      active: workspace.active,
      planExpiresAt: workspace.planExpiresAt ? workspace.planExpiresAt.toISOString() : null,
      monthlyAiLimit: workspace.monthlyAiLimit,
    };

    const res = await fetch(syncUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": webhookSecret,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(
        `[WEB-HUB] Error sincronizando ${workspace.id} (${event}) HTTP ${res.status}:`,
        errText.slice(0, 300)
      );
      return { ok: false, status: res.status, error: errText.slice(0, 300) };
    }

    return { ok: true, status: res.status };
  } catch (err) {
    console.error(`[WEB-HUB] Error de red sincronizando ${workspaceId} (${event}):`, err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

/**
 * Validación permanente anti-abuso de pruebas gratuitas por número de WhatsApp conectado.
 * - Solo aplica a workspaces en plan "FREE".
 * - Si el número ya reclamó un trial en otro workspace, desconecta/elimina la instancia Evolution
 *   y devuelve { allowed: false, code: "TRIAL_PHONE_ALREADY_USED", message }.
 * - Si está permitido, registra el número en TrialHistory (upsert) y notifica a WEB-HUB.
 */
export async function enforceTrialPhoneProtection(
  workspaceId: string,
  rawPhone: string
): Promise<TrialPhoneProtectionResult> {
  const phone = normalizePhone(rawPhone);
  if (phone.length < 10) {
    return { allowed: true };
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      plan: true,
      evolutionServerUrl: true,
      evolutionApiKey: true,
      evolutionInstanceName: true,
    },
  });

  if (!workspace) {
    return { allowed: true };
  }

  // Los planes pagos (PRO / ENTERPRISE) no tienen bloqueo por historial de prueba gratis
  if (workspace.plan !== "FREE") {
    void syncWorkspaceToWebHub(workspaceId, "whatsapp.connected", { connectedPhone: phone });
    return { allowed: true };
  }

  const existing = await prisma.trialHistory.findUnique({
    where: { phone },
    select: { id: true, workspaceId: true },
  });

  if (existing && existing.workspaceId !== workspaceId) {
    // 1. Marcar workspace como desconectado y limpiar número
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        qrStatus: "disconnected",
        whatsappConnected: false,
        connectedPhone: null,
        connectedProfileName: null,
        whatsappDisplayPhone: null,
      },
    });

    // 2. Desconectar y eliminar instancia activa en Evolution API de forma segura
    const defaults = getDefaultEvolutionConfig();
    const serverUrl = (workspace.evolutionServerUrl || defaults.serverUrl || "").replace(/\/+$/, "");
    const apiKey = workspace.evolutionApiKey || defaults.apiKey || "";
    const instanceName = workspace.evolutionInstanceName;

    if (serverUrl && apiKey && instanceName) {
      try {
        await fetch(`${serverUrl}/instance/logout/${encodeURIComponent(instanceName)}`, {
          method: "DELETE",
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(6000),
        }).catch(() => {});

        await fetch(`${serverUrl}/instance/delete/${encodeURIComponent(instanceName)}`, {
          method: "DELETE",
          headers: { apikey: apiKey },
          signal: AbortSignal.timeout(6000),
        }).catch(() => {});
      } catch (err) {
        console.error(`[WEB-HUB] Error limpiando instancia bloqueada ${instanceName}:`, err);
      }
    }

    return {
      allowed: false,
      code: "TRIAL_PHONE_ALREADY_USED",
      message:
        "Este número de WhatsApp ya utilizó su prueba gratuita de 7 días. Activa un plan para continuar.",
    };
  }

  await prisma.trialHistory.upsert({
    where: { phone },
    create: { phone, workspaceId },
    update: { workspaceId },
  });

  void syncWorkspaceToWebHub(workspaceId, "whatsapp.connected", { connectedPhone: phone });
  return { allowed: true };
}
