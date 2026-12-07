import crypto from "crypto";
import fs from "fs";
import path from "path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { verifyMetaWebhookSignature } from "@/lib/whatsapp/cloud-api";
import {
  ACTIVATE_PLAN_WHATSAPP_URL,
  FALLBACK_AI_MODEL,
  FIXED_AI_TEMPERATURE,
  PLAN_LIMITS,
  PRIMARY_AI_MODEL,
  buildPlanRequestWhatsAppUrl,
  getPlanLimits,
  industrySupportsVehicles,
} from "@/lib/constants";
import { buildNext14DaysReference, getAiToolsForIndustry } from "@/lib/ai-engine";
import { getIndustryServicesTemplate } from "@/lib/workspace-bootstrap";
import { createSessionToken, verifySessionToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reserveAiQuota, refundAiQuota } from "@/lib/ai-quota";
import { checkRateLimit, clearRateLimitStore } from "@/lib/rate-limit";
import { formatCurrency, formatPhoneDisplay, getZonedDateKey, normalizePhone } from "@/lib/utils";
import { formatBsAmount, getEffectiveExchangeRate } from "@/lib/exchange-rate";
import {
  calculateTypingDelayMs,
  containsBlockedShortUrl,
  sanitizeAntiBanText,
  splitIntoNaturalChunks,
} from "@/lib/whatsapp/evolution-sender";
import { buildEvolutionInstanceName } from "@/lib/whatsapp/evolution-types";

describe("1. Meta Cloud API Webhook HMAC-SHA256 Signature", () => {
  const originalSecret = process.env.META_APP_SECRET;

  beforeEach(() => {
    process.env.META_APP_SECRET = "test-meta-app-secret-123";
  });

  it("accepts a valid sha256 signature", () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const sig =
      "sha256=" +
      crypto
        .createHmac("sha256", "test-meta-app-secret-123")
        .update(body, "utf8")
        .digest("hex");

    expect(verifyMetaWebhookSignature(body, sig)).toBe(true);
  });

  it("rejects a tampered body or wrong signature", () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const sig =
      "sha256=" +
      crypto
        .createHmac("sha256", "wrong-secret")
        .update(body, "utf8")
        .digest("hex");

    expect(verifyMetaWebhookSignature(body, sig)).toBe(false);
    expect(verifyMetaWebhookSignature(body, null)).toBe(false);
    expect(verifyMetaWebhookSignature(body, "invalid-header")).toBe(false);

    process.env.META_APP_SECRET = originalSecret;
  });
});

