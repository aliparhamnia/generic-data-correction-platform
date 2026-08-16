import { describe, expect, it } from "vitest";
import { classifyRollbackRow, computeChangedFields, recordsConflict } from "@/engine/diff";

describe("diff", () => {
  it("detects changed fields", () => {
    const changes = computeChangedFields({ status: "PENDING" }, { status: "PAID" }, ["status"]);
    expect(changes).toEqual([{ field: "status", before: "PENDING", after: "PAID" }]);
  });

  it("detects occupancy conflicts", () => {
    expect(recordsConflict({ status: "PENDING" }, { status: "PAID" }, ["status"])).toBe(true);
    expect(recordsConflict({ status: "PENDING" }, { status: "PENDING" }, ["status"])).toBe(false);
  });

  it("classifies rollback rows as restored, ready, or conflict", () => {
    const before = { status: "PENDING", payment_status: "PAID" };
    const after = { status: "PAID", payment_status: "PAID" };
    const fields = ["status", "payment_status"];
    expect(classifyRollbackRow(before, before, after, fields)).toBe("already_restored");
    expect(classifyRollbackRow(after, before, after, fields)).toBe("ready");
    expect(classifyRollbackRow({ status: "CANCELLED", payment_status: "PAID" }, before, after, fields)).toBe(
      "conflict",
    );
  });
});
