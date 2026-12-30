const { AUTH_ERRORS } = require('@mustafaaldhaifi/auth-types');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const server = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
const enhance = config.server.enhanceMiddleware;

/**
 * Mirror the production auth rewrites in Expo development.
 * 1. Leave unrelated requests to Metro and reject foreign browser origins.
 * 2. Forward only auth cookies and the validated request.
 * 3. Relay the response and cookie, or report an upstream failure.
 */
config.server.enhanceMiddleware = (middleware, metro) => {
  const next = enhance ? enhance(middleware, metro) : middleware;
  return async (req, res, done) => {
    // STEP 1: Check the incoming origin before translating it for the upstream server.
    const post = req.method === 'POST' && [
      '/api/forgot-password', '/api/reset-password', '/api/register', '/api/verify-code', '/api/resend-code', '/api/login', '/api/logout',
      '/api/profile', '/api/sessions', '/api/refresh-token',
    ].includes(req.url);
    const configRead = req.method === 'GET' && req.url === '/api/auth-config';
    if (!server || (!post && !configRead)) return next(req, res, done);
    const localOrigin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
    if ((!configRead && req.headers.origin !== localOrigin) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
      res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: AUTH_ERRORS.AUTH_ORIGIN_REJECTED }));
      return;
    }

    // STEP 2: Avoid forwarding unrelated localhost cookies or credentials.
    const needsAccess = ['/api/profile', '/api/sessions', '/api/refresh-token', '/api/logout'].includes(req.url);
    const cookie = !configRead && req.headers.cookie?.split(/;\s*/).filter(item =>
      item.startsWith('installation_id=') ||
      (needsAccess && item.startsWith('access_token=')) ||
      (req.url === '/api/refresh-token' && item.startsWith('session='))).join('; ');
    try {
      const response = await fetch(server + req.url, {
        method: req.method,
        headers: { 'Content-Type': 'application/json', Origin: server, ...(cookie && { cookie }) },
        body: configRead ? undefined : req,
        duplex: 'half',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });

      // STEP 3: Preserve each cookie's path when setting credentials.
      const body = await response.text();
      const cookies = response.headers.getSetCookie();
      if (!configRead && cookies.length) res.setHeader('Set-Cookie', cookies);
      res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(502).end();
    }
  };
};

module.exports = config;
