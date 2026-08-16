import sql, { type ConnectionPool, type Transaction, type config as MssqlConfig } from "mssql";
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

const globalForMssql = globalThis as unknown as {
  targetMssqlPools?: Map<string, Promise<ConnectionPool>>;
};

function pools(): Map<string, Promise<ConnectionPool>> {
  if (!globalForMssql.targetMssqlPools) {
    globalForMssql.targetMssqlPools = new Map();
  }
  return globalForMssql.targetMssqlPools;
}

export function parseMssqlConfig(connectionString: string): MssqlConfig | string {
  if (!connectionString.includes("://")) {
    return connectionString;
  }
  const url = new URL(connectionString);
  return {
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    server: url.hostname,
    port: url.port ? Number(url.port) : 1433,
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    options: {
      encrypt: url.searchParams.get("encrypt") !== "false",
      trustServerCertificate: url.searchParams.get("trustServerCertificate") === "true",
    },
    pool: { max: 5, min: 0, idleTimeoutMillis: 10_000 },
  };
}

function getMssqlPool(key: string, connectionString: string): Promise<ConnectionPool> {
  const cache = pools();
  let pool = cache.get(key);
  if (!pool) {
    pool = new sql.ConnectionPool(parseMssqlConfig(connectionString)).connect();
    cache.set(key, pool);
  }
  return pool;
}

type MssqlExecutor = ConnectionPool | Transaction;

async function runQuery<T extends RecordRow>(
  executor: MssqlExecutor,
  sqlText: string,
  params: unknown[],
): Promise<{ recordset: T[]; rowsAffected: number[] }> {
  const request = executor instanceof sql.Transaction ? new sql.Request(executor) : executor.request();
  params.forEach((value, index) => {
    request.input(`p${index + 1}`, value);
  });
  const result = await request.query<T>(sqlText);
  return { recordset: result.recordset ?? [], rowsAffected: result.rowsAffected ?? [] };
}

export class MssqlAdapter implements DatabaseAdapter {
  constructor(
    private readonly read: Promise<ConnectionPool> | Transaction,
    private readonly write: Promise<ConnectionPool> | Transaction,
    private readonly writePool?: Promise<ConnectionPool>,
  ) {}

  private async readExecutor(): Promise<MssqlExecutor> {
    return this.read instanceof sql.Transaction ? this.read : this.read;
  }

  private async writeExecutor(): Promise<MssqlExecutor> {
    return this.write instanceof sql.Transaction ? this.write : this.write;
  }

  async findRecords(input: FindRecordsInput): Promise<{ rows: RecordRow[]; total: number }> {
    const select = buildSelectQuery({ ...input, dialect: "mssql" });
    const count = buildCountQuery({ ...input, dialect: "mssql" });
    const read = await this.readExecutor();
    const [rowsResult, countResult] = await Promise.all([
      runQuery<RecordRow>(read, select.sql, select.params),
      runQuery<{ count: number }>(read, count.sql, count.params),
    ]);
    return {
      rows: rowsResult.recordset.map(serializeRow),
      total: Number(countResult.recordset[0]?.count ?? 0),
    };
  }

  async findRecordsByIds(input: FindByIdsInput): Promise<RecordRow[]> {
    const query = buildFindByIdsQuery({ ...input, dialect: "mssql" });
    const write = await this.writeExecutor();
    const result = await runQuery<RecordRow>(write, query.sql, query.params);
    return result.recordset.map(serializeRow);
  }

  async executeUpdate(input: UpdateRecordInput): Promise<number> {
    const query = buildUpdateQuery({ ...input, dialect: "mssql" });
    const write = await this.writeExecutor();
    const result = await runQuery(write, query.sql, query.params);
    return result.rowsAffected[0] ?? 0;
  }

  async executeTransaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    if (!this.writePool) {
      return fn(this);
    }
    const pool = await this.writePool;
    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      const txAdapter = new MssqlAdapter(transaction, transaction);
      const result = await fn(txAdapter);
      await transaction.commit();
      return result;
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }
  }
}

export function createMssqlAdapter(databaseEnv: string): MssqlAdapter {
  const { writeUrl, readUrl } = getTargetConnectionUrl(databaseEnv);
  const write = getMssqlPool(`write:${databaseEnv}`, writeUrl);
  const read = readUrl ? getMssqlPool(`read:${databaseEnv}`, readUrl) : write;
  return new MssqlAdapter(read, write, write);
}
