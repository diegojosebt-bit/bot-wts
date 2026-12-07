import { NextResponse } from "next/server";
import { runAllWorkspacesReminders } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
  }

  const result = await runAllWorkspacesReminders();
  return NextResponse.json({ ok: true, ...result });
}
