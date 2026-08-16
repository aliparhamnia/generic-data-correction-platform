import type { Pool, PoolClient } from "pg";
import {
  buildCountQuery,
  buildFindByIdsQuery,
  buildSelectQuery,
  buildUpdateQuery,
} from "@/engine/search/query-builder";
import { getTargetReadPool, getTargetWritePool, withWriteTransaction } from "@/db/target/pool";
import type {
  DatabaseAdapter,
  FindByIdsInput,
  FindRecordsInput,
  RecordRow,
  UpdateRecordInput,
} from "./types";
import { AppError } from "@/lib/errors";

type Queryable = Pool | PoolClient;

export class PostgresAdapter implements DatabaseAdapter {
  constructor(
    private readonly read: Queryable = getTargetReadPool(),
    private readonly write: Queryable = getTargetWritePool(),
  ) {}

  async findRecords(input: FindRecordsInput): Promise<{ rows: RecordRow[]; total: number }> {
    const select = buildSelectQuery(input);
    const count = buildCountQuery(input);
    const [rowsResult, countResult] = await Promise.all([
      this.read.query<RecordRow>(select.sql, select.params),
      this.read.query<{ count: number }>(count.sql, count.params),
    ]);
    return {
      rows: rowsResult.rows.map(serializeRow),
      total: Number(countResult.rows[0]?.count ?? 0),
    };
  }

  async findRecordsByIds(input: FindByIdsInput): Promise<RecordRow[]> {
    const query = buildFindByIdsQuery(input);
    const result = await this.write.query<RecordRow>(query.sql, query.params);
    return result.rows.map(serializeRow);
  }

  async executeUpdate(input: UpdateRecordInput): Promise<number> {
    const query = buildUpdateQuery(input);
    const result = await this.write.query(query.sql, query.params);
    return result.rowCount ?? 0;
  }

  async executeTransaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    return withWriteTransaction(async (client) => {
      const txAdapter = new PostgresAdapter(client, client);
      return fn(txAdapter);
    });
  }
}

function serializeRow(row: RecordRow): RecordRow {
  const out: RecordRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "bigint") {
      out[key] = value.toString();
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function assertUpdated(rowCount: number) {
  if (rowCount !== 1) {
    throw new AppError(
      "CONFLICT",
      "داده در این فاصله تغییر کرده است. عملیات متوقف شد.",
      409,
    );
  }
}
