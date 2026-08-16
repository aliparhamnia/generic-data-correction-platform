import { Prisma } from "@prisma/client";
import { PostgresAdapter, assertUpdated } from "@/db/adapters/postgres-adapter";
import { prisma } from "@/db/metadata/prisma";
import { getEnabledSpec, getSpecById, listSpecs } from "@/engine/spec/registry";
import { buildSearchConditions, searchAllowedFields } from "@/engine/search/filters";
import { assertValidProposedChanges } from "@/engine/validation/runtime";
import { applyChanges, computeChangedFields, recordsConflict, valuesEqual } from "@/engine/diff";
import { assertTransition } from "@/engine/workflow/state-machine";
import { assertPermission, type Permission } from "@/engine/authorization/rbac";
import { auditFromContext, insertAuditLog } from "@/engine/audit/writer";
import { AppError } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logging/logger";
import { metrics } from "@/lib/logging/metrics";
import type { RequestContext } from "@/lib/request-context";
import type { CorrectionSpec } from "@/engine/spec/schema";
import type { Role } from "@prisma/client";

const adapter = new PostgresAdapter();

export type Actor = {
  id: string;
  email: string;
  name?: string | null;
  role: Role;
};

function requirePermission(actor: Actor, permission: Permission) {
  assertPermission(actor.role, permission);
}

export async function listUseCases(actor: Actor) {
  requirePermission(actor, "usecase:view");
  const loaded = await listSpecs();
  return loaded.flatMap((item) => {
    if (!item.valid || !item.spec.enabled) {
      return [];
    }
    return [
      {
        id: item.spec.id,
        name: item.spec.name,
        description: item.spec.description,
        version: item.spec.version,
        approvalRequired: item.spec.approval.required,
      },
    ];
  });
}

export async function getUseCase(actor: Actor, id: string) {
  requirePermission(actor, "usecase:view");
  const spec = await getEnabledSpec(id);
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    version: spec.version,
    search: spec.search,
    selection: spec.selection,
    editableFields: spec.editableFields,
    approval: spec.approval,
    audit: spec.audit,
    target: {
      table: spec.target.table,
      primaryKey: spec.target.primaryKey,
    },
  };
}

export async function searchRecords(
  actor: Actor,
  input: { useCaseId: string; filters: Record<string, unknown>; page?: number },
) {
  requirePermission(actor, "usecase:search");
  const spec = await getEnabledSpec(input.useCaseId);
  const page = Math.max(1, input.page ?? 1);
  const limit = spec.search.defaultLimit;
  const offset = (page - 1) * limit;
  const conditions = buildSearchConditions(spec, input.filters);
  const result = await adapter.findRecords({
    table: spec.target.table,
    schema: spec.target.schema,
    columns: spec.search.select,
    conditions,
    allowedFields: searchAllowedFields(spec),
    sort: spec.search.sort,
    limit,
    offset,
  });

  const request = await prisma.correctionRequest.create({
    data: {
      useCaseId: spec.id,
      useCaseVersion: spec.version,
      status: "SEARCHED",
      searchParameters: input.filters as Prisma.InputJsonValue,
      createdById: actor.id,
    },
  });

  return {
    requestId: request.id,
    total: result.total,
    page,
    limit,
    columns: spec.search.select,
    primaryKey: spec.target.primaryKey,
    selection: spec.selection,
    rows: result.rows,
  };
}

function sanitizeProposed(
  spec: CorrectionSpec,
  proposed: Record<string, unknown>,
): Record<string, unknown> {
  const allowed = new Set(spec.editableFields.map((field) => field.field));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(proposed)) {
    if (!allowed.has(key)) {
      throw new AppError("FIELD_NOT_ALLOWED", `ستون ${key} قابل ویرایش نیست.`, 403);
    }
    const field = spec.editableFields.find((item) => item.field === key);
    if (field?.type === "number" && value !== null && value !== "") {
      out[key] = Number(value);
    } else if (field?.type === "boolean") {
      out[key] = value === true || value === "true";
    } else {
      out[key] = value;
    }
  }
  return out;
}

