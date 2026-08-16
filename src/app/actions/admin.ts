"use server";

import bcrypt from "bcryptjs";
import { Role } from "@prisma/client";
import { prisma } from "@/db/metadata/prisma";
import { requireActor } from "@/lib/auth/session";
import { runAction } from "@/lib/auth/action-wrapper";
import { assertPermission } from "@/engine/authorization/rbac";
import { listSpecs, getSpecById, getSpecJsonForDownload } from "@/engine/spec/registry";
import { correctionSpecSchema } from "@/engine/spec/schema";
import { AppError } from "@/lib/errors";
import { assertPasswordPolicy } from "@/lib/auth/password-policy";
import { auditFromContext, insertAuditLog } from "@/engine/audit/writer";
import { logger } from "@/lib/logging/logger";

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

export async function downloadSpecJsonAction(id: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:specs");
    return getSpecJsonForDownload(id);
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

export async function resetUserPasswordAction(userId: string, newPassword: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, async () => {
    assertPermission(actor.role, "admin:users");
    assertPasswordPolicy(newPassword);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user) {
      throw new AppError("NOT_FOUND", "کاربر پیدا نشد.", 404);
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    await insertAuditLog(
      auditFromContext(ctx, {
        useCaseId: "admin",
        useCaseVersion: 0,
        action: "PASSWORD_RESET",
        targetTable: "User",
        targetRecordId: user.id,
        reason: `بازنشانی رمز عبور برای ${user.email}`,
        status: "SUCCESS",
        beforeData: {},
        afterData: { passwordReset: true },
        changedFields: ["passwordHash"],
        database: "APP",
      }),
    );
    logger.info({ requestId: ctx.requestId, actorId: actor.id, targetUserId: user.id }, "admin reset user password");
    return { id: user.id, email: user.email };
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
