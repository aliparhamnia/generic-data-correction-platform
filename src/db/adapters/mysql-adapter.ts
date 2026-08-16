import mysql, { type Pool, type PoolConnection } from "mysql2/promise";
import {
  buildCountQuery,
  buildFindByIdsQuery,
  buildSelectQuery,
  buildUpdateQuery,
} from "@/engine/search/query-builder";
import { getTargetConnectionUrl } from "@/lib/env";
import type {
  DatabaseAdapter,
  FindByIdsInput,
  FindRecordsInput,
  RecordRow,
  UpdateRecordInput,
} from "./types";
import { serializeRow } from "./types";

const globalForMysql = globalThis as unknown as {
  targetMysqlPools?: Map<string, Pool>;
};

function pools(): Map<string, Pool> {
  if (!globalForMysql.targetMysqlPools) {
    globalForMysql.targetMysqlPools = new Map();
  }
  return globalForMysql.targetMysqlPools;
}

function getMysqlPool(key: string, uri: string): Pool {
  const cache = pools();
  let pool = cache.get(key);
  if (!pool) {
    pool = mysql.createPool({
      uri,
      connectionLimit: 5,
      waitForConnections: true,
      namedPlaceholders: false,
    });
    cache.set(key, pool);
  }
  return pool;
}

type MysqlClient = Pool | PoolConnection;

export class MysqlAdapter implements DatabaseAdapter {
  constructor(
    private readonly read: MysqlClient,
    private readonly write: MysqlClient,
    private readonly writePool?: Pool,
  ) {}

  async findRecords(input: FindRecordsInput): Promise<{ rows: RecordRow[]; total: number }> {
    const select = buildSelectQuery({ ...input, dialect: "mysql" });
    const count = buildCountQuery({ ...input, dialect: "mysql" });
    const [[rowsResult], [countResult]] = await Promise.all([
      this.read.execute(select.sql, select.params as never),
      this.read.execute(count.sql, count.params as never),
    ]);
    const rows = Array.isArray(rowsResult) ? rowsResult : [];
    const countRows = Array.isArray(countResult) ? countResult : [];
    return {
      rows: rows.map((row) => serializeRow(row as RecordRow)),
      total: Number((countRows[0] as { count?: number } | undefined)?.count ?? 0),
    };
  }

  async findRecordsByIds(input: FindByIdsInput): Promise<RecordRow[]> {
    const query = buildFindByIdsQuery({ ...input, dialect: "mysql" });
    const [rowsResult] = await this.write.execute(query.sql, query.params as never);
    const rows = Array.isArray(rowsResult) ? rowsResult : [];
    return rows.map((row) => serializeRow(row as RecordRow));
  }

  async executeUpdate(input: UpdateRecordInput): Promise<number> {
    const query = buildUpdateQuery({ ...input, dialect: "mysql" });
    const [result] = await this.write.execute(query.sql, query.params as never);
    if (Array.isArray(result)) {
      return 0;
    }
    return result.affectedRows ?? 0;
  }

  async executeTransaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    if (!this.writePool) {
      return fn(this);
    }
    const connection: PoolConnection = await this.writePool.getConnection();
    try {
      await connection.beginTransaction();
      const txAdapter = new MysqlAdapter(connection, connection);
      const result = await fn(txAdapter);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}

export function createMysqlAdapter(databaseEnv: string): MysqlAdapter {
  const { writeUrl, readUrl } = getTargetConnectionUrl(databaseEnv);
  const write = getMysqlPool(`write:${databaseEnv}`, writeUrl);
  const read = readUrl ? getMysqlPool(`read:${databaseEnv}`, readUrl) : write;
  return new MysqlAdapter(read, write, write);
}
