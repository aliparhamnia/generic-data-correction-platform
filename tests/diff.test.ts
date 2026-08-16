import { describe, expect, it } from "vitest";
import { computeChangedFields, recordsConflict } from "@/engine/diff";

describe("diff", () => {
  it("detects changed fields", () => {
    const changes = computeChangedFields({ status: "PENDING" }, { status: "PAID" }, ["status"]);
    expect(changes).toEqual([{ field: "status", before: "PENDING", after: "PAID" }]);
  });

  it("detects occupancy conflicts", () => {
    expect(recordsConflict({ status: "PENDING" }, { status: "PAID" }, ["status"])).toBe(true);
    expect(recordsConflict({ status: "PENDING" }, { status: "PENDING" }, ["status"])).toBe(false);
  });
});
