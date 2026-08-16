import { requireActor } from "@/lib/auth/session";
import { prisma } from "@/db/metadata/prisma";
import { assertPermission } from "@/engine/authorization/rbac";
import { AuditSearch } from "./audit-search";

export default async function AuditPage() {
  const { actor } = await requireActor();
  assertPermission(actor.role, "audit:view");
  const initial = await prisma.auditLog.findMany({
    orderBy: { timestamp: "desc" },
    take: 50,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">گزارش حسابرسی</h1>
        <p className="text-muted-foreground">گزارش‌ها فقط خواندنی هستند و از این برنامه قابل ویرایش یا حذف نیستند.</p>
      </div>
      <AuditSearch initial={initial} />
    </div>
  );
}
