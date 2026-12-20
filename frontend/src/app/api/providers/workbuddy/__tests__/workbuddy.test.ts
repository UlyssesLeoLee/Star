import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { WORKBUDDY_SPEC } from "../../_shared/accountSession";
import { POST as loginPost } from "../login/route";
import { GET as callbackGet } from "../callback/route";
import { GET as sessionGet, DELETE as sessionDelete } from "../session/route";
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
});
