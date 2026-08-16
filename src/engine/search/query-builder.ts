import type { Condition, Operator } from "@/engine/spec/schema";
import {
  castToText,
  countExpression,
  nowExpression,
  placeholder,
  quoteIdent,
  type SqlDialect,
} from "@/lib/security/identifiers";
import { AppError } from "@/lib/errors";

export type BoundQuery = {
  sql: string;
  params: unknown[];
};

export type QueryDialect = SqlDialect;

function ph(params: unknown[], dialect: SqlDialect): string {
  return placeholder(params.length, dialect);
}

function qualifiedTable(table: string, schema: string | undefined, dialect: SqlDialect): string {
  return schema ? `${quoteIdent(schema, dialect)}.${quoteIdent(table, dialect)}` : quoteIdent(table, dialect);
}

type OperatorFn = (column: string, params: unknown[], value: unknown, dialect: SqlDialect) => string;

const OPERATOR_SQL: Record<Operator, OperatorFn> = {
  equals: (column, params, value, dialect) => {
    params.push(value);
    return `${column} = ${ph(params, dialect)}`;
  },
  notEquals: (column, params, value, dialect) => {
    params.push(value);
    return `${column} <> ${ph(params, dialect)}`;
  },
  contains: (column, params, value, dialect) => {
    params.push(`%${String(value)}%`);
    return `${castToText(column, dialect)} LIKE ${ph(params, dialect)}`;
  },
  startsWith: (column, params, value, dialect) => {
    params.push(`${String(value)}%`);
    return `${castToText(column, dialect)} LIKE ${ph(params, dialect)}`;
  },
  endsWith: (column, params, value, dialect) => {
    params.push(`%${String(value)}`);
    return `${castToText(column, dialect)} LIKE ${ph(params, dialect)}`;
  },
  greaterThan: (column, params, value, dialect) => {
    params.push(value);
    return `${column} > ${ph(params, dialect)}`;
  },
  lessThan: (column, params, value, dialect) => {
    params.push(value);
    return `${column} < ${ph(params, dialect)}`;
  },
  greaterThanOrEqual: (column, params, value, dialect) => {
    params.push(value);
    return `${column} >= ${ph(params, dialect)}`;
  },
  lessThanOrEqual: (column, params, value, dialect) => {
    params.push(value);
    return `${column} <= ${ph(params, dialect)}`;
  },
  in: (column, params, value, dialect) => {
    if (!Array.isArray(value) || value.length === 0) {
      throw new AppError("INVALID_FILTER", "عملگر in به آرایه غیرخالی نیاز دارد.");
    }
    const placeholders = value.map((item) => {
      params.push(item);
      return ph(params, dialect);
    });
    return `${column} IN (${placeholders.join(", ")})`;
  },
  isNull: (column) => `${column} IS NULL`,
  isNotNull: (column) => `${column} IS NOT NULL`,
  between: (column, params, value, dialect) => {
    if (!Array.isArray(value) || value.length !== 2) {
      throw new AppError("INVALID_FILTER", "عملگر between به دو مقدار نیاز دارد.");
    }
    params.push(value[0], value[1]);
    return `${column} BETWEEN ${placeholder(params.length - 1, dialect)} AND ${placeholder(params.length, dialect)}`;
  },
};

