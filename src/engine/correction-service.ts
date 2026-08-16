import { Prisma } from "@prisma/client";
import { assertUpdated } from "@/db/adapters/assert-updated";
import { getAdapter } from "@/db/adapters/factory";
import { prisma } from "@/db/metadata/prisma";
import { getEnabledSpec, getSpecById, listSpecs } from "@/engine/spec/registry";
import { findOperation, type CorrectionOperation, type CorrectionSpec } from "@/engine/spec/schema";
import { buildSearchConditions, searchAllowedFields } from "@/engine/search/filters";
import { assertValidProposedChanges } from "@/engine/validation/runtime";
import {
  applyChanges,
  classifyRollbackRow,
  computeChangedFields,
  recordsConflict,
  valuesEqual,
} from "@/engine/diff";
import { assertTransition, historyStatuses } from "@/engine/workflow/state-machine";
import { assertPermission, type Permission } from "@/engine/authorization/rbac";
import { auditFromContext, insertAuditLog } from "@/engine/audit/writer";
import { AppError } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logging/logger";
import { metrics } from "@/lib/logging/metrics";
import type { RequestContext } from "@/lib/request-context";
import type { Role } from "@prisma/client";

export type Actor = {
  id: string;
  email: string;
  name?: string | null;
  role: Role;
};

export type OperationPreviewInput = {
  recordIds: string[];
  proposedByRecord: Record<string, Record<string, unknown>>;
};

function requirePermission(actor: Actor, permission: Permission) {
  assertPermission(actor.role, permission);
}

function requireOperation(spec: CorrectionSpec, operationId?: string): CorrectionOperation {
  if (operationId) {
    const operation = findOperation(spec, operationId);
    if (!operation) {
      throw new AppError("OPERATION_NOT_FOUND", "عملیات پیدا نشد.", 404);
    }
    return operation;
  }
  if (spec.operations.length === 1) {
    return spec.operations[0];
  }
  throw new AppError("OPERATION_REQUIRED", "شناسه عملیات الزامی است.");
}

function adapterFor(operation: CorrectionOperation) {
  return getAdapter(operation.databaseEnv, operation.engine);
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
    approval: spec.approval,
    audit: spec.audit,
    operations: spec.operations.map((operation) => ({
      id: operation.id,
      engine: operation.engine,
      databaseEnv: operation.databaseEnv,
      search: operation.search,
      selection: operation.selection,
      editableFields: operation.editableFields,
      target: {
        table: operation.target.table,
        primaryKey: operation.target.primaryKey,
      },
    })),
  };
}

export async function searchRecords(
  actor: Actor,
  input: {
    useCaseId: string;
    filters: Record<string, unknown>;
    page?: number;
    operationId?: string;
    requestId?: string;
  },
) {
  requirePermission(actor, "usecase:search");
  const spec = await getEnabledSpec(input.useCaseId);
  const operation = requireOperation(spec, input.operationId);
  const page = Math.max(1, input.page ?? 1);
  const limit = operation.search.defaultLimit;
  const offset = (page - 1) * limit;
  const conditions = buildSearchConditions(operation, input.filters);
  const adapter = adapterFor(operation);
  const result = await adapter.findRecords({
    table: operation.target.table,
    schema: operation.target.schema,
    columns: operation.search.select,
    conditions,
    allowedFields: searchAllowedFields(operation),
    sort: operation.search.sort,
    limit,
    offset,
  });

  let requestId = input.requestId;
  if (requestId) {
    const existing = await prisma.correctionRequest.findUnique({ where: { id: requestId } });
    if (!existing || existing.createdById !== actor.id) {
      throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
    }
    if (existing.useCaseId !== spec.id) {
      throw new AppError("SPEC_MISMATCH", "مورد استفاده با درخواست هم‌خوان نیست.");
    }
    if (!["DRAFT", "SEARCHED", "PREVIEWED"].includes(existing.status)) {
      throw new AppError("INVALID_STATE", "در این وضعیت نمی‌توان دوباره جستجو کرد.", 409);
    }
    const previous =
      existing.searchParameters && typeof existing.searchParameters === "object"
        ? (existing.searchParameters as Record<string, unknown>)
        : {};
    await prisma.$transaction(async (tx) => {
      if (existing.status === "PREVIEWED") {
        await tx.correctionRequestItem.deleteMany({ where: { requestId: existing.id } });
      }
      await tx.correctionRequest.update({
        where: { id: existing.id },
        data: {
          status: "SEARCHED",
          searchParameters: {
            ...previous,
            [operation.id]: input.filters,
          } as Prisma.InputJsonValue,
        },
      });
    });
  } else {
    const request = await prisma.correctionRequest.create({
      data: {
        useCaseId: spec.id,
        useCaseVersion: spec.version,
        status: "SEARCHED",
        searchParameters: { [operation.id]: input.filters } as Prisma.InputJsonValue,
        createdById: actor.id,
      },
    });
    requestId = request.id;
  }

  return {
    requestId,
    operationId: operation.id,
    total: result.total,
    page,
    limit,
    columns: operation.search.select,
    primaryKey: operation.target.primaryKey,
    selection: operation.selection,
    rows: result.rows,
  };
}

