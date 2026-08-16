import type { Pool, PoolClient } from "pg";
import {
  buildCountQuery,
  buildFindByIdsQuery,
  buildSelectQuery,
  buildUpdateQuery,
} from "@/engine/search/query-builder";
import { getPostgresReadPool, getPostgresWritePool, withPostgresTransaction } from "@/db/target/pool";
import type {
  DatabaseAdapter,
  FindByIdsInput,
  FindRecordsInput,
  RecordRow,
  UpdateRecordInput,
} from "./types";
import { serializeRow } from "./types";

type Queryable = Pool | PoolClient;

export class PostgresAdapter implements DatabaseAdapter {
  constructor(
    private readonly read: Queryable,
    private readonly write: Queryable,
    private readonly databaseEnv?: string,
  ) {}

  async findRecords(input: FindRecordsInput): Promise<{ rows: RecordRow[]; total: number }> {
    const select = buildSelectQuery({ ...input, dialect: "postgres" });
    const count = buildCountQuery({ ...input, dialect: "postgres" });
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
    const query = buildFindByIdsQuery({ ...input, dialect: "postgres" });
    const result = await this.write.query<RecordRow>(query.sql, query.params);
    return result.rows.map(serializeRow);
  }

  async executeUpdate(input: UpdateRecordInput): Promise<number> {
    const query = buildUpdateQuery({ ...input, dialect: "postgres" });
    const result = await this.write.query(query.sql, query.params);
    return result.rowCount ?? 0;
  }

  async executeTransaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    if (!this.databaseEnv) {
      return fn(this);
    }
    return withPostgresTransaction(this.databaseEnv, async (client) => {
      const txAdapter = new PostgresAdapter(client, client);
      return fn(txAdapter);
    });
  }
}

export function createPostgresAdapter(databaseEnv: string): PostgresAdapter {
  return new PostgresAdapter(
    getPostgresReadPool(databaseEnv),
    getPostgresWritePool(databaseEnv),
    databaseEnv,
  );
}
