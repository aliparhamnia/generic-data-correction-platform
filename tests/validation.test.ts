import { describe, expect, it } from "vitest";
import { correctionSpecSchema } from "@/engine/spec/schema";
import { validateProposedChanges } from "@/engine/validation/runtime";
import customerSpec from "../specs/fix-customer-account-state.json";

const spec = correctionSpecSchema.parse(customerSpec);

describe("runtime validation", () => {
  it("rejects unauthorized editable fields", () => {
    const issues = validateProposedChanges(spec, { email: "x@y.com" }, { id: "1", email: "a@b.com", state: "ACTIVE", is_active: true });
    expect(issues.some((issue) => issue.field === "email")).toBe(true);
  });

  it("enforces conditional rules", () => {
    const issues = validateProposedChanges(
      spec,
      { state: "ACTIVE", is_active: false },
      { id: "1", email: "a@b.com", state: "INACTIVE", is_active: false },
    );
    expect(issues.length).toBeGreaterThan(0);
  });

  it("accepts consistent customer state", () => {
    const issues = validateProposedChanges(
      spec,
      { state: "ACTIVE", is_active: true },
      { id: "1", email: "a@b.com", state: "INACTIVE", is_active: false },
    );
    expect(issues).toEqual([]);
  });
});
