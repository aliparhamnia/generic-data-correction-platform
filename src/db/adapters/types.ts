import type { Condition } from "@/engine/spec/schema";

export type RecordRow = Record<string, unknown>;

export interface FindRecordsInput {
  table: string;
  schema?: string;
  columns: string[];
  conditions: Condition[];
  allowedFields: Set<string>;
  sort?: { field: string; direction: "asc" | "desc" };
  limit: number;
  offset: number;
}

export interface FindByIdsInput {
  table: string;
  schema?: string;
  columns: string[];
  primaryKey: string;
  ids: unknown[];
  forUpdate?: boolean;
}

export interface UpdateRecordInput {
  table: string;
  schema?: string;
  primaryKey: string;
  primaryKeyValue: unknown;
  changes: Record<string, unknown>;
  allowedUpdateFields: Set<string>;
  concurrencyField?: string;
  expectedConcurrencyValue?: unknown;
}

export interface DatabaseAdapter {
  findRecords(input: FindRecordsInput): Promise<{ rows: RecordRow[]; total: number }>;
  findRecordsByIds(input: FindByIdsInput): Promise<RecordRow[]>;
  executeUpdate(input: UpdateRecordInput): Promise<number>;
  executeTransaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T>;
}
