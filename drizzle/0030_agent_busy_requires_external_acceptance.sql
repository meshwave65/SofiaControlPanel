-- 0030: only a task confirmed running by Manus occupies an executor.
-- PROGRESS can also be a waiting parent/orchestration state; do not let that
-- stale workflow state reserve the agent. DISPATCHED keeps an agent-owned
-- busy signal intact until external status reconciliation confirms acceptance.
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
