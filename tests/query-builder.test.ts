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
});
