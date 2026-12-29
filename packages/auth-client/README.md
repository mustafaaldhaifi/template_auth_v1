# @mustafaaldhaifi/auth-client

Framework-independent TypeScript client for the Musta authentication API.
Import createAuthClient and the AuthClientOptions type from @mustafaaldhaifi/auth-client.
Pass origin, platform (1 Android, 2 iOS, 3 web), storage and deviceDetail.
Use HTTPS and secure native storage. The web client uses same-origin requests
and HTTP-only session cookies. The host must proxy the existing API paths.

The returned client includes login, register, verifyCode, readSession,
getProfile, manageSessions and logout. No React or Expo installation is required.
