import { readFileSync } from "fs";
import { resolve } from "path";
import sql from "mssql";

function loadDotEnv() {
  try {
    const text = readFileSync(resolve(process.cwd(), ".env"), "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch {
    // .env is optional when the variable is already in the environment
  }
}

async function seedMssql() {
  loadDotEnv();
  const connectionString = process.env.TARGET_HSE_URL;
  if (!connectionString) {
    throw new Error("TARGET_HSE_URL is required");
  }

  const pool = await new sql.ConnectionPool(connectionString).connect();
  try {
    await pool.request().query(`
      IF OBJECT_ID(N'dbo.hse_incidents', N'U') IS NULL
      BEGIN
        CREATE TABLE dbo.hse_incidents (
          id NVARCHAR(64) NOT NULL PRIMARY KEY,
          site_code NVARCHAR(64) NOT NULL,
          title NVARCHAR(255) NOT NULL,
          status NVARCHAR(32) NOT NULL,
          investigation_status NVARCHAR(32) NOT NULL,
          created_at DATETIME2 NOT NULL CONSTRAINT DF_hse_incidents_created_at DEFAULT SYSUTCDATETIME(),
          updated_at DATETIME2 NOT NULL CONSTRAINT DF_hse_incidents_updated_at DEFAULT SYSUTCDATETIME()
        );
      END
    `);

    await pool.request().query("DELETE FROM dbo.hse_incidents");
    await pool.request().query(`
      INSERT INTO dbo.hse_incidents (id, site_code, title, status, investigation_status, updated_at)
      VALUES
        (N'inc-1001', N'SITE-A', N'نشت مواد شیمیایی در انبار', N'OPEN', N'COMPLETED', SYSUTCDATETIME()),
        (N'inc-1002', N'SITE-A', N'سقوط از ارتفاع در داربست', N'OPEN', N'COMPLETED', SYSUTCDATETIME()),
        (N'inc-1003', N'SITE-B', N'آتش‌سوزی محدود در کارگاه', N'OPEN', N'IN_PROGRESS', SYSUTCDATETIME()),
        (N'inc-1004', N'SITE-B', N'برخورد لیفتراک با قفسه', N'CLOSED', N'COMPLETED', SYSUTCDATETIME()),
        (N'inc-1005', N'SITE-C', N'نقص تهویه در اتاق رنگ', N'OPEN', N'COMPLETED', SYSUTCDATETIME());
    `);

    const result = await pool.request().query("SELECT COUNT(*) AS count FROM dbo.hse_incidents");
    console.log(`MSSQL seed completed. hse_incidents rows: ${result.recordset[0]?.count ?? 0}`);
  } finally {
    await pool.close();
  }
}

seedMssql().catch((error) => {
  console.error(error);
  process.exit(1);
});
