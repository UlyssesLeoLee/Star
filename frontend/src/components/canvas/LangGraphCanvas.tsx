/*
@cypher schema=1 source_sha256=bb4a1805ed2e0c29fd8d0ced00869f7fe47c7acb3efde835ba53891f4ec61fb2
MERGE (self:File {path:"frontend/src/components/canvas/LangGraphCanvas.tsx"})
MERGE (comp:Symbol {id:"frontend/src/components/canvas/LangGraphCanvas.tsx::LangGraphCanvas",kind:"component"})
MERGE (model:File {path:"frontend/src/lib/langgraph/langGraphModel.ts"})
MERGE (self)-[:DEFINES]->(comp)
MERGE (self)-[:IMPORTS]->(model)
@endcypher
*/
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Code2,
  GitBranch,
  Hand,
  LayoutGrid,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Trash2,
  Undo2,
  Wrench,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from "lucide-react";
import {
  autoLayoutLangGraph,
  buildStarBranchLangGraph,
  exportLangGraphToJson,
  exportLangGraphToPython,
  importLangGraphFromJson,
  importLangGraphFromPython,
  LANGGRAPH_NODE_SIZE,
  runLangGraphTrace,
  type LangGraphContextInput,
  type LangGraphDefinition,
  type LangGraphEdge,
  type LangGraphNode,
  type LangGraphNodeKind,
  type LangGraphState,
} from "@/lib/langgraph/langGraphModel";

import {
  acquireLangGraphLease,
  commitLangGraphRevision,
  commitRemoteLangGraphRevision,
  fetchRemoteLangGraphRevision,
  langGraphLeaseKey,
  langGraphStorageKey,
  readLangGraphRevision,
  releaseLangGraphLease,
  subscribeLangGraphEvents,
  type LangGraphPersistedRecord,
} from "@/lib/langgraph/langGraphSync";

export interface LangGraphWorkItemRef {
  id: string;
  title: string;
  status: string;
}

export interface LangGraphAgentRef {
  id: string;
  name: string;
  status: string;
}

interface LangGraphCanvasProps {
  context?: LangGraphContextInput;
  workItems?: LangGraphWorkItemRef[];
  agentSessions?: LangGraphAgentRef[];
}

type InspectorTab = "node" | "state" | "code";
type CodeFormat = "python" | "json";
type CanvasTool = "select" | "pan";

const KIND_META: Record<
  LangGraphNodeKind,
  { label: string; border: string; badgeBg: string; badgeText: string }
> = {
  start: {
    label: "START",
    border: "#10B981",
    badgeBg: "#ECFDF5",
    badgeText: "#065F46",
  },
  end: {
    label: "END",
    border: "#475569",
    badgeBg: "#F1F5F9",
    badgeText: "#334155",
  },
  agent: {
    label: "Agent",
    border: "#7C3AED",
    badgeBg: "#F5F3FF",
    badgeText: "#5B21B6",
  },
  tool: {
    label: "Tool",
    border: "#2563EB",
    badgeBg: "#EFF6FF",
    badgeText: "#1D4ED8",
  },
  router: {
    label: "Conditional",
    border: "#D97706",
    badgeBg: "#FFFBEB",
    badgeText: "#B45309",
  },
  human_gate: {
    label: "Human Gate",
    border: "#DC2626",
    badgeBg: "#FEF2F2",
    badgeText: "#B91C1C",
  },
  subgraph: {
    label: "Subgraph",
    border: "#0D9488",
    badgeBg: "#F0FDFA",
    badgeText: "#115E59",
  },
};

function computeEdgePath(
  source: LangGraphNode,
  target: LangGraphNode,
): { d: string; labelX: number; labelY: number } {
  const sx = source.x + source.width;
  const sy = source.y + source.height / 2;
  const tx = target.x;
  const ty = target.y + target.height / 2;

  // Cyclic back-edge (target is to the left of or same x as source)
  if (tx <= sx - 20) {
    const loopDrop = Math.max(source.y + source.height, target.y + target.height) + 70;
    const d = `M ${sx} ${sy} C ${sx + 70} ${sy}, ${sx + 70} ${loopDrop}, ${(sx + tx) / 2} ${loopDrop} C ${tx - 70} ${loopDrop}, ${tx - 70} ${ty}, ${tx} ${ty}`;
    return {
      d,
      labelX: (sx + tx) / 2,
      labelY: loopDrop - 10,
    };
  }

  const dx = Math.max(60, Math.abs(tx - sx) * 0.48);
  const d = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
  return {
    d,
    labelX: (sx + tx) / 2,
    labelY: (sy + ty) / 2 - 10,
  };
}

function nextUniqueNodeId(nodes: LangGraphNode[], kind: LangGraphNodeKind): string {
  const existing = new Set(nodes.map((n) => n.id));
  let seq = nodes.length + 1;
  while (existing.has(`${kind}_${seq}`)) {
    seq += 1;
  }
  return `${kind}_${seq}`;
}

function loadPersistedGraph(
  key: string,
  fallback: LangGraphDefinition,
): {
  graph: LangGraphDefinition;
  stateOverrides: LangGraphState;
  version: number;
} {
  const existing = readLangGraphRevision(key);
  if (existing) {
    return {
      graph: existing.graph,
      stateOverrides: existing.stateOverrides,
      version: existing.version,
    };
  }
  return {
    graph: fallback,
    stateOverrides: { test_passed: false, human_approved: false },
    version: 0,
  };
}

