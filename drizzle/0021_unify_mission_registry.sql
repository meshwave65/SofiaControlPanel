BEGIN;

-- 0021: one canonical mission registry.
-- Governance mission metadata is folded into sofia.tasks. Historical keys and
-- GitHub paths remain on the canonical task row. Parameter catalogs keep their
-- legacy key for compatibility while gaining a real FK to the canonical task.
-- This migration is intentionally not part of startup bootstrap; apply through
-- the approved Supabase migration procedure after the application release is ready.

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
      ADD CONSTRAINT tasks_missionClass_check
      CHECK ("missionClass" IN ('GOVERNANCE', 'OPERATIONAL', 'RESEARCH', 'PRODUCT', 'INFRASTRUCTURE', 'OTHER'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS tasks_legacyMissionId_unique
  ON sofia.tasks ("legacyMissionId");
CREATE UNIQUE INDEX IF NOT EXISTS tasks_legacyMissionKey_unique
  ON sofia.tasks ("legacyMissionKey");

-- Fail closed if the expected legacy registry or required lookup rows changed.
DO $$
BEGIN
  IF to_regclass('sofia."governanceMissions"') IS NULL THEN
    RAISE EXCEPTION 'Expected legacy table sofia.governanceMissions was not found';
  END IF;
  IF (SELECT count(*) FROM sofia."governanceMissions") <> 34 THEN
    RAISE EXCEPTION 'Expected 34 legacy governance missions; found %',
      (SELECT count(*) FROM sofia."governanceMissions");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sofia.users WHERE "role" = 'admin' AND name = 'Mesh Wave') THEN
    RAISE EXCEPTION 'System migration actor Mesh Wave (admin) was not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sofia."taskPriorities" WHERE name = 'Média') THEN
    RAISE EXCEPTION 'Neutral migration priority Média was not found';
  END IF;
  IF EXISTS (
    SELECT 1 FROM sofia."governanceMissions" gm
    JOIN sofia.tasks t ON t."legacyMissionKey" = gm."missionKey"
  ) THEN
    RAISE EXCEPTION 'Some governance missions were already partially migrated; reconcile before retrying';
  END IF;
END $$;

-- The legacy rows include STAGED and PROGRESS values but do not carry the
-- versioned TR/Blueprint documents required by the live execution gate.
-- Suppress only the task dispatch/gate triggers during this archival import.
ALTER TABLE sofia.tasks DISABLE TRIGGER tasks_dispatch_staged;
ALTER TABLE sofia.tasks DISABLE TRIGGER tasks_require_validated_tr;

WITH source_rows AS (
  SELECT
    (base.max_id + row_number() OVER (ORDER BY gm.id))::integer AS new_id,
    actor.id AS actor_id,
    gm.id AS legacy_id,
    gm."missionKey" AS legacy_key,
    gm.status AS legacy_status,
    gm."canonicalPath" AS canonical_path,
    gm."legacyPath" AS legacy_path,
    gm."artifactCount" AS artifact_count,
    gm.title,
    gm.description,
    status_row.id AS status_id,
    priority_row.id AS priority_id,
    gm."createdAt" AS created_at,
    gm."updatedAt" AS updated_at
  FROM sofia."governanceMissions" gm
  CROSS JOIN (
    SELECT GREATEST(
      COALESCE(max(id), 0),
      COALESCE(max((regexp_match("missionKey", '^SCP-TASK-([0-9]+)
  CROSS JOIN LATERAL (
    SELECT id FROM sofia.users
    WHERE "role" = 'admin' AND name = 'Mesh Wave'
    ORDER BY id LIMIT 1
  ) actor
  JOIN sofia."taskStatuses" status_row ON status_row.name = gm.status
  CROSS JOIN LATERAL (
    SELECT id FROM sofia."taskPriorities" WHERE name = 'Média' LIMIT 1
  ) priority_row
)
INSERT INTO sofia.tasks (
  id, "missionKey",
  "createdBy", "ownerUserId", "creatorType", "missionClass",
  "legacyMissionId", "legacyMissionKey", "legacyStatus",
  "legacyCanonicalPath", "legacyPath", "legacyArtifactCount",
  "legacyCreatorUnknown", "legacyPriorityUnspecified",
  title, description, "statusId", "priorityId",
  "agentPinned", "githubSyncStatus", "manusStatus",
  "createdAt", "updatedAt"
)
OVERRIDING SYSTEM VALUE
SELECT
  new_id,
  'SCP-TASK-' || lpad(new_id::text, 6, '0'),
  actor_id, NULL, 'system', 'GOVERNANCE',
  legacy_id, legacy_key, legacy_status,
  canonical_path, legacy_path, artifact_count,
  true, true,
  title, description, status_id, priority_id,
  false, 'legacy_import', 'legacy_import',
  created_at, updated_at
FROM source_rows;

DO $
DECLARE
  task_id_sequence regclass;
  sequence_last_value bigint;
  maximum_task_id bigint;
BEGIN
  task_id_sequence := pg_get_serial_sequence('sofia.tasks', 'id')::regclass;
  EXECUTE format('SELECT last_value FROM %s', task_id_sequence)
    INTO sequence_last_value;
  SELECT max(id) INTO maximum_task_id FROM sofia.tasks;
  PERFORM setval(
    task_id_sequence,
    GREATEST(COALESCE(maximum_task_id, 1), COALESCE(sequence_last_value, 1)),
    true
  );
END $;

ALTER TABLE sofia.tasks ENABLE TRIGGER tasks_require_validated_tr;
ALTER TABLE sofia.tasks ENABLE TRIGGER tasks_dispatch_staged;

-- Preserve the parameter catalog and its option rows. The old textual key
-- remains as legacy metadata; taskId becomes the authoritative relationship.
ALTER TABLE sofia."missionParameters"
  ADD COLUMN IF NOT EXISTS "taskId" integer;

UPDATE sofia."missionParameters" p
SET "taskId" = t.id
FROM sofia.tasks t
WHERE t."legacyMissionKey" = p."missionKey"
  AND p."taskId" IS NULL;

DO $$
DECLARE
  parameter_count integer;
  linked_count integer;
  migrated_count integer;
BEGIN
  SELECT count(*) INTO parameter_count FROM sofia."missionParameters";
  SELECT count(*) INTO linked_count FROM sofia."missionParameters" WHERE "taskId" IS NOT NULL;
  SELECT count(*) INTO migrated_count FROM sofia.tasks WHERE "legacyMissionId" IS NOT NULL;

  IF migrated_count <> 34 THEN
    RAISE EXCEPTION 'Migration expected 34 canonical governance tasks; found %', migrated_count;
  END IF;
  IF (SELECT count(*) FROM sofia."governanceMissions") <> migrated_count THEN
    RAISE EXCEPTION 'Governance source count does not match migrated task count';
  END IF;
  IF parameter_count <> linked_count THEN
    RAISE EXCEPTION 'Only % of % mission parameters were linked to canonical tasks', linked_count, parameter_count;
  END IF;
  IF EXISTS (
    SELECT 1 FROM sofia.tasks
    WHERE "legacyMissionId" IS NOT NULL
      AND ("missionKey" IS NULL OR "missionKey" <> 'SCP-TASK-' || lpad(id::text, 6, '0'))
  ) THEN
    RAISE EXCEPTION 'A migrated governance mission has an invalid canonical missionKey';
  END IF;
END $$;

ALTER TABLE sofia."missionParameters"
  ALTER COLUMN "taskId" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'missionParameters_taskId_fkey'
      AND conrelid = 'sofia."missionParameters"'::regclass
  ) THEN
    ALTER TABLE sofia."missionParameters"
      ADD CONSTRAINT missionParameters_taskId_fkey
      FOREIGN KEY ("taskId") REFERENCES sofia.tasks(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS missionParameters_taskId_parameterKey_unique
  ON sofia."missionParameters" ("taskId", "parameterKey");
CREATE INDEX IF NOT EXISTS mission_parameters_task_lookup_idx
  ON sofia."missionParameters" ("taskId", "isActive", "sortOrder");

COMMENT ON COLUMN sofia.tasks."missionClass" IS
  'Mission nature/classification. Independent from creatorType, which records who created the mission.';
COMMENT ON COLUMN sofia.tasks."legacyMissionKey" IS
  'Original key from the retired governanceMissions registry; retained for traceability and compatibility.';
COMMENT ON COLUMN sofia."missionParameters"."missionKey" IS
  'Legacy textual key retained for compatibility. taskId is the authoritative FK to sofia.tasks.';

-- Keep the existing RPC signatures used by MW-Ex, accepting both the legacy
-- MISSION_xxxx key and the canonical SCP-TASK_xxxxxx key.
CREATE OR REPLACE FUNCTION sofia.get_mission_parameters(p_mission_key text)
RETURNS TABLE(
  parameter_key text, label text, description text, value_type text,
  validation jsonb, is_required boolean, sort_order integer, options jsonb
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'sofia', 'public', 'pg_temp'
AS $function$
  SELECT
    p."parameterKey", p.label, p.description, p."valueType",
    p.validation, p."isRequired", p."sortOrder",
    coalesce(
      jsonb_agg(jsonb_build_object(
        'value', o.value,
        'label', o.label,
        'description', o.description,
        'sort_order', o."sortOrder"
      ) ORDER BY o."sortOrder", o.id) FILTER (WHERE o.id IS NOT NULL),
      '[]'::jsonb
    )
  FROM sofia."missionParameters" p
  LEFT JOIN sofia."missionParameterOptions" o
    ON o."parameterId" = p.id AND o."isActive" = true
  WHERE p."taskId" = (
    SELECT t.id FROM sofia.tasks t
    WHERE t."missionKey" = p_mission_key OR t."legacyMissionKey" = p_mission_key
    ORDER BY (t."missionKey" = p_mission_key) DESC
    LIMIT 1
  )
    AND p."isActive" = true
  GROUP BY p.id, p."parameterKey", p.label, p.description,
           p."valueType", p.validation, p."isRequired", p."sortOrder"
  ORDER BY p."sortOrder", p.id;
$function$;

CREATE OR REPLACE FUNCTION sofia.validate_mission_parameters(
  p_mission_key text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'sofia', 'public', 'pg_temp'
AS $function$
DECLARE
  v_task_id integer;
  v_param record;
  v_value jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_found boolean := false;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'errors', jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_PAYLOAD',
        'message', 'Payload must be a JSON object'
      ))
    );
  END IF;

  SELECT t.id INTO v_task_id
  FROM sofia.tasks t
  WHERE t."missionKey" = p_mission_key OR t."legacyMissionKey" = p_mission_key
  ORDER BY (t."missionKey" = p_mission_key) DESC
  LIMIT 1;

  FOR v_param IN
    SELECT "parameterKey" AS key, "valueType" AS value_type, "isRequired" AS is_required
    FROM sofia."missionParameters"
    WHERE "taskId" = v_task_id AND "isActive" = true
    ORDER BY "sortOrder"
  LOOP
    v_value := p_payload -> v_param.key;
    IF v_value IS NULL OR v_value = 'null'::jsonb THEN
      IF v_param.is_required THEN
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'code', 'REQUIRED', 'parameter', v_param.key,
          'message', 'Required parameter is missing'
        ));
      END IF;
      CONTINUE;
    END IF;

    IF v_param.value_type = 'enum' AND NOT EXISTS (
      SELECT 1
      FROM sofia."missionParameters" p
      JOIN sofia."missionParameterOptions" o ON o."parameterId" = p.id
      WHERE p."taskId" = v_task_id
        AND p."parameterKey" = v_param.key
        AND o.value = v_value #>> '{}'
        AND o."isActive" = true
    ) THEN
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_ENUM', 'parameter', v_param.key,
        'message', 'Value is not present in the active catalog'
      ));
    ELSIF v_param.value_type = 'boolean' AND jsonb_typeof(v_value) <> 'boolean' THEN
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_TYPE', 'parameter', v_param.key,
        'message', 'Boolean value expected'
      ));
    ELSIF v_param.value_type IN ('decimal', 'integer') AND jsonb_typeof(v_value) <> 'number' THEN
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_TYPE', 'parameter', v_param.key,
        'message', 'Numeric value expected'
      ));
    END IF;
  END LOOP;

  SELECT EXISTS (
    SELECT 1 FROM sofia."missionParameters"
    WHERE "taskId" = v_task_id AND "isActive" = true
  ) INTO v_found;

  IF NOT v_found THEN
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'code', 'UNKNOWN_MISSION',
      'message', 'Mission parameter catalog not found'
    ));
  END IF;

  RETURN jsonb_build_object(
    'valid', jsonb_array_length(v_errors) = 0,
    'errors', v_errors,
    'mission_key', p_mission_key
  );
