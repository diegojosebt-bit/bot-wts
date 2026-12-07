import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { industrySupportsVehicles } from "@/lib/constants";
import { ContactsView } from "@/components/contacts/contacts-view";

export const dynamic = "force-dynamic";

export default async function ContactosPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!user.workspaceId) redirect("/superadmin");

  return (
    <ContactsView
      showVehicles={industrySupportsVehicles(user.workspaceIndustry)}
      canDelete={user.role !== "EMPLOYEE"}
    />
  );
}
