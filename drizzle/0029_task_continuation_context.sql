-- 0029: preserve a mission checkpoint while a replacement executor is being dispatched.
ALTER TABLE sofia.tasks
  ADD COLUMN IF NOT EXISTS "continuationContext" text;
