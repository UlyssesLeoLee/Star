/*
@cypher schema=1 source_sha256=f68381107801eedd845d244a788489b0a9ce5763634262a273fe4dbfbefcb9d4
MERGE (self:File {path:"frontend/src/app/providers.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/providers.test.tsx::Providers host session composition tests",kind:"suite"})
MERGE (probe:Symbol {id:"frontend/src/app/providers.test.tsx::SessionProbe",kind:"function"})
MERGE (makeSession:Symbol {id:"frontend/src/app/providers.test.tsx::session",kind:"function"})
MERGE (sessionCase:Symbol {id:"frontend/src/app/providers.test.tsx::shares the injected host session case",kind:"test"})
MERGE (missingCase:Symbol {id:"frontend/src/app/providers.test.tsx::keeps Group unavailable without a host session case",kind:"test"})
MERGE (providers:Symbol {id:"frontend/src/app/providers.tsx::Providers",kind:"function"})
MERGE (groupProvider:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::WorktreeGroupApiProvider",kind:"function"})
MERGE (api:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.getGroupContext",kind:"method"})
MERGE (runHook:Symbol {id:"frontend/src/lib/run/runDirectorySession.tsx::useRunDirectory",kind:"function"})
MERGE (groupHook:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::useWorktreeGroupApi",kind:"function"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:DEFINES]->(probe)
MERGE (self)-[:DEFINES]->(makeSession)
MERGE (suite)-[:DEFINES]->(sessionCase)
MERGE (suite)-[:DEFINES]->(missingCase)
MERGE (sessionCase)-[:CALLS]->(providers)
MERGE (sessionCase)-[:CALLS]->(api)
MERGE (sessionCase)-[:TESTS]->(groupProvider)
MERGE (probe)-[:CALLS]->(api)
MERGE (probe)-[:CALLS]->(runHook)
MERGE (probe)-[:CALLS]->(groupHook)
MERGE (sessionCase)-[:CALLS]->(providers)
MERGE (missingCase)-[:CALLS]->(providers)
MERGE (missingCase)-[:TESTS]->(groupProvider)
@endcypher
*/

import { useEffect, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Providers } from "./providers";
import { useWorktreeGroupApi, useWorktreeGroupSessionState } from "@/lib/group/groupProjection";
import { useRunDirectory, type RunContextEnvelope, type RunDirectoryHostSession } from "@/lib/run/runDirectorySession";
import type { WorktreeGroupApiClient } from "@/lib/group/worktreeGroupApi";
import { useStore } from "@/lib/store";
import { useBiAnalyticsScope } from "@/app/(app)/analytics/serverAnalytics";

vi.mock("@/components/theme/ThemeProvider", () => ({
  ThemeProvider: ({ children }: { children: ReactNode }) => children,
}));

let latestGroupClient: WorktreeGroupApiClient | null = null;
let latestRunSession: ReturnType<typeof useRunDirectory> | null = null;
let latestBiScope: ReturnType<typeof useBiAnalyticsScope> | null = null;

function SessionProbe() {
  const runSession = useRunDirectory();
  const groupClient = useWorktreeGroupApi();
  const groupSessionState = useWorktreeGroupSessionState();
  const biScope = useBiAnalyticsScope();
  latestGroupClient = groupClient;
  latestRunSession = runSession;
  latestBiScope = biScope;

  useEffect(() => {
    if (groupClient) void groupClient.getGroupContext("worktree-1").catch(() => undefined);
  }, [groupClient]);

  return (
    <>
      <output data-testid="run-session-status">{runSession.status}</output>
      <output data-testid="run-focus-status">{runSession.focus ? "focused" : "empty"}</output>
      <output data-testid="group-session-status">{groupClient ? "ready" : "missing"}</output>
      <output data-testid="group-state-status">{groupSessionState.status}</output>
      <output data-testid="bi-scope-kind">{biScope.kind}</output>
      <output data-testid="bi-scope-run">{biScope.runId ?? ""}</output>
    </>
  );
}

