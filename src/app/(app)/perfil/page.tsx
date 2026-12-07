import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ProfileView } from "@/components/profile/profile-view";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  return (
    <ProfileView
      initialName={user.name}
      email={user.email}
      role={user.role}
      workspaceName={user.workspaceName}
    />
  );
}
