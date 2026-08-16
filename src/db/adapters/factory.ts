import { getTargetConnectionUrl, isAllowedDatabaseEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { Engine } from "@/engine/spec/schema";
import type { DatabaseAdapter } from "./types";
import { createPostgresAdapter } from "./postgres-adapter";
import { createMysqlAdapter } from "./mysql-adapter";
import { createMssqlAdapter } from "./mssql-adapter";

export function getAdapter(databaseEnv: string, engine: Engine): DatabaseAdapter {
  if (!isAllowedDatabaseEnv(databaseEnv)) {
    throw new AppError("DATABASE_NOT_ALLOWED", "دیتابیس مقصد در فهرست مجاز نیست.", 403);
  }
  getTargetConnectionUrl(databaseEnv);
  switch (engine) {
    case "postgres":
      return createPostgresAdapter(databaseEnv);
    case "mysql":
      return createMysqlAdapter(databaseEnv);
    case "mssql":
      return createMssqlAdapter(databaseEnv);
    default:
      throw new AppError("UNSUPPORTED_ENGINE", "موتور دیتابیس پشتیبانی نمی‌شود.", 400);
  }
}
