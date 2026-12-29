export { proxy } from "@mustafaaldhaifi/auth-server/proxy";

export const config = {
  matcher: [
    "/api/:path*",
    // NOTE: API paths remain included even when their final segment contains a dot.
    "/((?!api(?:/|$)|_next(?:/|$)|.*\\.[^/]+$).*)",
  ],
};
