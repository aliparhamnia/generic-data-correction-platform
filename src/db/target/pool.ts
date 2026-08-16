import { Pool, type PoolClient } from "pg";
import { getTargetConnectionUrl } from "@/lib/env";

const globalForPg = globalThis as unknown as {
  targetPgPools?: Map<string, Pool>;
};

function pools(): Map<string, Pool> {
  if (!globalForPg.targetPgPools) {
    globalForPg.targetPgPools = new Map();
  }
  return globalForPg.targetPgPools;
}

function createPool(connectionString: string) {
  return new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
  });
}

function poolFor(key: string, connectionString: string): Pool {
  const cache = pools();
  let pool = cache.get(key);
  if (!pool) {
    pool = createPool(connectionString);
    cache.set(key, pool);
  }
  return pool;
}

export function getPostgresWritePool(databaseEnv: string): Pool {
  const { writeUrl } = getTargetConnectionUrl(databaseEnv);
  return poolFor(`write:${databaseEnv}`, writeUrl);
}

export function getPostgresReadPool(databaseEnv: string): Pool {
  const { readUrl } = getTargetConnectionUrl(databaseEnv);
  if (!readUrl) {
    return getPostgresWritePool(databaseEnv);
  }
  return poolFor(`read:${databaseEnv}`, readUrl);
}

export async function withPostgresTransaction<T>(
  databaseEnv: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPostgresWritePool(databaseEnv).connect();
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
