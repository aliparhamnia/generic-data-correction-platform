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

export function quoteIdent(value: string): string {
  const safe = assertSafeIdentifier(value);
  return `"${safe}"`;
}

export function isImmutableColumn(column: string): boolean {
  return IMMUTABLE_COLUMNS.has(column.toLowerCase());
}
