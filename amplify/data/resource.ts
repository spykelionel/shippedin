import { type ClientSchema, a, defineData } from "@aws-amplify/backend";

// Milestone 0 test model. Owner-only: a signed-in user reads and changes only their own rows.
// The owner field is set by the service from the signed-in user and is never .required().
// The product models from docs/SPEC.md arrive in Milestone 1, with the same rule.
const schema = a.schema({
  TestNote: a
    .model({
      text: a.string().required(),
    })
    .authorization((allow) => [allow.owner()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: "userPool" },
});
