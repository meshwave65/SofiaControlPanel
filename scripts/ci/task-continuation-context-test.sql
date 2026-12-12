DO $test$
DECLARE
  column_exists boolean;
  owner_id integer;
  task_id integer;
  checkpoint text := 'checkpoint-preservation-fixture';
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'sofia'
      AND table_name = 'tasks'
      AND column_name = 'continuationContext'
  ) INTO column_exists;
  IF NOT column_exists THEN
    RAISE EXCEPTION 'TEST FAILURE: tasks.continuationContext column is missing';
  END IF;

  INSERT INTO sofia."users" DEFAULT VALUES RETURNING id INTO owner_id;
  INSERT INTO sofia.tasks ("createdBy", title, "continuationContext")
  VALUES (owner_id, 'Continuation checkpoint fixture', checkpoint)
  RETURNING id INTO task_id;

  IF (SELECT "continuationContext" FROM sofia.tasks WHERE id = task_id) IS DISTINCT FROM checkpoint THEN
    RAISE EXCEPTION 'TEST FAILURE: task continuation checkpoint was not persisted';
  END IF;
END;
$test$;
