import rawOutputs from "../../../amplify_outputs.json";

// Written by `npx ampx sandbox` or `npx ampx pipeline-deploy`. Holds only public client config
// (Cognito pool and client ids, the AppSync endpoint). scripts/sync-runtime.mjs writes a placeholder
// when no backend exists yet, so the app still builds and the scan still works.
export const outputs = rawOutputs as Record<string, unknown>;

export const backendReady = Boolean(outputs.auth && outputs.data);
