import path from "path";
import { describe, expect, it } from "vitest";
import { FileSystemSpecProvider } from "@/engine/spec/filesystem-provider";

describe("filesystem spec provider", () => {
  it("loads and validates sample specs", async () => {
    const provider = new FileSystemSpecProvider(path.join(process.cwd(), "specs"));
    const loaded = await provider.list();
    const valid = loaded.filter((item) => item.valid);
    expect(valid.map((item) => item.spec.id).sort()).toEqual([
      "fix-customer-account-state",
      "fix-hse-incident-status",
      "fix-order-status",
    ]);
  });

  it("returns spec json that can be exported for review", async () => {
    const provider = new FileSystemSpecProvider(path.join(process.cwd(), "specs"));
    const loaded = await provider.getById("fix-order-status");
    expect(loaded?.valid).toBe(true);
    if (!loaded?.valid) {
      return;
    }
    const serialized = JSON.stringify(loaded.spec, null, 2);
    expect(serialized).toContain('"id": "fix-order-status"');
    expect(serialized).not.toMatch(/postgres:\/\//i);
    expect(serialized).not.toMatch(/password=/i);
  });
});
