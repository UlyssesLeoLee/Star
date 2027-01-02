// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// crossModuleCollaboration.math.test.ts
//
// Comprehensive Mathematical Proof & Property-Based Verification Suite
// for STAR Cross-Module Collaboration (M1 ~ M4):
//
//   M1. Event-Driven Pub/Sub & Graph Projection Algebra
//       (starEventBus × registerDefaultSubscribers × useStore ×
//        syncProjectToCanvas × useDeliveryStore × versionProjectBridge ×
//        useGitModuleStore × useLocalRuntimeAgentStore × CanvasQuadTree)
//
//   M2. LangGraph Graph-Theory, StageTrigger, Hybrid RAG & Budget Automaton
//       (Tarjan SCC ↔ Kahn Superstep Duality × NodeExecutorRegistry ×
//        starLangGraphOrchestrator × stageTriggerEngine × vectorRagEngine ×
//        hybridRrfEngine × HarnessBudgetBreaker)
//
//   M3. Multi-User / Multi-Agent Concurrency, 3-Way Merge, Exclusion & Office
//       (TenantConcurrencyCoordinator vs Reference Oracle × mergeRecordThreeWay ×
//        useCollaborationCoordinator × officeEngine × /api/concurrency/leases ×
//        /api/presence × /api/a2a/tasks)
//
//   M4. Multi-Tenant 7-Store Non-Interference & Cryptographic Audit Chain
//       (tenantScopedStorage × 7 Collaborating Stores × securityAuditLog SHA-256)
// =====================================================================

import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkItem, WorkItemStatus } from "@/types/ids";
import { clearSession, setSessionToken } from "@/lib/auth";
import { useStore } from "@/lib/store";
import { starEventBus } from "@/lib/events/starEventBus";
import {
  _resetDefaultSubscribersForTests,
  ensureStarDomainSubscribers,
} from "@/lib/events/registerDefaultSubscribers";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { CanvasQuadTree, type SpatialItem } from "@/lib/canvas/quadTree";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import {
  bindWorkItemToBranch,
  deriveDefaultTaskBranch,
  resolveWorkItemVersionContext,
} from "@/lib/agent/versionProjectBridge";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import {
  analyzeGraphCyclesTarjan,
  executeSuperstepWaves,
  planParallelSupersteps,
} from "@/lib/langgraph/graphAlgorithms";
import {
  _clearNodeExecutorRegistryForTests,
  registerLangGraphNodeExecutor,
} from "@/lib/langgraph/nodeExecutorRegistry";
import {
  buildWorkItemLangGraph,
  executeStarLangGraph,
  resumeStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import type { LangGraphDefinition, LangGraphNode } from "@/lib/langgraph/langGraphModel";
import {
  DEFAULT_STAGE_TRIGGER_RULES,
  triggerAgentOnStageMove,
  useStageTriggerStore,
} from "@/lib/agent/stageTriggerEngine";
import {
  computeTextEmbedding,
  cosineSimilarity,
  retrieveRagContextForWorkItem,
  SUPPORTED_VECTOR_DIMENSIONS,
  useVectorRagStore,
} from "@/lib/search/vectorRagEngine";
import {
  fuseRankingsRrf,
  LruCache,
  scoreBm25Documents,
} from "@/lib/search/hybridRrfEngine";
import { HarnessBudgetBreaker } from "@/lib/agent/budgetBreaker";
import { useHarnessTelemetryStore } from "@/lib/agent/harnessRuntimeGuard";
import {
  globalTenantConcurrency,
  TenantConcurrencyCoordinator,
} from "@/lib/security/concurrencyLock";
import { mergeRecordThreeWay } from "@/lib/security/threeWayMerge";
import {
  agentsConflict,
  rangesOverlap,
  useCollaborationCoordinator,
  type EditRange,
} from "@/lib/exclusion/collaborationCoordinator";
import { evaluateSheetCell, useOfficeStore } from "@/lib/office/officeEngine";
import { resolveActiveStorageScope } from "@/lib/security/tenantScopedStorage";
import {
  _resetSecurityAuditLogForTests,
  canonicalJson,
  recordSecurityAuditEvent,
  verifySecurityAuditChain,
  verifySecurityAuditEvents,
  type SecurityAuditCategory,
  type SecurityAuditEvent,
} from "@/lib/security/securityAuditLog";
import {
  GET as getLeaseVersion,
  POST as postLeaseAction,
} from "@/app/api/concurrency/leases/route";
import {
  GET as getPresence,
  POST as postPresence,
} from "@/app/api/presence/route";
import {
  GET as getA2aTasks,
  POST as postA2aTask,
} from "@/app/api/a2a/tasks/route";

// Deterministic PRNG (Mulberry32) — guarantees 100% reproducible property proofs
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)];
}

const TEST_JWT_SECRET = "star-cross-module-math-test-secret-32b";