describe("2. Atomic Monthly AI Quota (Race-Condition Safe)", () => {
  it("reserves quota atomically when under limit", async () => {
    const updateManySpy = vi
      .spyOn(prisma.workspace, "updateMany")
      .mockResolvedValueOnce({ count: 0 }) // reset check
      .mockResolvedValueOnce({ count: 1 }); // atomic increment succeeded
    const findUniqueSpy = vi.spyOn(prisma.workspace, "findUnique").mockResolvedValueOnce({
      active: true,
      planExpiresAt: null,
      monthlyAiLimit: 500,
      monthlyAiUsed: 42,
    } as never);

    const res = await reserveAiQuota("ws_1");
    expect(res.allowed).toBe(true);
    expect(res.used).toBe(43);
    expect(res.limit).toBe(500);

    // Verify atomic conditional predicate `monthlyAiUsed: { lt: 500 }`
    expect(updateManySpy).toHaveBeenNthCalledWith(2, {
      where: { id: "ws_1", active: true, monthlyAiUsed: { lt: 500 } },
      data: { monthlyAiUsed: { increment: 1 } },
    });

    updateManySpy.mockRestore();
    findUniqueSpy.mockRestore();
  });

  it("blocks when concurrent race exhausts quota (count === 0)", async () => {
    const updateManySpy = vi
      .spyOn(prisma.workspace, "updateMany")
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 0 }); // another concurrent call took the last slot
    const findUniqueSpy = vi.spyOn(prisma.workspace, "findUnique").mockResolvedValueOnce({
      active: true,
      planExpiresAt: null,
      monthlyAiLimit: 500,
      monthlyAiUsed: 499,
    } as never);

    const res = await reserveAiQuota("ws_1");
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("500");

    updateManySpy.mockRestore();
    findUniqueSpy.mockRestore();
  });

  it("blocks when workspace plan has expired", async () => {
    const updateManySpy = vi
      .spyOn(prisma.workspace, "updateMany")
      .mockResolvedValueOnce({ count: 0 });
    const findUniqueSpy = vi.spyOn(prisma.workspace, "findUnique").mockResolvedValueOnce({
      active: true,
      planExpiresAt: new Date("2020-01-01T00:00:00Z"),
      monthlyAiLimit: 500,
      monthlyAiUsed: 0,
    } as never);

    const res = await reserveAiQuota("ws_expired");
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("vencido");

    updateManySpy.mockRestore();
    findUniqueSpy.mockRestore();
  });

  it("refunds quota cleanly on upstream error", async () => {
    const updateManySpy = vi
      .spyOn(prisma.workspace, "updateMany")
      .mockResolvedValueOnce({ count: 1 });
    await refundAiQuota("ws_1");
    expect(updateManySpy).toHaveBeenCalledWith({
      where: { id: "ws_1", monthlyAiUsed: { gt: 0 } },
      data: { monthlyAiUsed: { decrement: 1 } },
    });
    updateManySpy.mockRestore();
  });
});

describe("3. Industry-Aware UX & AI Tool Adaptation", () => {
  it("enables Vehicle module only for WORKSHOP", () => {
    expect(industrySupportsVehicles("WORKSHOP")).toBe(true);
    expect(industrySupportsVehicles("CLINIC")).toBe(false);
    expect(industrySupportsVehicles("GENERAL")).toBe(false);
  });

  it("includes vehicle fields in AI tools for WORKSHOP and hides them for CLINIC/GENERAL", () => {
    const workshopTools = getAiToolsForIndustry("WORKSHOP");
    const clinicTools = getAiToolsForIndustry("CLINIC");
    const generalTools = getAiToolsForIndustry("GENERAL");

    const wsSave = workshopTools.find((t) => t.type === "function" && t.function.name === "guardar_datos_contacto");
    const clSave = clinicTools.find((t) => t.type === "function" && t.function.name === "guardar_datos_contacto");
    const gnSave = generalTools.find((t) => t.type === "function" && t.function.name === "guardar_datos_contacto");

    const wsProps = Object.keys((wsSave?.type === "function" ? wsSave.function.parameters?.properties : {}) as Record<string, unknown>);
    const clProps = Object.keys((clSave?.type === "function" ? clSave.function.parameters?.properties : {}) as Record<string, unknown>);
    const gnProps = Object.keys((gnSave?.type === "function" ? gnSave.function.parameters?.properties : {}) as Record<string, unknown>);

    expect(wsProps).toContain("placa");
    expect(clProps).not.toContain("placa");
    expect(gnProps).not.toContain("placa");
  });

  it("provides tailored service templates for all 3 industries", () => {
    expect(getIndustryServicesTemplate("WORKSHOP").length).toBeGreaterThanOrEqual(6);
    expect(getIndustryServicesTemplate("CLINIC").length).toBeGreaterThanOrEqual(4);
    expect(getIndustryServicesTemplate("GENERAL").length).toBeGreaterThanOrEqual(3);
  });
});

