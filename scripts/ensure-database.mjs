import postgres from "postgres";
import { readFile } from "node:fs/promises";

// Render PR previews copy the base service's environment, including DATABASE_URL.
// Never run startup DDL or reinstall dispatch triggers against the base database.
if (process.env.IS_PULL_REQUEST === "true") {
  console.log(
    "[Database] Render PR preview detected; skipping database bootstrap to protect the shared database.",
  );
  process.exit(0);
}

const url = process.env.DATABASE_URL || process.env.VITE_DATABASE_URL;
if (!url) {
  console.error("[Database] DATABASE_URL is required before starting SofiaControlPanel");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 10 });

async function runStep(label, operation) {
  console.log(`[Database] ${label}...`);
  await operation();
  console.log(`[Database] ${label}: OK`);
}

try {
  // Supabase roles may impose a short statement_timeout. Schema verification
  // includes DDL and trigger installation, which can legitimately take longer.
  await runStep("Set migration timeouts", async () => {
    await sql`SET statement_timeout = '60s'`;
    await sql`SET lock_timeout = '15s'`;
  });

  await runStep("Ensure sofia schema", () =>
    sql`CREATE SCHEMA IF NOT EXISTS "sofia"`,
  );

  const columns = [
    ['isAssistant', 'boolean NOT NULL DEFAULT false'],
    ['agentPinned', 'boolean NOT NULL DEFAULT false'],
    ['creatorType', "varchar(16) NOT NULL DEFAULT 'user'"],
    ['missionKey', 'varchar(64)'],
    ['githubPath', 'varchar(512)'],
    ['githubSha', 'varchar(128)'],
    ['githubSyncStatus', "varchar(32) NOT NULL DEFAULT 'pending'"],
    ['githubSyncError', 'text'],
    ['githubSyncedAt', 'timestamp'],
    ['manusTaskId', 'varchar(128)'],
    ['manusStatus', 'varchar(32)'],
    ['creditsUsed', 'integer'],
    ['lastSyncedAt', 'timestamp'],
  ];

  for (const [name, definition] of columns) {
    await runStep(`Verify tasks.${name}`, () =>
      sql.unsafe(
        `ALTER TABLE "sofia"."tasks" ADD COLUMN IF NOT EXISTS "${name}" ${definition}`,
      ),
    );
  }

  const dispatchMigration = await readFile(
    new URL("../drizzle/0003_automatic_task_dispatch.sql", import.meta.url),
    "utf8",
  );
  await runStep("Install automatic task dispatch trigger", () =>
    sql.unsafe(dispatchMigration),
  );

  const missionDispatchGateMigration = await readFile(
    new URL("../drizzle/0016_dispatch_after_validated_tr.sql", import.meta.url),
    "utf8",
  );
  await runStep("Require validated TR before dispatch; defer Blueprint to the receiving agent", () =>
    sql.unsafe(missionDispatchGateMigration),
  );

  const missionAgentProtocolMigration = await readFile(
    new URL("../drizzle/0018_agent_owned_mission_protocol.sql", import.meta.url),
    "utf8",
  );
  await runStep("Keep mission dispatch TR-only; agent authors CHECKPOINT, HANDOFF, BP, FR and FOR", () =>
    sql.unsafe(missionAgentProtocolMigration),
  );

  const autonomousActionPlanMigration = await readFile(
    new URL("../drizzle/0023_tr_scope_autonomous_action_plan.sql", import.meta.url),
    "utf8",
  );
  await runStep("Preserve TR-scope autonomous ACTION_PLAN dispatch authorization", () =>
    sql.unsafe(autonomousActionPlanMigration),
  );

  const rootMissionOrchestrationMigration = await readFile(
    new URL("../drizzle/0025_root_mission_child_orchestration.sql", import.meta.url),
    "utf8",
  );
  await runStep("Allow non-executing root mission child orchestration", () =>
    sql.unsafe(rootMissionOrchestrationMigration),
  );

  const dispatchPoolMigration = await readFile(
    new URL("../drizzle/0026_dispatch_pool_reservation.sql", import.meta.url),
    "utf8",
  );
  await runStep("Install persistent dispatch reservations and DISPATCHED lifecycle", () =>
    sql.unsafe(dispatchPoolMigration),
  );

  const agentEligibilityPoolMigration = await readFile(
    new URL("../drizzle/0027_agent_eligibility_pool.sql", import.meta.url),
    "utf8",
  );
  await runStep("Install persisted credit-ordered agent eligibility queue", () =>
    sql.unsafe(agentEligibilityPoolMigration),
  );

  const agentBusyAcceptanceMigration = await readFile(
    new URL("../drizzle/0028_agent_busy_after_acceptance.sql", import.meta.url),
    "utf8",
  );
  await runStep("Mark agents busy only after external execution acceptance", () =>
    sql.unsafe(agentBusyAcceptanceMigration),
  );

  const taskContinuationContextMigration = await readFile(
    new URL("../drizzle/0029_task_continuation_context.sql", import.meta.url),
    "utf8",
  );
  await runStep("Persist task continuation checkpoints across dispatch retries", () =>
    sql.unsafe(taskContinuationContextMigration),
  );

  const agentBusySourceMigration = await readFile(
    new URL("../drizzle/0030_agent_busy_requires_external_acceptance.sql", import.meta.url),
    "utf8",
  );
  await runStep("Reconcile executor occupancy from confirmed external acceptance", () =>
    sql.unsafe(agentBusySourceMigration),
  );

  const activityLogMigration = await readFile(
    new URL("../drizzle/0008_activity_logs_optional_agent.sql", import.meta.url),
    "utf8",
  );
  await runStep("Allow task-level activity logs without an assigned agent", () =>
    sql.unsafe(activityLogMigration),
  );

  const messageContextMigration = await readFile(
    new URL("../drizzle/0015_message_general_context.sql", import.meta.url),
    "utf8",
  );
  await runStep("Allow general messages without a mission", () =>
    sql.unsafe(messageContextMigration),
  );

  console.log("[Database] Execution columns verified successfully");
  console.log("[Database] Automatic task dispatch trigger verified successfully");
} catch (error) {
  console.error("[Database] Database initialization failed:", error);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
