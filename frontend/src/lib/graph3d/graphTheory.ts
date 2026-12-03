/*
@cypher schema=1 source_sha256=bceb3b2a54757cdf3fd169bf21b49c59acd61c14ada2e9687c87bcafa396b0c0
MERGE (self:File {path:"frontend/src/lib/graph3d/graphTheory.ts"})
MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})
MERGE (self)-[:IMPORTS]->(registry)
@endcypher
*/

// =====================================================================
// graphTheory.ts — Star 立体图论构造核心引擎 (参考 E:\GOSKernel)
// =====================================================================
// 设计参考 E:\GOSKernel (crates/gos-runtime, k-scene, gos-kernel N.12-N.17):
//   1. 统一节点-边语义 (Project / Lane / Worktree / Task / Agent / Module)
//   2. GOS 4 段 VectorAddress 坐标映射 (L4.L3.L2.Offset)
//   3. 精确图论分解算法 (无随机伪装, 纯确定性可测):
//      - k-Core 剥壳分解 (coreness / maxCore)
//      - Tarjan 割点 (Articulation Points) & 桥 (Bridges) & 连通分量
//      - 双部划分 (Bipartite Execution/Control vs Work/Artifact)
//      - BFS 邻域跳距与焦点子图过滤
//   4. 4 种 3D 立体图论构造布局:
//      - strata    (立体拓扑分层流形)
//      - kcore     (k-核同心球壳)
//      - tarjan    (割点与桥脆弱张力地形)
//      - bipartite (双部平面跨海缆桥)
//   5. 绝不伪造未接入的业务实体: 宿主未接入时仅展示功能模块拓扑常量与 0 实体态
// =====================================================================

import type { AgentSession, Lane, Project, Relation, WorkItem, Worktree } from "@/types/ids";
import { ALL_MODULES, type ModuleCategory } from "@/lib/nav/registry";

export type TopologyMode = "strata" | "kcore" | "tarjan" | "bipartite";
export type SpatialViewMode = "stage" | "split" | "universe";

export type SpatialNodeKind =
  | "project"
  | "lane"
  | "worktree"
  | "task"
  | "agent"
  | "category"
  | "module";

export type NodeSubDomain =
  | "Hardware"
  | "KernelDriver"
  | "Service"
  | "Compute"
  | "Routing"
  | "Vector";

export type SpatialEdgeKind = "mount" | "use" | "depend" | "signal" | "link";

export interface SpatialNode {
  index: number;
  id: string;
  vectorAddress: string;
  kind: SpatialNodeKind;
  subDomain: NodeSubDomain;
  label: string;
  shortCode: string;
  href?: string;
  status?: string;
  category?: ModuleCategory;
  entityRef?: { kind: "project" | "lane" | "worktree" | "task" | "agent" | "module"; id: string };
  stratum: number;
  bipartiteSet: 0 | 1;
  degree: number;
  inDegree: number;
  outDegree: number;
  coreness: number;
  isArticulation: boolean;
  componentId: number;
}

export interface SpatialEdge {
  index: number;
  id: string;
  vectorAddress: string;
  source: number;
  target: number;
  kind: SpatialEdgeKind;
  isBridge: boolean;
  strain: number;
}

export interface SpatialGraphMetrics {
  nodeCount: number;
  edgeCount: number;
  liveEntityCount: number;
  moduleNodeCount: number;
  maxCore: number;
  articulationCount: number;
  bridgeCount: number;
  componentCount: number;
  density: number;
  hasLiveEntities: boolean;
}

export interface SpatialGraph {
  nodes: SpatialNode[];
  edges: SpatialEdge[];
  metrics: SpatialGraphMetrics;
  signature: string;
}

export interface StarGraphSourceInput {
  projects: Pick<Project, "id" | "name" | "key">[];
  lanes: Pick<Lane, "id" | "name" | "project_id">[];
  worktrees: Pick<Worktree, "id" | "name" | "project_id" | "lane_id" | "branch" | "status">[];
  workItems: Pick<WorkItem, "id" | "key" | "title" | "project_id" | "worktree_id" | "status" | "priority">[];
  agentSessions: Pick<AgentSession, "id" | "name" | "worktree_id" | "agent_kind" | "status">[];
  relations?: Pick<Relation, "id" | "from_id" | "to_id" | "kind">[];
  includeModules?: boolean;
}

