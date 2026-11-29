DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'sofia' AND table_name = 'messages'
      AND column_name = 'origin'
  ) THEN
    RAISE EXCEPTION 'messages.origin is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'sofia' AND table_name = 'messages'
      AND column_name = 'externalMessageId'
  ) THEN
    RAISE EXCEPTION 'messages.externalMessageId is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'sofia'
      AND tablename = 'messages'
      AND indexname = 'messages_task_external_id_unique'
      AND indexdef LIKE '%UNIQUE%'
  ) THEN
    RAISE EXCEPTION 'messages_task_external_id_unique is missing or not unique';
  END IF;
END $$;