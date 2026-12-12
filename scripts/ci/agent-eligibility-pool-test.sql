-- Verify the durable queue is owner-scoped, credit-ranked and consumable.
DO $test$
DECLARE
  owner_id integer;
  agent_high integer;
  agent_mid integer;
  agent_low integer;
  task_id integer;
  first_agent integer;
  next_agent integer;
  rls_enabled boolean;
BEGIN
  SELECT c.relrowsecurity INTO rls_enabled
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'sofia' AND c.relname = 'agentEligibilityPool';
  IF rls_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'TEST FAILURE: agentEligibilityPool must have RLS enabled';
  END IF;

  INSERT INTO sofia."users" DEFAULT VALUES RETURNING id INTO owner_id;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO agent_high;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO agent_mid;
  INSERT INTO sofia.agents DEFAULT VALUES RETURNING id INTO agent_low;
  INSERT INTO sofia.tasks ("createdBy", title)
  VALUES (owner_id, 'Eligibility queue fixture') RETURNING id INTO task_id;

  INSERT INTO sofia."agentEligibilityPool"
    ("ownerId", "agentId", "rank", "creditsRemaining", "reservedTaskId")
  VALUES
    (owner_id, agent_high, 1, 300, NULL),
    (owner_id, agent_mid, 2, 200, NULL),
    (owner_id, agent_low, 3, 100, NULL);

  SELECT "agentId" INTO first_agent
    FROM sofia."agentEligibilityPool"
   WHERE "ownerId" = owner_id AND "reservedTaskId" IS NULL
   ORDER BY "rank" ASC
   LIMIT 1;
  IF first_agent IS DISTINCT FROM agent_high THEN
    RAISE EXCEPTION 'TEST FAILURE: dispatcher queue did not return the highest-credit agent first';
  END IF;

  DELETE FROM sofia."agentEligibilityPool"
   WHERE "ownerId" = owner_id AND "agentId" = first_agent;
  SELECT "agentId" INTO next_agent
    FROM sofia."agentEligibilityPool"
   WHERE "ownerId" = owner_id AND "reservedTaskId" IS NULL
   ORDER BY "rank" ASC
   LIMIT 1;
  IF next_agent IS DISTINCT FROM agent_mid THEN
    RAISE EXCEPTION 'TEST FAILURE: consuming the first row did not expose the next ranked agent';
  END IF;

  IF (SELECT "dispatchBusy" FROM sofia.agents WHERE id = agent_high) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'TEST FAILURE: queue consumption must not set the agent busy before acceptance';
  END IF;
END;
$test$;
