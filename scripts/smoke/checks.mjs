// SPDX-License-Identifier: MIT OR Apache-2.0
// Star smoke-test checks (WBS Q1.4). Pure, dependency-free ESM so it runs in
// CI on any Node >= 20 without installing frontend dependencies.
//
// Each check returns { status: "pass" | "fail" | "skip" | "warn", detail, evidence? }.
// `hard: true` marks checks whose failure on production may trigger an
// automatic rollback (only checks fully under our control — never external
// OAuth providers).

export const LEVELS = ["build", "deploy", "prod"];

const OAUTH_PROVIDERS = ["doubao", "workbuddy"];
const PROTECTED_PAGES = ["/qa", "/ops"];
const PROTECTED_APIS = ["/api/ops/super-admin", "/api/regression-project"];
const LOGIN_BASE_MARKERS = [
  'data-testid="login-page"',
  'data-testid="login-doubao-oauth-btn"',
  'data-testid="login-workbuddy-oauth-btn"',
];
const LOGIN_GOOGLE_MARKER = 'data-testid="login-google-slot"';
const LOGIN_GOOGLE_UNCONFIGURED_MARKER = 'data-testid="login-missing-client-id"';

export function joinUrl(base, path) {
  return new URL(path, base.endsWith("/") ? base : `${base}/`).toString();
}

