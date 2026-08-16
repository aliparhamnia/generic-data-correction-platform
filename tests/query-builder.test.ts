import { describe, expect, it } from "vitest";
import { buildSelectQuery, buildUpdateQuery, buildWhereClause, buildFindByIdsQuery } from "@/engine/search/query-builder";

describe("query builder", () => {
  it("builds parameterized select queries", () => {
    const query = buildSelectQuery({
      table: "orders",
      columns: ["id", "status"],
      conditions: [{ field: "id", operator: "equals", value: "ord-1" }],
      allowedFields: new Set(["id", "status"]),
      limit: 10,
      offset: 0,
    });
    expect(query.sql).toContain('SELECT "id", "status" FROM "orders"');
    expect(query.sql).toContain('WHERE "id" = $1');
    expect(query.sql).toContain("LIMIT $2");
    expect(query.params).toEqual(["ord-1", 10, 0]);
  });

  it("never concatenates user values into sql", () => {
    const evil = "1; DROP TABLE orders;--";
    const query = buildSelectQuery({
      table: "orders",
      columns: ["id"],
      conditions: [{ field: "id", operator: "equals", value: evil }],
      allowedFields: new Set(["id"]),
      limit: 1,
      offset: 0,
    });
    expect(query.sql.includes(evil)).toBe(false);
    expect(query.params[0]).toBe(evil);
  });

  it("rejects unauthorized filter fields", () => {
    expect(() =>
      buildWhereClause([{ field: "secret", operator: "equals", value: "x" }], new Set(["id"])),
    ).toThrow();
  });

  it("rejects unsafe identifiers", () => {
    expect(() =>
      buildSelectQuery({
        table: "orders;delete",
        columns: ["id"],
        conditions: [],
        allowedFields: new Set(["id"]),
        limit: 1,
        offset: 0,
      }),
    ).toThrow();
  });

  it("only updates allow-listed columns", () => {
    expect(() =>
      buildUpdateQuery({
        table: "orders",
        primaryKey: "id",
        primaryKeyValue: "1",
        changes: { status: "PAID", customer_id: "hacked" },
        allowedUpdateFields: new Set(["status"]),
      }),
    ).toThrow();
  });

  it("builds parameterized updates", () => {
    const query = buildUpdateQuery({
      table: "orders",
      primaryKey: "id",
      primaryKeyValue: "ord-1",
      changes: { status: "PAID" },
      allowedUpdateFields: new Set(["status"]),
      concurrencyField: "updated_at",
      expectedConcurrencyValue: "2024-01-01T00:00:00.000Z",
    });
    expect(query.sql).toContain('UPDATE "orders" SET "status" = $1');
    expect(query.sql).toContain('"updated_at" = NOW()');
    expect(query.sql).toContain('WHERE "id" = $2');
    expect(query.params).toEqual(["PAID", "ord-1", "2024-01-01T00:00:00.000Z"]);
  });

  it("locks rows when forUpdate is requested", () => {
    const query = buildFindByIdsQuery({
      table: "orders",
      columns: ["id"],
      primaryKey: "id",
      ids: ["ord-1"],
      forUpdate: true,
    });
    expect(query.sql).toContain("FOR UPDATE");
    expect(query.params).toEqual(["ord-1"]);
  });

  it("builds mysql queries with question-mark placeholders", () => {
    const query = buildSelectQuery({
      table: "orders",
      columns: ["id", "status"],
      conditions: [{ field: "id", operator: "equals", value: "ord-1" }],
      allowedFields: new Set(["id", "status"]),
      limit: 10,
      offset: 5,
      dialect: "mysql",
    });
    expect(query.sql).toContain("SELECT `id`, `status` FROM `orders`");
    expect(query.sql).toContain("WHERE `id` = ?");
    expect(query.sql).toContain("LIMIT ?");
    expect(query.sql).toContain("OFFSET ?");
    expect(query.params).toEqual(["ord-1", 10, 5]);
  });

  it("builds mssql queries with named placeholders and offset fetch", () => {
    const query = buildSelectQuery({
      table: "orders",
      columns: ["id", "status"],
      conditions: [{ field: "id", operator: "equals", value: "ord-1" }],
      allowedFields: new Set(["id", "status"]),
      limit: 10,
      offset: 5,
      dialect: "mssql",
    });
    expect(query.sql).toContain("SELECT [id], [status] FROM [orders]");
    expect(query.sql).toContain("WHERE [id] = @p1");
    expect(query.sql).toContain("ORDER BY [id] ASC");
    expect(query.sql).toContain("OFFSET @p2 ROWS");
    expect(query.sql).toContain("FETCH NEXT @p3 ROWS ONLY");
    expect(query.params).toEqual(["ord-1", 5, 10]);
  });

  it("uses dialect-specific locking and now expressions", () => {
    const mysqlLock = buildFindByIdsQuery({
      table: "orders",
      columns: ["id"],
      primaryKey: "id",
      ids: ["ord-1"],
      forUpdate: true,
      dialect: "mysql",
    });
    expect(mysqlLock.sql).toContain("FOR UPDATE");

    const mssqlLock = buildFindByIdsQuery({
      table: "orders",
      columns: ["id"],
      primaryKey: "id",
      ids: ["ord-1"],
      forUpdate: true,
      dialect: "mssql",
    });
    expect(mssqlLock.sql).toContain("WITH (UPDLOCK, ROWLOCK, HOLDLOCK)");
    expect(mssqlLock.sql).not.toContain("FOR UPDATE");

    const mysqlUpdate = buildUpdateQuery({
      table: "orders",
      primaryKey: "id",
      primaryKeyValue: "ord-1",
      changes: { status: "PAID" },
      allowedUpdateFields: new Set(["status"]),
      concurrencyField: "updated_at",
      dialect: "mysql",
    });
    expect(mysqlUpdate.sql).toContain("`updated_at` = NOW(3)");

    const mssqlUpdate = buildUpdateQuery({
      table: "orders",
      primaryKey: "id",
      primaryKeyValue: "ord-1",
      changes: { status: "PAID" },
      allowedUpdateFields: new Set(["status"]),
      concurrencyField: "updated_at",
      dialect: "mssql",
    });
    expect(mssqlUpdate.sql).toContain("[updated_at] = SYSUTCDATETIME()");
    expect(mssqlUpdate.sql).toContain("[status] = @p1");
  });
});
