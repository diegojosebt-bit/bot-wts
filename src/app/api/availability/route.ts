import { NextResponse } from "next/server";
import { requireWorkspaceSession } from "@/lib/auth";
import { getAvailableSlotsForDate } from "@/lib/availability";

export async function GET(request: Request) {
  try {
    const { workspaceId } = await requireWorkspaceSession();
    const { searchParams } = new URL(request.url);
    const date = searchParams.get("date");
    const duration = Number(searchParams.get("duration") || "60");

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "Parámetro date inválido (YYYY-MM-DD)" }, { status: 400 });
    }

    const result = await getAvailableSlotsForDate(workspaceId, date, duration);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
}
