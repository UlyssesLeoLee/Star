import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  decodeAccountSessionCookie,
  encodeAccountSessionCookie,
  signStarWebSessionJwt,
  toPublicAccountSession,
} from "../../_shared/accountSession";

const DOUBAO_SESSION_COOKIE = DOUBAO_WORK_SPEC.sessionCookieName;
const DOUBAO_STATE_COOKIE = DOUBAO_WORK_SPEC.stateCookieName;
import { POST as loginPost } from "../login/route";
import { GET as callbackGet } from "../callback/route";
import { GET as sessionGet, PATCH as sessionPatch, DELETE as sessionDelete } from "../session/route";
import { GET as modelsGet } from "../models/route";

describe("Doubao Work auth & models API routes", () => {
  it("encodes, verifies, and redacts Doubao session cookies", () => {
    const now = Date.now();
    const token = encodeAccountSessionCookie({
      accountId: "dbw_test",
      accountName: "Test User",
      workspaceName: "Test WS",
      authMode: "token",
      accessToken: "secret-token-should-not-leak",
      baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
      issuedAt: now,
      expiresAt: now + 60_000,
    }, DOUBAO_WORK_SPEC.envPrefix);

    const decoded = decodeAccountSessionCookie(token, DOUBAO_WORK_SPEC.envPrefix);
    expect(decoded?.accountName).toBe("Test User");
    expect(decoded?.accessToken).toBe("secret-token-should-not-leak");

    const pub = toPublicAccountSession(decoded);
    expect(pub.connected).toBe(true);
    expect(pub.hasToken).toBe(true);
    expect("accessToken" in pub).toBe(false);

    // Tampered signature must fail
    const [payload] = token.split(".");
    expect(decodeAccountSessionCookie(`${payload}.tampered`, DOUBAO_WORK_SPEC.envPrefix)).toBeNull();
  });

  it("supports token login and returns 400 when token is missing", async () => {
    const badReq = new NextRequest("http://localhost:3000/api/providers/doubao/login", {
      method: "POST",
      body: JSON.stringify({ mode: "token", accessToken: "" }),
      headers: { "Content-Type": "application/json" },
    });
    const badRes = await loginPost(badReq);
    expect(badRes.status).toBe(400);

    const okReq = new NextRequest("http://localhost:3000/api/providers/doubao/login", {
      method: "POST",
      body: JSON.stringify({
        mode: "token",
        accountName: "研发账号",
        workspaceName: "Star研发",
        accessToken: "ark-secret-123456",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const okRes = await loginPost(okReq);
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.session.connected).toBe(true);
    expect(body.session.accountName).toBe("研发账号");
    expect(body.models.length).toBeGreaterThan(0);
    const cookieVal = okRes.cookies.get(DOUBAO_SESSION_COOKIE)?.value;
    expect(cookieVal).toBeTruthy();
  });

  it("completes OAuth login + callback + models fetch + logout lifecycle", async () => {
    const loginReq = new NextRequest("http://localhost:3000/api/providers/doubao/login", {
      method: "POST",
      body: JSON.stringify({ mode: "oauth", accountName: "Ulysses" }),
      headers: { "Content-Type": "application/json" },
    });
    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    const stateCookie = loginRes.cookies.get(DOUBAO_STATE_COOKIE)?.value;
    expect(stateCookie).toBe(loginData.state);

    // Mismatched state should fail
    const badCb = new NextRequest(
      `http://localhost:3000/api/providers/doubao/callback?code=abc&state=wrong`,
      {
        headers: {
          Accept: "application/json",
          Cookie: `${DOUBAO_STATE_COOKIE}=${stateCookie}`,
        },
      },
    );
    const badCbRes = await callbackGet(badCb);
    expect(badCbRes.status).toBe(400);

    // Valid callback sets session cookie
    const cbReq = new NextRequest(loginData.authorizeUrl, {
      headers: {
        Accept: "application/json",
        Cookie: `${DOUBAO_STATE_COOKIE}=${stateCookie}`,
      },
    });
    const cbRes = await callbackGet(cbReq);
    expect(cbRes.status).toBe(200);
    const sessionCookie = cbRes.cookies.get(DOUBAO_SESSION_COOKIE)?.value;
    expect(sessionCookie).toBeTruthy();

    // Unauthenticated models call returns 401
    const unauthModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/models"),
    );
    expect(unauthModels.status).toBe(401);

    // Authenticated models call returns Doubao Work models
    const authModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/models", {
        headers: { Cookie: `${DOUBAO_SESSION_COOKIE}=${sessionCookie}` },
      }),
    );
    expect(authModels.status).toBe(200);
    const modelsJson = await authModels.json();
    expect(modelsJson.models.some((m: { id: string }) => m.id === "doubao-seed-1.6")).toBe(true);

    // Session GET reflects connected state
    const sessRes = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/session", {
        headers: { Cookie: `${DOUBAO_SESSION_COOKIE}=${sessionCookie}` },
      }),
    );
    const sessJson = await sessRes.json();
    expect(sessJson.session.connected).toBe(true);
    expect(sessJson.session.accountName).toBe("Ulysses");

    // Logout clears session cookie
    const delRes = await sessionDelete();
    const delJson = await delRes.json();
    expect(delJson.session.connected).toBe(false);
  });

  it("encrypts personal API key with AES-256-GCM and strictly isolates sessions across users", async () => {
    const jwtFor = (userId: string) =>
      signStarWebSessionJwt(
        {
          accountId: userId,
          accountName: userId,
          workspaceName: "test",
          authMode: "token",
          ownerUserId: userId,
          baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
          issuedAt: Date.now(),
          expiresAt: Date.now() + 60_000,
        },
        DOUBAO_WORK_SPEC,
      );
    const userAJwt = jwtFor("user-alice-001");
    const userBJwt = jwtFor("user-bob-002");

    // Alice logs in and saves her personal Ark API key
    const loginRes = await loginPost(
      new NextRequest("http://localhost:3000/api/providers/doubao/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userAJwt}`,
        },
        body: JSON.stringify({
          mode: "token",
          accountName: "Alice Doubao",
          accessToken: "ark-alice-initial-key-999",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const cookieA = loginRes.cookies.get(DOUBAO_SESSION_COOKIE)?.value ?? "";
    expect(cookieA.startsWith("v2.")).toBe(true);
    // Ciphertext must NEVER contain plaintext secret
    expect(cookieA).not.toContain("ark-alice-initial-key-999");

    // Alice updates her personal API key via PATCH /session
    const patchRes = await sessionPatch(
      new NextRequest("http://localhost:3000/api/providers/doubao/session", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: `${DOUBAO_SESSION_COOKIE}=${cookieA}`,
          Authorization: `Bearer ${userAJwt}`,
        },
        body: JSON.stringify({ apiKey: "ark-alice-rotated-secret-777" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.session.hasApiKey).toBe(true);
    expect(patchJson.session.apiKeyPreview).toBe("ark***777");
    expect(patchJson.session.ownerBound).toBe(true);
    expect(patchJson.session.encryptedStorage).toBe("aes-256-gcm");
    expect(JSON.stringify(patchJson)).not.toContain("ark-alice-rotated-secret-777");

    const updatedCookieA = patchRes.cookies.get(DOUBAO_SESSION_COOKIE)?.value ?? "";
    expect(updatedCookieA.startsWith("v2.")).toBe(true);
    expect(updatedCookieA).not.toContain("ark-alice-rotated-secret-777");

    // Bob presenting Alice's cookie MUST be strictly isolated (disconnected / 401)
    const bobSession = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/session", {
        headers: {
          Cookie: `${DOUBAO_SESSION_COOKIE}=${updatedCookieA}`,
          Authorization: `Bearer ${userBJwt}`,
        },
      }),
    );
    const bobSessionJson = await bobSession.json();
    expect(bobSessionJson.session.connected).toBe(false);
    expect(bobSessionJson.session.hasApiKey).toBe(false);

    const bobModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/doubao/models", {
        headers: {
          Cookie: `${DOUBAO_SESSION_COOKIE}=${updatedCookieA}`,
          Authorization: `Bearer ${userBJwt}`,
        },
      }),
    );
    expect(bobModels.status).toBe(401);
  });
});