describe("4. Multi-Tenant Session JWT & Route Isolation Audit", () => {
  it("signs and verifies workspace-scoped JWT tokens", async () => {
    const token = await createSessionToken({
      id: "usr_1",
      name: "Admin Test",
      email: "admin@test.es",
      role: "ADMIN",
      avatarColor: "#4f46e5",
      workspaceId: "ws_alpha",
      workspaceName: "Taller Alpha",
      workspaceIndustry: "WORKSHOP",
      onboardingCompleted: true,
    });

    const decoded = await verifySessionToken(token);
    expect(decoded?.id).toBe("usr_1");
    expect(decoded?.workspaceId).toBe("ws_alpha");
    expect(decoded?.role).toBe("ADMIN");

    const invalid = await verifySessionToken(token + "tampered");
    expect(invalid).toBeNull();
  });

  it("ensures every tenant API route enforces requireWorkspaceSession/Admin", () => {
    const apiDir = path.join(process.cwd(), "src", "app", "api");
    const excludedPrefixes = ["auth", "webhooks", "cron", "superadmin"];

    const routeFiles: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "route.ts") routeFiles.push(full);
      }
    }
    walk(apiDir);

    const tenantRoutes = routeFiles.filter((f) => {
      const rel = path.relative(apiDir, f).replace(/\\/g, "/");
      return !excludedPrefixes.some((p) => rel.startsWith(`${p}/`));
    });

    expect(tenantRoutes.length).toBeGreaterThan(15);

    for (const file of tenantRoutes) {
      const src = fs.readFileSync(file, "utf8");
      const hasWorkspaceGuard =
        src.includes("requireWorkspaceSession") || src.includes("requireWorkspaceAdmin");
      expect(hasWorkspaceGuard, `Missing workspace guard in ${file}`).toBe(true);
    }
  });
});

describe("5. Security Hardening (Rate Limit, EMPLOYEE restrictions & isOwner)", () => {
  it("enforces in-memory rate limits per key/IP", () => {
    clearRateLimitStore();
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit("register:1.2.3.4", 5, 60_000).allowed).toBe(true);
    }
    const blocked = checkRateLimit("register:1.2.3.4", 5, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // Different IP is unaffected
    expect(checkRateLimit("register:5.6.7.8", 5, 60_000).allowed).toBe(true);
  });

  it("blocks DELETE for EMPLOYEE on contacts, leads, appointments and vehicles", () => {
    const deleteRoutes = [
      "src/app/api/contacts/[id]/route.ts",
      "src/app/api/leads/[id]/route.ts",
      "src/app/api/appointments/[id]/route.ts",
      "src/app/api/vehicles/[id]/route.ts",
    ];
    for (const rel of deleteRoutes) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src).toContain('user.role === "EMPLOYEE"');
      expect(src).toContain("Solo el administrador puede eliminar registros");
    }
  });

  it("protects isOwner and prevents ADMIN self-downgrade in /api/users/[id]", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/users/[id]/route.ts"),
      "utf8"
    );
    expect(src).toContain("existing.isOwner");
    expect(src).toContain('parsed.data.role === "EMPLOYEE"');
  });
});

describe("6. Regionalization (LATAM / Venezuela E.164, Currency & Timezones)", () => {
  it("normalizes Venezuelan local numbers and LATAM international numbers to E.164", () => {
    expect(normalizePhone("0412-1234567")).toBe("584121234567");
    expect(normalizePhone("0424 176 5136")).toBe("584241765136");
    expect(normalizePhone("0212-5551234")).toBe("582125551234");
    expect(normalizePhone("+58 414 999 8877")).toBe("584149998877");
    expect(normalizePhone("+57 300 123 4567")).toBe("573001234567");
    expect(formatPhoneDisplay("584241765136")).toBe("+58 424-1765136");
  });

  it("formats USD, VES and EUR currencies cleanly", () => {
    expect(formatCurrency(95, "USD")).toBe("$95");
    expect(formatCurrency(120.5, "VES")).toContain("Bs.");
    expect(formatCurrency(50, "EUR")).toContain("€");
  });

  it("computes zoned YYYY-MM-DD date keys for America/Caracas", () => {
    const key = getZonedDateKey(new Date("2026-12-07T02:30:00Z"), "America/Caracas");
    expect(key).toBe("2026-12-06");
  });
});

