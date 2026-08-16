import type { CorrectionOperation } from "@/engine/spec/schema";
import { AppError } from "@/lib/errors";
import type { Condition } from "@/engine/spec/schema";

export type UserFilterInput = Record<string, unknown>;

export function buildSearchConditions(
  operation: CorrectionOperation,
  filters: UserFilterInput,
): Condition[] {
  const conditions: Condition[] = [...operation.search.baseConditions];

  for (const allowed of operation.search.allowedFilters) {
    const raw = filters[allowed.field];
    const empty = raw === undefined || raw === null || raw === "";
    if (allowed.required && empty) {
      throw new AppError("FILTER_REQUIRED", `فیلتر ${allowed.label ?? allowed.field} الزامی است.`);
    }
    if (empty) {
      continue;
    }
    conditions.push({
      field: allowed.field,
      operator: allowed.operator,
      value: coerceFilterValue(allowed.type, raw),
    });
  }

  for (const key of Object.keys(filters)) {
    if (!operation.search.allowedFilters.some((filter) => filter.field === key)) {
      if (filters[key] === undefined || filters[key] === null || filters[key] === "") {
        continue;
      }
      throw new AppError("FIELD_NOT_ALLOWED", "فیلتر غیرمجاز ارسال شده است.", 403);
    }
  }

  return conditions;
}

export function searchAllowedFields(operation: CorrectionOperation): Set<string> {
  return new Set([
    ...operation.search.select,
    ...operation.search.allowedFilters.map((filter) => filter.field),
    ...operation.search.baseConditions.map((condition) => condition.field),
    operation.target.primaryKey,
    operation.target.concurrencyField,
  ]);
}

function coerceFilterValue(type: string, raw: unknown): unknown {
  if (type === "number") {
    const num = typeof raw === "number" ? raw : Number(raw);
    if (Number.isNaN(num)) {
      throw new AppError("INVALID_FILTER", "مقدار عددی نامعتبر است.");
    }
    return num;
  }
  if (type === "boolean") {
    if (typeof raw === "boolean") return raw;
    if (raw === "true") return true;
    if (raw === "false") return false;
    throw new AppError("INVALID_FILTER", "مقدار بولی نامعتبر است.");
  }
  return raw;
}
