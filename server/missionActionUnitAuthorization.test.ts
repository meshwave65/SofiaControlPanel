import { describe, expect, it } from "vitest";
import { isMissionActionUnitAuthorizedForDispatch } from "./missionActionUnitAuthorization";

const base = {
  missionOwnerId: 1425,
  approvalUserId: null as number | null,
  approvedAt: null as Date | null,
  authorization: null as Record<string, unknown> | null,
  actionPlanVersionId: 1650,
  actionPlanContentHash: "plan-hash",
  trDocumentVersionId: 49,
};

describe("ACTION_PLAN unit dispatch authorization", () => {
  it("allows explicit approval by the mission owner with an approval timestamp", () => {
    expect(isMissionActionUnitAuthorizedForDispatch({
      ...base,
      approvalUserId: 1425,
      approvedAt: new Date("2026-12-12T15:00:05.515Z"),
    })).toBe(true);
  });

  it("rejects approval by a user other than the mission owner", () => {
    expect(isMissionActionUnitAuthorizedForDispatch({
      ...base,
      approvalUserId: 7,
      approvedAt: new Date(),
    })).toBe(false);
  });

  it("rejects an owner approval without its timestamp", () => {
    expect(isMissionActionUnitAuthorizedForDispatch({
      ...base,
      approvalUserId: 1425,
      approvedAt: null,
    })).toBe(false);
  });

  it("allows a complete current authorization derived from the validated TR scope", () => {
    expect(isMissionActionUnitAuthorizedForDispatch({
      ...base,
      authorization: {
        mode: "VALIDATED_TR_SCOPE",
        trDocumentVersionId: "49",
        actionPlanVersionId: 1650,
        actionPlanContentHash: "plan-hash",
      },
    })).toBe(true);
  });

  it("rejects stale TR, ACTION_PLAN version, or content hash evidence", () => {
    const staleCases = [
      { trDocumentVersionId: 48, actionPlanVersionId: 1650, actionPlanContentHash: "plan-hash" },
      { trDocumentVersionId: 49, actionPlanVersionId: 1649, actionPlanContentHash: "plan-hash" },
      { trDocumentVersionId: 49, actionPlanVersionId: 1650, actionPlanContentHash: "old-hash" },
    ];
    for (const authorization of staleCases) {
      expect(isMissionActionUnitAuthorizedForDispatch({
        ...base,
        authorization: { mode: "VALIDATED_TR_SCOPE", ...authorization },
      })).toBe(false);
    }
  });

  it("rejects mixed owner-approval and TR-scope fields when the owner did not approve", () => {
    expect(isMissionActionUnitAuthorizedForDispatch({
      ...base,
      approvalUserId: 7,
      approvedAt: null,
      authorization: {
        mode: "VALIDATED_TR_SCOPE",
        trDocumentVersionId: 49,
        actionPlanVersionId: 1650,
        actionPlanContentHash: "plan-hash",
      },
    })).toBe(false);
  });
});
