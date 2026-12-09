-- CI verification for the single canonical mission registry.
DO $test$
DECLARE
  operational_id integer;
  governance_id integer;
  canonical_key text;
  legacy_parameter_count integer;
  canonical_parameter_count integer;
  validation_result jsonb;
BEGIN
  IF to_regclass('sofia."governanceMissions"') IS NOT NULL THEN
    RAISE EXCEPTION 'TEST FAILURE: legacy governanceMissions table still exists';
  END IF;

  SELECT id INTO operational_id
  FROM sofia.tasks WHERE "missionKey" = 'SCP-TASK-000021';
  IF operational_id IS NULL THEN
    RAISE EXCEPTION 'TEST FAILURE: operational SCP mission 21 disappeared';
  END IF;
  IF (SELECT "missionClass" FROM sofia.tasks WHERE id = operational_id) <> 'OPERATIONAL' THEN
    RAISE EXCEPTION 'TEST FAILURE: operational mission 21 was reclassified';
  END IF;

  SELECT id, "missionKey" INTO governance_id, canonical_key
  FROM sofia.tasks WHERE "legacyMissionKey" = 'MISSION_0021';
  IF governance_id IS NULL THEN
    RAISE EXCEPTION 'TEST FAILURE: governance MISSION_0021 was not migrated';
  END IF;
  IF canonical_key = 'SCP-TASK-000021' THEN
    RAISE EXCEPTION 'TEST FAILURE: governance MISSION_0021 collided with operational mission 21';
  END IF;
  IF (SELECT "missionClass" FROM sofia.tasks WHERE id = governance_id) <> 'GOVERNANCE' THEN
    RAISE EXCEPTION 'TEST FAILURE: governance mission class was not preserved';
  END IF;
  IF (SELECT count(*) FROM sofia.tasks WHERE "missionClass" = 'GOVERNANCE' AND "legacyMissionId" IS NOT NULL) <> 34 THEN
    RAISE EXCEPTION 'TEST FAILURE: not all 34 governance missions were migrated';
  END IF;
  IF (SELECT count(DISTINCT "missionKey") FROM sofia.tasks) <> (SELECT count(*) FROM sofia.tasks WHERE "missionKey" IS NOT NULL) THEN
    RAISE EXCEPTION 'TEST FAILURE: canonical mission keys are not unique';
  END IF;

  SELECT count(*) INTO legacy_parameter_count
  FROM sofia.get_mission_parameters('MISSION_0021');
  SELECT count(*) INTO canonical_parameter_count
  FROM sofia.get_mission_parameters(canonical_key);
  IF legacy_parameter_count <> 2 OR canonical_parameter_count <> 2 THEN
    RAISE EXCEPTION 'TEST FAILURE: parameter RPC did not resolve both legacy and canonical keys';
  END IF;

  validation_result := sofia.validate_mission_parameters(
    'MISSION_0021',
    '{"side":"BUY","allow_partial":true}'::jsonb
  );
  IF (validation_result ->> 'valid')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: legacy-key parameter validation failed: %', validation_result;
  END IF;

  validation_result := sofia.validate_mission_parameters(
    canonical_key,
    '{"side":"BUY","allow_partial":true}'::jsonb
  );
  IF (validation_result ->> 'valid')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: canonical-key parameter validation failed: %', validation_result;
  END IF;

  IF (SELECT count(*) FROM sofia."missionParameterOptions") <> 1 THEN
    RAISE EXCEPTION 'TEST FAILURE: mission parameter options were lost';
  END IF;
  IF (SELECT count(*) FROM sofia."missionParameters" WHERE "taskId" = governance_id) <> 2 THEN
    RAISE EXCEPTION 'TEST FAILURE: mission parameters were not linked by canonical taskId';
  END IF;
  IF (SELECT "githubSyncStatus" FROM sofia.tasks WHERE id = governance_id) <> 'legacy_import' THEN
    RAISE EXCEPTION 'TEST FAILURE: imported mission was not excluded from automatic GitHub mirror retries';
  END IF;
END;
$test$;
