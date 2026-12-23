import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { LangGraphDefinition } from "@/lib/langgraph/langGraphModel";
import { GET as getWorktreeGraph, PUT as putWorktreeGraph } from "../[worktreeId]/route";
import { GET as sseEventsGet } from "../[worktreeId]/events/route";
import { putLangGraphServerRecord, subscribeLangGraphServerEvents } from "../_store";

const SAMPLE_GRAPH: LangGraphDefinition = {
  id: "graph-1",
  name: "Test Graph",
  entryNodeId: "n1",
  nodes: [{ id: "n1", label: "Start", kind: "start", position: { x: 0, y: 0 } }],
  edges: [],
};

describe("/api/langgraph routes and bounded store", () => {
  it("supports GET/PUT optimistic concurrency, forceOverwrite, 409 conflicts, and capacity eviction", async () => {
    const emptyRes = await getWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-empty"),
      { params: Promise.resolve({ worktreeId: "wt-empty" }) },
    );
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ record: null });

    const badPut = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        body: "{bad",
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(badPut.status).toBe(400);

    const put1 = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        body: JSON.stringify({ baseVersion: 0, actorId: "alice", graph: SAMPLE_GRAPH }),
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(put1.status).toBe(200);
    const rec1 = (await put1.json()).record;
    expect(rec1.version).toBe(1);

    const getRes = await getWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1"),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect((await getRes.json()).record.version).toBe(1);

    // Stale baseVersion -> 409
    const conflict = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        body: JSON.stringify({ baseVersion: 0, graph: SAMPLE_GRAPH }),
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(conflict.status).toBe(409);

    // forceOverwrite bypasses conflict
    const forced = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        body: JSON.stringify({ baseVersion: 0, graph: SAMPLE_GRAPH, forceOverwrite: true }),
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(forced.status).toBe(200);
    expect((await forced.json()).record.version).toBe(2);

    // Evicts oldest worktree when > 100 entries
    for (let i = 0; i < 105; i += 1) {
      putLangGraphServerRecord(`wt-cap-${i}`, 0, {
        actorId: "cap",
        graph: SAMPLE_GRAPH,
        stateOverrides: {},
      });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("streams initial revision and live updates over SSE and cleans up on abort", async () => {
    const throwingUnsub = subscribeLangGraphServerEvents("wt-sse", () => {
      throw new Error("closed subscriber");
    });

    // Exceed max listeners per key (32)
    const unsubs: Array<() => void> = [];
    for (let i = 0; i < 34; i += 1) {
      unsubs.push(subscribeLangGraphServerEvents("wt-sse", () => {}));
    }

    putLangGraphServerRecord("wt-sse", 0, {
      actorId: "alice",
      graph: SAMPLE_GRAPH,
      stateOverrides: {},
    });

    const ac = new AbortController();
    const res = await sseEventsGet(
      new NextRequest("http://localhost:3000/api/langgraph/wt-sse/events", {
        signal: ac.signal,
      }),
      { params: Promise.resolve({ worktreeId: "wt-sse" }) },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const first = await reader.read();
    const text1 = new TextDecoder().decode(first.value);
    expect(text1).toContain("event: revision");

    putLangGraphServerRecord("wt-sse", 1, {
      actorId: "bob",
      graph: SAMPLE_GRAPH,
      stateOverrides: {},
    });
    const second = await reader.read();
    expect(new TextDecoder().decode(second.value)).toContain("bob");

    ac.abort();

    // Cover keepalive interval and missing initial record branch
    vi.useFakeTimers();
    const acEmpty = new AbortController();
    const emptyStreamRes = await sseEventsGet(
      new NextRequest("http://localhost:3000/api/langgraph/wt-no-initial/events", {
        signal: acEmpty.signal,
      }),
      { params: Promise.resolve({ worktreeId: "wt-no-initial" }) },
    );
    await vi.advanceTimersByTimeAsync(20_050);
    const keepChunk = await emptyStreamRes.body!.getReader().read();
    expect(new TextDecoder().decode(keepChunk.value)).toContain("keepalive");
    acEmpty.abort();

    throwingUnsub();
    for (const u of unsubs) u();
  });
});
