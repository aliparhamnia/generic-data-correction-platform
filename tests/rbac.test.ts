import { describe, expect, it } from "vitest";
import { assertPermission, hasPermission } from "@/engine/authorization/rbac";

describe("rbac", () => {
  it("lets viewers search but not edit", () => {
    expect(hasPermission("VIEWER", "usecase:search")).toBe(true);
    expect(hasPermission("VIEWER", "correction:edit")).toBe(false);
  });

  it("lets operators submit but not approve", () => {
    expect(hasPermission("OPERATOR", "correction:submit")).toBe(true);
    expect(hasPermission("OPERATOR", "correction:approve")).toBe(false);
  });

  it("lets approvers approve", () => {
    expect(hasPermission("APPROVER", "correction:approve")).toBe(true);
  });

  it("blocks unauthorized actions", () => {
    expect(() => assertPermission("VIEWER", "admin:users")).toThrow();
  });
});
