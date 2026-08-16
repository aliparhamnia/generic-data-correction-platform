import { requireActor } from "@/lib/auth/session";
import { assertPermission } from "@/engine/authorization/rbac";
import { listSpecs } from "@/engine/spec/registry";
import { prisma } from "@/db/metadata/prisma";
import { SpecAdmin } from "./spec-admin";
import { UserAdmin } from "./user-admin";

export default async function AdminPage() {
  const { actor } = await requireActor();
  assertPermission(actor.role, "admin:specs");
  const specs = await listSpecs();
  const users = await prisma.user.findMany({
    select: { id: true, email: true, name: true, role: true },
    orderBy: { email: "asc" },
  });

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-bold">مدیریت</h1>
        <p className="text-muted-foreground">
          فعال/غیرفعال‌سازی مشخصات، دانلود JSON برای بررسی، اعتبارسنجی، مدیریت نقش‌ها و بازنشانی رمز عبور. هیچ کنسول
          SQL وجود ندارد.
        </p>
      </div>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">موارد استفاده</h2>
        <SpecAdmin items={specs} />
      </section>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">کاربران و نقش‌ها</h2>
        <UserAdmin users={users} />
      </section>
    </div>
  );
}
