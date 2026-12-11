import { describe, expect, it } from "vitest";
import { selectFirstEligibleAgentId } from "./sofiaOrchestrator";

describe("dispatcher pool selection", () => {
  it("selects only the first entry in the already sorted eligibility pool", () => {
    expect(selectFirstEligibleAgentId([31, 18, 9])).toBe(31);
  });

  it("does not search or fall through when the pool is empty", () => {
    expect(selectFirstEligibleAgentId([])).toBeNull();
  });
});
