/*
@cypher schema=1 source_sha256=fc337b14076d9449860df716007b9874356940f290eb8422033aff7196dfc951
MERGE (self:File {path:"frontend/src/lib/auth.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/auth.test.ts::auth",kind:"suite"})
MERGE (auth:File {path:"frontend/src/lib/auth.ts"})
MERGE (proxy:File {path:"frontend/src/proxy.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(auth)
MERGE (self)-[:IMPORTS]->(proxy)
MERGE (suite)-[:TESTS]->(auth)
MERGE (suite)-[:TESTS]->(proxy)
@endcypher
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { clearSession, decodeJwtPayload, getSession, SESSION_EXP_COOKIE, setSessionToken } from "./auth";
import { proxy } from "../proxy";

function makeJwt(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(
    JSON.stringify({
      sub: "usr-1",
      iss: "star",
      aud: "star-web",
      exp: expSeconds,
      iat: expSeconds - 3600,
      tenant_id: "ten-1",
      user_id: "usr-1",
      roles: ["member"],
      scope: "read write",
    }),
  );
  return `${header}.${payload}.sig`;
}

describe("auth auto-login retention & proxy gate", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
  });

  it("honors autoLogin retentionDays and invalidates once expired", () => {
    const t0 = 1_700_000_000_000;
    const jwt = makeJwt(Math.floor((t0 + 30 * 86_400_000) / 1000));
    setSessionToken(jwt, { autoLogin: true, retentionDays: 7, nowMs: t0 });

    // Within 7 days -> valid
    expect(getSession(t0 + 6 * 86_400_000)).not.toBeNull();
    // Past 7 days -> expired & cleared
    expect(getSession(t0 + 8 * 86_400_000)).toBeNull();
  });

  it("requires tab session when autoLogin is unchecked", () => {
    const t0 = 1_700_000_000_000;
    const jwt = makeJwt(Math.floor((t0 + 86_400_000) / 1000));
    setSessionToken(jwt, { autoLogin: false, nowMs: t0 });
    expect(getSession(t0 + 1000)).not.toBeNull();

    // Simulate browser/tab close wiping sessionStorage
    window.sessionStorage.clear();
    expect(getSession(t0 + 2000)).toBeNull();
  });

  it("redirects unauthenticated or expired requests to /login in proxy", async () => {
    const reqRoot = new NextRequest("https://star-ca.vercel.app/");
    const resRoot = await proxy(reqRoot);
    expect(resRoot.status).toBe(307);
    expect(resRoot.headers.get("location")).toBe("https://star-ca.vercel.app/login");

    const reqInbox = new NextRequest("https://star-ca.vercel.app/inbox");
    const resInbox = await proxy(reqInbox);
    expect(resInbox.status).toBe(307);
    expect(resInbox.headers.get("location")).toBe(
      "https://star-ca.vercel.app/login?next=%2Finbox",
    );

    const expiredReq = new NextRequest("https://star-ca.vercel.app/inbox", {
      headers: { cookie: `${SESSION_EXP_COOKIE}=${Date.now() - 5000}` },
    });
    const expiredRes = await proxy(expiredReq);
    expect(expiredRes.status).toBe(307);
    expect(expiredRes.headers.get("location")).toContain("reason=expired");

    const validReq = new NextRequest("https://star-ca.vercel.app/", {
      headers: { cookie: `${SESSION_EXP_COOKIE}=${Date.now() + 60_000}` },
    });
    const validRes = await proxy(validReq);
    expect(validRes.status).toBe(307);
    expect(validRes.headers.get("location")).toBe("https://star-ca.vercel.app/inbox");

    const scriptReq = new NextRequest("https://star-ca.vercel.app/scripts/install-local-backend.ps1");
    const scriptRes = await proxy(scriptReq);
    expect(scriptRes.status).toBe(200);
    expect(scriptRes.headers.get("location")).toBeNull();
  });

  it("rejects non-finite or non-numeric JWT exp and fails closed if sessionStorage throws", () => {
    const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const badExpPayload = btoa(JSON.stringify({ sub: "usr-1", exp: "not-a-number" }));
    const zeroExpPayload = btoa(JSON.stringify({ sub: "usr-1", exp: 0 }));
    expect(decodeJwtPayload(`${header}.${badExpPayload}.sig`)).toBeNull();
    expect(decodeJwtPayload(`${header}.${zeroExpPayload}.sig`)).toBeNull();

    const t0 = 1_700_000_000_000;
    const jwt = makeJwt(Math.floor((t0 + 86_400_000) / 1000));
    setSessionToken(jwt, { autoLogin: false, nowMs: t0 });

    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) {
      if (this === window.sessionStorage && key === "star_tab_session_v1") {
        throw new Error("storage blocked");
      }
      return key === "star_access_token_v1" ? jwt : null;
    });
    try {
      expect(getSession(t0 + 1000)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
