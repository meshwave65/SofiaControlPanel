-- 0026: persistent agent dispatch reservation and explicit DISPATCHED lifecycle.
ALTER TABLE sofia.agents
  ADD COLUMN IF NOT EXISTS "dispatchBusy" boolean NOT NULL DEFAULT false;

INSERT INTO sofia."taskStatuses" (name, description)
VALUES ('DISPATCHED', 'Agente reservado e missão enviada ou em tentativa de entrega; aceite ainda não confirmado.')
ON CONFLICT (name) DO NOTHING;

-- Preserve reservations already represented by active execution tasks.
UPDATE sofia.agents AS agent
SET "dispatchBusy" = EXISTS (
  SELECT 1
  FROM sofia.tasks AS task
  JOIN sofia."taskStatuses" AS status ON status.id = task."statusId"
  WHERE task."agentId" = agent.id
    AND status.name IN ('DISPATCHED', 'PROGRESS')
);
