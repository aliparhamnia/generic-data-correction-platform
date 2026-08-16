import { describe, expect, it } from "vitest";
import { parseMssqlConfig } from "@/db/adapters/mssql-adapter";

describe("mssql connection parsing", () => {
  it("parses sqlserver urls", () => {
    const config = parseMssqlConfig("sqlserver://user:p%40ss@db.example:1433/crm?encrypt=true");
    expect(typeof config).toBe("object");
    if (typeof config === "string") {
      throw new Error("expected parsed config object");
    }
    expect(config.user).toBe("user");
    expect(config.password).toBe("p@ss");
    expect(config.server).toBe("db.example");
    expect(config.port).toBe(1433);
    expect(config.database).toBe("crm");
  });

  it("keeps ado.net connection strings", () => {
    const raw = "Server=host,1433;Database=crm;User Id=u;Password=p;Encrypt=true";
    expect(parseMssqlConfig(raw)).toBe(raw);
  });
});
