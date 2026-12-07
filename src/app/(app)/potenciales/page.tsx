import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { LeadsKanban } from "@/components/leads/leads-kanban";

export const dynamic = "force-dynamic";

export default async function PotencialesPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.workspaceId) redirect("/superadmin");

  return <LeadsKanban canDelete={user.role !== "EMPLOYEE"} />;
}
