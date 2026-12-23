import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasValidSessionExp, isPublicAuthPath, SESSION_EXP_COOKIE } from "../authCookie";
import {
  DEFAULT_LOCAL_BACKEND_ORIGIN,
  buildInstallPathFromDrive,
  getBackendTarget,
  normalizeBackendOrigin,
  normalizeInstallPath,
  probeBackendHealth,
  resolveBackendUrl,
  setBackendTarget,
  subscribeToBackendTargetChanges,
} from "../backendTarget";
import {
  PROJECTS_DEFAULT_TAB_COOKIE,
  VALID_PROJECTS_TABS,
  isValidProjectsTab,
  resolveInitialTab,
  writeProjectsDefaultTabCookie,
} from "../cookies";

describe("authCookie helpers", () => {
  it("validates public auth path prefixes strictly", () => {
    expect(SESSION_EXP_COOKIE).toBe("star_auth_exp");
    expect(isPublicAuthPath(null)).toBe(false);
    expect(isPublicAuthPath(undefined)).toBe(false);
    expect(isPublicAuthPath("")).toBe(false);
    expect(isPublicAuthPath("/login")).toBe(true);
    expect(isPublicAuthPath("/login/callback")).toBe(true);
    expect(isPublicAuthPath("/invitations/accept")).toBe(true);
    expect(isPublicAuthPath("/offline")).toBe(true);
    expect(isPublicAuthPath("/login-phish")).toBe(false);
    expect(isPublicAuthPath("/inbox")).toBe(false);
  });

  it("checks finite future expiry timestamps cleanly", () => {
    const now = 1_700_000_000_000;
    expect(hasValidSessionExp(undefined, now)).toBe(false);
    expect(hasValidSessionExp(null, now)).toBe(false);
    expect(hasValidSessionExp("", now)).toBe(false);
    expect(hasValidSessionExp("not-a-number", now)).toBe(false);
    expect(hasValidSessionExp(String(now), now)).toBe(false);
    expect(hasValidSessionExp(String(now - 1), now)).toBe(false);
    expect(hasValidSessionExp(String(now + 1), now)).toBe(true);
  });
});

