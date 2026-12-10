import { NextResponse } from "next/server";
import { requireWorkspaceAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface CachedModel {
  id: string;
  name: string;
  contextLength?: number;
  promptPrice?: string;
}

const FALLBACK_MODELS: CachedModel[] = [
  { id: "google/gemini-2.5-flash", name: "Google: Gemini 2.5 Flash" },
  { id: "deepseek/deepseek-chat", name: "DeepSeek: DeepSeek Chat" },
  { id: "google/gemini-2.5-flash-lite", name: "Google: Gemini 2.5 Flash Lite" },
];

export async function GET() {
  try {
    await requireWorkspaceAdmin();

    let models: CachedModel[] = [];
    let source: "openrouter" | "fallback" = "openrouter";

    try {
      const res = await fetch("https://openrouter.ai/api/v1/models", {
        headers: { Accept: "application/json" },
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          name?: string;
          context_length?: number;
          pricing?: { prompt?: string };
        }>;
      };
      models = (json.data || []).map((m) => ({
        id: m.id,
        name: m.name || m.id,
        contextLength: m.context_length,
        promptPrice: m.pricing?.prompt,
      }));
    } catch {
      models = FALLBACK_MODELS;
      source = "fallback";
    }

    const recommendedGeminiFlash =
      models.find((m) => m.id === "google/gemini-2.5-flash-lite") ||
      models.find(
        (m) =>
          m.id.toLowerCase().includes("gemini") &&
          m.id.toLowerCase().includes("flash") &&
          !m.id.toLowerCase().includes("image") &&
          !m.id.toLowerCase().includes("omni")
      ) ||
      null;

    return NextResponse.json({
      models,
      recommendedModelId: recommendedGeminiFlash?.id ?? "google/gemini-2.5-flash-lite",
      source,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
    }
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