function sanitizeProposed(
  operation: CorrectionOperation,
  proposed: Record<string, unknown>,
): Record<string, unknown> {
  const allowed = new Set(operation.editableFields.map((field) => field.field));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(proposed)) {
    if (!allowed.has(key)) {
      throw new AppError("FIELD_NOT_ALLOWED", `ستون ${key} قابل ویرایش نیست.`, 403);
    }
    const field = operation.editableFields.find((item) => item.field === key);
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

function normalizePreviewOperations(
  spec: CorrectionSpec,
  input: {
    operations?: Record<string, OperationPreviewInput>;
    recordIds?: string[];
    proposedByRecord?: Record<string, Record<string, unknown>>;
    operationId?: string;
  },
): Record<string, OperationPreviewInput> {
  if (input.operations) {
    return input.operations;
  }
  const operation = requireOperation(spec, input.operationId);
  return {
    [operation.id]: {
      recordIds: input.recordIds ?? [],
      proposedByRecord: input.proposedByRecord ?? {},
    },
  };
}

export async function previewChanges(
  actor: Actor,
  input: {
    requestId: string;
    useCaseId: string;
    operations?: Record<string, OperationPreviewInput>;
    recordIds?: string[];
    proposedByRecord?: Record<string, Record<string, unknown>>;
    operationId?: string;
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

  const operationsInput = normalizePreviewOperations(spec, input);
  const items: Array<{
    operationId: string;
    databaseEnv: string;
    targetTable: string;
    recordId: string;
    beforeData: Record<string, unknown>;
    afterData: Record<string, unknown>;
    changedFields: ReturnType<typeof computeChangedFields>;
    expectedUpdatedAt: Date | null;
  }> = [];

  for (const [operationId, payload] of Object.entries(operationsInput)) {
    const operation = requireOperation(spec, operationId);
    if (payload.recordIds.length === 0) {
      continue;
    }
    if (operation.selection.mode === "single" && payload.recordIds.length !== 1) {
      throw new AppError("SELECTION_LIMIT", "فقط یک رکورد قابل انتخاب است.");
    }
    if (payload.recordIds.length > operation.selection.maxRecords) {
      throw new AppError(
        "SELECTION_LIMIT",
        `حداکثر ${operation.selection.maxRecords} رکورد قابل انتخاب است.`,
      );
    }

    const adapter = adapterFor(operation);
    const currentRows = await adapter.findRecordsByIds({
      table: operation.target.table,
      schema: operation.target.schema,
      columns: operation.search.select,
      primaryKey: operation.target.primaryKey,
      ids: payload.recordIds,
    });
    if (currentRows.length !== payload.recordIds.length) {
      throw new AppError("RECORD_MISSING", "یکی از رکوردهای انتخاب‌شده دیگر وجود ندارد.");
    }

    for (const row of currentRows) {
      const id = String(row[operation.target.primaryKey]);
      const proposed = sanitizeProposed(operation, payload.proposedByRecord[id] ?? {});
      assertValidProposedChanges(operation, proposed, row);
      const after = applyChanges(row, proposed);
      const changed = computeChangedFields(
        row,
        after,
        operation.editableFields.map((field) => field.field),
      );
      items.push({
        operationId: operation.id,
        databaseEnv: operation.databaseEnv,
        targetTable: operation.target.table,
        recordId: id,
        beforeData: row,
        afterData: after,
        changedFields: changed,
        expectedUpdatedAt: operation.target.concurrencyField && row[operation.target.concurrencyField]
          ? new Date(String(row[operation.target.concurrencyField]))
          : null,
      });
    }
  }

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
        operationId: item.operationId,
        databaseEnv: item.databaseEnv,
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
      operationId: item.operationId,
      databaseEnv: item.databaseEnv,
      targetTable: item.targetTable,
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

  const completedOperationIds = new Set<string>();

  try {
    for (const operation of spec.operations) {
      const items = request.items.filter((item) => item.operationId === operation.id);
      if (items.length === 0) {
        continue;
      }
      const adapter = adapterFor(operation);
      await adapter.executeTransaction(async (tx) => {
        for (const item of items) {
          const currentRows = await tx.findRecordsByIds({
            table: operation.target.table,
            schema: operation.target.schema,
            columns: operation.search.select,
            primaryKey: operation.target.primaryKey,
            ids: [item.recordId],
            forUpdate: true,
          });
          const current = currentRows[0];
          if (!current) {
            throw new AppError("RECORD_MISSING", "رکورد در زمان اجرا پیدا نشد.", 409);
          }
          const before = item.beforeData as Record<string, unknown>;
          const watched = operation.search.select.filter(
            (field) => field !== operation.target.concurrencyField,
          );
          if (recordsConflict(before, current, watched)) {
            throw new AppError("CONFLICT", "داده در این فاصله تغییر کرده است. عملیات متوقف شد.", 409);
          }
          const after = item.afterData as Record<string, unknown>;
          const changes: Record<string, unknown> = {};
          for (const field of operation.editableFields.map((entry) => entry.field)) {
            if (!valuesEqual(current[field], after[field])) {
              changes[field] = after[field];
            }
          }
          if (Object.keys(changes).length === 0) {
            continue;
          }
          const updated = await tx.executeUpdate({
            table: operation.target.table,
            schema: operation.target.schema,
            primaryKey: operation.target.primaryKey,
            primaryKeyValue: item.recordId,
            changes,
            allowedUpdateFields: new Set(operation.editableFields.map((entry) => entry.field)),
            concurrencyField: operation.target.concurrencyField,
            expectedConcurrencyValue: undefined,
          });
          assertUpdated(updated);
        }
      });
      completedOperationIds.add(operation.id);
    }

    const durationMs = Date.now() - started;
    for (const item of request.items) {
      await insertAuditLog(
        auditFromContext(ctx, {
          useCaseId: spec.id,
          useCaseVersion: spec.version,
          action: "EXECUTE",
          targetTable: item.targetTable,
          targetRecordId: item.recordId,
          reason,
          status: "COMPLETED",
          beforeData: item.beforeData as Prisma.InputJsonValue,
          afterData: item.afterData as Prisma.InputJsonValue,
          changedFields: item.changedFields as Prisma.InputJsonValue,
          database: item.databaseEnv,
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
      const succeeded = completedOperationIds.has(item.operationId);
      await insertAuditLog(
        auditFromContext(ctx, {
          useCaseId: spec.id,
          useCaseVersion: spec.version,
          action: "EXECUTE",
          targetTable: item.targetTable,
          targetRecordId: item.recordId,
          reason,
          status: succeeded ? "COMPLETED" : "FAILED",
          beforeData: item.beforeData as Prisma.InputJsonValue,
          afterData: item.afterData as Prisma.InputJsonValue,
          changedFields: item.changedFields as Prisma.InputJsonValue,
          database: item.databaseEnv,
          durationMs: Date.now() - started,
          error: succeeded ? undefined : message,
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

  if (request.status === "PENDING_ROLLBACK") {
    const requesterId = request.rollbackRequestedById ?? request.createdById;
    if (requesterId === actor.id && actor.role !== "ADMIN") {
      throw new AppError("FORBIDDEN", "تصویب بازگرداندن درخواست خودتان مجاز نیست.", 403);
    }
    return executeRollback(actor, ctx, request.id, request.rollbackReason ?? request.reason ?? "approved rollback");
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

  if (request.status === "PENDING_ROLLBACK") {
    assertTransition(request.status, "COMPLETED");
    await prisma.correctionRequest.update({
      where: { id: requestId },
      data: { status: "COMPLETED", error: reason || "بازگرداندن رد شد." },
    });
    return { requestId, status: "COMPLETED" as const };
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
    request.createdById === actor.id || actor.role === "ADMIN" || actor.role === "APPROVER";
  if (!canSee) {
    throw new AppError("FORBIDDEN", "شما مجوز مشاهده این درخواست را ندارید.", 403);
  }
  return request;
}

export async function listPendingApprovals(actor: Actor) {
  requirePermission(actor, "correction:approve");
  return prisma.correctionRequest.findMany({
    where: { status: { in: ["PENDING_APPROVAL", "PENDING_ROLLBACK"] } },
    include: {
      createdBy: { select: { email: true, name: true } },
      rollbackRequestedBy: { select: { email: true, name: true } },
      items: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export type UseCaseHistoryItem = {
  id: string;
  status: "COMPLETED" | "PENDING_ROLLBACK" | "ROLLING_BACK" | "ROLLED_BACK";
  reason: string | null;
  rollbackReason: string | null;
  error: string | null;
  executedAt: string | null;
  rolledBackAt: string | null;
  createdAt: string;
  createdBy: { email: string; name: string | null };
  rolledBackBy: { email: string; name: string | null } | null;
  items: Array<{
    recordId: string;
    operationId: string;
    databaseEnv: string;
    targetTable: string;
    changedFields: ReturnType<typeof computeChangedFields>;
  }>;
};

export async function listUseCaseHistory(actor: Actor, useCaseId: string): Promise<UseCaseHistoryItem[]> {
  requirePermission(actor, "audit:view");
  const requests = await prisma.correctionRequest.findMany({
    where: {
      useCaseId,
      status: { in: historyStatuses() },
    },
    include: {
      items: true,
      createdBy: { select: { email: true, name: true } },
      rolledBackBy: { select: { email: true, name: true } },
    },
    orderBy: [{ executedAt: "desc" }, { createdAt: "desc" }],
  });

  return requests.map((request) => ({
    id: request.id,
    status: request.status as UseCaseHistoryItem["status"],
    reason: request.reason,
    rollbackReason: request.rollbackReason,
    error: request.error,
    executedAt: request.executedAt?.toISOString() ?? null,
    rolledBackAt: request.rolledBackAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
    createdBy: request.createdBy,
    rolledBackBy: request.rolledBackBy,
    items: request.items.map((item) => ({
      recordId: item.recordId,
      operationId: item.operationId,
      databaseEnv: item.databaseEnv,
      targetTable: item.targetTable,
      changedFields: item.changedFields as ReturnType<typeof computeChangedFields>,
    })),
  }));
}

export async function requestRollback(
  actor: Actor,
  ctx: RequestContext,
  input: { requestId: string; reason: string },
) {
  requirePermission(actor, "correction:submit");
  const reason = input.reason.trim();
  if (reason.length < 8) {
    throw new AppError("REASON_REQUIRED", "دلیل بازگرداندن الزامی است و باید حداقل ۸ نویسه باشد.");
  }

  const request = await prisma.correctionRequest.findUnique({ where: { id: input.requestId } });
  if (!request) {
    throw new AppError("NOT_FOUND", "درخواست اصلاح پیدا نشد.", 404);
  }
  if (request.status === "ROLLED_BACK") {
    throw new AppError("IDEMPOTENT_SKIP", "این اجرا قبلاً بازگردانده شده است.", 409);
  }
  if (request.status !== "COMPLETED") {
    throw new AppError("INVALID_STATE", "فقط درخواست‌های اجرا شده قابل بازگرداندن هستند.", 409);
  }

  const spec = await getSpecById(request.useCaseId);
  if (spec.audit.reasonRequired && !reason) {
    throw new AppError("REASON_REQUIRED", "دلیل بازگرداندن الزامی است.");
  }

  if (spec.approval.required) {
    assertTransition(request.status, "PENDING_ROLLBACK");
    const queued = await prisma.correctionRequest.updateMany({
      where: { id: request.id, status: "COMPLETED" },
      data: {
        status: "PENDING_ROLLBACK",
        rollbackReason: reason,
        rollbackRequestedById: actor.id,
        error: null,
      },
    });
    if (queued.count !== 1) {
      throw new AppError("IDEMPOTENT_SKIP", "این درخواست در وضعیت قابل بازگرداندن نیست.", 409);
    }
    return { requestId: request.id, status: "PENDING_ROLLBACK" as const };
  }

  return executeRollback(actor, ctx, request.id, reason, { requestedById: actor.id });
}

async function executeRollback(
  actor: Actor,
  ctx: RequestContext,
  requestId: string,
  reason: string,
  options?: { requestedById?: string },
) {
  const started = Date.now();
  const claimed = await prisma.correctionRequest.updateMany({
    where: {
      id: requestId,
      status: { in: ["COMPLETED", "PENDING_ROLLBACK"] },
    },
    data: {
      status: "ROLLING_BACK",
      rollbackReason: reason,
      ...(options?.requestedById ? { rollbackRequestedById: options.requestedById } : {}),
    },
  });
  if (claimed.count !== 1) {
    throw new AppError("IDEMPOTENT_SKIP", "این درخواست قبلاً بازگردانده شده یا در وضعیت قابل بازگرداندن نیست.", 409);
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
    await restoreCompleted(request.id, "نسخه مشخصات تغییر کرده است.");
    throw new AppError("SPEC_VERSION_MISMATCH", "نسخه مورد استفاده تغییر کرده است. بازگرداندن متوقف شد.");
  }

  const completedOperationIds = new Set<string>();

  try {
    for (const operation of [...spec.operations].reverse()) {
      const items = request.items.filter((item) => item.operationId === operation.id);
      if (items.length === 0) {
        continue;
      }
      const adapter = adapterFor(operation);
      const editableFields = operation.editableFields.map((entry) => entry.field);
      const watched = operation.search.select.filter(
        (field) => field !== operation.target.concurrencyField,
      );
      await adapter.executeTransaction(async (tx) => {
        for (const item of items) {
          const currentRows = await tx.findRecordsByIds({
            table: operation.target.table,
            schema: operation.target.schema,
            columns: operation.search.select,
            primaryKey: operation.target.primaryKey,
            ids: [item.recordId],
            forUpdate: true,
          });
          const current = currentRows[0];
          if (!current) {
            throw new AppError("RECORD_MISSING", "رکورد در زمان بازگرداندن پیدا نشد.", 409);
          }
          const before = asRecord(item.beforeData);
          const after = asRecord(item.afterData);
          const state = classifyRollbackRow(current, before, after, watched);
          if (state === "already_restored") {
            continue;
          }
          if (state === "conflict") {
            throw new AppError("CONFLICT", "داده در این فاصله تغییر کرده است. بازگرداندن متوقف شد.", 409);
          }
          const changes: Record<string, unknown> = {};
          for (const field of editableFields) {
            if (!valuesEqual(current[field], before[field])) {
              changes[field] = before[field];
            }
          }
          if (Object.keys(changes).length === 0) {
            continue;
          }
          const updated = await tx.executeUpdate({
            table: operation.target.table,
            schema: operation.target.schema,
            primaryKey: operation.target.primaryKey,
            primaryKeyValue: item.recordId,
            changes,
            allowedUpdateFields: new Set(editableFields),
            concurrencyField: operation.target.concurrencyField,
            expectedConcurrencyValue: undefined,
          });
          assertUpdated(updated);
        }
      });
      completedOperationIds.add(operation.id);
    }

    const durationMs = Date.now() - started;
    for (const item of request.items) {
      const before = asRecord(item.beforeData);
      const after = asRecord(item.afterData);
      await insertAuditLog(
        auditFromContext(ctx, {
          useCaseId: spec.id,
          useCaseVersion: spec.version,
          action: "ROLLBACK",
          targetTable: item.targetTable,
          targetRecordId: item.recordId,
          reason,
          status: "COMPLETED",
          beforeData: after as Prisma.InputJsonValue,
          afterData: before as Prisma.InputJsonValue,
          changedFields: item.changedFields as Prisma.InputJsonValue,
          database: item.databaseEnv,
          durationMs,
        }),
      );
    }

    await prisma.correctionRequest.update({
      where: { id: request.id },
      data: {
        status: "ROLLED_BACK",
        rolledBackAt: new Date(),
        rolledBackById: actor.id,
        rollbackReason: reason,
        error: null,
      },
    });
    logger.info(
      {
        requestId: ctx.requestId,
        userId: actor.id,
        useCaseId: spec.id,
        correctionRequestId: request.id,
        action: "ROLLBACK",
        duration: durationMs,
        status: "ROLLED_BACK",
      },
      "correction rolled back",
    );
    return { requestId: request.id, status: "ROLLED_BACK" as const };
  } catch (error) {
    const message = error instanceof AppError ? error.message : "بازگرداندن انجام نشد.";
    await restoreCompleted(request.id, message);
    for (const item of request.items) {
      const succeeded = completedOperationIds.has(item.operationId);
      const before = asRecord(item.beforeData);
      const after = asRecord(item.afterData);
      await insertAuditLog(
        auditFromContext(ctx, {
          useCaseId: spec.id,
          useCaseVersion: spec.version,
          action: "ROLLBACK",
          targetTable: item.targetTable,
          targetRecordId: item.recordId,
          reason,
          status: succeeded ? "COMPLETED" : "FAILED",
          beforeData: after as Prisma.InputJsonValue,
          afterData: before as Prisma.InputJsonValue,
          changedFields: item.changedFields as Prisma.InputJsonValue,
          database: item.databaseEnv,
          durationMs: Date.now() - started,
          error: succeeded ? undefined : message,
        }),
      ).catch(() => undefined);
    }
    logger.error(
      {
        requestId: ctx.requestId,
        userId: actor.id,
        useCaseId: spec.id,
        correctionRequestId: request.id,
        action: "ROLLBACK",
        status: "FAILED",
        error: error instanceof Error ? error.message : String(error),
      },
      "correction rollback failed",
    );
    throw error;
  }
}

async function restoreCompleted(id: string, error: string) {
  await prisma.correctionRequest.update({
    where: { id },
    data: { status: "COMPLETED", error },
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}
