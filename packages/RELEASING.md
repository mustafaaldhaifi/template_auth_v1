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