export function LangGraphCanvas({
  context,
  workItems = [],
  agentSessions = [],
}: LangGraphCanvasProps) {
  const worktreeKey = context?.worktreeId || "default";
  const storageKey = langGraphStorageKey(context?.worktreeId);
  const leaseKey = langGraphLeaseKey(context?.worktreeId);
  const actorIdRef = useRef(
    `tab-${Math.random().toString(36).slice(2, 8)}`,
  );
  const [initialBundle] = useState(() =>
    loadPersistedGraph(storageKey, buildStarBranchLangGraph(context)),
  );
  const [graph, setGraph] = useState<LangGraphDefinition>(initialBundle.graph);
  const [stateOverrides, setStateOverrides] = useState<LangGraphState>(
    initialBundle.stateOverrides,
  );
  const [revision, setRevision] = useState<number>(initialBundle.version);
  const [conflictRecord, setConflictRecord] =
    useState<LangGraphPersistedRecord | null>(null);
  const [leaseHolderConflict, setLeaseHolderConflict] = useState<string | null>(
    null,
  );
  const isDirtyRef = useRef(false);

  // Sync graph context when worktree/branch changes
  const contextKey = `${context?.worktreeId ?? ""}|${context?.branch ?? ""}`;
  const prevContextKeyRef = useRef(contextKey);
  useEffect(() => {
    if (prevContextKeyRef.current !== contextKey) {
      prevContextKeyRef.current = contextKey;
      const loaded = loadPersistedGraph(
        langGraphStorageKey(context?.worktreeId),
        buildStarBranchLangGraph(context),
      );
      isDirtyRef.current = false;
      setGraph(loaded.graph);
      setStateOverrides(loaded.stateOverrides);
      setRevision(loaded.version);
      setConflictRecord(null);
      setStepCursor(0);
      setIsPlaying(false);
    }
  }, [contextKey, context]);

  // Acquire advisory mutual-exclusion lease on mount/context switch, heartbeat while visible, and release on pagehide/unmount
  useEffect(() => {
    const actorId = actorIdRef.current;
    const renew = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const res = acquireLangGraphLease(leaseKey, actorId);
      setLeaseHolderConflict(res.acquired ? null : res.holderId);
    };
    renew();
    const timer = window.setInterval(renew, 5_000);
    const onUnload = () => releaseLangGraphLease(leaseKey, actorId);
    window.addEventListener("pagehide", onUnload);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onUnload);
      window.removeEventListener("beforeunload", onUnload);
      releaseLangGraphLease(leaseKey, actorId);
    };
  }, [leaseKey]);

  // Listen for cross-tab storage updates to surface version conflicts instead of silent overwrite
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== storageKey) return;
      const remote = readLangGraphRevision(storageKey);
      if (
        remote &&
        remote.version > revision &&
        remote.actorId !== actorIdRef.current
      ) {
        setConflictRecord(remote);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey, revision]);

  // Hydrate & subscribe to server-side SSE / CAS revisions across tabs and sessions
  useEffect(() => {
    let active = true;
    void fetchRemoteLangGraphRevision(worktreeKey).then((remote) => {
      if (!active || !remote) return;
      if (remote.version > revision && !isDirtyRef.current) {
        setGraph(remote.graph);
        setStateOverrides(remote.stateOverrides);
        setRevision(remote.version);
        commitLangGraphRevision(
          storageKey,
          0,
          remote.actorId,
          remote.graph,
          remote.stateOverrides,
          true,
        );
      }
    });
    const unsubscribe = subscribeLangGraphEvents(worktreeKey, (remote) => {
      if (!active || remote.actorId === actorIdRef.current) return;
      if (remote.version > revision) {
        if (isDirtyRef.current) {
          setConflictRecord(remote);
        } else {
          setGraph(remote.graph);
          setStateOverrides(remote.stateOverrides);
          setRevision(remote.version);
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [worktreeKey, storageKey, revision]);

  // Persist graph edits & state overrides with optimistic CAS (no silent last-write-wins)
  useEffect(() => {
    if (!isDirtyRef.current) return;
    const baseVersion = revision;
    const res = commitLangGraphRevision(
      storageKey,
      baseVersion,
      actorIdRef.current,
      graph,
      stateOverrides,
    );
    if (res.ok) {
      setRevision(res.record.version);
      setConflictRecord(null);
      isDirtyRef.current = false;
      void commitRemoteLangGraphRevision(
        worktreeKey,
        baseVersion,
        actorIdRef.current,
        graph,
        stateOverrides,
      ).then((remoteRes) => {
        if (remoteRes && !remoteRes.ok) {
          setConflictRecord(remoteRes.conflict);
        }
      });
    } else {
      setConflictRecord(res.conflict);
    }
  }, [worktreeKey, storageKey, graph, stateOverrides, revision]);

  const [undoStack, setUndoStack] = useState<LangGraphDefinition[]>([]);
  const [redoStack, setRedoStack] = useState<LangGraphDefinition[]>([]);

  const mutateGraph = useCallback(
    (updater: (prev: LangGraphDefinition) => LangGraphDefinition) => {
      isDirtyRef.current = true;
      setIsPlaying(false);
      setGraph((prev) => {
        const next = updater(prev);
        if (next !== prev) {
          setUndoStack((u) => [...u.slice(-49), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const target = prevUndo[prevUndo.length - 1];
      setGraph((curr) => {
        setRedoStack((prevRedo) => [...prevRedo.slice(-49), curr]);
        return target;
      });
      isDirtyRef.current = true;
      setIsPlaying(false);
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const target = prevRedo[prevRedo.length - 1];
      setGraph((curr) => {
        setUndoStack((prevUndo) => [...prevUndo.slice(-49), curr]);
        return target;
      });
      isDirtyRef.current = true;
      setIsPlaying(false);
      return prevRedo.slice(0, -1);
    });
  }, []);

  const mutateStateOverrides = useCallback(
    (updater: (prev: LangGraphState) => LangGraphState) => {
      isDirtyRef.current = true;
      setStateOverrides(updater);
    },
    [],
  );

  // Infinite canvas viewport
  const [viewport, setViewport] = useState({ x: 30, y: 40, zoom: 0.78 });
  const [tool, setTool] = useState<CanvasTool>("select");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("route_verify");
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("node");
  const [codeFormat, setCodeFormat] = useState<CodeFormat>("python");
  const [codeDraft, setCodeDraft] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  // Execution trace & replay
  const trace = useMemo(
    () => runLangGraphTrace(graph, stateOverrides, 20),
    [graph, stateOverrides],
  );
  const [stepCursor, setStepCursor] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const clampedCursor =
    trace.length === 0 ? -1 : Math.min(Math.max(stepCursor, -1), trace.length - 1);
  const activeCheckpoint =
    clampedCursor >= 0 ? trace[clampedCursor] ?? null : null;

  const visitedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (let i = 0; i <= clampedCursor; i += 1) {
      if (trace[i]) ids.add(trace[i].activeNodeId);
    }
    return ids;
  }, [trace, clampedCursor]);

  const traversedEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    for (let i = 0; i <= clampedCursor; i += 1) {
      const edgeId = trace[i]?.takenEdgeId;
      if (edgeId) ids.add(edgeId);
    }
    return ids;
  }, [trace, clampedCursor]);

  useEffect(() => {
    if (!isPlaying) return;
    if (clampedCursor >= trace.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStepCursor((c) => Math.min(c + 1, trace.length - 1));
    }, 850);
    return () => window.clearTimeout(timer);
  }, [isPlaying, clampedCursor, trace.length]);

  useEffect(() => {
    setCodeDraft(
      codeFormat === "python"
        ? exportLangGraphToPython(graph)
        : exportLangGraphToJson(graph),
    );
    setCodeError(null);
  }, [graph, codeFormat]);

  // Pointer drag state (pan or node move)
  const dragRef = useRef<{
    kind: "pan" | "node" | null;
    nodeId?: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  }>({ kind: null, startClientX: 0, startClientY: 0, startX: 0, startY: 0 });

  const containerRef = useRef<HTMLDivElement>(null);

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (tool === "pan" || e.target === e.currentTarget) {
      dragRef.current = {
        kind: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: viewport.x,
        startY: viewport.y,
      };
      if (e.target === e.currentTarget) {
        setConnectingFromId(null);
      }
    }
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    node: LangGraphNode,
  ) => {
    e.stopPropagation();
    if (connectingFromId && connectingFromId !== node.id) {
      const sourceNode = graph.nodes.find((n) => n.id === connectingFromId);
      const isCond = sourceNode?.kind === "router";
      const existingNormal = !isCond
        ? graph.edges.find(
            (ed) =>
              ed.source === connectingFromId &&
              ed.target === node.id &&
              ed.kind === "normal",
          )
        : undefined;
      if (existingNormal) {
        setConnectingFromId(null);
        setSelectedEdgeId(existingNormal.id);
        setSelectedNodeId(null);
        return;
      }
      const newEdge: LangGraphEdge = {
        id: `e-${connectingFromId}-${node.id}-${Date.now()}`,
        source: connectingFromId,
        target: node.id,
        kind: isCond ? "conditional" : "normal",
        conditionLabel: isCond ? "branch" : undefined,
        branchKey: isCond ? "branch" : undefined,
      };
      mutateGraph((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }));
      setConnectingFromId(null);
      setSelectedEdgeId(newEdge.id);
      setSelectedNodeId(null);
      return;
    }

    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    if (tool === "select") {
      dragRef.current = {
        kind: "node",
        nodeId: node.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: node.x,
        startY: node.y,
      };
    }
  };

  const [dragPreview, setDragPreview] = useState<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);

  const renderedGraph = useMemo<LangGraphDefinition>(() => {
    if (!dragPreview) return graph;
    return {
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === dragPreview.nodeId
          ? { ...n, x: dragPreview.x, y: dragPreview.y }
          : n,
      ),
    };
  }, [graph, dragPreview]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.kind) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (drag.kind === "pan") {
      setViewport((v) => ({ ...v, x: drag.startX + dx, y: drag.startY + dy }));
    } else if (drag.kind === "node" && drag.nodeId) {
      const worldX = Math.round(drag.startX + dx / viewport.zoom);
      const worldY = Math.round(drag.startY + dy / viewport.zoom);
      setDragPreview({ nodeId: drag.nodeId, x: worldX, y: worldY });
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    if (
      drag.kind === "node" &&
      drag.nodeId &&
      dragPreview &&
      dragPreview.nodeId === drag.nodeId &&
      (dragPreview.x !== drag.startX || dragPreview.y !== drag.startY)
    ) {
      const { nodeId, x, y } = dragPreview;
      mutateGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
      }));
    }
    setDragPreview(null);
    dragRef.current.kind = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    setViewport((v) => {
      const nextZoom = Math.min(2.2, Math.max(0.3, Number((v.zoom * factor).toFixed(2))));
      if (nextZoom === v.zoom || !Number.isFinite(px) || !Number.isFinite(py)) {
        return { ...v, zoom: nextZoom };
      }
      const worldX = (px - v.x) / v.zoom;
      const worldY = (py - v.y) / v.zoom;
      return {
        x: Math.round(px - worldX * nextZoom),
        y: Math.round(py - worldY * nextZoom),
        zoom: nextZoom,
      };
    });
  };

  const fitToView = useCallback(() => {
    if (graph.nodes.length === 0) return;
    const minX = Math.min(...graph.nodes.map((n) => n.x));
    const minY = Math.min(...graph.nodes.map((n) => n.y));
    const maxX = Math.max(...graph.nodes.map((n) => n.x + n.width));
    const maxY = Math.max(...graph.nodes.map((n) => n.y + n.height));
    const rect = containerRef.current?.getBoundingClientRect();
    const w = rect?.width && rect.width > 100 ? rect.width : 920;
    const h = rect?.height && rect.height > 100 ? rect.height : 560;
    const spanX = Math.max(200, maxX - minX + 120);
    const spanY = Math.max(200, maxY - minY + 140);
    const zoom = Math.min(1.1, Math.max(0.35, Math.min(w / spanX, h / spanY)));
    setViewport({
      x: Math.round((w - spanX * zoom) / 2 - (minX - 60) * zoom),
      y: Math.round((h - spanY * zoom) / 2 - (minY - 60) * zoom),
      zoom: Number(zoom.toFixed(2)),
    });
  }, [graph.nodes]);

  const addNode = (kind: LangGraphNodeKind) => {
    const id = nextUniqueNodeId(graph.nodes, kind);
    const suffix = id.split("_").pop() ?? String(graph.nodes.length + 1);
    const labelMap: Record<LangGraphNodeKind, string> = {
      start: "__start__",
      end: "__end__",
      agent: `Agent 节点 ${suffix}`,
      tool: `Tool 节点 ${suffix}`,
      router: `条件路由 ${suffix}`,
      human_gate: `人工闸门 ${suffix}`,
      subgraph: `子图节点 ${suffix}`,
    };
    const newNode: LangGraphNode = {
      id,
      label: labelMap[kind],
      kind,
      x: Math.round((240 - viewport.x) / viewport.zoom),
      y: Math.round((180 - viewport.y) / viewport.zoom),
      width: LANGGRAPH_NODE_SIZE.width,
      height: LANGGRAPH_NODE_SIZE.height,
      config: {},
    };
    mutateGraph((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const deleteSelected = useCallback(() => {
    if (selectedNodeId && selectedNodeId !== "__start__" && selectedNodeId !== "__end__") {
      mutateGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
        edges: prev.edges.filter(
          (e) => e.source !== selectedNodeId && e.target !== selectedNodeId,
        ),
      }));
      setSelectedNodeId(null);
      return;
    }
    if (selectedEdgeId) {
      mutateGraph((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
    }
  }, [selectedNodeId, selectedEdgeId, mutateGraph]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || target?.isContentEditable) {
        return;
      }
      if (e.key === "Escape") {
        setConnectingFromId(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelected();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteSelected, handleUndo, handleRedo]);

  const restoreDefaultGraph = () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage error
      }
    }
    isDirtyRef.current = false;
    setRevision(0);
    setConflictRecord(null);
    setGraph(buildStarBranchLangGraph(context));
    setStateOverrides({ test_passed: false, human_approved: false });
    setStepCursor(0);
    setIsPlaying(false);
    setSelectedNodeId("route_verify");
    setSelectedEdgeId(null);
  };

  const applyCodeToCanvas = () => {
    const res =
      codeFormat === "python"
        ? importLangGraphFromPython(codeDraft)
        : importLangGraphFromJson(codeDraft);
    if (!res.ok) {
      setCodeError(res.error);
      return;
    }
    setCodeError(null);
    mutateGraph(() => res.graph);
    setStepCursor(0);
    setIsPlaying(false);
  };

  const nodeById = useMemo(
    () => new Map(renderedGraph.nodes.map((n) => [n.id, n] as const)),
    [renderedGraph.nodes],
  );
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId
    ? graph.edges.find((e) => e.id === selectedEdgeId) ?? null
    : null;

  // Minimap bounds
  const minimapBounds = useMemo(() => {
    if (graph.nodes.length === 0) return { minX: 0, minY: 0, width: 1000, height: 600 };
    const minX = Math.min(...graph.nodes.map((n) => n.x)) - 40;
    const minY = Math.min(...graph.nodes.map((n) => n.y)) - 40;
    const maxX = Math.max(...graph.nodes.map((n) => n.x + n.width)) + 40;
    const maxY = Math.max(...graph.nodes.map((n) => n.y + n.height)) + 40;
    return {
      minX,
      minY,
      width: Math.max(300, maxX - minX),
      height: Math.max(200, maxY - minY),
    };
  }, [graph.nodes]);

  return (
    <div
      className="flex h-full w-full overflow-hidden bg-bg"
      data-testid="langgraph-canvas-root"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* 无限画布主视口 */}
      <div ref={containerRef} className="relative flex-1 min-w-0 h-full overflow-hidden">
        {/* 顶部状态与快速工具条 */}
        <div className="absolute left-3 top-3 right-3 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-line bg-bg-card/95 px-2.5 py-1.5 text-xs shadow-sm backdrop-blur">
            <GitBranch size={13} className="text-accent" />
            <span className="font-semibold text-ink">{graph.name}</span>
            <span
              data-testid="langgraph-runtime-badge"
              className="rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[10px] text-warn"
            >
              本地 StateGraph 引擎 · 未连接远端 Runtime · v{revision}
            </span>
            {leaseHolderConflict && (
              <span
                data-testid="langgraph-lease-locked"
                className="rounded border border-err/40 bg-err/10 px-1.5 py-0.5 font-mono text-[10px] text-err"
              >
                互斥租约被 {leaseHolderConflict} 持有
              </span>
            )}
          </div>

          <div className="pointer-events-auto ml-auto flex items-center gap-1 rounded-lg border border-line bg-bg-card/95 p-1 text-[11px] shadow-sm backdrop-blur">
            <button
              type="button"
              data-testid="langgraph-add-agent"
              onClick={() => addNode("agent")}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink hover:bg-bg-soft"
            >
              <Plus size={11} /> Agent
            </button>
            <button
              type="button"
              data-testid="langgraph-add-tool"
              onClick={() => addNode("tool")}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink hover:bg-bg-soft"
            >
              <Plus size={11} /> Tool
            </button>
            <button
              type="button"
              data-testid="langgraph-add-router"
              onClick={() => addNode("router")}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink hover:bg-bg-soft"
            >
              <Plus size={11} /> 条件路由
            </button>
            <button
              type="button"
              data-testid="langgraph-add-human"
              onClick={() => addNode("human_gate")}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink hover:bg-bg-soft"
            >
              <Plus size={11} /> 人工闸门
            </button>
            <button
              type="button"
              data-testid="langgraph-add-subgraph"
              onClick={() => addNode("subgraph")}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink hover:bg-bg-soft"
            >
              <Plus size={11} /> 子图
            </button>
            <button
              type="button"
              data-testid="langgraph-auto-layout"
              onClick={() => setGraph((g) => autoLayoutLangGraph(g))}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink-dim hover:bg-bg-soft hover:text-ink"
              title="自动分层布局"
            >
              <LayoutGrid size={11} /> 自动布局
            </button>
            <button
              type="button"
              data-testid="langgraph-restore-default"
              onClick={restoreDefaultGraph}
              className="flex items-center gap-1 rounded px-2 py-1 text-ink-dim hover:bg-bg-soft hover:text-ink"
              title="恢复当前 Worktree 默认 StateGraph"
            >
              <RotateCcw size={11} /> 恢复默认
            </button>
          </div>
        </div>

        {/* 左侧工具栏 */}
        <div
          role="toolbar"
          aria-label="LangGraph 画布工具"
          className="absolute left-3 top-16 z-10 flex flex-col gap-1 rounded-lg border border-line bg-bg-card/95 p-1 shadow-sm"
        >
          <button
            type="button"
            data-testid="langgraph-tool-select"
            onClick={() => setTool("select")}
            title="选择与拖拽节点"
            className={`rounded p-1.5 ${
              tool === "select" ? "bg-accent text-white" : "text-ink-dim hover:bg-bg-soft"
            }`}
          >
            <MousePointer2 size={14} />
          </button>
          <button
            type="button"
            data-testid="langgraph-tool-pan"
            onClick={() => setTool("pan")}
            title="平移画布"
            className={`rounded p-1.5 ${
              tool === "pan" ? "bg-accent text-white" : "text-ink-dim hover:bg-bg-soft"
            }`}
          >
            <Hand size={14} />
          </button>
          <button
            type="button"
            data-testid="langgraph-delete-selected"
            onClick={deleteSelected}
            disabled={
              (!selectedNodeId ||
                selectedNodeId === "__start__" ||
                selectedNodeId === "__end__") &&
              !selectedEdgeId
            }
            title="删除选中节点或边"
            className="rounded p-1.5 text-ink-dim hover:bg-bg-soft hover:text-err disabled:opacity-40"
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            data-testid="langgraph-undo"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="撤销 (Ctrl+Z)"
            className="rounded p-1.5 text-ink-dim hover:bg-bg-soft disabled:opacity-40"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            data-testid="langgraph-redo"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="重做 (Ctrl+Shift+Z)"
            className="rounded p-1.5 text-ink-dim hover:bg-bg-soft disabled:opacity-40"
          >
            <Redo2 size={14} />
          </button>
        </div>

        {/* 无限画布 SVG 世界 */}
        <svg
          data-testid="langgraph-svg-world"
          className={`h-full w-full select-none ${
            tool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-default"
          }`}
          onPointerDown={handleCanvasPointerDown}
          onWheel={handleWheel}
        >
          <defs>
            <pattern
              id="langgraph-grid"
              width={24 * viewport.zoom}
              height={24 * viewport.zoom}
              patternUnits="userSpaceOnUse"
              x={viewport.x % (24 * viewport.zoom)}
              y={viewport.y % (24 * viewport.zoom)}
            >
              <circle cx={1.5} cy={1.5} r={1} fill="currentColor" className="text-line" />
            </pattern>
            <marker
              id="lg-arrow-normal"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#64748B" />
            </marker>
            <marker
              id="lg-arrow-active"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#10B981" />
            </marker>
            <marker
              id="lg-arrow-cond"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#D97706" />
            </marker>
          </defs>

          <rect width="100%" height="100%" fill="url(#langgraph-grid)" />

          <g
            data-testid="langgraph-world-group"
            transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}
          >
            {/* 边（含条件边与回边环路） */}
            {graph.edges.map((edge) => {
              const source = nodeById.get(edge.source);
              const target = nodeById.get(edge.target);
              if (!source || !target) return null;
              const { d, labelX, labelY } = computeEdgePath(source, target);
              const isTraversed = traversedEdgeIds.has(edge.id);
              const isSelected = selectedEdgeId === edge.id;
              const stroke = isTraversed
                ? "#10B981"
                : isSelected
                  ? "#2563EB"
                  : edge.kind === "conditional"
                    ? "#D97706"
                    : "#64748B";
              const marker = isTraversed
                ? "url(#lg-arrow-active)"
                : edge.kind === "conditional"
                  ? "url(#lg-arrow-cond)"
                  : "url(#lg-arrow-normal)";

              return (
                <g
                  key={edge.id}
                  data-testid={`langgraph-edge-${edge.id}`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(null);
                  }}
                >
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isTraversed || isSelected ? 2.6 : 1.8}
                    strokeDasharray={edge.kind === "conditional" ? "6 4" : undefined}
                    markerEnd={marker}
                  />
                  {edge.conditionLabel && (
                    <g transform={`translate(${labelX}, ${labelY})`}>
                      <rect
                        x={-64}
                        y={-11}
                        width={128}
                        height={20}
                        rx={5}
                        fill="#FFFFFF"
                        stroke={stroke}
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        y={3}
                        fontSize={10}
                        fontFamily="ui-monospace, monospace"
                        fill={stroke}
                      >
                        {edge.conditionLabel}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* 节点 */}
            {renderedGraph.nodes.map((node) => {
              const meta = KIND_META[node.kind];
              const isActive = activeCheckpoint?.activeNodeId === node.id;
              const isVisited = visitedNodeIds.has(node.id);
              const isSelected = selectedNodeId === node.id;
              const isInterrupted =
                isActive && activeCheckpoint?.status === "interrupted";

              return (
                <g
                  key={node.id}
                  data-testid={`langgraph-node-${node.id}`}
                  transform={`translate(${node.x}, ${node.y})`}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  className="cursor-pointer"
                >
                  {isActive && (
                    <rect
                      x={-5}
                      y={-5}
                      width={node.width + 10}
                      height={node.height + 10}
                      rx={13}
                      fill="none"
                      stroke={isInterrupted ? "#DC2626" : "#10B981"}
                      strokeWidth={2.5}
                      strokeDasharray={isInterrupted ? "5 3" : undefined}
                    />
                  )}
                  <rect
                    width={node.width}
                    height={node.height}
                    rx={10}
                    fill="#FFFFFF"
                    stroke={isSelected ? "#1D4ED8" : isVisited ? "#10B981" : meta.border}
                    strokeWidth={isSelected ? 2.4 : 1.5}
                  />
                  <rect
                    width={node.width}
                    height={6}
                    rx={3}
                    fill={meta.border}
                  />

                  <text
                    x={12}
                    y={26}
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="ui-monospace, monospace"
                    fill={meta.badgeText}
                  >
                    {meta.label}
                  </text>
                  {isActive && (
                    <text
                      x={node.width - 12}
                      y={26}
                      textAnchor="end"
                      fontSize={10}
                      fontWeight={700}
                      fill={isInterrupted ? "#DC2626" : "#047857"}
                    >
                      {isInterrupted ? "中断挂起" : "当前"}
                    </text>
                  )}

                  <text
                    x={12}
                    y={47}
                    fontSize={12}
                    fontWeight={600}
                    fill="#0F172A"
                  >
                    {node.label.slice(0, 22)}
                  </text>

                  <text
                    x={12}
                    y={66}
                    fontSize={10}
                    fontFamily="ui-monospace, monospace"
                    fill="#64748B"
                  >
                    {node.config.command ||
                      node.config.role ||
                      node.config.conditionKey ||
                      node.id}
                  </text>

                  {/* 输入端口 */}
                  {node.kind !== "start" && (
                    <circle
                      cx={0}
                      cy={node.height / 2}
                      r={5}
                      fill="#FFFFFF"
                      stroke={meta.border}
                      strokeWidth={2}
                    />
                  )}

                  {/* 输出连接端口（点击开始连线） */}
                  {node.kind !== "end" && (
                    <g
                      data-testid={`langgraph-port-out-${node.id}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setConnectingFromId((prev) =>
                          prev === node.id ? null : node.id,
                        );
                      }}
                    >
                      <circle
                        cx={node.width}
                        cy={node.height / 2}
                        r={6}
                        fill={connectingFromId === node.id ? "#1D4ED8" : meta.border}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {conflictRecord && (
          <div
            data-testid="langgraph-conflict-banner"
            className="absolute left-3 right-3 top-14 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-err/50 bg-err/10 px-3 py-2 text-xs text-ink shadow-sm backdrop-blur"
          >
            <span>
              检测到并发版本冲突：远端 <b>v{conflictRecord.version}</b>（{conflictRecord.actorId}）已更新，已阻止静默覆盖。
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="langgraph-conflict-keep-remote"
                onClick={() => {
                  isDirtyRef.current = false;
                  setGraph(conflictRecord.graph);
                  setStateOverrides(conflictRecord.stateOverrides);
                  setRevision(conflictRecord.version);
                  setConflictRecord(null);
                }}
                className="rounded border border-line bg-bg-card px-2 py-1 text-[11px] hover:border-accent"
              >
                采用远端版本
              </button>
              <button
                type="button"
                data-testid="langgraph-conflict-overwrite"
                onClick={() => {
                  const forced = commitLangGraphRevision(
                    storageKey,
                    revision,
                    actorIdRef.current,
                    graph,
                    stateOverrides,
                    true,
                  );
                  if (forced.ok) {
                    setRevision(forced.record.version);
                    setConflictRecord(null);
                    isDirtyRef.current = false;
                  }
                }}
                className="rounded bg-err px-2 py-1 text-[11px] font-semibold text-white"
              >
                覆盖为我的版本
              </button>
            </div>
          </div>
        )}

        {connectingFromId && (
          <div
            data-testid="langgraph-connect-hint"
            className="absolute left-1/2 top-14 -translate-x-1/2 z-10 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1 text-xs text-accent"
          >
            正在从 <b>{connectingFromId}</b> 连线 — 点击目标节点完成连接（点击空白取消）
          </div>
        )}

        {/* 底部 LangGraph 执行与 Checkpoint 控制条 */}
        <div
          data-testid="langgraph-exec-bar"
          className="absolute left-3 bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg-card/95 px-3 py-2 text-xs shadow-sm backdrop-blur max-w-[740px]"
        >
          <button
            type="button"
            data-testid="langgraph-play-toggle"
            onClick={() => {
              if (clampedCursor >= trace.length - 1) setStepCursor(0);
              setIsPlaying((p) => !p);
            }}
            className="flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 font-semibold text-white hover:opacity-90"
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            {isPlaying ? "暂停" : "播放执行"}
          </button>
          <button
            type="button"
            data-testid="langgraph-step-back"
            onClick={() => {
              setIsPlaying(false);
              setStepCursor((c) => Math.max(0, c - 1));
            }}
            disabled={clampedCursor <= 0}
            className="rounded-md border border-line px-2 py-1.5 text-ink hover:bg-bg-soft disabled:opacity-40"
            title="上一步 Checkpoint"
          >
            <SkipBack size={12} />
          </button>
          <button
            type="button"
            data-testid="langgraph-step-forward"
            onClick={() => {
              setIsPlaying(false);
              setStepCursor((c) => Math.min(trace.length - 1, c + 1));
            }}
            disabled={clampedCursor >= trace.length - 1}
            className="rounded-md border border-line px-2 py-1.5 text-ink hover:bg-bg-soft disabled:opacity-40"
            title="单步执行"
          >
            <SkipForward size={12} />
          </button>
          <button
            type="button"
            data-testid="langgraph-reset"
            onClick={() => {
              setIsPlaying(false);
              setStepCursor(0);
            }}
            className="rounded-md border border-line px-2 py-1.5 text-ink hover:bg-bg-soft"
            title="重置到 __start__"
          >
            <RotateCcw size={12} />
          </button>

          {activeCheckpoint?.status === "interrupted" && (
            <button
              type="button"
              data-testid="langgraph-approve-resume"
              onClick={() => {
                setStateOverrides((prev) => ({ ...prev, human_approved: true }));
                setStepCursor((c) => c + 1);
              }}
              className="flex items-center gap-1 rounded-md border border-ok/40 bg-ok/15 px-2.5 py-1.5 font-semibold text-ok hover:bg-ok/25"
            >
              <CheckCircle2 size={12} /> 批准并继续
            </button>
          )}

          <div className="min-w-0 flex-1 text-[11px] text-ink-dim truncate">
            {activeCheckpoint ? (
              <span>
                <b className="font-mono text-ink">{activeCheckpoint.checkpointId}</b> ·{" "}
                {activeCheckpoint.note}
              </span>
            ) : (
              <span>就绪：点击播放或单步执行查看 StateGraph 状态流转</span>
            )}
          </div>
        </div>

        {/* 右下角：小地图 + 缩放控制 */}
        <div className="absolute right-3 bottom-3 z-10 flex flex-col items-end gap-2">
          <div
            data-testid="langgraph-minimap"
            className="h-24 w-40 rounded-lg border border-line bg-bg-card/95 p-1.5 shadow-sm backdrop-blur"
          >
            <svg
              viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.width} ${minimapBounds.height}`}
              className="h-full w-full"
            >
              {graph.nodes.map((node) => (
                <rect
                  key={node.id}
                  x={node.x}
                  y={node.y}
                  width={node.width}
                  height={node.height}
                  rx={8}
                  fill={
                    activeCheckpoint?.activeNodeId === node.id
                      ? "#10B981"
                      : KIND_META[node.kind].border
                  }
                  opacity={0.75}
                />
              ))}
            </svg>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-line bg-bg-card/95 p-1 text-xs shadow-sm">
            <button
              type="button"
              data-testid="langgraph-zoom-out"
              onClick={() =>
                setViewport((v) => ({
                  ...v,
                  zoom: Math.max(0.3, Number((v.zoom - 0.1).toFixed(2))),
                }))
              }
              className="rounded p-1 hover:bg-bg-soft"
              aria-label="缩小"
            >
              <ZoomOut size={13} />
            </button>
            <button
              type="button"
              data-testid="langgraph-zoom-reset"
              onClick={() => setViewport((v) => ({ ...v, zoom: 1 }))}
              className="px-1.5 font-mono text-[11px] text-ink-dim hover:text-ink"
            >
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              data-testid="langgraph-zoom-in"
              onClick={() =>
                setViewport((v) => ({
                  ...v,
                  zoom: Math.min(2.2, Number((v.zoom + 0.1).toFixed(2))),
                }))
              }
              className="rounded p-1 hover:bg-bg-soft"
              aria-label="放大"
            >
              <ZoomIn size={13} />
            </button>
            <button
              type="button"
              data-testid="langgraph-zoom-fit"
              onClick={fitToView}
              className="rounded p-1 text-ink-dim hover:bg-bg-soft hover:text-ink"
              title="适配画布"
            >
              <Maximize2 size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* 右侧 3-Tab Inspector */}
      <aside
        data-testid="langgraph-inspector"
        aria-label="LangGraph 检视器"
        className="w-80 shrink-0 border-l border-line bg-bg-card flex flex-col overflow-hidden"
      >
        <div role="tablist" className="flex border-b border-line px-2 pt-2 gap-1">
          {(
            [
              { id: "node", label: "节点 / 边" },
              { id: "state", label: "State / 检查点" },
              { id: "code", label: "Python / JSON" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={inspectorTab === tab.id}
              data-testid={`langgraph-inspector-tab-${tab.id}`}
              onClick={() => setInspectorTab(tab.id)}
              className={`flex-1 py-2 text-xs border-b-2 transition-colors ${
                inspectorTab === tab.id
                  ? "border-accent text-accent font-semibold"
                  : "border-transparent text-ink-dim hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
          {inspectorTab === "node" && (
            <div data-testid="langgraph-inspector-node" className="space-y-3">
              {/* 条件分支模拟开关 */}
              <div className="rounded-lg border border-line bg-bg p-2.5 space-y-2">
                <div className="font-semibold text-ink">条件路由输入 State</div>
                <label className="flex items-center justify-between text-[11px] text-ink-dim">
                  <span>test_passed（通过门禁）</span>
                  <input
                    type="checkbox"
                    data-testid="langgraph-toggle-test-passed"
                    checked={Boolean(stateOverrides.test_passed)}
                    onChange={(e) =>
                      setStateOverrides((prev) => ({
                        ...prev,
                        test_passed: e.target.checked,
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between text-[11px] text-ink-dim">
                  <span>human_approved（人工批准）</span>
                  <input
                    type="checkbox"
                    data-testid="langgraph-toggle-human-approved"
                    checked={Boolean(stateOverrides.human_approved)}
                    onChange={(e) =>
                      setStateOverrides((prev) => ({
                        ...prev,
                        human_approved: e.target.checked,
                      }))
                    }
                  />
                </label>
              </div>

              {selectedNode ? (
                <div className="rounded-lg border border-line bg-bg p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">选中节点</span>
                    <span className="font-mono text-[10px] text-ink-mute">
                      {selectedNode.id}
                    </span>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-ink-dim">名称</span>
                    <input
                      type="text"
                      value={selectedNode.label}
                      disabled={
                        selectedNode.kind === "start" || selectedNode.kind === "end"
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setGraph((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, label: val } : n,
                          ),
                        }));
                      }}
                      className="w-full rounded border border-line bg-bg-card px-2 py-1 text-xs text-ink"
                    />
                  </label>
                  <div className="text-[11px] text-ink-dim">
                    类型：<span className="font-mono">{selectedNode.kind}</span>
                  </div>
                  {selectedNode.config.description && (
                    <p className="text-[11px] text-ink-mute">
                      {selectedNode.config.description}
                    </p>
                  )}
                </div>
              ) : selectedEdge ? (
                <div className="rounded-lg border border-line bg-bg p-2.5 space-y-2">
                  <div className="font-semibold text-ink">选中边</div>
                  <div className="font-mono text-[11px] text-ink-dim">
                    {selectedEdge.source} → {selectedEdge.target}
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-ink-dim">条件标签</span>
                    <input
                      type="text"
                      value={selectedEdge.conditionLabel ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGraph((prev) => ({
                          ...prev,
                          edges: prev.edges.map((ed) =>
                            ed.id === selectedEdge.id
                              ? { ...ed, conditionLabel: val }
                              : ed,
                          ),
                        }));
                      }}
                      className="w-full rounded border border-line bg-bg-card px-2 py-1 text-xs text-ink"
                    />
                  </label>
                </div>
              ) : (
                <p className="text-ink-mute">点击画布上的节点或边查看详情。</p>
              )}

              <div className="rounded-lg border border-line bg-bg p-2.5 space-y-1 text-[11px] text-ink-dim">
                <div className="font-semibold text-ink flex items-center gap-1">
                  <ShieldAlert size={12} className="text-warn" /> 图例
                </div>
                <div className="flex items-center gap-2">
                  <Bot size={11} className="text-violet-600" /> Agent 节点
                  <Wrench size={11} className="text-blue-600 ml-2" /> Tool 节点
                </div>
                <div>实线：普通边（add_edge）；虚线：条件路由 / 回边（add_conditional_edges）</div>
              </div>

              <div
                data-testid="langgraph-cross-module"
                className="rounded-lg border border-line bg-bg p-2.5 space-y-2 text-[11px]"
              >
                <div className="font-semibold text-ink">模块间协作</div>
                {workItems.length > 0 ? (
                  <div className="space-y-1">
                    <div className="text-[10px] text-ink-mute">关联任务卡（{workItems.length}）</div>
                    {workItems.slice(0, 3).map((item) => (
                      <a
                        key={item.id}
                        href={`/work-item/${item.id}`}
                        className="flex items-center justify-between rounded border border-line bg-bg-card px-2 py-1 text-ink hover:border-accent"
                      >
                        <span className="truncate">{item.title}</span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-ink-mute">
                          {item.status}
                        </span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="text-ink-mute">当前 Worktree 暂无绑定任务卡</div>
                )}
                {agentSessions.length > 0 && (
                  <div className="text-[10px] text-ink-dim">
                    在线 Agent：{agentSessions.map((a) => `${a.name} (${a.status})`).join(" · ")}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(() => {
                    const wtQuery = context?.worktreeId
                      ? `?worktree=${encodeURIComponent(context.worktreeId)}`
                      : "";
                    return (
                      <>
                        <a
                          href={`/nema${wtQuery}`}
                          className="rounded border border-line bg-bg-card px-2 py-0.5 text-[10px] text-ink hover:border-accent"
                        >
                          协同文档 (.nema)
                        </a>
                        <a
                          href={`/sandbox${wtQuery}`}
                          className="rounded border border-line bg-bg-card px-2 py-0.5 text-[10px] text-ink hover:border-accent"
                        >
                          沙盒环境
                        </a>
                        <a
                          href={`/kanban${wtQuery}`}
                          className="rounded border border-line bg-bg-card px-2 py-0.5 text-[10px] text-ink hover:border-accent"
                        >
                          任务看板
                        </a>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === "state" && (
            <div data-testid="langgraph-inspector-state" className="space-y-3">
              <div className="font-semibold text-ink">
                Checkpoint 时间线（Thread: {graph.threadId}）
              </div>
              <ul className="space-y-1">
                {trace.map((ckpt, idx) => (
                  <li key={ckpt.checkpointId}>
                    <button
                      type="button"
                      data-testid={`langgraph-ckpt-${ckpt.checkpointId}`}
                      onClick={() => {
                        setIsPlaying(false);
                        setStepCursor(idx);
                      }}
                      className={`w-full text-left rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                        clampedCursor === idx
                          ? "border-accent bg-accent/10 text-ink"
                          : "border-line bg-bg text-ink-dim hover:text-ink"
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span>{ckpt.checkpointId}</span>
                        <span>{ckpt.activeNodeId}</span>
                      </div>
                      <div className="truncate text-[10px] text-ink-mute mt-0.5">
                        {ckpt.note}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {activeCheckpoint && (
                <div className="space-y-1">
                  <div className="font-semibold text-ink">当前 State Snapshot</div>
                  <pre
                    data-testid="langgraph-state-json"
                    className="rounded-lg border border-line bg-bg p-2 font-mono text-[10px] text-ink-dim overflow-x-auto"
                  >
                    {JSON.stringify(activeCheckpoint.stateAfter, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {inspectorTab === "code" && (
            <div data-testid="langgraph-inspector-code" className="space-y-2.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="langgraph-code-fmt-python"
                  onClick={() => setCodeFormat("python")}
                  className={`flex-1 rounded border py-1 text-[11px] ${
                    codeFormat === "python"
                      ? "border-accent bg-accent/10 text-accent font-semibold"
                      : "border-line text-ink-dim"
                  }`}
                >
                  Python (StateGraph)
                </button>
                <button
                  type="button"
                  data-testid="langgraph-code-fmt-json"
                  onClick={() => setCodeFormat("json")}
                  className={`flex-1 rounded border py-1 text-[11px] ${
                    codeFormat === "json"
                      ? "border-accent bg-accent/10 text-accent font-semibold"
                      : "border-line text-ink-dim"
                  }`}
                >
                  JSON
                </button>
              </div>

              <textarea
                data-testid="langgraph-code-textarea"
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                rows={16}
                className="w-full rounded-lg border border-line bg-bg p-2 font-mono text-[10px] text-ink focus:border-accent focus:outline-none"
              />
              {codeError && (
                <p data-testid="langgraph-code-error" className="text-[11px] text-err">
                  {codeError}
                </p>
              )}
              <button
                type="button"
                data-testid="langgraph-apply-code"
                onClick={applyCodeToCanvas}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                <Code2 size={13} /> 解析并渲染到画布
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
