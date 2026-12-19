import { defineAuth } from "@aws-amplify/backend";

// Email and password sign-in through Cognito. Guest identities are turned off in backend.ts.
export const auth = defineAuth({
  loginWith: { email: true },
});
