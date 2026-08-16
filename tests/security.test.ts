import { describe, expect, it } from "vitest";
import { buildSelectQuery, buildUpdateQuery } from "@/engine/search/query-builder";
import { validateProposedChanges } from "@/engine/validation/runtime";
import { correctionSpecSchema } from "@/engine/spec/schema";
import { hasPermission } from "@/engine/authorization/rbac";
import { canTransition } from "@/engine/workflow/state-machine";
import orderSpec from "../specs/fix-order-status.json";

const spec = correctionSpecSchema.parse(orderSpec);

describe("security", () => {
  it("treats sql injection payloads as bound values", () => {
    const payload = "PAID' OR '1'='1";
    const query = buildSelectQuery({
      table: "orders",
      columns: ["id", "status"],
      conditions: [{ field: "status", operator: "equals", value: payload }],
      allowedFields: new Set(["id", "status"]),
      limit: 10,
      offset: 0,
    });
    expect(query.sql).not.toContain(payload);
    expect(query.params).toContain(payload);
  });

  it("blocks unauthorized column updates", () => {
    expect(() =>
      buildUpdateQuery({
        table: "orders",
        primaryKey: "id",
        primaryKeyValue: "1",
        changes: { payment_status: "FAILED" },
        allowedUpdateFields: new Set(["status"]),
      }),
    ).toThrow();
  });

  it("does not include unauthorized tables in the environment allow-list", async () => {
    const { getAllowedTargetTables } = await import("@/lib/env");
    expect(getAllowedTargetTables().has("orders")).toBe(true);
    expect(getAllowedTargetTables().has("pg_shadow")).toBe(false);
  });

  it("blocks viewer from submitting corrections", () => {
    expect(hasPermission("VIEWER", "correction:submit")).toBe(false);
  });

  it("blocks completed requests from being edited", () => {
    expect(canTransition("COMPLETED", "EDITING")).toBe(false);
    expect(canTransition("COMPLETED", "EXECUTING")).toBe(false);
  });

  it("rejects updates to non-editable fields at validation layer", () => {
    const issues = validateProposedChanges(
      spec,
      { customer_id: "cust-hacked" },
      { id: "ord-1", customer_id: "cust-1", status: "PENDING" },
    );
    expect(issues.length).toBeGreaterThan(0);
  });
});
