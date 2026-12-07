import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SuperAdminView } from "@/components/superadmin/superadmin-view";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const user = await getSession();
  if (!user || user.role !== "SUPER_ADMIN") redirect("/");
  return <SuperAdminView />;
}
