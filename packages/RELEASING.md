# Versioning the authentication packages

The five packages in packages/ and the shared configuration workspace share one version. Their workspace consumers
use exact version pins for reproducible installs.

From the repository root, check the current versions with `npm run release:check`.
To prepare the next version, run a command such as
`npm run release:version -- patch "Describe the fix"`.

- Use `patch` for a compatible fix.
- Use `minor` for a compatible feature.
- Use `major` for a breaking change.

The command updates all six workspace versions, their consumers' pins, the
root lockfile and the shared changelog. Review the diff and run
`npm run release:check` and `npm run typecheck` before committing the release.
The command prepares local files. Publishing, Git tagging and pushing are separate steps.

## Prepare npm archives locally

Use Node.js 24 and npm 11 from the repository root after npm ci. The six
source workspaces remain private. Distribution manifests are generated under
artifacts/auth so development continues to use the original TypeScript.

| Command | What it does |
| --- | --- |
| npm run build:packages | Compile JavaScript and declarations and stage runtime assets. |
| npm run pack:packages | Build and create six npm tarballs, checking the list of files. |
| npm run test:packages | Pack, install the tarballs in a disposable consumer, and check imports and types. |
| npm run publish:check | Run workspace type checks and lint, then the complete package test. |
| npm run publish:packages | With no arguments, run the same local checks without uploading. |

The tests install external packages from npm or its cache. Use npm run
publish:check --offline if the full dependency tree is cached. The test consumer
has its own node_modules and no links to source workspaces. It does not send
login requests, migrate a database or run a mobile device.

## Try a local release in another project

Copy the desired .tgz files from artifacts/auth. Install all local dependencies
in one command until the scoped packages exist in the registry. For version
1.0.0, the Expo UI needs the following archives and compatible Expo peers.

~~~sh
npm install ./mustafaaldhaifi-auth-config-1.0.0.tgz ./mustafaaldhaifi-auth-types-1.0.0.tgz ./mustafaaldhaifi-auth-client-1.0.0.tgz ./mustafaaldhaifi-auth-ui-1.0.0.tgz
~~~

For the Next.js host use the following set.

~~~sh
npm install ./mustafaaldhaifi-auth-config-1.0.0.tgz ./mustafaaldhaifi-auth-types-1.0.0.tgz ./mustafaaldhaifi-auth-core-1.0.0.tgz ./mustafaaldhaifi-auth-server-1.0.0.tgz
~~~

For a headless client, install just the types and client archives.
See [configuration](../shared/README.md), [UI setup](auth-ui/README.md)
and [server setup](auth-server/README.md). The archives contain libraries.
The host owns routing, deployment settings, environment values and credentials.

## Publishing a future release

Only publish after reviewing the generated files, licensing and visibility.
The generated metadata uses UNLICENSED because this repository does not
specify an open-source license for these packages. Verify your npm account
can publish to @mustafaaldhaifi and the version is unused for all six names.
Sign in using npm login. Confirm the account with npm whoami.
The local check does not verify registry permissions or name availability.

The following example actually uploads to npm. Replace the version with
the one reviewed. Use --access=public only if everyone should have access.

~~~sh
npm run publish:packages -- --access=restricted --confirm=1.0.0
~~~

The script publishes the checked tarballs in dependency order. Publication
is not atomic. If an upload fails, check the registry before retrying since
earlier packages may already be available. Do not publish directly from
the private source directories.
