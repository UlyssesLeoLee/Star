/*
@cypher schema=1 source_sha256=1355998469b5717abf3f8d40eac4d1c8395b961408469da64cde5ebdfaf53775
MERGE (self:File {path:"frontend/src/lib/backendTarget.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/backendTarget.test.ts::backendTarget",kind:"suite"})
MERGE (mod:File {path:"frontend/src/lib/backendTarget.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(mod)
MERGE (suite)-[:TESTS]->(mod)
@endcypher
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildInstallPathFromDrive,
  compareSemver,
  DEFAULT_LOCAL_BACKEND_ORIGIN,
  getBackendTarget,
  isLocalBackendOutdated,
  normalizeBackendOrigin,
  normalizeInstallPath,
  probeBackendHealth,
  quotePowerShellSingle,
  resolveBackendUrl,
  setBackendTarget,
  triggerLocalBackendProtocol,
} from "./backendTarget";

describe("backendTarget", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defaults to cloud same-origin and switches cleanly to local origin", () => {
    expect(getBackendTarget().mode).toBe("cloud");
    expect(resolveBackendUrl("/api/v1/auth/me")).toBe("/api/v1/auth/me");

    setBackendTarget({ mode: "local", localOrigin: "http://127.0.0.1:8081/" });
    expect(getBackendTarget()).toEqual({
      mode: "local",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
    });
    expect(resolveBackendUrl("/api/v1/auth/me")).toBe(
      "http://127.0.0.1:8081/api/v1/auth/me",
    );
  });

  it("rejects unsafe or non-local plain HTTP origins", () => {
    expect(normalizeBackendOrigin("http://example.com:8081")).toBeNull();
    expect(normalizeBackendOrigin("javascript:alert(1)")).toBeNull();
    expect(normalizeBackendOrigin("http://localhost:9090")).toBe(
      "http://localhost:9090",
    );
    expect(normalizeBackendOrigin("https://api.example.com")).toBe(
      "https://api.example.com",
    );
  });

  it("persists managed installPath across cloud/local mode switches", () => {
    setBackendTarget({
      mode: "local",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
      installPath: "E:\\StarBackend\\",
    });
    expect(getBackendTarget().installPath).toBe("E:\\StarBackend");

    // Switching to cloud keeps recorded local installPath for next local launch
    setBackendTarget({ mode: "cloud", localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN });
    expect(getBackendTarget()).toEqual({
      mode: "cloud",
      localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
      installPath: "E:\\StarBackend",
    });

    expect(buildInstallPathFromDrive("d")).toBe("D:\\StarBackend");
    expect(normalizeInstallPath(' "C:\\StarBackend\\" ')).toBe("C:\\StarBackend");
  });

  it("compares semver strings and flags outdated local backend versions", () => {
    expect(compareSemver("0.0.9", "0.1.0")).toBe(-1);
    expect(compareSemver("v0.1.0", "0.1.0")).toBe(0);
    expect(compareSemver("0.2.0-beta.1", "0.1.9")).toBe(1);

    expect(isLocalBackendOutdated("0.0.9", "0.1.0")).toBe(true);
    expect(isLocalBackendOutdated("0.1.0", "0.1.0")).toBe(false);
    expect(isLocalBackendOutdated("0.2.0", "0.1.0")).toBe(false);
    expect(isLocalBackendOutdated(undefined, "0.1.0")).toBe(false);
  });

  it("returns version and outdated status from probeBackendHealth", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "ok",
          version: "0.0.5",
          install_root: "D:\\StarBackend",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    try {
      const result = await probeBackendHealth(DEFAULT_LOCAL_BACKEND_ORIGIN);
      expect(result.reachable).toBe(true);
      expect(result.version).toBe("0.0.5");
      expect(result.outdated).toBe(true);
      expect(getBackendTarget().installPath).toBe("D:\\StarBackend");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("dispatches star-local protocol via hidden iframe without throwing", () => {
    const ok = triggerLocalBackendProtocol("start");
    expect(ok).toBe(true);
    const iframe = document.body.querySelector("iframe");
    expect(iframe?.getAttribute("src")).toBe("star-local://start");
    iframe?.remove();
  });

  it("blocks PowerShell injection, UNC paths, and traversal in installPath", () => {
    expect(normalizeInstallPath("\\\\evil\\share\\StarBackend")).toBeUndefined();
    expect(normalizeInstallPath("D:\\StarBackend\\..\\..\\Windows")).toBeUndefined();
    expect(normalizeInstallPath("D:\\StarBackend$(whoami);calc")).toBe(
      "D:\\StarBackendwhoamicalc",
    );
    expect(quotePowerShellSingle("D:\\O'Brien\\Star")).toBe("'D:\\O''Brien\\Star'");
    // Invalid protocol actions are rejected at runtime
    expect(
      triggerLocalBackendProtocol("javascript:alert(1)" as "start"),
    ).toBe(false);
  });
});
