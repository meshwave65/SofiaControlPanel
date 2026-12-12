export type MissionActionUnitDispatchAuthorizationInput = {
  missionOwnerId: number;
  approvalUserId: number | null;
  approvedAt: Date | string | null;
  authorization?: Record<string, unknown> | null;
  actionPlanVersionId: number;
  actionPlanContentHash: string;
  trDocumentVersionId: number;
};

/**
 * An action-plan unit is dispatchable after either:
 * 1. explicit approval by the mission owner, with its timestamp; or
 * 2. a complete, current authorization derived from the validated TR scope.
 *
 * Partial/mixed approval data is never treated as authorization.
 */
export function isMissionActionUnitAuthorizedForDispatch(
  input: MissionActionUnitDispatchAuthorizationInput,
): boolean {
  const ownerApproved = input.approvalUserId === input.missionOwnerId
    && input.approvedAt !== null;

  if (ownerApproved) return true;

  if (input.approvalUserId !== null || input.approvedAt !== null) {
    return false;
  }

  const authorization = input.authorization;
  return authorization?.mode === "VALIDATED_TR_SCOPE"
    && Number(authorization.trDocumentVersionId) === input.trDocumentVersionId
    && Number(authorization.actionPlanVersionId) === input.actionPlanVersionId
    && authorization.actionPlanContentHash === input.actionPlanContentHash;
}