END;
$function$;

-- No CASCADE: any unrecognized dependency aborts the transaction rather than
-- silently deleting an uninspected consumer.
ALTER TABLE sofia."missionParameters"
  DROP CONSTRAINT IF EXISTS "missionParameters_missionKey_fkey";

DROP TABLE sofia."governanceMissions";

COMMIT;
))[1]::bigint), 0)
    )::bigint AS max_id
    FROM sofia.tasks
  ) base
  CROSS JOIN LATERAL (
    SELECT id FROM sofia.users
    WHERE "role" = 'admin' AND name = 'Mesh Wave'
    ORDER BY id LIMIT 1
  ) actor
  JOIN sofia."taskStatuses" status_row ON status_row.name = gm.status
  CROSS JOIN LATERAL (
    SELECT id FROM sofia."taskPriorities" WHERE name = 'Média' LIMIT 1
  ) priority_row
)
INSERT INTO sofia.tasks (
  id, "missionKey",
  "createdBy", "ownerUserId", "creatorType", "missionClass",
  "legacyMissionId", "legacyMissionKey", "legacyStatus",
  "legacyCanonicalPath", "legacyPath", "legacyArtifactCount",
  "legacyCreatorUnknown", "legacyPriorityUnspecified",
  title, description, "statusId", "priorityId",
  "agentPinned", "githubSyncStatus", "manusStatus",
  "createdAt", "updatedAt"
)
OVERRIDING SYSTEM VALUE
SELECT
  new_id,
  'SCP-TASK-' || lpad(new_id::text, 6, '0'),
  actor_id, NULL, 'system', 'GOVERNANCE',
  legacy_id, legacy_key, legacy_status,
  canonical_path, legacy_path, artifact_count,
  true, true,
  title, description, status_id, priority_id,
  false, 'legacy_import', 'legacy_import',
  created_at, updated_at
