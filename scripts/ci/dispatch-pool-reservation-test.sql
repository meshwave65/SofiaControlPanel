-- Verify persistent agent reservation and the explicit DISPATCHED status.
DO $test$
DECLARE
  agent_id integer;
  owner_id integer;
  dispatched_id integer;
  progress_id integer;
  task_id integer;
  busy_value boolean;
  transition_function text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'sofia'
      AND table_name = 'agents'
      AND column_name = 'dispatchBusy'
      AND data_type = 'boolean'
      AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION 'TEST FAILURE: agents.dispatchBusy column is missing or nullable';
  END IF;

  SELECT id INTO dispatched_id FROM sofia."taskStatuses" WHERE name = 'DISPATCHED';
  IF dispatched_id IS NULL THEN
    RAISE EXCEPTION 'TEST FAILURE: DISPATCHED task status was not installed';
  END IF;

  SELECT id INTO progress_id FROM sofia."taskStatuses" WHERE name = 'PROGRESS';
  SELECT pg_get_functiondef('sofia.enforce_execution_documents_before_staged()'::regprocedure)
    INTO transition_function;
  IF position('dispatched_status_id' IN transition_function) = 0
     OR position('NEW."manusTaskId" IS NOT NULL' IN transition_function) = 0 THEN
    RAISE EXCEPTION 'TEST FAILURE: DISPATCHED to PROGRESS must require a persisted Manus task ID';
  END IF;
  INSERT INTO sofia."users" DEFAULT VALUES RETURNING id INTO owner_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO agent_id;

  SELECT "dispatchBusy" INTO busy_value FROM sofia.agents WHERE id = agent_id;
  IF busy_value IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: new agent reservation flag must default to false';
  END IF;

  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title)
  VALUES (dispatched_id, agent_id, owner_id, 'Dispatch reservation fixture')
  RETURNING id INTO task_id;

  UPDATE sofia.agents SET "dispatchBusy" = true WHERE id = agent_id;
  SELECT "dispatchBusy" INTO busy_value FROM sofia.agents WHERE id = agent_id;
  IF busy_value IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: agent reservation flag did not persist';
  END IF;

  UPDATE sofia.tasks SET "statusId" = progress_id WHERE id = task_id;
  UPDATE sofia.agents SET "dispatchBusy" = false WHERE id = agent_id;
  SELECT "dispatchBusy" INTO busy_value FROM sofia.agents WHERE id = agent_id;
  IF busy_value IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: agent reservation flag did not release';
  END IF;
END;
$test$;
