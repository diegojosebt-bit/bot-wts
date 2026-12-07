import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { industrySupportsVehicles } from "@/lib/constants";
import { InboxView } from "@/components/inbox/inbox-view";

export const dynamic = "force-dynamic";

export default async function BandejaPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.workspaceId) redirect("/superadmin");

  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-400">Cargando bandeja...</div>}>
      <InboxView
        currentUser={{ id: user.id, name: user.name, role: user.role }}
        showVehicles={industrySupportsVehicles(user.workspaceIndustry)}
      />
    </Suspense>
  );
}