FROM source_rows;

SELECT setval(
  pg_get_serial_sequence('sofia.tasks', 'id')::regclass,
  (SELECT max(id) FROM sofia.tasks),
  true
);

ALTER TABLE sofia.tasks ENABLE TRIGGER tasks_require_validated_tr;
ALTER TABLE sofia.tasks ENABLE TRIGGER tasks_dispatch_staged;

-- Preserve the parameter catalog and its option rows. The old textual key
-- remains as legacy metadata; taskId becomes the authoritative relationship.
ALTER TABLE sofia."missionParameters"
  ADD COLUMN IF NOT EXISTS "taskId" integer;

UPDATE sofia."missionParameters" p
SET "taskId" = t.id
FROM sofia.tasks t
WHERE t."legacyMissionKey" = p."missionKey"
  AND p."taskId" IS NULL;

DO $$
DECLARE
  parameter_count integer;
  linked_count integer;
  migrated_count integer;
BEGIN
  SELECT count(*) INTO parameter_count FROM sofia."missionParameters";
  SELECT count(*) INTO linked_count FROM sofia."missionParameters" WHERE "taskId" IS NOT NULL;
  SELECT count(*) INTO migrated_count FROM sofia.tasks WHERE "legacyMissionId" IS NOT NULL;

  IF migrated_count <> 34 THEN
    RAISE EXCEPTION 'Migration expected 34 canonical governance tasks; found %', migrated_count;
  END IF;
  IF (SELECT count(*) FROM sofia."governanceMissions") <> migrated_count THEN
    RAISE EXCEPTION 'Governance source count does not match migrated task count';
  END IF;
  IF parameter_count <> linked_count THEN
    RAISE EXCEPTION 'Only % of % mission parameters were linked to canonical tasks', linked_count, parameter_count;
  END IF;
  IF EXISTS (
    SELECT 1 FROM sofia.tasks
    WHERE "legacyMissionId" IS NOT NULL
      AND ("missionKey" IS NULL OR "missionKey" <> 'SCP-TASK-' || lpad(id::text, 6, '0'))
  ) THEN
    RAISE EXCEPTION 'A migrated governance mission has an invalid canonical missionKey';
  END IF;