export function buildWhereClause(
  conditions: Condition[],
  allowedFields: Set<string>,
  params: unknown[] = [],
  dialect: SqlDialect = "postgres",
): string | null {
  if (conditions.length === 0) {
    return null;
  }
  const parts = conditions.map((condition) => {
    if (!allowedFields.has(condition.field)) {
      throw new AppError("FIELD_NOT_ALLOWED", "فیلتر روی ستون غیرمجاز مجاز نیست.", 403);
    }
    const column = quoteIdent(condition.field, dialect);
    return OPERATOR_SQL[condition.operator](column, params, condition.value, dialect);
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
  dialect?: SqlDialect;
}): BoundQuery {
  const dialect = input.dialect ?? "postgres";
  if (input.columns.length === 0) {
    throw new AppError("INVALID_QUERY", "ستون‌های select باید صریح باشند.");
  }
  if (!Number.isInteger(input.limit) || input.limit <= 0 || input.limit > 500) {
    throw new AppError("INVALID_LIMIT", "محدوده نتایج نامعتبر است.");
  }
  if (!Number.isInteger(input.offset) || input.offset < 0) {
    throw new AppError("INVALID_OFFSET", "صفحه‌بندی نامعتبر است.");
  }

  const table = qualifiedTable(input.table, input.schema, dialect);
  const selectList = input.columns.map((column) => quoteIdent(column, dialect)).join(", ");
  const params: unknown[] = [];
  const where = buildWhereClause(input.conditions, input.allowedFields, params, dialect);

  let sql = `SELECT ${selectList} FROM ${table}`;
  if (where) {
    sql += ` WHERE ${where}`;
  }

  const sortField = input.sort?.field ?? (dialect === "mssql" ? input.columns[0] : undefined);
  if (sortField) {
    if (!input.allowedFields.has(sortField) && !(dialect === "mssql" && input.columns.includes(sortField))) {
      throw new AppError("FIELD_NOT_ALLOWED", "مرتب‌سازی روی ستون غیرمجاز مجاز نیست.", 403);
    }
    if (input.sort && !input.allowedFields.has(input.sort.field)) {
      throw new AppError("FIELD_NOT_ALLOWED", "مرتب‌سازی روی ستون غیرمجاز مجاز نیست.", 403);
    }
    const direction = input.sort?.direction === "desc" ? "DESC" : "ASC";
    sql += ` ORDER BY ${quoteIdent(sortField, dialect)} ${direction}`;
  }

  if (dialect === "mssql") {
    params.push(input.offset);
    sql += ` OFFSET ${ph(params, dialect)} ROWS`;
    params.push(input.limit);
    sql += ` FETCH NEXT ${ph(params, dialect)} ROWS ONLY`;
  } else {
    params.push(input.limit);
    sql += ` LIMIT ${ph(params, dialect)}`;
    params.push(input.offset);
    sql += ` OFFSET ${ph(params, dialect)}`;
  }
  return { sql, params };
}

export function buildCountQuery(input: {
  table: string;
  schema?: string;
  conditions: Condition[];
  allowedFields: Set<string>;
  dialect?: SqlDialect;
}): BoundQuery {
  const dialect = input.dialect ?? "postgres";
  const table = qualifiedTable(input.table, input.schema, dialect);
  const params: unknown[] = [];
  const where = buildWhereClause(input.conditions, input.allowedFields, params, dialect);
  let sql = `SELECT ${countExpression(dialect)} FROM ${table}`;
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
  dialect?: SqlDialect;
}): BoundQuery {
  const dialect = input.dialect ?? "postgres";
  const entries = Object.entries(input.changes);
  if (entries.length === 0) {
    throw new AppError("NO_CHANGES", "هیچ تغییری برای اعمال وجود ندارد.");
  }
  for (const [field] of entries) {
    if (!input.allowedUpdateFields.has(field) || field === input.primaryKey) {
      throw new AppError("FIELD_NOT_ALLOWED", "به‌روزرسانی ستون غیرمجاز مجاز نیست.", 403);
    }
  }

  const table = qualifiedTable(input.table, input.schema, dialect);
  const params: unknown[] = [];
  const setParts = entries.map(([field, value]) => {
    params.push(value);
    return `${quoteIdent(field, dialect)} = ${ph(params, dialect)}`;
  });

  if (input.concurrencyField && input.concurrencyField !== input.primaryKey) {
    setParts.push(`${quoteIdent(input.concurrencyField, dialect)} = ${nowExpression(dialect)}`);
  }

  params.push(input.primaryKeyValue);
  let sql = `UPDATE ${table} SET ${setParts.join(", ")} WHERE ${quoteIdent(input.primaryKey, dialect)} = ${ph(params, dialect)}`;

  if (input.concurrencyField && input.expectedConcurrencyValue !== undefined) {
    params.push(input.expectedConcurrencyValue);
    sql += ` AND ${quoteIdent(input.concurrencyField, dialect)} = ${ph(params, dialect)}`;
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
  dialect?: SqlDialect;
}): BoundQuery {
  const dialect = input.dialect ?? "postgres";
  if (input.ids.length === 0) {
    throw new AppError("INVALID_QUERY", "شناسه رکورد لازم است.");
  }
  let table = qualifiedTable(input.table, input.schema, dialect);
  if (input.forUpdate && dialect === "mssql") {
    table = `${table} WITH (UPDLOCK, ROWLOCK, HOLDLOCK)`;
  }
  const params: unknown[] = [];
  const placeholders = input.ids.map((id) => {
    params.push(id);
    return ph(params, dialect);
  });
  const selectList = input.columns.map((column) => quoteIdent(column, dialect)).join(", ");
  let sql = `SELECT ${selectList} FROM ${table} WHERE ${quoteIdent(input.primaryKey, dialect)} IN (${placeholders.join(", ")})`;
  if (input.forUpdate && dialect !== "mssql") {
    sql += " FOR UPDATE";
  }
  return { sql, params };
}
