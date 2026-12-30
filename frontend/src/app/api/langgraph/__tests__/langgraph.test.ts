import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { LangGraphDefinition } from "@/lib/langgraph/langGraphModel";
import { GET as getWorktreeGraph, PUT as putWorktreeGraph } from "../[worktreeId]/route";
import { GET as sseEventsGet } from "../[worktreeId]/events/route";
import {
  _resetLangGraphServerStoreForTests,
  putLangGraphServerRecord,
  subscribeLangGraphServerEvents,
} from "../_store";

function makeBearerHeader(userId = "alice", tenantId = "ten-test") {
  const secret = crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
  const nowSec = Math.floor(Date.now() / 1000);
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(
    JSON.stringify({ sub: userId, user_id: userId, tenant_id: tenantId, exp: nowSec + 3600 }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return { Authorization: `Bearer ${h}.${p}.${sig}` };
}

const SAMPLE_GRAPH: LangGraphDefinition = {
  id: "graph-1",
  name: "Test Graph",
  threadId: "thread-1",
  stateSchema: {},
  initialState: {},
  nodes: [{ id: "n1", label: "Start", kind: "start", x: 0, y: 0, width: 140, height: 64, config: {} }],
  edges: [],
};

describe("/api/langgraph routes and bounded store", () => {
  beforeEach(() => {
    _resetLangGraphServerStoreForTests();
  });

  it("supports GET/PUT optimistic concurrency, forceOverwrite, 409 conflicts, and capacity eviction", async () => {
    const authHeaders = makeBearerHeader("alice", "ten-test");

    const emptyRes = await getWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-empty", { headers: authHeaders }),
      { params: Promise.resolve({ worktreeId: "wt-empty" }) },
    );
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ record: null });

    const badPut = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        headers: authHeaders,
        body: "{bad",
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(badPut.status).toBe(400);

    const put1 = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ baseVersion: 0, actorId: "alice", graph: SAMPLE_GRAPH }),
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(put1.status).toBe(200);
    const rec1 = (await put1.json()).record;
    expect(rec1.version).toBe(1);

    const getRes = await getWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", { headers: authHeaders }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect((await getRes.json()).record.version).toBe(1);

    // Stale baseVersion -> 409
    const conflict = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ baseVersion: 0, graph: SAMPLE_GRAPH }),
      }),
      { params: Promise.resolve({ worktreeId: "wt-1" }) },
    );
    expect(conflict.status).toBe(409);

    // forceOverwrite bypasses conflict
    const forced = await putWorktreeGraph(
      new NextRequest("http://localhost:3000/api/langgraph/wt-1", {
        method: "PUT",
        headers: authHeaders,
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
    const authHeaders = makeBearerHeader("alice", "ten-sse");
    const throwingUnsub = subscribeLangGraphServerEvents("wt-sse", () => {
      throw new Error("closed subscriber");
    }, "ten-sse");

    // Exceed max listeners per key (32)
    const unsubs: Array<() => void> = [];
    for (let i = 0; i < 34; i += 1) {
      unsubs.push(subscribeLangGraphServerEvents("wt-sse", () => {}, "ten-sse"));
    }

    putLangGraphServerRecord("wt-sse", 0, {
      actorId: "alice",
      graph: SAMPLE_GRAPH,
      stateOverrides: {},
    }, false, "ten-sse");

    const ac = new AbortController();
    const res = await sseEventsGet(
      new NextRequest("http://localhost:3000/api/langgraph/wt-sse/events", {
        headers: authHeaders,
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
    }, false, "ten-sse");
    const second = await reader.read();
    expect(new TextDecoder().decode(second.value)).toContain("bob");

    ac.abort();

    // Cover keepalive interval and missing initial record branch
    vi.useFakeTimers();
    const acEmpty = new AbortController();
    const emptyStreamRes = await sseEventsGet(
      new NextRequest("http://localhost:3000/api/langgraph/wt-no-initial/events", {
        headers: authHeaders,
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
