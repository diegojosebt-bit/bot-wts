import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { BusinessView } from "@/components/business/business-view";

export const dynamic = "force-dynamic";

export default async function NegocioPage() {
  const user = await getSession();
  if (!user || !user.workspaceId || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) {
    redirect("/");
  }
  return <BusinessView />;
}
