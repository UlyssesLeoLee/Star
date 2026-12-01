/*
@cypher schema=1 source_sha256=af98581cfd68ce6be69041d8fc2580aeaa0751fc52d61bd68f31fe80baa612ae
MERGE (self:File {path:"frontend/src/lib/group/__tests__/groupProjection.test.tsx"});
CREATE
  (suite:Function {name:"group projection tests",type:"function",signature:"describe('Worktree Group projection', ...)",visibility:"private",complexity:"moderate"}),
  (previewCase:Function {name:"missing provider case",type:"function",signature:"it('uses preview mode only when no host provider is installed', ...)",visibility:"private",complexity:"simple"}),
  (liveCase:Function {name:"authorized projection case",type:"function",signature:"it('loads API projections through the host user token', ...)",visibility:"private",complexity:"moderate"}),
(staleSessionCase:Function {name:"stale session generation case",type:"function",signature:"it('ignores a delayed 401 from a replaced Group session and keeps the new projection live', ...)",visibility:"private",complexity:"complex"}),
  (canvasCase:Function {name:"Canvas projection case",type:"function",signature:"it('loads scoped Canvas data and starts the outbox poller for the Canvas app', ...)",visibility:"private",complexity:"complex"}),
  (failClosedCase:Function {name:"missing session case",type:"function",signature:"it('fails closed instead of displaying seed data when session is missing', ...)",visibility:"private",complexity:"moderate"}),
  (scopeCase:Function {name:"mismatched Project case",type:"function",signature:"it('rejects a GroupContext from another Project', ...)",visibility:"private",complexity:"moderate"}),
  (refreshCase:Function {name:"manual projection refresh case",type:"function",signature:"it('reloads the authorized projection when the refresh key changes', ...)",visibility:"private",complexity:"moderate"}),
  (self)-[:CONTAINS]->(suite),(suite)-[:CONTAINS]->(previewCase),(suite)-[:CONTAINS]->(liveCase),(suite)-[:CONTAINS]->(staleSessionCase),(suite)-[:CONTAINS]->(canvasCase),(suite)-[:CONTAINS]->(failClosedCase),(suite)-[:CONTAINS]->(scopeCase),(suite)-[:CONTAINS]->(refreshCase),
  (previewCase)-[:CALLS]->(useProjection:Function {name:"useWorktreeGroupProjection",type:"function"}),(liveCase)-[:CALLS]->(provider:Function {name:"WorktreeGroupApiProvider",type:"function"}),(liveCase)-[:CALLS]->(useProjection),(staleSessionCase)-[:CALLS]->(provider),(staleSessionCase)-[:CALLS]->(useProjection),(canvasCase)-[:CALLS]->(provider),(canvasCase)-[:CALLS]->(useProjection),(failClosedCase)-[:CALLS]->(provider),(failClosedCase)-[:CALLS]->(useProjection),(scopeCase)-[:CALLS]->(provider),(scopeCase)-[:CALLS]->(useProjection),(refreshCase)-[:CALLS]->(provider),(refreshCase)-[:CALLS]->(useProjection);
MERGE (sessionProvider:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::WorktreeGroupApiProvider",kind:"function"})
MERGE (generationCases:Symbol {id:"frontend/src/lib/group/__tests__/groupProjection.test.tsx::Worktree Group projection",kind:"suite"})
MERGE (headerCase:Symbol {id:"frontend/src/lib/group/__tests__/groupProjection.test.tsx::invalidates the current generation on 401 headers before its error body finishes",kind:"test"})
MERGE (streamCase:Symbol {id:"frontend/src/lib/group/__tests__/groupProjection.test.tsx::does not deliver an established Canvas stream after its generation is replaced",kind:"test"})
MERGE (capacityCase:Symbol {id:"frontend/src/lib/group/__tests__/groupProjection.test.tsx::bounds pending Group requests and releases them on generation change",kind:"test"})
MERGE (abortCase:Symbol {id:"frontend/src/lib/group/__tests__/groupProjection.test.tsx::propagates a caller abort without invalidating the active generation",kind:"test"})
MERGE (streamAbortCase:Symbol {id:"frontend/src/lib/group/__tests__/groupProjection.test.tsx::stops an established stream on caller abort without invalidating the session",kind:"test"})
MERGE (self)-[:DEFINES]->(generationCases)
MERGE (generationCases)-[:DEFINES]->(headerCase)
MERGE (generationCases)-[:DEFINES]->(streamCase)
MERGE (generationCases)-[:DEFINES]->(capacityCase)
MERGE (generationCases)-[:DEFINES]->(abortCase)
MERGE (generationCases)-[:DEFINES]->(streamAbortCase)
MERGE (generationCases)-[:TESTS]->(sessionProvider)
@endcypher
*/

