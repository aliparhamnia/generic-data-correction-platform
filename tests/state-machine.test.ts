import { describe, expect, it } from "vitest";
import { assertTransition, canTransition } from "@/engine/workflow/state-machine";

describe("state machine", () => {
  it("allows the happy path", () => {
    expect(canTransition("DRAFT", "SEARCHED")).toBe(true);
    expect(canTransition("SEARCHED", "PREVIEWED")).toBe(true);
    expect(canTransition("PREVIEWED", "EXECUTING")).toBe(true);
    expect(canTransition("EXECUTING", "COMPLETED")).toBe(true);
  });

  it("allows approval path", () => {
    expect(canTransition("PREVIEWED", "PENDING_APPROVAL")).toBe(true);
    expect(canTransition("PENDING_APPROVAL", "APPROVED")).toBe(true);
    expect(canTransition("APPROVED", "EXECUTING")).toBe(true);
    expect(canTransition("PENDING_APPROVAL", "REJECTED")).toBe(true);
  });

  it("rejects illegal transitions", () => {
    expect(canTransition("COMPLETED", "EDITING")).toBe(false);
    expect(() => assertTransition("COMPLETED", "EDITING")).toThrow();
  });
});