export async function previewChanges(
  actor: Actor,
  input: {
    requestId: string;
    useCaseId: string;
    recordIds: string[];
    proposedByRecord: Record<string, Record<string, unknown>>;
  },
) {
  requirePermission(actor, "correction:preview");
  const spec = await getEnabledSpec(input.useCaseId);
  const request = await prisma.correctionRequest.findUnique({ where: { id: input.requestId } });
  if (!request || request.createdById !== actor.id) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }
  if (request.useCaseId !== spec.id) {
    throw new AppError("SPEC_MISMATCH", "مورد استفاده با درخواست هم‌خوان نیست.");
  }

  if (input.recordIds.length === 0) {
    throw new AppError("NO_RECORDS", "حداقل یک رکورد را انتخاب کنید.");
  }
  if (spec.selection.mode === "single" && input.recordIds.length !== 1) {
    throw new AppError("SELECTION_LIMIT", "فقط یک رکورد قابل انتخاب است.");
  }
  if (input.recordIds.length > spec.selection.maxRecords) {
    throw new AppError("SELECTION_LIMIT", `حداکثر ${spec.selection.maxRecords} رکورد قابل انتخاب است.`);
  }

  const currentRows = await adapter.findRecordsByIds({
    table: spec.target.table,
    schema: spec.target.schema,
    columns: spec.search.select,
    primaryKey: spec.target.primaryKey,
    ids: input.recordIds,
  });
  if (currentRows.length !== input.recordIds.length) {
    throw new AppError("RECORD_MISSING", "یکی از رکوردهای انتخاب‌شده دیگر وجود ندارد.");
  }

  const items = currentRows.map((row) => {
    const id = String(row[spec.target.primaryKey]);
    const proposed = sanitizeProposed(spec, input.proposedByRecord[id] ?? {});
    assertValidProposedChanges(spec, proposed, row);
    const after = applyChanges(row, proposed);
    const changed = computeChangedFields(row, after, spec.editableFields.map((field) => field.field));
    return {
      targetTable: spec.target.table,
      recordId: id,
      beforeData: row,
      afterData: after,
      changedFields: changed,
      expectedUpdatedAt: row[spec.target.concurrencyField] ? new Date(String(row[spec.target.concurrencyField])) : null,
    };
  });

  const recordsWithChanges = items.filter((item) => item.changedFields.length > 0);
  if (recordsWithChanges.length === 0) {
    throw new AppError("NO_CHANGES", "هیچ تغییری نسبت به مقدار فعلی وجود ندارد.");
  }

  const totalFieldChanges = recordsWithChanges.reduce((sum, item) => sum + item.changedFields.length, 0);
  if (totalFieldChanges > getEnv().MAX_CHANGED_FIELDS) {
    throw new AppError("CHANGE_LIMIT", "تعداد فیلدهای تغییر یافته از حد مجاز بیشتر است.");
  }

  if (request.status !== "PREVIEWED") {
    assertTransition(request.status, "PREVIEWED");
  }

  await prisma.$transaction(async (tx) => {
    await tx.correctionRequestItem.deleteMany({ where: { requestId: request.id } });
    await tx.correctionRequestItem.createMany({
      data: items.map((item) => ({
        requestId: request.id,
        targetTable: item.targetTable,
        recordId: item.recordId,
        beforeData: item.beforeData as Prisma.InputJsonValue,
        afterData: item.afterData as Prisma.InputJsonValue,
        changedFields: item.changedFields as Prisma.InputJsonValue,
        expectedUpdatedAt: item.expectedUpdatedAt,
      })),
    });
    await tx.correctionRequest.update({
      where: { id: request.id },
      data: { status: "PREVIEWED" },
    });
  });

  return {
    requestId: request.id,
    selectedRecords: items.length,
    recordsWithChanges: recordsWithChanges.length,
    totalFieldChanges,
    approvalRequired: spec.approval.required,
    items: recordsWithChanges.map((item) => ({
      recordId: item.recordId,
      beforeData: item.beforeData,
      afterData: item.afterData,
      changedFields: item.changedFields,
    })),
  };
}

