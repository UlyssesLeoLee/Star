import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { WORKBUDDY_SPEC, signStarWebSessionJwt } from "../../_shared/accountSession";
import { POST as loginPost } from "../login/route";
import { GET as callbackGet } from "../callback/route";
import { GET as sessionGet, PATCH as sessionPatch, DELETE as sessionDelete } from "../session/route";
import { GET as modelsGet } from "../models/route";

describe("WorkBuddy auth & models API routes", () => {
  it("supports token login and returns 400 when token is missing", async () => {
    const badReq = new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
      method: "POST",
      body: JSON.stringify({ mode: "token", accessToken: "" }),
      headers: { "Content-Type": "application/json" },
    });
    const badRes = await loginPost(badReq);
    expect(badRes.status).toBe(400);

    const okReq = new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
      method: "POST",
      body: JSON.stringify({
        mode: "token",
        accountName: "WorkBuddy研发",
        workspaceName: "Star团队",
        accessToken: "wb-secret-123456",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const okRes = await loginPost(okReq);
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.session.connected).toBe(true);
    expect(body.session.accountName).toBe("WorkBuddy研发");
    expect(body.models.some((m: { id: string }) => m.id === "workbuddy-pro")).toBe(true);
    const cookieVal = okRes.cookies.get(WORKBUDDY_SPEC.sessionCookieName)?.value;
    expect(cookieVal).toBeTruthy();
  });

  it("completes OAuth login + callback + models fetch + logout lifecycle", async () => {
    const loginReq = new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
      method: "POST",
      body: JSON.stringify({ mode: "oauth", accountName: "Ulysses" }),
      headers: { "Content-Type": "application/json" },
    });
    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    const stateCookie = loginRes.cookies.get(WORKBUDDY_SPEC.stateCookieName)?.value;
    expect(stateCookie).toBe(loginData.state);

    const cbReq = new NextRequest(loginData.authorizeUrl, {
      headers: {
        Accept: "application/json",
        Cookie: `${WORKBUDDY_SPEC.stateCookieName}=${stateCookie}`,
      },
    });
    const cbRes = await callbackGet(cbReq);
    expect(cbRes.status).toBe(200);
    const sessionCookie = cbRes.cookies.get(WORKBUDDY_SPEC.sessionCookieName)?.value;
    expect(sessionCookie).toBeTruthy();

    const unauthModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/models"),
    );
    expect(unauthModels.status).toBe(401);

    const authModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/models", {
        headers: { Cookie: `${WORKBUDDY_SPEC.sessionCookieName}=${sessionCookie}` },
      }),
    );
    expect(authModels.status).toBe(200);
    const modelsJson = await authModels.json();
    expect(modelsJson.models.some((m: { id: string }) => m.id === "workbuddy-coder")).toBe(true);

    const sessRes = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/session", {
        headers: { Cookie: `${WORKBUDDY_SPEC.sessionCookieName}=${sessionCookie}` },
      }),
    );
    const sessJson = await sessRes.json();
    expect(sessJson.session.connected).toBe(true);
    expect(sessJson.session.accountName).toBe("Ulysses");

    const delRes = await sessionDelete();
    const delJson = await delRes.json();
    expect(delJson.session.connected).toBe(false);
  });

  it("encrypts WorkBuddy personal API key with AES-256-GCM and enforces cross-user isolation", async () => {
    const jwtFor = (userId: string) =>
      signStarWebSessionJwt(
        {
          accountId: userId,
          accountName: userId,
          workspaceName: "test",
          authMode: "token",
          ownerUserId: userId,
          baseUrl: WORKBUDDY_SPEC.defaultBaseUrl,
          issuedAt: Date.now(),
          expiresAt: Date.now() + 60_000,
        },
        WORKBUDDY_SPEC,
      );
    const aliceJwt = jwtFor("wb-alice-001");
    const bobJwt = jwtFor("wb-bob-002");

    const loginRes = await loginPost(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${aliceJwt}`,
        },
        body: JSON.stringify({
          mode: "token",
          accountName: "Alice WorkBuddy",
          accessToken: "wb-alice-secret-111",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const cookieA = loginRes.cookies.get(WORKBUDDY_SPEC.sessionCookieName)?.value ?? "";
    expect(cookieA.startsWith("v2.")).toBe(true);
    expect(cookieA).not.toContain("wb-alice-secret-111");

    const patchRes = await sessionPatch(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/session", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: `${WORKBUDDY_SPEC.sessionCookieName}=${cookieA}`,
          Authorization: `Bearer ${aliceJwt}`,
        },
        body: JSON.stringify({ apiKey: "wb-alice-rotated-key-555" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.session.hasApiKey).toBe(true);
    expect(patchJson.session.apiKeyPreview).toBe("wb-***555");
    expect(patchJson.session.ownerBound).toBe(true);
    expect(JSON.stringify(patchJson)).not.toContain("wb-alice-rotated-key-555");

    const updatedCookieA = patchRes.cookies.get(WORKBUDDY_SPEC.sessionCookieName)?.value ?? "";

    // Bob MUST NOT be able to view or use Alice's WorkBuddy session or key
    const bobSess = await sessionGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/session", {
        headers: {
          Cookie: `${WORKBUDDY_SPEC.sessionCookieName}=${updatedCookieA}`,
          Authorization: `Bearer ${bobJwt}`,
        },
      }),
    );
    expect((await bobSess.json()).session.connected).toBe(false);

    const bobModels = await modelsGet(
      new NextRequest("http://localhost:3000/api/providers/workbuddy/models", {
        headers: {
          Cookie: `${WORKBUDDY_SPEC.sessionCookieName}=${updatedCookieA}`,
          Authorization: `Bearer ${bobJwt}`,
        },
      }),
    );
    expect(bobModels.status).toBe(401);
  });
});