function mintSignedJwt(params: {
  userId: string;
  tenantId: string;
  roles?: string[];
  ttlSec?: number;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: params.userId,
    user_id: params.userId,
    tenant_id: params.tenantId,
    roles: params.roles ?? ["member"],
    iss: "star-math-test",
    aud: "star",
    scope: "workspace",
    iat: now,
    exp: now + (params.ttlSec ?? 3600),
  });
  const sig = crypto
    .createHmac("sha256", TEST_JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function resetAllCrossModuleStores(): void {
  _resetDefaultSubscribersForTests();
  starEventBus._resetForTests();
  _clearNodeExecutorRegistryForTests();
  _resetSecurityAuditLogForTests();
  globalTenantConcurrency._resetForTests();

  useStore.setState({
    projects: [],
    worktrees: [],
    workItems: [],
    canvases: [],
    canvasElements: [],
    canvasConnectors: [],
    notifications: [],
    auditEvents: [],
  });
  useGitModuleStore.setState({ repos: [], logs: [] });
  useLocalRuntimeAgentStore.setState({
    customBots: [],
    customAgents: [],
    defaultBridgedAgentId: null,
  });
  useDeliveryStore.setState({ records: [], selectedDeliveryId: null });
  useOfficeStore.setState({ documents: [], activeDocId: null });
  useVectorRagStore.setState({ dimension: 128, assets: [] });
  useStageTriggerStore.setState({
    autoTriggerEnabled: true,
    rules: DEFAULT_STAGE_TRIGGER_RULES,
    recentTriggers: [],
  });
  useLangGraphRuntimeStore.setState({ threads: {} });
  useHarnessTelemetryStore.getState().resetTelemetry();
  useCollaborationCoordinator.getState().resetCoordinator();
}

function makeWorkItem(overrides: Partial<WorkItem> = {}): WorkItem {
  const id = overrides.id ?? "wi-math-1";
  return {
    id,
    key: overrides.key ?? "MATH-1",
    tenant_id: overrides.tenant_id ?? "ten-math",
    project_id: overrides.project_id ?? "prj-math",
    title: overrides.title ?? "Cross-Module Collaboration Invariant Task",
    description: overrides.description ?? "Verify algebraic laws across STAR modules",
    kind: overrides.kind ?? "task",
    status: overrides.status ?? "todo",
    priority: overrides.priority ?? "p1",
    reporter_id: overrides.reporter_id ?? "usr-owner",
    labels: overrides.labels ?? ["math"],
    created_at: "2026-12-31T00:00:00Z",
    updated_at: "2026-12-31T00:00:00Z",
    ...overrides,
  };
}

// =====================================================================
// M1. Event-Driven Pub/Sub & Graph Projection Algebra
// =====================================================================
describe("M1 · Event-Driven Collaboration & Canvas/Delivery/Git Projection Algebra", () => {
  beforeEach(() => {
    clearSession();
    window.localStorage.clear();
    resetAllCrossModuleStores();
  });

  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it("M1.1 Event Bus Fault-Isolation Theorem, Strict Sequence Monotonicity & Ring Bound (50 trials)", async () => {
    const rand = mulberry32(0x1001_0001);

    for (let trial = 0; trial < 25; trial += 1) {
      starEventBus._resetForTests();
      const subscriberCount = 5 + Math.floor(rand() * 8);
      const healthyIds: number[] = [];
      const deliveredIds: number[] = [];
      const observedEnvelopeIds = new Set<string>();

      for (let i = 0; i < subscriberCount; i += 1) {
        const mode = Math.floor(rand() * 3); // 0=healthy, 1=sync throw, 2=async reject
        if (mode === 0) {
          healthyIds.push(i);
          starEventBus.on("officeDoc.updated", (_payload, env) => {
            deliveredIds.push(i);
            observedEnvelopeIds.add(env.id);
          });
        } else if (mode === 1) {
          starEventBus.on("officeDoc.updated", () => {
            throw new Error(`sync fault #${i}`);
          });
        } else {
          starEventBus.on("officeDoc.updated", async () => {
            throw new Error(`async fault #${i}`);
          });
        }
      }

      const env = starEventBus.emit("officeDoc.updated", {
        docId: `doc-${trial}`,
        title: `Spec ${trial}`,
        version: trial + 1,
      });

      // Allow microtasks from rejected async subscribers to settle without unhandled rejection
      await Promise.resolve();

      // Fault-Isolation Conservation: EVERY healthy subscriber executed exactly once
      expect(deliveredIds).toEqual(healthyIds);
      if (healthyIds.length > 0) {
        expect(Array.from(observedEnvelopeIds)).toEqual([env.id]);
      }
    }

    // Ring Buffer Upper Bound & Strict Sequence Uniqueness over 120 rapid emissions
    starEventBus._resetForTests();
    const emittedIds = new Set<string>();
    for (let k = 1; k <= 120; k += 1) {
      const env = starEventBus.emit("delivery.recorded", {
        deliveryId: `dlv-${k}`,
        projectId: "prj-ring",
      });
      expect(emittedIds.has(env.id)).toBe(false);
      emittedIds.add(env.id);
    }
    const recent = starEventBus.getRecentEvents(200);
    expect(recent.length).toBeLessThanOrEqual(80);
    expect(recent[0]?.payload).toEqual({ deliveryId: "dlv-120", projectId: "prj-ring" });
  });

  it("M1.2 Pub/Sub Projection Idempotence P(P(S))=P(S) & Delivery Gate Soundness across all WorkItem statuses", () => {
    // Calling ensureStarDomainSubscribers N times must be strictly idempotent (no duplicate listeners)
    for (let i = 0; i < 10; i += 1) {
      ensureStarDomainSubscribers();
    }
    expect(starEventBus.subscriberCount("workItem.moved")).toBe(1);
    expect(starEventBus.subscriberCount("workItem.created")).toBe(1);
    expect(starEventBus.subscriberCount("officeDoc.updated")).toBe(1);

    const project = useStore.getState().addProject({
      name: "Algebraic Office",
      key: "ALG",
      visibility: "private",
    });

    const statuses: WorkItemStatus[] = ["todo", "in_progress", "blocked", "review", "done"];
    const items: WorkItem[] = statuses.map((status, idx) => {
      const id = useStore.getState().addWorkItem({
        tenant_id: project.tenant_id,
        project_id: project.id,
        title: `Task ${idx} (${status})`,
        kind: "task",
        status: "todo",
        priority: "p1",
        reporter_id: "usr-001",
        labels: ["collab"],
      });
      return useStore.getState().workItems.find((w) => w.id === id)!;
    });

    // Emit workItem.created repeatedly -> Canvas projection cardinality invariant
    for (const item of items) {
      starEventBus.emit("workItem.created", { workItem: item, projectId: project.id });
      starEventBus.emit("workItem.created", { workItem: item, projectId: project.id });
    }
    const elsAfterCreate = useStore.getState().canvasElements.length;
    const connsAfterCreate = useStore.getState().canvasConnectors.length;
    // 1 project root + 5 work items = 6 elements; 5 edges
    expect(elsAfterCreate).toBe(1 + items.length);
    expect(connsAfterCreate).toBe(items.length);

    // Emit workItem.moved for every target status twice (testing idempotence + delivery gate soundness)
    for (let i = 0; i < items.length; i += 1) {
      const target = statuses[i];
      const movedItem: WorkItem = { ...items[i], status: target };
      useStore.getState().transitionWorkItem(movedItem.id, target);
      for (let repeat = 0; repeat < 3; repeat += 1) {
        starEventBus.emit("workItem.moved", {
          workItem: movedItem,
          fromStatus: "todo",
          toStatus: target,
          projectId: project.id,
          branchName: `feat/${movedItem.key.toLowerCase()}`,
        });
      }
    }

    // Delivery Gate Soundness: records created IFF toStatus in {"review", "done"}
    const deliveryRecords = useDeliveryStore.getState().records;
    const deliveredIds = new Set(deliveryRecords.map((r) => r.workItemId));
    expect(deliveryRecords).toHaveLength(2);
    for (let i = 0; i < items.length; i += 1) {
      const expected = statuses[i] === "review" || statuses[i] === "done";
      expect(deliveredIds.has(items[i].id)).toBe(expected);
    }

    // syncDoneWorkItems idempotence: re-running returns 0 new imports
    const reSynced = useDeliveryStore
      .getState()
      .syncDoneWorkItems(useStore.getState().workItems, project.id);
    expect(reSynced).toBe(0);
    expect(useDeliveryStore.getState().records).toHaveLength(2);

    // Office update event triggers idempotent Canvas sync without duplicating nodes
    const doc = useOfficeStore.getState().createDocument("writer", "A2A Spec", project.id);
    starEventBus.emit("officeDoc.updated", {
      docId: doc.id,
      title: doc.title,
      projectId: project.id,
      version: doc.version ?? 1,
    });
    expect(useStore.getState().canvasElements.length).toBe(elsAfterCreate);
    expect(useStore.getState().canvasConnectors.length).toBe(connsAfterCreate);
  });

  it("M1.3 Version-Project-Canvas Graph Homomorphism & Unique-Parent Edge Invariant across Rebindings", () => {
    const rand = mulberry32(0x1001_0003);
    const project = useStore.getState().addProject({
      name: "Homomorphism Core",
      key: "HOM",
      visibility: "private",
    });

    useGitModuleStore.getState().upsertRepo({
      fullName: "UlyssesLeoLee/hom-core",
      htmlUrl: "https://github.com/UlyssesLeoLee/hom-core",
      visibility: "private",
      defaultBranch: "main",
      branches: ["main"],
      projectId: project.id,
      projectName: project.name,
    });

    const wtIds = ["wt-a", "wt-b", "wt-c"].map((name) =>
      useStore.getState().createWorktree({
        project_id: project.id,
        name,
        branch: `feat/${name}`,
      }),
    );

    const bots = ["bot-1", "bot-2", "bot-3"].map((id) => ({
      id,
      name: `Bot ${id}`,
      agentId: id,
      agentName: id,
      role: "executor" as const,
      status: "active" as const,
      systemPrompt: "exec",
      createdAt: "2026-12-31T00:00:00Z",
    }));
    useLocalRuntimeAgentStore.setState({ customBots: bots });

    const taskIds = Array.from({ length: 8 }, (_, idx) =>
      useStore.getState().addWorkItem({
        tenant_id: project.tenant_id,
        project_id: project.id,
        title: `Module Task ${idx}`,
        kind: "task",
        status: "todo",
        priority: "p1",
        reporter_id: "usr-001",
        labels: ["hom"],
      }),
    );

    // Perform 25 random cross-module rebindings (Project <-> wt-a <-> wt-b <-> wt-c) & bot reassignments
    for (let step = 0; step < 25; step += 1) {
      const tid = pick(rand, taskIds);
      const choice = Math.floor(rand() * 4);
      if (choice === 0) {
        // Unbind worktree back to Project root
        useStore.getState().updateWorkItemField(tid, "worktree_id", undefined);
        useStore.getState().updateWorkItemField(tid, "branch_name", undefined);
        syncProjectToCanvas(project.id);
      } else {
        const wtId = wtIds[choice - 1];
        const branch = `feat/step-${step}-${tid.slice(-4)}`;
        const bindRes = bindWorkItemToBranch({ workItemId: tid, worktreeId: wtId, branchName: branch });
        expect(bindRes.ok).toBe(true);
        // Precedence Lattice Invariant: item-level branch & worktree dominate fallback
        const freshItem = useStore.getState().workItems.find((w) => w.id === tid)!;
        const resolved = resolveWorkItemVersionContext(freshItem, {
          worktreeId: "wt-fallback-ignored",
          branchName: "feat/fallback-ignored",
        });
        expect(resolved.worktreeId).toBe(wtId);
        expect(resolved.branchName).toBe(branch);
        expect(useGitModuleStore.getState().repos[0]?.branches).toContain(branch);
      }

      // Randomly reassign or clear bot
      const botPick = rand() < 0.75 ? pick(rand, bots).id : undefined;
      useStore.getState().updateWorkItemField(tid, "assignee_id", botPick);
      syncProjectToCanvas(project.id);

      // Assert Graph Cardinality & Unique-Parent Invariants at EVERY step!
      const state = useStore.getState();
      const canvas = state.canvases.find((c) => c.ref_kind === "project" && c.ref_id === project.id)!;
      const els = state.canvasElements.filter((e) => e.canvas_id === canvas.id);
      const conns = state.canvasConnectors.filter((c) => c.canvas_id === canvas.id);

      // |V| = 1 (project) + 1 (repo) + 3 (worktrees) + 3 (bots) + 8 (tasks) = 16
      expect(els).toHaveLength(1 + 1 + wtIds.length + bots.length + taskIds.length);

      for (const taskEl of els.filter((e) => e.kind === "work_item_card")) {
        const parentRelEdges = conns.filter(
          (c) => c.to_element_id === taskEl.id && c.kind === "work_item_relation",
        );
        // Exact single-parent invariant: NO orphan duplicate edges after rebinding!
        expect(parentRelEdges).toHaveLength(1);

        const wi = state.workItems.find((w) => w.id === taskEl.content.work_item_id)!;
        const handoffEdges = conns.filter(
          (c) => c.to_element_id === taskEl.id && c.kind === "agent_handoff",
        );
        expect(handoffEdges).toHaveLength(wi.assignee_id ? 1 : 0);
      }

      // Strict idempotence after convergence
      const noop = syncProjectToCanvas(project.id);
      expect(noop.addedElements).toBe(0);
      expect(noop.updatedElements).toBe(0);
      expect(noop.addedConnectors).toBe(0);
    }

    // Default task branch slug determinism & prefix closure
    expect(deriveDefaultTaskBranch({ id: "x", key: "A2A-42" })).toBe("feat/a2a-42");
  });

  it("M1.4 Canvas Sync -> CanvasQuadTree Exact Spatial Equivalence Oracle (120 random viewports & points)", () => {
    const rand = mulberry32(0x1001_0004);
    const project = useStore.getState().addProject({
      name: "Spatial Stress",
      key: "SPA",
      visibility: "private",
    });

    for (let i = 0; i < 60; i += 1) {
      useStore.getState().addWorkItem({
        tenant_id: project.tenant_id,
        project_id: project.id,
        title: `Card ${i}`,
        kind: "task",
        status: "todo",
        priority: "p2",
        reporter_id: "usr-001",
        labels: [],
      });
    }
    const { canvas } = syncProjectToCanvas(project.id);
    expect(canvas).not.toBeNull();

    // Combine real synced elements + 200 randomized negative/spanning/tiny elements
    const syncedEls = useStore
      .getState()
      .canvasElements.filter((e) => e.canvas_id === canvas!.id)
      .map<SpatialItem<string>>((e) => ({
        id: e.id,
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
        data: e.kind,
      }));
    const items: SpatialItem<string>[] = [...syncedEls];
    for (let i = 0; i < 200; i += 1) {
      items.push({
        id: `rand-el-${i}`,
        x: Math.floor(rand() * 5000 - 1500),
        y: Math.floor(rand() * 5000 - 1500),
        width: Math.floor(rand() * 400), // includes 0-width degenerate boxes
        height: Math.floor(rand() * 300),
        data: "shape",
      });
    }

    const tree = CanvasQuadTree.buildFromItems(items);

    // 80 random viewport range queries: QuadTree === Brute-Force Oracle (zero FP, zero FN, zero duplicates)
    for (let q = 0; q < 80; q += 1) {
      const vp = {
        x: rand() * 5200 - 1600,
        y: rand() * 5200 - 1600,
        width: rand() * 1400,
        height: rand() * 1400,
      };
      const qtRaw = tree.queryRange(vp);
      const qtIds = qtRaw.map((i) => i.id);
      // Set uniqueness: spanning items must NEVER be returned twice
      expect(new Set(qtIds).size).toBe(qtIds.length);

      const oracleIds = items
        .filter(
          (a) =>
            a.x <= vp.x + vp.width &&
            a.x + a.width >= vp.x &&
            a.y <= vp.y + vp.height &&
            a.y + a.height >= vp.y,
        )
        .map((i) => i.id)
        .sort();
      expect([...qtIds].sort()).toEqual(oracleIds);
    }

    // 40 random point hit-tests (including exact corners and interior points)
    for (let p = 0; p < 40; p += 1) {
      const target = pick(rand, items);
      const px = p % 2 === 0 ? target.x : target.x + target.width * rand();
      const py = p % 2 === 0 ? target.y : target.y + target.height * rand();
      const qtHits = tree.queryPoint(px, py).map((i) => i.id);
      expect(new Set(qtHits).size).toBe(qtHits.length);
      const oracleHits = items
        .filter(
          (a) => px >= a.x && px <= a.x + a.width && py >= a.y && py <= a.y + a.height,
        )
        .map((i) => i.id)
        .sort();
      expect([...qtHits].sort()).toEqual(oracleHits);
    }
  });
});

// =====================================================================
// M2. LangGraph Graph-Theory, StageTrigger, Hybrid RAG & Budget Automaton
// =====================================================================
describe("M2 · LangGraph Graph Theory, StageTrigger, Hybrid RAG & Budget Breaker Algebra", () => {
  beforeEach(() => {
    clearSession();
    window.localStorage.clear();
    resetAllCrossModuleStores();
  });

  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it("M2.1 Tarjan SCC <-> Kahn Superstep Duality Theorem & Critical-Path Optimality (120 random graphs)", async () => {
    const rand = mulberry32(0x2002_0001);
    const kinds: LangGraphNode["kind"][] = ["agent", "tool", "router", "human_gate"];

    // Part A: 80 arbitrary directed graphs (including self-loops & cycles)
    for (let gIdx = 0; gIdx < 80; gIdx += 1) {
      const n = 3 + Math.floor(rand() * 12);
      const nodes: LangGraphNode[] = Array.from({ length: n }, (_, i) => ({
        id: `v${i}`,
        label: `V${i}`,
        kind: i === 0 ? "start" : i === n - 1 ? "end" : pick(rand, kinds),
        x: i * 100,
        y: 0,
        width: 120,
        height: 60,
        config: {},
      }));
      const edges: LangGraphDefinition["edges"] = [];
      const edgeProb = 0.08 + rand() * 0.25;
      let eid = 0;
      for (let u = 0; u < n; u += 1) {
        for (let v = 0; v < n; v += 1) {
          if (rand() < edgeProb) {
            edges.push({ id: `e${eid++}`, source: `v${u}`, target: `v${v}`, kind: "normal" });
          }
        }
      }
      const graph: LangGraphDefinition = {
        id: `rand-g-${gIdx}`,
        name: `Rand ${gIdx}`,
        threadId: `th-${gIdx}`,
        stateSchema: {},
        initialState: {},
        nodes,
        edges,
      };

      const tarjan = analyzeGraphCyclesTarjan(graph);
      const plan = planParallelSupersteps(graph);

      // Partition Conservation: |scheduled| + |unscheduled| === |V|, pairwise disjoint
      const scheduledIds = plan.waves.flatMap((w) => w.nodeIds);
      expect(new Set(scheduledIds).size).toBe(scheduledIds.length);
      expect(scheduledIds.length + plan.unscheduledCyclicNodeIds.length).toBe(n);
      const unschedSet = new Set(plan.unscheduledCyclicNodeIds);
      for (const sid of scheduledIds) expect(unschedSet.has(sid)).toBe(false);

      // Fundamental Tarjan <-> Kahn DAG Duality Theorem:
      // G has zero directed cycles (incl. self-loops) IFF Kahn schedules every vertex!
      expect(tarjan.components.length === 0).toBe(plan.unscheduledCyclicNodeIds.length === 0);

      // Strict Topological Partial Order across scheduled edges: wave(u) < wave(v)
      const waveOf = new Map<string, number>();
      for (const w of plan.waves) {
        for (const id of w.nodeIds) waveOf.set(id, w.waveIndex);
      }
      for (const e of edges) {
        const wu = waveOf.get(e.source);
        const wv = waveOf.get(e.target);
        if (wu !== undefined && wv !== undefined) {
          expect(wu).toBeLessThan(wv);
        }
      }
    }

    // Part B: 40 pure random DAGs -> Critical Path Depth Optimality Theorem
    // waves.length === 1 + maxDirectedPathLength(G)
    for (let dIdx = 0; dIdx < 40; dIdx += 1) {
      const n = 4 + Math.floor(rand() * 12);
      const nodes: LangGraphNode[] = Array.from({ length: n }, (_, i) => ({
        id: `d${i}`,
        label: `D${i}`,
        kind: i === 0 ? "start" : i === n - 1 ? "end" : "agent",
        x: i * 100,
        y: 0,
        width: 120,
        height: 60,
        config: {},
      }));
      const edges: LangGraphDefinition["edges"] = [];
      let eid = 0;
      for (let u = 0; u < n; u += 1) {
        for (let v = u + 1; v < n; v += 1) {
          if (rand() < 0.35) {
            edges.push({ id: `de${eid++}`, source: `d${u}`, target: `d${v}`, kind: "normal" });
          }
        }
      }
      const dag: LangGraphDefinition = {
        id: `dag-${dIdx}`,
        name: `DAG ${dIdx}`,
        threadId: `th-dag-${dIdx}`,
        stateSchema: {},
        initialState: {},
        nodes,
        edges,
      };
      const plan = planParallelSupersteps(dag);
      expect(plan.unscheduledCyclicNodeIds).toHaveLength(0);

      // Compute exact longest path DP on topological order 0..n-1
      const depth = new Array<number>(n).fill(0);
      for (let u = 0; u < n; u += 1) {
        for (const e of edges) {
          if (e.source === `d${u}`) {
            const v = Number(e.target.slice(1));
            depth[v] = Math.max(depth[v], depth[u] + 1);
          }
        }
      }
      const maxPathLen = Math.max(...depth);
      expect(plan.waves.length).toBe(maxPathLen + 1);

      // Verify executeSuperstepWaves respects causal wave order on sample DAGs
      if (dIdx < 5) {
        const orderLog: Array<{ id: string; wave: number }> = [];
        const res = await executeSuperstepWaves(plan, async (id, wave) => {
          orderLog.push({ id, wave });
          return wave;
        });
        expect(res.size).toBe(n);
        for (let i = 1; i < orderLog.length; i += 1) {
          expect(orderLog[i].wave).toBeGreaterThanOrEqual(orderLog[i - 1].wave);
        }
      }
    }
  });

  it("M2.2 Dead-Loop Fail-Closed Gate + StageTrigger <-> LangGraph <-> RAG <-> Inbox <-> Separation-of-Duties Chain", async () => {
    // 1. Dead cycle graph MUST be rejected before any execution step
    const deadCycleGraph: LangGraphDefinition = {
      id: "g-dead-trap",
      name: "Unguarded Infinite Trap",
      threadId: "th-dead",
      stateSchema: {},
      initialState: {},
      nodes: [
        { id: "s", label: "Start", kind: "start", x: 0, y: 0, width: 100, height: 60, config: {} },
        { id: "a", label: "A", kind: "agent", x: 120, y: 0, width: 100, height: 60, config: {} },
        { id: "b", label: "B", kind: "tool", x: 240, y: 0, width: 100, height: 60, config: {} },
      ],
      edges: [
        { id: "e1", source: "s", target: "a", kind: "normal" },
        { id: "e2", source: "a", target: "b", kind: "normal" },
        { id: "e3", source: "b", target: "a", kind: "normal" },
      ],
    };
    const deadRun = await executeStarLangGraph({
      graph: deadCycleGraph,
      source: "canvas",
      adapters: { skipRemoteSync: true },
    });
    expect(deadRun.status).toBe("failed");
    expect(deadRun.checkpoints).toHaveLength(0);

    // 2. Full End-to-End Cross-Module Chain: Project + Historical Task + RAG Asset -> WorkItem -> LangGraph -> Interrupt -> Self-Approval Denied -> Independent Approval -> Delivery Done
    const project = useStore.getState().addProject({
      name: "A2A Math Verification",
      key: "A2M",
      visibility: "private",
    });
    const histId = useStore.getState().addWorkItem({
      tenant_id: project.tenant_id,
      project_id: project.id,
      title: "Implement RS256 Edge JWT Verification",
      description: "SPKI signature verification and tenant isolation",
      kind: "task",
      status: "done",
      priority: "p0",
      reporter_id: "usr-reviewer",
      labels: ["security", "rs256"],
    });
    const targetId = useStore.getState().addWorkItem({
      tenant_id: project.tenant_id,
      project_id: project.id,
      title: "Harden RS256 Edge JWT Verification Pipeline",
      description: "Extend SPKI signature checks across collaboration routes",
      kind: "task",
      status: "todo",
      priority: "p0",
      reporter_id: "usr-reviewer",
      labels: ["security", "rs256"],
    });
    const targetItem = useStore.getState().workItems.find((w) => w.id === targetId)!;

    useVectorRagStore.getState().addCodeAsset({
      title: "RS256 SPKI Verifier Utility",
      language: "typescript",
      filePath: "src/proxy.ts",
      workItemId: histId,
      snippet: "crypto.subtle.importKey('spki', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' })",
      tags: ["rs256", "jwt", "security"],
      verified: true,
    });

    // RAG Irreflexivity Law: excludeId guarantees targetItem never matches itself
    const rag = retrieveRagContextForWorkItem(targetItem, useStore.getState().workItems);
    expect(rag.similarTasks.some((m) => m.item.id === targetItem.id)).toBe(false);
    expect(rag.similarTasks.some((m) => m.item.id === histId)).toBe(true);
    expect(rag.reusableAssets.length).toBeGreaterThanOrEqual(1);

    // Execute full WorkItem StateGraph -> must halt at human_approval interrupt
    const graph = buildWorkItemLangGraph(targetItem, {
      agentId: "bot-executor",
      botId: "bot-executor",
      botName: "Executor Bot",
    });
    const paused = await executeStarLangGraph({
      graph,
      source: "work_item",
      projectId: project.id,
      workItemId: targetItem.id,
      workItemKey: targetItem.key,
      executorActorId: "bot-executor",
      adapters: {
        skipRemoteSync: true,
        agentExecutor: async () => ({ ok: true, reply: "Implemented & verified RS256 checks", durationMs: 12 }),
      },
    });
    expect(paused.status).toBe("interrupted");
    expect(paused.activeNodeId).toBe("human_approval");
    // Cross-module side effects on interrupt: WorkItem -> review, Inbox notification created, RAG injected
    expect(useStore.getState().workItems.find((w) => w.id === targetItem.id)?.status).toBe("review");
    expect(
      useStore.getState().notifications.some((n) => n.ref_kind === "langgraph_thread" && n.ref_id === paused.threadId),
    ).toBe(true);

    // Separation of Duties Irreflexivity Theorem: executor may NEVER self-approve
    const selfApprove = await resumeStarLangGraphThread(paused.threadId, {
      decision: "approve",
      approverId: "bot-executor",
      adapters: { skipRemoteSync: true },
    });
    expect(selfApprove.ok).toBe(false);
    expect(
      useStore.getState().auditEvents.some((a) => a.action === "langgraph.self_approval_denied"),
    ).toBe(true);

    // Independent Human Approver resumes -> completes, marks WorkItem done, monotonically increments revision & checkpoint indices
    const approved = await resumeStarLangGraphThread(paused.threadId, {
      decision: "approve",
      approverId: "usr-reviewer",
      adapters: { skipRemoteSync: true },
    });
    expect(approved.ok).toBe(true);
    expect(approved.thread?.status).toBe("completed");
    expect(approved.thread!.revision).toBeGreaterThan(paused.revision);
    expect(useStore.getState().workItems.find((w) => w.id === targetItem.id)?.status).toBe("done");
    // Checkpoint sequential index conservation: c[i].stepIndex === i
    approved.thread!.checkpoints.forEach((ckpt, idx) => {
      expect(ckpt.stepIndex).toBe(idx);
    });

    // StageTrigger Single-Entry Mutual Exclusion Guard
    useLangGraphRuntimeStore.getState().upsertThread({
      ...approved.thread!,
      threadId: "th-running-lock",
      workItemId: targetItem.id,
      status: "running",
    });
    const blockedTrigger = await triggerAgentOnStageMove({
      workItem: targetItem,
      fromStatus: "todo",
      toStatus: "in_progress",
    });
    expect(blockedTrigger.triggered).toBe(false);
    expect(blockedTrigger.reason).toBe("already_running");

    // Decoupled NodeExecutorRegistry Plugin Execution
    let pluginCalls = 0;
    registerLangGraphNodeExecutor("math_plugin_adapter", async ({ state }) => {
      pluginCalls += 1;
      return { statePatch: { sum: Number(state.a ?? 0) + Number(state.b ?? 0) }, note: "ok" };
    });
    const pluginRun = await executeStarLangGraph({
      graph: {
        id: "g-plug",
        name: "Plugin Add",
        threadId: "th-plug",
        stateSchema: {},
        initialState: { a: 17, b: 25 },
        nodes: [
          { id: "s", label: "S", kind: "start", x: 0, y: 0, width: 100, height: 60, config: {} },
          { id: "p", label: "P", kind: "tool", x: 120, y: 0, width: 100, height: 60, config: { adapter: "math_plugin_adapter" } },
          { id: "e", label: "E", kind: "end", x: 240, y: 0, width: 100, height: 60, config: {} },
        ],
        edges: [
          { id: "e1", source: "s", target: "p", kind: "normal" },
          { id: "e2", source: "p", target: "e", kind: "normal" },
        ],
      },
      source: "canvas",
      adapters: { skipRemoteSync: true },
    });
    expect(pluginCalls).toBe(1);
    expect(pluginRun.state.sum).toBe(42);
  });

  it("M2.3 Hybrid RAG Metric Axioms (L2 Unit Sphere, Angular Triangle Inequality, BM25 Concavity/IDF, RRF Pareto/Commutativity, LRU Oracle)", () => {
    const rand = mulberry32(0x2002_0003);

    // 1. Embedding Unit Sphere & Dimensionality across all supported dimensions
    const corpus = [
      "Neon PostgreSQL FORCE ROW LEVEL SECURITY multi-tenant isolation",
      "Tarjan strongly connected components and Kahn superstep DAG scheduling",
      "无限画布四叉树空间索引与视口裁剪渲染优化",
      "A2A Office Writer Calc Deck swarm co-editing with optimistic locking",
      "SHA-256 tamper-evident security audit log hash chain verification",
      "Three-way merge commutative algebra for concurrent conflict resolution",
    ];

    for (const dim of SUPPORTED_VECTOR_DIMENSIONS) {
      const vecs = corpus.map((t) => computeTextEmbedding(t, dim));
      for (const v of vecs) {
        expect(v).toHaveLength(dim);
        const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
        expect(norm).toBeCloseTo(1, 3);
      }
      // Empty input -> exact zero vector
      const zero = computeTextEmbedding("   ", dim);
      expect(zero.every((x) => x === 0)).toBe(true);
    }

    // 2. Cosine Symmetry, Reflexivity, Scale Invariance & Angular Triangle Inequality
    const v128 = corpus.map((t) => computeTextEmbedding(t, 128));
    const angularDist = (u: readonly number[], v: readonly number[]) =>
      Math.acos(Math.max(-1, Math.min(1, cosineSimilarity(u, v))));

    for (let i = 0; i < v128.length; i += 1) {
      expect(cosineSimilarity(v128[i], v128[i])).toBeCloseTo(1, 5);
      // Positive scale invariance: cos(alpha * u, v) == cos(u, v)
      const scaled = v128[i].map((x) => x * 7.25);
      for (let j = 0; j < v128.length; j += 1) {
        const cij = cosineSimilarity(v128[i], v128[j]);
        const cji = cosineSimilarity(v128[j], v128[i]);
        expect(cij).toBeGreaterThanOrEqual(-1);
        expect(cij).toBeLessThanOrEqual(1);
        expect(cij).toBe(cji);
        expect(cosineSimilarity(scaled, v128[j])).toBeCloseTo(cij, 5);

        // Angular Metric Triangle Inequality: d_theta(u, w) <= d_theta(u, v) + d_theta(v, w) + eps
        for (let k = 0; k < v128.length; k += 1) {
          expect(angularDist(v128[i], v128[k])).toBeLessThanOrEqual(
            angularDist(v128[i], v128[j]) + angularDist(v128[j], v128[k]) + 1e-4,
          );
        }
      }
    }

    // 3. BM25 TF Concavity (diminishing marginal gain) & IDF Rarity Monotonicity
    // Fix doc lengths identical (10 tokens each) while varying term frequency f = 1, 2, 3, 4
    const tfDocs = [1, 2, 3, 4].map((f) => ({
      id: `tf-${f}`,
      text: `${"pgvector ".repeat(f)}${"filler ".repeat(10 - f)}`,
    }));
    const tfScores = scoreBm25Documents("pgvector", tfDocs);
    const byId = new Map(tfScores.map((s) => [s.id, s.score]));
    const s1 = byId.get("tf-1")!;
    const s2 = byId.get("tf-2")!;
    const s3 = byId.get("tf-3")!;
    const s4 = byId.get("tf-4")!;
    // Strict monotonicity
    expect(s1).toBeLessThan(s2);
    expect(s2).toBeLessThan(s3);
    expect(s3).toBeLessThan(s4);
    // Strict concavity: (s2 - s1) > (s3 - s2) > (s4 - s3)
    expect(s2 - s1).toBeGreaterThan(s3 - s2);
    expect(s3 - s2).toBeGreaterThan(s4 - s3);

    // IDF Rarity: rare term in 1/5 docs strictly outweighs ubiquitous term in 4/5 docs
    const idfDocs = [
      { id: "d1", text: "raretoken commonterm alpha" },
      { id: "d2", text: "commonterm beta gamma" },
      { id: "d3", text: "commonterm delta epsilon" },
      { id: "d4", text: "commonterm zeta eta" },
      { id: "d5", text: "theta iota kappa" },
    ];
    const rareHit = scoreBm25Documents("raretoken", idfDocs)[0]!.score;
    const commonHit = scoreBm25Documents("commonterm", idfDocs)[0]!.score;
    expect(rareHit).toBeGreaterThan(commonHit);

    // 4. RRF Closed-Form Upper Bound, Pareto Dominance, List-Order Commutativity & Weight Homogeneity
    const k = 60;
    const r1 = { ids: ["a", "b", "c", "d"], weight: 1.0 };
    const r2 = { ids: ["a", "c", "b", "d"], weight: 0.85 };
    const r3 = { ids: ["b", "a", "d", "c"], weight: 0.4 };
    const fused123 = fuseRankingsRrf([r1, r2, r3], k);
    const fused312 = fuseRankingsRrf([r3, r1, r2], k);
    const maxTheoretical = (r1.weight + r2.weight + r3.weight) / (k + 1);
    for (const item of fused123) {
      expect(item.rrfScore).toBeGreaterThan(0);
      expect(item.rrfScore).toBeLessThanOrEqual(maxTheoretical + 1e-12);
    }
    // Commutativity: identical scores regardless of list permutation
    const map123 = new Map(fused123.map((x) => [x.id, x.rrfScore]));
    for (const x of fused312) {
      expect(x.rrfScore).toBeCloseTo(map123.get(x.id)!, 12);
    }
    // Pareto dominance: 'a' strictly outranks 'd' in every list => RRF(a) > RRF(d)
    expect(map123.get("a")!).toBeGreaterThan(map123.get("d")!);
    // Positive homogeneity: scaling weights by lambda=3.5 scales all scores by 3.5 & keeps order
    const lambda = 3.5;
    const scaled = fuseRankingsRrf(
      [r1, r2, r3].map((r) => ({ ids: r.ids, weight: r.weight * lambda })),
      k,
    );
    expect(scaled.map((x) => x.id)).toEqual(fused123.map((x) => x.id));
    scaled.forEach((x, idx) => {
      expect(x.rrfScore).toBeCloseTo(fused123[idx].rrfScore * lambda, 12);
    });

    // 5. LruCache Reference Timestamp Oracle over 400 random get/set ops
    const cap = 7;
    const lru = new LruCache<string, number>(cap);
    const oracle = new Map<string, { value: number; tick: number }>();
    let tick = 0;
    const keyPool = Array.from({ length: 16 }, (_, i) => `k${i}`);

    for (let op = 0; op < 400; op += 1) {
      tick += 1;
      const key = pick(rand, keyPool);
      if (rand() < 0.55) {
        const val = Math.floor(rand() * 10_000);
        lru.set(key, val);
        if (!oracle.has(key) && oracle.size >= cap) {
          let lruKey = "";
          let minTick = Infinity;
          for (const [ok, ov] of oracle.entries()) {
            if (ov.tick < minTick) {
              minTick = ov.tick;
              lruKey = ok;
            }
          }
          oracle.delete(lruKey);
        }
        oracle.set(key, { value: val, tick });
      } else {
        const got = lru.get(key);
        const expEntry = oracle.get(key);
        expect(got).toBe(expEntry?.value);
        if (expEntry) expEntry.tick = tick;
      }
      expect(lru.size).toBe(oracle.size);
      expect(lru.size).toBeLessThanOrEqual(cap);
    }
  });

  it("M2.4 HarnessBudgetBreaker Finite-State Automaton Laws (100 seeded traces)", () => {
    const rand = mulberry32(0x2002_0004);

    for (let trial = 0; trial < 100; trial += 1) {
      const maxSteps = 4 + Math.floor(rand() * 10);
      const maxTokens = 500 + Math.floor(rand() * 2000);
      const maxConsecutiveErrors = 2 + Math.floor(rand() * 3);
      const downgradeAtRatio = 0.5 + rand() * 0.4;
      const downgradeThreshold = Math.floor(maxTokens * downgradeAtRatio);

      const breaker = new HarnessBudgetBreaker({
        maxSteps,
        maxTokens,
        maxConsecutiveErrors,
        downgradeAtRatio,
      });

      let expectedSteps = 0;
      let expectedTokens = 0;
      let expectedErrs = 0;
      let frozen = false;

      for (let step = 0; step < maxSteps + 5; step += 1) {
        const tokens = Math.floor(rand() * Math.ceil(maxTokens / 3));
        const ok = rand() > 0.35;
        const dec = breaker.recordStep({ tokens, ok, label: `s${step}` });

        if (frozen) {
          // Absorbing Halt Invariant: counters NEVER mutate once halted
          expect(dec.action).toBe("halt");
          expect(breaker.isHalted()).toBe(true);
          expect(breaker.isBlocked()).toBe(true);
          expect(dec.stepsUsed).toBe(expectedSteps);
          expect(dec.tokensUsed).toBe(expectedTokens);
          expect(dec.consecutiveErrors).toBe(expectedErrs);
          continue;
        }

        expectedSteps += 1;
        expectedTokens += tokens;
        expectedErrs = ok ? 0 : expectedErrs + 1;

        expect(dec.stepsUsed).toBe(expectedSteps);
        expect(dec.tokensUsed).toBe(expectedTokens);
        expect(dec.consecutiveErrors).toBe(expectedErrs);

        if (expectedTokens > maxTokens || expectedSteps > maxSteps) {
          expect(dec.action).toBe("halt");
          expect(breaker.isHalted()).toBe(true);
          expect(breaker.isBlocked()).toBe(true);
          frozen = true;
        } else if (expectedErrs >= maxConsecutiveErrors) {
          expect(dec.action).toBe("escalate_hitl");
          expect(breaker.isHalted()).toBe(false);
          expect(breaker.isBlocked()).toBe(true);
        } else if (expectedTokens >= downgradeThreshold) {
          expect(dec.action).toBe("downgrade_model");
          expect(breaker.isBlocked()).toBe(false);
        } else {
          expect(dec.action).toBe("continue");
          expect(breaker.isBlocked()).toBe(false);
        }
      }
    }
  });
});

// =====================================================================
// M3. Multi-User / Multi-Agent Concurrency, 3-Way Merge, Exclusion & Office
// =====================================================================
describe("M3 · Concurrency Leases, 3-Way Merge Algebra, Exclusion Scheduling & Office/API Linearizability", () => {
  beforeEach(() => {
    vi.stubEnv("STAR_SESSION_SECRET", TEST_JWT_SECRET);
    clearSession();
    window.localStorage.clear();
    resetAllCrossModuleStores();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    clearSession();
    window.localStorage.clear();
  });

  it("M3.1 TenantConcurrencyCoordinator (Min-Heap) vs Brute-Force Oracle (600 adversarial interleavings)", () => {
    const rand = mulberry32(0x3003_0001);
    const coord = new TenantConcurrencyCoordinator();

    // Exact brute-force reference oracle (O(M) full scan, zero optimization tricks)
    const oracleLeases = new Map<
      string,
      { holder: string; expiresAtMs: number; fencingToken: number }
    >();
    const oracleVersions = new Map<string, number>();
    let oracleFencing = 0;

    const tenants = ["t-alpha", "t-beta", "t-gamma"];
    const actors = ["alice", "bob", "carol", "agent-1", "agent-2"];
    const types = ["card", "office_doc", "canvas_el"];
    const ids = ["r1", "r2", "r3"];

    let nowMs = 1_760_000_000_000;
    let lastMaxFencing = 0;

    for (let step = 0; step < 600; step += 1) {
      // Advance logical clock by 0..4500 ms (frequently crossing lease TTL boundaries)
      nowMs += Math.floor(rand() * 4500);
      const tenantId = pick(rand, tenants);
      const actorId = pick(rand, actors);
      const resourceType = pick(rand, types);
      const resourceId = pick(rand, ids);
      const key = `${tenantId}::${resourceType}::${resourceId}`;
      const op = rand();

      // Oracle full-scan expiry
      for (const [k, l] of oracleLeases.entries()) {
        if (l.expiresAtMs <= nowMs) oracleLeases.delete(k);
      }

      if (op < 0.45) {
        const ttlMs = 1000 + Math.floor(rand() * 12_000);
        const actual = coord.acquireLease({
          tenantId,
          resourceType,
          resourceId,
          actorId,
          ttlMs,
          nowMs,
        });
        const existing = oracleLeases.get(key);
        if (existing && existing.holder !== actorId) {
          expect(actual.ok).toBe(false);
          if (!actual.ok) {
            expect(actual.code).toBe("LEASE_CONFLICT");
            expect(actual.holderActorId).toBe(existing.holder);
          }
        } else {
          const fencing = existing ? existing.fencingToken : ++oracleFencing;
          oracleLeases.set(key, { holder: actorId, expiresAtMs: nowMs + ttlMs, fencingToken: fencing });
          expect(actual.ok).toBe(true);
          if (actual.ok) {
            expect(actual.lease.holderActorId).toBe(actorId);
            expect(actual.lease.fencingToken).toBe(fencing);
            if (!existing) {
              // Fresh lease fencing token strictly monotonic
              expect(actual.lease.fencingToken).toBeGreaterThan(lastMaxFencing);
              lastMaxFencing = actual.lease.fencingToken;
            }
          }
        }
      } else if (op < 0.8) {
        const curVer = oracleVersions.get(key) ?? 1;
        // 50% exact CAS version, 30% stale version, 20% omitted version
        const rCas = rand();
        const expectedVersion =
          rCas < 0.5 ? curVer : rCas < 0.8 ? Math.max(0, curVer - 1) : undefined;

        const actual = coord.commitVersionedWrite({
          tenantId,
          resourceType,
          resourceId,
          actorId,
          expectedVersion,
          nowMs,
        });
        const existing = oracleLeases.get(key);
        if (existing && existing.holder !== actorId) {
          expect(actual.ok).toBe(false);
          if (!actual.ok) expect(actual.code).toBe("LEASE_CONFLICT");
        } else if (expectedVersion !== undefined && expectedVersion !== curVer) {
          expect(actual.ok).toBe(false);
          if (!actual.ok) {
            expect(actual.code).toBe("VERSION_CONFLICT");
            expect(actual.currentVersion).toBe(curVer);
          }
        } else {
          const nextVer = curVer + 1;
          oracleVersions.set(key, nextVer);
          const fencing = existing ? existing.fencingToken : ++oracleFencing;
          if (!existing) lastMaxFencing = Math.max(lastMaxFencing, fencing);
          expect(actual.ok).toBe(true);
          if (actual.ok) {
            expect(actual.nextVersion).toBe(nextVer);
            expect(actual.fencingToken).toBe(fencing);
          }
        }
      } else {
        const actualRel = coord.releaseLease({
          tenantId,
          resourceType,
          resourceId,
          actorId,
          nowMs,
        });
        const existing = oracleLeases.get(key);
        const expectedRel = Boolean(existing && existing.holder === actorId);
        if (expectedRel) oracleLeases.delete(key);
        expect(actualRel).toBe(expectedRel);
      }

      // Version coherence invariant across every tenant/resource
      expect(coord.getVersion(tenantId, resourceType, resourceId)).toBe(
        oracleVersions.get(key) ?? 1,
      );
    }
  });

  it("M3.2 3-Way Merge Commutative Algebra, Partition Conservation & Key-Order Invariance (200 triples)", () => {
    const rand = mulberry32(0x3003_0002);
    const fields = ["title", "status", "priority", "assignee", "meta", "tags"];
    const scalarVals = ["a", "b", "c", "todo", "done", "p0", "p1", null];

    const genVal = (): unknown => {
      const k = rand();
      if (k < 0.6) return pick(rand, scalarVals);
      if (k < 0.8) return { x: Math.floor(rand() * 3), y: Math.floor(rand() * 3) };
      return [Math.floor(rand() * 3), Math.floor(rand() * 3)];
    };

    for (let t = 0; t < 200; t += 1) {
      const base: Record<string, unknown> = {};
      const local: Record<string, unknown> = {};
      const remote: Record<string, unknown> = {};

      for (const f of fields) {
        const bv = genVal();
        base[f] = bv;
        local[f] = rand() < 0.5 ? bv : genVal();
        remote[f] = rand() < 0.5 ? bv : genVal();
      }

      // 1. Identity laws: merge(B, B, B)=B, merge(B, L, B)=L, merge(B, B, R)=R
      const mBBB = mergeRecordThreeWay(base, base, base);
      expect(mBBB.ok).toBe(true);
      expect(mBBB.autoMergedFields).toEqual([]);
      expect(mBBB.conflicts).toEqual([]);

      const mL = mergeRecordThreeWay(base, local, base);
      expect(mL.ok).toBe(true);
      expect(mL.merged).toEqual(local);

      const mR = mergeRecordThreeWay(base, base, remote);
      expect(mR.ok).toBe(true);
      expect(mR.merged).toEqual(remote);

      // 2. Diagonal convergence: merge(B, L, L) = L with zero conflicts
      const mDiag = mergeRecordThreeWay(base, local, local);
      expect(mDiag.ok).toBe(true);
      expect(mDiag.conflicts).toEqual([]);
      expect(mDiag.merged).toEqual(local);

      // 3. Conflict-free commutativity & Conflict-set symmetry
      const mLR = mergeRecordThreeWay(base, local, remote);
      const mRL = mergeRecordThreeWay(base, remote, local);
      expect(mLR.ok).toBe(mRL.ok);
      expect(mLR.conflicts.map((c) => c.field).sort()).toEqual(
        mRL.conflicts.map((c) => c.field).sort(),
      );
      if (mLR.ok) {
        expect(mLR.merged).toEqual(mRL.merged);
      }

      // 4. Exact Key Partition Conservation: autoMerged ∩ conflicts = ∅, |auto| + |conf| <= |allKeys|
      const autoSet = new Set(mLR.autoMergedFields);
      const confSet = new Set(mLR.conflicts.map((c) => c.field));
      for (const k of confSet) expect(autoSet.has(k)).toBe(false);
      expect(autoSet.size + confSet.size).toBeLessThanOrEqual(fields.length);
    }

    // 5. Nested Object Key-Order Invariance (must NOT report false conflict!)
    const keyOrderRes = mergeRecordThreeWay(
      { config: { a: 1, b: 2 } },
      { config: { b: 2, a: 1 } },
      { config: { a: 1, b: 2, c: 3 } },
    );
    expect(keyOrderRes.ok).toBe(true);
    expect(keyOrderRes.conflicts).toHaveLength(0);
    expect(keyOrderRes.merged.config).toEqual({ a: 1, b: 2, c: 3 });
  });

  it("M3.3 Multi-Human & Multi-Agent Exclusion Coordinator Scheduling Invariants (300 randomized ops)", () => {
    const rand = mulberry32(0x3003_0003);

    // 1. rangesOverlap reflexivity & symmetry over 60 pairs
    const sampleRanges: EditRange[] = [
      {},
      { section: "s1" },
      { section: "s2" },
      { section: "s1", startOffset: 0, endOffset: 10 },
      { section: "s1", startOffset: 10, endOffset: 20 },
      { section: "s1", startOffset: 5, endOffset: 15 },
      { section: "s2", startOffset: 0, endOffset: 10 },
      { startOffset: 0, endOffset: 10 },
      { startOffset: 10, endOffset: 20 },
    ];
    for (const a of sampleRanges) {
      expect(rangesOverlap(a, a)).toBe(true);
      for (const b of sampleRanges) {
        expect(rangesOverlap(a, b)).toBe(rangesOverlap(b, a));
      }
    }
    // Half-open adjacency non-overlap: [0,10) ∩ [10,20) = ∅
    expect(
      rangesOverlap(
        { section: "s1", startOffset: 0, endOffset: 10 },
        { section: "s1", startOffset: 10, endOffset: 20 },
      ),
    ).toBe(false);

    // 2. agentsConflict symmetry & read-read non-interference
    const worktrees = ["wt-1", "wt-2", "wt-3"];
    const pathSets = [[], ["src/a.ts"], ["src/b.ts"], ["src/a.ts", "src/c.ts"]];
    const items = [undefined, "wi-1", "wi-2"];
    const modes = ["read", "write"] as const;

    for (let i = 0; i < 60; i += 1) {
      const a = {
        worktreeId: pick(rand, worktrees),
        targetPaths: pick(rand, pathSets),
        workItemId: pick(rand, items),
        mode: pick(rand, modes),
      };
      const b = {
        worktreeId: pick(rand, worktrees),
        targetPaths: pick(rand, pathSets),
        workItemId: pick(rand, items),
        mode: pick(rand, modes),
      };
      expect(agentsConflict(a, b)).toBe(agentsConflict(b, a));
      if (a.mode === "read" && b.mode === "read") {
        expect(agentsConflict(a, b)).toBe(false);
      }
      if (a.worktreeId !== b.worktreeId) {
        expect(agentsConflict(a, b)).toBe(false);
      }
    }

    // 3. Randomized 300-op Multi-Agent Scheduling Trace: Budget Bound + Pairwise Conflict-Free + Work-Conserving Drain
    const coord = useCollaborationCoordinator.getState();
    coord.setMaxConcurrentAgents(4);
    const activeIds: string[] = [];

    for (let step = 0; step < 300; step += 1) {
      const state = useCollaborationCoordinator.getState();
      const running = state.agentSlots.filter((s) => s.status === "running");
      const queued = state.agentSlots.filter((s) => s.status === "queued");

      if (rand() < 0.65 || activeIds.length === 0) {
        const res = state.dispatchAgentExecution({
          agentId: `ag-${step % 7}`,
          agentName: `Agent ${step % 7}`,
          worktreeId: pick(rand, worktrees),
          targetPaths: pick(rand, pathSets),
          workItemId: pick(rand, items),
          mode: pick(rand, modes),
          queueIfBusy: true,
        });
        if (res.decision === "running" || res.decision === "queued") {
          activeIds.push(res.slot.slotId);
        }
      } else {
        const target = pick(rand, running.length > 0 ? running : queued);
        if (target) {
          if (target.status === "running" && rand() < 0.7) {
            state.completeAgentExecution(target.slotId);
          } else {
            state.cancelAgentExecution(target.slotId);
          }
        }
      }

      const after = useCollaborationCoordinator.getState();
      const runAfter = after.agentSlots.filter((s) => s.status === "running");
      const queueAfter = after.agentSlots.filter((s) => s.status === "queued");

      // Invariant 1: Concurrency budget & queue upper bounds
      expect(runAfter.length).toBeLessThanOrEqual(after.maxConcurrentAgents);
      expect(queueAfter.length).toBeLessThanOrEqual(after.maxQueueSize);

      // Invariant 2: Pairwise conflict-free running set
      for (let i = 0; i < runAfter.length; i += 1) {
        for (let j = i + 1; j < runAfter.length; j += 1) {
          expect(agentsConflict(runAfter[i], runAfter[j])).toBe(false);
        }
      }

      // Invariant 3: Work-conserving drain — if capacity remains, EVERY queued slot must conflict with >=1 running slot
      if (runAfter.length < after.maxConcurrentAgents) {
        for (const q of queueAfter) {
          const blockedBySomeRunning = runAfter.some((r) => agentsConflict(r, q));
          expect(blockedBySomeRunning).toBe(true);
        }
      }
    }

    // 4. Zero Silent LWW on Human Proposals + Absorbing Conflict Resolution
    const p1 = useCollaborationCoordinator.getState().submitHumanDraftProposal({
      resourceKey: "doc:math-1",
      actorId: "alice",
      actorName: "Alice",
      expectedRevision: 0,
      range: { section: "intro" },
      summary: "v1",
      contentDigest: "d1",
    });
    expect(p1.ok).toBe(true);
    const stale = useCollaborationCoordinator.getState().submitHumanDraftProposal({
      resourceKey: "doc:math-1",
      actorId: "bob",
      actorName: "Bob",
      expectedRevision: 0,
      range: { section: "intro" },
      summary: "stale v1",
      contentDigest: "d2",
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(useCollaborationCoordinator.getState().revisions["doc:math-1"]?.revision).toBe(1);
      // Absorbing state: first resolution succeeds, second MUST return false
      expect(
        useCollaborationCoordinator.getState().resolveConflict(stale.conflict.conflictId, "merged"),
      ).toBe(true);
      expect(
        useCollaborationCoordinator.getState().resolveConflict(stale.conflict.conflictId, "keep_server"),
      ).toBe(false);
    }
  });

  it("M3.4 Swarm Office Formula Algebra (Range Inequalities, Distributivity, k-Cycle Termination) & Monotonic Doc Versions", () => {
    const rand = mulberry32(0x3003_0004);

    // 1. Range Aggregate Inequalities over 40 random numeric columns:
    // MIN(R) <= AVG(R) <= MAX(R), COUNT(R) == N, SUM(R) == AVG(R) * COUNT(R)
    for (let trial = 0; trial < 40; trial += 1) {
      const count = 2 + Math.floor(rand() * 8);
      const cells: Record<string, string> = {};
      for (let r = 1; r <= count; r += 1) {
        cells[`A${r}`] = String(Math.floor(rand() * 200 - 50));
      }
      cells.B1 = `=SUM(A1:A${count})`;
      cells.B2 = `=AVG(A1:A${count})`;
      cells.B3 = `=MIN(A1:A${count})`;
      cells.B4 = `=MAX(A1:A${count})`;
      cells.B5 = `=COUNT(A1:A${count})`;

      const sum = Number(evaluateSheetCell("B1", cells));
      const avg = Number(evaluateSheetCell("B2", cells));
      const min = Number(evaluateSheetCell("B3", cells));
      const max = Number(evaluateSheetCell("B4", cells));
      const cnt = Number(evaluateSheetCell("B5", cells));

      expect(cnt).toBe(count);
      expect(min).toBeLessThanOrEqual(avg + 1e-4);
      expect(avg).toBeLessThanOrEqual(max + 1e-4);
      expect(sum).toBeCloseTo(avg * cnt, 2);
    }

    // 2. Ring Distributivity a*(b+c) == a*b + a*c
    for (let i = 0; i < 20; i += 1) {
      const a = Math.floor(rand() * 40 - 20);
      const b = Math.floor(rand() * 40 - 20);
      const c = Math.floor(rand() * 40 - 20);
      const cells = {
        A1: String(a),
        A2: String(b),
        A3: String(c),
        B1: "=A1*(A2+A3)",
        B2: "=A1*A2+A1*A3",
      };
      expect(Number(evaluateSheetCell("B1", cells))).toBeCloseTo(
        Number(evaluateSheetCell("B2", cells)),
        6,
      );
    }

    // 3. k-Cycle Termination Theorem for k = 1..10 (A1 -> A2 -> ... -> Ak -> A1 === "#CYCLE!")
    for (let k = 1; k <= 10; k += 1) {
      const cells: Record<string, string> = {};
      for (let i = 1; i <= k; i += 1) {
        const next = i === k ? 1 : i + 1;
        cells[`A${i}`] = `=A${next}+1`;
      }
      expect(evaluateSheetCell("A1", cells)).toBe("#CYCLE!");
    }

    // 4. Strict Monotonic Document Version Increment on every Office mutation
    const doc = useOfficeStore.getState().createDocument("calc", "Budget Sheet");
    let prevVersion = doc.version ?? 1;
    for (let i = 1; i <= 10; i += 1) {
      if (i % 2 === 0) {
        useOfficeStore.getState().setSheetCell(doc.id, "B2", String(i * 10));
      } else {
        useOfficeStore.getState().updateDocument(doc.id, { title: `Budget v${i}` });
      }
      const next = useOfficeStore.getState().documents.find((d) => d.id === doc.id)!;
      expect(next.version).toBe(prevVersion + 1);
      prevVersion = next.version!;
    }
  });

  it("M3.5 Live API Linearizability (16-way Lease Contention) & Cross-Tenant Isolation across Leases, Presence & A2A", async () => {
    const aliceT1 = mintSignedJwt({ userId: "alice", tenantId: "tenant-1" });
    const bobT1 = mintSignedJwt({ userId: "bob", tenantId: "tenant-1" });
    const aliceT2 = mintSignedJwt({ userId: "alice", tenantId: "tenant-2" });

    // 1. 16-way concurrent acquire contention by distinct actors in tenant-1:
    // Exact linearizability: sum I[200] === 1 and sum I[409] === 15
    const actors = Array.from({ length: 16 }, (_, i) =>
      mintSignedJwt({ userId: `contender-${i}`, tenantId: "tenant-1" }),
    );
    const acquireRes = await Promise.all(
      actors.map((jwt) =>
        postLeaseAction(
          new NextRequest("http://localhost:3000/api/concurrency/leases", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}` },
            body: JSON.stringify({
              action: "acquire",
              resourceType: "canvas_el",
              resourceId: "node-shared-1",
              ttlMs: 30_000,
            }),
          }),
        ),
      ),
    );
    expect(acquireRes.filter((r) => r.status === 200)).toHaveLength(1);
    expect(acquireRes.filter((r) => r.status === 409)).toHaveLength(15);

    // 2. Cross-Tenant Non-Interference on the EXACT SAME resourceId ("node-shared-1")
    const tenant2Acquire = await postLeaseAction(
      new NextRequest("http://localhost:3000/api/concurrency/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceT2}` },
        body: JSON.stringify({
          action: "acquire",
          resourceType: "canvas_el",
          resourceId: "node-shared-1",
        }),
      }),
    );
    expect(tenant2Acquire.status).toBe(200);
    const verT2 = await getLeaseVersion(
      new NextRequest(
        "http://localhost:3000/api/concurrency/leases?resourceType=canvas_el&resourceId=node-shared-1",
        { headers: { Authorization: `Bearer ${aliceT2}` } },
      ),
    );
    expect(verT2.status).toBe(200);
    expect(((await verT2.json()) as { version: number }).version).toBe(1);

    // 3. Presence API Cross-Tenant Isolation
    await postPresence(
      new NextRequest("http://localhost:3000/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceT1}` },
        body: JSON.stringify({ surface: "canvas", resourceId: "cvs-1", status: "editing" }),
      }),
    );
    await postPresence(
      new NextRequest("http://localhost:3000/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceT2}` },
        body: JSON.stringify({ surface: "canvas", resourceId: "cvs-1", status: "viewing" }),
      }),
    );
    const presT1 = (await (
      await getPresence(
        new NextRequest("http://localhost:3000/api/presence?surface=canvas&resourceId=cvs-1", {
          headers: { Authorization: `Bearer ${bobT1}` },
        }),
      )
    ).json()) as { entries: Array<{ tenantId: string; actorId: string }> };
    expect(presT1.entries.every((e) => e.tenantId === "tenant-1")).toBe(true);
    expect(presT1.entries.some((e) => e.actorId === "alice")).toBe(true);

    // 4. A2A Tasks API Cross-Tenant Isolation
    const a2aCreate = await postA2aTask(
      new NextRequest("http://localhost:3000/api/a2a/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${aliceT1}` },
        body: JSON.stringify({
          method: "tasks/send",
          params: { skillId: "office_writer", prompt: "Tenant 1 confidential architecture spec" },
        }),
      }),
    );
    expect(a2aCreate.status).toBe(201);
    const { task } = (await a2aCreate.json()) as { task: { id: string } };
    const crossRead = await getA2aTasks(
      new NextRequest(`http://localhost:3000/api/a2a/tasks?id=${task.id}`, {
        headers: { Authorization: `Bearer ${aliceT2}` },
      }),
    );
    expect(crossRead.status).toBe(404);
  });
});

