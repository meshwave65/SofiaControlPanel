import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const startup = await readFile(new URL("../ensure-database.mjs", import.meta.url), "utf8");
const migrationPaths = [
  "../drizzle/0016_dispatch_after_validated_tr.sql",
  "../drizzle/0018_agent_owned_mission_protocol.sql",
  "../drizzle/0023_tr_scope_autonomous_action_plan.sql",
  "../drizzle/0025_root_mission_child_orchestration.sql",
  "../drizzle/0026_dispatch_pool_reservation.sql",
  "../drizzle/0027_agent_eligibility_pool.sql",
  "../drizzle/0028_agent_busy_after_acceptance.sql",
  "../drizzle/0029_task_continuation_context.sql",
  "../drizzle/0030_agent_busy_requires_external_acceptance.sql",
];

const positions = migrationPaths.map((path) => startup.indexOf(path));
assert(positions.every((position) => position >= 0), "Every startup migration must be explicitly loaded");
assert(
  positions.every((position, index) => index === 0 || positions[index - 1] < position),
  "Startup must install the dispatch pool reservation migration after the root orchestration gate",
);

console.log("Startup migration order installs dispatch reservations after the root orchestration gate.");
