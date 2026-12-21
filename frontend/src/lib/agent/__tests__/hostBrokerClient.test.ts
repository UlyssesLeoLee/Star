import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HostBrokerClientError,
  consumeHostGrant,
  getHostBrokerState,
  issueHostGrant,
  pairHostBroker,
  revokeHostBroker,
} from "../hostBrokerClient";

const getSessionMock = vi.fn<() => { token: string } | null>();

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
    getSessionMock.mockReturnValue({ token: "jwt-token-abc" });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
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
});