END $$;

ALTER TABLE sofia."missionParameters"
  ALTER COLUMN "taskId" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'missionParameters_taskId_fkey'
      AND conrelid = 'sofia."missionParameters"'::regclass
  ) THEN
    ALTER TABLE sofia."missionParameters"
      ADD CONSTRAINT missionParameters_taskId_fkey
      FOREIGN KEY ("taskId") REFERENCES sofia.tasks(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS missionParameters_taskId_parameterKey_unique
  ON sofia."missionParameters" ("taskId", "parameterKey");
CREATE INDEX IF NOT EXISTS mission_parameters_task_lookup_idx
  ON sofia."missionParameters" ("taskId", "isActive", "sortOrder");

COMMENT ON COLUMN sofia.tasks."missionClass" IS
  'Mission nature/classification. Independent from creatorType, which records who created the mission.';
COMMENT ON COLUMN sofia.tasks."legacyMissionKey" IS
  'Original key from the retired governanceMissions registry; retained for traceability and compatibility.';
COMMENT ON COLUMN sofia."missionParameters"."missionKey" IS
  'Legacy textual key retained for compatibility. taskId is the authoritative FK to sofia.tasks.';

-- Keep the existing RPC signatures used by MW-Ex, accepting both the legacy
-- MISSION_xxxx key and the canonical SCP-TASK_xxxxxx key.
CREATE OR REPLACE FUNCTION sofia.get_mission_parameters(p_mission_key text)
RETURNS TABLE(
  parameter_key text, label text, description text, value_type text,
  validation jsonb, is_required boolean, sort_order integer, options jsonb
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'sofia', 'public', 'pg_temp'
AS $function$
  SELECT
    p."parameterKey", p.label, p.description, p."valueType",
    p.validation, p."isRequired", p."sortOrder",
    coalesce(
      jsonb_agg(jsonb_build_object(
        'value', o.value,
        'label', o.label,
        'description', o.description,
        'sort_order', o."sortOrder"
      ) ORDER BY o."sortOrder", o.id) FILTER (WHERE o.id IS NOT NULL),
      '[]'::jsonb
    )
  FROM sofia."missionParameters" p
  LEFT JOIN sofia."missionParameterOptions" o
    ON o."parameterId" = p.id AND o."isActive" = true
  WHERE p."taskId" = (
    SELECT t.id FROM sofia.tasks t
    WHERE t."missionKey" = p_mission_key OR t."legacyMissionKey" = p_mission_key
    ORDER BY (t."missionKey" = p_mission_key) DESC
    LIMIT 1
  )
    AND p."isActive" = true
  GROUP BY p.id, p."parameterKey", p.label, p.description,
           p."valueType", p.validation, p."isRequired", p."sortOrder"
  ORDER BY p."sortOrder", p.id;
$function$;

CREATE OR REPLACE FUNCTION sofia.validate_mission_parameters(
  p_mission_key text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'sofia', 'public', 'pg_temp'
AS $function$
DECLARE
  v_task_id integer;
  v_param record;
  v_value jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_found boolean := false;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'errors', jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_PAYLOAD',
        'message', 'Payload must be a JSON object'
      ))
    );
  END IF;

  SELECT t.id INTO v_task_id
  FROM sofia.tasks t
  WHERE t."missionKey" = p_mission_key OR t."legacyMissionKey" = p_mission_key
  ORDER BY (t."missionKey" = p_mission_key) DESC
  LIMIT 1;

  FOR v_param IN
    SELECT "parameterKey" AS key, "valueType" AS value_type, "isRequired" AS is_required
    FROM sofia."missionParameters"
    WHERE "taskId" = v_task_id AND "isActive" = true
    ORDER BY "sortOrder"
  LOOP
    v_value := p_payload -> v_param.key;
    IF v_value IS NULL OR v_value = 'null'::jsonb THEN
      IF v_param.is_required THEN
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'code', 'REQUIRED', 'parameter', v_param.key,
          'message', 'Required parameter is missing'
        ));
      END IF;
      CONTINUE;
    END IF;

    IF v_param.value_type = 'enum' AND NOT EXISTS (
      SELECT 1
      FROM sofia."missionParameters" p
      JOIN sofia."missionParameterOptions" o ON o."parameterId" = p.id
      WHERE p."taskId" = v_task_id
        AND p."parameterKey" = v_param.key
        AND o.value = v_value #>> '{}'
        AND o."isActive" = true
    ) THEN
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_ENUM', 'parameter', v_param.key,
        'message', 'Value is not present in the active catalog'
      ));
    ELSIF v_param.value_type = 'boolean' AND jsonb_typeof(v_value) <> 'boolean' THEN
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_TYPE', 'parameter', v_param.key,
        'message', 'Boolean value expected'
      ));
    ELSIF v_param.value_type IN ('decimal', 'integer') AND jsonb_typeof(v_value) <> 'number' THEN
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'code', 'INVALID_TYPE', 'parameter', v_param.key,
        'message', 'Numeric value expected'
      ));
    END IF;
  END LOOP;

  SELECT EXISTS (
    SELECT 1 FROM sofia."missionParameters"
    WHERE "taskId" = v_task_id AND "isActive" = true
  ) INTO v_found;

  IF NOT v_found THEN
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'code', 'UNKNOWN_MISSION',
      'message', 'Mission parameter catalog not found'
    ));
  END IF;

  RETURN jsonb_build_object(
    'valid', jsonb_array_length(v_errors) = 0,
    'errors', v_errors,
    'mission_key', p_mission_key
  );
END;
$function$;

-- No CASCADE: any unrecognized dependency aborts the transaction rather than
-- silently deleting an uninspected consumer.
ALTER TABLE sofia."missionParameters"
  DROP CONSTRAINT IF EXISTS "missionParameters_missionKey_fkey";

DROP TABLE sofia."governanceMissions";

COMMIT;
