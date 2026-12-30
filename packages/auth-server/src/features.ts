import { createAuthConfig } from "@mustafaaldhaifi/auth-config";

// NOTE: Only the server deployment controls enforcement. Never read flags from requests.
const flags = process.env.AUTH_FEATURES_JSON;
export const { AUTH_FEATURES, contactEnabled, usernameOnly } = createAuthConfig(flags ? JSON.parse(flags) : {});
