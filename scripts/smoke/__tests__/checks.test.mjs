// node --test scripts/smoke/__tests__/checks.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHECKS,
  createContext,
  joinUrl,
  runChecks,
  selectChecks,
  summarize,
  toJUnit,
  validateAuthorizeUrl,
} from "../checks.mjs";
import { parseArgs } from "../run.mjs";

const ORIGIN = "https://star-ca.vercel.app";
const LOGIN_HTML =
  '<div data-testid="login-page"><div data-testid="login-google-slot"></div>' +
  '<button data-testid="login-doubao-oauth-btn"></button><button data-testid="login-workbuddy-oauth-btn"></button>' +
  '<script src="/_next/static/chunks/main-abc.js"></script></div>';

function authorize(provider, redirectHost = "star-ca.vercel.app") {
  const u = new URL("https://accounts.feishu.cn/open-apis/authen/v1/authorize");
  u.searchParams.set("client_id", "cli_x");
  u.searchParams.set("redirect_uri", `https://${redirectHost}/api/providers/${provider}/callback`);
  u.searchParams.set("state", "s1");
  return u.toString();
}

/** Build a fake fetch from a route table: "METHOD /path" -> {status, body, headers}. */
function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    const u = new URL(url);
    const key = `${init.method} ${u.pathname}`;
    calls.push({ key, headers: init.headers });
    const r = routes[key] ?? { status: 404, body: "not found" };
    const body = typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {});
    return new Response(body, { status: r.status, headers: r.headers ?? {} });
  };
  impl.calls = calls;
  return impl;
}

function healthyRoutes(overrides = {}) {
  return {
    "GET /api/health": { status: 200, body: { status: "ok", commit: "abcdef123456", environment: "production" } },
    "GET /login": {
      status: 200,
      body: LOGIN_HTML,
      headers: { "strict-transport-security": "max-age=63072000", "content-security-policy": "default-src 'self'" },
    },
    "GET /_next/static/chunks/main-abc.js": { status: 200, body: "js" },
    "POST /api/providers/doubao/login": { status: 200, body: { oauthMode: "external", authorizeUrl: authorize("doubao") } },
    "POST /api/providers/workbuddy/login": {
      status: 503,
      body: { error: "OAUTH_NOT_CONFIGURED" },
    },
    "GET /api/auth/public-config": { status: 200, body: { google_client_id: "g.apps" } },
    "GET /qa": { status: 307, body: "", headers: { location: "/login?next=%2Fqa" } },
    "GET /ops": { status: 307, body: "", headers: { location: "/login?next=%2Fops" } },
    "GET /api/ops/super-admin": { status: 401, body: { error: "UNAUTHORIZED" } },
    "GET /api/regression-project": { status: 401, body: { error: "UNAUTHORIZED" } },
    "GET /api/workspaces": { status: 200, body: [] },
    "POST /api/regression-project/runs": { status: 201, body: {} },
    "GET /api/providers/doubao/models": { status: 401, body: {} },
    "GET /api/providers/workbuddy/models": { status: 401, body: {} },
    "GET /api/providers/google/models": { status: 200, body: {} },
    ...overrides,
  };
}

async function run(level, routes, env = {}) {
  const fetchImpl = fakeFetch(routes);
  const ctx = createContext({ target: ORIGIN, level, env, fetchImpl });
  const results = await runChecks(selectChecks(level), ctx);
  return { results, byId: Object.fromEntries(results.map((r) => [r.id, r])), fetchImpl };
}

test("check ids are unique and every check declares levels", () => {
  const ids = CHECKS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of CHECKS) assert.ok(c.levels.length > 0, c.id);
});

test("selectChecks filters by level and --only, rejects unknown level", () => {
  assert.deepEqual(
    selectChecks("build").map((c) => c.id),
    ["SM-01", "SM-02", "SM-04", "SM-08"],
  );
  assert.deepEqual(
    selectChecks("prod", ["SM-03"]).map((c) => c.id),
    ["SM-03"],
  );
  assert.throws(() => selectChecks("nope"), /unknown level/);
});

test("healthy deployment passes every check; token-less checks skip", async () => {
  const { results } = await run("deploy", healthyRoutes());
  const s = summarize(results);
  assert.equal(s.failed, 0, JSON.stringify(results, null, 2));
  assert.equal(s.skipped, 2);
  assert.ok(s.ok);
});

test("smoke token enables SM-05/SM-06 and is sent as bearer", async () => {
  const { byId, fetchImpl } = await run("deploy", healthyRoutes(), { STAR_SMOKE_TOKEN: "tok" });
  assert.equal(byId["SM-05"].status, "pass");
  assert.equal(byId["SM-06"].status, "pass");
  const call = fetchImpl.calls.find((c) => c.key === "GET /api/workspaces");
  assert.equal(call.headers.authorization, "Bearer tok");
});

test("Vercel bypass secret is forwarded as the official header", async () => {
  const { fetchImpl } = await run("build", healthyRoutes(), { VERCEL_AUTOMATION_BYPASS_SECRET: "byp" });
  assert.ok(fetchImpl.calls.every((c) => c.headers["x-vercel-protection-bypass"] === "byp"));
});

