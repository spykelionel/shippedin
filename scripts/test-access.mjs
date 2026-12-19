// Runs the two-user access test (src/lib/db/access.test.ts) against the local Gen 3 stack.
// Start the stack first with `aws amplifygen3 local run`. The test signs up two new users on
// every run, so it only ever targets the local endpoint recorded in amplify.local.json.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

if (!existsSync("amplify.local.json")) {
  console.error("No amplify.local.json: start the local stack with `aws amplifygen3 local run` first.");
  process.exit(1);
}
const endpoint = JSON.parse(readFileSync("amplify.local.json", "utf8")).local?.endpoint;
const env = {
  ...process.env,
  SHIPPEDIN_ACCESS_TEST: "1",
  AMPLIFY_BACKEND_URL: endpoint,
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: "hpk_v1.local",
};
const run = spawnSync("npx", ["vitest", "run", "src/lib/db/access.test.ts"], { stdio: "inherit", env, shell: true });
process.exit(run.status ?? 1);
