import { defineBackend } from "@aws-amplify/backend";
import { auth } from "./auth/resource";
import { data } from "./data/resource";

// Auth and data only. No functions or storage (CLAUDE.md, fixed decision 2).
const backend = defineBackend({ auth, data });

// Signed-out visitors get no AWS identity at all: they reach public pages and the scan, and no data.
const { cfnIdentityPool } = backend.auth.resources.cfnResources;
cfnIdentityPool.allowUnauthenticatedIdentities = false;
