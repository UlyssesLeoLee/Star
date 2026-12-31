import { beforeEach, describe, expect, it } from "vitest";
import { starEventBus } from "@/lib/events/starEventBus";
import {
  analyzeGraphCyclesTarjan,
  executeSuperstepWaves,
  planParallelSupersteps,
} from "@/lib/langgraph/graphAlgorithms";
import {
  _clearNodeExecutorRegistryForTests,
  listRegisteredNodeExecutors,
  registerLangGraphNodeExecutor,
} from "@/lib/langgraph/nodeExecutorRegistry";
import { executeStarLangGraph } from "@/lib/langgraph/starLangGraphOrchestrator";
import type { LangGraphDefinition } from "@/lib/langgraph/langGraphModel";
import {
  fuseRankingsRrf,
  LruCache,
  scoreBm25Documents,
} from "@/lib/search/hybridRrfEngine";
import {
  computeTextEmbedding,
  searchSimilarWorkItems,
} from "@/lib/search/vectorRagEngine";
import { mergeRecordThreeWay } from "@/lib/security/threeWayMerge";
import { TenantConcurrencyCoordinator } from "@/lib/security/concurrencyLock";
import { CanvasQuadTree, type SpatialItem } from "@/lib/canvas/quadTree";
import type { WorkItem } from "@/types/ids";

