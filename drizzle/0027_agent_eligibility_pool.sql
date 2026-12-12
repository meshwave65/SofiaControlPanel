-- 0027: durable, owner-scoped, credit-ordered agent eligibility queue.
-- The heartbeat replaces this snapshot every 60 seconds. Dispatch consumes
-- only rank 1 (or the one row reserved for an explicitly pinned task).
CREATE TABLE IF NOT EXISTS sofia."agentEligibilityPool" (
  "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "ownerId" integer NOT NULL REFERENCES sofia.users(id) ON DELETE CASCADE,
  "agentId" integer NOT NULL REFERENCES sofia.agents(id) ON DELETE CASCADE,
  "rank" integer NOT NULL,
  "creditsRemaining" numeric(12,2) NOT NULL,
  "reservedTaskId" integer REFERENCES sofia.tasks(id) ON DELETE CASCADE,
  "refreshedAt" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "agentEligibilityPool_owner_agent_unique" UNIQUE ("ownerId", "agentId")
);

CREATE INDEX IF NOT EXISTS "agentEligibilityPool_owner_rank_idx"
  ON sofia."agentEligibilityPool" ("ownerId", "rank");

ALTER TABLE sofia."agentEligibilityPool" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE sofia."agentEligibilityPool" FROM anon, authenticated;
GRANT ALL ON TABLE sofia."agentEligibilityPool" TO service_role;
