-- 0023: ACTION_PLAN units inherit execution authorization from the validated TR.
-- This migration is prepared for CI/review only; it is not applied to production here.
CREATE OR REPLACE FUNCTION sofia.validate_mission_action_unit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, sofia
AS $function$
DECLARE
  mission_owner_id integer;
  task_owner_id integer;
  task_parent_id integer;
  plan_state text;
  plan_document_id integer;
  plan_version_number integer;
  plan_content_hash text;
  plan_content text;
  plan_type text;
  latest_plan_version_id integer;
  plan_source_version_id integer;
  plan_provenance jsonb;
  current_tr_version_id integer;
  current_tr_state text;
  current_blueprint_version_id integer;
  current_blueprint_state text;
  current_blueprint_tr_version_id integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."state" NOT IN ('REGISTERED', 'AWAITING_APPROVAL')
       OR NEW."approvalUserId" IS NOT NULL
       OR NEW."approvedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Action-plan units must be registered before individual approval';
    END IF;
  ELSE
    IF OLD."missionTaskId" IS DISTINCT FROM NEW."missionTaskId"
       OR OLD."actionPlanDocumentId" IS DISTINCT FROM NEW."actionPlanDocumentId"
       OR OLD."actionPlanVersionId" IS DISTINCT FROM NEW."actionPlanVersionId"
       OR OLD."actionPlanVersionNumber" IS DISTINCT FROM NEW."actionPlanVersionNumber"
       OR OLD."actionPlanContentHash" IS DISTINCT FROM NEW."actionPlanContentHash"
       OR OLD."unitId" IS DISTINCT FROM NEW."unitId"
       OR OLD."unitTitle" IS DISTINCT FROM NEW."unitTitle"
       OR OLD."idempotencyKey" IS DISTINCT FROM NEW."idempotencyKey"
       OR (OLD."operationalTaskId" IS NOT NULL
         AND OLD."operationalTaskId" IS DISTINCT FROM NEW."operationalTaskId") THEN
      RAISE EXCEPTION 'Action-plan unit identity is immutable';
    END IF;

    IF OLD."approvalUserId" IS NOT NULL
       AND (OLD."approvalUserId" IS DISTINCT FROM NEW."approvalUserId"
         OR OLD."approvedAt" IS DISTINCT FROM NEW."approvedAt") THEN
      RAISE EXCEPTION 'Action-plan unit approval is immutable';
    END IF;

    IF OLD.state IS DISTINCT FROM NEW.state THEN
      IF NOT (
        (OLD.state = 'REGISTERED' AND NEW.state IN ('AWAITING_APPROVAL', 'BLOCKED', 'CANCELLED'))
        OR (OLD.state = 'AWAITING_APPROVAL' AND NEW.state IN ('APPROVED', 'BLOCKED', 'CANCELLED'))
        OR (OLD.state = 'APPROVED' AND NEW.state IN ('READY_FOR_DISPATCH', 'BLOCKED', 'CANCELLED'))
        OR (OLD.state = 'READY_FOR_DISPATCH' AND NEW.state IN ('DISPATCHED', 'BLOCKED', 'CANCELLED'))
        OR (OLD.state = 'BLOCKED' AND NEW.state = 'CANCELLED')
      ) THEN
        RAISE EXCEPTION 'Invalid action-plan unit state transition: % -> %', OLD.state, NEW.state;
      END IF;
    END IF;
  END IF;

  SELECT "createdBy" INTO mission_owner_id
    FROM sofia.tasks
   WHERE id = NEW."missionTaskId"
     AND "parentTaskId" IS NULL;
  IF mission_owner_id IS NULL THEN
    RAISE EXCEPTION 'Action-plan unit mission must reference an owned root mission';
  END IF;

  SELECT type_row."typeKey",
         document_row."taskId",
         version_row."documentId",
         version_row."version",
         version_row."state",
         version_row."contentHash",
         version_row."content",
         version_row."sourceDocumentVersionId",
         version_row.provenance
    INTO plan_type,
         task_parent_id,
         plan_document_id,
         plan_version_number,
         plan_state,
         plan_content_hash,
         plan_content,
         plan_source_version_id,
         plan_provenance
    FROM sofia."missionDocumentVersions" version_row
    JOIN sofia."missionDocuments" document_row ON document_row.id = version_row."documentId"
    JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
   WHERE version_row.id = NEW."actionPlanVersionId";

  IF plan_type IS DISTINCT FROM 'ACTION_PLAN'
     OR task_parent_id IS DISTINCT FROM NEW."missionTaskId"
     OR plan_document_id IS DISTINCT FROM NEW."actionPlanDocumentId"
     OR plan_version_number IS DISTINCT FROM NEW."actionPlanVersionNumber"
     OR plan_content_hash IS DISTINCT FROM NEW."actionPlanContentHash"
     OR plan_state IS DISTINCT FROM 'APPROVED' THEN
    RAISE EXCEPTION 'Action-plan unit must reference the exact approved ACTION_PLAN version';
  END IF;

  SELECT MAX(id) INTO latest_plan_version_id
    FROM sofia."missionDocumentVersions"
   WHERE "documentId" = NEW."actionPlanDocumentId";
  IF latest_plan_version_id IS DISTINCT FROM NEW."actionPlanVersionId" THEN
    RAISE EXCEPTION 'Action-plan unit cannot reference a stale plan version';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM jsonb_array_elements(plan_content::jsonb -> 'tasks') AS plan_task
     WHERE plan_task ->> 'id' = NEW."unitId"
       AND plan_task ->> 'title' = NEW."unitTitle"
  ) THEN
    RAISE EXCEPTION 'Action-plan unit identity does not match the approved plan content';
  END IF;

  IF NEW."approvalUserId" IS NOT NULL AND NEW."approvalUserId" <> mission_owner_id THEN
    RAISE EXCEPTION 'Action-plan unit approval must be recorded by the mission owner';
  END IF;

  IF NEW."state" IN ('APPROVED', 'READY_FOR_DISPATCH', 'DISPATCHED')
     AND (NEW."approvalUserId" IS NULL OR NEW."approvedAt" IS NULL) THEN
    IF NEW."approvalUserId" IS NOT NULL OR NEW."approvedAt" IS NOT NULL
       OR NEW."governanceEvidence" #>> '{authorization,mode}' IS DISTINCT FROM 'VALIDATED_TR_SCOPE'
       OR NEW."governanceEvidence" #>> '{authorization,actionPlanVersionId}' IS DISTINCT FROM NEW."actionPlanVersionId"::text
       OR NEW."governanceEvidence" #>> '{authorization,actionPlanContentHash}' IS DISTINCT FROM NEW."actionPlanContentHash"
       OR (
         plan_provenance ->> 'authorizationMode' IS DISTINCT FROM 'VALIDATED_TR_SCOPE'
         AND plan_provenance ->> 'action' IS DISTINCT FROM 'explicit_human_approval'
       ) THEN
      RAISE EXCEPTION 'Action-plan unit requires either a valid owner approval or an authorization derived from the validated TR';
    END IF;

    SELECT version_row.id, version_row.state
      INTO current_tr_version_id, current_tr_state
      FROM sofia."missionDocuments" document_row
      JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
      JOIN sofia."missionDocumentVersions" version_row ON version_row."documentId" = document_row.id
     WHERE document_row."taskId" = NEW."missionTaskId"
       AND document_row."documentKey" = 'TR'
       AND type_row."typeKey" = 'TR'
     ORDER BY version_row.version DESC
     LIMIT 1;

    SELECT version_row.id, version_row.state, version_row."sourceDocumentVersionId"
      INTO current_blueprint_version_id, current_blueprint_state, current_blueprint_tr_version_id
      FROM sofia."missionDocuments" document_row
      JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
      JOIN sofia."missionDocumentVersions" version_row ON version_row."documentId" = document_row.id
     WHERE document_row."taskId" = NEW."missionTaskId"
       AND document_row."documentKey" = 'BLUEPRINT'
       AND type_row."typeKey" = 'BLUEPRINT'
     ORDER BY version_row.version DESC
     LIMIT 1;

    IF current_tr_version_id IS NULL
       OR current_tr_state NOT IN ('VALIDATED', 'ACTIVE', 'REORIENTED')
       OR current_tr_version_id::text IS DISTINCT FROM NEW."governanceEvidence" #>> '{authorization,trDocumentVersionId}'
       OR (
         plan_provenance ->> 'authorizationMode' = 'VALIDATED_TR_SCOPE'
         AND plan_provenance ->> 'sourceTRVersionId' IS DISTINCT FROM current_tr_version_id::text
       )
       OR current_blueprint_version_id IS DISTINCT FROM plan_source_version_id
       OR current_blueprint_state NOT IN ('READY', 'ACTIVE')
       OR current_blueprint_tr_version_id IS DISTINCT FROM current_tr_version_id THEN
      RAISE EXCEPTION 'Automatic ACTION_PLAN authorization is stale or not bound to the current validated TR and Blueprint';
    END IF;
  END IF;

  -- Any established operational-task link is validated immediately, even
  -- while the unit remains APPROVED and the child is safely PAUSED.
  IF NEW."operationalTaskId" IS NOT NULL THEN
    SELECT "createdBy", "parentTaskId"
      INTO task_owner_id, task_parent_id
      FROM sofia.tasks
     WHERE id = NEW."operationalTaskId";
    IF task_owner_id IS DISTINCT FROM mission_owner_id
       OR task_parent_id IS DISTINCT FROM NEW."missionTaskId" THEN
      RAISE EXCEPTION 'Operational task must be a direct child of the same mission owner';
    END IF;
  END IF;

  IF NEW."state" IN ('READY_FOR_DISPATCH', 'DISPATCHED')
     AND NEW."operationalTaskId" IS NULL THEN
    RAISE EXCEPTION 'Dispatchable action-plan unit requires an operational task';
  END IF;

  NEW."updatedAt" := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION sofia.validate_mission_action_unit() FROM PUBLIC, anon, authenticated;

