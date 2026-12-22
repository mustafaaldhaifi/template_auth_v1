const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const server = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
const enhance = config.server.enhanceMiddleware;

/**
 * Mirror the production registration rewrite in Expo development.
 * 1. Leave unrelated requests to Metro.
 * 2. Forward the registration JSON and installation cookie only.
 * 3. Relay the response and cookie, or report an upstream failure.
 */
config.server.enhanceMiddleware = (middleware, metro) => {
  const next = enhance ? enhance(middleware, metro) : middleware;
  return async (req, res, done) => {
    // STEP 1: Match only the existing signup endpoints.
    if (!server || req.method !== 'POST' || !['/api/register', '/api/verify-code', '/api/resend-code'].includes(req.url)) return next(req, res, done);

    // STEP 2: Avoid forwarding unrelated localhost cookies or credentials.
    const cookie = req.headers.cookie?.split(/;\s*/).find(item => item.startsWith('installation_id='));
    try {
      const response = await fetch(server + req.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) },
        body: req,
        duplex: 'half',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });

      // STEP 3: Preserve the installation cookie for later registration attempts.
      const body = await response.text();
      const cookies = response.headers.getSetCookie();
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(502).end();
    }
  };
};

module.exports = config;