test("SM-01 fails on non-200, bad JSON, bad status and SHA mismatch", async () => {
  let { byId } = await run("build", healthyRoutes({ "GET /api/health": { status: 500, body: "boom" } }));
  assert.equal(byId["SM-01"].status, "fail");
  assert.equal(byId["SM-01"].evidence.status, 500);
  ({ byId } = await run("build", healthyRoutes({ "GET /api/health": { status: 200, body: "<html>" } })));
  assert.match(byId["SM-01"].detail, /not JSON/);
  ({ byId } = await run("build", healthyRoutes({ "GET /api/health": { status: 200, body: { status: "down" } } })));
  assert.equal(byId["SM-01"].status, "fail");
  ({ byId } = await run("build", healthyRoutes(), { STAR_SMOKE_EXPECTED_SHA: "999999" }));
  assert.match(byId["SM-01"].detail, /does not match/);
  ({ byId } = await run("build", healthyRoutes(), { STAR_SMOKE_EXPECTED_SHA: "abcdef1" }));
  assert.equal(byId["SM-01"].status, "pass");
});

test("SM-02 reports missing login buttons and allows unconfigured google fallback only on build", async () => {
  let { byId } = await run(
    "build",
    healthyRoutes({ "GET /login": { status: 200, body: '<div data-testid="login-page"></div><script src="/_next/static/a.js"></script>' } }),
  );
  assert.equal(byId["SM-02"].status, "fail");
  assert.match(byId["SM-02"].detail, /login-doubao-oauth-btn/);

  const noGoogleHtml =
    '<div data-testid="login-page"><p data-testid="login-missing-client-id"></p>' +
    '<button data-testid="login-doubao-oauth-btn"></button><button data-testid="login-workbuddy-oauth-btn"></button>' +
    '<script src="/_next/static/chunks/main-abc.js"></script></div>';
  ({ byId } = await run("build", healthyRoutes({ "GET /login": { status: 200, body: noGoogleHtml } })));
  assert.equal(byId["SM-02"].status, "pass");
  ({ byId } = await run("prod", healthyRoutes({ "GET /login": { status: 200, body: noGoogleHtml } })));
  assert.equal(byId["SM-02"].status, "fail");
  assert.match(byId["SM-02"].detail, /login-google-slot/);
});

test("SM-03 catches a redirect_uri on the wrong host (Feishu 20029)", async () => {
  const { byId } = await run(
    "prod",
    healthyRoutes({
      "POST /api/providers/doubao/login": {
        status: 200,
        body: { oauthMode: "external", authorizeUrl: authorize("doubao", "old-domain.vercel.app") },
      },
    }),
  );
  assert.equal(byId["SM-03"].status, "fail");
  assert.match(byId["SM-03"].detail, /old-domain\.vercel\.app/);
});

test("SM-03 allows extra hosts and warns when nothing is configured on prod", async () => {
  let { byId } = await run(
    "prod",
    healthyRoutes({
      "POST /api/providers/doubao/login": {
        status: 200,
        body: { oauthMode: "external", authorizeUrl: authorize("doubao", "starcanvas.vercel.app") },
      },
    }),
    { STAR_SMOKE_OAUTH_ALLOWED_HOSTS: "starcanvas.vercel.app" },
  );
  assert.equal(byId["SM-03"].status, "pass");
  ({ byId } = await run(
    "prod",
    healthyRoutes({ "POST /api/providers/doubao/login": { status: 503, body: { error: "OAUTH_NOT_CONFIGURED" } } }),
  ));
  assert.equal(byId["SM-03"].status, "warn");
});

test("SM-03 fails on login 5xx, non-JSON and missing google client id on prod", async () => {
  let { byId } = await run("prod", healthyRoutes({ "POST /api/providers/workbuddy/login": { status: 500, body: "x" } }));
  assert.match(byId["SM-03"].detail, /workbuddy: login returned 500/);
  ({ byId } = await run("prod", healthyRoutes({ "POST /api/providers/doubao/login": { status: 200, body: "nope" } })));
  assert.match(byId["SM-03"].detail, /not JSON/);
  ({ byId } = await run("prod", healthyRoutes({ "GET /api/auth/public-config": { status: 200, body: { google_client_id: null } } })));
  assert.match(byId["SM-03"].detail, /google_client_id missing/);
  ({ byId } = await run("deploy", healthyRoutes({ "GET /api/auth/public-config": { status: 200, body: { google_client_id: null } } })));
  assert.equal(byId["SM-03"].status, "pass");
});

test("SM-04 fails when a protected route leaks", async () => {
  const { byId } = await run(
    "build",
    healthyRoutes({ "GET /ops": { status: 200, body: "ops" }, "GET /api/regression-project": { status: 200, body: {} } }),
  );
  assert.equal(byId["SM-04"].status, "fail");
  assert.match(byId["SM-04"].detail, /\/ops/);
  assert.match(byId["SM-04"].detail, /\/api\/regression-project/);
});

