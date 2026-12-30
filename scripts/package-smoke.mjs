import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { lstatSync, readFileSync } from 'node:fs';
import { createAuthConfig, normalizeUsername } from '@mustafaaldhaifi/auth-config';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { createAuthClient } from '@mustafaaldhaifi/auth-client';
import { createLogin } from '@mustafaaldhaifi/auth-core';
import { migrate } from '@mustafaaldhaifi/auth-server/migrate';

const require = createRequire(import.meta.url);
assert.equal(createAuthConfig().AUTH_FEATURES.usernameLogin, false);
assert.equal(createAuthConfig({ usernameLogin: true }).AUTH_FEATURES.usernameRequired, false);
assert.equal(createAuthConfig({ usernameLogin: true, usernameRequired: true }).AUTH_FEATURES.usernameRequired, true);
assert.throws(() => createAuthConfig({ usernameRequired: true }));
assert.throws(() => createAuthConfig({ usernameChangeDays: -1 }));
assert.equal(normalizeUsername('Alice.09_X'), 'alice.09_x');
for (const input of ['مستخدم', 'Aliceع', '1234', 'Admin', 'SUPPORT', 'a@b', 'ab', 'a'.repeat(31)]) {
  assert.equal(normalizeUsername(input), null);
}
const directFlags = { usernameLogin: true, usernameRequired: true, phoneLogin: false, emailLogin: false, googleLogin: false };
const direct = createAuthConfig(directFlags);
assert.equal(direct.registrationEnabled, true);
assert.equal(direct.usernameOnly, true);
assert.equal(direct.recoveryEnabled, false);
assert.equal(createAuthConfig({ ...directFlags, registration: false }).registrationEnabled, false);
for (const method of ['emailLogin', 'phoneLogin', 'googleLogin']) {
  assert.equal(createAuthConfig({ ...directFlags, [method]: true }).usernameOnly, false);
}
const guest = createAuthConfig({ emailLogin: false, phoneLogin: false, googleLogin: false });
assert.equal(guest.registrationEnabled, false);
assert.equal(guest.recoveryEnabled, false);
assert.equal(createAuthConfig().contactEnabled('email'), true);
assert.throws(() => createAuthConfig({ phoneLogin: 'false' }));
assert.throws(() => createAuthConfig({ typo: false }));
assert.equal(typeof AUTH_ERRORS.FEATURE_DISABLED, 'number');
assert.equal(typeof createLogin, 'function');
assert.equal(typeof createAuthClient({ origin: 'https://example.com', platform: 3 }).login, 'function');
assert.equal(typeof migrate, 'function');

// Exercise the server adapter with deployment flags independent of the UI policy.
process.env.AUTH_FEATURES_JSON = JSON.stringify({ googleLogin: false, emailLogin: false });
const server = require('./node_modules/@mustafaaldhaifi/auth-server/dist/features.js');
assert.equal(server.AUTH_FEATURES.googleLogin, false);
const { loginSchema } = require('./node_modules/@mustafaaldhaifi/auth-server/dist/lib/auth/login/schemas/index.js');
const { identifierSchema } = require('@mustafaaldhaifi/auth-core/validation/request');
const passwordInput = { platform_id: 3, password: 'Example123!' };
for (const [identifier, type] of [['Alice_99', 'username'], ['a@example.com', 'email'], ['+1234567890', 'phone']]) {
  const login = loginSchema.parse({ ...passwordInput, identifier });
  assert.deepEqual(login.identifier, { type, value: identifier.toLowerCase() });
}
assert.equal(loginSchema.safeParse({ ...passwordInput, identifier: 'مستخدم' }).success, false);
assert.equal(identifierSchema.safeParse('Alice_99').success, false);
assert.equal(server.contactEnabled('email'), false);
assert.equal(server.contactEnabled('phone'), true);
assert.equal(createAuthConfig().AUTH_FEATURES.googleLogin, true);

// Exercise the public handler and cache through installed entry points.
const { GET } = require('@mustafaaldhaifi/auth-server/auth-config');
const response = await GET();
assert.equal(response.headers.get('Cache-Control'), 'no-store');
assert.deepEqual(await response.json(), { features: server.AUTH_FEATURES });
const cache = new Map();
const storage = {
  getItem: async key => cache.get(key) ?? null,
  setItem: async (key, value) => cache.set(key, value),
};
let calls = 0;
const opts = { origin: 'https://example.com/', platform: 3, storage, fetch: async (url, init) => {
  assert.equal(url, '/api/auth-config');
  assert.equal(init.method, 'GET');
  assert.equal(init.credentials, 'omit');
  calls++;
  return GET();
} };
const client = createAuthClient(opts);
const [initial, again] = await Promise.all([client.getAuthConfig(), client.getAuthConfig()]);
assert.deepEqual(initial, server.AUTH_FEATURES);
assert.equal(initial, again);
assert.equal(calls, 1);
const offline = async () => { throw new Error('offline'); };
const read = overrides => createAuthClient({ ...opts, ...overrides }).getAuthConfig();
assert.deepEqual(await read({ fetch: offline }), initial);
assert.deepEqual(await read({ fetch: async () => Response.json({ features: {} }) }), initial);
await assert.rejects(read({ origin: 'https://other.example.com', fetch: offline }));
assert.equal(await read({ origin: 'https://legacy.example.com', fetch: async () => new Response(null, { status: 404 }) }), null);
const updated = createAuthConfig({ usernameLogin: true, registration: false }).AUTH_FEATURES;
assert.deepEqual(await read({ platform: 1, fetch: async url => {
  assert.equal(url, 'https://example.com/api/auth-config');
  return Response.json({ features: updated });
} }), updated);
assert.deepEqual(await read({ fetch: offline }), updated);
assert.equal(cache.size, 1);

