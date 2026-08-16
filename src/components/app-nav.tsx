"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckCircle2, ClipboardPen, ScrollText, Settings } from "lucide-react";
import type { Role } from "@prisma/client";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof ClipboardPen;
  roles: Role[];
};

type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    id: "work",
    label: "عملیات",
    items: [
      {
        href: "/corrections",
        label: "اصلاح داده‌ها",
        icon: ClipboardPen,
        roles: ["VIEWER", "OPERATOR", "APPROVER", "ADMIN"],
      },
      { href: "/approvals", label: "تصویب‌ها", icon: CheckCircle2, roles: ["APPROVER", "ADMIN"] },
    ],
  },
  {
    id: "oversight",
    label: "نظارت",
    items: [{ href: "/audit", label: "حسابرسی", icon: ScrollText, roles: ["VIEWER", "OPERATOR", "APPROVER", "ADMIN"] }],
  },
  {
    id: "system",
    label: "سیستم",
    items: [{ href: "/admin", label: "مدیریت", icon: Settings, roles: ["ADMIN"] }],
  },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(role)),
  })).filter((group) => group.items.length > 0);

  return (
    <nav aria-label="منوی اصلی" className="flex flex-wrap items-end gap-x-3 gap-y-3">
      {groups.map((group, groupIndex) => (
        <div key={group.id} className="flex items-end gap-3">
          {groupIndex > 0 ? (
            <div className="hidden h-10 w-px self-center bg-border sm:block" aria-hidden="true" />
          ) : null}
          <div className="space-y-1">
            <div className="px-1 text-[11px] font-medium tracking-wide text-muted-foreground">{group.label}</div>
            <div className="flex flex-wrap gap-1 rounded-lg bg-muted/70 p-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      ))}
    </nav>
  );
}
