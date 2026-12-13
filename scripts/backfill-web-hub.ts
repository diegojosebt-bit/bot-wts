import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { normalizePhone, syncWorkspaceToWebHub } from "../src/lib/web-hub";

async function main() {
  const workspaces = await prisma.workspace.findMany({
    include: {
      users: {
        where: { isOwner: true },
        take: 1,
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log(`[Backfill WEB-HUB] Encontrados ${workspaces.length} workspaces.`);

  for (const ws of workspaces) {
    const owner = ws.users[0] ?? null;
    const ownerEmail = owner?.email?.trim().toLowerCase() || null;
    const connectedPhone = normalizePhone(ws.connectedPhone);

    if (ownerEmail) {
      await prisma.trialHistory.upsert({
        where: { email: ownerEmail },
        create: { email: ownerEmail, workspaceId: ws.id },
        update: { workspaceId: ws.id },
      });
    }

    if (connectedPhone.length >= 10) {
      await prisma.trialHistory.upsert({
        where: { phone: connectedPhone },
        create: { phone: connectedPhone, workspaceId: ws.id },
        update: { workspaceId: ws.id },
      });
    }

    const res = await syncWorkspaceToWebHub(ws.id, "workspace.created");
    console.log(
      `[Backfill WEB-HUB] ${ws.id} (${ws.name}) ->`,
      res.ok
        ? `OK (HTTP ${res.status})`
        : res.skipped
          ? "OMITIDO (faltan variables WEB_HUB_*)"
          : `ERROR (${res.status ?? "red"}): ${res.error ?? "desconocido"}`
    );
  }

  console.log("[Backfill WEB-HUB] Proceso finalizado.");
}

main()
  .catch((err) => {
    console.error("[Backfill WEB-HUB] Error fatal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
