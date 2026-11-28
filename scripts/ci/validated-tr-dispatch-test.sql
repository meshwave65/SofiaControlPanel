-- Confirms that a validated TR is sufficient for initial dispatch,
-- while a mission without a validated TR remains blocked.
-- Runs only against the disposable PostgreSQL database in GitHub Actions.

DO $test$
DECLARE
  owner_id integer;
  mission_with_tr_id integer;
  mission_without_tr_id integer;
  tr_document_id integer;
  tr_version_id integer;
  fr_document_id integer;
  mission_without_fr_id integer;
BEGIN
  INSERT INTO sofia.users DEFAULT VALUES RETURNING id INTO owner_id;

  INSERT INTO sofia.tasks ("statusId", "createdBy", title)
  VALUES ((SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'), owner_id, 'Validated TR without Blueprint')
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
  VALUES (tr_document_id, 1, 'VALIDATED', 'CI validated TR fixture', 'HUMAN')
  RETURNING id INTO tr_version_id;

  INSERT INTO sofia."missionDocuments" ("taskId", "documentTypeId", "documentKey", title)
  VALUES (mission_with_tr_id, (SELECT id FROM sofia."missionDocumentTypes" WHERE "typeKey" = 'FR'), 'FR', 'Initial FR')
  RETURNING id INTO fr_document_id;
  INSERT INTO sofia."missionDocumentVersions" ("documentId", version, state, content, "authorType", "sourceDocumentVersionId")
  VALUES (fr_document_id, 1, 'DRAFT', 'CI initial FR fixture', 'SOFIA', tr_version_id);

  -- No BLUEPRINT document/version is created for this mission.
  UPDATE sofia.tasks
     SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'STAGED')
   WHERE id = mission_with_tr_id;

  IF (SELECT "manusStatus" FROM sofia.tasks WHERE id = mission_with_tr_id) <> 'dispatch_pending' THEN
    RAISE EXCEPTION 'TEST FAILURE: validated TR without Blueprint did not reach dispatch_pending';
  END IF;

  IF EXISTS (
    SELECT 1 FROM sofia."missionDocuments"
     WHERE "taskId" = mission_with_tr_id AND "documentKey" = 'BLUEPRINT'
  ) THEN
    RAISE EXCEPTION 'TEST FAILURE: test fixture unexpectedly created a Blueprint';
  END IF;

  INSERT INTO sofia.tasks ("statusId", "createdBy", title)
  VALUES ((SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'), owner_id, 'Mission with TR but no FR')
  RETURNING id INTO mission_without_fr_id;
  INSERT INTO sofia."missionDocuments" ("taskId", "documentTypeId", "documentKey", title)
  VALUES (mission_without_fr_id, (SELECT id FROM sofia."missionDocumentTypes" WHERE "typeKey" = 'TR'), 'TR', 'Validated TR without FR')
  RETURNING id INTO tr_document_id;
  INSERT INTO sofia."missionDocumentVersions" ("documentId", version, state, content, "authorType")
  VALUES (tr_document_id, 1, 'VALIDATED', 'CI TR without FR fixture', 'HUMAN');
  BEGIN
    UPDATE sofia.tasks SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'STAGED')
     WHERE id = mission_without_fr_id;
    RAISE EXCEPTION 'TEST FAILURE: validated TR without linked FR reached STAGED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'TEST FAILURE:%' THEN RAISE; END IF;
  END;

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
