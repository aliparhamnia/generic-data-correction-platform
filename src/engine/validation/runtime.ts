import type { CorrectionOperation, ValidationRule } from "@/engine/spec/schema";
import { AppError } from "@/lib/errors";
import { isImmutableColumn } from "@/lib/security/identifiers";

export type ValidationIssue = {
  field?: string;
  message: string;
};

function matches(actual: unknown, operator: string, expected: unknown): boolean {
  switch (operator) {
    case "equals":
      return actual === expected || String(actual) === String(expected);
    case "notEquals":
      return actual !== expected && String(actual) !== String(expected);
    case "greaterThan":
      return Number(actual) > Number(expected);
    case "lessThan":
      return Number(actual) < Number(expected);
    case "greaterThanOrEqual":
      return Number(actual) >= Number(expected);
    case "lessThanOrEqual":
      return Number(actual) <= Number(expected);
    case "isNull":
      return actual === null || actual === undefined;
    case "isNotNull":
      return actual !== null && actual !== undefined;
    default:
      return String(actual) === String(expected);
  }
}

function applySimpleRule(
  rule: Extract<ValidationRule, { type: string; field: string }>,
  values: Record<string, unknown>,
): ValidationIssue | null {
  const value = values[rule.field];
  switch (rule.type) {
    case "required":
      if (value === undefined || value === null || value === "") {
        return { field: rule.field, message: rule.message ?? `فیلد ${rule.field} الزامی است.` };
      }
      return null;
    case "nullable":
      return null;
    case "min":
      if (Number(value) < Number(rule.value)) {
        return { field: rule.field, message: rule.message ?? `مقدار ${rule.field} کمتر از حد مجاز است.` };
      }
      return null;
    case "max":
      if (Number(value) > Number(rule.value)) {
        return { field: rule.field, message: rule.message ?? `مقدار ${rule.field} بیشتر از حد مجاز است.` };
      }
      return null;
    case "minLength":
      if (String(value ?? "").length < Number(rule.value)) {
        return { field: rule.field, message: rule.message ?? `طول ${rule.field} کمتر از حد مجاز است.` };
      }
      return null;
    case "maxLength":
      if (String(value ?? "").length > Number(rule.value)) {
        return { field: rule.field, message: rule.message ?? `طول ${rule.field} بیشتر از حد مجاز است.` };
      }
      return null;
    case "regex":
      if (rule.pattern && !new RegExp(rule.pattern).test(String(value ?? ""))) {
        return { field: rule.field, message: rule.message ?? `قالب ${rule.field} نامعتبر است.` };
      }
      return null;
    case "enum":
      if (rule.values && !rule.values.map(String).includes(String(value))) {
        return { field: rule.field, message: rule.message ?? `مقدار ${rule.field} در فهرست مجاز نیست.` };
      }
      return null;
    case "type":
      return null;
    default:
      return null;
  }
}

export function validateProposedChanges(
  operation: CorrectionOperation,
  proposed: Record<string, unknown>,
  current: Record<string, unknown>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const editable = new Map(operation.editableFields.map((field) => [field.field, field]));

  for (const key of Object.keys(proposed)) {
    if (!editable.has(key) || isImmutableColumn(key) || key === operation.target.primaryKey) {
      issues.push({ field: key, message: `ستون ${key} قابل ویرایش نیست.` });
    }
  }

  const merged: Record<string, unknown> = { ...current, ...proposed };

  for (const field of operation.editableFields) {
    const value = merged[field.field];
    if (field.required && (value === undefined || value === null || value === "")) {
      issues.push({ field: field.field, message: `${field.label} الزامی است.` });
    }
    if (field.options && value !== undefined && value !== null && !field.options.includes(String(value))) {
      issues.push({ field: field.field, message: `${field.label} باید یکی از مقادیر مجاز باشد.` });
    }
    if (field.type === "number" && value !== undefined && value !== null && Number.isNaN(Number(value))) {
      issues.push({ field: field.field, message: `${field.label} باید عدد باشد.` });
    }
    if (field.type === "boolean" && value !== undefined && value !== null && typeof value !== "boolean") {
      issues.push({ field: field.field, message: `${field.label} باید بولی باشد.` });
    }
  }

  for (const rule of operation.validation) {
    if (rule.type === "conditional") {
      if (matches(merged[rule.when.field], rule.when.operator, rule.when.value)) {
        for (const inner of rule.rules) {
          if (!matches(merged[inner.field], inner.operator, inner.value)) {
            issues.push({
              field: inner.field,
              message: rule.message ?? "شرط وابسته برقرار نیست.",
            });
          }
        }
      }
      continue;
    }
    const issue = applySimpleRule(rule, merged);
    if (issue) {
      issues.push(issue);
    }
  }

  return issues;
}

export function assertValidProposedChanges(
  operation: CorrectionOperation,
  proposed: Record<string, unknown>,
  current: Record<string, unknown>,
) {
  const issues = validateProposedChanges(operation, proposed, current);
  if (issues.length > 0) {
    throw new AppError("VALIDATION_FAILED", issues.map((issue) => issue.message).join(" "));
  }
}