describe("7. Fixed AI Model, Fallback, 14-Day Relative Calendar & Clean Client UI", () => {
  it("uses fixed gpt-4o-mini primary, gemini-2.5-flash fallback and temperature 0.2", () => {
    expect(PRIMARY_AI_MODEL).toBe("openai/gpt-4o-mini");
    expect(FALLBACK_AI_MODEL).toBe("google/gemini-2.5-flash");
    expect(FIXED_AI_TEMPERATURE).toBe(0.2);
  });

  it("builds a 14-day reference calendar for relative date understanding", () => {
    const ref = buildNext14DaysReference("America/Caracas", new Date("2026-12-06T16:00:00Z"));
    expect(ref.todayLabel.toLowerCase()).toContain("diciembre");
    expect(ref.todayLabel).toContain("2026");
    const lines = ref.calendarLines.split("\n");
    expect(lines).toHaveLength(14);
    expect(lines[0]).toContain("Hoy");
    expect(lines[0]).toContain("2026-12-06");
    expect(lines[1]).toContain("Mañana");
    expect(lines[1]).toContain("2026-12-07");
  });

  it("hides technical AI model/temperature/OpenRouter details from client Assistant UI", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/ai/assistant-settings-view.tsx"),
      "utf8"
    );
    expect(src).not.toContain("OPENROUTER_API_KEY");
    expect(src).not.toContain("Clave configurada en .env");
    expect(src).not.toContain("/api/ai/models");
    expect(src).not.toContain("Temperatura");
  });
});

describe("8. Exchange Rate Engine (BCV Cache + Custom Rate)", () => {
  it("returns null when showBsEquivalent is false", async () => {
    const rate = await getEffectiveExchangeRate({
      workspaceId: "ws_1",
      showBsEquivalent: false,
      exchangeRateMode: "BCV",
      customExchangeRate: 70,
      cachedBcvRate: 62.5,
      bcvUpdatedAt: new Date(),
    });
    expect(rate).toBeNull();
  });

  it("returns custom exchange rate when mode is CUSTOM", async () => {
    const rate = await getEffectiveExchangeRate({
      workspaceId: "ws_1",
      showBsEquivalent: true,
      exchangeRateMode: "CUSTOM",
      customExchangeRate: 68.5,
      cachedBcvRate: 62.5,
      bcvUpdatedAt: new Date(),
    });
    expect(rate?.rate).toBe(68.5);
    expect(rate?.mode).toBe("CUSTOM");
    expect(rate?.source).toContain("reposición");
  });

  it("uses fresh cached BCV rate without external HTTP call", async () => {
    const rate = await getEffectiveExchangeRate({
      workspaceId: "ws_1",
      showBsEquivalent: true,
      exchangeRateMode: "BCV",
      customExchangeRate: null,
      cachedBcvRate: 62.45,
      bcvUpdatedAt: new Date(),
    });
    expect(rate?.rate).toBe(62.45);
    expect(rate?.mode).toBe("BCV");
    expect(formatBsAmount(20, 62.45)).toContain("Bs.");
  });
});

describe("9. 7-Day Trial, Plan Limits & Auth Form Hardening", () => {
  it("defines exact PLAN_LIMITS for FREE, PRO and ENTERPRISE", () => {
    expect(PLAN_LIMITS.FREE).toMatchObject({
      trialDays: 7,
      monthlyAiLimit: 25,
      maxCapacity: 2,
      maxUsers: 2,
    });
    expect(PLAN_LIMITS.PRO).toMatchObject({
      monthlyAiLimit: 1500,
      maxCapacity: 10,
      maxUsers: 8,
    });
    expect(PLAN_LIMITS.ENTERPRISE).toMatchObject({
      monthlyAiLimit: 5000,
      maxCapacity: 30,
      maxUsers: 25,
    });
    expect(getPlanLimits("UNKNOWN_PLAN")).toEqual(PLAN_LIMITS.FREE);
    expect(ACTIVATE_PLAN_WHATSAPP_URL).toContain("wa.me/584241765136");
  });

  it("enforces honeypot field and 8-char minimum password on auth routes", () => {
    const loginRoute = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/auth/login/route.ts"),
      "utf8"
    );
    const registerRoute = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/auth/register/route.ts"),
      "utf8"
    );
    expect(loginRoute).toContain("body.website");
    expect(registerRoute).toContain("body.website");
    expect(registerRoute).toContain(".min(8,");
  });

  it("enforces plan capacity and user limits in backend routes", () => {
    const businessRoute = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/business/route.ts"),
      "utf8"
    );
    const usersRoute = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/users/route.ts"),
      "utf8"
    );
    expect(businessRoute).toContain("maxCapacity");
    expect(usersRoute).toContain("maxUsers");
  });
});

