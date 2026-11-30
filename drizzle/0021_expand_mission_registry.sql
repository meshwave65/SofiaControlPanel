BEGIN;

-- 0021: expand phase for the single canonical mission registry.
-- Safe to apply before deploying the application update. This is additive:
-- existing tasks become OPERATIONAL by default, governanceMissions remains
-- intact, and missionParameters.taskId stays nullable until migration 0022.
-- Deploy the application after this migration; apply 0022 only after deploy.

ALTER TABLE sofia.tasks
  ADD COLUMN IF NOT EXISTS "missionClass" varchar(32) NOT NULL DEFAULT 'OPERATIONAL',
  ADD COLUMN IF NOT EXISTS "legacyMissionId" integer,
  ADD COLUMN IF NOT EXISTS "legacyMissionKey" varchar(64),
  ADD COLUMN IF NOT EXISTS "legacyStatus" varchar(32),
  ADD COLUMN IF NOT EXISTS "legacyCanonicalPath" varchar(512),
  ADD COLUMN IF NOT EXISTS "legacyPath" varchar(512),
  ADD COLUMN IF NOT EXISTS "legacyArtifactCount" integer,
  ADD COLUMN IF NOT EXISTS "legacyCreatorUnknown" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "legacyPriorityUnspecified" boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_missionClass_check'
      AND conrelid = 'sofia.tasks'::regclass
  ) THEN
    ALTER TABLE sofia.tasks
      ADD CONSTRAINT "tasks_missionClass_check"
      CHECK ("missionClass" IN ('GOVERNANCE', 'OPERATIONAL', 'RESEARCH', 'PRODUCT', 'INFRASTRUCTURE', 'OTHER'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "tasks_legacyMissionId_unique"
  ON sofia.tasks ("legacyMissionId");
CREATE UNIQUE INDEX IF NOT EXISTS "tasks_legacyMissionKey_unique"
  ON sofia.tasks ("legacyMissionKey");

ALTER TABLE sofia."missionParameters"
  ADD COLUMN IF NOT EXISTS "taskId" integer;

COMMENT ON COLUMN sofia.tasks."missionClass" IS
  'Mission nature/classification. Independent from creatorType, which records who created the mission.';
COMMENT ON COLUMN sofia.tasks."legacyMissionKey" IS
  'Original key from the retired governanceMissions registry; retained for traceability and compatibility.';

COMMIT;
