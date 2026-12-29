import { readFileSync, writeFileSync } from 'node:fs';

const packages = ['auth-types', 'auth-client', 'auth-core', 'auth-ui', 'auth-server'].map(name => `packages/${name}`);
packages.push('shared');
const packageName = path => path === 'shared' ? '@mustafaaldhaifi/auth-config' : `@mustafaaldhaifi/${path.split('/').at(-1)}`;
const consumers = ['client', 'server', ...packages];
const lockPath = 'package-lock.json';
const changelogPath = 'packages/CHANGELOG.md';
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const file = path => new URL(`../${path}`, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');

function nextVersion(version, bump) {
  const [major, minor, patch] = version.split('.').map(Number);
  return {
    major: [major + 1, 0, 0],
    minor: [major, minor + 1, 0],
    patch: [major, minor, patch + 1],
  }[bump].join('.');
}

/**
 * Validate and optionally prepare one release of the local authentication packages.
 * 1. Validate the command and load the manifests, lockfile and changelog.
 * 2. Check that release versions and workspace links agree, then stop in check mode.
 * 3. Update only package versions, matching dependency pins and the changelog.
 * 4. Write the new release files and restore written files if a write fails.
 */
function versionAuth([mode, note, ...extra]) {
  // STEP 1: Keep the release note on one line and validate arguments before reading files.
  const checking = mode === '--check';
  const validBump = ['major', 'minor', 'patch'].includes(mode);
  if (extra.length || (checking ? note !== undefined : !validBump || !note?.trim() || /[\r\n]/.test(note))) {
    throw new Error('Use release:check or release:version -- <major|minor|patch> "<release note>".');
  }
  const paths = consumers.map(path => `${path}/package.json`);
  const originals = new Map([...paths, lockPath, changelogPath].map(path => [path, read(path)]));
  const manifests = new Map(consumers.map((path, i) => [path, JSON.parse(originals.get(paths[i]))]));
  const lock = JSON.parse(originals.get(lockPath));
  const changelog = originals.get(changelogPath);
  const version = manifests.get(packages[0]).version;
  const latestRelease = changelog.match(/^## \[([^\]]+)\]/m)?.[1];
  const names = new Set(packages.map(packageName));

  // STEP 2: Verify that each package resolves locally and each consumer pins the same version.
  if (!stableVersion.test(version) || latestRelease !== version) {
    throw new Error('The current package version and latest changelog entry must match.');
  }
  for (const path of packages) {
    const manifest = manifests.get(path);
    const name = packageName(path);
    const link = lock.packages[`node_modules/${name}`];
    if (manifest.name !== name || manifest.version !== version || manifest.private !== true ||
        lock.packages[path]?.version !== version || link?.link !== true || link.resolved !== path) {
      throw new Error(`Invalid version or workspace link for ${name}.`);
    }
  }
  const dependencyFields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
  for (const [path, manifest] of manifests) {
    for (const field of dependencyFields) {
      for (const name of names) {
        const pin = manifest[field]?.[name];
        const locked = lock.packages[path]?.[field]?.[name];
        if (pin !== locked || (pin !== undefined && pin !== version)) {
          throw new Error(`Version mismatch for ${name} in ${path}/package.json or the lockfile.`);
        }
      }
    }
  }
  if (checking) return console.log(`Auth packages are aligned at ${version}.`);

  // STEP 3: Update lockfile metadata in place so the resolved dependency tree stays intact.
  const updated = nextVersion(version, mode);
  const changes = new Map();
  for (const [path, manifest] of manifests) {
    if (packages.includes(path)) {
      manifest.version = updated;
      lock.packages[path].version = updated;
    }
    for (const field of dependencyFields) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        if (!names.has(name)) continue;
        manifest[field][name] = updated;
        lock.packages[path][field][name] = updated;
      }
    }
    changes.set(`${path}/package.json`, JSON.stringify(manifest, null, 2) + '\n');
  }
  changes.set(lockPath, JSON.stringify(lock, null, 2) + '\n');
  const entry = `## [${updated}] - ${new Date().toISOString().slice(0, 10)}\n\n- ${note.trim()}\n\n`;
  changes.set(changelogPath, changelog.replace(/^## \[/m, match => entry + match));

  // STEP 4: Restore files touched by this command if any write fails.
  const written = [];
  try {
    for (const [path, content] of changes) {
      const original = originals.get(path);
      const output = original.includes('\r\n')
        ? content.replace(/\r?\n/g, '\r\n')
        : content;
      if (output === original) continue;
      written.push(path);
      writeFileSync(file(path), output);
    }
  } catch (error) {
    const failed = written.reverse().filter(path => {
      try {
        writeFileSync(file(path), originals.get(path));
        return false;
      } catch {
        return true;
      }
    });
    if (failed.length) throw new Error(`Could not restore ${failed.join(', ')} after: ${error.message}`);
    throw error;
  }
  console.log(`Prepared auth packages ${version} → ${updated}.`);
}

try {
  versionAuth(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
