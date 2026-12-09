import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { resolveEffectiveExecutionPolicy, type EffectiveExecutionPolicy } from "./executionPolicy";

/**
 * Canonical key for the single SCP-wide execution ceiling.
 * Mission-specific limits, when present, may only tighten this policy.
 */
export const GLOBAL_EXECUTION_POLICY_KEY = "SCP_GLOBAL_EXECUTION";

export type MissionExecutionPolicyResolution =
  | { available: true; effective: EffectiveExecutionPolicy; trVersionId: number; trContentHash: string }
  | { available: false; reason: "database_unavailable" | "active_policy_missing" | "active_policy_ambiguous" | "validated_tr_missing" | "tr_hash_mismatch" | "invalid_limits"; detail: string };

/**
 * Loads the active global policy and the exact latest validated TR version.
 * The TR's optional structured limits are read only from immutable version
 * provenance.executionLimits. Missing limits inherit the global ceiling.
 * This function is read-only and never authorizes or dispatches a unit.
 */
export async function resolveMissionExecutionPolicy(input: {
  missionTaskId: number;
  trVersionId: number;
}): Promise<MissionExecutionPolicyResolution> {
  const database = await getDb();
  if (!database) {
    return { available: false, reason: "database_unavailable", detail: "Banco de dados indisponível." };
  }

  const policyRows = await database.execute(sql`
    SELECT id, "policyKey", version, "maximumAllowedRisk",
           "maximumCreditsPerMission", "maximumCreditsPerUnit"
    FROM sofia."executionGovernancePolicies"
    WHERE "policyKey" = ${GLOBAL_EXECUTION_POLICY_KEY}
      AND state = 'ACTIVE'
    ORDER BY version DESC
    LIMIT 2
  `) as any[];

  if (policyRows.length === 0) {
    return { available: false, reason: "active_policy_missing", detail: "Não existe política global ativa do SCP." };
  }
  if (policyRows.length !== 1) {
    return { available: false, reason: "active_policy_ambiguous", detail: "Há mais de uma política global ativa; resolução bloqueada." };
  }

  const trRows = await database.execute(sql`
    SELECT v.id, v.version, v.state, v.content, v."contentHash", v.provenance
    FROM sofia."missionDocumentVersions" v
    INNER JOIN sofia."missionDocuments" d ON d.id = v."documentId"
    INNER JOIN sofia."missionDocumentTypes" t ON t.id = d."documentTypeId"
    WHERE v.id = ${input.trVersionId}
      AND d."taskId" = ${input.missionTaskId}
      AND d."documentKey" = 'TR'
      AND t."typeKey" = 'TR'
      AND v.state IN ('VALIDATED', 'ACTIVE', 'REORIENTED')
      AND v.version = (
        SELECT MAX(latest.version)
        FROM sofia."missionDocumentVersions" latest
        WHERE latest."documentId" = d.id
      )
    LIMIT 1
  `) as any[];

  const tr = trRows[0];
  if (!tr) {
    return { available: false, reason: "validated_tr_missing", detail: "A versão informada não é o TR vigente validado da missão." };
  }

  const trContentHash = createHash("sha256").update(String(tr.content), "utf8").digest("hex");
  if (tr.contentHash && tr.contentHash !== trContentHash) {
    return { available: false, reason: "tr_hash_mismatch", detail: "O hash persistido do TR não confere com seu conteúdo." };
  }

  const provenance = tr.provenance && typeof tr.provenance === "object" && !Array.isArray(tr.provenance)
    ? tr.provenance as Record<string, unknown>
    : {};
  const missionLimits = provenance.executionLimits ?? {};

  try {
    const policy = policyRows[0];
    const effective = resolveEffectiveExecutionPolicy({
      schemaVersion: 1,
      policyId: String(policy.policyKey),
      version: Number(policy.version),
      limits: {
        maximumAllowedRisk: policy.maximumAllowedRisk,
        maximumCreditsPerMission: Number(policy.maximumCreditsPerMission),
        maximumCreditsPerUnit: Number(policy.maximumCreditsPerUnit),
      },
    }, missionLimits);
    return {
      available: true,
      effective,
      trVersionId: Number(tr.id),
      trContentHash,
    };
  } catch (error) {
    return {
      available: false,
      reason: "invalid_limits",
      detail: error instanceof Error ? error.message : "Limites de execução inválidos.",
    };
  }
}
