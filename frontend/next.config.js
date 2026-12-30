/*
@cypher schema=1 source_sha256=4ee1c2a1d45e463ea73549c936eb4fdc3b6427e45588c50a730319fb0db36404
MERGE (self:File {path:"frontend/next.config.js"})
MERGE (config:Symbol {id:"frontend/next.config.js::nextConfig",kind:"variable"})
MERGE (origin:Symbol {id:"frontend/next.config.js::normalizeBackendOrigin",kind:"function"})
MERGE (rewrites:Symbol {id:"frontend/next.config.js::rewrites",kind:"function"})
MERGE (redirects:Symbol {id:"frontend/next.config.js::redirects",kind:"function"})
MERGE (headers:Symbol {id:"frontend/next.config.js::headers",kind:"function"})
MERGE (self)-[:DEFINES]->(config)
MERGE (self)-[:DEFINES]->(origin)
MERGE (self)-[:DEFINES]->(rewrites)
MERGE (self)-[:DEFINES]->(redirects)
MERGE (self)-[:DEFINES]->(headers)
MERGE (rewrites)-[:CALLS]->(origin)
MERGE (rewrites)-[:READS]->(:Config {id:"frontend/next.config.js::STAR_GOOGLE_AUTH_API_ORIGIN"})
MERGE (rewrites)-[:READS]->(:Config {id:"frontend/next.config.js::STAR_API_BACKEND_ORIGIN"})
MERGE (origin)-[:READS]->(:Config {id:"frontend/next.config.js::VERCEL_ENV"})
MERGE (redirects)-[:CALLS]->(:Symbol {id:"frontend/src/lib/redirects.shim.cjs::LEGACY_REDIRECTS",kind:"variable"})
@endcypher
*/
// =====================================================================
// next.config.js — U5 (multica-style route consolidation)
//
// What this file does:
//   1. Wires the 26 legacy → 6-panel redirect map from src/lib/redirects.ts
//      into Next.js's redirects() async function. This is the canonical
//      Next.js 14 way to add 307/308 redirects at the routing layer.
//   2. Keeps the W2 (Gantt) typedRoutes=false / ignoreBuildErrors safety
//      net from main HEAD — these are pre-existing tech debt unrelated
//      to U5 and should be removed by a follow-up worker (per next.config.js
//      git-blame 3b834b4).
//
// Order of imports: we require() the .ts compile-on-the-fly using
// @swc-node/register at runtime, BUT next.config.js is loaded by Next's
// bundler BEFORE TypeScript compilation kicks in. So we instead duplicate
// the redirect list in this file using a require() against a tiny .js
// shim. The shim re-exports the typed list. This keeps next.config.js
// strictly JavaScript (a Next.js requirement) while still sourcing the
// truth from src/lib/redirects.ts via the e2e test.
//
// Why not just inline the 26 redirects here? Because the vitest spec at
// e2e/redirects.spec.ts imports the .ts module directly and we want a
// single source of truth for both runtime (next.config.js) and tests
// (vitest). The shim re-exports the same list.
// =====================================================================

function normalizeBackendOrigin(raw, envName) {
  const value = raw?.trim() ?? "";
  if (!value) return "";

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(envName + " must be an origin URL");
  }

  const deployed = Boolean(process.env.VERCEL_ENV);
  if (!["https:", "http:"].includes(parsed.protocol) || (deployed && parsed.protocol !== "https:")) {
    throw new Error(envName + " must use HTTPS in Vercel");
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error(envName + " must contain only an origin");
  }
  return parsed.origin;
}

