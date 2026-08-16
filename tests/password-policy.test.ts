import { describe, expect, it } from "vitest";
import {
  assertPasswordPolicy,
  generateTemporaryPassword,
} from "@/lib/auth/password-policy";

describe("password policy", () => {
  it("accepts a sufficiently strong password", () => {
    expect(() => assertPasswordPolicy("Password123!")).not.toThrow();
  });

  it("rejects short passwords", () => {
    expect(() => assertPasswordPolicy("Ab1")).toThrow();
  });

  it("rejects passwords without a digit", () => {
    expect(() => assertPasswordPolicy("PasswordOnly")).toThrow();
  });

  it("rejects passwords with surrounding whitespace", () => {
    expect(() => assertPasswordPolicy(" Password123!")).toThrow();
  });

  it("generates passwords that satisfy the policy", () => {
    for (let i = 0; i < 20; i += 1) {
      expect(() => assertPasswordPolicy(generateTemporaryPassword())).not.toThrow();
    }
  });
});
