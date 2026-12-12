-- 0028: DISPATCHED is submission, not executor acceptance.
-- Only PROGRESS represents a task confirmed as running by the external agent.
UPDATE sofia.agents AS agent
SET "dispatchBusy" = CASE
  WHEN EXISTS (
    SELECT 1
    FROM sofia.tasks AS task
    JOIN sofia."taskStatuses" AS status ON status.id = task."statusId"
    WHERE task."agentId" = agent.id
      AND status.name = 'PROGRESS'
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
