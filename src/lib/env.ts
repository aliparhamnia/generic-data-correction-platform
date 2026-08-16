import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  TARGET_DATABASE_URL: z.string().min(1),
  TARGET_DATABASE_READ_URL: z.string().optional().default(""),
  AUTH_SECRET: z.string().min(16),
  AUTH_URL: z.string().optional(),
  OIDC_ISSUER: z.string().optional().default(""),
  OIDC_CLIENT_ID: z.string().optional().default(""),
  OIDC_CLIENT_SECRET: z.string().optional().default(""),
  ALLOWED_TARGET_TABLES: z.string().min(1),
  TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).default(0),
  SPECS_DIR: z.string().optional(),
  MAX_CHANGED_FIELDS: z.coerce.number().int().positive().default(200),
});

export type AppEnv = z.infer<typeof envSchema>;

let cached: AppEnv | null = null;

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

export function getAllowedTargetTables(): Set<string> {
  return new Set(
    getEnv()
      .ALLOWED_TARGET_TABLES.split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}
