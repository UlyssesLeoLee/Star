import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CoreEdgeClientError,
  assembleBoundedContext,
  createMemoryEntry,
  fetchAnalyticsSummary,
  fetchInboxSummary,
  fetchMemoryEntries,
  fetchOpsOverview,
} from "../coreEdgeClients";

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

describe("coreEdgeClients", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    getSessionMock.mockReturnValue({ token: "jwt-token-xyz" });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetchInboxSummary sends GET with query params, credentials, and Bearer token", async () => {
    const payload = {
      items: [],
      total: 0,
      unreadCount: 0,
      filter: "mentions" as const,
      limit: 10,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

    const res = await fetchInboxSummary({ filter: "mentions", limit: 10 });
    expect(res).toEqual(payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/inbox?filter=mentions&limit=10");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      Authorization: "Bearer jwt-token-xyz",
    });
  });

  it("fetchAnalyticsSummary omits Authorization when session token is absent", async () => {
    getSessionMock.mockReturnValueOnce(null);
    const payload = {
      actorId: "actor-1",
      totalTokens: 1200,
      cachedTokens: 600,
      cacheHitRatePct: 50,
      estimatedUsd: 0.012,
      compactionSavedTokens: 300,
      blockedDestructiveOps: 0,
      activeSessions: 1,
      sampleCount: 2,
      updatedAt: "2026-12-21T00:00:00.000Z",
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

    const res = await fetchAnalyticsSummary();
    expect(res).toEqual(payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/analytics");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({});
  });

  it("fetchOpsOverview fetches /api/ops with credentials and Bearer token", async () => {
    const payload = {
      health: {
        status: "healthy" as const,
        checkedAt: "2026-12-21T00:00:00.000Z",
        services: [
          {
            name: "api-gateway",
            status: "healthy" as const,
            region: "local",
            uptimeSec: 120,
            activeWorkers: 4,
          },
        ],
      },
      auditEvents: [],
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

    const res = await fetchOpsOverview();
    expect(res).toEqual(payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/ops");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      Authorization: "Bearer jwt-token-xyz",
    });
  });

  it("fetchMemoryEntries sends GET /api/memory with scope, taskCardId, and q", async () => {
    const payload = {
      memories: [
        {
          id: "mem_1",
          ownerActorId: "actor-1",
          scope: "task_card" as const,
          taskCardId: "card-42",
          sourceOrigin: "ui",
          content: "Keep invariants intact",
          tags: ["core"],
          revision: 1,
          createdAt: "2026-12-21T00:00:00.000Z",
        },
      ],
      total: 1,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

    const res = await fetchMemoryEntries({
      scope: "task_card",
      taskCardId: "card-42",
      q: "invariants",
    });
    expect(res).toEqual(payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/memory?scope=task_card&taskCardId=card-42&q=invariants");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("createMemoryEntry sends POST /api/memory with JSON body", async () => {
    const memory = {
      id: "mem_2",
      ownerActorId: "actor-1",
      scope: "user_global" as const,
      sourceOrigin: "memory-page",
      content: "Remember preference",
      tags: ["pref"],
      revision: 1,
      createdAt: "2026-12-21T00:00:00.000Z",
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ memory }, 201));

    const res = await createMemoryEntry({
      scope: "user_global",
      sourceOrigin: "memory-page",
      content: "Remember preference",
      tags: ["pref"],
    });
    expect(res).toEqual({ memory });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/memory");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer jwt-token-xyz",
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      scope: "user_global",
      sourceOrigin: "memory-page",
      content: "Remember preference",
      tags: ["pref"],
    });
  });

  it("assembleBoundedContext sends POST /api/context and returns packet + stats", async () => {
    const payload = {
      packet: '<context_packet actor="actor-1" version="1">\n</context_packet>',
      stats: {
        bytes: 60,
        estimatedTokens: 15,
        sourceCount: 1,
        boundsEnforced: true as const,
      },
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

    const res = await assembleBoundedContext({
      includeUserGlobal: true,
      sources: [{ id: "src_1", label: "spec", kind: "inline", content: "hello" }],
      bounds: { maxSources: 8 },
    });
    expect(res).toEqual(payload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/context");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer jwt-token-xyz",
    });
  });

  it("throws typed CoreEdgeClientError on 401, 403, and 413 fail-closed responses", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "UNAUTHORIZED", message: "Authentication required." }, 401),
    );
    await expect(fetchInboxSummary()).rejects.toMatchObject({
      name: "CoreEdgeClientError",
      status: 401,
      code: "UNAUTHORIZED",
      message: "Authentication required.",
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: "FORBIDDEN",
          message: "Admin, tenant_admin, or platform_operator role is required for ops actions.",
        },
        403,
      ),
    );
    try {
      await fetchOpsOverview();
      expect.fail("Expected fetchOpsOverview to throw CoreEdgeClientError");
    } catch (err) {
      expect(err).toBeInstanceOf(CoreEdgeClientError);
      expect((err as CoreEdgeClientError).status).toBe(403);
      expect((err as CoreEdgeClientError).code).toBe("FORBIDDEN");
    }

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: "PAYLOAD_TOO_LARGE",
          message: "Context input bytes exceed maximum allowed.",
        },
        413,
      ),
    );
    await expect(
      assembleBoundedContext({ sources: [{ content: "oversized" }] }),
    ).rejects.toMatchObject({
      name: "CoreEdgeClientError",
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Context input bytes exceed maximum allowed.",
    });
  });
});