describe("Architecture Decoupling & Core Algorithms Suite", () => {
  beforeEach(() => {
    starEventBus._resetForTests();
    _clearNodeExecutorRegistryForTests();
  });

  it("delivers domain events on starEventBus while isolating throwing subscribers", () => {
    const received: string[] = [];
    starEventBus.on("officeDoc.updated", () => {
      throw new Error("broken subscriber");
    });
    starEventBus.on("officeDoc.updated", (p) => {
      received.push(`${p.docId}:v${p.version}`);
    });

    starEventBus.emit("officeDoc.updated", {
      docId: "doc-1",
      title: "Architecture Spec",
      version: 2,
    });

    expect(received).toEqual(["doc-1:v2"]);
    expect(starEventBus.getRecentEvents(5)).toHaveLength(1);
  });

  it("detects unguarded infinite cycles via Tarjan SCC while permitting router-guarded feedback loops", () => {
    const deadGraph: LangGraphDefinition = {
      id: "g-dead",
      name: "Dead Cycle Graph",
      nodes: [
        { id: "n1", kind: "start", label: "Start", config: {} },
        { id: "n2", kind: "agent", label: "A", config: {} },
        { id: "n3", kind: "tool", label: "B", config: {} },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n3" },
        { id: "e3", source: "n3", target: "n2" }, // no exit, no router guard!
      ],
      initialState: {},
    };
    const deadAnalysis = analyzeGraphCyclesTarjan(deadGraph);
    expect(deadAnalysis.isSafeToExecute).toBe(false);
    expect(deadAnalysis.deadCycles).toHaveLength(1);

    const safeLoopGraph: LangGraphDefinition = {
      id: "g-safe",
      name: "Guarded Retry Loop",
      nodes: [
        { id: "n1", kind: "start", label: "Start", config: {} },
        { id: "n2", kind: "agent", label: "Worker", config: {} },
        { id: "n3", kind: "router", label: "Verify Router", config: {} },
        { id: "n4", kind: "end", label: "Done", config: {} },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n3" },
        { id: "e3", source: "n3", target: "n2" }, // bounded retry
        { id: "e4", source: "n3", target: "n4" }, // exit edge
      ],
      initialState: {},
    };
    const safeAnalysis = analyzeGraphCyclesTarjan(safeLoopGraph);
    expect(safeAnalysis.isSafeToExecute).toBe(true);
    expect(safeAnalysis.components).toHaveLength(1);
    expect(safeAnalysis.deadCycles).toHaveLength(0);
  });

  it("plans and executes parallel fan-out Superstep DAG waves and dispatches plugin NodeExecutors", async () => {
    const dag: LangGraphDefinition = {
      id: "g-dag",
      name: "Parallel Fan-Out DAG",
      nodes: [
        { id: "start", kind: "start", label: "Start", config: {} },
        { id: "branch-a", kind: "agent", label: "Branch A", config: {} },
        { id: "branch-b", kind: "agent", label: "Branch B", config: {} },
        { id: "join", kind: "end", label: "Join", config: {} },
      ],
      edges: [
        { id: "e1", source: "start", target: "branch-a" },
        { id: "e2", source: "start", target: "branch-b" },
        { id: "e3", source: "branch-a", target: "join" },
        { id: "e4", source: "branch-b", target: "join" },
      ],
      initialState: {},
    };

    const plan = planParallelSupersteps(dag);
    expect(plan.maxParallelism).toBe(2);
    expect(plan.waves).toHaveLength(3);
    expect(plan.waves[1].parallelizable).toBe(true);
    expect(plan.waves[1].nodeIds.sort()).toEqual(["branch-a", "branch-b"]);

    const waveResults = await executeSuperstepWaves(plan, async (id, wave) => `${id}@w${wave}`);
    expect(waveResults.get("branch-a")).toBe("branch-a@w1");
    expect(waveResults.get("branch-b")).toBe("branch-b@w1");
    expect(waveResults.get("join")).toBe("join@w2");

    // Verify plugin NodeExecutorRegistry integrates directly with executeStarLangGraph
    registerLangGraphNodeExecutor("custom_plugin_test", async () => ({
      statePatch: { pluginExecuted: true },
      note: "Executed via decoupled plugin registry",
    }));
    expect(listRegisteredNodeExecutors()).toContain("custom_plugin_test");

    const pluginGraph: LangGraphDefinition = {
      id: "g-plugin",
      name: "Plugin Graph",
      nodes: [
        { id: "s", kind: "start", label: "Start", config: {} },
        { id: "p", kind: "tool", label: "Plugin", config: { adapter: "custom_plugin_test" } },
        { id: "e", kind: "end", label: "End", config: {} },
      ],
      edges: [
        { id: "e1", source: "s", target: "p" },
        { id: "e2", source: "p", target: "e" },
      ],
      initialState: {},
    };
    const run = await executeStarLangGraph({ graph: pluginGraph, source: "canvas" });
    expect(run.status).toBe("completed");
    expect(run.state.pluginExecuted).toBe(true);
  });

  it("accelerates RAG with O(1) LRU cache and Hybrid BM25 + Vector RRF fusion", () => {
    const cache = new LruCache<string, number>(2);
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.get("a")).toBe(1); // promotes 'a'
    cache.set("c", 3); // evicts 'b'
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);

    // LRU caching returns identical reference on repeat embedding call
    const v1 = computeTextEmbedding("Neon FORCE ROW LEVEL SECURITY", 128);
    const v2 = computeTextEmbedding("Neon FORCE ROW LEVEL SECURITY", 128);
    expect(v1).toBe(v2);

    const bm25 = scoreBm25Documents("JWT_PUBLIC_KEY_PEM RS256", [
      { id: "doc-auth", text: "Verify RS256 JWT_PUBLIC_KEY_PEM in Edge proxy.ts" },
      { id: "doc-ui", text: "Kanban drag and drop color theme styling" },
    ]);
    expect(bm25[0]?.id).toBe("doc-auth");

    const fused = fuseRankingsRrf([
      { ids: ["doc-ui", "doc-auth"], weight: 0.5 },
      { ids: ["doc-auth", "doc-ui"], weight: 1.0 },
    ]);
    expect(fused[0]?.id).toBe("doc-auth");

    const mockItems: WorkItem[] = [
      {
        id: "wi-1",
        key: "SEC-1",
        tenant_id: "t1",
        project_id: "p1",
        title: "Harden RS256 JWT_PUBLIC_KEY_PEM Edge auth",
        description: "Verify SPKI signatures",
        kind: "task",
        status: "done",
        priority: "p0",
        reporter_id: "u1",
        labels: ["security"],
        created_at: "",
        updated_at: "",
      },
      {
        id: "wi-2",
        key: "UI-2",
        tenant_id: "t1",
        project_id: "p1",
        title: "Update button border radius on sidebar",
        description: "Visual polish",
        kind: "task",
        status: "done",
        priority: "p2",
        reporter_id: "u1",
        labels: ["ui"],
        created_at: "",
        updated_at: "",
      },
    ];
    const matches = searchSimilarWorkItems("RS256 JWT_PUBLIC_KEY_PEM", mockItems, { topK: 2 });
    expect(matches[0]?.item.id).toBe("wi-1");
  });

  it("auto-merges disjoint fields in 3-Way Merge, detects conflicts, and evicts Min-Heap leases in O(log M)", () => {
    const base = { title: "Spec", status: "todo", priority: "p1" };
    const local = { title: "Spec v2", status: "todo", priority: "p1" };
    const remote = { title: "Spec", status: "in_progress", priority: "p1" };
    const cleanMerge = mergeRecordThreeWay(base, local, remote);
    expect(cleanMerge.ok).toBe(true);
    expect(cleanMerge.merged).toEqual({
      title: "Spec v2",
      status: "in_progress",
      priority: "p1",
    });

    const conflictMerge = mergeRecordThreeWay(
      base,
      { ...base, title: "Alice Title" },
      { ...base, title: "Bob Title" },
    );
    expect(conflictMerge.ok).toBe(false);
    expect(conflictMerge.conflicts).toHaveLength(1);
    expect(conflictMerge.conflicts[0]?.field).toBe("title");

    // Min-Heap O(log M) expiry verification across 200 leases
    const coord = new TenantConcurrencyCoordinator();
    const t0 = 1_750_000_000_000;
    for (let i = 0; i < 200; i += 1) {
      coord.acquireLease({
        tenantId: "t1",
        resourceType: "card",
        resourceId: `c-${i}`,
        actorId: "alice",
        ttlMs: 1_000 + i * 10,
        nowMs: t0,
      });
    }
    // After 5 seconds all 200 leases are expired; Bob acquires c-0 immediately
    const takeover = coord.acquireLease({
      tenantId: "t1",
      resourceType: "card",
      resourceId: "c-0",
      actorId: "bob",
      nowMs: t0 + 5_000,
    });
    expect(takeover.ok).toBe(true);
  });

  it("matches exact brute-force spatial queries on CanvasQuadTree across 500 nodes", () => {
    const items: SpatialItem<string>[] = [];
    for (let i = 0; i < 500; i += 1) {
      items.push({
        id: `n-${i}`,
        x: (i * 137) % 4000,
        y: (i * 293) % 4000,
        width: 120,
        height: 80,
        data: `node-${i}`,
      });
    }
    const tree = CanvasQuadTree.buildFromItems(items);
    const viewport = { x: 800, y: 1000, width: 900, height: 700 };
    const qtHits = tree
      .queryRange(viewport)
      .map((i) => i.id)
      .sort();
    const bruteHits = items
      .filter(
        (a) =>
          a.x <= viewport.x + viewport.width &&
          a.x + a.width >= viewport.x &&
          a.y <= viewport.y + viewport.height &&
          a.y + a.height >= viewport.y,
      )
      .map((i) => i.id)
      .sort();

    expect(qtHits).toEqual(bruteHits);
    expect(qtHits.length).toBeGreaterThan(0);

    const sample = items[42];
    const pointHits = tree.queryPoint(sample.x + 10, sample.y + 10);
    expect(pointHits.some((h) => h.id === sample.id)).toBe(true);
  });
});
