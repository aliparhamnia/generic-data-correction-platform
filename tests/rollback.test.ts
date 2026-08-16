import { describe, expect, it } from "vitest";
import { classifyRollbackRow } from "@/engine/diff";
import { canTransition } from "@/engine/workflow/state-machine";

describe("rollback", () => {
  it("allows a completed request to enter rollback and forbids repeating it", () => {
    expect(canTransition("COMPLETED", "ROLLING_BACK")).toBe(true);
    expect(canTransition("COMPLETED", "PENDING_ROLLBACK")).toBe(true);
    expect(canTransition("ROLLING_BACK", "ROLLED_BACK")).toBe(true);
    expect(canTransition("ROLLED_BACK", "ROLLING_BACK")).toBe(false);
    expect(canTransition("ROLLED_BACK", "COMPLETED")).toBe(false);
  });

  it("skips rows already at beforeData and conflicts when the row matches neither side", () => {
    const before = { status: "PENDING" };
    const after = { status: "PAID" };
    expect(classifyRollbackRow(before, before, after, ["status"])).toBe("already_restored");
    expect(classifyRollbackRow(after, before, after, ["status"])).toBe("ready");
    expect(classifyRollbackRow({ status: "CANCELLED" }, before, after, ["status"])).toBe("conflict");
  });
});
