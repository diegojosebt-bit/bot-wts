import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AssistantSettingsView } from "@/components/ai/assistant-settings-view";

export const dynamic = "force-dynamic";

export default async function AsistentePage() {
  const user = await getSession();
  if (!user || !user.workspaceId || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) {
    redirect("/");
  }
  return (
    <Suspense fallback={null}>
      <AssistantSettingsView />
    </Suspense>
  );
}