describe("10. Brand Identity, Commercial Plans & Mobile UX", () => {
  it("provides commercial pricing and WhatsApp plan request links", () => {
    expect(PLAN_LIMITS.FREE.priceUsd).toBe(0);
    expect(PLAN_LIMITS.PRO.priceUsd).toBe(25);
    expect(PLAN_LIMITS.ENTERPRISE.priceUsd).toBe(45);

    const url = buildPlanRequestWhatsAppUrl({
      planLabel: "Plan Negocio Pro ($25 / mes)",
      businessName: "AutoServicios Caracas",
      userEmail: "admin@autoservicios.com",
    });
    expect(url).toContain("https://wa.me/584241765136?text=");
    expect(decodeURIComponent(url)).toContain("Plan Negocio Pro");
    expect(decodeURIComponent(url)).toContain("AutoServicios Caracas");
    expect(decodeURIComponent(url)).toContain("admin@autoservicios.com");
  });

  it("includes PWA icon assets and manifest", () => {
    expect(fs.existsSync(path.join(process.cwd(), "public/icon.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public/apple-icon.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/manifest.ts"))).toBe(true);
  });

  it("supports mobile-first navigation in Inbox (Volver a chats)", () => {
    const inboxSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/inbox/inbox-view.tsx"),
      "utf8"
    );
    expect(inboxSrc).toContain("Volver a chats");
    expect(inboxSrc).toContain("Volver al chat");
  });
});

describe("11. Performance Optimization & Server-Side Pagination", () => {
  it("wraps getSession with React.cache and lazy-loads heavy UI components", () => {
    const authSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/auth.ts"), "utf8");
    const dashSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/dashboard/dashboard-view.tsx"),
      "utf8"
    );
    const shellSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/layout/app-shell.tsx"),
      "utf8"
    );
    expect(authSrc).toContain("cache(async");
    expect(dashSrc).toContain('dynamic(() => import("./dashboard-chart")');
    expect(dashSrc).toContain("60000");
    expect(shellSrc).toContain('import("@/components/plans/plans-modal")');
  });

  it("includes composite indexes in prisma/schema.prisma and pagination in core APIs", () => {
    const schema = fs.readFileSync(path.join(process.cwd(), "prisma/schema.prisma"), "utf8");
    expect(schema).toContain("@@index([workspaceId, status, needsAttention])");
    expect(schema).toContain("@@index([workspaceId, status, lastMessageAt])");
    expect(schema).toContain("@@index([workspaceId, direction, senderType, isInternalNote])");
    expect(schema).toContain("@@index([conversationId, createdAt])");
    expect(schema).toContain("@@index([workspaceId, status, startTime])");
    expect(schema).toContain("@@index([workspaceId, updatedAt])");
    expect(schema).toContain("@@index([workspaceId, lastActivityAt])");
    expect(schema).toContain("@@index([workspaceId, contactId, stage])");
    expect(schema).toContain("@@index([workspaceId, active, sortOrder])");

    const contactsApi = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/contacts/route.ts"),
      "utf8"
    );
    const convsApi = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/conversations/route.ts"),
      "utf8"
    );
    const superAdminApi = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/superadmin/workspaces/route.ts"),
      "utf8"
    );
    expect(contactsApi).toContain("totalPages");
    expect(contactsApi).toContain('searchParams.get("minimal")');
    expect(convsApi).toContain("hasMore");
    expect(superAdminApi).toContain("totalPages");
  });

  it("protects SuperAdmin workspace deletion with role check and transaction", () => {
    const deleteApi = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/superadmin/workspaces/[id]/route.ts"),
      "utf8"
    );
    expect(deleteApi).toContain('user.role !== "SUPER_ADMIN"');
    expect(deleteApi).toContain("prisma.$transaction");
    expect(deleteApi).toContain('role: { not: "SUPER_ADMIN" }');
    expect(deleteApi).toContain("tx.workspace.delete");
  });

  it("enforces hardened password recovery (24h cooldown, timingSafeEqual, rate limit, strict formats)", () => {
    const forgotApi = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/auth/forgot-password/route.ts"),
      "utf8"
    );
    const resetApi = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/auth/reset-password/route.ts"),
      "utf8"
    );
    const middlewareSrc = fs.readFileSync(
      path.join(process.cwd(), "src/middleware.ts"),
      "utf8"
    );
    expect(forgotApi).toContain("COOLDOWN_24H_MS");
    expect(forgotApi).toContain("checkRateLimit");
    expect(forgotApi).toContain("lastPasswordResetAt");
    expect(resetApi).toContain("timingSafeEqual");
    expect(resetApi).toContain("TOKEN_HEX_64_REGEX");
    expect(resetApi).toContain("MAX_RESET_ATTEMPTS");
    expect(resetApi).toContain("hashPassword");
    expect(middlewareSrc).toContain('"/restablecer-clave"');
  });
});

