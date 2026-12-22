import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setBackendTarget } from "@/lib/backendTarget";
import {
  ALLOWED_CLI_BINARIES,
  HostBrokerClientError,
  consumeHostGrant,
  execLocalRuntimeCli,
  getHostBrokerState,
  isAllowedCliBinary,
  issueHostGrant,
  pairHostBroker,
  probeLocalHostCapabilities,
  revokeHostBroker,
} from "../hostBrokerClient";

const getSessionMock = vi.fn<
  () => {
    token: string;
    payload?: { tenant_id?: string; user_id?: string };
  } | null
>();

vi.mock("@/lib/auth", () => ({
  getSession: () => getSessionMock(),
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("hostBrokerClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    window.localStorage.clear();
    getSessionMock.mockReturnValue({ token: "jwt-token-abc" });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("getHostBrokerState sends GET with credentials and Bearer token", async () => {
    const payload = {
      hosts: [
        {
          hostId: "host-1",
          tenantId: "user-1",
          label: "Workstation",
          runtimeKind: "local_paired",
          generation: 1,
          revoked: false,
          pairedAtMs: 1700000000000,
        },
      ],
      grants: [],
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

    const res = await getHostBrokerState();
    expect(res).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/host-broker");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      Authorization: "Bearer jwt-token-abc",
    });
  });

  it("getHostBrokerState omits Authorization when session token is absent", async () => {
    getSessionMock.mockReturnValueOnce(null);
    fetchMock.mockResolvedValueOnce(jsonResponse({ hosts: [], grants: [] }, 200));

    await getHostBrokerState();
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({});
  });

  it("pairHostBroker sends POST pair action with hostId, label, and default runtimeKind", async () => {
    const host = {
      hostId: "host-1",
      tenantId: "user-1",
      label: "Dev Laptop",
      runtimeKind: "local_paired",
      generation: 1,
      revoked: false,
      pairedAtMs: 1700000000000,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ host }, 201));

    const res = await pairHostBroker("host-1", "Dev Laptop");
    expect(res).toEqual({ host });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/host-broker");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer jwt-token-abc",
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      action: "pair",
      hostId: "host-1",
      label: "Dev Laptop",
      runtimeKind: "local_paired",
    });
  });

  it("issueHostGrant sends POST issue_grant action with hostId, operation, and targetPath", async () => {
    const grant = {
      grantId: "grant-1",
      tenantId: "user-1",
      hostId: "host-1",
      hostGeneration: 1,
      operation: "sync_prototype",
      nonce: "hbn_secret",
      expiresAtMs: 1700000060000,
      consumed: false,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ grant }, 201));

    const res = await issueHostGrant("host-1", "sync_prototype", "/workspace/star");
    expect(res).toEqual({ grant });

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(init?.body as string)).toEqual({
      action: "issue_grant",
      hostId: "host-1",
      operation: "sync_prototype",
      targetPath: "/workspace/star",
    });
  });

  it("consumeHostGrant sends POST consume_grant action", async () => {
    const grant = {
      grantId: "grant-1",
      tenantId: "user-1",
      hostId: "host-1",
      hostGeneration: 1,
      operation: "probe_capabilities",
      nonce: null,
      expiresAtMs: 1700000060000,
      consumed: true,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ consumed: true, grant }, 200));

    const res = await consumeHostGrant("grant-1", "hbn_secret", "host-1");
    expect(res).toEqual({ consumed: true, grant });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual({
      action: "consume_grant",
      grantId: "grant-1",
      nonce: "hbn_secret",
      hostId: "host-1",
    });
  });

  it("revokeHostBroker sends POST revoke action with hostId", async () => {
    const host = {
      hostId: "host-1",
      tenantId: "user-1",
      label: "Dev Laptop",
      runtimeKind: "local_paired",
      generation: 2,
      revoked: true,
      pairedAtMs: 1700000000000,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ host }, 200));

    const res = await revokeHostBroker("host-1");
    expect(res).toEqual({ host });

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(init?.body as string)).toEqual({
      action: "revoke",
      hostId: "host-1",
    });
  });

  it("propagates 401 UNAUTHORIZED as HostBrokerClientError", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { error: "UNAUTHORIZED", message: "Authentication required." },
        401,
      ),
    );

    const err = await getHostBrokerState().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HostBrokerClientError);
    expect(err).toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Authentication required.",
    });
  });

  it("propagates 403 FORBIDDEN as HostBrokerClientError", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { error: "FORBIDDEN", message: "Cross-actor host revocation is forbidden." },
        403,
      ),
    );

    const err = await revokeHostBroker("other-actor-host").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HostBrokerClientError);
    expect(err).toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      message: "Cross-actor host revocation is forbidden.",
    });
  });

  it("probeLocalHostCapabilities targets local backend origin when configured and unwraps RestResponse", async () => {
    const tenantId = "11111111-1111-4111-8111-111111111111";
    getSessionMock.mockReturnValue({
      token: "jwt-local-1",
      payload: { tenant_id: tenantId },
    });
    setBackendTarget({ mode: "local", localOrigin: "http://127.0.0.1:8081" });

    const caps = {
      git_available: true,
      docker_available: false,
      multipass_available: false,
      wsl_available: true,
      windows_sandbox_available: false,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: caps, meta: { version: "v1" } }, 200));

    const res = await probeLocalHostCapabilities();
    expect(res).toEqual(caps);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:8081/api/v1/runtime/host/capabilities");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("same-origin");
    expect(init?.headers).toEqual({
      Accept: "application/json",
      Authorization: "Bearer jwt-local-1",
      "x-star-tenant-id": tenantId,
    });
  });

  it("probeLocalHostCapabilities maps network failures and RestError 401 cleanly", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const offlineErr = await probeLocalHostCapabilities().catch((e: unknown) => e);
    expect(offlineErr).toBeInstanceOf(HostBrokerClientError);
    expect(offlineErr).toMatchObject({
      status: 0,
      code: "LOCAL_RUNTIME_OFFLINE",
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: "UNAUTHENTICATED",
            message: "missing x-star-tenant-id header for host capabilities probe",
          },
        },
        401,
      ),
    );
    const authErr = await probeLocalHostCapabilities().catch((e: unknown) => e);
    expect(authErr).toBeInstanceOf(HostBrokerClientError);
    expect(authErr).toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
      message: "missing x-star-tenant-id header for host capabilities probe",
    });
  });

  it("execLocalRuntimeCli enforces allowlisted binaries and safe paths client-side before fetch", async () => {
    expect(ALLOWED_CLI_BINARIES).toEqual(["git", "cargo", "codex", "claude", "gemini"]);
    expect(isAllowedCliBinary("git")).toBe(true);
    expect(isAllowedCliBinary("bash")).toBe(false);

    for (const badBin of ["bash", "powershell", "/bin/sh", "git --version"]) {
      const err = await execLocalRuntimeCli({
        binary: badBin as unknown as "git",
        args: ["--version"],
        worktreePath: "D:/Star/.worktrees/n18-1",
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(HostBrokerClientError);
      expect(err).toMatchObject({
        status: 400,
        code: "DISALLOWED_BINARY",
      });
    }

    const traversalErr = await execLocalRuntimeCli({
      binary: "git",
      args: ["status", "--short"],
      worktreePath: "../escape",
    }).catch((e: unknown) => e);
    expect(traversalErr).toBeInstanceOf(HostBrokerClientError);
    expect(traversalErr).toMatchObject({
      status: 400,
      code: "INVALID_WORKTREE_PATH",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("execLocalRuntimeCli executes allowlisted CLI and propagates structured errors", async () => {
    const tenantId = "22222222-2222-4222-8222-222222222222";
    getSessionMock.mockReturnValue({
      token: "jwt-local-2",
      payload: { tenant_id: tenantId },
    });

    const execResult = {
      tenant_id: tenantId,
      binary: "git",
      worktree_path: "D:/Star/.worktrees/n18-1",
      exit_code: 0,
      success: true,
      stdout: "M crates/star-api-rest/src/routes/runtime.rs\n",
      stderr: "",
      duration_ms: 18,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: execResult }, 200));

    const res = await execLocalRuntimeCli({
      binary: "git",
      args: ["status", "--short"],
      worktreePath: "D:/Star/.worktrees/n18-1",
    });
    expect(res).toEqual(execResult);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/runtime/cli/exec");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer jwt-local-2",
      "x-star-tenant-id": tenantId,
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      binary: "git",
      args: ["status", "--short"],
      worktree_path: "D:/Star/.worktrees/n18-1",
      tenant_id: tenantId,
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: "RUNTIME_PERMISSION_DENIED",
            message: "disallowed CLI binary: bash",
          },
        },
        403,
      ),
    );
    const deniedErr = await execLocalRuntimeCli({
      binary: "cargo",
      args: ["--version"],
      worktreePath: "D:/Star/.worktrees/n18-1",
    }).catch((e: unknown) => e);
    expect(deniedErr).toBeInstanceOf(HostBrokerClientError);
    expect(deniedErr).toMatchObject({
      status: 403,
      code: "RUNTIME_PERMISSION_DENIED",
    });
  });
});
