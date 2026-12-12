-- DISPATCHED must not mark the agent busy; confirmed PROGRESS must.
DO $test$
DECLARE
  owner_id integer;
  dispatched_id integer;
  progress_id integer;
  dispatched_agent_id integer;
  progress_agent_id integer;
  dispatched_task_id integer;
  progress_task_id integer;
  dispatched_busy boolean;
  progress_busy boolean;
BEGIN
  SELECT id INTO dispatched_id FROM sofia."taskStatuses" WHERE name = 'DISPATCHED';
  SELECT id INTO progress_id FROM sofia."taskStatuses" WHERE name = 'PROGRESS';
  INSERT INTO sofia."users" DEFAULT VALUES RETURNING id INTO owner_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO dispatched_agent_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO progress_agent_id;

  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title)
  VALUES (dispatched_id, dispatched_agent_id, owner_id, 'Submitted but not accepted')
  RETURNING id INTO dispatched_task_id;
  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title)
  VALUES (progress_id, progress_agent_id, owner_id, 'Accepted and running')
  RETURNING id INTO progress_task_id;

  UPDATE sofia.agents SET "dispatchBusy" = true WHERE id IN (dispatched_agent_id, progress_agent_id);
  \i drizzle/0028_agent_busy_after_acceptance.sql

  SELECT "dispatchBusy" INTO dispatched_busy FROM sofia.agents WHERE id = dispatched_agent_id;
  SELECT "dispatchBusy" INTO progress_busy FROM sofia.agents WHERE id = progress_agent_id;
  IF dispatched_busy IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: DISPATCHED must not mark agent busy before acceptance';
  END IF;
  IF progress_busy IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: PROGRESS must mark agent busy after acceptance';
  END IF;
END;
$test$;