async function executeRequest(actor: Actor, ctx: RequestContext, requestId: string, reason: string) {
  const started = Date.now();
  const claimed = await prisma.correctionRequest.updateMany({
    where: {
      id: requestId,
      status: { in: ["PREVIEWED", "APPROVED"] },
    },
    data: { status: "EXECUTING" },
  });
  if (claimed.count !== 1) {
    throw new AppError("IDEMPOTENT_SKIP", "این درخواست قبلاً اجرا شده یا در وضعیت قابل اجرا نیست.", 409);
  }

  const request = await prisma.correctionRequest.findUnique({
    where: { id: requestId },
    include: { items: true },
  });
  if (!request) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }

  const spec = await getSpecById(request.useCaseId);
  if (spec.version !== request.useCaseVersion) {
    await failRequest(request.id, "نسخه مشخصات تغییر کرده است.");
    throw new AppError("SPEC_VERSION_MISMATCH", "نسخه مورد استفاده تغییر کرده است. عملیات متوقف شد.");
  }

  try {
    await adapter.executeTransaction(async (tx) => {
      for (const item of request.items) {
        const currentRows = await tx.findRecordsByIds({
          table: spec.target.table,
          schema: spec.target.schema,
          columns: spec.search.select,
          primaryKey: spec.target.primaryKey,
          ids: [item.recordId],
          forUpdate: true,
        });
        const current = currentRows[0];
        if (!current) {
          throw new AppError("RECORD_MISSING", "رکورد در زمان اجرا پیدا نشد.", 409);
        }
        const before = item.beforeData as Record<string, unknown>;
        const watched = spec.search.select.filter((field) => field !== spec.target.concurrencyField);
        if (recordsConflict(before, current, watched)) {
          throw new AppError("CONFLICT", "داده در این فاصله تغییر کرده است. عملیات متوقف شد.", 409);
        }
        const after = item.afterData as Record<string, unknown>;
        const changes: Record<string, unknown> = {};
        for (const field of spec.editableFields.map((entry) => entry.field)) {
          if (!valuesEqual(current[field], after[field])) {
            changes[field] = after[field];
          }
        }
        if (Object.keys(changes).length === 0) {
          continue;
        }
        const updated = await tx.executeUpdate({
          table: spec.target.table,
          schema: spec.target.schema,
          primaryKey: spec.target.primaryKey,
          primaryKeyValue: item.recordId,
          changes,
          allowedUpdateFields: new Set(spec.editableFields.map((entry) => entry.field)),
          concurrencyField: spec.target.concurrencyField,
          expectedConcurrencyValue: undefined,
        });
        assertUpdated(updated);
      }
    });

    const durationMs = Date.now() - started;
    for (const item of request.items) {
      await insertAuditLog(
        auditFromContext(ctx, {
          useCaseId: spec.id,
          useCaseVersion: spec.version,
          action: "EXECUTE",
          targetTable: spec.target.table,
          targetRecordId: item.recordId,
          reason,
          status: "COMPLETED",
          beforeData: item.beforeData as Prisma.InputJsonValue,
          afterData: item.afterData as Prisma.InputJsonValue,
          changedFields: item.changedFields as Prisma.InputJsonValue,
          database: "target",
          durationMs,
        }),
      );
    }

    await prisma.correctionRequest.update({
      where: { id: request.id },
      data: { status: "COMPLETED", executedAt: new Date(), reason },
    });
    metrics.increment("correction_requests_successful");
    metrics.observe("correction_execution_duration", durationMs);
    logger.info(
      {
        requestId: ctx.requestId,
        userId: actor.id,
        useCaseId: spec.id,
        correctionRequestId: request.id,
        action: "EXECUTE",
        duration: durationMs,
        status: "COMPLETED",
      },
      "correction executed",
    );
    return { requestId: request.id, status: "COMPLETED" as const };
  } catch (error) {
    const message = error instanceof AppError ? error.message : "عملیات انجام نشد.";
    await failRequest(request.id, message);
    for (const item of request.items) {
      await insertAuditLog(
        auditFromContext(ctx, {
          useCaseId: spec.id,
          useCaseVersion: spec.version,
          action: "EXECUTE",
          targetTable: spec.target.table,
          targetRecordId: item.recordId,
          reason,
          status: "FAILED",
          beforeData: item.beforeData as Prisma.InputJsonValue,
          afterData: item.afterData as Prisma.InputJsonValue,
          changedFields: item.changedFields as Prisma.InputJsonValue,
          database: "target",
          durationMs: Date.now() - started,
          error: message,
        }),
      ).catch(() => undefined);
    }
    metrics.increment("correction_requests_failed");
    logger.error(
      {
        requestId: ctx.requestId,
        userId: actor.id,
        useCaseId: spec.id,
        correctionRequestId: request.id,
        action: "EXECUTE",
        status: "FAILED",
        error: error instanceof Error ? error.message : String(error),
      },
      "correction execute failed",
    );
    throw error;
  }
}

