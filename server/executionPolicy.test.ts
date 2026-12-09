import { describe, expect, it } from "vitest";
import { resolveEffectiveExecutionPolicy } from "./executionPolicy";

const globalPolicy = {
  schemaVersion: 1 as const,
  policyId: "scp-execution",
  version: 4,
  limits: {
    maximumAllowedRisk: "HIGH" as const,
    maximumCreditsPerMission: 100,
    maximumCreditsPerUnit: 25,
  },
};

describe("hybrid execution policy", () => {
  it("inherits global ceilings when the validated TR has no narrower limits", () => {
    const result = resolveEffectiveExecutionPolicy(globalPolicy, {});
    expect(result.limits).toEqual(globalPolicy.limits);
    expect(result.missionOverrides).toEqual([]);
    expect(result.globalPolicyVersion).toBe(4);
  });

  it("applies stricter risk and credit ceilings from the TR", () => {
    const result = resolveEffectiveExecutionPolicy(globalPolicy, {
      maximumAllowedRisk: "MEDIUM",
      maximumCreditsPerMission: 60,
      maximumCreditsPerUnit: 10,
    });
    expect(result.limits).toEqual({
      maximumAllowedRisk: "MEDIUM",
      maximumCreditsPerMission: 60,
      maximumCreditsPerUnit: 10,
    });
    expect(result.missionOverrides).toHaveLength(3);
  });

  it("rejects a TR that attempts to loosen the global risk ceiling", () => {
    expect(() => resolveEffectiveExecutionPolicy(globalPolicy, {
      maximumAllowedRisk: "CRITICAL",
    })).toThrow(/não pode superar a política global/);
  });

  it("rejects a TR that attempts to raise a credit ceiling", () => {
    expect(() => resolveEffectiveExecutionPolicy(globalPolicy, {
      maximumCreditsPerUnit: 26,
    })).toThrow(/não pode superar a política global/);
  });

  it("rejects malformed, negative, or non-finite limits", () => {
    expect(() => resolveEffectiveExecutionPolicy(globalPolicy, {
      maximumCreditsPerUnit: -1,
    })).toThrow();
    expect(() => resolveEffectiveExecutionPolicy(globalPolicy, {
      maximumCreditsPerMission: Number.POSITIVE_INFINITY,
    })).toThrow();
    expect(() => resolveEffectiveExecutionPolicy(null, {})).toThrow();
  });
});
