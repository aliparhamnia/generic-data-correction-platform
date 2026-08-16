import { z } from "zod";

export const FORBIDDEN_TARGET_ENVS = new Set([
  "AUTH_SECRET",
  "DATABASE_URL",
  "OIDC_CLIENT_SECRET",
  "SEED_PASSWORD",
]);

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(16),
  AUTH_URL: z.string().optional(),
  OIDC_ISSUER: z.string().optional().default(""),
  OIDC_CLIENT_ID: z.string().optional().default(""),
  OIDC_CLIENT_SECRET: z.string().optional().default(""),
  ALLOWED_TARGET_DATABASE_ENVS: z.string().min(1),
  ALLOWED_TARGETS: z.string().min(1),
  TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).default(0),
  SPECS_DIR: z.string().optional(),
  MAX_CHANGED_FIELDS: z.coerce.number().int().positive().default(200),
});

export type AppEnv = z.infer<typeof envSchema>;

let cached: AppEnv | null = null;
let allowedDatabaseEnvs: Set<string> | null = null;
let allowedTargets: Set<string> | null = null;

function splitCsv(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function getEnv(): AppEnv {
  if (cached) {
    return cached;
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.message}`);
  }
  cached = parsed.data;
  return cached;
}

export function getAllowedDatabaseEnvs(): Set<string> {
  if (allowedDatabaseEnvs) {
    return allowedDatabaseEnvs;
  }
  const keys = splitCsv(getEnv().ALLOWED_TARGET_DATABASE_ENVS);
  for (const key of keys) {
    if (!ENV_KEY_PATTERN.test(key) || FORBIDDEN_TARGET_ENVS.has(key)) {
      throw new Error(`Invalid target database env key: ${key}`);
    }
    if (!process.env[key]) {
      throw new Error(`Missing connection string for ${key}`);
    }
  }
  allowedDatabaseEnvs = new Set(keys);
  return allowedDatabaseEnvs;
}

export function isAllowedDatabaseEnv(databaseEnv: string): boolean {
  return getAllowedDatabaseEnvs().has(databaseEnv);
}

function targetKey(databaseEnv: string, table: string): string {
  return `${databaseEnv}:${table}`;
}

export function getAllowedTargets(): Set<string> {
  if (allowedTargets) {
    return allowedTargets;
  }
  const envs = getAllowedDatabaseEnvs();
  const entries = splitCsv(getEnv().ALLOWED_TARGETS);
  const next = new Set<string>();
  for (const entry of entries) {
    const separator = entry.indexOf(":");
    if (separator <= 0 || separator === entry.length - 1) {
      throw new Error(`Invalid ALLOWED_TARGETS entry: ${entry}`);
    }
    const databaseEnv = entry.slice(0, separator);
    const table = entry.slice(separator + 1);
    if (!envs.has(databaseEnv)) {
      throw new Error(`ALLOWED_TARGETS references unknown env ${databaseEnv}`);
    }
    next.add(targetKey(databaseEnv, table));
  }
  allowedTargets = next;
  return allowedTargets;
}

export function isTargetAllowed(databaseEnv: string, table: string): boolean {
  return getAllowedTargets().has(targetKey(databaseEnv, table));
}

export function readReplicaEnvKey(writeKey: string): string {
  return writeKey.endsWith("_URL") ? `${writeKey.slice(0, -4)}_READ_URL` : `${writeKey}_READ_URL`;
}

export function getTargetConnectionUrl(databaseEnv: string): { writeUrl: string; readUrl?: string } {
  if (!isAllowedDatabaseEnv(databaseEnv)) {
    throw new Error(`Database env ${databaseEnv} is not allowed`);
  }
  const writeUrl = process.env[databaseEnv];
  if (!writeUrl) {
    throw new Error(`Missing connection string for ${databaseEnv}`);
  }
  const readUrl = process.env[readReplicaEnvKey(databaseEnv)] || undefined;
  return { writeUrl, readUrl };
}
