import { describe, expect, it } from "vitest";
import { extractClientIp } from "@/lib/request-context";

describe("client ip extraction", () => {
  it("ignores forwarded headers when no proxy is trusted", () => {
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" });
    expect(extractClientIp(headers, 0)).toBeUndefined();
  });

  it("uses the client seen by the trusted proxy", () => {
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 10.0.0.2" });
    expect(extractClientIp(headers, 1)).toBe("10.0.0.2");
  });
});
