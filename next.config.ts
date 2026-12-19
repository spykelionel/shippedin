import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Amplify Gen 3 sets these on every deployment of an app with a backend, and
// `aws amplifygen3 local run` sets them for the dev server. Both are safe in browser code.
const backendUrl = process.env.AMPLIFY_BACKEND_URL ?? "";
const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "";

// The browser talks to our own origin and this app's backend (sign-in and data) only.
function backendOrigins(): string[] {
  return backendUrl ? [new URL(backendUrl).origin] : [];
}

// Scripts from our own origin only. 'unsafe-inline' is needed for the inline scripts the App Router
// writes into static pages (a nonce would force every page to render on the server).
// 'wasm-unsafe-eval' lets Pyodide compile its WebAssembly. Dev mode also needs 'unsafe-eval'.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  ["connect-src 'self'", ...backendOrigins()].join(" "),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  env: {
    AMPLIFY_BACKEND_URL: backendUrl,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: publishableKey,
  },
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
