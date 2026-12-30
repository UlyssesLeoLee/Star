/*
@cypher schema=1 source_sha256=6c9efa27b4ebf491a20b778b9ea8710ac8b7f52218bacdea304f06a256e68739
MERGE (self:File {path:"frontend/src/lib/langgraph/langGraphModel.ts"})
MERGE (build:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.ts::buildStarBranchLangGraph",kind:"function"})
MERGE (trace:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.ts::runLangGraphTrace",kind:"function"})
MERGE (layout:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.ts::autoLayoutLangGraph",kind:"function"})
MERGE (toPy:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.ts::exportLangGraphToPython",kind:"function"})
MERGE (fromPy:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.ts::importLangGraphFromPython",kind:"function"})
MERGE (fromJson:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.ts::importLangGraphFromJson",kind:"function"})
MERGE (self)-[:DEFINES]->(build)
MERGE (self)-[:DEFINES]->(trace)
MERGE (self)-[:DEFINES]->(layout)
MERGE (self)-[:DEFINES]->(toPy)
MERGE (self)-[:DEFINES]->(fromPy)
MERGE (self)-[:DEFINES]->(fromJson)
@endcypher
*/

export type LangGraphNodeKind =
  | "start"
  | "end"
  | "agent"
  | "tool"
  | "router"
  | "human_gate"
  | "subgraph";

export type LangGraphExecStatus =
  | "idle"
  | "running"
  | "completed"
  | "interrupted"
  | "failed";

export interface LangGraphNodeConfig {
  role?: string;
  command?: string;
  conditionKey?: string;
  description?: string;
  subgraphId?: string;
  subgraph?: LangGraphDefinition;
  /** Optional typed adapter tag connecting LangGraph nodes to STAR subsystems. */
  adapter?:
    | "compile_contract"
    | "prepare_worktree"
    | "rag_retrieve_similar"
    | "agent_execute"
    | "computer_use"
    | "git_status"
    | "verify_gate"
    | "finalize_delivery"
    | "wait"
    | "canvas_node";
  /** Optional raw canvas flow_config preserved during Canvas -> LangGraph compilation. */
  flowConfig?: Record<string, unknown>;
}

export interface LangGraphNode {
  id: string;
  label: string;
  kind: LangGraphNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  config: LangGraphNodeConfig;
}

export interface LangGraphEdge {
  id: string;
  source: string;
  target: string;
  kind: "normal" | "conditional";
  conditionLabel?: string;
  branchKey?: string;
}

export type LangGraphStateValue = string | number | boolean | null | string[];
export type LangGraphState = Record<string, LangGraphStateValue>;

export interface LangGraphDefinition {
  id: string;
  name: string;
  threadId: string;
  stateSchema: Record<string, string>;
  initialState: LangGraphState;
  nodes: LangGraphNode[];
  edges: LangGraphEdge[];
}

export interface LangGraphCheckpoint {
  stepIndex: number;
  checkpointId: string;
  activeNodeId: string;
  takenEdgeId: string | null;
  status: LangGraphExecStatus;
  stateBefore: LangGraphState;
  stateAfter: LangGraphState;
  note: string;
}

export interface LangGraphContextInput {
  projectId?: string | null;
  laneId?: string | null;
  worktreeId?: string | null;
  branch?: string | null;
  workItemTitle?: string | null;
}

export const LANGGRAPH_NODE_SIZE = { width: 200, height: 84 } as const;

