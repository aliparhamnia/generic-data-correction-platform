import type { Condition, Operator } from "@/engine/spec/schema";
import { quoteIdent } from "@/lib/security/identifiers";
import { AppError } from "@/lib/errors";

export type BoundQuery = {
  sql: string;
  params: unknown[];
};

const OPERATOR_SQL: Record<
  Operator,
  (column: string, params: unknown[], value: unknown) => string
> = {
  equals: (column, params, value) => {
    params.push(value);
    return `${column} = $${params.length}`;
  },
  notEquals: (column, params, value) => {
    params.push(value);
    return `${column} <> $${params.length}`;
  },
  contains: (column, params, value) => {
    params.push(`%${String(value)}%`);
    return `${column}::text LIKE $${params.length}`;
  },
  startsWith: (column, params, value) => {
    params.push(`${String(value)}%`);
    return `${column}::text LIKE $${params.length}`;
  },
  endsWith: (column, params, value) => {
    params.push(`%${String(value)}`);
    return `${column}::text LIKE $${params.length}`;
  },
  greaterThan: (column, params, value) => {
    params.push(value);
    return `${column} > $${params.length}`;
  },
  lessThan: (column, params, value) => {
    params.push(value);
    return `${column} < $${params.length}`;
  },
  greaterThanOrEqual: (column, params, value) => {
    params.push(value);
    return `${column} >= $${params.length}`;
  },
  lessThanOrEqual: (column, params, value) => {
    params.push(value);
    return `${column} <= $${params.length}`;
  },
  in: (column, params, value) => {
    if (!Array.isArray(value) || value.length === 0) {
      throw new AppError("INVALID_FILTER", "عملگر in به آرایه غیرخالی نیاز دارد.");
    }
    const placeholders = value.map((item) => {
      params.push(item);
      return `$${params.length}`;
    });
    return `${column} IN (${placeholders.join(", ")})`;
  },
  isNull: (column) => `${column} IS NULL`,
  isNotNull: (column) => `${column} IS NOT NULL`,
  between: (column, params, value) => {
    if (!Array.isArray(value) || value.length !== 2) {
      throw new AppError("INVALID_FILTER", "عملگر between به دو مقدار نیاز دارد.");
    }
    params.push(value[0], value[1]);
    return `${column} BETWEEN $${params.length - 1} AND $${params.length}`;
  },
};

export function buildWhereClause(
  conditions: Condition[],
  allowedFields: Set<string>,
  params: unknown[] = [],
): string | null {
  if (conditions.length === 0) {
    return null;
  }
  const parts = conditions.map((condition) => {
    if (!allowedFields.has(condition.field)) {
      throw new AppError("FIELD_NOT_ALLOWED", "فیلتر روی ستون غیرمجاز مجاز نیست.", 403);
    }
    const column = quoteIdent(condition.field);
    return OPERATOR_SQL[condition.operator](column, params, condition.value);
  });
  return parts.join(" AND ");
}

export function buildSelectQuery(input: {
  table: string;
  schema?: string;
  columns: string[];
  conditions: Condition[];
  allowedFields: Set<string>;
  sort?: { field: string; direction: "asc" | "desc" };
  limit: number;
  offset: number;
}): BoundQuery {
  if (input.columns.length === 0) {
    throw new AppError("INVALID_QUERY", "ستون‌های select باید صریح باشند.");
  }
  if (!Number.isInteger(input.limit) || input.limit <= 0 || input.limit > 500) {
    throw new AppError("INVALID_LIMIT", "محدوده نتایج نامعتبر است.");
  }
  if (!Number.isInteger(input.offset) || input.offset < 0) {
    throw new AppError("INVALID_OFFSET", "صفحه‌بندی نامعتبر است.");
  }

  const table = input.schema
    ? `${quoteIdent(input.schema)}.${quoteIdent(input.table)}`
    : quoteIdent(input.table);
  const selectList = input.columns.map(quoteIdent).join(", ");
  const params: unknown[] = [];
  const where = buildWhereClause(input.conditions, input.allowedFields, params);

  let sql = `SELECT ${selectList} FROM ${table}`;
  if (where) {
    sql += ` WHERE ${where}`;
  }
  if (input.sort) {
    if (!input.allowedFields.has(input.sort.field)) {
      throw new AppError("FIELD_NOT_ALLOWED", "مرتب‌سازی روی ستون غیرمجاز مجاز نیست.", 403);
    }
    const direction = input.sort.direction === "desc" ? "DESC" : "ASC";
    sql += ` ORDER BY ${quoteIdent(input.sort.field)} ${direction}`;
  }
  params.push(input.limit);
  sql += ` LIMIT $${params.length}`;
  params.push(input.offset);
  sql += ` OFFSET $${params.length}`;
  return { sql, params };
}

