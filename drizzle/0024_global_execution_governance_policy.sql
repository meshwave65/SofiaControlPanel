-- 0024: versioned global execution policy for the SCP hybrid risk/budget model.
-- No policy is seeded or activated: until an authorized administrator creates
-- and activates a policy, execution remains fail-closed.
CREATE TABLE IF NOT EXISTS sofia."executionGovernancePolicies" (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "policyKey" varchar(64) NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  state varchar(16) NOT NULL DEFAULT 'DRAFT'
    CHECK (state IN ('DRAFT', 'ACTIVE', 'RETIRED')),
  "maximumAllowedRisk" varchar(16) NOT NULL
    CHECK ("maximumAllowedRisk" IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  "maximumCreditsPerMission" numeric(20, 6) NOT NULL
    CHECK ("maximumCreditsPerMission" >= 0),
  "maximumCreditsPerUnit" numeric(20, 6) NOT NULL
    CHECK ("maximumCreditsPerUnit" >= 0),
  "createdByUserId" integer NOT NULL REFERENCES sofia.users(id) ON DELETE RESTRICT,
  "approvedByUserId" integer REFERENCES sofia.users(id) ON DELETE RESTRICT,
  "approvedAt" timestamptz,
  "effectiveAt" timestamptz,
  "retiredAt" timestamptz,
  "changeReason" text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "executionGovernancePolicies_key_version_unique" UNIQUE ("policyKey", version),
  CONSTRAINT "executionGovernancePolicies_approval_pair_check"
    CHECK ((state = 'DRAFT' AND "approvedByUserId" IS NULL AND "approvedAt" IS NULL)
      OR (state IN ('ACTIVE', 'RETIRED') AND "approvedByUserId" IS NOT NULL AND "approvedAt" IS NOT NULL)),
  CONSTRAINT "executionGovernancePolicies_effective_check"
    CHECK ((state = 'DRAFT' AND "effectiveAt" IS NULL)
      OR (state IN ('ACTIVE', 'RETIRED') AND "effectiveAt" IS NOT NULL)),
  CONSTRAINT "executionGovernancePolicies_retired_check"
    CHECK ((state <> 'RETIRED' AND "retiredAt" IS NULL)
      OR (state = 'RETIRED' AND "retiredAt" IS NOT NULL)),
  CONSTRAINT "executionGovernancePolicies_reason_check"
    CHECK (length(trim("changeReason")) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "executionGovernancePolicies_one_active_idx"
  ON sofia."executionGovernancePolicies" ("policyKey")
  WHERE state = 'ACTIVE';

CREATE OR REPLACE FUNCTION sofia.guard_execution_governance_policy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, sofia
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Execution governance policies are append-only; retire a policy instead of deleting it';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD."policyKey" IS DISTINCT FROM NEW."policyKey"
       OR OLD.version IS DISTINCT FROM NEW.version
       OR OLD."maximumAllowedRisk" IS DISTINCT FROM NEW."maximumAllowedRisk"
       OR OLD."maximumCreditsPerMission" IS DISTINCT FROM NEW."maximumCreditsPerMission"
       OR OLD."maximumCreditsPerUnit" IS DISTINCT FROM NEW."maximumCreditsPerUnit"
       OR OLD."createdByUserId" IS DISTINCT FROM NEW."createdByUserId"
       OR OLD."changeReason" IS DISTINCT FROM NEW."changeReason"
       OR OLD."createdAt" IS DISTINCT FROM NEW."createdAt" THEN
      RAISE EXCEPTION 'Execution governance policy contents are immutable; create a new version';
    END IF;

    IF OLD.state = 'DRAFT' AND NEW.state NOT IN ('DRAFT', 'ACTIVE') THEN
      RAISE EXCEPTION 'Invalid execution policy transition';
    ELSIF OLD.state = 'ACTIVE' AND NEW.state NOT IN ('ACTIVE', 'RETIRED') THEN
      RAISE EXCEPTION 'Active execution policy can only remain active or be retired';
    ELSIF OLD.state = 'RETIRED' AND NEW.state <> 'RETIRED' THEN
      RAISE EXCEPTION 'Retired execution policy cannot be reactivated';
    END IF;

    IF OLD.state = 'DRAFT' AND NEW.state = 'ACTIVE'
       AND (NEW."approvedByUserId" IS NULL OR NEW."approvedAt" IS NULL OR NEW."effectiveAt" IS NULL) THEN
      RAISE EXCEPTION 'Activating a global execution policy requires explicit administrator approval and effective time';
    END IF;
    IF OLD.state = 'ACTIVE' AND NEW.state = 'RETIRED' AND NEW."retiredAt" IS NULL THEN
      RAISE EXCEPTION 'Retiring a global execution policy requires retiredAt';
    END IF;
  END IF;

  NEW."updatedAt" := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS execution_governance_policy_guard
  ON sofia."executionGovernancePolicies";
CREATE TRIGGER execution_governance_policy_guard
BEFORE UPDATE OR DELETE ON sofia."executionGovernancePolicies"
FOR EACH ROW EXECUTE FUNCTION sofia.guard_execution_governance_policy();

REVOKE ALL ON TABLE sofia."executionGovernancePolicies" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION sofia.guard_execution_governance_policy() FROM PUBLIC, anon, authenticated;