const MAX_PROJECTS = 4;
const MAX_LANES = 8;
const MAX_WORKTREES = 12;
const MAX_WORK_ITEMS = 24;
const MAX_AGENTS = 10;

const CATEGORY_ORDER: ModuleCategory[] = ["core", "work", "agent", "integration", "system"];
const CATEGORY_TITLE: Record<ModuleCategory, string> = {
  core: "Core",
  work: "Work",
  agent: "Agent",
  integration: "Integ",
  system: "System",
};

function shortSlug(value: string, maxLen = 12): string {
  const clean = value.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * 构建 Star 实体的统一立体图论数据结构:
 * - 当 store 含真实实体时, 按 Project → Lane → Worktree → Task / Agent 层级连边;
 * - 功能模块节点来自静态应用路由注册表 ALL_MODULES (非示例数据);
 * - 无实时业务实体时保持 hasLiveEntities = false, 不凭空编造假项目或假任务.
 */
export function buildStarSpatialGraph(input: StarGraphSourceInput): SpatialGraph {
  const includeModules = input.includeModules ?? true;
  const rawNodes: Omit<
    SpatialNode,
    "index" | "degree" | "inDegree" | "outDegree" | "coreness" | "isArticulation" | "componentId"
  >[] = [];
  const rawEdges: Omit<SpatialEdge, "index" | "isBridge">[] = [];
  const idToIndex = new Map<string, number>();

  const pushNode = (
    node: Omit<
      SpatialNode,
      "index" | "degree" | "inDegree" | "outDegree" | "coreness" | "isArticulation" | "componentId"
    >,
  ): number => {
    const existing = idToIndex.get(node.id);
    if (existing !== undefined) return existing;
    const idx = rawNodes.length;
    rawNodes.push(node);
    idToIndex.set(node.id, idx);
    return idx;
  };

  const edgeKeys = new Set<string>();
  const pushEdge = (source: number, target: number, kind: SpatialEdgeKind, strain = 0.25) => {
    if (source === target || source < 0 || target < 0) return;
    if (source >= rawNodes.length || target >= rawNodes.length) return;
    const key = `${source}->${target}:${kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    const eIdx = rawEdges.length + 1;
    rawEdges.push({
      id: `edge:${key}`,
      vectorAddress: `e:${rawNodes[source].shortCode}.${eIdx}.${kind.toUpperCase()}`,
      source,
      target,
      kind,
      strain,
    });
  };

  // ── 1. 真实业务实体拓扑 (Project -> Lane -> Worktree -> WorkItem / Agent) ──
  const projects = input.projects.slice(0, MAX_PROJECTS);
  const lanes = input.lanes.slice(0, MAX_LANES);
  const worktrees = input.worktrees.slice(0, MAX_WORKTREES);
  const workItems = input.workItems.slice(0, MAX_WORK_ITEMS);
  const agents = input.agentSessions.slice(0, MAX_AGENTS);

  const projectNodeIdxById = new Map<string, number>();
  const projectOrdById = new Map<string, number>();
  projects.forEach((p, pi) => {
    const ord = pi + 1;
    const idx = pushNode({
      id: `project:${p.id}`,
      vectorAddress: `${ord}.0.0.0`,
      kind: "project",
      subDomain: "Hardware",
      label: p.name || p.key,
      shortCode: p.key || `P${ord}`,
      href: `/projects?project_id=${encodeURIComponent(p.id)}`,
      entityRef: { kind: "project", id: p.id },
      stratum: 4,
      bipartiteSet: 0,
    });
    projectNodeIdxById.set(p.id, idx);
    projectOrdById.set(p.id, ord);
  });

  const laneNodeIdxById = new Map<string, number>();
  const laneOrdById = new Map<string, number>();
  lanes.forEach((lane, li) => {
    const ord = li + 1;
    const pIdx = lane.project_id ? projectNodeIdxById.get(lane.project_id) : undefined;
    const pOrd = lane.project_id ? (projectOrdById.get(lane.project_id) ?? 0) : 0;
    const idx = pushNode({
      id: `lane:${lane.id}`,
      vectorAddress: `${pOrd}.${ord}.0.0`,
      kind: "lane",
      subDomain: "Routing",
      label: lane.name,
      shortCode: shortSlug(lane.name, 8),
      href: `/projects?tab=lane`,
      entityRef: { kind: "lane", id: lane.id },
      stratum: 3,
      bipartiteSet: 0,
    });
    laneNodeIdxById.set(lane.id, idx);
    laneOrdById.set(lane.id, ord);
    if (pIdx !== undefined) {
      pushEdge(pIdx, idx, "mount", 0.2);
    }
  });

  const worktreeNodeIdxById = new Map<string, number>();
  const worktreeOrdById = new Map<string, number>();
  worktrees.forEach((wt, wi) => {
    const ord = wi + 1;
    const lIdx = wt.lane_id ? laneNodeIdxById.get(wt.lane_id) : undefined;
    const pIdx = wt.project_id ? projectNodeIdxById.get(wt.project_id) : undefined;
    const pOrd = wt.project_id ? (projectOrdById.get(wt.project_id) ?? 0) : 0;
    const lOrd = wt.lane_id ? (laneOrdById.get(wt.lane_id) ?? 0) : 0;
    const parentIdx = lIdx ?? pIdx;
    const idx = pushNode({
      id: `worktree:${wt.id}`,
      vectorAddress: `${pOrd}.${lOrd}.${ord}.0`,
      kind: "worktree",
      subDomain: "KernelDriver",
      label: wt.branch ? `${wt.name} (${wt.branch})` : wt.name,
      shortCode: shortSlug(wt.name, 9),
      href: "/worktree",
      status: wt.status,
      entityRef: { kind: "worktree", id: wt.id },
      stratum: 2,
      bipartiteSet: 1,
    });
    worktreeNodeIdxById.set(wt.id, idx);
    worktreeOrdById.set(wt.id, ord);
    if (parentIdx !== undefined) {
      pushEdge(parentIdx, idx, "mount", wt.status === "conflict" ? 0.9 : 0.3);
    }
  });

  const workItemNodeIdxById = new Map<string, number>();
  workItems.forEach((wi, ti) => {
    const wIdx = wi.worktree_id ? worktreeNodeIdxById.get(wi.worktree_id) : undefined;
    const pIdx = wi.project_id ? projectNodeIdxById.get(wi.project_id) : undefined;
    const pOrd = wi.project_id ? (projectOrdById.get(wi.project_id) ?? 0) : 0;
    const wOrd = wi.worktree_id ? (worktreeOrdById.get(wi.worktree_id) ?? 0) : 0;
    const parentIdx = wIdx ?? pIdx;
    const blocked = wi.status === "blocked" || wi.priority === "p0";
    const idx = pushNode({
      id: `task:${wi.id}`,
      vectorAddress: `${pOrd}.0.${wOrd}.${ti + 1}`,
      kind: "task",
      subDomain: "Vector",
      label: wi.title ? `${wi.key} · ${shortSlug(wi.title, 18)}` : wi.key,
      shortCode: wi.key || `T${ti + 1}`,
      href: `/kanban`,
      status: wi.status,
      entityRef: { kind: "task", id: wi.id },
      stratum: 1,
      bipartiteSet: 1,
    });
    workItemNodeIdxById.set(wi.id, idx);
    if (parentIdx !== undefined) {
      pushEdge(parentIdx, idx, "depend", blocked ? 0.85 : 0.35);
    }
  });

  const agentNodeIndices: number[] = [];
  const agentNodeIdxById = new Map<string, number>();
  agents.forEach((ag, ai) => {
    const wtIdx = ag.worktree_id ? worktreeNodeIdxById.get(ag.worktree_id) : undefined;
    const wOrd = ag.worktree_id ? (worktreeOrdById.get(ag.worktree_id) ?? 0) : 0;
    const idx = pushNode({
      id: `agent:${ag.id}`,
      vectorAddress: `5.${ai + 1}.${wOrd}.0`,
      kind: "agent",
      subDomain: "Compute",
      label: `${ag.name || ag.agent_kind} (${ag.status})`,
      shortCode: shortSlug((ag.agent_kind || "AGT").toUpperCase(), 7),
      href: "/agents",
      status: ag.status,
      entityRef: { kind: "agent", id: ag.id },
      stratum: 2,
      bipartiteSet: 0,
    });
    agentNodeIndices.push(idx);
    agentNodeIdxById.set(ag.id, idx);
    if (wtIdx !== undefined) {
      pushEdge(idx, wtIdx, "signal", ag.status === "failed" ? 0.95 : 0.45);
    }
  });

  // 实体显式 Relation 边 (如 blocks / duplicates / relates_to / parent_of)
  (input.relations ?? []).forEach((rel) => {
    const sIdx =
      workItemNodeIdxById.get(rel.from_id) ??
      worktreeNodeIdxById.get(rel.from_id) ??
      agentNodeIdxById.get(rel.from_id);
    const tIdx =
      workItemNodeIdxById.get(rel.to_id) ??
      worktreeNodeIdxById.get(rel.to_id) ??
      agentNodeIdxById.get(rel.to_id);
    if (sIdx !== undefined && tIdx !== undefined) {
      pushEdge(sIdx, tIdx, rel.kind === "blocks" ? "depend" : "link", 0.65);
    }
  });

  const liveEntityCount = rawNodes.length;

  // ── 2. 应用功能拓扑星座 (来自真实 ALL_MODULES 导航注册表) ──
  let moduleNodeCount = 0;
  if (includeModules) {
    const catIdxMap = new Map<ModuleCategory, number>();
    CATEGORY_ORDER.forEach((cat, ci) => {
      const idx = pushNode({
        id: `cat:${cat}`,
        vectorAddress: `0.${ci + 1}.0.0`,
        kind: "category",
        subDomain: "Routing",
        label: `${CATEGORY_TITLE[cat]} Domain`,
        shortCode: CATEGORY_TITLE[cat].toUpperCase(),
        category: cat,
        stratum: 3,
        bipartiteSet: 0,
      });
      catIdxMap.set(cat, idx);
    });

    // 构建核心域骨架环 (保证 5 域在 k-core & Tarjan 中呈现清晰架构环/桥)
    const coreHub = catIdxMap.get("core");
    const workHub = catIdxMap.get("work");
    const agentHub = catIdxMap.get("agent");
    const integHub = catIdxMap.get("integration");
    const sysHub = catIdxMap.get("system");
    if (coreHub !== undefined && workHub !== undefined) pushEdge(coreHub, workHub, "mount", 0.25);
    if (coreHub !== undefined && agentHub !== undefined) pushEdge(coreHub, agentHub, "mount", 0.25);
    if (workHub !== undefined && agentHub !== undefined) pushEdge(workHub, agentHub, "use", 0.35);
    if (coreHub !== undefined && integHub !== undefined) pushEdge(coreHub, integHub, "signal", 0.35);
    if (integHub !== undefined && sysHub !== undefined) pushEdge(integHub, sysHub, "depend", 0.45);

    const modIdxById = new Map<string, number>();
    ALL_MODULES.forEach((mod, mi) => {
      const catRank = CATEGORY_ORDER.indexOf(mod.category) + 1;
      const idx = pushNode({
        id: `mod:${mod.id}`,
        vectorAddress: `0.${catRank}.${mi + 1}.0`,
        kind: "module",
        subDomain: "Service",
        label: mod.label,
        shortCode: mod.code,
        href: mod.href,
        category: mod.category,
        entityRef: { kind: "module", id: mod.id },
        stratum: mod.isCore ? 2 : 0,
        bipartiteSet: mod.category === "work" || mod.category === "core" ? 1 : 0,
      });
      modIdxById.set(mod.id, idx);
      moduleNodeCount += 1;

      const catIdx = catIdxMap.get(mod.category);
      if (catIdx !== undefined) {
        pushEdge(catIdx, idx, "mount", 0.2);
      }
    });

    // 功能语义耦合边 (体现模块真实协同关系, e.g. kanban <-> sprint, workflow <-> agents, worktree <-> canvas)
    const modCouplings: [string, string, SpatialEdgeKind][] = [
      ["projects", "worktree", "mount"],
      ["projects", "kanban", "use"],
      ["kanban", "issues", "link"],
      ["kanban", "review", "signal"],
      ["worktree", "canvas", "use"],
      ["worktree", "sandbox", "signal"],
      ["worktree", "projects", "depend"],
      ["agents", "workflow", "signal"],
      ["agents", "team", "link"],
      ["inbox", "review", "signal"],
      ["analytics", "projects", "use"],
      ["settings", "advanced-settings", "mount"],
      ["advanced-settings", "sandbox", "depend"],
    ];
    for (const [fromMod, toMod, kind] of modCouplings) {
      const a = modIdxById.get(fromMod);
      const b = modIdxById.get(toMod);
      if (a !== undefined && b !== undefined) {
        pushEdge(a, b, kind, 0.3);
      }
    }

    // 真实实体到功能入口的桥接边 (Bridge): 当有实时实体时连接它们与模块站
    if (projects.length > 0 && modIdxById.get("projects") !== undefined) {
      pushEdge(projectNodeIdxById.get(projects[0].id)!, modIdxById.get("projects")!, "use", 0.3);
    }
    if (worktrees.length > 0 && modIdxById.get("worktree") !== undefined) {
      pushEdge(worktreeNodeIdxById.get(worktrees[0].id)!, modIdxById.get("worktree")!, "use", 0.35);
    }
    if (workItems.length > 0 && modIdxById.get("kanban") !== undefined) {
      pushEdge(workItemNodeIdxById.get(workItems[0].id)!, modIdxById.get("kanban")!, "link", 0.35);
    }
    if (agentNodeIndices.length > 0 && modIdxById.get("agents") !== undefined) {
      pushEdge(agentNodeIndices[0], modIdxById.get("agents")!, "signal", 0.4);
    }
  }

  // ── 3. 运行图论分析: 度数 / k-core / Tarjan 割点与桥 ──
  const n = rawNodes.length;
  const inDegree = new Array<number>(n).fill(0);
  const outDegree = new Array<number>(n).fill(0);
  const adj: number[][] = Array.from({ length: n }, () => []);
  const adjWithEdge: { to: number; edgeIdx: number }[][] = Array.from({ length: n }, () => []);

  rawEdges.forEach((e, idx) => {
    outDegree[e.source] += 1;
    inDegree[e.target] += 1;
    adj[e.source].push(e.target);
    adj[e.target].push(e.source);
    adjWithEdge[e.source].push({ to: e.target, edgeIdx: idx });
    adjWithEdge[e.target].push({ to: e.source, edgeIdx: idx });
  });

  const uniqueAdj = adj.map((neighbors) => Array.from(new Set(neighbors)));
  const { coreness, maxCore } = computeKCore(n, uniqueAdj);
  const { articulations, bridges, componentIds, componentCount } = computeTarjanAnalysis(
    n,
    rawEdges.map((e, index) => ({ ...e, index })),
  );

  const nodes: SpatialNode[] = rawNodes.map((node, index) => ({
    ...node,
    index,
    degree: uniqueAdj[index].length,
    inDegree: inDegree[index],
    outDegree: outDegree[index],
    coreness: coreness[index],
    isArticulation: articulations.has(index),
    componentId: componentIds[index],
  }));

  const edges: SpatialEdge[] = rawEdges.map((edge, index) => ({
    ...edge,
    index,
    isBridge: bridges.has(index),
  }));

  const possibleEdges = n > 1 ? (n * (n - 1)) / 2 : 1;
  const density = edges.length / possibleEdges;

  const signature = [
    nodes.map((x) => `${x.id}:${x.status ?? ""}`).join(","),
    edges.length,
    includeModules ? "M1" : "M0",
  ].join("|");

  return {
    nodes,
    edges,
    metrics: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      liveEntityCount,
      moduleNodeCount,
      maxCore,
      articulationCount: articulations.size,
      bridgeCount: bridges.size,
      componentCount,
      density,
      hasLiveEntities: liveEntityCount > 0,
    },
    signature,
  };
}

/** Batagelj-Zaveršnik k-core 剥壳分解: 严格等价于重复剥除当前最小度数节点 */
export function computeKCore(
  nodeCount: number,
  adj: readonly (readonly number[])[],
): { coreness: number[]; maxCore: number } {
  if (nodeCount === 0) return { coreness: [], maxCore: 0 };
  const deg = adj.map((nbrs) => nbrs.length);
  const maxD = deg.reduce((acc, d) => Math.max(acc, d), 0);
  const core = new Array<number>(nodeCount).fill(0);
  const removed = new Array<boolean>(nodeCount).fill(false);

  // 按当前度数迭代剥壳 (N <= ~100, O(V + E) 极快且无浮点)
  let remaining = nodeCount;
  let k = 0;
  while (remaining > 0 && k <= maxD + 1) {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (let u = 0; u < nodeCount; u++) {
        if (!removed[u] && deg[u] <= k) {
          removed[u] = true;
          core[u] = k;
          remaining -= 1;
          progressed = true;
          for (const v of adj[u]) {
            if (!removed[v] && deg[v] > 0) {
              deg[v] -= 1;
            }
          }
        }
      }
    }
    k += 1;
  }

  const maxCore = core.reduce((acc, c) => Math.max(acc, c), 0);
  return { coreness: core, maxCore };
}

/** Tarjan 割点 (Articulation Points) + 桥 (Bridges) + 无向连通分量 */
export function computeTarjanAnalysis(
  nodeCount: number,
  edges: readonly { index: number; source: number; target: number }[],
): {
  articulations: Set<number>;
  bridges: Set<number>;
  componentIds: number[];
  componentCount: number;
} {
  const adj: { to: number; edgeIdx: number }[][] = Array.from({ length: nodeCount }, () => []);
  for (const e of edges) {
    if (e.source === e.target) continue;
    adj[e.source].push({ to: e.target, edgeIdx: e.index });
    adj[e.target].push({ to: e.source, edgeIdx: e.index });
  }

  const disc = new Array<number>(nodeCount).fill(-1);
  const low = new Array<number>(nodeCount).fill(0);
  const componentIds = new Array<number>(nodeCount).fill(0);
  const articulations = new Set<number>();
  const bridges = new Set<number>();
  let timer = 0;
  let compCount = 0;

  const dfs = (u: number, parentEdge: number, compId: number) => {
    disc[u] = low[u] = timer++;
    componentIds[u] = compId;
    let children = 0;

    for (const { to: v, edgeIdx } of adj[u]) {
      if (edgeIdx === parentEdge) continue;
      if (disc[v] === -1) {
        children += 1;
        dfs(v, edgeIdx, compId);
        low[u] = Math.min(low[u], low[v]);
        if (parentEdge !== -1 && low[v] >= disc[u]) {
          articulations.add(u);
        }
        if (low[v] > disc[u]) {
          bridges.add(edgeIdx);
        }
      } else {
        low[u] = Math.min(low[u], disc[v]);
      }
    }

    if (parentEdge === -1 && children > 1) {
      articulations.add(u);
    }
  };

  for (let i = 0; i < nodeCount; i++) {
    if (disc[i] === -1) {
      dfs(i, -1, compCount);
      compCount += 1;
    }
  }

  return { articulations, bridges, componentIds, componentCount: compCount };
}

/** BFS 最短跳距映射 (用于点击节点后 1-hop / 2-hop 因果高亮) */
export function computeBfsDistances(
  nodeCount: number,
  edges: readonly { source: number; target: number }[],
  startIndex: number,
): number[] {
  const dist = new Array<number>(nodeCount).fill(-1);
  if (startIndex < 0 || startIndex >= nodeCount) return dist;

  const adj: number[][] = Array.from({ length: nodeCount }, () => []);
  for (const e of edges) {
    adj[e.source].push(e.target);
    adj[e.target].push(e.source);
  }

  dist[startIndex] = 0;
  const queue: number[] = [startIndex];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of adj[u]) {
      if (dist[v] === -1) {
        dist[v] = dist[u] + 1;
        queue.push(v);
      }
    }
  }
  return dist;
}

/**
 * 计算 4 种确定性立体图论构造的 3D 坐标:
 * - strata: 严格按层级流形 (Project -> Lane/Category -> Worktree/Agent -> Task/Module)
 * - kcore: k-核同心球壳 (高 k 核居中形成致密核, 低 k 壳在外轨)
 * - tarjan: 按连通分量与割点拓扑张开 (割点居中提脊, 非割点分支向外展开)
 * - bipartite: 双部空间平面 (Partition 0 执行/控制左侧弧面 ↔ Partition 1 工件/任务右侧弧面)
 */
export function compute3DLayout(
  graph: SpatialGraph,
  mode: TopologyMode,
): [number, number, number][] {
  const { nodes, metrics } = graph;
  const n = nodes.length;
  if (n === 0) return [];

  const positions: [number, number, number][] = new Array(n);

  if (mode === "strata") {
    // ── 功能群组立体星座聚类 (方便一眼识别 5 大功能群组 + 业务实体内环) ──
    const SECTOR_ORDER: ModuleCategory[] = ["core", "work", "agent", "integration", "system"];
    const sectorCenters = new Map<ModuleCategory, [number, number, number]>();
    const sectorRadius = 9.2;
    SECTOR_ORDER.forEach((cat, sIdx) => {
      const theta = (sIdx / SECTOR_ORDER.length) * Math.PI * 2 - Math.PI / 2;
      const yOffset = sIdx % 2 === 0 ? 1.8 : -1.4;
      sectorCenters.set(cat, [
        Math.cos(theta) * sectorRadius,
        yOffset,
        Math.sin(theta) * sectorRadius,
      ]);
    });

    // 收集每个功能群组的 category hub 与 module 节点
    const modulesByCat = new Map<ModuleCategory, number[]>();
    const liveBuckets = new Map<number, number[]>();
    for (const node of nodes) {
      if (node.kind === "category" && node.category) {
        const center = sectorCenters.get(node.category) ?? [0, 0, 0];
        positions[node.index] = [center[0], center[1] + 1.2, center[2]];
      } else if (node.kind === "module" && node.category) {
        const list = modulesByCat.get(node.category) ?? [];
        list.push(node.index);
        modulesByCat.set(node.category, list);
      } else {
        const list = liveBuckets.get(node.stratum) ?? [];
        list.push(node.index);
        liveBuckets.set(node.stratum, list);
      }
    }

    // 每个功能群组的模块围绕其 Domain Hub 成紧凑三维轨道环
    for (const [cat, modIdxs] of modulesByCat.entries()) {
      const center = sectorCenters.get(cat) ?? [0, 0, 0];
      const count = modIdxs.length;
      const orbitR = Math.min(3.6, 1.9 + Math.sqrt(count) * 0.55);
      modIdxs.forEach((nodeIdx, posInCat) => {
        const a = (posInCat / Math.max(1, count)) * Math.PI * 2 + 0.3;
        const ringLayer = count > 7 && posInCat % 2 === 1 ? 1.32 : 0.92;
        const r = orbitR * ringLayer;
        positions[nodeIdx] = [
          center[0] + Math.cos(a) * r,
          center[1] - 0.6 + Math.sin(a * 2) * 0.55,
          center[2] + Math.sin(a) * r,
        ];
      });
    }

    // 业务实体 (Project / Lane / Worktree / Agent / Task) 位于中央内环流形
    const yForStratum: Record<number, number> = {
      4: 4.8,
      3: 2.8,
      2: 0.6,
      1: -1.8,
      0: -3.8,
    };
    for (const [stratum, idxs] of liveBuckets.entries()) {
      const yBase = yForStratum[stratum] ?? 0;
      const count = idxs.length;
      const baseR = count <= 1 ? 0 : Math.min(4.8, 1.8 + Math.sqrt(count) * 1.1);
      idxs.forEach((nodeIdx, posInBucket) => {
        const angle = (posInBucket / Math.max(1, count)) * Math.PI * 2 + stratum * 0.42;
        const r = baseR * (count > 6 && posInBucket % 2 === 1 ? 1.25 : 1.0);
        positions[nodeIdx] = [
          Math.cos(angle) * r,
          yBase + Math.sin(angle * 2) * 0.35,
          Math.sin(angle) * r,
        ];
      });
    }
    return positions;
  }

  if (mode === "kcore") {
    // 同心 Fibonacci 球壳: coreness 越高半径越小 (核内聚集)
    const maxK = Math.max(1, metrics.maxCore);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const shellBuckets = new Map<number, number[]>();
    for (const node of nodes) {
      const list = shellBuckets.get(node.coreness) ?? [];
      list.push(node.index);
      shellBuckets.set(node.coreness, list);
    }

    for (const [k, idxs] of shellBuckets.entries()) {
      const shellNorm = (maxK - k) / maxK;
      const radius = 2.4 + shellNorm * 8.6;
      const count = idxs.length;
      idxs.forEach((nodeIdx, i) => {
        if (count === 1 && k === maxK) {
          positions[nodeIdx] = [0, 0.5, 0];
          return;
        }
        const y = 1 - ((i + 0.5) / count) * 2;
        const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * (i + 1) + k * 0.7;
        positions[nodeIdx] = [
          Math.cos(theta) * rSlice * radius,
          y * radius * 0.78,
          Math.sin(theta) * rSlice * radius,
        ];
      });
    }
    return positions;
  }

  if (mode === "tarjan") {
    // 割点隆起脊线 + 各分支向外辐射, 使瓶颈与桥一目了然
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const artNodes = nodes.filter((nd) => nd.isArticulation);
    const normalNodes = nodes.filter((nd) => !nd.isArticulation);

    artNodes.forEach((nd, i) => {
      const count = artNodes.length;
      const spread = count <= 1 ? 0 : ((i / (count - 1)) - 0.5) * 9.0;
      const z = Math.sin(i * 1.4) * 2.2;
      positions[nd.index] = [spread, 2.8 + (nd.degree % 3) * 0.5, z];
    });

    normalNodes.forEach((nd, i) => {
      const compOffset = nd.componentId * 1.1;
      const angle = goldenAngle * (i + 1) + compOffset;
      const radius = 6.2 + (i % 5) * 1.15;
      const y = -2.6 + ((i % 4) - 1.5) * 1.1;
      positions[nd.index] = [
        Math.cos(angle) * radius,
        y,
        Math.sin(angle) * radius * 0.85,
      ];
    });
    return positions;
  }

  // "bipartite": Partition 0 (左侧控制/执行弧面) <-> Partition 1 (右侧工作/任务弧面)
  const left = nodes.filter((nd) => nd.bipartiteSet === 0);
  const right = nodes.filter((nd) => nd.bipartiteSet === 1);

  const placePlane = (list: SpatialNode[], xCenter: number, tiltSign: number) => {
    const m = list.length;
    if (m === 0) return;
    const cols = Math.max(1, Math.ceil(Math.sqrt(m)));
    const rows = Math.max(1, Math.ceil(m / cols));
    list.forEach((nd, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const u = cols === 1 ? 0 : (col / (cols - 1) - 0.5);
      const v = rows === 1 ? 0 : (row / (rows - 1) - 0.5);
      // 微曲面弧度, 增强立体感且避免跨平面连线互相重叠
      const arcX = xCenter + tiltSign * (u * u + v * v) * 1.8;
      const y = -v * Math.min(11, rows * 2.4);
      const z = u * Math.min(13, cols * 2.5);
      positions[nd.index] = [arcX, y, z];
    });
  };

  placePlane(left, -6.5, -1);
  placePlane(right, 6.5, 1);
  return positions;
}

export type ParsedSpatialCommand =
  | { type: "topology"; mode: TopologyMode }
  | { type: "view"; mode: SpatialViewMode }
  | { type: "focus"; query: string }
  | { type: "open"; query: string }
  | { type: "frame" }
  | { type: "toggleOrbit" }
  | { type: "clear" }
  | { type: "help" }
  | { type: "unknown"; raw: string };

/** 解析底栏 GOS-style 图命令 (e.g. `kcore`, `tarjan`, `focus kanban`, `open /projects`, `frame`) */
export function parseSpatialGraphCommand(raw: string): ParsedSpatialCommand {
  const trimmed = raw.trim();
  if (!trimmed) return { type: "help" };
  const lower = trimmed.toLowerCase();

  if (lower === "strata" || lower === "topo strata") return { type: "topology", mode: "strata" };
  if (lower === "kcore" || lower === "k-core" || lower === "graph kcore")
    return { type: "topology", mode: "kcore" };
  if (lower === "tarjan" || lower === "bridge" || lower === "articulation")
    return { type: "topology", mode: "tarjan" };
  if (lower === "bipartite" || lower === "graph bipartite")
    return { type: "topology", mode: "bipartite" };

  if (lower === "stage") return { type: "view", mode: "stage" };
  if (lower === "split") return { type: "view", mode: "split" };
  if (lower === "universe" || lower === "show" || lower === "3d")
    return { type: "view", mode: "universe" };

  if (lower === "frame" || lower === "reset" || lower === "f") return { type: "frame" };
  if (lower === "orbit") return { type: "toggleOrbit" };
  if (lower === "select clear" || lower === "clear" || lower === "back") return { type: "clear" };
  if (lower === "help" || lower === "?") return { type: "help" };

  if (lower.startsWith("focus ") || lower.startsWith("node ")) {
    const q = trimmed.replace(/^(focus|node)\s+/i, "").trim();
    return q ? { type: "focus", query: q } : { type: "help" };
  }
  if (lower.startsWith("open ") || lower.startsWith("cd ")) {
    const q = trimmed.replace(/^(open|cd)\s+/i, "").trim();
    return q ? { type: "open", query: q } : { type: "help" };
  }

  return { type: "focus", query: trimmed };
}

/** 按标签、shortCode、VectorAddress 或路由模糊查找节点 */
export function findMatchingSpatialNode(graph: SpatialGraph, query: string): SpatialNode | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    graph.nodes.find((n) => n.vectorAddress.toLowerCase() === q) ??
    graph.nodes.find((n) => n.shortCode.toLowerCase() === q) ??
    graph.nodes.find((n) => n.id.toLowerCase() === q || n.href?.toLowerCase() === q) ??
    graph.nodes.find(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        n.shortCode.toLowerCase().includes(q) ||
        (n.href?.toLowerCase().includes(q) ?? false),
    ) ??
    null
  );
}
