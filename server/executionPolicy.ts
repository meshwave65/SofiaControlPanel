import { z } from "zod";
import type { RiskClass } from "./executionGovernance";

const riskOrder: Record<RiskClass, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export const ExecutionPolicyLimitsSchema = z.object({
  maximumAllowedRisk: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  maximumCreditsPerMission: z.number().finite().nonnegative(),
  maximumCreditsPerUnit: z.number().finite().nonnegative(),
}).strict();

export const GlobalExecutionPolicySchema = z.object({
  schemaVersion: z.literal(1),
  policyId: z.string().trim().min(1).max(128),
  version: z.number().int().positive(),
  limits: ExecutionPolicyLimitsSchema,
}).strict();

export const MissionExecutionLimitsSchema = ExecutionPolicyLimitsSchema.partial().strict();

export type ExecutionPolicyLimits = z.infer<typeof ExecutionPolicyLimitsSchema>;
export type GlobalExecutionPolicy = z.infer<typeof GlobalExecutionPolicySchema>;
export type MissionExecutionLimits = z.infer<typeof MissionExecutionLimitsSchema>;

export type EffectiveExecutionPolicy = {
  globalPolicyId: string;
  globalPolicyVersion: number;
  limits: ExecutionPolicyLimits;
  missionOverrides: Array<keyof ExecutionPolicyLimits>;
};

/**
 * Combines the active global ceiling with optional, stricter limits explicitly
 * attached to the validated TR version. Missing TR fields inherit the global
 * ceiling; they never mean unlimited. Any attempt to loosen a ceiling fails.
 */
export function resolveEffectiveExecutionPolicy(
  globalValue: unknown,
  missionValue: unknown,
): EffectiveExecutionPolicy {
  const globalPolicy = GlobalExecutionPolicySchema.parse(globalValue);
  const missionLimits = MissionExecutionLimitsSchema.parse(missionValue ?? {});
  const effective = { ...globalPolicy.limits };
  const overrides: Array<keyof ExecutionPolicyLimits> = [];

  if (missionLimits.maximumAllowedRisk !== undefined) {
    if (riskOrder[missionLimits.maximumAllowedRisk] > riskOrder[globalPolicy.limits.maximumAllowedRisk]) {
      throw new Error("TR inválido: o limite de risco não pode superar a política global do SCP.");
    }
    effective.maximumAllowedRisk = missionLimits.maximumAllowedRisk;
    overrides.push("maximumAllowedRisk");
  }

  for (const key of ["maximumCreditsPerMission", "maximumCreditsPerUnit"] as const) {
    const requested = missionLimits[key];
    if (requested === undefined) continue;
    if (requested > globalPolicy.limits[key]) {
      throw new Error("TR inválido: " + key + " não pode superar a política global do SCP.");
    }
    effective[key] = requested;
    overrides.push(key);
  }

  return {
    globalPolicyId: globalPolicy.policyId,
    globalPolicyVersion: globalPolicy.version,
    limits: effective,
    missionOverrides: overrides,
  };
}