test("SM-07 fails on 5xx model endpoints only", async () => {
  const { byId } = await run("prod", healthyRoutes({ "GET /api/providers/google/models": { status: 502, body: "bad gateway" } }));
  assert.equal(byId["SM-07"].status, "fail");
  assert.match(byId["SM-07"].detail, /google/);
});

test("SM-08 requires HSTS on https, a loadable asset, warns on missing CSP", async () => {
  let { byId } = await run(
    "build",
    healthyRoutes({ "GET /login": { status: 200, body: LOGIN_HTML, headers: { "strict-transport-security": "max-age=1" } } }),
  );
  assert.equal(byId["SM-08"].status, "warn");
  ({ byId } = await run("build", healthyRoutes({ "GET /login": { status: 200, body: LOGIN_HTML } })));
  assert.match(byId["SM-08"].detail, /Strict-Transport-Security/);
  ({ byId } = await run("build", healthyRoutes({ "GET /_next/static/chunks/main-abc.js": { status: 404, body: "" } })));
  assert.match(byId["SM-08"].detail, /static asset/);
  ({ byId } = await run("build", healthyRoutes({ "GET /login": { status: 200, body: "<html></html>" } })));
  assert.match(byId["SM-08"].detail, /no \/_next\/static/);
});

test("hard failures are reported for rollback decisions; exceptions become failures", async () => {
  const fetchImpl = async () => {
    throw new Error("ECONNREFUSED");
  };
  const ctx = createContext({ target: ORIGIN, level: "prod", fetchImpl });
  const results = await runChecks(selectChecks("prod"), ctx);
  const s = summarize(results);
  assert.equal(s.ok, false);
  assert.deepEqual(s.hardFailed, ["SM-01", "SM-02", "SM-04", "SM-08"]);
  assert.ok(results.every((r) => r.status === "fail" || r.status === "skip"));
});

test("validateAuthorizeUrl edge cases", () => {
  const opts = { provider: "doubao", targetOrigin: ORIGIN };
  assert.equal(validateAuthorizeUrl("::", opts).ok, false);
  assert.match(validateAuthorizeUrl("http://a/x?redirect_uri=x", opts).reason, /https/);
  assert.match(validateAuthorizeUrl("https://a/x", opts).reason, /redirect_uri missing/);
  assert.match(validateAuthorizeUrl("https://a/x?redirect_uri=notaurl", opts).reason, /not a valid URL/);
  assert.match(
    validateAuthorizeUrl(`https://a/x?redirect_uri=${encodeURIComponent(`${ORIGIN}/wrong`)}&client_id=c&state=s`, opts).reason,
    /path/,
  );
  assert.match(
    validateAuthorizeUrl(`https://a/x?redirect_uri=${encodeURIComponent(`${ORIGIN}/api/providers/doubao/callback`)}&state=s`, opts).reason,
    /client_id/,
  );
  assert.match(
    validateAuthorizeUrl(`https://a/x?redirect_uri=${encodeURIComponent(`${ORIGIN}/api/providers/doubao/callback`)}&client_id=c`, opts).reason,
    /state/,
  );
  assert.match(
    validateAuthorizeUrl(
      `https://a/x?redirect_uri=${encodeURIComponent("http://star-ca.vercel.app/api/providers/doubao/callback")}&client_id=c&state=s`,
      opts,
    ).reason,
    /must be https/,
  );
  assert.equal(validateAuthorizeUrl(authorize("doubao"), opts).ok, true);
});

test("JUnit output escapes content and counts failures/skips", () => {
  const xml = toJUnit([
    { id: "SM-01", name: "a<b", status: "fail", detail: 'x"y', durationMs: 10, evidence: { body: "<&>" } },
    { id: "SM-05", name: "c", status: "skip", detail: "no token", durationMs: 0 },
    { id: "SM-02", name: "d", status: "pass", detail: "ok", durationMs: 5 },
  ]);
  assert.match(xml, /tests="3" failures="1" skipped="1"/);
  assert.match(xml, /a&lt;b/);
  assert.match(xml, /x&quot;y/);
  assert.match(xml, /&lt;&amp;&gt;/);
  assert.match(xml, /<skipped message="no token"\/>/);
});

test("joinUrl and parseArgs", () => {
  assert.equal(joinUrl("https://x.app", "/api/health"), "https://x.app/api/health");
  assert.equal(joinUrl("https://x.app/", "/login"), "https://x.app/login");
  const a = parseArgs(["--target", ORIGIN, "--level", "prod", "--only", "SM-01, SM-03", "--retries", "1", "--json", "o.json"]);
  assert.deepEqual(a.only, ["SM-01", "SM-03"]);
  assert.equal(a.retries, 1);
  assert.equal(a.json, "o.json");
  assert.throws(() => parseArgs(["--level", "prod"]), /--target is required/);
  assert.throws(() => parseArgs(["--target", ORIGIN]), /--level is required/);
  assert.throws(() => parseArgs(["--target"]), /missing value/);
  assert.throws(() => parseArgs(["--bogus", "1"]), /unknown argument/);
  assert.throws(() => parseArgs(["--target", "not a url", "--level", "prod"]));
  assert.throws(() => parseArgs(["--target", ORIGIN, "--level", "prod", "--retries", "-1"]), /retries/);
});