export function excerpt(text, max = 600) {
  if (typeof text !== "string") return "";
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function pass(detail) {
  return { status: "pass", detail };
}
function fail(detail, evidence) {
  return { status: "fail", detail, evidence };
}
function skip(detail) {
  return { status: "skip", detail };
}
function warn(detail, evidence) {
  return { status: "warn", detail, evidence };
}

async function readText(res) {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

function headerEvidence(res, body) {
  return {
    status: res.status,
    location: res.headers.get("location") ?? undefined,
    vercelId: res.headers.get("x-vercel-id") ?? undefined,
    body: excerpt(body),
  };
}

/**
 * Validate an OAuth authorize URL produced by /api/providers/<p>/login.
 * Exported for unit tests — this is the guard against Feishu error 20029
 * (redirect_uri not matching the deployed origin).
 */
export function validateAuthorizeUrl(authorizeUrl, { provider, targetOrigin, allowedHosts = [] }) {
  let url;
  try {
    url = new URL(authorizeUrl);
  } catch {
    return { ok: false, reason: "authorizeUrl is not a valid URL" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "authorize endpoint must be https" };
  const redirect = url.searchParams.get("redirect_uri");
  if (!redirect) return { ok: false, reason: "redirect_uri missing" };
  let redirectUrl;
  try {
    redirectUrl = new URL(redirect);
  } catch {
    return { ok: false, reason: "redirect_uri is not a valid URL" };
  }
  const target = new URL(targetOrigin);
  const hosts = new Set([target.host, ...allowedHosts]);
  if (!hosts.has(redirectUrl.host)) {
    return { ok: false, reason: `redirect_uri host ${redirectUrl.host} not in [${[...hosts].join(", ")}]` };
  }
  if (redirectUrl.protocol !== "https:" && target.protocol === "https:") {
    return { ok: false, reason: "redirect_uri must be https on https deployments" };
  }
  const expectedPath = `/api/providers/${provider}/callback`;
  if (redirectUrl.pathname !== expectedPath) {
    return { ok: false, reason: `redirect_uri path ${redirectUrl.pathname} != ${expectedPath}` };
  }
  if (!url.searchParams.get("client_id")) return { ok: false, reason: "client_id missing" };
  if (!url.searchParams.get("state")) return { ok: false, reason: "state missing" };
  return { ok: true, redirectUri: redirect };
}

export function shortSha(sha) {
  return typeof sha === "string" ? sha.trim().slice(0, 12) : "";
}

export const CHECKS = [
  {
    id: "SM-01",
    name: "Health endpoint and build identity",
    levels: ["build", "deploy", "prod"],
    hard: true,
    async run(ctx) {
      const res = await ctx.get("/api/health");
      const body = await readText(res);
      if (res.status !== 200) return fail(`/api/health returned ${res.status}`, headerEvidence(res, body));
      let json;
      try {
        json = JSON.parse(body);
      } catch {
        return fail("/api/health body is not JSON", headerEvidence(res, body));
      }
      if (json.status !== "ok") return fail(`status=${json.status}`, headerEvidence(res, body));
      const expected = shortSha(ctx.env.STAR_SMOKE_EXPECTED_SHA);
      if (expected && json.commit !== "local" && !String(json.commit).startsWith(expected)) {
        return fail(`commit ${json.commit} does not match expected ${expected}`, headerEvidence(res, body));
      }
      return pass(`ok commit=${shortSha(json.commit)} env=${json.environment}`);
    },
  },
  {
    id: "SM-02",
    name: "Login page renders all sign-in entry points",
    levels: ["build", "deploy", "prod"],
    hard: true,
    async run(ctx) {
      const res = await ctx.get("/login");
      const body = await readText(res);
      if (res.status !== 200) return fail(`/login returned ${res.status}`, headerEvidence(res, body));
      const missing = LOGIN_BASE_MARKERS.filter((m) => !body.includes(m));
      const hasGoogle = body.includes(LOGIN_GOOGLE_MARKER);
      const hasGoogleFallback = ctx.level === "build" && body.includes(LOGIN_GOOGLE_UNCONFIGURED_MARKER);
      if (!hasGoogle && !hasGoogleFallback) missing.push(LOGIN_GOOGLE_MARKER);
      if (missing.length) return fail(`missing markers: ${missing.join(", ")}`, headerEvidence(res, body));
      return pass(`${LOGIN_BASE_MARKERS.length + 1} markers present`);
    },
  },
  {
    id: "SM-03",
    name: "OAuth redirect_uri matches deployment origin (Feishu 20029 guard)",
    levels: ["deploy", "prod"],
    hard: false,
    async run(ctx) {
      const allowedHosts = (ctx.env.STAR_SMOKE_OAUTH_ALLOWED_HOSTS ?? "")
        .split(",")
        .map((h) => h.trim())
        .filter(Boolean);
      const notes = [];
      const problems = [];
      let configured = 0;
      for (const provider of OAUTH_PROVIDERS) {
        const res = await ctx.post(`/api/providers/${provider}/login`, { mode: "oauth" });
        const body = await readText(res);
        if (res.status === 503 && body.includes("OAUTH_NOT_CONFIGURED")) {
          notes.push(`${provider}: not configured`);
          continue;
        }
        if (res.status !== 200) {
          problems.push({ provider, reason: `login returned ${res.status}`, evidence: headerEvidence(res, body) });
          continue;
        }
        let json;
        try {
          json = JSON.parse(body);
        } catch {
          problems.push({ provider, reason: "login body not JSON", evidence: headerEvidence(res, body) });
          continue;
        }
        if (json.oauthMode !== "external") {
          notes.push(`${provider}: ${json.oauthMode}`);
          continue;
        }
        configured += 1;
        const verdict = validateAuthorizeUrl(json.authorizeUrl, {
          provider,
          targetOrigin: ctx.origin,
          allowedHosts,
        });
        if (!verdict.ok) problems.push({ provider, reason: verdict.reason, evidence: { authorizeUrl: json.authorizeUrl } });
        else notes.push(`${provider}: ok`);
      }
      const cfgRes = await ctx.get("/api/auth/public-config");
      const cfgBody = await readText(cfgRes);
      if (cfgRes.status !== 200) {
        problems.push({ provider: "google", reason: `public-config returned ${cfgRes.status}`, evidence: headerEvidence(cfgRes, cfgBody) });
      } else {
        try {
          const cfg = JSON.parse(cfgBody);
          notes.push(cfg.google_client_id ? "google: client id present" : "google: client id missing");
          if (!cfg.google_client_id && ctx.level === "prod") {
            problems.push({ provider: "google", reason: "google_client_id missing on production" });
          }
        } catch {
          problems.push({ provider: "google", reason: "public-config not JSON" });
        }
      }
      if (problems.length) {
        return fail(problems.map((p) => `${p.provider}: ${p.reason}`).join("; "), problems);
      }
      if (configured === 0 && ctx.level === "prod") {
        return warn(`no external OAuth configured (${notes.join("; ")})`);
      }
      return pass(notes.join("; "));
    },
  },
  {
    id: "SM-04",
    name: "Protected routes fail closed when anonymous",
    levels: ["build", "deploy", "prod"],
    hard: true,
    async run(ctx) {
      const problems = [];
      for (const path of PROTECTED_PAGES) {
        const res = await ctx.get(path);
        const body = await readText(res);
        const location = res.headers.get("location") ?? "";
        if (![307, 308, 302].includes(res.status) || !location.includes("/login")) {
          problems.push({ path, evidence: headerEvidence(res, body) });
        }
      }
      for (const path of PROTECTED_APIS) {
        const res = await ctx.get(path);
        const body = await readText(res);
        if (res.status !== 401 && res.status !== 403) problems.push({ path, evidence: headerEvidence(res, body) });
      }
      if (problems.length) return fail(`not fail-closed: ${problems.map((p) => p.path).join(", ")}`, problems);
      return pass(`${PROTECTED_PAGES.length + PROTECTED_APIS.length} routes fail closed`);
    },
  },
  {
    id: "SM-05",
    name: "Smoke service account can read workspaces",
    levels: ["deploy", "prod"],
    hard: false,
    async run(ctx) {
      const token = ctx.env.STAR_SMOKE_TOKEN;
      if (!token) return skip("STAR_SMOKE_TOKEN not provided");
      const res = await ctx.get("/api/workspaces", { authorization: `Bearer ${token}` });
      const body = await readText(res);
      if (res.status !== 200) return fail(`/api/workspaces returned ${res.status}`, headerEvidence(res, body));
      return pass("authenticated read ok");
    },
  },
  {
    id: "SM-06",
    name: "Isolated regression project accepts a smoke run",
    levels: ["deploy"],
    hard: false,
    async run(ctx) {
      const token = ctx.env.STAR_SMOKE_TOKEN;
      if (!token) return skip("STAR_SMOKE_TOKEN not provided");
      const res = await ctx.post(
        "/api/regression-project/runs",
        { notes: `smoke ${new Date().toISOString()}` },
        { authorization: `Bearer ${token}` },
      );
      const body = await readText(res);
      if (res.status !== 200 && res.status !== 201) {
        return fail(`regression run returned ${res.status}`, headerEvidence(res, body));
      }
      return pass("regression-project write ok (isolated prj-regression-qa)");
    },
  },
  {
    id: "SM-07",
    name: "Model list endpoints respond without server errors",
    levels: ["deploy", "prod"],
    hard: false,
    async run(ctx) {
      const headers = ctx.env.STAR_SMOKE_TOKEN ? { authorization: `Bearer ${ctx.env.STAR_SMOKE_TOKEN}` } : {};
      const problems = [];
      for (const provider of ["doubao", "workbuddy", "google"]) {
        const res = await ctx.get(`/api/providers/${provider}/models`, headers);
        const body = await readText(res);
        if (res.status >= 500) problems.push({ provider, evidence: headerEvidence(res, body) });
      }
      if (problems.length) return fail(`5xx from: ${problems.map((p) => p.provider).join(", ")}`, problems);
      return pass("no 5xx");
    },
  },
  {
    id: "SM-08",
    name: "Security headers and static assets",
    levels: ["build", "deploy", "prod"],
    hard: true,
    async run(ctx) {
      const res = await ctx.get("/login");
      const body = await readText(res);
      if (res.status >= 500) return fail(`/login returned ${res.status}`, headerEvidence(res, body));
      const match = body.match(/\/_next\/static\/[^"'\s]+\.js/);
      if (!match) return fail("no /_next/static script referenced from /login", headerEvidence(res, body));
      const asset = await ctx.get(match[0]);
      await readText(asset);
      if (asset.status !== 200) return fail(`static asset ${match[0]} returned ${asset.status}`);
      const notes = [];
      if (ctx.origin.startsWith("https:") && !res.headers.get("strict-transport-security")) {
        return fail("Strict-Transport-Security header missing on https deployment");
      }
      if (!res.headers.get("content-security-policy")) {
        return warn("Content-Security-Policy header not set (tracked as E7 gap)");
      }
      notes.push("HSTS/CSP present", "static asset 200");
      return pass(notes.join("; "));
    },
  },
];

export function selectChecks(level, only = []) {
  if (!LEVELS.includes(level)) throw new Error(`unknown level ${level}; expected ${LEVELS.join("|")}`);
  return CHECKS.filter((c) => c.levels.includes(level) && (only.length === 0 || only.includes(c.id)));
}

export function createContext({ target, level, env = {}, fetchImpl = globalThis.fetch, timeoutMs = 20000 }) {
  const origin = new URL(target).origin;
  const baseHeaders = { "user-agent": "star-smoke/1.0", "x-star-smoke": "1" };
  if (env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    baseHeaders["x-vercel-protection-bypass"] = env.VERCEL_AUTOMATION_BYPASS_SECRET;
  }
  const request = (method, path, body, headers = {}) =>
    fetchImpl(joinUrl(target, path), {
      method,
      redirect: "manual",
      headers: {
        ...baseHeaders,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  return {
    target,
    origin,
    level,
    env,
    get: (path, headers) => request("GET", path, undefined, headers),
    post: (path, body, headers) => request("POST", path, body, headers),
  };
}

export async function runChecks(checks, ctx) {
  const results = [];
  for (const check of checks) {
    const started = Date.now();
    let outcome;
    try {
      outcome = await check.run(ctx);
    } catch (error) {
      outcome = fail(`exception: ${error instanceof Error ? error.message : String(error)}`);
    }
    results.push({ id: check.id, name: check.name, hard: check.hard, durationMs: Date.now() - started, ...outcome });
  }
  return results;
}

export function summarize(results) {
  const count = (s) => results.filter((r) => r.status === s).length;
  const failed = results.filter((r) => r.status === "fail");
  return {
    total: results.length,
    passed: count("pass"),
    failed: failed.length,
    skipped: count("skip"),
    warned: count("warn"),
    hardFailed: failed.filter((r) => r.hard).map((r) => r.id),
    ok: failed.length === 0,
  };
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function toJUnit(results, { suite = "star-smoke" } = {}) {
  const s = summarize(results);
  const totalTime = results.reduce((acc, r) => acc + r.durationMs, 0) / 1000;
  const cases = results
    .map((r) => {
      const open = `  <testcase classname="${xmlEscape(suite)}" name="${xmlEscape(`${r.id} ${r.name}`)}" time="${(r.durationMs / 1000).toFixed(3)}">`;
      if (r.status === "fail") {
        const evidence = r.evidence ? xmlEscape(JSON.stringify(r.evidence, null, 2)) : "";
        return `${open}\n    <failure message="${xmlEscape(r.detail)}">${evidence}</failure>\n  </testcase>`;
      }
      if (r.status === "skip") return `${open}\n    <skipped message="${xmlEscape(r.detail)}"/>\n  </testcase>`;
      return `${open}\n    <system-out>${xmlEscape(`${r.status}: ${r.detail}`)}</system-out>\n  </testcase>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="${xmlEscape(suite)}" tests="${s.total}" failures="${s.failed}" skipped="${s.skipped}" time="${totalTime.toFixed(3)}">\n${cases}\n</testsuite>\n`;
}
