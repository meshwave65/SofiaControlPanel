-- Verify the narrow PAUSED -> PROGRESS exception for root orchestration only.
-- The root has no agent and no Manus task; this transition must not dispatch.
DO $test$
DECLARE
  owner_id integer;
  root_id integer;
  child_id integer;
  tr_document_id integer;
BEGIN
  INSERT INTO sofia.users DEFAULT VALUES RETURNING id INTO owner_id;

  INSERT INTO sofia.tasks ("statusId", "createdBy", title)
  VALUES ((SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'), owner_id, 'Root coordinator fixture')
  RETURNING id INTO root_id;

  INSERT INTO sofia."missionDocuments" ("taskId", "documentTypeId", "documentKey", title)
  VALUES (root_id, (SELECT id FROM sofia."missionDocumentTypes" WHERE "typeKey" = 'TR'), 'TR', 'TR')
  RETURNING id INTO tr_document_id;
  INSERT INTO sofia."missionDocumentVersions" ("documentId", version, state, content, "authorType")
  VALUES (tr_document_id, 1, 'VALIDATED', 'Validated TR fixture', 'HUMAN');

  -- The sole permitted PAUSED -> PROGRESS transition without an external execution.
  UPDATE sofia.tasks
     SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'PROGRESS'),
         "manusStatus" = 'awaiting_child_tasks'
   WHERE id = root_id;

  IF (SELECT "statusId" FROM sofia.tasks WHERE id = root_id)
       <> (SELECT id FROM sofia."taskStatuses" WHERE name = 'PROGRESS')
     OR (SELECT "agentId" FROM sofia.tasks WHERE id = root_id) IS NOT NULL
     OR (SELECT "manusTaskId" FROM sofia.tasks WHERE id = root_id) IS NOT NULL
     OR (SELECT "manusStatus" FROM sofia.tasks WHERE id = root_id) <> 'awaiting_child_tasks' THEN
    RAISE EXCEPTION 'TEST FAILURE: root coordinator state was not preserved';
  END IF;

  -- A child cannot use the same exception to claim execution.
  INSERT INTO sofia.tasks ("statusId", "createdBy", "parentTaskId", title)
  VALUES ((SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'), owner_id, root_id, 'Child fixture')
  RETURNING id INTO child_id;

  BEGIN
    UPDATE sofia.tasks
       SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'PROGRESS')
     WHERE id = child_id;
    RAISE EXCEPTION 'TEST FAILURE: child task entered PROGRESS without a STAGED claim or Manus task';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'TEST FAILURE:%' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE 'Execution blocked:%' THEN RAISE; END IF;
  END;

  -- A root without the explicit orchestration marker remains blocked.
  UPDATE sofia.tasks
     SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'PAUSED'),
         "manusStatus" = NULL
   WHERE id = root_id;
  BEGIN
    UPDATE sofia.tasks
       SET "statusId" = (SELECT id FROM sofia."taskStatuses" WHERE name = 'PROGRESS')
     WHERE id = root_id;
    RAISE EXCEPTION 'TEST FAILURE: root entered PROGRESS without awaiting_child_tasks';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'TEST FAILURE:%' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE 'Execution blocked:%' THEN RAISE; END IF;
  END;
END;
$test$;
