import { describe, expect, it } from "vitest";
import { correctionSpecSchema } from "@/engine/spec/schema";
import orderSpec from "../specs/fix-order-status.json";
import customerSpec from "../specs/fix-customer-account-state.json";
import hseSpec from "../specs/fix-hse-incident-status.json";

describe("spec validation", () => {
  it("accepts the sample order spec", () => {
    const parsed = correctionSpecSchema.safeParse(orderSpec);
    expect(parsed.success).toBe(true);
  });

  it("accepts the sample customer spec", () => {
    const parsed = correctionSpecSchema.safeParse(customerSpec);
    expect(parsed.success).toBe(true);
  });

  it("accepts the sample mssql hse spec", () => {
    const parsed = correctionSpecSchema.safeParse(hseSpec);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.operations[0]?.engine).toBe("mssql");
      expect(parsed.data.operations[0]?.databaseEnv).toBe("TARGET_HSE_URL");
    }
  });

  it("rejects raw sql-looking identifiers", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      operations: [
        {
          ...orderSpec.operations[0],
          target: { table: "orders; drop table users", primaryKey: "id" },
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects editable primary key", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      operations: [
        {
          ...orderSpec.operations[0],
          editableFields: [{ field: "id", label: "ID", type: "string" }],
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it("requires primary key in select", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      operations: [
        {
          ...orderSpec.operations[0],
          search: { ...orderSpec.operations[0].search, select: ["status"] },
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it("requires databaseEnv and engine", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      operations: [
        {
          ...orderSpec.operations[0],
          databaseEnv: undefined,
          engine: undefined,
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects lowercase env keys", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      operations: [
        {
          ...orderSpec.operations[0],
          databaseEnv: "target_database_url",
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects duplicate operation ids", () => {
    const parsed = correctionSpecSchema.safeParse({
      ...orderSpec,
      operations: [orderSpec.operations[0], orderSpec.operations[0]],
    });
    expect(parsed.success).toBe(false);
  });
});
