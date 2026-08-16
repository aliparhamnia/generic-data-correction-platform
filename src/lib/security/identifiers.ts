export type SqlDialect = "postgres" | "mysql" | "mssql";

export const IMMUTABLE_COLUMNS = new Set([
  "id",
  "created_at",
  "created_by",
  "created_at_utc",
  "tenant_id",
  "updated_by",
]);

export const IDENTIFIER_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export function isSafeIdentifier(value: string): boolean {
  return IDENTIFIER_PATTERN.test(value) && value.length <= 63;
}

export function assertSafeIdentifier(value: string): string {
  if (!isSafeIdentifier(value)) {
    throw new Error(`INVALID_IDENTIFIER:${value}`);
  }
  return value;
}

export function quoteIdent(value: string, dialect: SqlDialect = "postgres"): string {
  const safe = assertSafeIdentifier(value);
  if (dialect === "mysql") {
    return `\`${safe}\``;
  }
  if (dialect === "mssql") {
    return `[${safe}]`;
  }
  return `"${safe}"`;
}

export function placeholder(index: number, dialect: SqlDialect = "postgres"): string {
  if (dialect === "mysql") {
    return "?";
  }
  if (dialect === "mssql") {
    return `@p${index}`;
  }
  return `$${index}`;
}

export function castToText(column: string, dialect: SqlDialect = "postgres"): string {
  if (dialect === "mysql") {
    return `CAST(${column} AS CHAR)`;
  }
  if (dialect === "mssql") {
    return `CAST(${column} AS NVARCHAR(MAX))`;
  }
  return `${column}::text`;
}

export function nowExpression(dialect: SqlDialect = "postgres"): string {
  if (dialect === "mysql") {
    return "NOW(3)";
  }
  if (dialect === "mssql") {
    return "SYSUTCDATETIME()";
  }
  return "NOW()";
}

export function countExpression(dialect: SqlDialect = "postgres"): string {
  if (dialect === "postgres") {
    return "COUNT(*)::int AS count";
  }
  return "COUNT(*) AS count";
}

export function isImmutableColumn(column: string): boolean {
  return IMMUTABLE_COLUMNS.has(column.toLowerCase());
}