describe("backendTarget full branch coverage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("normalizes install paths, drive letters, and backend origins", () => {
    expect(normalizeInstallPath(null)).toBeUndefined();
    expect(normalizeInstallPath("   ")).toBeUndefined();
    expect(normalizeInstallPath('"\r\n\0"')).toBeUndefined();
    expect(normalizeInstallPath("e:\\")).toBe("E:\\StarBackend");
    expect(normalizeInstallPath("c:")).toBe("C:\\StarBackend");
    expect(normalizeInstallPath("D:\\Custom\\Star///")).toBe("D:\\Custom\\Star");

    expect(buildInstallPathFromDrive(" ")).toBe("D:\\StarBackend");
    expect(buildInstallPathFromDrive("123")).toBe("D:\\StarBackend");
    expect(buildInstallPathFromDrive("f:")).toBe("F:\\StarBackend");

    expect(normalizeBackendOrigin("")).toBeNull();
    expect(normalizeBackendOrigin("not a url")).toBeNull();
    expect(normalizeBackendOrigin("https://user:pass@api.example.com")).toBeNull();
    expect(normalizeBackendOrigin("http://127.0.0.1:8081/v1")).toBe("http://127.0.0.1:8081");
  });

  it("handles malformed stored config, clearing installPath, and storage failures", () => {
    window.localStorage.setItem("star.backend.target.v1", "{bad-json");
    expect(getBackendTarget()).toEqual({
      mode: "cloud",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
    });

    window.localStorage.setItem(
      "star.backend.target.v1",
      JSON.stringify({ mode: "local", localOrigin: "http://evil.com" }),
    );
    expect(getBackendTarget()).toEqual({
      mode: "local",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
    });

    // Clearing explicit installPath removes previous path
    setBackendTarget({
      mode: "local",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
      installPath: "E:\\StarBackend",
    });
    const cleared = setBackendTarget({
      mode: "local",
      localOrigin: "http://evil.com",
      installPath: undefined,
    });
    expect(cleared).toEqual({
      mode: "local",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
    });

    // Relative non-slash URL passes through resolveBackendUrl untouched
    expect(resolveBackendUrl("relative/path")).toBe("relative/path");

    // Storage throw resilience
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() =>
      setBackendTarget({ mode: "cloud", localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN }),
    ).not.toThrow();
  });

  it("subscribes to local and cross-tab target changes and cleans up listeners", () => {
    const listener = vi.fn();
    const unsub = subscribeToBackendTargetChanges(listener);

    setBackendTarget({ mode: "local", localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN });
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "star.backend.target.v1",
        storageArea: window.localStorage,
      }),
    );
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: null,
        storageArea: window.localStorage,
      }),
    );
    expect(listener).toHaveBeenCalledTimes(3);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "unrelated",
        storageArea: window.localStorage,
      }),
    );
    expect(listener).toHaveBeenCalledTimes(3);

    unsub();
    setBackendTarget({ mode: "cloud", localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("probes cloud/local health, syncs install_root, and handles non-JSON/error responses", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    // 1. Local probe with install_root updates target installPath
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ install_root: "F:\\StarLocal\\" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const localRes = await probeBackendHealth("local");
    expect(localRes.reachable).toBe(true);
    expect(localRes.origin).toBe(DEFAULT_LOCAL_BACKEND_ORIGIN);
    expect(localRes.installRoot).toBe("F:\\StarLocal");
    expect(getBackendTarget().installPath).toBe("F:\\StarLocal");

    // 2. Cloud probe hits /api/v1/auth/me
    fetchMock.mockResolvedValueOnce(new Response("ok", { status: 401 }));
    const cloudRes = await probeBackendHealth("cloud");
    expect(cloudRes.reachable).toBe(true);
    expect(cloudRes.status).toBe(401);
    expect(cloudRes.origin).toBe("cloud (same-origin)");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/auth/me");

    // 3. Explicit origin with non-JSON 200 body does not crash
    fetchMock.mockResolvedValueOnce(new Response("plain-ok", { status: 200 }));
    const customRes = await probeBackendHealth("http://localhost:9090/path");
    expect(customRes.reachable).toBe(true);
    expect(customRes.origin).toBe("http://localhost:9090");

    // 4. Default mode=local without argument and 502 unreachable
    setBackendTarget({ mode: "local", localOrigin: "http://127.0.0.1:8081" });
    fetchMock.mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));
    const badGw = await probeBackendHealth();
    expect(badGw.reachable).toBe(false);
    expect(badGw.status).toBe(502);

    // 5. Default mode=cloud without argument and network throws (Error + string)
    setBackendTarget({ mode: "cloud", localOrigin: "http://127.0.0.1:8081" });
    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const errRes = await probeBackendHealth();
    expect(errRes).toMatchObject({
      reachable: false,
      status: 0,
      origin: "cloud (same-origin)",
      error: "ECONNREFUSED",
    });

    fetchMock.mockRejectedValueOnce("raw-failure");
    const nonErrRes = await probeBackendHealth("invalid-origin");
    expect(nonErrRes).toMatchObject({
      reachable: false,
      status: 0,
      error: "NETWORK_UNREACHABLE",
    });

    // 6. Local probe returning JSON without install_root & SSR window-undefined fallbacks
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect((await probeBackendHealth("local")).installRoot).toBeUndefined();

    vi.stubGlobal("window", undefined);
    expect(getBackendTarget()).toEqual({
      mode: "cloud",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
    });
    expect(resolveBackendUrl("/api/v1/health")).toBe("/api/v1/health");
    expect(() =>
      setBackendTarget({ mode: "local", localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN }),
    ).not.toThrow();
    const unsubSsr = subscribeToBackendTargetChanges(vi.fn());
    expect(() => unsubSsr()).not.toThrow();
  });
});

describe("cookies helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates tabs, writes default tab cookie, and resolves initial tab precedence", () => {
    for (const tab of VALID_PROJECTS_TABS) {
      expect(isValidProjectsTab(tab)).toBe(true);
    }
    expect(isValidProjectsTab(null)).toBe(false);
    expect(isValidProjectsTab(undefined)).toBe(false);
    expect(isValidProjectsTab("invalid")).toBe(false);

    writeProjectsDefaultTabCookie("timeline");
    expect(document.cookie).toContain(`${PROJECTS_DEFAULT_TAB_COOKIE}=timeline`);

    // SSR document-undefined guard
    vi.stubGlobal("document", undefined);
    expect(() => writeProjectsDefaultTabCookie("backlog")).not.toThrow();

    expect(resolveInitialTab(undefined, null)).toBe("backlog");
    expect(resolveInitialTab(undefined, "agents")).toBe("agents");
    expect(resolveInitialTab({ tab: "worktrees" }, "agents")).toBe("worktrees");
    expect(resolveInitialTab({ tab: ["lane", "backlog"] }, null)).toBe("lane");
    expect(resolveInitialTab({ tab: "invalid", canvas: "c-1" }, "agents")).toBe("backlog");
    expect(resolveInitialTab({ tab: "invalid" }, "timeline")).toBe("timeline");
  });
});