describe("12. Evolution API v2 (Multi-Tenant QR & Anti-Ban Protections)", () => {
  it("builds deterministic isolated instance names per business", () => {
    expect(buildEvolutionInstanceName("ws_abc123")).toBe("botwts_ws_abc123");
    expect(buildEvolutionInstanceName("ws bad/id!")).toBe("botwts_wsbadid");
  });

  it("enforces dynamic human typing delay between 2.0s and 4.5s", () => {
    expect(calculateTypingDelayMs("Hola")).toBeGreaterThanOrEqual(2000);
    expect(calculateTypingDelayMs("Hola")).toBeLessThanOrEqual(4500);
    expect(calculateTypingDelayMs("x".repeat(800))).toBe(4500);
  });

  it("splits long responses (>450 chars) naturally into at most 2 chunks", () => {
    const shortMsg = "Hola, sí tenemos disponibilidad mañana a las 10:00 AM.";
    expect(splitIntoNaturalChunks(shortMsg)).toHaveLength(1);

    const longMsg = `${"Primer párrafo explicando el servicio con detalle. ".repeat(6)}\n\n${"Segundo párrafo con horarios disponibles y precio estimado. ".repeat(6)}`;
    const chunks = splitIntoNaturalChunks(longMsg, 450);
    expect(chunks.length).toBe(2);
    expect(chunks[0].length).toBeLessThanOrEqual(450);
  });

  it("detects and sanitizes suspicious shortened URLs (bit.ly / tinyurl)", () => {
    const risky = "Mira nuestra oferta en https://bit.ly/promo123 o https://tinyurl.com/abc";
    expect(containsBlockedShortUrl(risky)).toBe(true);
    const cleaned = sanitizeAntiBanText(risky);
    expect(cleaned).not.toContain("bit.ly");
    expect(cleaned).not.toContain("tinyurl.com");
  });

  it("enforces anti-ban filters in Evolution webhook (fromMe, @g.us, status@broadcast, >60s)", () => {
    const webhookSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/webhooks/evolution/route.ts"),
      "utf8"
    );
    expect(webhookSrc).toContain("key.fromMe === true");
    expect(webhookSrc).toContain('remoteJid.endsWith("@g.us")');
    expect(webhookSrc).toContain('remoteJid === "status@broadcast"');
    expect(webhookSrc).toContain("MAX_MESSAGE_AGE_SECONDS");
    expect(webhookSrc).toContain("evolutionInstanceName: instanceName");
  });
});
