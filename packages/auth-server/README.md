# @musta/auth-server

Private TypeScript workspace for the Next.js App Router on Node.js.
Use the [server host](../../server/README.md) as the integration template.
The package exports individual handlers so each route imports only its own
implementation. Import these modules from server code only.

~~~ts
export { POST } from "@musta/auth-server/login";
~~~

The same pattern applies to register, verify-code, resend-code, forgot-password,
reset-password, profile, sessions, refresh-token and logout. The package does
not register any URLs. Keep the host proxy matcher and re-export the proxy
from @musta/auth-server/proxy.

The host and package must resolve the same Next.js installation.
Transpile the workspace packages listed in server/next.config.ts.
@musta/auth-config resolves to shared/auth-features.ts. No environment
files are bundled. The host provides the runtime environment.

The migrate subpath exports migrate(client) for an existing connection
and runMigrations() for the host CLI. SQL files live under database/.
Use npm run db:migrate from the repository root for a configured database.