function makeFocusContext(): RunContextEnvelope {
  return {
    run_context: {
      tenant_id: "10000000-0000-4000-8000-000000000005",
      project_id: "10000000-0000-4000-8000-000000000002",
      repository_id: "10000000-0000-4000-8000-000000000003",
      branch_id: "10000000-0000-4000-8000-000000000004",
      engineering_run_id: "10000000-0000-4000-8000-000000000001",
      actor_id: "10000000-0000-4000-8000-000000000006",
      actor_kind: "user",
      authorization: {
        project: { binding_id: "40000000-0000-4000-8000-000000000001", role: "developer", version: 1 },
        branch: { binding_id: "40000000-0000-4000-8000-000000000002", role: "developer", version: 1 },
        engineering_run: { binding_id: "40000000-0000-4000-8000-000000000003", role: "developer", version: 1 },
      },
      granted_scopes: [],
      context_version: "ctx:v1",
      resolved_at: "2026-10-15T00:00:00Z",
      correlation_id: "10000000-0000-4000-8000-000000000007",
    },
    branch: {
      branch_id: "10000000-0000-4000-8000-000000000004",
      project_id: "10000000-0000-4000-8000-000000000002",
      repository_id: "10000000-0000-4000-8000-000000000003",
      name: "feature/host-session",
      full_ref: "refs/heads/feature/host-session",
      head_commit_id: null,
      state: "active",
      version: 1,
    },
    engineering_run: {
      engineering_run_id: "10000000-0000-4000-8000-000000000001",
      project_id: "10000000-0000-4000-8000-000000000002",
      repository_id: "10000000-0000-4000-8000-000000000003",
      branch_id: "10000000-0000-4000-8000-000000000004",
      title: "Run",
      state: "active",
      owner_user_id: null,
      version: 1,
    },
    focus: {
      worktree_id: "30000000-0000-4000-8000-000000000001",
      engineering_run_id: "10000000-0000-4000-8000-000000000001",
      project_id: "10000000-0000-4000-8000-000000000002",
      repository_id: "10000000-0000-4000-8000-000000000003",
      workspace_id: "30000000-0000-4000-8000-000000000002",
      name: "run-focus",
      branch: "feature/host-session",
      human_state: "active",
      machine_state: "ready",
      agent_id: null,
      agent_session_id: null,
      runtime_id: null,
      archived: false,
      version: 1,
      binding_id: "30000000-0000-4000-8000-000000000003",
      binding_version: 1,
      project_binding_id: "30000000-0000-4000-8000-000000000004",
      project_binding_version: 1,
    },
    focus_version: "focus:v1",
    capabilities: { task_cards_available: true, run_owned_apps_available: false, execution_admission_available: false },
  } as unknown as RunContextEnvelope;
}

function session(generation: string, getAccessToken: RunDirectoryHostSession["getAccessToken"], fetcher: typeof fetch): RunDirectoryHostSession {
  return { generation, getAccessToken, fetcher };
}

