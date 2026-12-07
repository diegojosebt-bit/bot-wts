import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSession();
  if (!user) {
    redirect("/login");
  }

  let businessName = "BOT WTS";
  let businessLogo: string | null = null;
  let unreadCount = 0;
  let attentionCount = 0;
  let trialInfo: {
    plan: string;
    planExpiresAt: string | null;
    monthlyAiUsed: number;
    monthlyAiLimit: number;
  } | null = null;

  if (user.workspaceId) {
    const [workspace, unreadAgg, attnCount] = await Promise.all([
      prisma.workspace.findUnique({
        where: { id: user.workspaceId },
        select: {
          plan: true,
          planExpiresAt: true,
          monthlyAiUsed: true,
          monthlyAiLimit: true,
          businessSettings: {
            select: {
              name: true,
              logoUrl: true,
            },
          },
        },
      }),
      prisma.conversation.aggregate({
        where: { workspaceId: user.workspaceId, status: "OPEN" },
        _sum: { unreadCount: true },
      }),
      prisma.conversation.count({
        where: { workspaceId: user.workspaceId, status: "OPEN", needsAttention: true },
      }),
    ]);
    businessName = workspace?.businessSettings?.name || user.workspaceName || "Mi Negocio";
    businessLogo = workspace?.businessSettings?.logoUrl ?? null;
    unreadCount = unreadAgg._sum.unreadCount || 0;
    attentionCount = attnCount;
    if (workspace) {
      trialInfo = {
        plan: workspace.plan,
        planExpiresAt: workspace.planExpiresAt ? workspace.planExpiresAt.toISOString() : null,
        monthlyAiUsed: workspace.monthlyAiUsed,
        monthlyAiLimit: workspace.monthlyAiLimit,
      };
    }
  }

  return (
    <AppShell
      user={user}
      businessName={businessName}
      businessLogo={businessLogo}
      unreadCount={unreadCount}
      attentionCount={attentionCount}
      trialInfo={trialInfo}
    >
      {children}
    </AppShell>
  );
}
