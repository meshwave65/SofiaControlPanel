import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const startup = await readFile(new URL("../ensure-database.mjs", import.meta.url), "utf8");
const migrationPaths = [
  "../drizzle/0016_dispatch_after_validated_tr.sql",
  "../drizzle/0025_root_mission_child_orchestration.sql",
  "../drizzle/0018_agent_owned_mission_protocol.sql",
];

const positions = migrationPaths.map((path) => startup.indexOf(path));
assert(positions.every((position) => position >= 0), "Every startup migration must be explicitly loaded");
assert(
  positions[0] < positions[1] && positions[1] < positions[2],
  "The root orchestration gate must be reapplied after migration 0016 and before migration 0018",
);

console.log("Startup migration order preserves the root child-orchestration gate.");
