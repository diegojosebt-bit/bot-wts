import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const dynamic = "force-dynamic";

export default async function PanelPage() {
  const user = await getSession();
  if (!user) redirect("/login?expired=1");
  if (!user.workspaceId) redirect("/superadmin");
  if (!user.onboardingCompleted) redirect("/onboarding");

  return <DashboardView />;
}