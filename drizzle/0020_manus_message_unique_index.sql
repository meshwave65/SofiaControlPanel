DROP INDEX IF EXISTS sofia.messages_task_external_id_unique;
CREATE UNIQUE INDEX messages_task_external_id_unique
  ON sofia.messages ("taskId", "externalMessageId");