import { describe, expect, it } from "vitest";
import {
  selectFirstEligibleAgentId,
  shouldTransferTaskToReplacementAgent,
} from "./sofiaOrchestrator";

describe("dispatcher pool selection", () => {
  it("selects only the first entry in the already sorted eligibility pool", () => {
    expect(selectFirstEligibleAgentId([31, 18, 9])).toBe(31);
  });

  it("does not search or fall through when the pool is empty", () => {
    expect(selectFirstEligibleAgentId([])).toBeNull();
  });
});


describe("replacement after interrupted execution", () => {
  it("transfers a confirmed interrupted execution even if the former agent has credits again", () => {
    expect(shouldTransferTaskToReplacementAgent("execution_interrupted", 300)).toBe(true);
    expect(shouldTransferTaskToReplacementAgent("execution_interrupted", 0)).toBe(true);
  });

  it("resumes a credit-blocked execution with the same agent only after credits return", () => {
    expect(shouldTransferTaskToReplacementAgent("waiting_credit", 300)).toBe(false);
    expect(shouldTransferTaskToReplacementAgent("waiting_credit", 0)).toBe(true);
  });
});