describe("Providers host session composition", () => {
  it("shares the injected host session callback and replaces clients when generation changes", async () => {
    latestGroupClient = null;
    let token = "host-token-1";
    const getAccessToken = vi.fn(async () => token);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const hostSession = session("host-generation-1", getAccessToken, fetcher);
    const { rerender } = render(<Providers runDirectorySession={hostSession}><SessionProbe /></Providers>);

    expect(screen.getByTestId("run-session-status")).toHaveTextContent("ready");
    expect(screen.getByTestId("group-session-status")).toHaveTextContent("ready");
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(getAccessToken).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe("/api/v1/worktrees/worktree-1/group-context");
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer host-token-1");
    const firstClient = latestGroupClient;

    token = "host-token-2";
    rerender(<Providers runDirectorySession={session("host-generation-2", getAccessToken, fetcher)}><SessionProbe /></Providers>);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(latestGroupClient).not.toBe(firstClient);
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get("Authorization")).toBe("Bearer host-token-2");
  });

  it("keeps Group unavailable when the embedding host has not supplied a session", () => {
    latestGroupClient = null;
    render(<Providers><SessionProbe /></Providers>);

    expect(screen.getByTestId("run-session-status")).toHaveTextContent("missing");
    expect(screen.getByTestId("group-session-status")).toHaveTextContent("missing");
  });

  it("propagates RunDirectory 401 invalidation to WorktreeGroupApiProvider and BI scope, then recovers on new generation", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname.endsWith("/projects")) return new Response(null, { status: 401 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const host1 = session("host-gen-run-401", async () => "token-1", fetcher);
    const { rerender } = render(<Providers runDirectorySession={host1}><SessionProbe /></Providers>);

    await waitFor(() => expect(screen.getByTestId("group-session-status")).toHaveTextContent("ready"));
    act(() => latestRunSession?.setFocus(makeFocusContext()));
    expect(screen.getByTestId("run-focus-status")).toHaveTextContent("focused");
    expect(screen.getByTestId("bi-scope-kind")).toHaveTextContent("ready");

    useStore.setState({ projects: [{ id: "p-1" }] as never, lanes: [{ id: "l-1" }] as never, worktrees: [{ id: "w-1" }] as never });

    await act(async () => {
      await expect(latestRunSession!.client!.listProjects()).rejects.toMatchObject({ status: 401 });
    });

    await waitFor(() => {
      expect(screen.getByTestId("run-session-status")).toHaveTextContent("blocked");
      expect(screen.getByTestId("group-session-status")).toHaveTextContent("missing");
      expect(screen.getByTestId("group-state-status")).toHaveTextContent("invalidated");
      expect(screen.getByTestId("run-focus-status")).toHaveTextContent("empty");
      expect(screen.getByTestId("bi-scope-kind")).toHaveTextContent("no-session");
    });
    expect(useStore.getState().projects).toEqual([]);
    expect(useStore.getState().lanes).toEqual([]);
    expect(useStore.getState().worktrees).toEqual([]);

    // Swapping transport callback identity on the SAME generation must remain blocked
    rerender(
      <Providers runDirectorySession={session("host-gen-run-401", async () => "token-retry", vi.fn(async () => new Response("{}", { status: 200 })))}>
        <SessionProbe />
      </Providers>,
    );
    expect(screen.getByTestId("run-session-status")).toHaveTextContent("blocked");
    expect(screen.getByTestId("group-session-status")).toHaveTextContent("missing");

    // Replacing generation recovers both providers cleanly
    const host2Fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    rerender(<Providers runDirectorySession={session("host-gen-recovered", async () => "token-2", host2Fetcher)}><SessionProbe /></Providers>);
    await waitFor(() => {
      expect(screen.getByTestId("run-session-status")).toHaveTextContent("ready");
      expect(screen.getByTestId("group-session-status")).toHaveTextContent("ready");
      expect(screen.getByTestId("group-state-status")).toHaveTextContent("ready");
    });
  });

  it("propagates WorktreeGroup 401 invalidation to RunDirectoryProvider and clears focus + directory store", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));
    useStore.setState({ projects: [{ id: "cached-p" }] as never, lanes: [{ id: "cached-l" }] as never, worktrees: [{ id: "cached-w" }] as never });

    render(<Providers runDirectorySession={session("host-gen-group-401", async () => "token-g1", fetcher)}><SessionProbe /></Providers>);

    await waitFor(() => {
      expect(screen.getByTestId("group-state-status")).toHaveTextContent("invalidated");
      expect(screen.getByTestId("group-session-status")).toHaveTextContent("missing");
      expect(screen.getByTestId("run-session-status")).toHaveTextContent("blocked");
      expect(screen.getByTestId("bi-scope-kind")).toHaveTextContent("no-session");
    });
    expect(useStore.getState().projects).toEqual([]);
    expect(useStore.getState().lanes).toEqual([]);
    expect(useStore.getState().worktrees).toEqual([]);
  });

  it("keeps both providers active after a scoped 403 response and routes BI summary through host session", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname.endsWith("/projects")) {
        return new Response(JSON.stringify({ error: { code: "forbidden", message: "Denied" } }), { status: 403 });
      }
      if (url.pathname.includes("/bi/task-summary")) {
        return new Response(JSON.stringify({
          project_id: "10000000-0000-4000-8000-000000000002",
          engineering_run_id: "10000000-0000-4000-8000-000000000001",
          status_distribution: [],
          completed_count: 1,
          total_count: 2,
          work_item_count: 2,
          as_of: "2026-12-01T00:00:00Z",
          source_event_range: { earliest_occurred_at: null, latest_occurred_at: null, event_count: 2 },
          coverage: { completeness: "complete", freshness: "live", basis: "test" },
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    render(<Providers runDirectorySession={session("host-gen-403", async () => "token-403", fetcher)}><SessionProbe /></Providers>);
    await waitFor(() => expect(screen.getByTestId("group-session-status")).toHaveTextContent("ready"));
    act(() => latestRunSession?.setFocus(makeFocusContext()));

    await act(async () => {
      await expect(latestRunSession!.client!.listProjects()).rejects.toMatchObject({ status: 403 });
    });

    expect(screen.getByTestId("run-session-status")).toHaveTextContent("ready");
    expect(screen.getByTestId("group-session-status")).toHaveTextContent("ready");
    expect(screen.getByTestId("bi-scope-kind")).toHaveTextContent("ready");
    expect(screen.getByTestId("bi-scope-run")).toHaveTextContent("10000000-0000-4000-8000-000000000001");

    const biClient = latestBiScope?.kind === "ready" ? latestBiScope.client : null;
    expect(biClient).not.toBeNull();
    const summary = await biClient!.getTaskSummary("10000000-0000-4000-8000-000000000001");
    expect(summary.total_count).toBe(2);
    expect(fetcher.mock.calls.some(([url, init]) =>
      String(url).includes("/bi/task-summary") && new Headers(init?.headers).get("Authorization") === "Bearer token-403"
    )).toBe(true);
  });
});