export function buildStarBranchLangGraph(
  ctx: LangGraphContextInput = {},
): LangGraphDefinition {
  const worktree = ctx.worktreeId || "wt-relation-bfs";
  const branch = ctx.branch || "feat/relation-bfs";
  const taskTitle = ctx.workItemTitle || "BFS 环检测与验证";

  return {
    id: `lg-${worktree}`,
    name: `${branch} · LangGraph 执行图`,
    threadId: `thread-${worktree}-001`,
    stateSchema: {
      worktree: "str",
      branch: "str",
      task: "str",
      test_passed: "bool",
      human_approved: "bool",
      iteration: "int",
      status: "str",
    },
    initialState: {
      worktree,
      branch,
      task: taskTitle,
      test_passed: false,
      human_approved: false,
      iteration: 0,
      status: "initialized",
    },
    nodes: [
      {
        id: "__start__",
        label: "__start__",
        kind: "start",
        x: 60,
        y: 200,
        width: 140,
        height: 64,
        config: { description: "StateGraph 入口" },
      },
      {
        id: "load_context",
        label: "加载 Worktree 上下文",
        kind: "tool",
        x: 260,
        y: 190,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          command: `git -C ${worktree} status --porcelain`,
          description: "读取当前分支、任务卡与隔离工作区基线",
        },
      },
      {
        id: "agent_coder",
        label: "Agent 实现节点",
        kind: "agent",
        x: 520,
        y: 190,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          role: "Worker Agent",
          description: "依据 .nema 规约与任务卡修改代码并生成补丁",
        },
      },
      {
        id: "run_tests",
        label: "执行验证门禁",
        kind: "tool",
        x: 780,
        y: 190,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          command: "cargo test --workspace",
          description: "运行单元测试与静态检查，写回 test_passed",
        },
      },
      {
        id: "route_verify",
        label: "条件路由 · 门禁判定",
        kind: "router",
        x: 1040,
        y: 190,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          conditionKey: "test_passed",
          description: "test_passed == true 进入人工审批，否则回边修复",
        },
      },
      {
        id: "agent_fix",
        label: "Agent 自愈修复 (Loop)",
        kind: "agent",
        x: 780,
        y: 370,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          role: "Debug Agent",
          description: "读取失败用例输出并修复后重跑验证",
        },
      },
      {
        id: "human_approval",
        label: "人工审批闸门 (Interrupt)",
        kind: "human_gate",
        x: 1300,
        y: 190,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          role: "Ulysses",
          conditionKey: "human_approved",
          description: "interrupt_before 挂起等待人工确认",
        },
      },
      {
        id: "__end__",
        label: "__end__",
        kind: "end",
        x: 1560,
        y: 200,
        width: 140,
        height: 64,
        config: { description: "StateGraph 终态" },
      },
    ],
    edges: [
      { id: "e-start-load", source: "__start__", target: "load_context", kind: "normal" },
      { id: "e-load-coder", source: "load_context", target: "agent_coder", kind: "normal" },
      { id: "e-coder-tests", source: "agent_coder", target: "run_tests", kind: "normal" },
      { id: "e-tests-route", source: "run_tests", target: "route_verify", kind: "normal" },
      {
        id: "e-route-approve",
        source: "route_verify",
        target: "human_approval",
        kind: "conditional",
        branchKey: "pass",
        conditionLabel: "test_passed == true",
      },
      {
        id: "e-route-fix",
        source: "route_verify",
        target: "agent_fix",
        kind: "conditional",
        branchKey: "retry",
        conditionLabel: "test_passed == false",
      },
      { id: "e-fix-tests", source: "agent_fix", target: "run_tests", kind: "normal" },
      { id: "e-approve-end", source: "human_approval", target: "__end__", kind: "normal" },
    ],
  };
}

function cloneState(state: LangGraphState): LangGraphState {
  return { ...state };
}

function pickNextEdge(
  graph: LangGraphDefinition,
  node: LangGraphNode,
  state: LangGraphState,
): LangGraphEdge | null {
  const outgoing = graph.edges.filter((e) => e.source === node.id);
  if (outgoing.length === 0) return null;
  if (outgoing.length === 1 && outgoing[0].kind === "normal") {
    return outgoing[0];
  }

  const key = node.config.conditionKey || "test_passed";
  const val = state[key];
  const truthy = Boolean(val);

  const condEdges = outgoing.filter((e) => e.kind === "conditional");
  if (condEdges.length > 0) {
    if (truthy) {
      return (
        condEdges.find(
          (e) =>
            e.branchKey === "pass" ||
            e.branchKey === "true" ||
            (e.conditionLabel ?? "").includes("true"),
        ) ?? condEdges[0]
      );
    }
    return (
      condEdges.find(
        (e) =>
          e.branchKey === "retry" ||
          e.branchKey === "false" ||
          (e.conditionLabel ?? "").includes("false"),
      ) ??
      condEdges[1] ??
      condEdges[0]
    );
  }

  return outgoing[0];
}

