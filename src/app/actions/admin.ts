"use server";

import { Role } from "@prisma/client";
import { prisma } from "@/db/metadata/prisma";
import { requireActor } from "@/lib/auth/session";
import { runAction } from "@/lib/auth/action-wrapper";
import { assertPermission } from "@/engine/authorization/rbac";
import { listSpecs, getSpecById } from "@/engine/spec/registry";
import { correctionSpecSchema } from "@/engine/spec/schema";
import { AppError } from "@/lib/errors";

export async function listAdminSpecsAction() {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:specs");
    return listSpecs();
  });
}

export async function validateSpecAction(id: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:specs");
    const spec = await getSpecById(id);
    const parsed = correctionSpecSchema.safeParse(spec);
    return { valid: parsed.success, errors: parsed.success ? [] : parsed.error.issues };
  });
}

export async function setSpecEnabledAction(useCaseId: string, enabled: boolean) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:specs");
    await prisma.specOverride.upsert({
      where: { useCaseId },
      update: { enabled, updatedBy: actor.id },
      create: { useCaseId, enabled, updatedBy: actor.id },
    });
    return { useCaseId, enabled };
  });
}

export async function listUsersAction() {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:users");
    return prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  });
}

export async function updateUserRoleAction(userId: string, role: Role) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:users");
    if (userId === actor.id) {
      throw new AppError("FORBIDDEN", "نمی‌توانید نقش خودتان را تغییر دهید.", 403);
    }
    return prisma.user.update({
      where: { id: userId },
      data: { role },
      select: { id: true, email: true, role: true },
    });
  });
}

export async function searchAuditAction(input: {
  useCaseId?: string;
  userId?: string;
  targetRecordId?: string;
}) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "audit:view");
    return prisma.auditLog.findMany({
      where: {
        useCaseId: input.useCaseId || undefined,
        userId: input.userId || undefined,
        targetRecordId: input.targetRecordId || undefined,
      },
      orderBy: { timestamp: "desc" },
      take: 100,
    });
  });
}
