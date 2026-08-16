export type FieldChange = {
  field: string;
  before: unknown;
  after: unknown;
};

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    const left = a instanceof Date ? a.getTime() : new Date(String(a)).getTime();
    const right = b instanceof Date ? b.getTime() : new Date(String(b)).getTime();
    if (!Number.isNaN(left) && !Number.isNaN(right)) {
      return left === right;
    }
  }
  if (typeof a === "object" || typeof b === "object") {
    return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
  }
  return a === b || String(a) === String(b);
}

function normalize(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return value;
}

export function computeChangedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: string[],
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of fields) {
    if (!valuesEqual(before[field], after[field])) {
      changes.push({ field, before: before[field], after: after[field] });
    }
  }
  return changes;
}

export function applyChanges(
  current: Record<string, unknown>,
  proposed: Record<string, unknown>,
): Record<string, unknown> {
  return { ...current, ...proposed };
}

export function recordsConflict(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
  fields: string[],
): boolean {
  return computeChangedFields(expected, actual, fields).length > 0;
}

export type RollbackRowState = "already_restored" | "ready" | "conflict";

export function classifyRollbackRow(
  current: Record<string, unknown>,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: string[],
): RollbackRowState {
  if (!recordsConflict(before, current, fields)) {
    return "already_restored";
  }
  if (!recordsConflict(after, current, fields)) {
    return "ready";
  }
  return "conflict";
}
