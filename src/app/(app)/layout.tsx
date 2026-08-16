import type { ReactNode } from "react";
import { auth } from "@/lib/auth/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { parseRole } from "@/engine/authorization/rbac";

export default async function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  return (
    <AppShell role={parseRole(session.user.role)} email={session.user.email ?? ""}>
      {children}
    </AppShell>
  );
}
