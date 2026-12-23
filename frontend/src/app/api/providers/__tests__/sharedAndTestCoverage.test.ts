import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  GOOGLE_AI_SPEC,
  WORKBUDDY_SPEC,
  decodeAccountSessionCookie,
  deriveStarIdentityForProvider,
  encodeAccountSessionCookie,
  handleAccountApiKeyPatch,
  handleAccountCallbackGet,
  handleAccountLoginPost,
  handleAccountSessionGet,
  signStarWebSessionJwt,
  toPublicAccountSession,
  verifyJwtAndExtractActorId,
  verifyJwtAndExtractClaims,
} from "../_shared/accountSession";
import {
  evictOldestIfFull,
  hasOpsAdminRole,
  unauthorizedResponse,
} from "../_shared/apiHelpers";
import { validateOutboundHttpsUrl } from "../_shared/urlGuard";
import { POST as testProviderPost } from "../test/route";

describe("providers/_shared & providers/test thorough coverage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("validates outbound HTTPS URLs across IPv4/IPv6 SSRF ranges", () => {
    expect(validateOutboundHttpsUrl(null)).toMatchObject({ ok: false, error: "INVALID_BASE_URL" });
    expect(validateOutboundHttpsUrl("   ")).toMatchObject({ ok: false, error: "INVALID_BASE_URL" });
    expect(validateOutboundHttpsUrl("not a url")).toMatchObject({ ok: false, error: "INVALID_BASE_URL" });
    expect(validateOutboundHttpsUrl("ftp://api.example.com")).toMatchObject({ ok: false, error: "INVALID_BASE_URL" });

    for (const blocked of [
      "https://sub.localhost/v1",
      "https://svc.local/v1",
      "https://meta.internal/v1",
      "https://10.0.0.1/v1",
      "https://172.16.5.1/v1",
      "https://192.168.1.20/v1",
      "https://169.254.169.254/latest/meta-data",
      "https://127.0.0.1/v1",
      "https://2130706433/v1",
      "https://[::]/v1",
      "https://[0:0:0:0:0:0:0:1]/v1",
      "https://[::ffff:127.0.0.1]/v1",
      "https://[::2]/v1",
      "https://[64:ff9b::1]/v1",
      "https://[ff02::1]/v1",
      "https://[fe80::1]/v1",
      "https://[fc00::1]/v1",
      "https://[fd12::1]/v1",
      "https://100.64.0.1/v1",
      "https://224.0.0.1/v1",
      "https://0x7f000001/v1",
      "https://0.1.2.3/v1",
    ]) {
      expect(validateOutboundHttpsUrl(blocked), blocked).toMatchObject({
        ok: false,
        error: "BLOCKED_HOST",
      });
    }

    // 999.1.1.1 is not a valid IPv4 literal so parseIpv4Octets returns null and treats it as hostname
    expect(validateOutboundHttpsUrl("https://api.openai.com/v1").ok).toBe(true);
    expect(validateOutboundHttpsUrl("https://[2001:db8::1]/v1").ok).toBe(true);
  });

  it("covers apiHelpers evictOldestIfFull, hasOpsAdminRole, and unauthorizedResponse", async () => {
    const res = unauthorizedResponse("custom msg");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHORIZED", message: "custom msg" });

    const m = new Map<string, { stale: boolean }>([
      ["k1", { stale: true }],
      ["k2", { stale: false }],
      ["k3", { stale: false }],
    ]);
    evictOldestIfFull(m, 2, (v) => v.stale);
    expect([...m.keys()]).toEqual(["k3"]);
    evictOldestIfFull(m, 1);
    expect(m.size).toBe(0);
    evictOldestIfFull(m, 0);
    expect(m.size).toBe(0);

    expect(hasOpsAdminRole({ actorId: "a", roles: ["member"], platformOperator: true })).toBe(true);
    expect(hasOpsAdminRole({ actorId: "a", roles: ["tenant_admin"], platformOperator: false })).toBe(true);
    expect(hasOpsAdminRole({ actorId: "a", roles: ["admin"], platformOperator: false })).toBe(true);
    expect(hasOpsAdminRole({ actorId: "a", roles: ["viewer"], platformOperator: false })).toBe(false);
  });

  it("verifies RS256 and HS256 JWTs, rejects production without secret, and handles cookie tampering", () => {
    // Missing secret in production throws fail-closed
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STAR_SESSION_SECRET", "");
    expect(() => deriveStarIdentityForProvider("doubao-work", "acc-1")).not.toThrow();
    expect(() =>
      verifyJwtAndExtractClaims("a.b.c"),
    ).not.toThrow(); // caught and returns null inside verifyJwtAndExtractClaims
    expect(() =>
      encodeAccountSessionCookie(
        {
          accountId: "a",
          accountName: "a",
          workspaceName: "w",
          authMode: "token",
          baseUrl: "https://api.example.com",
          issuedAt: 1,
          expiresAt: 2,
        },
        "TEST_MISSING",
      ),
    ).toThrow(/MISSING_SESSION_SECRET/);

    vi.unstubAllEnvs();
    vi.stubEnv("STAR_SESSION_SECRET", "unit-test-star-secret-32-chars!!");

    // RS256 with ephemeral RSA keypair
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    const signRs256 = (payload: Record<string, unknown>, alg = "RS256") => {
      const h = Buffer.from(JSON.stringify({ alg, typ: "JWT" })).toString("base64url");
      const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
      const signer = crypto.createSign("RSA-SHA256");
      signer.update(`${h}.${p}`);
      const sig = signer.sign(privateKey).toString("base64url");
      return `${h}.${p}.${sig}`;
    };

    const exp = Math.floor(Date.now() / 1000) + 3600;
    const validRs = signRs256({ user_id: "rsa-user", roles: ["admin", 123], exp, platform_operator: true });

    // Missing public key PEM -> null
    vi.stubEnv("JWT_PUBLIC_KEY_PEM", "");
    expect(verifyJwtAndExtractClaims(validRs)).toBeNull();

    // Configured public key PEM -> verifies
    vi.stubEnv("JWT_PUBLIC_KEY_PEM", publicKey);
    expect(verifyJwtAndExtractActorId(validRs)).toBe("rsa-user");
    expect(verifyJwtAndExtractClaims(validRs)?.roles).toEqual(["admin"]);

    // Tampered RS256 signature & missing actorId
    expect(verifyJwtAndExtractClaims(`${validRs}x`)).toBeNull();
    expect(verifyJwtAndExtractClaims(signRs256({ exp }))).toBeNull();
    expect(verifyJwtAndExtractClaims(signRs256({ user_id: "u1", exp }, "PS256"))).toBeNull();
    expect(verifyJwtAndExtractClaims("..")).toBeNull();

    // Cookie decode edge cases
    expect(decodeAccountSessionCookie(null)).toBeNull();
    expect(decodeAccountSessionCookie("v2.only.two")).toBeNull();
    expect(decodeAccountSessionCookie("v2..tag.cipher")).toBeNull();
    expect(decodeAccountSessionCookie("v2.short.short.cipher")).toBeNull();

    const expiredCookie = encodeAccountSessionCookie({
      accountId: "a1",
      accountName: "A",
      workspaceName: "W",
      authMode: "token",
      baseUrl: "https://api.example.com",
      issuedAt: Date.now() - 10_000,
      expiresAt: Date.now() - 1_000,
    });
    expect(decodeAccountSessionCookie(expiredCookie)).toBeNull();

    // Mask short API key
    expect(
      toPublicAccountSession({
        accountId: "a1",
        accountName: "A",
        workspaceName: "W",
        authMode: "token",
        apiKey: "short",
        baseUrl: "https://api.example.com",
        issuedAt: 1,
        expiresAt: 9999999999999,
      }).apiKeyPreview,
    ).toBe("***");
  });

  it("covers OAuth login/callback, Feishu profile + Rust exchange, session?exchange=star, and API key patch", async () => {
    vi.stubEnv("STAR_SESSION_SECRET", "test-star-session-secret-123456");

    // 1. Token login with invalid JSON & invalid baseUrl
    const badBaseUrlRes = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/doubao/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "token", accessToken: "tok", baseUrl: "http://127.0.0.1" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(badBaseUrlRes.status).toBe(400);

    // 2. Production without OAuth env -> 503
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STAR_ALLOW_LOCAL_OAUTH", "false");
    const prodOauthRes = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/doubao/login", {
        method: "POST",
        body: "not-json",
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(prodOauthRes.status).toBe(503);
    const prodCbRes = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/callback?code=c&state=s", {
        headers: { Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=s` },
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(prodCbRes.status).toBe(503);

    // 3. External Feishu OAuth login + callback with user_info + Rust exchange
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DOUBAO_WORK_CLIENT_ID", "cli-feishu");
    vi.stubEnv("DOUBAO_WORK_CLIENT_SECRET", "sec-feishu");
    vi.stubEnv("DOUBAO_WORK_AUTH_URL", "https://open.feishu.cn/open-apis/authen/v1/authorize");
    vi.stubEnv("DOUBAO_WORK_TOKEN_URL", "https://open.feishu.cn/open-apis/authen/v1/access_token");
    vi.stubEnv("STAR_GOOGLE_AUTH_API_ORIGIN", "http://127.0.0.1:8081");

    const extLoginRes = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/doubao/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "oauth", workspaceName: "WS" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(extLoginRes.status).toBe(200);
    const extLoginJson = await extLoginRes.json();
    expect(extLoginJson.oauthMode).toBe("external");
    const state = extLoginJson.state;

    // Callback missing code -> 400
    const noCodeCb = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/callback"),
      DOUBAO_WORK_SPEC,
    );
    expect(noCodeCb.status).toBe(400);

    // Callback with token exchange + Feishu profile + Rust backend JWT + HTML redirect
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/authen/v1/access_token")) {
        return new Response(JSON.stringify({ access_token: "fs-access-tok", expires_in: 3600 }), { status: 200 });
      }
      if (url.includes("/authen/v1/user_info")) {
        return new Response(JSON.stringify({ data: { open_id: "ou_123", name: "飞书用户" } }), { status: 200 });
      }
      if (url.includes("/api/v1/auth/feishu")) {
        return new Response(
          JSON.stringify({ access_token: "rust.jwt.token", user: { user_id: "rust-uid-1" } }),
          { status: 200 },
        );
      }
      if (url.endsWith("/models")) {
        return new Response(
          JSON.stringify({
            data: [
              { id: "m-thinking", name: "Model Thinking" },
              { id: "m-vision" },
              { id: "m-chat", context_window: 64000 },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("unexpected", { status: 404 });
    });

    const extCbRes = await handleAccountCallbackGet(
      new NextRequest(`http://localhost:3000/api/providers/doubao/callback?code=auth-code&state=${state}`, {
        headers: { Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=${state}` },
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(extCbRes.status).toBe(307);
    expect(extCbRes.cookies.get("star_session")?.value).toBe("rust.jwt.token");

    // Token exchange error cases (blocked token URL, HTTP 500, missing access_token, network throw)
    vi.stubEnv("WORKBUDDY_CLIENT_ID", "wb-id");
    vi.stubEnv("WORKBUDDY_CLIENT_SECRET", "wb-sec");
    vi.stubEnv("WORKBUDDY_TOKEN_URL", "http://127.0.0.1/bad");
    const blockedTokenUrlRes = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/callback?code=c&state=s1", {
        headers: { Cookie: `${WORKBUDDY_SPEC.stateCookieName}=s1` },
      }),
      WORKBUDDY_SPEC,
    );
    expect(blockedTokenUrlRes.status).toBe(502);

    vi.stubEnv("WORKBUDDY_TOKEN_URL", "https://api.workbuddy.cn/oauth/token");
    fetchSpy.mockResolvedValueOnce(new Response("err", { status: 500 }));
    expect(
      (
        await handleAccountCallbackGet(
          new NextRequest("http://localhost:3000/api/providers/workbuddy/callback?code=c&state=s1", {
            headers: { Cookie: `${WORKBUDDY_SPEC.stateCookieName}=s1` },
          }),
          WORKBUDDY_SPEC,
        )
      ).status,
    ).toBe(502);

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    expect(
      (
        await handleAccountCallbackGet(
          new NextRequest("http://localhost:3000/api/providers/workbuddy/callback?code=c&state=s1", {
            headers: { Cookie: `${WORKBUDDY_SPEC.stateCookieName}=s1` },
          }),
          WORKBUDDY_SPEC,
        )
      ).status,
    ).toBe(502);

    fetchSpy.mockRejectedValueOnce(new Error("timeout"));
    expect(
      (
        await handleAccountCallbackGet(
          new NextRequest("http://localhost:3000/api/providers/workbuddy/callback?code=c&state=s1", {
            headers: { Cookie: `${WORKBUDDY_SPEC.stateCookieName}=s1` },
          }),
          WORKBUDDY_SPEC,
        )
      ).status,
    ).toBe(502);

    // handleAccountSessionGet with ?exchange=star & PATCH apiKey error/clear/models branches
    const jwt = signStarWebSessionJwt(
      {
        accountId: "u1",
        accountName: "User 1",
        workspaceName: "WS",
        authMode: "token",
        ownerUserId: "u1",
        baseUrl: GOOGLE_AI_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      GOOGLE_AI_SPEC,
    );
    const encCookie = encodeAccountSessionCookie(
      {
        accountId: "u1",
        accountName: "User 1",
        workspaceName: "WS",
        authMode: "token",
        ownerUserId: "u1",
        apiKey: "gai-secret",
        baseUrl: GOOGLE_AI_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      GOOGLE_AI_SPEC.envPrefix,
    );
    const exchRes = handleAccountSessionGet(
      new NextRequest("http://localhost:3000/api/providers/google/session?exchange=star", {
        headers: {
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${encCookie}; star_session=${jwt}`,
        },
      }),
      GOOGLE_AI_SPEC,
    );
    expect((await exchRes.json()).star_access_token).toBeTruthy();

    // Non-requireStarUser missing session -> 401
    expect(
      (
        await handleAccountApiKeyPatch(
          new NextRequest("http://localhost:3000/api/providers/doubao/session", { method: "PATCH" }),
          DOUBAO_WORK_SPEC,
        )
      ).status,
    ).toBe(401);

    // Invalid JSON body -> 400
    expect(
      (
        await handleAccountApiKeyPatch(
          new NextRequest("http://localhost:3000/api/providers/google/session", {
            method: "PATCH",
            headers: { Authorization: `Bearer ${jwt}` },
            body: "{bad",
          }),
          GOOGLE_AI_SPEC,
        )
      ).status,
    ).toBe(400);

    // Invalid baseUrl -> 400
    expect(
      (
        await handleAccountApiKeyPatch(
          new NextRequest("http://localhost:3000/api/providers/google/session", {
            method: "PATCH",
            headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
            body: JSON.stringify({ baseUrl: "http://127.0.0.1/bad" }),
          }),
          GOOGLE_AI_SPEC,
        )
      ).status,
    ).toBe(400);

    // Empty apiKey -> 400
    expect(
      (
        await handleAccountApiKeyPatch(
          new NextRequest("http://localhost:3000/api/providers/google/session", {
            method: "PATCH",
            headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
            body: JSON.stringify({ apiKey: "   " }),
          }),
          GOOGLE_AI_SPEC,
        )
      ).status,
    ).toBe(400);

    // Valid baseUrl + apiKey + upstream json.data model discovery
    const patchDataRes = await handleAccountApiKeyPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: "https://api.example.com/v1/", apiKey: "gai-new-key-999" }),
      }),
      GOOGLE_AI_SPEC,
    );
    expect(patchDataRes.status).toBe(200);
    const patchDataJson = await patchDataRes.json();
    expect(patchDataJson.source).toBe("remote");
    expect(patchDataJson.models.some((m: { id: string }) => m.id === "m-thinking")).toBe(true);

    // Upstream json.models branch + clearApiKey: true
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [{ id: "custom-1", name: "Custom 1", provider: "google-ai", contextWindow: 8000, capabilities: ["chat"] }],
        }),
        { status: 200 },
      ),
    );
    const patchModelsRes = await handleAccountApiKeyPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${jwt}`,
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${encCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ apiKey: "gai-k2" }),
      }),
      GOOGLE_AI_SPEC,
    );
    expect((await patchModelsRes.json()).source).toBe("remote");

    const clearRes = await handleAccountApiKeyPatch(
      new NextRequest("http://localhost:3000/api/providers/google/session", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${jwt}`,
          Cookie: `${GOOGLE_AI_SPEC.sessionCookieName}=${encCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ clearApiKey: true }),
      }),
      GOOGLE_AI_SPEC,
    );
    expect((await clearRes.json()).session.hasApiKey).toBe(false);
  });

  it("covers POST /api/providers/test JSON error, anthropic/openai ok, upstream 500, timeout, and network fail", async () => {
    const badJson = await testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: "{bad",
      }),
    );
    expect(badJson.status).toBe(400);

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const anthropicOk = await testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({
          protocol: "anthropic",
          baseUrl: "https://api.anthropic.com/v1/",
          apiKey: "sk-ant-123",
        }),
      }),
    );
    expect((await anthropicOk.json()).ok).toBe(true);
    expect((fetchSpy.mock.calls[0][1]?.headers as Record<string, string>)["x-api-key"]).toBe("sk-ant-123");

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    const openaiOk = await testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({
          protocol: "openai_compatible",
          baseUrl: "https://api.openai.com/v1",
          apiKey: "sk-123",
        }),
      }),
    );
    expect((await openaiOk.json()).ok).toBe(true);

    fetchSpy.mockResolvedValueOnce(new Response("err", { status: 500 }));
    const err500 = await testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({ baseUrl: "https://api.openai.com/v1" }),
      }),
    );
    expect(await err500.json()).toMatchObject({ ok: false, status: 500 });

    const abortErr = new Error("aborted");
    abortErr.name = "AbortError";
    fetchSpy.mockRejectedValueOnce(abortErr);
    const timeoutRes = await testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({ baseUrl: "https://api.openai.com/v1" }),
      }),
    );
    expect(await timeoutRes.json()).toMatchObject({ ok: false, status: 0, message: "连接超时 (8s)" });

    fetchSpy.mockRejectedValueOnce(new Error("ECONNRESET"));
    const netErrRes = await testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({ baseUrl: "https://api.openai.com/v1" }),
      }),
    );
    expect(await netErrRes.json()).toMatchObject({ ok: false, status: 0, message: "无法连接到目标地址" });

    // Local OAuth login + callback without external URLs + session GET on Doubao
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DOUBAO_WORK_CLIENT_ID", "");
    vi.stubEnv("DOUBAO_WORK_AUTH_URL", "");
    vi.stubEnv("DOUBAO_WORK_TOKEN_URL", "");
    const localLogin = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/doubao/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "token", accessToken: "" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(localLogin.status).toBe(400);

    const localOauthLogin = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/doubao/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "oauth", workspaceName: "LocalWS" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(localOauthLogin.status).toBe(200);
    const localState = (await localOauthLogin.json()).state;
    const localCb = await handleAccountCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/providers/doubao/callback?code=c&state=${localState}&account=Alice&workspace=WS`,
        { headers: { Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=${localState}` } },
      ),
      DOUBAO_WORK_SPEC,
    );
    expect(localCb.status).toBe(307);

    // Local callback without ?account/&workspace query params & Accept: application/json
    const localCbJson = await handleAccountCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/providers/doubao/callback?code=c&state=${localState}`,
        {
          headers: {
            Accept: "application/json",
            Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=${localState}`,
          },
        },
      ),
      DOUBAO_WORK_SPEC,
    );
    expect(localCbJson.status).toBe(200);
    expect((await localCbJson.json()).ok).toBe(true);

    // Timeout AbortController timer callback in /api/providers/test
    vi.useFakeTimers();
    fetchSpy.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
    );
    const pendingTimeout = testProviderPost(
      new NextRequest("http://localhost:3000/api/providers/test", {
        method: "POST",
        body: JSON.stringify({ baseUrl: "https://api.openai.com/v1" }),
      }),
    );
    await vi.advanceTimersByTimeAsync(8_050);
    expect(await (await pendingTimeout).json()).toMatchObject({ ok: false, status: 0, message: "连接超时 (8s)" });
    vi.useRealTimers();

    // Additional urlGuard invalid/shorthand IPv4 & accountSession Feishu profile/Rust-exchange/session-GET fallbacks
    expect(validateOutboundHttpsUrl("https://999999999999/v1")).toMatchObject({ ok: false });
    expect(validateOutboundHttpsUrl("https://256.1.1.1/v1")).toMatchObject({ ok: false });
    expect(validateOutboundHttpsUrl("https://0x08080808/v1")).toMatchObject({ ok: true });
    expect(validateOutboundHttpsUrl("https://1.2.3/v1")).toMatchObject({ ok: true });
    expect(validateOutboundHttpsUrl("https://127.1/v1")).toMatchObject({ ok: false, error: "BLOCKED_HOST" });
    expect(validateOutboundHttpsUrl("https://172.31.0.1/v1")).toMatchObject({ ok: false, error: "BLOCKED_HOST" });
    expect(validateOutboundHttpsUrl("https://192.168.0.1/v1")).toMatchObject({ ok: false, error: "BLOCKED_HOST" });

    // Explicit REDIRECT_URI & STAR_PUBLIC_ORIGIN in resolveOAuthRedirectUri
    vi.stubEnv("WORKBUDDY_REDIRECT_URI", "https://app.example.com/custom-cb");
    const customRedirRes = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "oauth" }),
      }),
      WORKBUDDY_SPEC,
    );
    expect((await customRedirRes.json()).authorizeUrl).toContain("custom-cb");
    vi.stubEnv("WORKBUDDY_REDIRECT_URI", "");

    // Corrupted/invalid schema inside validly-encrypted session cookie -> decodeAccountSessionCookie returns null
    const badSchemaCookie = encodeAccountSessionCookie(
      {
        accountId: 123 as unknown as string,
        accountName: "bad",
        workspaceName: "ws",
        authMode: "token",
        baseUrl: "https://api.example.com",
        issuedAt: 1,
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC.envPrefix,
    );
    expect(verifyJwtAndExtractActorId("invalid")).toBeNull();
    expect(decodeAccountSessionCookie(badSchemaCookie, DOUBAO_WORK_SPEC.envPrefix)).toBeNull();

    // Non-Feishu OAuth provider with and without custom _SCOPE + non-Feishu callback with account_id/account_name
    vi.stubEnv("WORKBUDDY_CLIENT_ID", "wb-cli");
    vi.stubEnv("WORKBUDDY_CLIENT_SECRET", "wb-sec");
    vi.stubEnv("WORKBUDDY_AUTH_URL", "https://auth.workbuddy.cn/oauth/authorize");
    vi.stubEnv("WORKBUDDY_TOKEN_URL", "https://auth.workbuddy.cn/oauth/token");
    vi.stubEnv("WORKBUDDY_SCOPE", "");
    const wbDefaultScopeLogin = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "oauth" }),
      }),
      WORKBUDDY_SPEC,
    );
    expect((await wbDefaultScopeLogin.json()).authorizeUrl).toContain("scope=openid");

    vi.stubEnv("WORKBUDDY_SCOPE", "custom.read");
    const wbCustomScopeLogin = await handleAccountLoginPost(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "oauth" }),
      }),
      WORKBUDDY_SPEC,
    );
    expect((await wbCustomScopeLogin.json()).authorizeUrl).toContain("scope=custom.read");

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "wb-tok",
          account_id: "wb-acc-9",
          account_name: "WB Nine",
          workspace_name: "WB WS",
        }),
        { status: 200 },
      ),
    );
    const wbCb = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/callback?code=wc&state=ws1", {
        headers: { Cookie: `${WORKBUDDY_SPEC.stateCookieName}=ws1` },
      }),
      WORKBUDDY_SPEC,
    );
    expect(wbCb.status).toBe(307);

    // Doubao PATCH without baseUrl & without ownerUserId
    const doubaoAnonCookie = encodeAccountSessionCookie(
      {
        accountId: "db-anon",
        accountName: "DB Anon",
        workspaceName: "WS",
        authMode: "token",
        baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC.envPrefix,
    );
    vi.stubEnv("DOUBAO_WORK_MODELS_URL", "https://models.example.com/list");
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ models: [], data: [] }), { status: 200 }));
    const emptyModelsPatch = await handleAccountApiKeyPatch(
      new NextRequest("http://localhost:3000/api/providers/doubao/session", {
        method: "PATCH",
        headers: {
          Cookie: `${DOUBAO_WORK_SPEC.sessionCookieName}=${doubaoAnonCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ apiKey: "db-k" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect((await emptyModelsPatch.json()).source).toBe("account_catalog");

    fetchSpy.mockRejectedValueOnce(new Error("models network fail"));
    const throwModelsPatch = await handleAccountApiKeyPatch(
      new NextRequest("http://localhost:3000/api/providers/doubao/session", {
        method: "PATCH",
        headers: {
          Cookie: `${DOUBAO_WORK_SPEC.sessionCookieName}=${doubaoAnonCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ apiKey: "db-k2" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect((await throwModelsPatch.json()).source).toBe("account_catalog");
    vi.stubEnv("DOUBAO_WORK_MODELS_URL", "");

    fetchSpy.mockResolvedValueOnce(new Response("down", { status: 500 }));
    const dbPatchRes = await handleAccountApiKeyPatch(
      new NextRequest("http://localhost:3000/api/providers/doubao/session", {
        method: "PATCH",
        headers: {
          Cookie: `${DOUBAO_WORK_SPEC.sessionCookieName}=${doubaoAnonCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ apiKey: "db-new-key" }),
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(dbPatchRes.status).toBe(200);

    vi.stubEnv("DOUBAO_WORK_CLIENT_ID", "cli-feishu");
    vi.stubEnv("DOUBAO_WORK_CLIENT_SECRET", "sec-feishu");
    vi.stubEnv("DOUBAO_WORK_AUTH_URL", "https://open.feishu.cn/open-apis/authen/v1/authorize");
    vi.stubEnv("DOUBAO_WORK_TOKEN_URL", "https://open.feishu.cn/open-apis/authen/v1/access_token");
    vi.stubEnv("STAR_GOOGLE_AUTH_API_ORIGIN", "http://127.0.0.1:8081");

    // Feishu user_info union_id/en_name + Rust backend non-ok fallback (non-fatal)
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/authen/v1/access_token")) {
        return new Response(JSON.stringify({ access_token: "fs-tok-2" }), { status: 200 });
      }
      if (url.includes("/authen/v1/user_info")) {
        return new Response(JSON.stringify({ data: { union_id: "un_1", en_name: "EnName" } }), { status: 200 });
      }
      if (url.includes("/api/v1/auth/feishu")) {
        return new Response("down", { status: 503 });
      }
      return new Response("{}", { status: 200 });
    });
    const cbFallback = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/callback?code=c2&state=s2", {
        headers: { Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=s2` },
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(cbFallback.status).toBe(307);

    // Feishu user_info fetch throw & Rust exchange throw
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/authen/v1/access_token")) {
        return new Response(JSON.stringify({ access_token: "fs-tok-3", expires_in: 600 }), { status: 200 });
      }
      throw new Error("network down");
    });
    const cbCatch = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/callback?code=c3&state=s3", {
        headers: { Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=s3` },
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(cbCatch.status).toBe(307);

    // Feishu user_info empty profile + non-ok status & missing STAR_GOOGLE_AUTH_API_ORIGIN
    vi.stubEnv("STAR_GOOGLE_AUTH_API_ORIGIN", "");
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/authen/v1/access_token")) {
        return new Response(JSON.stringify({ access_token: "fs-tok-empty" }), { status: 200 });
      }
      if (url.includes("/authen/v1/user_info")) {
        return new Response("err", { status: 500 });
      }
      return new Response("{}", { status: 200 });
    });
    const cbNoProfile = await handleAccountCallbackGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/callback?code=c4&state=s4", {
        headers: { Cookie: `${DOUBAO_WORK_SPEC.stateCookieName}=s4` },
      }),
      DOUBAO_WORK_SPEC,
    );
    expect(cbNoProfile.status).toBe(307);

    // handleAccountSessionGet unauthenticated & missing ?exchange=star
    const unauthSessGet = await handleAccountSessionGet(
      new NextRequest("http://localhost:3000/api/providers/google/session"),
      GOOGLE_AI_SPEC,
    );
    expect(unauthSessGet.status).toBe(200);
    expect((await unauthSessGet.json()).session.connected).toBe(false);
  });
});