function applyNodeTransition(
  node: LangGraphNode,
  state: LangGraphState,
  stepIndex: number,
  depth = 0,
): { nextState: LangGraphState; status: LangGraphExecStatus; note: string } {
  const next = cloneState(state);
  if (node.kind === "start") {
    next.status = "running";
    return { nextState: next, status: "running", note: "进入 __start__，初始化 State" };
  }
  if (node.kind === "end") {
    next.status = "completed";
    return { nextState: next, status: "completed", note: "到达 __end__，执行完成" };
  }
  if (node.kind === "human_gate") {
    const approved = Boolean(next[node.config.conditionKey || "human_approved"]);
    if (!approved) {
      next.status = "interrupted";
      return {
        nextState: next,
        status: "interrupted",
        note: `在 ${node.label} 触发 interrupt_before，等待人工批准`,
      };
    }
    next.status = "approved";
    return {
      nextState: next,
      status: "running",
      note: `${node.label} 已批准，继续推进`,
    };
  }
  if (node.id === "agent_fix") {
    const prevIter = typeof next.iteration === "number" ? next.iteration : 0;
    next.iteration = prevIter + 1;
    // Simulate self-heal succeeding on retry iteration >= 1 unless user explicitly locked failure
    if (next.iteration >= 1 && next._forceFail !== true) {
      next.test_passed = true;
    }
    next.status = "fixed";
    return {
      nextState: next,
      status: "running",
      note: `${node.label} 完成第 ${next.iteration} 轮修复并准备重测`,
    };
  }
  if (node.kind === "tool") {
    next.status = `ran:${node.id}`;
    return {
      nextState: next,
      status: "running",
      note: `执行工具节点 ${node.label} (step ${stepIndex})`,
    };
  }
  if (node.kind === "subgraph") {
    if (depth >= 3) {
      next.status = "failed";
      return {
        nextState: next,
        status: "failed",
        note: `子图 ${node.label} 超过最大嵌套深度 (3)`,
      };
    }
    const childGraph = node.config.subgraph;
    if (!childGraph || childGraph.nodes.length === 0) {
      next.status = `subgraph:${node.config.subgraphId || node.id}`;
      return {
        nextState: next,
        status: "running",
        note: `调用子图 ${node.label} (${node.config.subgraphId || "inline"})`,
      };
    }
    const childCheckpoints = runLangGraphTraceInternal(childGraph, next, 12, depth + 1);
    const last = childCheckpoints[childCheckpoints.length - 1];
    if (last) {
      Object.assign(next, last.stateAfter);
      if (last.status === "interrupted" || last.status === "failed") {
        next.status = last.status;
        return {
          nextState: next,
          status: last.status,
          note: `子图 ${node.label} 在 ${last.activeNodeId} 状态为 ${last.status} (${childCheckpoints.length} 步)`,
        };
      }
    }
    next.status = `subgraph_done:${node.id}`;
    return {
      nextState: next,
      status: "running",
      note: `子图 ${node.label} 执行完成 (${childCheckpoints.length} 步)`,
    };
  }
  if (node.kind === "router") {
    const key = node.config.conditionKey || "test_passed";
    return {
      nextState: next,
      status: "running",
      note: `条件评估 ${key}=${String(next[key])}`,
    };
  }
  next.status = `ran:${node.id}`;
  return {
    nextState: next,
    status: "running",
    note: `执行节点 ${node.label}`,
  };
}

export function runLangGraphTrace(
  graph: LangGraphDefinition,
  stateOverrides: LangGraphState = {},
  maxSteps = 20,
): LangGraphCheckpoint[] {
  return runLangGraphTraceInternal(graph, stateOverrides, maxSteps, 0);
}

function runLangGraphTraceInternal(
  graph: LangGraphDefinition,
  stateOverrides: LangGraphState = {},
  maxSteps = 20,
  depth = 0,
): LangGraphCheckpoint[] {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n] as const));
  const startNode =
    graph.nodes.find((n) => n.kind === "start") ?? graph.nodes[0] ?? null;
  if (!startNode) return [];

  const checkpoints: LangGraphCheckpoint[] = [];
  let currentNode: LangGraphNode | null = startNode;
  let state: LangGraphState = { ...graph.initialState, ...stateOverrides };
  let lastTakenEdgeId: string | null = null;

  for (let step = 0; step < maxSteps && currentNode; step += 1) {
    const stateBefore = cloneState(state);
    const { nextState, status, note } = applyNodeTransition(currentNode, state, step, depth);
    state = nextState;

    checkpoints.push({
      stepIndex: step,
      checkpointId: `ckpt-${String(step + 1).padStart(3, "0")}`,
      activeNodeId: currentNode.id,
      takenEdgeId: lastTakenEdgeId,
      status,
      stateBefore,
      stateAfter: cloneState(state),
      note,
    });

    if (status === "completed" || status === "interrupted" || status === "failed") {
      break;
    }

    const nextEdge = pickNextEdge(graph, currentNode, state);
    if (!nextEdge) {
      break;
    }
    lastTakenEdgeId = nextEdge.id;
    currentNode = nodeById.get(nextEdge.target) ?? null;
  }

  return checkpoints;
}