export function buildCountQuery(input: {
  table: string;
  schema?: string;
  conditions: Condition[];
  allowedFields: Set<string>;
}): BoundQuery {
  const table = input.schema
    ? `${quoteIdent(input.schema)}.${quoteIdent(input.table)}`
    : quoteIdent(input.table);
  const params: unknown[] = [];
  const where = buildWhereClause(input.conditions, input.allowedFields, params);
  let sql = `SELECT COUNT(*)::int AS count FROM ${table}`;
  if (where) {
    sql += ` WHERE ${where}`;
  }
  return { sql, params };
}

export function buildUpdateQuery(input: {
  table: string;
  schema?: string;
  primaryKey: string;
  primaryKeyValue: unknown;
  changes: Record<string, unknown>;
  allowedUpdateFields: Set<string>;
  concurrencyField?: string;
  expectedConcurrencyValue?: unknown;
}): BoundQuery {
  const entries = Object.entries(input.changes);
  if (entries.length === 0) {
    throw new AppError("NO_CHANGES", "هیچ تغییری برای اعمال وجود ندارد.");
  }
  for (const [field] of entries) {
    if (!input.allowedUpdateFields.has(field) || field === input.primaryKey) {
      throw new AppError("FIELD_NOT_ALLOWED", "به‌روزرسانی ستون غیرمجاز مجاز نیست.", 403);
    }
  }

  const table = input.schema
    ? `${quoteIdent(input.schema)}.${quoteIdent(input.table)}`
    : quoteIdent(input.table);
  const params: unknown[] = [];
  const setParts = entries.map(([field, value]) => {
    params.push(value);
    return `${quoteIdent(field)} = $${params.length}`;
  });

  if (input.concurrencyField && input.concurrencyField !== input.primaryKey) {
    setParts.push(`${quoteIdent(input.concurrencyField)} = NOW()`);
  }

  params.push(input.primaryKeyValue);
  let sql = `UPDATE ${table} SET ${setParts.join(", ")} WHERE ${quoteIdent(input.primaryKey)} = $${params.length}`;

  if (input.concurrencyField && input.expectedConcurrencyValue !== undefined) {
    params.push(input.expectedConcurrencyValue);
    sql += ` AND ${quoteIdent(input.concurrencyField)} = $${params.length}`;
  }

  return { sql, params };
}

export function buildFindByIdsQuery(input: {
  table: string;
  schema?: string;
  columns: string[];
  primaryKey: string;
  ids: unknown[];
  forUpdate?: boolean;
}): BoundQuery {
  if (input.ids.length === 0) {
    throw new AppError("INVALID_QUERY", "شناسه رکورد لازم است.");
  }
  const table = input.schema
    ? `${quoteIdent(input.schema)}.${quoteIdent(input.table)}`
    : quoteIdent(input.table);
  const params: unknown[] = [];
  const placeholders = input.ids.map((id) => {
    params.push(id);
    return `$${params.length}`;
  });
  const selectList = input.columns.map(quoteIdent).join(", ");
  let sql = `SELECT ${selectList} FROM ${table} WHERE ${quoteIdent(input.primaryKey)} IN (${placeholders.join(", ")})`;
  if (input.forUpdate) {
    sql += " FOR UPDATE";
  }
  return { sql, params };
}
