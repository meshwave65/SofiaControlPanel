import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const startup = await readFile(new URL("../ensure-database.mjs", import.meta.url), "utf8");
const migrationPaths = [
  "../drizzle/0016_dispatch_after_validated_tr.sql",
  "../drizzle/0018_agent_owned_mission_protocol.sql",
  "../drizzle/0023_tr_scope_autonomous_action_plan.sql",
  "../drizzle/0025_root_mission_child_orchestration.sql",
];

const positions = migrationPaths.map((path) => startup.indexOf(path));
assert(positions.every((position) => position >= 0), "Every startup migration must be explicitly loaded");
assert(
  positions[0] < positions[1] && positions[1] < positions[2],
  "The root orchestration gate must be the final trigger definition after migrations 0016, 0018 and 0023",
);

console.log("Startup migration order preserves the root child-orchestration gate.");