export function autoLayoutLangGraph(graph: LangGraphDefinition): LangGraphDefinition {
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge.target);
    outgoing.set(edge.source, list);
  }

  const startNode =
    graph.nodes.find((n) => n.kind === "start") ?? graph.nodes[0];
  const depth = new Map<string, number>();
  if (startNode) {
    const queue: string[] = [startNode.id];
    depth.set(startNode.id, 0);
    while (queue.length > 0) {
      const id = queue.shift()!;
      const d = depth.get(id) ?? 0;
      for (const nextId of outgoing.get(id) ?? []) {
        if (!depth.has(nextId)) {
          depth.set(nextId, d + 1);
          queue.push(nextId);
        }
      }
    }
  }

  const byLayer = new Map<number, LangGraphNode[]>();
  for (const node of graph.nodes) {
    const d = depth.get(node.id) ?? 0;
    const list = byLayer.get(d) ?? [];
    list.push(node);
    byLayer.set(d, list);
  }

  const laidOutNodes = graph.nodes.map((node) => {
    const d = depth.get(node.id) ?? 0;
    const layer = byLayer.get(d) ?? [node];
    const idx = layer.findIndex((n) => n.id === node.id);
    return {
      ...node,
      x: 60 + d * 250,
      y: 120 + idx * 140,
    };
  });

  return { ...graph, nodes: laidOutNodes };
}

export function exportLangGraphToPython(graph: LangGraphDefinition): string {
  const lines: string[] = [
    "from typing import TypedDict",
    "from langgraph.graph import StateGraph, START, END",
    "from langgraph.checkpoint.memory import MemorySaver",
    "",
    "class AgentState(TypedDict):",
  ];
  const schemaEntries = Object.entries(graph.stateSchema);
  if (schemaEntries.length === 0) {
    lines.push("    status: str");
  } else {
    for (const [key, typ] of schemaEntries) {
      lines.push(`    ${key}: ${typ}`);
    }
  }
  lines.push("", "builder = StateGraph(AgentState)");

  for (const node of graph.nodes) {
    if (node.kind === "start" || node.kind === "end") continue;
    lines.push(`builder.add_node("${node.id}", ${node.id}_fn)  # ${node.label}`);
  }

  const normalEdges = graph.edges.filter((e) => e.kind === "normal");
  const condBySource = new Map<string, LangGraphEdge[]>();
  for (const edge of graph.edges) {
    if (edge.kind === "conditional") {
      const list = condBySource.get(edge.source) ?? [];
      list.push(edge);
      condBySource.set(edge.source, list);
    }
  }

  for (const edge of normalEdges) {
    const src = edge.source === "__start__" ? "START" : `"${edge.source}"`;
    const dst = edge.target === "__end__" ? "END" : `"${edge.target}"`;
    lines.push(`builder.add_edge(${src}, ${dst})`);
  }

  for (const [source, edges] of condBySource.entries()) {
    const mapping = edges
      .map((e, idx) => {
        const key = e.branchKey || `branch_${idx}`;
        const target = e.target === "__end__" ? "END" : `"${e.target}"`;
        return `"${key}": ${target}`;
      })
      .join(", ");
    lines.push(
      `builder.add_conditional_edges("${source}", route_${source}, {${mapping}})`,
    );
  }

  const interrupts = graph.nodes
    .filter((n) => n.kind === "human_gate")
    .map((n) => `"${n.id}"`);
  const interruptArg =
    interrupts.length > 0 ? `, interrupt_before=[${interrupts.join(", ")}]` : "";
  lines.push(
    "",
    `graph = builder.compile(checkpointer=MemorySaver()${interruptArg})`,
  );
  return lines.join("\n");
}

export function exportLangGraphToJson(graph: LangGraphDefinition): string {
  return JSON.stringify(graph, null, 2);
}

export function importLangGraphFromJson(
  raw: string,
): { ok: true; graph: LangGraphDefinition } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as Partial<LangGraphDefinition>;
    if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
      return { ok: false, error: "JSON 必须包含 nodes 与 edges 数组" };
    }
    const nodes: LangGraphNode[] = parsed.nodes.map((n, idx) => ({
      id: String(n.id || `node_${idx}`),
      label: String(n.label || n.id || `Node ${idx}`),
      kind: n.kind ?? "agent",
      x: typeof n.x === "number" ? n.x : 60 + idx * 240,
      y: typeof n.y === "number" ? n.y : 180,
      width: typeof n.width === "number" ? n.width : LANGGRAPH_NODE_SIZE.width,
      height: typeof n.height === "number" ? n.height : LANGGRAPH_NODE_SIZE.height,
      config: n.config ?? {},
    }));
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges: LangGraphEdge[] = parsed.edges
      .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((e, idx) => ({
        id: String(e.id || `edge_${idx}`),
        source: e.source,
        target: e.target,
        kind: e.kind === "conditional" ? "conditional" : "normal",
        conditionLabel: e.conditionLabel,
        branchKey: e.branchKey,
      }));

    const needsLayout = parsed.nodes.some(
      (n) => typeof n.x !== "number" || typeof n.y !== "number",
    );
    const graph: LangGraphDefinition = {
      id: String(parsed.id || "lg-imported"),
      name: String(parsed.name || "导入的 LangGraph"),
      threadId: String(parsed.threadId || "thread-imported-001"),
      stateSchema: parsed.stateSchema ?? { status: "str" },
      initialState: parsed.initialState ?? { status: "initialized" },
      nodes,
      edges,
    };
    return { ok: true, graph: needsLayout ? autoLayoutLangGraph(graph) : graph };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "JSON 解析失败",
    };
  }
}