const isVercelBuild = Boolean(process.env.VERCEL_ENV);
const starApiBackendOrigin = normalizeBackendOrigin(
  process.env.STAR_API_BACKEND_ORIGIN,
  "STAR_API_BACKEND_ORIGIN",
);
const googleAuthBackendOrigin = normalizeBackendOrigin(
  process.env.STAR_GOOGLE_AUTH_API_ORIGIN,
  "STAR_GOOGLE_AUTH_API_ORIGIN",
);
const localBackendOrigin = isVercelBuild ? "" : "http://127.0.0.1:8081";
const apiBackendOrigin = starApiBackendOrigin || localBackendOrigin;
const authBackendOrigin = googleAuthBackendOrigin || (!isVercelBuild ? apiBackendOrigin : "");

if (
  isVercelBuild &&
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() &&
  !googleAuthBackendOrigin
) {
  throw new Error("Vercel Google OAuth requires STAR_GOOGLE_AUTH_API_ORIGIN");
}

const fs = require("node:fs");
const path = require("node:path");

function resolveWorktreeTurbopackRoot() {
  try {
    const appReal = fs.realpathSync(__dirname);
    const nmReal = fs.realpathSync(path.join(__dirname, "node_modules"));
    if (nmReal.startsWith(appReal + path.sep)) return undefined;
    const appParts = appReal.split(path.sep);
    const nmParts = nmReal.split(path.sep);
    const common = [];
    for (let i = 0; i < Math.min(appParts.length, nmParts.length); i++) {
      if (appParts[i].toLowerCase() !== nmParts[i].toLowerCase()) break;
      common.push(appParts[i]);
    }
    return common.length > 0 ? common.join(path.sep) || path.sep : undefined;
  } catch {
    return undefined;
  }
}

const turbopackRoot = resolveWorktreeTurbopackRoot();

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(turbopackRoot ? { turbopack: { root: turbopackRoot } } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: false,
  // Disable Next.js 16 auto-generated AGENTS.md / CLAUDE.md in app root.
  agentRules: false,
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "date-fns",
      "@dnd-kit/core",
      "@dnd-kit/sortable",
      "motion",
    ],
  },
  async redirects() {
    // Load the redirect list from the JS shim that re-exports the
    // canonical .ts list. This avoids duplicating 26 entries in two
    // places and lets the e2e spec validate the same array.
    const { LEGACY_REDIRECTS } = require("./src/lib/redirects.shim.cjs");
    return LEGACY_REDIRECTS;
  },
  // Keep browser calls same-origin; send auth to the isolated Rust identity owner.
  async rewrites() {
    const routes = [];
    if (authBackendOrigin) {
      routes.push(
        {
          source: "/api/v1/auth/:path*",
          destination: authBackendOrigin + "/api/v1/auth/:path*",
        },
        {
          source: "/api/v1/admin/status",
          destination: authBackendOrigin + "/api/v1/admin/status",
        },
      );
    }
    if (apiBackendOrigin) {
      routes.push({
        source: "/api/v1/:path*",
        destination: apiBackendOrigin + "/api/v1/:path*",
      });
    }
    return routes;
  },

  // Phase F.2 MSW client (per docs/frontend/design/mock-msw-handlers.md §4 P2 缺口 #2):
  // - mockServiceWorker.js (per npx msw init public/) 在 production build 自动 copy
  // - headers: service worker 需 'Service-Worker-Allowed' header (per spec 2025-06-27)
  // - 仅 dev / NEXT_PUBLIC_API_MOCKING=enabled 启用 (per instrumentation.ts)
  //
  // Phase M.0 PWA (per 2026-09-01 PHASE-MOBILE-PWA):
  // - sw.js 同为 service worker,需 Service-Worker-Allowed: '/' 才能注册到根 scope
  // - cache 头 no-cache 确保 sw.js 升级立即生效
  async headers() {
    const scriptSrc =
      process.env.NODE_ENV === "production"
        ? "script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com"
        : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://apis.google.com";
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline'",
      scriptSrc,
      "frame-src 'self' https://accounts.google.com",
      "connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:* https:",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
      {
        source: "/mockServiceWorker.js",
        headers: [
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
    ];
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

module.exports = nextConfig;
