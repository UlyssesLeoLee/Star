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

import { beforeEach, describe, expect, it } from "vitest";
import {
  buildInstallPathFromDrive,
  DEFAULT_LOCAL_BACKEND_ORIGIN,
  getBackendTarget,
  normalizeBackendOrigin,
  normalizeInstallPath,
  resolveBackendUrl,
  setBackendTarget,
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
});
