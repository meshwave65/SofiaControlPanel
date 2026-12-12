-- Executor occupancy follows the agent's own acceptance signal.
-- A pending DISPATCHED task reserves its executor but does not create busy state.
DO $test$
DECLARE
  owner_id integer;
  dispatched_id integer;
  progress_id integer;
  dispatched_agent_id integer;
  accepted_agent_id integer;
  progress_agent_id integer;
  waiting_agent_id integer;
  pending_agent_id integer;
  idle_agent_id integer;
  dispatched_busy boolean;
  accepted_busy boolean;
  progress_busy boolean;
  waiting_busy boolean;
  pending_busy boolean;
  idle_busy boolean;
BEGIN
  SELECT id INTO dispatched_id FROM sofia."taskStatuses" WHERE name = 'DISPATCHED';
  SELECT id INTO progress_id FROM sofia."taskStatuses" WHERE name = 'PROGRESS';
  INSERT INTO sofia."users" DEFAULT VALUES RETURNING id INTO owner_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO dispatched_agent_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO accepted_agent_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO progress_agent_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO waiting_agent_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO pending_agent_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO idle_agent_id;

  ALTER TABLE sofia.tasks DISABLE TRIGGER USER;
  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title, "manusStatus")
  VALUES (dispatched_id, dispatched_agent_id, owner_id, 'Submitted but not accepted', 'dispatched');
  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title, "manusStatus")
  VALUES (dispatched_id, accepted_agent_id, owner_id, 'Agent accepted before task poll', 'dispatched');
  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title, "manusStatus")
  VALUES (progress_id, progress_agent_id, owner_id, 'Accepted and running', 'running');
  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title, "manusStatus")
  VALUES (progress_id, waiting_agent_id, owner_id, 'Waiting for an executor', 'waiting_for_available_agent');
  INSERT INTO sofia.tasks ("statusId", "agentId", "createdBy", title, "manusStatus")
  VALUES (progress_id, pending_agent_id, owner_id, 'Dispatch not accepted', 'dispatch_pending');
  ALTER TABLE sofia.tasks ENABLE TRIGGER USER;

  UPDATE sofia.agents SET "dispatchBusy" = false WHERE id IN (dispatched_agent_id, progress_agent_id);
  UPDATE sofia.agents SET "dispatchBusy" = true WHERE id IN (accepted_agent_id, waiting_agent_id, pending_agent_id, idle_agent_id);

  UPDATE sofia.agents AS agent
  SET "dispatchBusy" = CASE
    WHEN EXISTS (
      SELECT 1
      FROM sofia.tasks AS task
      JOIN sofia."taskStatuses" AS status ON status.id = task."statusId"
      WHERE task."agentId" = agent.id
        AND status.name = 'PROGRESS'
        AND task."manusStatus" = 'running'
    ) THEN true
    WHEN EXISTS (
      SELECT 1
      FROM sofia.tasks AS task
      JOIN sofia."taskStatuses" AS status ON status.id = task."statusId"
      WHERE task."agentId" = agent.id
        AND status.name = 'DISPATCHED'
    ) THEN agent."dispatchBusy"
    ELSE false
  END;

  SELECT "dispatchBusy" INTO dispatched_busy FROM sofia.agents WHERE id = dispatched_agent_id;
  SELECT "dispatchBusy" INTO accepted_busy FROM sofia.agents WHERE id = accepted_agent_id;
  SELECT "dispatchBusy" INTO progress_busy FROM sofia.agents WHERE id = progress_agent_id;
  SELECT "dispatchBusy" INTO waiting_busy FROM sofia.agents WHERE id = waiting_agent_id;
  SELECT "dispatchBusy" INTO pending_busy FROM sofia.agents WHERE id = pending_agent_id;
  SELECT "dispatchBusy" INTO idle_busy FROM sofia.agents WHERE id = idle_agent_id;

  IF dispatched_busy IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: unaccepted DISPATCHED task must not mark agent busy';
  END IF;
  IF accepted_busy IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: preserve agent-owned busy signal while DISPATCHED awaits reconciliation';
  END IF;
  IF progress_busy IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: confirmed Manus running must mark agent busy';
  END IF;
  IF waiting_busy IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: PROGRESS waiting for an executor must not mark agent busy';
  END IF;
  IF pending_busy IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: dispatch_pending must not mark agent busy';
  END IF;
  IF idle_busy IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: clear stale busy state when no accepted execution exists';
  END IF;
END;
$test$;
