import { createClient, type BackendClient } from "@aws-amplifygen3/backend-client-js";

// Both values are inlined at build time by next.config.ts. Amplify sets them on every deployment
// of an app with a backend, and `aws amplifygen3 local run` sets them for the dev server.
// The publishable key only grants anon or the signed-in user's role: row level security protects the data.
const url = process.env.AMPLIFY_BACKEND_URL ?? "";
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "";

export const backendReady = url !== "" && key !== "";

let client: BackendClient | undefined;

// One client per page, created on first use in browser code only (an effect or an event handler).
export function backend(): BackendClient {
  if (!backendReady) throw new Error("No backend on this build");
  client ??= createClient(url, key);
  return client;
}
