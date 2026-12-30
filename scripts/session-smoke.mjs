import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { createAuthClient, protectedRequest, SessionEnded } from '@mustafaaldhaifi/auth-client';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';

const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server');
const { requireSession } = require('@mustafaaldhaifi/auth-server');
assert.equal(requireSession, require('@mustafaaldhaifi/auth-server/require-session').requireSession);
const root = './node_modules/@mustafaaldhaifi/auth-server/dist/lib/auth/';
const keys = require(root + 'sigining_key/kms');
const { createJWT } = require(root + 'jwt/jwtms');
const { AuthSessions_T_MS: sessions } = require(root + 'database/auth_sessions');
const key = { id: randomUUID(), value: randomBytes(32).toString('hex') };
keys.get_signin_key = async () => key;
keys.get_signin_key_by_uuid = async id => id === key.id ? key.value : null;
const user = randomUUID();
const device = randomUUID();
const token = await createJWT(user, device, '42');
const origin = 'https://example.test';
let active = true;
sessions.isActive = async (id, uid, iid, platform) =>
  active && id === '42' && uid === user && iid === device && [1, 3].includes(platform);
const body = { platform_id: 1, installation_id: device, userId: 'untrusted', note: 'kept' };
const native = { authorization: 'Bearer ' + token };
const browser = { origin, cookie: 'installation_id=' + device + '; access_token=' + token };
const make = (fields, headers) => new NextRequest(origin + '/api/items', {
  method: 'POST', headers, body: JSON.stringify(fields),
});
const req = make(body, native);
assert.deepEqual(await requireSession(req), { userId: user, sessionId: '42' });
assert.deepEqual(await req.json(), body);
assert.deepEqual(await requireSession(make({ platform_id: 3 }, browser)), { userId: user, sessionId: '42' });
for (const invalid of [
  make(body, {}), make(body, browser), make({ ...body, platform_id: 2 }, native),
  make({ ...body, installation_id: randomUUID() }, native),
  make({ platform_id: 3 }, { ...browser, origin: 'https://other.invalid' }),
  make({ platform_id: 3 }, { ...native, origin, cookie: 'installation_id=' + device }),
  make(body, { authorization: 'Bearer invalid' }),
]) {
  const result = await requireSession(invalid);
  assert.ok(result instanceof Response && result.status >= 400 && result.status < 500);
}
active = false;
assert.equal((await (await requireSession(make(body, native))).json()).code, AUTH_ERRORS.AUTH_SESSION_INVALID);
sessions.isActive = async () => { throw new Error('storage offline'); };
assert.equal((await requireSession(make(body, native))).status, 503);

const metadata = { first_name: 'Test', access_expires_at: Date.now() + 60000, session_expires_at: Date.now() + 600000 };
const store = new Map([['installation_id.example.test', device]]);
const storage = { getItem: async k => store.get(k) ?? null, setItem: async (k,v) => store.set(k,v), removeItem: async k => store.delete(k) };
const sessionKey = 'session.example.test';
const pair = { ...metadata, access_token: token, refresh_token: 'private' };
store.set(sessionKey, JSON.stringify(pair));
const expired = () => Response.json({ code: AUTH_ERRORS.AUTH_TOKEN_EXPIRED }, { status: 401 });
let rotations = 0;
let sends = 0;
let mode = 'normal';
const options = { storage, origin, platform: 1, fetch: async (url, init) => {
  const payload = JSON.parse(init.body);
  assert.equal(payload.platform_id, 1);
  assert.equal(payload.installation_id, device);
  if (url.endsWith('/refresh-token')) {
    rotations++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return Response.json({ ...pair, access_token: 'rotated' });
  }
  sends++;
  assert.equal(url, origin + '/api/items/list');
  assert.equal(init.redirect, 'error');
  assert.equal(init.credentials, 'omit');
  assert.equal(payload.refresh_token, undefined);
  if (mode === 'offline') throw new Error('offline');
  if (mode === 'revoked') return Response.json({ code: AUTH_ERRORS.AUTH_SESSION_INVALID }, { status: 401 });
  if (mode === 'expired' || init.headers.Authorization === 'Bearer ' + token) return expired();
  assert.equal(init.headers.Authorization, 'Bearer rotated');
  return Response.json({ page: payload.page });
} };
const client = createAuthClient(options);
for (const path of ['../x', '/x', 'https://other.invalid', 'a%2fb', 'login', 'a?b', 'refresh-token']) {
  await assert.rejects(client.protectedRequest(path), /invalidApiPath/);
}
await assert.rejects(client.protectedRequest('items', { platform_id: 3 }), /invalidApiFields/);
assert.equal(sends, 0);
assert.deepEqual(await Promise.all([1,2].map(page => protectedRequest(client, 'items/list', { page }))), [{ page: 1 }, { page: 2 }]);
assert.equal(rotations, 1);
assert.equal(sends, 4);
mode = 'expired';
await assert.rejects(client.protectedRequest('items/list'), SessionEnded);
assert.equal(sends, 6);
assert.equal(rotations, 2);
assert.ok(!store.has(sessionKey));
store.set(sessionKey, JSON.stringify(pair));
mode = 'offline';
await assert.rejects(client.protectedRequest('items/list'), /connectionFailed/);
assert.ok(store.has(sessionKey));
mode = 'revoked';
await assert.rejects(client.protectedRequest('items/list'), SessionEnded);
assert.ok(!store.has(sessionKey));
store.set(sessionKey, JSON.stringify({ ...metadata, access_expires_at: 1 }));
const webCalls = [];
const web = createAuthClient({ ...options, platform: 3, fetch: async (url, init) => {
  webCalls.push(url);
  assert.equal(init.credentials, 'same-origin');
  assert.equal(init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(init.body), { platform_id: 3 });
  return Response.json(url.endsWith('refresh-token') ? { ...metadata, success: true } : { ok: true });
} });
assert.deepEqual(await web.protectedRequest('items'), { ok: true });
assert.deepEqual(webCalls, ['/api/refresh-token', '/api/items']);
console.log('Verified custom requests, shared rotation, cookie and bearer sessions, origin, device and revocation checks.');
