import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { INDUSTRY_MAP, industrySupportsVehicles, type WorkspaceIndustry } from "@/lib/constants";
import { CalendarView } from "@/components/calendar/calendar-view";

export const dynamic = "force-dynamic";

export default async function CalendarioPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.workspaceId) redirect("/superadmin");

  const ind = (user.workspaceIndustry as WorkspaceIndustry) || "GENERAL";
  const capacityLabel = INDUSTRY_MAP[ind]?.capacityLabel || "citas simultáneas";

  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-400">Cargando calendario...</div>}>
      <CalendarView
        showVehicles={industrySupportsVehicles(ind)}
        capacityLabel={capacityLabel}
        canDelete={user.role !== "EMPLOYEE"}
        canForce={user.role !== "EMPLOYEE"}
      />
    </Suspense>
  );
}
