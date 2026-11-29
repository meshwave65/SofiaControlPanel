-- Confirms that a validated TR alone is sufficient for initial dispatch.
-- FR, CHECKPOINT, HANDOFF, Blueprint and FOR are authored by the receiving agent.
-- A mission without a validated TR remains blocked.
-- Runs only against the disposable PostgreSQL database in GitHub Actions.

DO $test$
DECLARE
  owner_id integer;
  mission_with_tr_id integer;
  mission_without_tr_id integer;
  tr_document_id integer;
BEGIN
  INSERT INTO sofia.users DEFAULT VALUES RETURNING id INTO owner_id;

  INSERT INTO sofia.tasks ("statusId", "createdBy", title)
  VALUES ((SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'), owner_id, 'Validated TR only')
  RETURNING id INTO mission_with_tr_id;

  INSERT INTO sofia."missionDocuments" ("taskId", "documentTypeId", "documentKey", title)
  VALUES (
    mission_with_tr_id,
    (SELECT id FROM sofia."missionDocumentTypes" WHERE "typeKey" = 'TR'),
    'TR',
    'Validated TR'
  )
  RETURNING id INTO tr_document_id;

  INSERT INTO sofia."missionDocumentVersions" ("documentId", version, state, content, "authorType")
  VALUES (tr_document_id, 1, 'VALIDATED', 'CI validated TR fixture', 'HUMAN');

  -- No agent-owned artifacts exist before the dispatch.
  UPDATE sofia.tasks
     SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'STAGED')
   WHERE id = mission_with_tr_id;

  IF (SELECT "manusStatus" FROM sofia.tasks WHERE id = mission_with_tr_id) IS DISTINCT FROM 'dispatch_pending' THEN
    RAISE EXCEPTION 'TEST FAILURE: validated TR without FR/Blueprint did not reach dispatch_pending';
  END IF;

  IF EXISTS (
    SELECT 1 FROM sofia."missionDocuments"
     WHERE "taskId" = mission_with_tr_id AND "documentKey" IN ('BLUEPRINT', 'FR', 'FOR', 'CHECKPOINT', 'HANDOFF')
  ) THEN
    RAISE EXCEPTION 'TEST FAILURE: agent-owned artifacts unexpectedly existed before dispatch';
  END IF;

  INSERT INTO sofia.tasks ("statusId", "createdBy", title)
  VALUES ((SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'), owner_id, 'Mission without TR')
  RETURNING id INTO mission_without_tr_id;

  BEGIN
    UPDATE sofia.tasks
       SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'STAGED')
     WHERE id = mission_without_tr_id;
    RAISE EXCEPTION 'TEST FAILURE: mission without validated TR reached STAGED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'TEST FAILURE:%' THEN RAISE; END IF;
  END;
END;
$test$;
