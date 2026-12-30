import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const output = resolve('artifacts/auth');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const npm = (args, cwd = root, capture = false) => execFileSync(process.execPath, [process.env.npm_execpath, ...args],
  { cwd, stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8' });

const packages = ['shared', 'packages/auth-types', 'packages/auth-core', 'packages/auth-client',
  'packages/auth-server', 'packages/auth-ui'].map(dir => {
  const source = read(join(dir, 'package.json'));
  const name = source.name.split('/')[1];
  return { dir, name, source, dest: join(output, name) };
});

/**
 * Produce distribution metadata without changing the private development workspaces.
 * 1. Keep consumer dependencies only and convert TypeScript entry points.
 * 2. Preserve server subpaths and the standalone ESM migration runner.
 */
function manifest({ source, name }) {
  // STEP 1: Never include development scripts or local workspace paths.
  const { version, dependencies, peerDependencies, sideEffects } = source;
  const result = { name: source.name, version, dependencies, peerDependencies, sideEffects,
    type: 'commonjs', files: ['dist'], license: 'UNLICENSED' };
  const entry = path => path.replace('./src/', './').replace('./', './dist/').replace(/\.ts$/, '.js');
  if (source.main) {
    result.main = entry(source.main);
    result.types = entry(source.types).replace(/\.js$/, '.d.ts');
  }

  // STEP 2: TypeScript resolves adjacent declarations for each JS export.
  if (source.exports) {
    result.exports = Object.fromEntries(Object.entries(source.exports).map(([key, path]) =>
      [key, path.endsWith('.mjs') ? path : entry(path)]));
  }
  if (name === 'auth-ui') result.files.push('assets');
  if (name === 'auth-server') result.files.push('database', 'migrate.mjs', 'migrate.d.mts');
  return result;
}

/**
 * Compile all six packages without touching the source consumed by Expo and Next.
 * 1. Collect package-owned source files and check declarations together.
 * 2. Route emitted files to their own clean distribution directories.
 * 3. Copy only runtime assets, public documentation and release metadata.
 */
function build() {
  // STEP 1: Exclude installed dependencies and generated files.
  const files = packages.flatMap(({ dir }) => dir === 'shared' ? ['shared/auth-features.ts'] :
    ts.sys.readDirectory(join(dir, 'src'), ['.ts', '.tsx']));
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.Node16, moduleResolution: ts.ModuleResolutionKind.Node16,
    jsx: ts.JsxEmit.ReactJSX, strict: true, skipLibCheck: true, esModuleInterop: true,
    declaration: true, rootDir: root, outDir: output, types: ['node', 'react'], noEmitOnError: true,
  });

  // STEP 2: Rebuild only the six known generated folders under artifacts/auth.
  for (const pkg of packages) {
    assert.equal(dirname(pkg.dest), output);
    assert.equal(pkg.name, pkg.dir === 'shared' ? 'auth-config' : pkg.dir.slice(9));
    rmSync(pkg.dest, { recursive: true, force: true });
    mkdirSync(join(pkg.dest, 'dist'), { recursive: true });
  }
  const result = program.emit(undefined, (file, data) => {
    const path = relative(output, file).replaceAll('\\', '/');
    const pkg = packages.find(({ dir }) => path.startsWith(dir + '/'));
    assert(pkg, 'Unexpected compiler output ' + path);
    const dest = join(pkg.dest, 'dist', path.slice(pkg.dir.length + 1).replace(/^src\//, ''));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
  });
  if (result.emitSkipped) throw new Error(ts.formatDiagnostics(result.diagnostics, {
    getCanonicalFileName: name => name, getCurrentDirectory: () => root, getNewLine: () => '\n',
  }));

  // STEP 3: Keep secrets and project configuration outside the release.
  for (const pkg of packages) {
    const { dest, dir, name } = pkg;
    const assets = name === 'auth-ui' ? ['assets/images/google-g.png'] : [];
    if (name === 'auth-server') assets.push('migrate.mjs', 'migrate.d.mts', ...readdirSync(join(dir, 'database'))
      .filter(file => /^\d{4}_[a-z0-9_]+\.sql$/.test(file)).map(file => 'database/' + file));
    if (existsSync(join(dir, 'README.md'))) assets.push('README.md');
    for (const path of assets) {
      mkdirSync(dirname(join(dest, path)), { recursive: true });
      copyFileSync(join(dir, path), join(dest, path));
    }
    save(join(dest, 'package.json'), manifest(pkg));
  }
  console.log('Built six packages in artifacts/auth');
}

/**
 * Build the exact tarballs that will be tested and optionally published.
 * 1. Ask npm to pack the staged directories without running lifecycle scripts.
 * 2. Verify public entry points, bundled assets and archive contents.
 */
function pack() {
  // STEP 1: Pack directories explicitly to avoid workspace source manifests.
  const reports = JSON.parse(npm(['pack', ...packages.map(pkg => pkg.dest), '--json', '--ignore-scripts',
    '--pack-destination', output], root, true));
  assert.equal(reports.length, packages.length);

  // STEP 2: Reject files outside the release allowlist.
  for (const pkg of packages) {
    const report = reports.find(item => item.name === pkg.source.name);
    assert.equal(report.version, pkg.source.version);
    const paths = new Set(report.files.map(file => file.path));
    for (const path of paths) {
      assert(/^(package\.json|README\.md|dist\/[\w./-]+\.(js|d\.ts)|assets\/images\/google-g\.png|database\/\d{4}_\w+\.sql|migrate\.(mjs|d\.mts))$/.test(path), path);
    }
    const metadata = manifest(pkg);
    for (const path of [metadata.main, metadata.types, ...Object.values(metadata.exports ?? {})].filter(Boolean)) {
      assert(paths.has(path.slice(2)), path);
      if (path.endsWith('.js')) assert(paths.has(path.slice(2, -3) + '.d.ts'), path);
    }
    if (pkg.name === 'auth-ui') assert(paths.has('assets/images/google-g.png'));
    if (pkg.name === 'auth-server') {
      assert(paths.has('migrate.d.mts'));
      assert([...paths].some(path => path.endsWith('.sql')));
    }
    pkg.archive = join(output, report.filename);
    console.log(report.filename, report.entryCount, 'files');
  }
}

/**
 * Install the packed files in a disposable consumer outside the workspace.
 * 1. Pin external dependencies from the lockfile without carrying workspace links.
 * 2. Install the local archives, then check runtime imports and consumer types.
 * 3. Remove only the unique temporary consumer created for this run.
 */
function testPackages() {
  const temp = mkdtempSync(join(tmpdir(), 'mustafaaldhaifi-consumer-'));
  try {
    // STEP 1: Resolve peers as an Expo and Next.js host would.
    const lock = read('package-lock.json');
    const dependencies = {};
    for (const pkg of packages) {
      dependencies[pkg.source.name] = 'file:./' + relative(output, pkg.archive);
      copyFileSync(pkg.archive, join(temp, relative(output, pkg.archive)));
      Object.assign(dependencies, pkg.source.peerDependencies);
    }
    for (const name of ['@types/node', '@types/react', 'react-dom', 'react-native-web']) {
      dependencies[name] = lock.packages['node_modules/' + name].version;
    }
    const host = { name: 'mustafaaldhaifi-consumer', version: '1.0.0', private: true, dependencies };
    save(join(temp, 'package.json'), host);
    const external = Object.fromEntries(Object.entries(lock.packages)
      .filter(([key, item]) => key.startsWith('node_modules/') && !item.link && !key.startsWith('node_modules/@mustafaaldhaifi/')));
    save(join(temp, 'package-lock.json'), { lockfileVersion: 3, packages: { '': host, ...external } });

    // STEP 2: Never execute install scripts or use registry copies of the six local packages.
    npm(['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], temp);
    copyFileSync('scripts/package-smoke.mjs', join(temp, 'smoke.mjs'));
    execFileSync(process.execPath, ['smoke.mjs'], { cwd: temp, stdio: 'inherit' });
    copyFileSync('scripts/session-smoke.mjs', join(temp, 'session-smoke.mjs'));
    execFileSync(process.execPath, ['session-smoke.mjs'], { cwd: temp, stdio: 'inherit' });
    copyFileSync('scripts/package-consumer.ts', join(temp, 'consumer.ts'));
    execFileSync(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--strict', '--noEmit',
      '--skipLibCheck', '--module', 'preserve', '--target', 'es2022', 'consumer.ts'], { cwd: temp, stdio: 'inherit' });
    console.log('Consumer TypeScript check passed.');
  } finally {
    // STEP 3: Keep the tarballs in artifacts/auth for manual inspection.
    if (dirname(temp) === resolve(tmpdir())) rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}


/**
 * Default to local verification. Publishing needs a matching version and explicit visibility.
 * 1. Validate the command before creating any artifacts.
 * 2. Build, pack and test as requested, returning early for local commands.
 * 3. Publish only the tested archives, in dependency order.
 */
function run([mode, access, confirmation, ...extra]) {
  // STEP 1: No default visibility or implicit publication on a missing argument.
  assert(['build', 'pack', 'test', 'check', 'publish'].includes(mode));
  const version = packages[0].source.version;
  const publish = mode === 'publish' && access !== undefined;
  if (publish) {
    assert(['--access=public', '--access=restricted'].includes(access) &&
      confirmation === '--confirm=' + version && !extra.length,
      'Specify --access=public or --access=restricted and --confirm=' + version);
  } else {
    assert(!access && !confirmation && !extra.length, 'Unexpected command arguments');
  }

  // STEP 2: Keep the workspaces private and verify the release before distribution.
  execFileSync(process.execPath, ['scripts/version-auth.mjs', '--check'], { stdio: 'inherit' });
  if (mode === 'check' || mode === 'publish') {
    npm(['run', 'typecheck']);
    npm(['run', 'lint']);
  }
  build();
  if (mode === 'build') return;
  pack();
  if (mode === 'pack') return;
  testPackages();
  if (!publish) {
    console.log('Local checks passed. Nothing was published.');
    return;
  }

  // STEP 3: A failed upload stops the release before any dependent package.
  const registry = '--registry=https://registry.npmjs.org/';
  npm(['whoami', registry]);
  for (const pkg of packages) {
    npm(['publish', pkg.archive, access, registry, '--ignore-scripts']);
  }
}

run(process.argv.slice(2));
