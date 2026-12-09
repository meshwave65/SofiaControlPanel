-- Exercise the global execution policy constraints in disposable PostgreSQL.
INSERT INTO sofia."users" DEFAULT VALUES;

INSERT INTO sofia."executionGovernancePolicies" (
  "policyKey", version, state, "maximumAllowedRisk",
  "maximumCreditsPerMission", "maximumCreditsPerUnit",
  "createdByUserId", "changeReason"
) VALUES (
  'scp-execution', 1, 'DRAFT', 'HIGH', 100, 25, 1,
  'Initial policy fixture for migration validation'
);

UPDATE sofia."executionGovernancePolicies"
   SET state = 'ACTIVE',
       "approvedByUserId" = 1,
       "approvedAt" = now(),
       "effectiveAt" = now()
 WHERE "policyKey" = 'scp-execution' AND version = 1;

DO $test$
BEGIN
  BEGIN
    UPDATE sofia."executionGovernancePolicies"
       SET "maximumCreditsPerUnit" = 999
     WHERE "policyKey" = 'scp-execution' AND version = 1;
    RAISE EXCEPTION 'Expected immutable policy-content guard to reject update';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Expected immutable policy-content guard to reject update' THEN
      RAISE;
    END IF;
  END;

  BEGIN
    INSERT INTO sofia."executionGovernancePolicies" (
      "policyKey", version, state, "maximumAllowedRisk",
      "maximumCreditsPerMission", "maximumCreditsPerUnit",
      "createdByUserId", "approvedByUserId", "approvedAt", "effectiveAt",
      "changeReason"
    ) VALUES (
      'scp-execution', 2, 'ACTIVE', 'MEDIUM', 50, 10, 1, 1, now(), now(),
      'Must fail because only one active policy is allowed'
    );
    RAISE EXCEPTION 'Expected unique active-policy index to reject a second active policy';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END;
$test$;