const { dependencies } = JSON.parse(readFileSync('package.json'));
for (const id of Object.keys(dependencies).filter(id => id.startsWith('@mustafaaldhaifi/'))) {
  const folder = 'node_modules/' + id;
  assert(!lstatSync(folder).isSymbolicLink());
  const meta = JSON.parse(readFileSync(folder + '/package.json'));
  for (const path of Object.keys(meta.exports ?? { '.': meta.main })) {
    const entry = id + path.slice(1);
    if (id === '@mustafaaldhaifi/auth-ui') {
      // NOTE: Native modules need Metro, so Node only checks the platform files.
      assert(require.resolve(entry).endsWith('index.js'));
      for (const suffix of ['', '.web']) require.resolve(entry + '/dist/components/auth/GoogleButton' + suffix + '.js');
    } else if (id === '@mustafaaldhaifi/auth-server' && path !== './migrate') {
      const handler = require(entry);
      if (path === '.' || path === './require-session') {
        assert.equal(typeof handler.requireSession, 'function');
        continue;
      }
      assert.equal(typeof handler[path === './proxy' ? 'proxy' : path === './auth-config' ? 'GET' : 'POST'], 'function');
    } else {
      await import(entry);
    }
  }
}
// Contact-enabled servers reject a direct signup even if a client claims username-only mode.
const { NextRequest } = require('next/server');
const { POST: signup } = require('@mustafaaldhaifi/auth-server/register');
const input = { first: 'Alice', last: 'Test', username: 'Alice_99', password: 'Example123!' };
const detail = { name: 'web', os_version: 'test' };
const rejected = await signup(new NextRequest('https://example.com/api/register', {
  method: 'POST', headers: { origin: 'https://example.com', 'content-type': 'application/json' },
  body: JSON.stringify({ first_name: input.first, last_name: input.last, username: input.username,
    password: input.password, platform_id: 3, device_detail: detail, usernameOnly: true }),
}));
assert.equal((await rejected.json()).code, AUTH_ERRORS.FEATURE_DISABLED);
let requests = 0;
const directClient = createAuthClient({ ...opts, deviceDetail: () => detail, fetch: async (url, init) => {
  requests++;
  assert.equal(url, '/api/register');
  const body = JSON.parse(init.body);
  assert.equal(body.identifier, undefined);
  assert.equal(body.username, input.username);
  assert.equal(body.turnstile_token, 'challenge');
  return Response.json({ success: true, first_name: input.first,
    access_expires_at: Date.now() + 60000, session_expires_at: Date.now() + 120000 });
} });
assert.equal(await directClient.registerUsername(input, 'challenge'), input.first);
assert.equal((await directClient.readSession()).first_name, input.first);
assert.equal(requests, 1);

// Render the installed provider and footer with platform bindings isolated from Metro.
const { createElement: h, Fragment } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ui = '@mustafaaldhaifi/auth-ui/dist/';
const platform = { OS: 'web' };
const pass = ({ children }) => h(Fragment, null, children);
const bindings = {
  'react-native': { Platform: platform, Text: ({ children, style }) => h('span', { style }, children) },
  [ui + 'hooks/use-appearance']: { AppearanceProvider: pass, useAppearance: () => ({ colors: { muted: '#666' } }) },
  [ui + 'hooks/use-language']: { LanguageProvider: pass },
  [ui + 'services/auth']: {},
};
for (const [id, exports] of Object.entries(bindings)) {
  const path = require.resolve(id);
  require.cache[path] = { id: path, filename: path, loaded: true, exports };
}
const { AuthUIProvider } = require(ui + 'provider');
const { VersionFooter } = require(ui + 'version');
const renderFooter = props => renderToStaticMarkup(h(AuthUIProvider, { features: {}, ...props }, h(VersionFooter)));
const version = require('@mustafaaldhaifi/auth-ui/package.json').version;
assert.ok(renderFooter({}).includes('>v' + version + '<'));
assert.equal(renderFooter({ showVersion: false }), '');
for (platform.OS of ['ios', 'android']) {
  assert.equal(renderFooter({}), '');
  assert.equal(renderFooter({ showVersion: true }), '');
}
console.log('Verified installed web version footer and native suppression.');
console.log('Verified installed entry points, handlers and independent feature policies.');
