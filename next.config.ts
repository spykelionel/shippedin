import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Amplify Gen 3 sets these on every deployment of an app with a backend, and
// `aws amplifygen3 local run` sets them for the dev server. Both are safe in browser code.
const backendUrl = process.env.AMPLIFY_BACKEND_URL ?? "";
const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "";

// The advisory file the scheduled GitHub Actions job publishes on the data branch. A path such as
// /advisories.local.json serves a local copy from public/ instead, for testing.
const advisoriesUrl =
  process.env.SHIPPEDIN_ADVISORIES_URL ?? "https://raw.githubusercontent.com/spykelionel/shippedin/data/data/advisories.json";

// The browser talks to our own origin, this app's backend (sign-in and data) and the host of the
// advisory file only.
function connectOrigins(): string[] {
  const origins = backendUrl ? [new URL(backendUrl).origin] : [];
  if (/^https:\/\//.test(advisoriesUrl)) origins.push(new URL(advisoriesUrl).origin);
  return origins;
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
  ["connect-src 'self'", ...connectOrigins()].join(" "),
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
    SHIPPEDIN_ADVISORIES_URL: advisoriesUrl,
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
