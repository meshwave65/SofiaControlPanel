-- ARC-011 redo: operational telemetry and heuristic confidence history.
-- No GPS, IP, fingerprint, location or direct client access is introduced.

CREATE TABLE "sofia"."arcAccessEvents" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "userId" integer,
  "agentId" integer,
  "taskId" integer,
  "assessmentId" integer,
  "eventType" varchar(64) NOT NULL,
  "mode" varchar(16) NOT NULL DEFAULT 'shadow',
  "observedAt" timestamp NOT NULL DEFAULT now(),
  "details" jsonb
);

CREATE TABLE "sofia"."arcDeviceProfiles" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "agentId" integer NOT NULL UNIQUE,
  "status" varchar(32) NOT NULL,
  "version" varchar(64),
  "connectionStatus" varchar(32),
  "lastHeartbeat" timestamp,
  "observedTasks" integer NOT NULL DEFAULT 0,
  "completedTasks" integer NOT NULL DEFAULT 0,
  "firstObservedAt" timestamp NOT NULL DEFAULT now(),
  "lastObservedAt" timestamp NOT NULL DEFAULT now(),
  "updatedAt" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE "sofia"."arcConfidenceSnapshots" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "taskId" integer NOT NULL,
  "agentId" integer,
  "assessmentId" integer NOT NULL,
  "score" integer NOT NULL CHECK ("score" >= 0 AND "score" <= 100),
  "posterior" numeric(7, 6) NOT NULL,
  "decision" varchar(16) NOT NULL,
  "mode" varchar(16) NOT NULL DEFAULT 'shadow',
  "anomalyCount" integer NOT NULL DEFAULT 0,
  "signals" jsonb NOT NULL,
  "explanation" text NOT NULL,
  "createdAt" timestamp NOT NULL DEFAULT now()
);

ALTER TABLE "sofia"."arcAccessEvents"
  ADD CONSTRAINT "arcAccessEvents_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "sofia"."users"("id") ON DELETE SET NULL;
ALTER TABLE "sofia"."arcAccessEvents"
  ADD CONSTRAINT "arcAccessEvents_agentId_agents_id_fk" FOREIGN KEY ("agentId") REFERENCES "sofia"."agents"("id") ON DELETE SET NULL;
ALTER TABLE "sofia"."arcAccessEvents"
  ADD CONSTRAINT "arcAccessEvents_taskId_tasks_id_fk" FOREIGN KEY ("taskId") REFERENCES "sofia"."tasks"("id") ON DELETE SET NULL;
ALTER TABLE "sofia"."arcAccessEvents"
  ADD CONSTRAINT "arcAccessEvents_assessmentId_arcAssessments_id_fk" FOREIGN KEY ("assessmentId") REFERENCES "sofia"."arcAssessments"("id") ON DELETE SET NULL;
ALTER TABLE "sofia"."arcDeviceProfiles"
  ADD CONSTRAINT "arcDeviceProfiles_agentId_agents_id_fk" FOREIGN KEY ("agentId") REFERENCES "sofia"."agents"("id") ON DELETE CASCADE;
ALTER TABLE "sofia"."arcConfidenceSnapshots"
  ADD CONSTRAINT "arcConfidenceSnapshots_taskId_tasks_id_fk" FOREIGN KEY ("taskId") REFERENCES "sofia"."tasks"("id") ON DELETE CASCADE;
ALTER TABLE "sofia"."arcConfidenceSnapshots"
  ADD CONSTRAINT "arcConfidenceSnapshots_agentId_agents_id_fk" FOREIGN KEY ("agentId") REFERENCES "sofia"."agents"("id") ON DELETE SET NULL;
ALTER TABLE "sofia"."arcConfidenceSnapshots"
  ADD CONSTRAINT "arcConfidenceSnapshots_assessmentId_arcAssessments_id_fk" FOREIGN KEY ("assessmentId") REFERENCES "sofia"."arcAssessments"("id") ON DELETE CASCADE;

CREATE INDEX "arcAccessEvents_userId_idx" ON "sofia"."arcAccessEvents" USING btree ("userId");
CREATE INDEX "arcAccessEvents_agentId_idx" ON "sofia"."arcAccessEvents" USING btree ("agentId");
CREATE INDEX "arcAccessEvents_taskId_idx" ON "sofia"."arcAccessEvents" USING btree ("taskId");
CREATE INDEX "arcAccessEvents_assessmentId_idx" ON "sofia"."arcAccessEvents" USING btree ("assessmentId");
CREATE INDEX "arcAccessEvents_observedAt_idx" ON "sofia"."arcAccessEvents" USING btree ("observedAt");
CREATE INDEX "arcDeviceProfiles_agentId_idx" ON "sofia"."arcDeviceProfiles" USING btree ("agentId");
CREATE INDEX "arcConfidenceSnapshots_taskId_idx" ON "sofia"."arcConfidenceSnapshots" USING btree ("taskId");
CREATE INDEX "arcConfidenceSnapshots_agentId_idx" ON "sofia"."arcConfidenceSnapshots" USING btree ("agentId");
CREATE INDEX "arcConfidenceSnapshots_assessmentId_idx" ON "sofia"."arcConfidenceSnapshots" USING btree ("assessmentId");
CREATE INDEX "arcConfidenceSnapshots_createdAt_idx" ON "sofia"."arcConfidenceSnapshots" USING btree ("createdAt");

ALTER TABLE "sofia"."arcAccessEvents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sofia"."arcDeviceProfiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sofia"."arcConfidenceSnapshots" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "sofia"."arcAccessEvents" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "sofia"."arcDeviceProfiles" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "sofia"."arcConfidenceSnapshots" FROM PUBLIC, anon, authenticated;

CREATE POLICY "arcAccessEvents_server_only" ON "sofia"."arcAccessEvents" FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "arcDeviceProfiles_server_only" ON "sofia"."arcDeviceProfiles" FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
CREATE POLICY "arcConfidenceSnapshots_server_only" ON "sofia"."arcConfidenceSnapshots" FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
