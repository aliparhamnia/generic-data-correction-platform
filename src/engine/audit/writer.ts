import { Prisma } from "@prisma/client";
import { prisma } from "@/db/metadata/prisma";
import type { RequestContext } from "@/lib/request-context";

export type AuditInsert = {
  userId: string;
  username: string;
  ipAddress?: string;
  userAgent?: string;
  requestId: string;
  sessionId?: string;
  useCaseId: string;
  useCaseVersion: number;
  action: string;
  targetTable: string;
  targetRecordId: string;
  reason?: string;
  status: string;
  beforeData: Prisma.InputJsonValue;
  afterData: Prisma.InputJsonValue;
  changedFields: Prisma.InputJsonValue;
  database: string;
  durationMs?: number;
  error?: string;
};

export async function insertAuditLog(entry: AuditInsert) {
  await prisma.auditLog.create({
    data: {
      userId: entry.userId,
      username: entry.username,
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
      requestId: entry.requestId,
      sessionId: entry.sessionId,
      useCaseId: entry.useCaseId,
      useCaseVersion: entry.useCaseVersion,
      action: entry.action,
      targetTable: entry.targetTable,
      targetRecordId: entry.targetRecordId,
      reason: entry.reason,
      status: entry.status,
      beforeData: entry.beforeData,
      afterData: entry.afterData,
      changedFields: entry.changedFields,
      database: entry.database,
      durationMs: entry.durationMs,
      error: entry.error,
    },
  });
}

export function auditFromContext(
  ctx: RequestContext,
  rest: Omit<AuditInsert, "userId" | "username" | "ipAddress" | "userAgent" | "requestId" | "sessionId">,
): AuditInsert {
  return {
    userId: ctx.userId,
    username: ctx.username,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
    requestId: ctx.requestId,
    sessionId: ctx.sessionId,
    ...rest,
  };
}