export function importLangGraphFromPython(
  code: string,
): { ok: true; graph: LangGraphDefinition } | { ok: false; error: string } {
  const nodes = new Map<string, LangGraphNode>();
  const ensureNode = (rawId: string, kind: LangGraphNodeKind = "agent") => {
    const id = rawId === "START" ? "__start__" : rawId === "END" ? "__end__" : rawId;
    if (!nodes.has(id)) {
      const resolvedKind: LangGraphNodeKind =
        id === "__start__" ? "start" : id === "__end__" ? "end" : kind;
      nodes.set(id, {
        id,
        label: id,
        kind: resolvedKind,
        x: 0,
        y: 0,
        width:
          resolvedKind === "start" || resolvedKind === "end"
            ? 140
            : LANGGRAPH_NODE_SIZE.width,
        height:
          resolvedKind === "start" || resolvedKind === "end"
            ? 64
            : LANGGRAPH_NODE_SIZE.height,
        config: {},
      });
    }
    return id;
  };

  const addNodeRe = /\.add_node\(\s*["']([^"']+)["']/g;
  for (const match of code.matchAll(addNodeRe)) {
    const id = match[1];
    const kind: LangGraphNodeKind = id.includes("human") || id.includes("approve")
      ? "human_gate"
      : id.includes("route")
        ? "router"
        : id.includes("tool") || id.includes("test")
          ? "tool"
          : "agent";
    ensureNode(id, kind);
  }

  const edges: LangGraphEdge[] = [];
  const addEdgeRe =
    /\.add_edge\(\s*(START|END|["'][^"']+["'])\s*,\s*(START|END|["'][^"']+["'])\s*\)/g;
  for (const match of code.matchAll(addEdgeRe)) {
    const srcRaw = match[1].replace(/^["']|["']$/g, "");
    const dstRaw = match[2].replace(/^["']|["']$/g, "");
    const source = ensureNode(srcRaw);
    const target = ensureNode(dstRaw);
    edges.push({
      id: `e-${source}-${target}-${edges.length}`,
      source,
      target,
      kind: "normal",
    });
  }

  const condRe =
    /\.add_conditional_edges\(\s*["']([^"']+)["']\s*,\s*[^,]+,\s*\{([^}]+)\}\s*\)/g;
  for (const match of code.matchAll(condRe)) {
    const source = ensureNode(match[1], "router");
    const existing = nodes.get(source);
    if (existing && existing.kind === "agent") existing.kind = "router";
    const mapBody = match[2];
    const pairRe = /["']([^"']+)["']\s*:\s*(END|START|["'][^"']+["'])/g;
    for (const pair of mapBody.matchAll(pairRe)) {
      const branchKey = pair[1];
      const dstRaw = pair[2].replace(/^["']|["']$/g, "");
      const target = ensureNode(dstRaw);
      edges.push({
        id: `e-${source}-${target}-${branchKey}-${edges.length}`,
        source,
        target,
        kind: "conditional",
        branchKey,
        conditionLabel: branchKey,
      });
    }
  }

  const entryMatch = /\.set_entry_point\(\s*["']([^"']+)["']\s*\)/.exec(code);
  if (entryMatch) {
    const startId = ensureNode("__start__", "start");
    const targetId = ensureNode(entryMatch[1]);
    edges.unshift({
      id: `e-entry-${targetId}`,
      source: startId,
      target: targetId,
      kind: "normal",
    });
  }

  if (nodes.size === 0) {
    return {
      ok: false,
      error: "未识别到 StateGraph add_node / add_edge / add_conditional_edges 调用",
    };
  }

  const graph = autoLayoutLangGraph({
    id: "lg-python-parsed",
    name: "Python StateGraph 解析图",
    threadId: "thread-python-001",
    stateSchema: { status: "str" },
    initialState: { status: "initialized" },
    nodes: Array.from(nodes.values()),
    edges,
  });
  return { ok: true, graph };
}
