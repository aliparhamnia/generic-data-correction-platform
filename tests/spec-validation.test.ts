import { describe, expect, it } from "vitest";
import { correctionSpecSchema } from "@/engine/spec/schema";
import orderSpec from "../specs/fix-order-status.json";
import customerSpec from "../specs/fix-customer-account-state.json";

describe("spec validation", () => {
  it("accepts the sample order spec", () => {
    const parsed = correctionSpecSchema.safeParse(orderSpec);
    expect(parsed.success).toBe(true);
  });

  it("accepts the sample customer spec", () => {
    const parsed = correctionSpecSchema.safeParse(customerSpec);
    expect(parsed.success).toBe(true);
  });

  it("rejects raw sql-looking identifiers", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      target: { table: "orders; drop table users", primaryKey: "id" },
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects editable primary key", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      editableFields: [{ field: "id", label: "ID", type: "string" }],
    });
    expect(parsed.success).toBe(false);
  });

  it("requires primary key in select", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      search: { ...orderSpec.search, select: ["status"] },
    });
    expect(parsed.success).toBe(false);
  });
});
