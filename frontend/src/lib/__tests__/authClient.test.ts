import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authApi,
  clearSession,
  decodeJwtPayload,
  getAutoLoginConfig,
  getSession,
  getSessionExpiryMs,
  hasAdminSessionRole,
  setSessionToken,
  subscribeToAuthSessionChanges,
} from "../auth";

function makeJwt(
  overrides: Record<string, unknown> = {},
  expSeconds = Math.floor((Date.now() + 3600_000) / 1000),
): string {
  const b64u = (v: unknown) => {
    const json = JSON.stringify(v);
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  };
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "usr-1",
    iss: "star",
    aud: "star-web",
    exp: expSeconds,
    iat: expSeconds - 3600,
    tenant_id: "ten-1",
    user_id: "usr-1",
    roles: ["member"],
    scope: "read write",
    ...overrides,
  });
  return `${header}.${payload}.sig`;
}

describe("auth client session & API wrapper coverage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("decodes UTF-8 payloads and rejects malformed JWTs", () => {
    expect(decodeJwtPayload("only.two")).toBeNull();
    expect(decodeJwtPayload("a.%%%invalid%%%.c")).toBeNull();

    const header = btoa(JSON.stringify({ alg: "HS256" }));
    expect(decodeJwtPayload(`${header}.${btoa("null")}.sig`)).toBeNull();
    expect(decodeJwtPayload(`${header}.${btoa(JSON.stringify({ exp: -1 }))}.sig`)).toBeNull();

    const utf8Jwt = makeJwt({ email: "测试用户@star.local", platform_operator: true });
    const decoded = decodeJwtPayload(utf8Jwt);
    expect(decoded?.email).toBe("测试用户@star.local");
    expect(decoded?.platform_operator).toBe(true);
  });

  it("manages auto-login config, expiry, retention clamping, and session subscriptions", () => {
    expect(getAutoLoginConfig()).toBeNull();
    window.localStorage.setItem("star.auth.auto_login", "{bad");
    expect(getAutoLoginConfig()).toBeNull();
    window.localStorage.setItem("star.auth.auto_login", JSON.stringify({ enabled: "yes" }));
    expect(getAutoLoginConfig()).toBeNull();

    expect(setSessionToken("invalid.token")).toBeNull();

    const listener = vi.fn();
    const unsub = subscribeToAuthSessionChanges(listener);

    const t0 = 1_700_000_000_000;
    const jwt = makeJwt({ platform_operator: true }, Math.floor((t0 + 60 * 86_400_000) / 1000));
    const sess = setSessionToken(jwt, { autoLogin: true, retentionDays: 99, nowMs: t0 });
    expect(sess).not.toBeNull();
    expect(sess?.isAdmin).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // Clamped to 30 days max
    const cfg = getAutoLoginConfig();
    expect(cfg?.retentionDays).toBe(30);
    expect(getSessionExpiryMs(sess!)).toBe(t0 + 30 * 86_400_000);

    // Non-autoLogin expiry falls back to jwtExpMs
    const shortSess = setSessionToken(jwt, { autoLogin: false, nowMs: t0 });
    expect(getAutoLoginConfig()).toBeNull();
    expect(getSessionExpiryMs(shortSess!)).toBe(shortSess!.payload.exp * 1000);

    // Expired JWT clears session
    const expiredJwt = makeJwt({}, Math.floor((t0 - 10_000) / 1000));
    setSessionToken(expiredJwt, { autoLogin: false, nowMs: t0 - 20_000 });
    expect(getSession(t0)).toBeNull();

    // StorageEvent triggers subscription on star.access_token or null, ignores others
    window.dispatchEvent(
      new StorageEvent("storage", { key: "star.access_token", storageArea: window.localStorage }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: null, storageArea: window.localStorage }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: "other", storageArea: window.localStorage }),
    );
    expect(listener).toHaveBeenCalledTimes(6); // set x3 + expired clear + 2 storage events

    clearSession();
    // Calling clearSession when already cleared does not dispatch again
    const countBefore = listener.mock.calls.length;
    clearSession();
    expect(listener.mock.calls.length).toBe(countBefore);

    unsub();
  });

  it("handles sessionStorage errors in setSessionToken and evaluates admin roles", () => {
    expect(hasAdminSessionRole(null)).toBe(false);
    const t0 = 1_700_000_000_000;
    const exp = Math.floor((t0 + 86_400_000) / 1000);

    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (this === window.sessionStorage) throw new Error("quota");
      return Storage.prototype.setItem.wrappedMethod
        ? Storage.prototype.setItem.wrappedMethod.call(this, k, v)
        : undefined;
    });
    setSpy.mockRestore();

    const origSet = window.sessionStorage.setItem.bind(window.sessionStorage);
    const sessSpy = vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const remSpy = vi.spyOn(window.sessionStorage, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(setSessionToken(makeJwt({}, exp), { autoLogin: true, nowMs: t0 })).not.toBeNull();
    expect(setSessionToken(makeJwt({}, exp), { autoLogin: false, nowMs: t0 })).not.toBeNull();
    expect(() => clearSession()).not.toThrow();
    sessSpy.mockRestore();
    remSpy.mockRestore();
    void origSet;

    const opSess = setSessionToken(makeJwt({ platform_operator: true, roles: ["member"] }, exp), { autoLogin: true, nowMs: t0 });
    expect(hasAdminSessionRole(opSess)).toBe(true);

    const adminSess = setSessionToken(makeJwt({ roles: ["TENANT_ADMIN"] }, exp), { autoLogin: true, nowMs: t0 });
    expect(hasAdminSessionRole(adminSess)).toBe(true);

    const ownerSess = setSessionToken(makeJwt({ roles: ["owner"] }, exp), { autoLogin: true, nowMs: t0 });
    expect(hasAdminSessionRole(ownerSess)).toBe(true);

    const memberSess = setSessionToken(makeJwt({ roles: ["member"] }, exp), { autoLogin: true, nowMs: t0 });
    expect(hasAdminSessionRole(memberSess)).toBe(false);
  });

  it("executes all authApi methods with Bearer auth, 401 session clearing, and error parsing", async () => {
    const jwt = makeJwt({ roles: ["owner"] }, Math.floor(Date.now() / 1000) + 3600);
    setSessionToken(jwt, { autoLogin: true });

    // Google login success, JSON error, non-JSON error, network error
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: jwt, token_type: "Bearer", expires_in: 3600, user: {} }), { status: 200 }),
    );
    expect((await authApi.loginWithGoogleIdToken("id-tok")).status).toBe(200);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "BAD_GOOGLE_TOKEN" }), { status: 401 }));
    expect(await authApi.loginWithGoogleIdToken("bad")).toEqual({ status: 401, body: null, error: "BAD_GOOGLE_TOKEN" });

    fetchMock.mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));
    expect(await authApi.loginWithGoogleIdToken("bad")).toEqual({ status: 502, body: null, error: "HTTP_502" });

    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await authApi.loginWithGoogleIdToken("bad")).toEqual({ status: 0, body: null, error: "NETWORK_UNREACHABLE" });

    // All GET/POST/PATCH/DELETE happy paths
    const okJson = (data: unknown = { ok: true }) => new Response(JSON.stringify(data), { status: 200 });
    for (const fn of [
      () => authApi.me(),
      () => authApi.adminStatus(),
      () => authApi.tenants(),
      () => authApi.tenantMembers(),
      () => authApi.createTeamTenant("Acme", "idem-1"),
      () => authApi.selectTenant("ten-1"),
      () => authApi.renameTenant("Acme 2"),
      () => authApi.transferOwnership("mem-2"),
      () => authApi.updateTenantStatus("active"),
      () => authApi.updateAccountProfile("Alice"),
      () => authApi.deactivateAccount(),
      () => authApi.updateMembershipRole("mem-1", "admin"),
      () => authApi.invitations(),
      () => authApi.createInvitation("a@b.com", "member"),
      () => authApi.previewInvitation("inv-tok"),
      () => authApi.acceptInvitation("inv-tok", "id-tok"),
      () => authApi.revokeInvitation("inv-1"),
      () => authApi.revokeMembership("mem-1"),
    ]) {
      fetchMock.mockResolvedValueOnce(okJson());
      const res = await fn();
      expect(res.status).toBe(200);
    }

    // logout also clears provider cookies
    fetchMock.mockResolvedValue(okJson());
    const logoutRes = await authApi.logout();
    expect(logoutRes.status).toBe(200);
    expect(fetchMock.mock.calls.some((c) => c[0] === "/api/providers/doubao/session")).toBe(true);
    expect(fetchMock.mock.calls.some((c) => c[0] === "/api/providers/workbuddy/session")).toBe(true);
    expect(fetchMock.mock.calls.some((c) => c[0] === "/api/providers/google/session")).toBe(true);

    // 401 clears session on GET/POST/PATCH/DELETE + non-JSON error body + network error
    fetchMock.mockReset();
    setSessionToken(jwt, { autoLogin: true });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "EXPIRED" }), { status: 401 }));
    expect(await authApi.me()).toEqual({ status: 401, body: null, error: "EXPIRED" });
    expect(getSession()).toBeNull();

    setSessionToken(jwt, { autoLogin: true });
    fetchMock.mockResolvedValueOnce(new Response("unauth", { status: 401 }));
    expect(await authApi.selectTenant("t")).toEqual({ status: 401, body: null, error: "HTTP_401" });
    expect(getSession()).toBeNull();

    setSessionToken(jwt, { autoLogin: true });
    fetchMock.mockResolvedValueOnce(new Response("unauth", { status: 401 }));
    expect(await authApi.renameTenant("n")).toEqual({ status: 401, body: null, error: "HTTP_401" });
    expect(getSession()).toBeNull();

    setSessionToken(jwt, { autoLogin: true });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 }));
    expect(await authApi.revokeInvitation("id 1")).toEqual({ status: 403, error: "FORBIDDEN" });
    expect(getSession()).not.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response("unauth", { status: 401 }));
    expect(await authApi.revokeMembership("id 1")).toEqual({ status: 401, error: "HTTP_401" });
    expect(getSession()).toBeNull();

    // Network errors for GET/POST/PATCH/DELETE & unauthenticated + JSON without .error fallbacks
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await authApi.me()).toEqual({ status: 0, body: null, error: "NETWORK_UNREACHABLE" });
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await authApi.selectTenant("t")).toEqual({ status: 0, body: null, error: "NETWORK_UNREACHABLE" });
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await authApi.renameTenant("n")).toEqual({ status: 0, body: null, error: "NETWORK_UNREACHABLE" });
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await authApi.revokeInvitation("i")).toEqual({ status: 0, error: "NETWORK_UNREACHABLE" });
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await authApi.revokeMembership("m")).toEqual({ status: 0, error: "NETWORK_UNREACHABLE" });

    clearSession();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "no code" }), { status: 500 }));
    expect(await authApi.me()).toEqual({ status: 500, body: null, error: "HTTP_500" });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "no code" }), { status: 500 }));
    expect(await authApi.selectTenant("t")).toEqual({ status: 500, body: null, error: "HTTP_500" });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "no code" }), { status: 500 }));
    expect(await authApi.renameTenant("n")).toEqual({ status: 500, body: null, error: "HTTP_500" });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "no code" }), { status: 500 }));
    expect(await authApi.revokeInvitation("i")).toEqual({ status: 500, error: "HTTP_500" });

    // Auto-login config expiration clears session cleanly
    const t0 = 1_700_000_000_000;
    const futureJwt = makeJwt({}, Math.floor((t0 + 20 * 86_400_000) / 1000));
    setSessionToken(futureJwt, { autoLogin: true, retentionDays: 7, nowMs: t0 });
    expect(getSession(t0 + 8 * 86_400_000)).toBeNull();

    // SSR window/document undefined branches
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    expect(getAutoLoginConfig()).toBeNull();
    expect(getSession()).toBeNull();
    expect(() => clearSession()).not.toThrow();
    expect(() => subscribeToAuthSessionChanges(vi.fn())()).not.toThrow();
  });
});
