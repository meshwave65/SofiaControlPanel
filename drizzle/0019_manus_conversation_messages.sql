ALTER TABLE sofia.messages
  ADD COLUMN IF NOT EXISTS "origin" varchar(16) NOT NULL DEFAULT 'internal',
  ADD COLUMN IF NOT EXISTS "externalMessageId" varchar(128);

CREATE UNIQUE INDEX IF NOT EXISTS messages_task_external_id_unique
  ON sofia.messages ("taskId", "externalMessageId");