async function failRequest(id: string, error: string) {
  await prisma.correctionRequest.update({
    where: { id },
    data: { status: "FAILED", error },
  });
}

export async function confirmChanges(
  actor: Actor,
  ctx: RequestContext,
  input: { requestId: string; reason: string },
) {
  requirePermission(actor, "correction:submit");
  const reason = input.reason.trim();
  if (reason.length < 8) {
    throw new AppError("REASON_REQUIRED", "دلیل تغییر الزامی است و باید حداقل ۸ نویسه باشد.");
  }

  const request = await prisma.correctionRequest.findUnique({ where: { id: input.requestId } });
  if (!request || request.createdById !== actor.id) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }
  const spec = await getSpecById(request.useCaseId);
  if (spec.audit.reasonRequired && !reason) {
    throw new AppError("REASON_REQUIRED", "دلیل تغییر الزامی است.");
  }

  metrics.increment("correction_requests_total");

  if (spec.approval.required) {
    assertTransition(request.status, "PENDING_APPROVAL");
    await prisma.correctionRequest.update({
      where: { id: request.id },
      data: { status: "PENDING_APPROVAL", reason },
    });
    return { requestId: request.id, status: "PENDING_APPROVAL" as const };
  }

  return executeRequest(actor, ctx, request.id, reason);
}

export async function approveRequest(actor: Actor, ctx: RequestContext, requestId: string) {
  requirePermission(actor, "correction:approve");
  const request = await prisma.correctionRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }
  if (request.createdById === actor.id && actor.role !== "ADMIN") {
    throw new AppError("FORBIDDEN", "تصویب درخواست خودتان مجاز نیست.", 403);
  }
  assertTransition(request.status, "APPROVED");
  await prisma.correctionRequest.update({
    where: { id: requestId },
    data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
  });
  return executeRequest(actor, ctx, requestId, request.reason ?? "approved");
}

export async function rejectRequest(actor: Actor, requestId: string, reason: string) {
  requirePermission(actor, "correction:approve");
  const request = await prisma.correctionRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }
  assertTransition(request.status, "REJECTED");
  await prisma.correctionRequest.update({
    where: { id: requestId },
    data: { status: "REJECTED", error: reason, approvedById: actor.id, approvedAt: new Date() },
  });
  metrics.increment("correction_requests_rejected");
  return { requestId, status: "REJECTED" as const };
}

export async function getRequest(actor: Actor, requestId: string) {
  requirePermission(actor, "usecase:view");
  const request = await prisma.correctionRequest.findUnique({
    where: { id: requestId },
    include: {
      items: true,
      createdBy: { select: { id: true, email: true, name: true } },
      approvedBy: { select: { id: true, email: true, name: true } },
    },
  });
  if (!request) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }
  const canSee =
    request.createdById === actor.id ||
    actor.role === "ADMIN" ||
    actor.role === "APPROVER";
  if (!canSee) {
    throw new AppError("FORBIDDEN", "شما مجوز مشاهده این درخواست را ندارید.", 403);
  }
  return request;
}

export async function listPendingApprovals(actor: Actor) {
  requirePermission(actor, "correction:approve");
  return prisma.correctionRequest.findMany({
    where: { status: "PENDING_APPROVAL" },
    include: {
      createdBy: { select: { email: true, name: true } },
      items: true,
    },
    orderBy: { createdAt: "desc" },
  });
}