-- Automatically dispatch eligible STAGED tasks to the Sofia backend.
-- For missions with an ACTION_PLAN, only an explicitly approved and persisted
-- operational unit may reach this callback. Legacy missions without ACTION_PLAN
-- retain the original automatic-dispatch behavior.
-- The URL and shared secret are stored encrypted in Supabase Vault:
--   sofia_dispatch_url
--   sofia_dispatch_secret

CREATE OR REPLACE FUNCTION sofia.notify_task_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, sofia, vault, net
AS $function$
DECLARE
  staged_status_id integer;
  dispatch_url text;
  dispatch_secret text;
  mission_id integer;
  latest_action_plan_version_id integer;
  latest_action_plan_state text;
  latest_action_plan_hash text;
  latest_action_plan_authorization_mode text;
  latest_action_plan_provenance_action text;
  latest_action_plan_source_tr_id text;
  latest_action_plan_source_blueprint_id integer;
  latest_tr_version_id integer;
  latest_tr_state text;
  latest_blueprint_version_id integer;
  latest_blueprint_state text;
  latest_blueprint_tr_version_id integer;
  action_plan_document_exists boolean := false;
  authorized_unit_row_id integer;
  authorized_unit_id text;
  authorized_unit_key text;
  authorized_unit_title text;
BEGIN
  SELECT id
    INTO staged_status_id
    FROM sofia."taskStatuses"
   WHERE name = 'STAGED'
   LIMIT 1;

  IF staged_status_id IS NULL
     OR NEW."statusId" IS DISTINCT FROM staged_status_id
     THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD."statusId" IS NOT DISTINCT FROM NEW."statusId"
       AND OLD."agentId" IS NOT DISTINCT FROM NEW."agentId" THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Older installations may not yet have the mission-document schema.
  -- In that case no ACTION_PLAN can exist and the legacy path remains valid.
  IF to_regclass('sofia."missionDocuments"') IS NOT NULL
     AND to_regclass('sofia."missionDocumentVersions"') IS NOT NULL
     AND to_regclass('sofia."missionDocumentTypes"') IS NOT NULL THEN
    WITH RECURSIVE ancestors AS (
      SELECT id, "parentTaskId", ARRAY[id] AS path
        FROM sofia.tasks
       WHERE id = NEW.id
      UNION ALL
      SELECT parent.id, parent."parentTaskId", child.path || parent.id
        FROM sofia.tasks parent
        JOIN ancestors child ON parent.id = child."parentTaskId"
       WHERE NOT parent.id = ANY(child.path)
    )
    SELECT id INTO mission_id
      FROM ancestors
     WHERE "parentTaskId" IS NULL
     LIMIT 1;

    IF mission_id IS NULL THEN
      RAISE EXCEPTION 'Sofia dispatch blocked: root mission could not be resolved for task %', NEW.id;
    END IF;

    SELECT version_row.id, version_row.state, version_row."contentHash",
           version_row.provenance ->> 'authorizationMode',
           version_row.provenance ->> 'action',
           version_row.provenance ->> 'sourceTRVersionId',
           version_row."sourceDocumentVersionId"
      INTO latest_action_plan_version_id, latest_action_plan_state, latest_action_plan_hash,
           latest_action_plan_authorization_mode, latest_action_plan_provenance_action,
           latest_action_plan_source_tr_id, latest_action_plan_source_blueprint_id
      FROM sofia."missionDocuments" document_row
      JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
      JOIN sofia."missionDocumentVersions" version_row ON version_row."documentId" = document_row.id
     WHERE document_row."taskId" = mission_id
       AND document_row."documentKey" = 'ACTION_PLAN'
       AND type_row."typeKey" = 'ACTION_PLAN'
     ORDER BY version_row.version DESC
     LIMIT 1;

    SELECT EXISTS (
      SELECT 1
        FROM sofia."missionDocuments" document_row
        JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
       WHERE document_row."taskId" = mission_id
         AND document_row."documentKey" = 'ACTION_PLAN'
         AND type_row."typeKey" = 'ACTION_PLAN'
    ) INTO action_plan_document_exists;

    IF action_plan_document_exists AND latest_action_plan_version_id IS NULL THEN
      RAISE EXCEPTION 'Sofia dispatch blocked: ACTION_PLAN document exists without a persisted version';
    END IF;

    IF latest_action_plan_version_id IS NOT NULL THEN
      IF NEW."parentTaskId" IS DISTINCT FROM mission_id THEN
        RAISE EXCEPTION 'Sofia dispatch blocked: ACTION_PLAN operational task must be a direct child of its mission root';
      END IF;
      IF latest_action_plan_state IS DISTINCT FROM 'APPROVED'
         OR latest_action_plan_hash IS NULL THEN
        RAISE EXCEPTION 'Sofia dispatch blocked: current ACTION_PLAN is not approved or has no integrity hash';
      END IF;

      IF latest_action_plan_authorization_mode = 'VALIDATED_TR_SCOPE'
         OR latest_action_plan_provenance_action = 'explicit_human_approval' THEN
        SELECT version_row.id, version_row.state
          INTO latest_tr_version_id, latest_tr_state
          FROM sofia."missionDocuments" document_row
          JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
          JOIN sofia."missionDocumentVersions" version_row ON version_row."documentId" = document_row.id
         WHERE document_row."taskId" = mission_id
           AND document_row."documentKey" = 'TR'
           AND type_row."typeKey" = 'TR'
         ORDER BY version_row.version DESC
         LIMIT 1;

        SELECT version_row.id, version_row.state, version_row."sourceDocumentVersionId"
          INTO latest_blueprint_version_id, latest_blueprint_state, latest_blueprint_tr_version_id
          FROM sofia."missionDocuments" document_row
          JOIN sofia."missionDocumentTypes" type_row ON type_row.id = document_row."documentTypeId"
          JOIN sofia."missionDocumentVersions" version_row ON version_row."documentId" = document_row.id
         WHERE document_row."taskId" = mission_id
           AND document_row."documentKey" = 'BLUEPRINT'
           AND type_row."typeKey" = 'BLUEPRINT'
         ORDER BY version_row.version DESC
         LIMIT 1;

        IF latest_tr_version_id IS NULL
           OR latest_tr_state NOT IN ('VALIDATED', 'ACTIVE', 'REORIENTED')
           OR (latest_action_plan_authorization_mode = 'VALIDATED_TR_SCOPE'
             AND latest_tr_version_id::text IS DISTINCT FROM latest_action_plan_source_tr_id)
           OR latest_blueprint_version_id IS DISTINCT FROM latest_action_plan_source_blueprint_id
           OR latest_blueprint_state NOT IN ('READY', 'ACTIVE')
           OR latest_blueprint_tr_version_id IS DISTINCT FROM latest_tr_version_id THEN
          RAISE EXCEPTION 'Sofia dispatch blocked: ACTION_PLAN authorization is stale against the current TR/Blueprint';
        END IF;
      END IF;

      IF to_regclass('sofia."missionActionUnits"') IS NULL THEN
        RAISE EXCEPTION 'Sofia dispatch blocked: action-unit governance migration is not installed';
      END IF;

      SELECT id, "idempotencyKey", "unitId", "unitTitle"
        INTO authorized_unit_row_id, authorized_unit_key, authorized_unit_id, authorized_unit_title
        FROM sofia."missionActionUnits"
       WHERE "missionTaskId" = mission_id
         AND "operationalTaskId" = NEW.id
         AND "actionPlanVersionId" = latest_action_plan_version_id
         AND "actionPlanContentHash" = latest_action_plan_hash
         AND state = 'READY_FOR_DISPATCH'
         AND (
           ("approvalUserId" IS NOT NULL AND "approvedAt" IS NOT NULL)
           OR (
             "approvalUserId" IS NULL
             AND "approvedAt" IS NULL
             AND "governanceEvidence" #>> '{authorization,mode}' = 'VALIDATED_TR_SCOPE'
             AND "governanceEvidence" #>> '{authorization,actionPlanVersionId}' = "actionPlanVersionId"::text
             AND "governanceEvidence" #>> '{authorization,actionPlanContentHash}' = "actionPlanContentHash"
             AND "governanceEvidence" #>> '{authorization,trDocumentVersionId}' = latest_tr_version_id::text
           )
         )
       LIMIT 1;

      IF authorized_unit_row_id IS NULL OR authorized_unit_key IS NULL OR authorized_unit_id IS NULL THEN
        RAISE EXCEPTION 'Sofia dispatch blocked: task % has no approved, dispatch-ready ACTION_PLAN unit mapping', NEW.id;
      END IF;

      IF NOT EXISTS (
        SELECT 1
          FROM sofia."missionDocumentVersions" plan_version
          CROSS JOIN LATERAL jsonb_array_elements(plan_version.content::jsonb -> 'tasks') AS plan_task
         WHERE plan_version.id = latest_action_plan_version_id
           AND plan_task ->> 'id' = authorized_unit_id
           AND plan_task ->> 'title' = authorized_unit_title
      ) THEN
        RAISE EXCEPTION 'Sofia dispatch blocked: persisted unit does not match the exact approved ACTION_PLAN content';
      END IF;
    END IF;
  END IF;

  -- Persist dispatch intent before the asynchronous HTTP call. If the callback
  -- is rejected, times out, or Vault/network is temporarily unavailable, the
  -- heartbeat worker can safely retry. startTask() claims atomically.
  UPDATE sofia.tasks
     SET "manusStatus" = 'dispatch_pending',
         "updatedAt" = NOW()
   WHERE id = NEW.id
     AND "statusId" = staged_status_id
     AND "manusStatus" IS DISTINCT FROM 'dispatch_pending';

  SELECT decrypted_secret
    INTO dispatch_url
    FROM vault.decrypted_secrets
   WHERE name = 'sofia_dispatch_url'
   LIMIT 1;

  SELECT decrypted_secret
    INTO dispatch_secret
    FROM vault.decrypted_secrets
   WHERE name = 'sofia_dispatch_secret'
   LIMIT 1;

  IF dispatch_url IS NULL OR dispatch_secret IS NULL THEN
    RAISE WARNING 'Sofia automatic dispatch skipped: required Vault secrets are missing';
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := dispatch_url,
    body := jsonb_build_object(
      'taskId', NEW.id,
      'agentId', NEW."agentId",
      'actionPlanUnitId', authorized_unit_id,
      'idempotencyKey', authorized_unit_key
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sofia-dispatch-secret', dispatch_secret
    ),
    timeout_milliseconds := 60000
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION sofia.notify_task_dispatch() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tasks_dispatch_staged ON sofia.tasks;

CREATE TRIGGER tasks_dispatch_staged
AFTER INSERT OR UPDATE OF "statusId", "agentId"
ON sofia.tasks
FOR EACH ROW
EXECUTE FUNCTION sofia.notify_task_dispatch();