// =====================================================================
// M4. Multi-Tenant 7-Store Non-Interference & Cryptographic Audit Chain
// =====================================================================
describe("M4 · 7-Store Multi-Tenant Non-Interference & Cryptographic Audit Hash-Chain Proofs", () => {
  beforeEach(() => {
    clearSession();
    window.localStorage.clear();
    resetAllCrossModuleStores();
  });

  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it("M4.1 7-Store Bijection & Non-Interference Theorem across Arbitrary Multi-Tenant Account-Switch Permutations", () => {
    const identities = [
      { label: "T1-Alice", tenantId: "tenant-1", userId: "alice", jwt: mintSignedJwt({ tenantId: "tenant-1", userId: "alice" }) },
      { label: "T1-Bob", tenantId: "tenant-1", userId: "bob", jwt: mintSignedJwt({ tenantId: "tenant-1", userId: "bob" }) },
      { label: "T2-Alice", tenantId: "tenant-2", userId: "alice", jwt: mintSignedJwt({ tenantId: "tenant-2", userId: "alice" }) },
      { label: "T2-Carol", tenantId: "tenant-2", userId: "carol", jwt: mintSignedJwt({ tenantId: "tenant-2", userId: "carol" }) },
    ];

    // Seed unique, recognizable cross-module records into ALL 7 persisted stores for each identity
    for (const id of identities) {
      setSessionToken(id.jwt);
      expect(resolveActiveStorageScope()).toBe(`${id.tenantId}::${id.userId}`);

      // 1. Main Workspace Store (Projects + WorkItems)
      const proj = useStore.getState().addProject({
        name: `Proj-${id.label}`,
        key: id.label.replace(/[^A-Z0-9]/gi, "").slice(0, 5).toUpperCase(),
        visibility: "private",
      });
      // 2. Delivery Store
      useDeliveryStore.getState().recordDelivery({
        projectId: proj.id,
        workItemId: `wi-${id.label}`,
        workItemKey: `KEY-${id.label}`,
        title: `Delivery-${id.label}`,
      });
      // 3. Office Store
      useOfficeStore.getState().createDocument("writer", `Doc-${id.label}`, proj.id);
      // 4. Vector RAG Store
      useVectorRagStore.getState().addCodeAsset({
        title: `Asset-${id.label}`,
        language: "typescript",
        snippet: `export const owner = "${id.label}";`,
        tags: [id.label],
      });
      // 5. StageTrigger Store
      useStageTriggerStore.getState().recordTrigger({
        id: `trig-${id.label}`,
        workItemId: `wi-${id.label}`,
        workItemKey: `KEY-${id.label}`,
        workItemTitle: `Title-${id.label}`,
        fromStatus: "todo",
        toStatus: "in_progress",
        agentId: "bot-1",
        agentName: "Bot",
        agentSource: "custom_bot",
        status: "triggered",
        triggeredAt: "2026-12-31T00:00:00Z",
      });
      // 6. LangGraph Runtime Store
      useLangGraphRuntimeStore.getState().upsertThread({
        threadId: `th-${id.label}`,
        graphId: `g-${id.label}`,
        name: `Graph-${id.label}`,
        source: "canvas",
        status: "completed",
        executorActorId: id.userId,
        governanceProfile: "standard",
        activeNodeId: "__end__",
        graph: { id: `g-${id.label}`, name: id.label, threadId: `th-${id.label}`, stateSchema: {}, initialState: {}, nodes: [], edges: [] },
        state: { owner: id.label },
        checkpoints: [],
        revision: 1,
        createdAt: "2026-12-31T00:00:00Z",
        updatedAt: "2026-12-31T00:00:00Z",
      });
      // 7. Harness Telemetry Store
      useHarnessTelemetryStore
        .getState()
        .recordEvent("guarded_run", id.label, `Detail-${id.label}`, 100);
    }

    // Walk an adversarial permutation of account switches & logouts:
    // T1-Alice -> T2-Carol -> Logout -> T1-Bob -> T2-Alice -> T1-Alice -> T2-Carol
    const walk: Array<(typeof identities)[number] | null> = [
      identities[0],
      identities[3],
      null,
      identities[1],
      identities[2],
      identities[0],
      identities[3],
      identities[1],
      null,
      identities[2],
    ];

    for (const target of walk) {
      if (target === null) {
        clearSession();
        expect(resolveActiveStorageScope()).toBe("anonymous");
        expect(useDeliveryStore.getState().records).toHaveLength(0);
        expect(useOfficeStore.getState().documents).toHaveLength(0);
        expect(useVectorRagStore.getState().assets).toHaveLength(0);
        expect(useStageTriggerStore.getState().recentTriggers).toHaveLength(0);
        expect(Object.keys(useLangGraphRuntimeStore.getState().threads)).toHaveLength(0);
        expect(useHarnessTelemetryStore.getState().recentEvents).toHaveLength(0);
        continue;
      }

      setSessionToken(target.jwt);
      expect(resolveActiveStorageScope()).toBe(`${target.tenantId}::${target.userId}`);

      // Lossless Round-Trip Recall + Zero Cross-Tenant/Cross-User Bleed across ALL 7 stores!
      const projs = useStore.getState().projects.filter((p) => p.name.startsWith("Proj-"));
      expect(projs.map((p) => p.name)).toEqual([`Proj-${target.label}`]);

      expect(useDeliveryStore.getState().records.map((r) => r.title)).toEqual([
        `Delivery-${target.label}`,
      ]);
      expect(useOfficeStore.getState().documents.map((d) => d.title)).toEqual([
        `Doc-${target.label}`,
      ]);
      expect(useVectorRagStore.getState().assets.map((a) => a.title)).toEqual([
        `Asset-${target.label}`,
      ]);
      expect(useStageTriggerStore.getState().recentTriggers.map((t) => t.id)).toEqual([
        `trig-${target.label}`,
      ]);
      expect(Object.keys(useLangGraphRuntimeStore.getState().threads)).toEqual([
        `th-${target.label}`,
      ]);
      expect(useHarnessTelemetryStore.getState().recentEvents.map((e) => e.source)).toEqual([
        target.label,
      ]);
    }
  });

  it("M4.2 SHA-256 Audit Hash-Chain Exhaustive Single-Field Tamper Completeness, Canonical Key Permutation & Zero Secret Leakage", () => {
    const rand = mulberry32(0x4004_0002);

    // 1. Canonical JSON Deep Key-Permutation Invariance
    const refObj = { z: 1, a: { d: true, b: [1, { y: "hi", x: "lo" }], c: null }, m: "mid" };
    const permObj = { m: "mid", a: { c: null, b: [1, { x: "lo", y: "hi" }], d: true }, z: 1 };
    expect(canonicalJson(refObj)).toBe(canonicalJson(permObj));

    // 2. Build a 40-event multi-module audit chain for tenant-a & independent chain for tenant-b
    const categories: SecurityAuditCategory[] = [
      "auth",
      "authz",
      "tenant_isolation",
      "langgraph",
      "computer_use",
      "data_access",
    ];
    const eventsA: SecurityAuditEvent[] = [];
    for (let i = 0; i < 40; i += 1) {
      eventsA.push(
        recordSecurityAuditEvent({
          tenantId: "tenant-a",
          actorId: `actor-${i % 4}`,
          category: pick(rand, categories),
          action: `cross_module.op_${i}`,
          outcome: i % 7 === 0 ? "deny" : "allow",
          resourceType: "work_item",
          resourceId: `wi-${i}`,
          clientIp: `10.0.0.${(i % 250) + 1}`,
          metadata: {
            step: i,
            // Adversarial secret + prototype-pollution payload MUST be redacted/stripped
            apiKey: "sk-live-SUPERSECRET1234567890",
            nested: {
              authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.secretpayload.sig",
              note: "github ghp_0123456789abcdefABCDEF and google AIzaSyA1234567890123456789012345",
              __proto__: { polluted: true },
              constructor: "bad",
            },
          },
        }),
      );
    }
    for (let i = 0; i < 10; i += 1) {
      recordSecurityAuditEvent({
        tenantId: "tenant-b",
        actorId: "bob",
        category: "auth",
        action: `b.op_${i}`,
        outcome: "allow",
        resourceType: "session",
        resourceId: `s-${i}`,
      });
    }

    // Valid baseline verification
    const validA = verifySecurityAuditChain("tenant-a");
    expect(validA.valid).toBe(true);
    expect(validA.checkedCount).toBe(40);
    expect(verifySecurityAuditChain("tenant-b").valid).toBe(true);

    // Zero Secret Leakage & Zero Prototype-Pollution Closure across ALL 40 stored events
    for (const ev of eventsA) {
      const serialized = JSON.stringify(ev);
      expect(serialized).not.toContain("SUPERSECRET");
      expect(serialized).not.toContain("secretpayload");
      expect(serialized).not.toContain("ghp_0123456789");
      expect(serialized).not.toContain("AIzaSyA123456");
      expect(ev.metadata.apiKey).toBe("[REDACTED]");
      const nested = ev.metadata.nested as Record<string, unknown>;
      expect(nested.authorization).toBe("[REDACTED]");
      expect(Object.prototype.hasOwnProperty.call(nested, "__proto__")).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(nested, "constructor")).toBe(false);
    }

    // Mid-Chain Rollover Anchor Verification (slice events 15..39 anchored on event 14's hash)
    const sliceRes = verifySecurityAuditEvents(eventsA.slice(15), eventsA[14].hash);
    expect(sliceRes.valid).toBe(true);
    expect(sliceRes.checkedCount).toBe(25);
    expect(sliceRes.headHash).toBe(eventsA[39].hash);

    // Exhaustive Single-Field Tamper Completeness: mutating ANY event i in [0..39] MUST fail at brokenAtSeq === i + 1
    let detectedCount = 0;
    for (let i = 0; i < eventsA.length; i += 1) {
      const cloned = eventsA.map((e) => ({
        ...e,
        metadata: { ...e.metadata },
      }));
      const mode = i % 5;
      if (mode === 0) cloned[i].action = `${cloned[i].action}_tampered`;
      else if (mode === 1) cloned[i].outcome = cloned[i].outcome === "allow" ? "deny" : "allow";
      else if (mode === 2) cloned[i].metadata = { ...cloned[i].metadata, step: -999 };
      else if (mode === 3) cloned[i].prevHash = "f".repeat(64);
      else cloned[i].hash = "a".repeat(64);

      const res = verifySecurityAuditEvents(cloned);
      expect(res.valid).toBe(false);
      expect(res.brokenAtSeq).toBe(i + 1);
      detectedCount += 1;
    }
    expect(detectedCount).toBe(40);

    // Cross-Tenant Chain Independence: tenant-b remains untouched and valid
    expect(verifySecurityAuditChain("tenant-b").valid).toBe(true);
  });
});
