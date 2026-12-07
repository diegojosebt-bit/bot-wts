import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, getPlanLimits, type WorkspaceIndustry } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.workspaceId) redirect("/superadmin");

  const [workspace, business, servicesCount] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { plan: true } }),
    prisma.businessSettings.findUnique({ where: { workspaceId: user.workspaceId } }),
    prisma.service.count({ where: { workspaceId: user.workspaceId } }),
  ]);

  const limits = getPlanLimits(workspace?.plan);

  return (
    <OnboardingWizard
      initialBusinessName={business?.name || user.workspaceName || "Mi Negocio"}
      initialPhone={business?.phone || ""}
      initialAddress={business?.address || ""}
      initialTimezone={business?.timezone || DEFAULT_TIMEZONE}
      initialCurrency={business?.currency || DEFAULT_CURRENCY}
      maxCapacityAllowed={limits.maxCapacity}
      planLabel={limits.label}
      industry={(user.workspaceIndustry as WorkspaceIndustry) || "GENERAL"}
      servicesCount={servicesCount}
    />
  );
}
