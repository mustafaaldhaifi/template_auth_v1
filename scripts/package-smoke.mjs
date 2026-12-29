import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { lstatSync, readFileSync } from 'node:fs';
import { createAuthConfig } from '@mustafaaldhaifi/auth-config';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { createAuthClient } from '@mustafaaldhaifi/auth-client';
import { createLogin } from '@mustafaaldhaifi/auth-core';
import { migrate } from '@mustafaaldhaifi/auth-server/migrate';

const require = createRequire(import.meta.url);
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
assert.equal(server.contactEnabled('email'), false);
assert.equal(server.contactEnabled('phone'), true);
assert.equal(createAuthConfig().AUTH_FEATURES.googleLogin, true);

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
      assert.equal(typeof handler[path === './proxy' ? 'proxy' : 'POST'], 'function');
    } else {
      await import(entry);
    }
  }
}
console.log('Verified installed entry points, handlers and independent feature policies.');
