import { describe, expect, it } from "vitest";
import { evaluateExecutionGate, type ExecutionGateFacts } from "./executionGovernance";

const readyFacts: ExecutionGateFacts = {
  planApproved: true,
  sourceVersionsCurrent: true,
  dependenciesCompleted: true,
  riskClass: "LOW",
  maximumAllowedRisk: "MEDIUM",
  estimatedCredits: 2,
  availableBudgetCredits: 5,
  budgetEstimateVerified: true,
  permissionGranted: true,
  agentEligible: true,
  idempotencyKey: "mission-44:T01:approved-plan-v3",
  executionAdapterAvailable: true,
};

describe("deterministic action-unit execution gate", () => {
  it("fails closed when governance evidence is unknown", () => {
    const result = evaluateExecutionGate({
      ...readyFacts,
      dependenciesCompleted: null,
      riskClass: null,
      maximumAllowedRisk: null,
      estimatedCredits: null,
      availableBudgetCredits: null,
      budgetEstimateVerified: false,
      permissionGranted: false,
      agentEligible: false,
      idempotencyKey: null,
      executionAdapterAvailable: false,
    });
    expect(result.decision).toBe("BLOCKED");
    expect(result.blockers.map((item) => item.code)).toEqual(expect.arrayContaining([
      "DEPENDENCIES_UNVERIFIED",
      "RISK_POLICY_UNCONFIGURED",
      "BUDGET_UNVERIFIED",
      "PERMISSION_NOT_GRANTED",
      "AGENT_NOT_VERIFIED",
      "IDEMPOTENCY_NOT_CONFIGURED",
      "EXECUTION_ADAPTER_UNAVAILABLE",
    ]));
    expect(result.dispatchPerformed).toBe(false);
  });

  it("blocks when a dependency is incomplete or risk exceeds policy", () => {
    const result = evaluateExecutionGate({
      ...readyFacts,
      dependenciesCompleted: false,
      riskClass: "CRITICAL",
      maximumAllowedRisk: "HIGH",
    });
    expect(result.decision).toBe("BLOCKED");
    expect(result.blockers.map((item) => item.code)).toEqual(expect.arrayContaining([
      "DEPENDENCIES_PENDING",
      "RISK_LIMIT_EXCEEDED",
    ]));
  });

  it("blocks a budget overrun", () => {
    const result = evaluateExecutionGate({
      ...readyFacts,
      estimatedCredits: 6,
      availableBudgetCredits: 5,
    });
    expect(result.blockers.map((item) => item.code)).toContain("BUDGET_EXCEEDED");
  });

  it("authorizes the unit automatically when every deterministic gate is verified", () => {
    const result = evaluateExecutionGate(readyFacts);
    expect(result.decision).toBe("READY_FOR_SEPARATE_DISPATCH_GATE");
    expect(result.blockers).toEqual([]);
    expect(result.dispatchPerformed).toBe(false);
  });

  it("keeps only risk and budget blocked when TR authorization and runtime gates are verified", () => {
    const result = evaluateExecutionGate({
      ...readyFacts,
      riskClass: null,
      maximumAllowedRisk: null,
      estimatedCredits: null,
      availableBudgetCredits: null,
      budgetEstimateVerified: false,
      permissionGranted: true,
      agentEligible: true,
      executionAdapterAvailable: true,
    });
    expect(result.decision).toBe("BLOCKED");
    expect(result.blockers.map((item) => item.code)).toEqual(["RISK_POLICY_UNCONFIGURED", "BUDGET_UNVERIFIED"]);
    expect(result.dispatchPerformed).toBe(false);
  });
  it("never dispatches during preflight; the transactional dispatcher must revalidate", () => {
    const result = evaluateExecutionGate(readyFacts);
    expect(result.dispatchPerformed).toBe(false);
  });
});
