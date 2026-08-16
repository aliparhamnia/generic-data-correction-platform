import { describe, expect, it } from "vitest";
import { buildSearchConditions } from "@/engine/search/filters";
import { correctionSpecSchema } from "@/engine/spec/schema";
import orderSpec from "../specs/fix-order-status.json";

const spec = correctionSpecSchema.parse(orderSpec);
const operation = spec.operations[0];

describe("filter validation", () => {
  it("ignores empty optional filters", () => {
    const conditions = buildSearchConditions(operation, { id: "", customer_id: "cust-1" });
    expect(conditions.some((condition) => condition.field === "customer_id")).toBe(true);
    expect(conditions.some((condition) => condition.field === "id" && condition.value === "")).toBe(false);
  });

  it("rejects unknown filters", () => {
    expect(() => buildSearchConditions(operation, { secret: "yes" })).toThrow();
  });

  it("keeps spec base conditions", () => {
    const conditions = buildSearchConditions(operation, {});
    expect(conditions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "payment_status", value: "PAID" }),
        expect.objectContaining({ field: "status", value: "PENDING" }),
      ]),
    );
  });
});
