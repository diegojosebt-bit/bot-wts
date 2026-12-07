import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { UsersView } from "@/components/users/users-view";

export const dynamic = "force-dynamic";

export default async function UsuariosPage() {
  const user = await getSession();
  if (!user || !user.workspaceId || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) {
    redirect("/");
  }
  return <UsersView />;
}
