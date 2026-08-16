import type { ReactNode } from "react";
import { signOut } from "@/lib/auth/auth";
import { Button } from "@/components/ui/button";
import { AppNav } from "@/components/app-nav";
import type { Role } from "@prisma/client";

export function AppShell({
  children,
  role,
  email,
}: {
  children: ReactNode;
  role: Role;
  email: string;
}) {
  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-40">
            <div className="font-bold">پلتفرم اصلاح داده</div>
            <div className="text-xs text-muted-foreground">
              {email} — {roleLabel(role)}
            </div>
          </div>
          <AppNav role={role} />
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <Button variant="outline" size="sm">
              خروج
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}

function roleLabel(role: Role) {
  switch (role) {
    case "VIEWER":
      return "مشاهده‌گر";
    case "OPERATOR":
      return "اپراتور";
    case "APPROVER":
      return "تصویب‌کننده";
    case "ADMIN":
      return "مدیر";
    default:
      return role;
  }
}
