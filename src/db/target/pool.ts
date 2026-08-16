import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { getEnv } from "@/lib/env";

const globalForPg = globalThis as unknown as {
  targetWritePool?: Pool;
  targetReadPool?: Pool;
};

function createPool(connectionString: string) {
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 10_000,
  });
}

export function getTargetWritePool(): Pool {
  if (!globalForPg.targetWritePool) {
    globalForPg.targetWritePool = createPool(getEnv().TARGET_DATABASE_URL);
  }
  return globalForPg.targetWritePool;
}

export function getTargetReadPool(): Pool {
  const readUrl = getEnv().TARGET_DATABASE_READ_URL;
  if (!readUrl) {
    return getTargetWritePool();
  }
  if (!globalForPg.targetReadPool) {
    globalForPg.targetReadPool = createPool(readUrl);
  }
  return globalForPg.targetReadPool;
}

export async function queryRead<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
  return getTargetReadPool().query<T>(sql, params);
}

export async function queryWrite<T extends QueryResultRow>(sql: string, params: unknown[] = []) {
  return getTargetWritePool().query<T>(sql, params);
}

export async function withWriteTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getTargetWritePool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
