import type { CorrectionSpec } from "@/engine/spec/schema";
import { AppError } from "@/lib/errors";
import type { Condition } from "@/engine/spec/schema";

export type UserFilterInput = Record<string, unknown>;

export function buildSearchConditions(spec: CorrectionSpec, filters: UserFilterInput): Condition[] {
  const conditions: Condition[] = [...spec.search.baseConditions];

  for (const allowed of spec.search.allowedFilters) {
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
    if (!spec.search.allowedFilters.some((filter) => filter.field === key)) {
      if (filters[key] === undefined || filters[key] === null || filters[key] === "") {
        continue;
      }
      throw new AppError("FIELD_NOT_ALLOWED", "فیلتر غیرمجاز ارسال شده است.", 403);
    }
  }

  return conditions;
}

export function searchAllowedFields(spec: CorrectionSpec): Set<string> {
  return new Set([
    ...spec.search.select,
    ...spec.search.allowedFilters.map((filter) => filter.field),
    ...spec.search.baseConditions.map((condition) => condition.field),
    spec.target.primaryKey,
    spec.target.concurrencyField,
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
