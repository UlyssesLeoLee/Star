// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Core Graph Scheduling & Verification Algorithms for STAR LangGraph:
 *  1. Tarjan Strongly Connected Components (O(V + E)) to separate legal
 *     router/HITL-guarded feedback loops from unguarded infinite dead cycles.
 *  2. Kahn Topological Wave / Pregel Superstep Planner (O(V + E)) to execute
 *     independent fan-out DAG branches concurrently via `Promise.all`.
 */

import type { LangGraphDefinition, LangGraphNode } from "./langGraphModel";

export interface DetectedCycleComponent {
  nodeIds: string[];
  hasExitEdge: boolean;
  hasGuardNode: boolean;
  isDeadLoop: boolean;
}

export interface TarjanCycleAnalysis {
  components: DetectedCycleComponent[];
  deadCycles: DetectedCycleComponent[];
  isSafeToExecute: boolean;
}

/**
 * Runs Tarjan's O(V + E) SCC algorithm over a LangGraph definition.
 * A strongly connected component with >1 nodes (or a self-loop) is classified as
 * a `deadLoop` if it has NO exit edge leaving the SCC OR no `router`/`interrupt`
 * guard node capable of breaking out of the loop.
 */
export function analyzeGraphCyclesTarjan(graph: LangGraphDefinition): TarjanCycleAnalysis {
  const nodeMap = new Map<string, LangGraphNode>(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const e of graph.edges) {
    if (nodeMap.has(e.source) && nodeMap.has(e.target)) {
      adj.get(e.source)!.push(e.target);
    }
  }

  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  const strongConnect = (v: string) => {
    indices.set(v, nextIndex);
    lowlink.set(v, nextIndex);
    nextIndex += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      sccs.push(comp);
    }
  };

  for (const n of graph.nodes) {
    if (!indices.has(n.id)) strongConnect(n.id);
  }

  const components: DetectedCycleComponent[] = [];
  for (const comp of sccs) {
    const isSelfLoop = comp.length === 1 && (adj.get(comp[0]) ?? []).includes(comp[0]);
    if (comp.length === 1 && !isSelfLoop) continue;

    const compSet = new Set(comp);
    const hasExitEdge = comp.some((id) =>
      (adj.get(id) ?? []).some((target) => !compSet.has(target)),
    );
    const hasGuardNode = comp.some((id) => {
      const kind = nodeMap.get(id)?.kind;
      return kind === "router" || kind === "human_gate";
    });
    components.push({
      nodeIds: comp,
      hasExitEdge,
      hasGuardNode,
      isDeadLoop: !hasExitEdge || !hasGuardNode,
    });
  }

  const deadCycles = components.filter((c) => c.isDeadLoop);
  return {
    components,
    deadCycles,
    isSafeToExecute: deadCycles.length === 0,
  };
}

export interface SuperstepWave {
  waveIndex: number;
  nodeIds: string[];
  parallelizable: boolean;
}

export interface SuperstepExecutionPlan {
  waves: SuperstepWave[];
  unscheduledCyclicNodeIds: string[];
  maxParallelism: number;
}

/**
 * Kahn's O(V + E) topological wave planner (Pregel / BSP Supersteps).
 * Groups mutually independent DAG nodes into the same wave so multi-agent
 * fan-out branches execute concurrently via `Promise.all`.
 */
export function planParallelSupersteps(graph: LangGraphDefinition): SuperstepExecutionPlan {
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adj.set(id, []);
  }
  for (const e of graph.edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) continue;
    adj.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  const waves: SuperstepWave[] = [];
  const scheduled = new Set<string>();
  let frontier = Array.from(nodeIds).filter((id) => (inDegree.get(id) ?? 0) === 0);

  while (frontier.length > 0) {
    waves.push({
      waveIndex: waves.length,
      nodeIds: [...frontier],
      parallelizable: frontier.length > 1,
    });
    const nextFrontier: string[] = [];
    for (const id of frontier) {
      scheduled.add(id);
      for (const target of adj.get(id) ?? []) {
        const nextDeg = (inDegree.get(target) ?? 1) - 1;
        inDegree.set(target, nextDeg);
        if (nextDeg === 0 && !scheduled.has(target)) {
          nextFrontier.push(target);
        }
      }
    }
    frontier = nextFrontier;
  }

  const unscheduledCyclicNodeIds = Array.from(nodeIds).filter((id) => !scheduled.has(id));
  const maxParallelism = waves.reduce((max, w) => Math.max(max, w.nodeIds.length), 0);
  return { waves, unscheduledCyclicNodeIds, maxParallelism };
}

/**
 * Executes a planned Superstep DAG with bounded concurrency across independent waves.
 */
export async function executeSuperstepWaves<TResult>(
  plan: SuperstepExecutionPlan,
  runNode: (nodeId: string, waveIndex: number) => Promise<TResult>,
): Promise<Map<string, TResult>> {
  const results = new Map<string, TResult>();
  for (const wave of plan.waves) {
    const waveResults = await Promise.all(
      wave.nodeIds.map(async (nodeId) => {
        const value = await runNode(nodeId, wave.waveIndex);
        return [nodeId, value] as const;
      }),
    );
    for (const [id, val] of waveResults) {
      results.set(id, val);
    }
  }
  return results;
}