import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import { WorktreeGroupApiProvider, useWorktreeGroupApi, useWorktreeGroupProjection, useWorktreeGroupSessionState } from "../groupProjection";

describe("Worktree Group projection", () => {
  it("uses preview mode only when no host provider is installed", () => {
    const { result } = renderHook(() => useWorktreeGroupProjection("wt-1", false));
    expect(result.current).toEqual({ mode: "preview" });
  });

  it("loads API projections through the host user token", async () => {
    let token = "user-jwt";
    let sessionKey = "session-1";
    let refreshKey = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://localhost").pathname;
      if (path.endsWith("/group-context")) {
        return new Response(JSON.stringify({
          group_context: { worktree_id: "wt-1", project_id: "project-1" },
          worktree: { id: "wt-1", project_id: "project-1", name: "Agent WT", branch: "codex/agent", human_state: "active", archived: false },
        }), { status: 200 });
      }
      if (path.endsWith("/work-items")) {
        return new Response(JSON.stringify({
          worktree_id: "wt-1", project_id: "project-1", work_items: [{
            work_item_id: "wi-1", item_type: "ai_task", title: "Implement Group UI", description: "Wire the authorized view.",
            priority: "high", labels: ["group"], reporter_user_id: "user-1", lifecycle: { status: "claimed", version: 2 },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ worktree_id: "wt-1", project_id: "project-1", canvases: [] }), { status: 200 });
    });
    const getAccessToken = vi.fn(async () => token);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={getAccessToken} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );

    const { result, rerender } = renderHook(() => useWorktreeGroupProjection("wt-1", false, refreshKey), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("live"));

    expect(result.current).toMatchObject({
      mode: "live",
      worktree: { id: "wt-1", project_id: "project-1", branch: "codex/agent" },
      work_items: [{ id: "wi-1", status: "in_progress", priority: "p1", kind: "task" }],
      canvas: undefined,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(([, init]) => new Headers(init?.headers).get("Authorization") === "Bearer user-jwt")).toBe(true);

    token = "user-jwt-after-session-change";
    sessionKey = "session-2";
    rerender();
    expect(result.current).toEqual({ mode: "loading" });
    await waitFor(() => expect(result.current.mode).toBe("live"));
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(fetcher.mock.calls.slice(2).every(([, init]) => new Headers(init?.headers).get("Authorization") === "Bearer user-jwt-after-session-change")).toBe(true);

    refreshKey += 1;
    rerender();
    expect(result.current).toEqual({ mode: "loading" });
    await waitFor(() => expect(result.current.mode).toBe("live"));
    expect(fetcher).toHaveBeenCalledTimes(6);
  });

  it("ignores a delayed 401 from a replaced Group session and keeps the new projection live", async () => {
    type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
    const deferred = <T,>(): Deferred<T> => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
      return { promise, resolve };
    };
    const staleContext = deferred<Response>();
    const staleWorkItems = deferred<Response>();
    const delayedUnauthorized = deferred<Response>();
    let token = "old-session-token";
    let sessionKey = "old-session-generation";
    let refreshKey = 0;
    let oldFetchMode: "initial" | "stale-projection" | "delayed-401" = "initial";

    const responseFor = (path: string, label: string): Response => {
      if (path.endsWith("/group-context")) {
        return new Response(JSON.stringify({
          group_context: { worktree_id: "wt-1", project_id: "project-1" },
          worktree: { id: "wt-1", project_id: "project-1", name: label, branch: `branch-${label}`, human_state: "active", archived: false },
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        worktree_id: "wt-1", project_id: "project-1", work_items: [{
          work_item_id: `wi-${label}`, item_type: "task", title: `${label} projection`, description: "",
          priority: "medium", labels: [], reporter_user_id: "user-1", lifecycle: { status: "claimed", version: 1 },
        }],
      }), { status: 200 });
    };
    const unauthorizedResponse = new Response(JSON.stringify({
      error: { code: "session_expired", message: "The old session expired." },
    }), { status: 401 });
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const path = new URL(String(input), "http://localhost").pathname;
      const authorization = new Headers(init?.headers).get("Authorization");
      if (authorization === "Bearer old-session-token") {
        if (oldFetchMode === "stale-projection") {
          return path.endsWith("/group-context") ? staleContext.promise : staleWorkItems.promise;
        }
        if (oldFetchMode === "delayed-401" && path.endsWith("/group-context")) {
          return delayedUnauthorized.promise;
        }
        return responseFor(path, oldFetchMode === "initial" ? "old-initial" : "old-unauthorized-request");
      }
      return responseFor(path, "new-session");
    });
    const getAccessToken = vi.fn(async () => token);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={getAccessToken} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );

    const { result, rerender } = renderHook(() => useWorktreeGroupProjection("wt-1", false, refreshKey), { wrapper });
    await waitFor(() => expect(result.current).toMatchObject({
      mode: "live", worktree: { name: "old-initial" }, work_items: [{ title: "old-initial projection" }],
    }));
    expect(fetcher).toHaveBeenCalledTimes(2);

    oldFetchMode = "stale-projection";
    refreshKey = 1;
    rerender();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));

    oldFetchMode = "delayed-401";
    refreshKey = 2;
    rerender();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(6));
    expect(fetcher.mock.calls.slice(4, 6).every(([, init]) => new Headers(init?.headers).get("Authorization") === "Bearer old-session-token")).toBe(true);

    token = "new-session-token";
    sessionKey = "new-session-generation";
    rerender();
    expect(result.current).toEqual({ mode: "loading" });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(8));
    await waitFor(() => expect(result.current).toMatchObject({
      mode: "live", worktree: { name: "new-session" }, work_items: [{ title: "new-session projection" }],
    }));

    await act(async () => {
      staleContext.resolve(responseFor("/group-context", "old-delayed"));
      staleWorkItems.resolve(responseFor("/work-items", "old-delayed"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current).toMatchObject({
      mode: "live", worktree: { name: "new-session" }, work_items: [{ title: "new-session projection" }],
    });

    await act(async () => {
      delayedUnauthorized.resolve(unauthorizedResponse);
      await delayedUnauthorized.promise;
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current).toMatchObject({
      mode: "live", worktree: { name: "new-session" }, work_items: [{ title: "new-session projection" }],
    });
    expect(fetcher.mock.calls.slice(6).every(([, init]) => new Headers(init?.headers).get("Authorization") === "Bearer new-session-token")).toBe(true);
  });

  it("keeps the current session invalidated when a retired client reports a later 401", async () => {
    let resolveOld!: (response: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    const oldFetcher = vi.fn<typeof fetch>().mockReturnValue(oldResponse);
    const currentFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 401 }));
    const token = async () => "test-token";
    let sessionKey = "session-old";
    let fetcher: typeof fetch = oldFetcher;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    const oldClient = result.current.api!;
    let oldRequest!: Promise<unknown>;
    act(() => { oldRequest = oldClient.getGroupContext("wt-old").catch((error: unknown) => error); });
    await waitFor(() => expect(oldFetcher).toHaveBeenCalledTimes(1));

    sessionKey = "session-current";
    fetcher = currentFetcher;
    rerender();
    const currentClient = result.current.api!;
    await act(async () => { await expect(currentClient.getGroupContext("wt-current")).rejects.toMatchObject({ status: 401 }); });
    expect(result.current.session.status).toBe("invalidated");
    expect(result.current.api).toBeNull();

    await act(async () => { resolveOld(new Response("{}", { status: 401 })); await oldRequest; });
    expect(result.current.session.status).toBe("invalidated");
    expect(result.current.api).toBeNull();
    await expect(currentClient.getGroupContext("wt-current")).rejects.toMatchObject({ status: 401, code: "session_invalidated" });
    expect(currentFetcher).toHaveBeenCalledTimes(1);
  });

  it("invalidates the current generation on 401 headers before its error body finishes", async () => {
    let resolveBody!: (body: unknown) => void;
    const body = new Promise<unknown>((resolve) => { resolveBody = resolve; });
    const unauthorized = new Response("{}", { status: 401 });
    const readBody = vi.spyOn(unauthorized, "json").mockReturnValue(body);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(unauthorized);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "test-token"} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    const client = result.current.api!;
    let request!: Promise<unknown>;
    act(() => { request = client.getGroupContext("wt-1").catch((error: unknown) => error); });
    await waitFor(() => expect(result.current.session.status).toBe("invalidated"));
    expect(result.current.api).toBeNull();
    await expect(request).resolves.toMatchObject({ status: 401 });
    expect(readBody).not.toHaveBeenCalled();
    await expect(client.getGroupContext("wt-1")).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveBody({});
  });

  it("does not deliver an established Canvas stream after its generation is replaced", async () => {
    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const source = new ReadableStream<Uint8Array>({ start(controller) { streamController = controller; } });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(source, {
      status: 200, headers: { "content-type": "text/event-stream" },
    }));
    const token = async () => "test-token";
    let sessionKey = "old-session";
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => useWorktreeGroupApi(), { wrapper });
    const stream = await result.current!.openWorktreeCanvasWakeStream("wt-1", new AbortController().signal);
    const reader = stream.getReader();
    const pending = reader.read();
    sessionKey = "new-session";
    rerender();
    try { streamController.enqueue(new TextEncoder().encode("data: stale\n\n")); } catch { /* already cancelled */ }
    await expect(pending).rejects.toMatchObject({ code: "session_retired_outcome_unknown" });
  });

  it("closes an established Canvas stream when its current generation receives 401", async () => {
    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const source = new ReadableStream<Uint8Array>({ start(controller) { streamController = controller; } });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(source, { status: 200, headers: { "content-type": "text/event-stream" } }))
      .mockResolvedValueOnce(new Response("{}", { status: 401 }));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "test-token"} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    const client = result.current.api!;
    const stream = await client.openWorktreeCanvasWakeStream("wt-1", new AbortController().signal);
    const pending = stream.getReader().read().catch((error: unknown) => error);
    await act(async () => { await expect(client.getGroupContext("wt-1")).rejects.toMatchObject({ status: 401 }); });
    try { streamController.enqueue(new TextEncoder().encode("data: stale\n\n")); } catch { /* already cancelled */ }
    await expect(pending).resolves.toMatchObject({ code: "session_retired_outcome_unknown" });
    expect(result.current.session.status).toBe("invalidated");
  });

  it("aborts an in-flight request and releases its caller when the generation changes", async () => {
    let capturedSignal: AbortSignal | null | undefined;
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      capturedSignal = init?.signal;
      return new Promise<Response>(() => undefined);
    });
    const token = async () => "test-token";
    let sessionKey = "old-session";
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => useWorktreeGroupApi(), { wrapper });
    const request = result.current!.getGroupContext("wt-1").catch((error: unknown) => error);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    sessionKey = "new-session";
    rerender();
    await expect(request).resolves.toMatchObject({ code: "session_retired_outcome_unknown" });
    expect(capturedSignal?.aborted).toBe(true);
  });

  it("propagates a caller abort without invalidating the active generation", async () => {
    let capturedSignal: AbortSignal | null | undefined;
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      capturedSignal = init?.signal;
      return new Promise<Response>(() => undefined);
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "test-token"} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    const controller = new AbortController();
    const request = result.current.api!.getGroupContext("wt-1", controller.signal).catch((error: unknown) => error);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(request).resolves.toMatchObject({ name: "AbortError" });
    expect(capturedSignal?.aborted).toBe(true);
    expect(result.current.session.status).toBe("ready");
  });

  it("stops an established stream on caller abort without invalidating the session", async () => {
    const source = new ReadableStream<Uint8Array>({ start() { /* wait for cancellation */ } });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(source, {
      status: 200, headers: { "content-type": "text/event-stream" },
    }));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "test-token"} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    const controller = new AbortController();
    const stream = await result.current.api!.openWorktreeCanvasWakeStream("wt-1", controller.signal);
    const pending = stream.getReader().read().catch((error: unknown) => error);
    controller.abort();
    await expect(pending).resolves.toMatchObject({ name: "AbortError" });
    expect(result.current.session.status).toBe("ready");
  });

  it("does not return a scoped error whose body completes after its generation retires", async () => {
    let resolveBody!: (body: unknown) => void;
    const body = new Promise<unknown>((resolve) => { resolveBody = resolve; });
    const forbidden = new Response("{}", { status: 403 });
    const readBody = vi.spyOn(forbidden, "json").mockReturnValue(body);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(forbidden);
    const token = async () => "test-token";
    let sessionKey = "old-session";
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => useWorktreeGroupApi(), { wrapper });
    const request = result.current!.getGroupContext("wt-1").catch((error: unknown) => error);
    await waitFor(() => expect(readBody).toHaveBeenCalledTimes(1));
    sessionKey = "new-session";
    rerender();
    await expect(request).resolves.toMatchObject({ status: 0, code: "session_retired_outcome_unknown" });
    resolveBody({ error: { code: "forbidden" } });
  });

  it("bounds pending Group requests and releases them on generation change", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => undefined));
    const token = async () => "test-token";
    let sessionKey = "old-session";
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => useWorktreeGroupApi(), { wrapper });
    const failures: unknown[] = [];
    const requests = Array.from({ length: 140 }, (_, index) =>
      result.current!.getGroupContext(`wt-${index}`).catch((error: unknown) => { failures.push(error); return error; }),
    );
    await waitFor(() => expect(failures.some((error) => (error as { code?: string }).code === "session_capacity_exceeded")).toBe(true));
    expect(fetcher.mock.calls.length).toBeLessThan(140);
    const signals = fetcher.mock.calls.map(([, init]) => init?.signal);
    sessionKey = "new-session";
    rerender();
    await Promise.all(requests);
    expect(signals.every((signal) => signal?.aborted)).toBe(true);
  });

  it("releases generation capacity after completed responses", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response("{}", { status: 200 }));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "test-token"} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result } = renderHook(() => useWorktreeGroupApi(), { wrapper });
    for (let index = 0; index < 140; index += 1) {
      await expect(result.current!.getGroupContext(`wt-${index}`)).resolves.toEqual({});
    }
    expect(fetcher).toHaveBeenCalledTimes(140);
  });

  it("invalidates the same session generation when a replaced client reports a 401", async () => {
    let resolveOld!: (response: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    const oldFetcher = vi.fn<typeof fetch>().mockReturnValue(oldResponse);
    const currentFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 200 }));
    const token = async () => "test-token";
    let fetcher: typeof fetch = oldFetcher;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey="same-session" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    const oldClient = result.current.api!;
    let oldRequest!: Promise<unknown>;
    act(() => { oldRequest = oldClient.getGroupContext("wt-old").catch((error: unknown) => error); });
    await waitFor(() => expect(oldFetcher).toHaveBeenCalledTimes(1));

    fetcher = currentFetcher;
    rerender();
    const currentClient = result.current.api!;
    expect(currentClient).not.toBe(oldClient);
    await act(async () => { resolveOld(new Response("{}", { status: 401 })); await oldRequest; });
    expect(result.current.session.status).toBe("invalidated");
    expect(result.current.api).toBeNull();
    await expect(currentClient.getGroupContext("wt-current")).rejects.toMatchObject({ status: 401 });
    expect(currentFetcher).not.toHaveBeenCalled();
  });

  it("rejects a same-generation success that arrives after another client reports 401", async () => {
    let resolveOld!: (response: Response) => void;
    let resolveCurrent!: (response: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    const currentResponse = new Promise<Response>((resolve) => { resolveCurrent = resolve; });
    const oldFetcher = vi.fn<typeof fetch>().mockReturnValue(oldResponse);
    const currentFetcher = vi.fn<typeof fetch>().mockReturnValue(currentResponse);
    const token = async () => "test-token";
    let fetcher: typeof fetch = oldFetcher;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey="same-session" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    let oldRequest!: Promise<unknown>;
    act(() => { oldRequest = result.current.api!.getGroupContext("wt-old").catch((error: unknown) => error); });
    await waitFor(() => expect(oldFetcher).toHaveBeenCalledTimes(1));
    fetcher = currentFetcher;
    rerender();
    const currentClient = result.current.api!;
    let currentRequest!: Promise<unknown>;
    act(() => { currentRequest = currentClient.getGroupContext("wt-current").catch((error: unknown) => error); });
    await waitFor(() => expect(currentFetcher).toHaveBeenCalledTimes(1));

    await act(async () => { resolveOld(new Response("{}", { status: 401 })); await oldRequest; });
    expect(result.current.session.status).toBe("invalidated");
    await act(async () => { resolveCurrent(new Response(JSON.stringify({ stale: true }), { status: 200 })); });
    await expect(currentRequest).resolves.toMatchObject({ status: 0, code: "session_retired_outcome_unknown" });
    expect(result.current.api).toBeNull();
    await expect(currentClient.getGroupContext("wt-current")).rejects.toMatchObject({ status: 401 });
    expect(currentFetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects a delayed response body when the same generation becomes invalidated", async () => {
    let resolveOld!: (response: Response) => void;
    let resolveBody!: (body: unknown) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    const body = new Promise<unknown>((resolve) => { resolveBody = resolve; });
    const pendingResponse = new Response("{}", { status: 200 });
    const readBody = vi.spyOn(pendingResponse, "json").mockReturnValue(body);
    const oldFetcher = vi.fn<typeof fetch>().mockReturnValue(oldResponse);
    const currentFetcher = vi.fn<typeof fetch>().mockResolvedValue(pendingResponse);
    const token = async () => "test-token";
    let fetcher: typeof fetch = oldFetcher;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey="same-session" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    let oldRequest!: Promise<unknown>;
    act(() => { oldRequest = result.current.api!.getGroupContext("wt-old").catch((error: unknown) => error); });
    await waitFor(() => expect(oldFetcher).toHaveBeenCalledTimes(1));
    fetcher = currentFetcher;
    rerender();
    let currentRequest!: Promise<unknown>;
    act(() => { currentRequest = result.current.api!.getGroupContext("wt-current").catch((error: unknown) => error); });
    await waitFor(() => expect(readBody).toHaveBeenCalledTimes(1));

    await act(async () => { resolveOld(new Response("{}", { status: 401 })); await oldRequest; });
    expect(result.current.session.status).toBe("invalidated");
    await expect(currentRequest).resolves.toMatchObject({ status: 0, code: "session_retired_outcome_unknown" });
    await act(async () => { resolveBody({ stale: true }); });
    expect(result.current.api).toBeNull();
  });

  it.each([200, 403, 500])("ignores a retired generation's delayed %i response", async (status) => {
    let resolveOld!: (response: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    const oldFetcher = vi.fn<typeof fetch>().mockReturnValue(oldResponse);
    const currentFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 200 }));
    const token = async () => "test-token";
    let sessionKey = "session-old";
    let fetcher: typeof fetch = oldFetcher;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    let oldRequest!: Promise<unknown>;
    act(() => { oldRequest = result.current.api!.getGroupContext("wt-old").catch((error: unknown) => error); });
    await waitFor(() => expect(oldFetcher).toHaveBeenCalledTimes(1));

    sessionKey = "session-current";
    fetcher = currentFetcher;
    rerender();
    await act(async () => { resolveOld(new Response("{}", { status })); });
    await expect(oldRequest).resolves.toMatchObject({ status: 0, code: "session_retired_outcome_unknown" });
    expect(result.current.session.status).toBe("ready");
    await expect(result.current.api!.getGroupContext("wt-current")).resolves.toEqual({});
    expect(currentFetcher).toHaveBeenCalledTimes(1);
  });

  it("does not recover an invalidated generation when only the client configuration changes", async () => {
    const token = async () => "test-token";
    let sessionKey = "session-1";
    let fetcher: typeof fetch = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 401 }));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey={sessionKey} fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result, rerender } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    await act(async () => { await expect(result.current.api!.getGroupContext("wt-1")).rejects.toMatchObject({ status: 401 }); });
    expect(result.current.session.status).toBe("invalidated");
    const replacementFetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 200 }));
    fetcher = replacementFetcher;
    rerender();
    expect(result.current.session.status).toBe("invalidated");
    expect(result.current.api).toBeNull();
    expect(replacementFetcher).not.toHaveBeenCalled();

    sessionKey = "session-2";
    rerender();
    expect(result.current.session.status).toBe("ready");
    await expect(result.current.api!.getGroupContext("wt-1")).resolves.toEqual({});
    expect(replacementFetcher).toHaveBeenCalledTimes(1);
  });

  it("keeps the Group session available after a scoped 403", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("{}", { status: 403 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    const token = async () => "test-token";
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={token} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );
    const { result } = renderHook(() => ({ api: useWorktreeGroupApi(), session: useWorktreeGroupSessionState() }), { wrapper });
    await act(async () => { await expect(result.current.api!.getGroupContext("wt-denied")).rejects.toMatchObject({ status: 403 }); });
    expect(result.current.session.status).toBe("ready");
    await expect(result.current.api!.getGroupContext("wt-allowed")).resolves.toEqual({});
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("loads scoped Canvas data and starts the outbox poller for the Canvas app", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://localhost").pathname;
      if (path.endsWith("/group-context")) {
        return new Response(JSON.stringify({
          group_context: { worktree_id: "wt-1", project_id: "project-1" },
          worktree: { id: "wt-1", project_id: "project-1", name: "Agent WT", branch: "codex/agent", human_state: "active", archived: false },
        }), { status: 200 });
      }
      if (path.endsWith("/work-items")) {
        return new Response(JSON.stringify({ worktree_id: "wt-1", project_id: "project-1", work_items: [] }), { status: 200 });
      }
      if (path.endsWith("/canvases")) {
        return new Response(JSON.stringify({
          worktree_id: "wt-1", project_id: "project-1", canvases: [
            {
              canvas_id: "canvas-1", title: "First Canvas", version: 2,
              document: { version: 2, viewport: { x: 4, y: 5, zoom: 1.2 }, frames: [], connectors: [] },
            },
            {
              canvas_id: "canvas-2", title: "Selected Canvas", version: 3,
              document: { version: 3, viewport: { x: 40, y: 50, zoom: 1.4 }, frames: [], connectors: [] },
            },
          ],
        }), { status: 200 });
      }
      if (path.endsWith("/elements")) {
        return new Response(JSON.stringify({
          worktree_id: "wt-1", canvas_id: "canvas-2", elements: [{
            element_id: "element-1", version: 1, kind: "sticky_note", x: 10, y: 20, width: 120, height: 80,
            rotation: 0, z_index: 1, content: { text: "API-backed" }, locked: false, hidden: false, entity_ref: null,
          }],
        }), { status: 200 });
      }
      if (path.endsWith("/canvas-events")) {
        return new Response(JSON.stringify({ events: [], has_more: false, next_offset: "0" }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { code: "unexpected_route" } }), { status: 404 });
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "canvas-user-jwt"} sessionKey="canvas-session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );

    const { result } = renderHook(() => useWorktreeGroupProjection("wt-1", true, 0, "canvas-2"), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("live"));
    await waitFor(() => expect(fetcher.mock.calls.some(([input]) => String(input).includes("/worktrees/wt-1/canvas-events"))).toBe(true));

    expect(result.current).toMatchObject({
      mode: "live",
      canvases: [{ id: "canvas-1" }, { id: "canvas-2" }],
      canvas: { id: "canvas-2", version: 3, viewport: { x: 40, y: 50, zoom: 1.4 } },
      elements: [{ id: "element-1", canvas_id: "canvas-2", content: { text: "API-backed" } }],
      connectors: [],
    });
  });

  it("fails closed instead of displaying seed data when session is missing", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => null} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );

    const { result } = renderHook(() => useWorktreeGroupProjection("wt-1", false), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("error"));

    expect(result.current).toMatchObject({ mode: "error", message: "Group API requires an authenticated user session." });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects a GroupContext from another Project", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://localhost").pathname;
      if (path.endsWith("/group-context")) {
        return new Response(JSON.stringify({
          group_context: { worktree_id: "wt-1", project_id: "project-other" },
          worktree: { id: "wt-1", project_id: "project-1", name: "Agent WT", branch: "codex/agent", human_state: "active", archived: false },
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ worktree_id: "wt-1", project_id: "project-1", work_items: [] }), { status: 200 });
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorktreeGroupApiProvider getAccessToken={async () => "user-jwt"} sessionKey="session-1" fetcher={fetcher}>{children}</WorktreeGroupApiProvider>
    );

    const { result } = renderHook(() => useWorktreeGroupProjection("wt-1", false), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("error"));
    expect(result.current).toMatchObject({ mode: "error", message: "GroupContext Project does not match the requested Worktree." });
  });
});
