// Partner JWTs identify the integration. A 401 asking for user authentication
// cannot establish that a partner credential alone will permit private quotes.
export const JWT_ENV_VARS = ['NEAR_INTENTS_JWT', 'NEAR_INTENTS_API_KEY'];
export const AUTH_HEADER = 'X-API-Key';
export const OBSERVED_401_MESSAGE = 'User authentication is required for confidential intent quotes';
export const PARTNER_DASHBOARD = 'https://partners.near-intents.org';

/** Reads the partner JWT from the environment. Returns null when absent (never a default). */
export function readJwtFromEnv(env = process.env) {
  for (const name of JWT_ENV_VARS) {
    const value = env?.[name];
    if (typeof value === 'string' && value.trim().length > 0) {
      return { token: value.trim(), source: name };
    }
  }
  return null;
}

/** Describes auth state without exposing the token. */
export function describeAuth(auth, env = process.env) {
  if (!auth) {
    return {
      present: false,
      header: AUTH_HEADER,
      envVar: JWT_ENV_VARS[0],
      requiredFor: ['adapter partner authentication'],
      partnerDashboard: PARTNER_DASHBOARD,
      note: `Observed HTTP 401 without credentials. A Partner JWT identifies the app. User authentication must be checked separately.`,
    };
  }
  return {
    present: true,
    header: AUTH_HEADER,
    envVar: auth.source,
    tokenPreview: `set (${auth.token.length} chars)`,
    requiredFor: ['adapter partner authentication'],
    partnerDashboard: PARTNER_DASHBOARD,
  };
}
