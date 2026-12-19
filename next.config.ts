import { existsSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The browser talks to Cognito (sign-in) and AppSync (data) only. Their endpoints come from
// amplify_outputs.json, so connect-src lists exactly this backend and nothing else.
function backendOrigins(): string[] {
  if (!existsSync("amplify_outputs.json")) return [];
  const outputs = JSON.parse(readFileSync("amplify_outputs.json", "utf8"));
  const origins: string[] = [];
  const region = outputs.auth?.aws_region;
  if (region) {
    origins.push(`https://cognito-idp.${region}.amazonaws.com`, `https://cognito-identity.${region}.amazonaws.com`);
  }
  if (outputs.data?.url) origins.push(new URL(outputs.data.url).origin);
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
  ["connect-src 'self'", ...backendOrigins()].join(" "),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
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
