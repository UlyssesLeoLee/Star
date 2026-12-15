/*
@cypher schema=1 source_sha256=9f55f0c4e48ecaf89d7bab2ce79df653044fa19de99a63afc4b7c86bb4dcc622
MERGE (self:File {path:"frontend/src/components/effects/PhysisHud.tsx"})
MERGE (hud:Symbol {id:"frontend/src/components/effects/PhysisHud.tsx::PhysisHud",kind:"component"})
MERGE (graphTheory:File {path:"frontend/src/lib/graph3d/graphTheory.ts"})
MERGE (spatialStore:File {path:"frontend/src/lib/theme/physisSpatialStore.ts"})
MERGE (self)-[:DEFINES]->(hud)
MERGE (self)-[:IMPORTS]->(graphTheory)
MERGE (self)-[:IMPORTS]->(spatialStore)
@endcypher
*/
"use client";

// =====================================================================
// PhysisHud — GOSKernel 风格立体图论 HUD 与工作台桥接控制台
//   参考 E:\GOSKernel (N.11 ViewCube Axis Gizmo / N.12 雾面玻璃卡片 / N.17 底栏终端):
//   1. 顶左空间控制台: 极简 RGB +X/+Y/+Z 三轴视角 Gizmo + Frame All (F) + 4 种图论透镜 + 3 种工作区形态
//   2. 底栏紧凑图终端: 节点/边/k-核/割点/桥实时遥测 + 边样式图例 + 类 Cypher/GOS 命令框 (Tab 回填向量坐标)
//   3. 右下选中节点检视器: VectorAddress + 图论指标 + 邻接边跳转 + 一键打开对应 Star 功能页
// =====================================================================

import { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import {
  Compass,
  Play,
  Pause,
  RotateCcw,
  ExternalLink,
  X,
  Search,
  Network,
  Maximize2,
  Columns2,
  LayoutPanelTop,
  HelpCircle,
  Copy,
  Check,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useTranslation } from "@/lib/i18n";
import { useCommandBarStore } from "@/lib/commandBarStore";
import { useNavStore } from "@/lib/nav/navStore";
import {
  buildStarSpatialGraph,
  findMatchingSpatialNode,
  parseSpatialGraphCommand,
  type SpatialEdge,
  type SpatialGraph,
  type SpatialNode,
  type SpatialViewMode,
  type TopologyMode,
} from "@/lib/graph3d/graphTheory";
import { usePhysisSpatialStore } from "@/lib/theme/physisSpatialStore";

const TOPOLOGY_LABELS: Record<TopologyMode, { zh: string; en: string; ja: string; hint: string }> = {
  strata: { zh: "层级流形", en: "STRATA", ja: "階層", hint: "Project→Lane→Worktree→Task" },
  kcore: { zh: "k-核剥壳", en: "K-CORE", ja: "k-コア", hint: "Coreness Onion Shells" },
  tarjan: { zh: "割点与桥", en: "TARJAN", ja: "関節点", hint: "Articulation & Bridges" },
  bipartite: { zh: "双部映射", en: "BIPARTITE", ja: "二部グラフ", hint: "Control ↔ Artifact Planes" },
};

const VIEW_LABELS: Record<SpatialViewMode, { zh: string; en: string; ja: string }> = {
  stage: { zh: "立体浮台", en: "Stage", ja: "ステージ" },
  split: { zh: "图谱分屏", en: "Split", ja: "分割" },
  universe: { zh: "纯图全景", en: "Universe", ja: "全景" },
};

function pickLang(lang: string, tuple: { zh: string; en: string; ja: string }): string {
  if (lang === "en") return tuple.en;
  if (lang === "ja") return tuple.ja;
  return tuple.zh;
}

/** E:\GOSKernel N.15 极简 RGB +X/+Y/+Z 视角 Gizmo */
function AxisGizmoWidget({
  yaw,
  pitch,
  autoOrbit,
  onSnap,
  onToggleOrbit,
}: {
  yaw: number;
  pitch: number;
  autoOrbit: boolean;
  onSnap: (preset: "posX" | "posY" | "posZ" | "reset") => void;
  onToggleOrbit: () => void;
}) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  // 把世界坐标 +X/+Y/+Z 投影到 2D SVG (cx=18, cy=18, len=11)
  const proj = (x: number, y: number, z: number) => {
    const rx = x * cy - z * sy;
    const rz = x * sy + z * cy;
    const uy = y * cp - rz * sp;
    return {
      px: 18 + rx * 11,
      py: 18 - uy * 11,
    };
  };

  const axX = proj(1, 0, 0);
  const axY = proj(0, 1, 0);
  const axZ = proj(0, 0, 1);

  return (
    <div
      data-testid="physis-axis-gizmo"
      className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#4ad0ff]/30 bg-[#0b1024]/85 px-1.5 py-1 backdrop-blur-xl shadow-[0_8px_24px_rgba(3,6,18,0.65)]"
    >
      <svg width="36" height="36" viewBox="0 0 36 36" className="shrink-0" aria-label="3D Axis Gizmo">
        <line x1="18" y1="18" x2={axX.px} y2={axX.py} stroke="#ff4d57" strokeWidth="1.6" />
        <line x1="18" y1="18" x2={axY.px} y2={axY.py} stroke="#6cdf78" strokeWidth="1.6" />
        <line x1="18" y1="18" x2={axZ.px} y2={axZ.py} stroke="#4ad0ff" strokeWidth="1.6" />
        <circle cx="18" cy="18" r="1.8" fill="#eef2f8" />
        <g
          role="button"
          tabIndex={0}
          aria-label="Snap +X view"
          onClick={() => onSnap("posX")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSnap("posX"); }}
          className="cursor-pointer"
        >
          <circle cx={axX.px} cy={axX.py} r="3.8" fill="#ff4d57" />
          <title>+X</title>
        </g>
        <g
          role="button"
          tabIndex={0}
          aria-label="Snap +Y view"
          onClick={() => onSnap("posY")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSnap("posY"); }}
          className="cursor-pointer"
        >
          <circle cx={axY.px} cy={axY.py} r="3.8" fill="#6cdf78" />
          <title>+Y</title>
        </g>
        <g
          role="button"
          tabIndex={0}
          aria-label="Snap +Z view"
          onClick={() => onSnap("posZ")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSnap("posZ"); }}
          className="cursor-pointer"
        >
          <circle cx={axZ.px} cy={axZ.py} r="3.8" fill="#4ad0ff" />
          <title>+Z</title>
        </g>
      </svg>

      <div className="flex flex-col gap-0.5">
        <button
          type="button"
          data-testid="physis-orbit-toggle"
          onClick={onToggleOrbit}
          title={autoOrbit ? "Pause Auto Orbit" : "Resume Auto Orbit"}
          className="grid size-5 place-items-center rounded border border-[#4ad0ff]/30 bg-[#121a3a]/80 text-[#4ad0ff] hover:border-[#4ad0ff]"
        >
          {autoOrbit ? <Pause size={10} /> : <Play size={10} />}
        </button>
        <button
          type="button"
          data-testid="physis-frame-all"
          onClick={() => onSnap("reset")}
          title="Frame All (F)"
          className="grid size-5 place-items-center rounded border border-[#4ad0ff]/30 bg-[#121a3a]/80 text-[#a4b0c0] hover:border-[#4ad0ff] hover:text-[#eef2f8]"
        >
          <RotateCcw size={10} />
        </button>
      </div>
    </div>
  );
}

/** E:\GOSKernel N.12 选中节点雾面玻璃检视卡 */
function SelectedNodeInspector({
  node,
  graph,
  onSelectNeighbor,
  onOpenNodeRoute,
  onFrameAll,
  onClose,
}: {
  node: SpatialNode;
  graph: SpatialGraph;
  onSelectNeighbor: (n: SpatialNode) => void;
  onOpenNodeRoute: (n: SpatialNode) => void;
  onFrameAll: () => void;
  onClose: () => void;
}) {
  const [copiedVec, setCopiedVec] = useState(false);
  const neighbors = useMemo(() => {
    const res: { edgeKind: string; target: SpatialNode; isBridge: boolean }[] = [];
    for (const e of graph.edges) {
      if (e.source === node.index) {
        res.push({ edgeKind: e.kind, target: graph.nodes[e.target], isBridge: e.isBridge });
      } else if (e.target === node.index) {
        res.push({ edgeKind: e.kind, target: graph.nodes[e.source], isBridge: e.isBridge });
      }
      if (res.length >= 6) break;
    }
    return res;
  }, [graph, node.index]);

  return (
    <div
      data-testid="physis-selected-inspector"
      className="pointer-events-auto fixed bottom-[72px] z-40 w-[316px] rounded-xl border border-[#4ad0ff]/40 bg-[#0b1024]/90 p-3.5 text-[#eef2f8] backdrop-blur-xl shadow-[0_18px_48px_rgba(3,6,18,0.84),inset_3px_0_0_#4ad0ff]"
      style={{ right: "calc(var(--chat-rail-w, 56px) + 18px)" }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-widest text-[#6878a0]">
            <span>SELECTED NODE</span>
            <span className="rounded bg-[#4ad0ff]/15 px-1.5 py-0.5 font-bold text-[#4ad0ff]">
              {node.kind.toUpperCase()}
            </span>
            {node.isArticulation && (
              <span className="rounded bg-[#ffa14a]/20 px-1.5 py-0.5 font-bold text-[#ffa14a]">
                CUT
              </span>
            )}
          </div>
          <div className="mt-1 truncate text-xs font-bold text-[#eef2f8]">{node.label}</div>
          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#4ad0ff]">
            <span>vec {node.vectorAddress} · {node.subDomain}</span>
            <button
              type="button"
              aria-label="复制向量坐标"
              title="复制向量坐标"
              onClick={() => {
                void navigator.clipboard?.writeText(node.vectorAddress);
                setCopiedVec(true);
                window.setTimeout(() => setCopiedVec(false), 1600);
              }}
              className="rounded border border-[#4ad0ff]/30 bg-[#121a3a]/80 p-0.5 text-[#4ad0ff] hover:border-[#4ad0ff]"
            >
              {copiedVec ? <Check size={9} /> : <Copy size={9} />}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node inspector"
          className="grid size-6 shrink-0 place-items-center rounded border border-white/10 text-[#a4b0c0] hover:border-[#4ad0ff]/50 hover:text-white"
        >
          <X size={12} />
        </button>
      </div>

      {/* 图论指标槽 */}
      <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-lg border border-white/10 bg-[#060916]/75 px-2 py-1.5 font-mono text-[10px]">
        <div title="连接边总数 (Degree)">
          <div className="text-[8px] text-[#7c8eb8]">度数 DEG</div>
          <div className="font-bold text-[#eef2f8]">{node.degree}</div>
        </div>
        <div title="k-核剥壳深度 (Coreness)">
          <div className="text-[8px] text-[#7c8eb8]">核度 CORE</div>
          <div className="font-bold text-[#4adf95]">k={node.coreness}</div>
        </div>
        <div title="入度 / 出度 (In/Out Degree)">
          <div className="text-[8px] text-[#7c8eb8]">入出 IN/OUT</div>
          <div className="font-bold text-[#a4b0c0]">
            {node.inDegree}/{node.outDegree}
          </div>
        </div>
        <div title="双部图分部 (Bipartite Partition)">
          <div className="text-[8px] text-[#7c8eb8]">分部 PART</div>
          <div className="font-bold text-[#ff3d8b]">P{node.bipartiteSet}</div>
        </div>
      </div>

      {/* 邻接节点跳转 (对应 k-shell show -> edge 遍历) */}
      {neighbors.length > 0 && (
        <div className="mt-2">
          <div className="mb-1 font-mono text-[9px] uppercase tracking-wider text-[#6878a0]">
            ADJACENT EDGES ({neighbors.length})
          </div>
          <div className="flex flex-wrap gap-1">
            {neighbors.map(({ edgeKind, target, isBridge }) => (
              <button
                key={target.id}
                type="button"
                onClick={() => onSelectNeighbor(target)}
                className={clsx(
                  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] transition-colors",
                  isBridge
                    ? "border-[#ffa14a]/50 bg-[#ffa14a]/10 text-[#ffa14a] hover:bg-[#ffa14a]/20"
                    : "border-[#4ad0ff]/25 bg-[#121a3a]/80 text-[#a4b0c0] hover:border-[#4ad0ff] hover:text-[#eef2f8]",
                )}
              >
                <span className="text-[8px] opacity-75">{edgeKind.toUpperCase()}</span>
                <span className="font-bold text-[#eef2f8]">{target.shortCode}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 群组直达模块 (Domain Hub) */}
      {node.kind === "category" && node.category && (
        <div className="mt-2">
          <div className="mb-1 font-mono text-[9px] uppercase tracking-wider text-[#6878a0]">
            GROUP MODULES ({graph.nodes.filter((n) => n.kind === "module" && n.category === node.category).length})
          </div>
          <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
            {graph.nodes
              .filter((n) => n.kind === "module" && n.category === node.category)
              .map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  data-testid={`physis-group-module-${mod.shortCode}`}
                  onClick={() => onOpenNodeRoute(mod)}
                  className="inline-flex items-center gap-1 rounded border border-[#4ad0ff]/35 bg-[#121a3a]/85 px-1.5 py-0.5 font-mono text-[9px] text-[#eef2f8] hover:border-[#4ad0ff] hover:text-[#4ad0ff]"
                >
                  <span className="font-bold">{mod.shortCode}</span>
                  <span className="opacity-75 truncate max-w-[90px]">{mod.label}</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* 兼顾 Star 功能操作 */}
      <div className="mt-2.5 flex items-center gap-2">
        {node.href && (
          <button
            type="button"
            data-testid="physis-open-node-route"
            onClick={() => onOpenNodeRoute(node)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#4ad0ff]/55 bg-[#4ad0ff]/15 px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#4ad0ff] hover:bg-[#4ad0ff]/25"
          >
            <ExternalLink size={11} />
            <span>Open {node.href}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onFrameAll}
          title="归位视角 (F)"
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#121a3a]/80 px-2.5 py-1.5 font-mono text-[10px] text-[#a4b0c0] hover:border-[#4ad0ff]/50 hover:text-[#eef2f8]"
        >
          <RotateCcw size={10} />
          <span>归位</span>
        </button>
      </div>
    </div>
  );
}

/** 选中 Edge 关系子窗口: 展示两端节点语义 + 一键打开端点窗口 */
function SelectedEdgeInspector({
  edge,
  graph,
  onSelectNode,
  onOpenNodeRoute,
  onClose,
}: {
  edge: SpatialEdge;
  graph: SpatialGraph;
  onSelectNode: (node: SpatialNode) => void;
  onOpenNodeRoute: (node: SpatialNode) => void;
  onClose: () => void;
}) {
  const sourceNode = graph.nodes[edge.source];
  const targetNode = graph.nodes[edge.target];
  if (!sourceNode || !targetNode) return null;

  return (
    <div
      data-testid="physis-selected-edge-inspector"
      className="pointer-events-auto fixed bottom-[72px] z-40 w-[320px] rounded-xl border border-[#ffa14a]/45 bg-[#0b1024]/92 p-3.5 text-[#eef2f8] backdrop-blur-xl shadow-[0_18px_48px_rgba(3,6,18,0.84),inset_3px_0_0_#ffa14a]"
      style={{ right: "calc(var(--chat-rail-w, 56px) + 18px)" }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-widest text-[#6878a0]">
            <span>SELECTED EDGE</span>
            <span className="rounded bg-[#ffa14a]/15 px-1.5 py-0.5 font-bold text-[#ffa14a]">
              {edge.kind.toUpperCase()}
            </span>
            {edge.isBridge && (
              <span className="rounded bg-[#ff3d8b]/20 px-1.5 py-0.5 font-bold text-[#ff3d8b]">
                BRIDGE
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-xs font-bold text-[#eef2f8]">
            {sourceNode.shortCode} <span className="text-[#4ad0ff]">→</span> {targetNode.shortCode}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-[#a4b0c0]">
            vec {edge.vectorAddress} · strain {(edge.strain * 100).toFixed(0)}%
          </div>
        </div>
        <button
          type="button"
          data-testid="physis-edge-inspector-close"
          onClick={onClose}
          aria-label="Close edge inspector"
          className="grid size-6 shrink-0 place-items-center rounded border border-white/10 text-[#a4b0c0] hover:border-[#ffa14a]/50 hover:text-white"
        >
          <X size={12} />
        </button>
      </div>

      <div className="mt-2.5 space-y-1.5">
        {[
          { role: "SOURCE", n: sourceNode },
          { role: "TARGET", n: targetNode },
        ].map(({ role, n }) => (
          <div
            key={`${role}-${n.id}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#060916]/75 px-2.5 py-1.5"
          >
            <div className="min-w-0">
              <div className="font-mono text-[8px] text-[#6878a0]">{role} · {n.kind.toUpperCase()}</div>
              <button
                type="button"
                onClick={() => onSelectNode(n)}
                className="truncate text-left text-xs font-semibold text-[#eef2f8] hover:text-[#4ad0ff]"
              >
                {n.label}
              </button>
            </div>
            {n.href && (
              <button
                type="button"
                onClick={() => onOpenNodeRoute(n)}
                className="shrink-0 rounded border border-[#4ad0ff]/45 bg-[#4ad0ff]/15 px-2 py-1 font-mono text-[9px] font-bold text-[#4ad0ff] hover:bg-[#4ad0ff]/25"
              >
                Open
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PhysisHud() {
  const { resolvedTheme } = useTheme();
  const { language } = useTranslation();
  const router = useRouter();
  const openCommandBar = useCommandBarStore((s) => s.open);
  const setSelectedProjectId = useNavStore((s) => s.setSelectedProjectId);
  const setLaneContext = useNavStore((s) => s.setLaneContext);

  const projects = useStore((s) => s.projects);
  const lanes = useStore((s) => s.lanes);
  const worktrees = useStore((s) => s.worktrees);
  const workItems = useStore((s) => s.workItems);
  const agentSessions = useStore((s) => s.agentSessions);
  const relations = useStore((s) => s.relations);

  const viewMode = usePhysisSpatialStore((s) => s.viewMode);
  const topologyMode = usePhysisSpatialStore((s) => s.topologyMode);
  const selectedNodeId = usePhysisSpatialStore((s) => s.selectedNodeId);
  const selectedEdgeId = usePhysisSpatialStore((s) => s.selectedEdgeId);
  const lastClickedVector = usePhysisSpatialStore((s) => s.lastClickedVector);
  const autoOrbit = usePhysisSpatialStore((s) => s.autoOrbit);
  const showModulesInGraph = usePhysisSpatialStore((s) => s.showModulesInGraph);
  const cameraYaw = usePhysisSpatialStore((s) => s.cameraYaw);
  const cameraPitch = usePhysisSpatialStore((s) => s.cameraPitch);
  const commandFeedback = usePhysisSpatialStore((s) => s.commandFeedback);

  const setViewMode = usePhysisSpatialStore((s) => s.setViewMode);
  const openFeatureWindow = usePhysisSpatialStore((s) => s.openFeatureWindow);
  const closeFeatureWindow = usePhysisSpatialStore((s) => s.closeFeatureWindow);
  const setTopologyMode = usePhysisSpatialStore((s) => s.setTopologyMode);
  const setSelectedNodeId = usePhysisSpatialStore((s) => s.setSelectedNodeId);
  const setSelectedEdgeId = usePhysisSpatialStore((s) => s.setSelectedEdgeId);
  const toggleAutoOrbit = usePhysisSpatialStore((s) => s.toggleAutoOrbit);
  const setShowModulesInGraph = usePhysisSpatialStore((s) => s.setShowModulesInGraph);
  const snapCamera = usePhysisSpatialStore((s) => s.snapCamera);
  const setCommandFeedback = usePhysisSpatialStore((s) => s.setCommandFeedback);

  const [cmdText, setCmdText] = useState("");
  const [tickDot, setTickDot] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const cmdInputRef = useRef<HTMLInputElement>(null);

  const graph = useMemo(
    () =>
      buildStarSpatialGraph({
        projects,
        lanes,
        worktrees,
        workItems,
        agentSessions,
        relations,
        includeModules: showModulesInGraph,
      }),
    [projects, lanes, worktrees, workItems, agentSessions, relations, showModulesInGraph],
  );

  const selectedNode = useMemo(
    () => (selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [graph.nodes, selectedNodeId],
  );

  const selectedEdge = useMemo(
    () => (selectedEdgeId ? graph.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [graph.edges, selectedEdgeId],
  );

  useEffect(() => {
    if (resolvedTheme !== "physis") return;
    const timer = window.setInterval(() => setTickDot((v) => !v), 900);
    return () => window.clearInterval(timer);
  }, [resolvedTheme]);

  // 全局快捷健: F 重置视角, Alt+G 循环切换 Stage/Split/Universe
  useEffect(() => {
    if (resolvedTheme !== "physis") return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.altKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        const order: SpatialViewMode[] = ["stage", "split", "universe"];
        const next = order[(order.indexOf(viewMode) + 1) % order.length];
        setViewMode(next);
        return;
      }
      if (e.key === "Escape") {
        closeFeatureWindow();
        return;
      }
      if (!inInput && e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) {
        snapCamera("reset");
      } else if (!inInput && e.key === " " && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        toggleAutoOrbit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resolvedTheme, viewMode, setViewMode, snapCamera, closeFeatureWindow, toggleAutoOrbit]);

  if (resolvedTheme !== "physis") return null;

  const openNodeFeature = (node: SpatialNode) => {
    if (node.entityRef?.kind === "project") {
      setSelectedProjectId(node.entityRef.id);
    } else if (node.entityRef?.kind === "lane") {
      const lane = lanes.find((l) => l.id === node.entityRef?.id);
      if (lane) {
        if (lane.project_id) setSelectedProjectId(lane.project_id);
        setLaneContext(lane.id, "", lane.default_branch ?? "");
      }
    } else if (node.entityRef?.kind === "worktree") {
      const wt = worktrees.find((w) => w.id === node.entityRef?.id);
      if (wt) {
        if (wt.project_id) setSelectedProjectId(wt.project_id);
        setLaneContext(wt.lane_id ?? "", wt.id, wt.branch ?? "");
      }
    }
    if (node.href) {
      openFeatureWindow("stage");
      router.push(node.href);
    }
  };

  const executeGraphCommand = (raw: string) => {
    const cmd = parseSpatialGraphCommand(raw);
    switch (cmd.type) {
      case "topology":
        setTopologyMode(cmd.mode);
        setCommandFeedback(`topo -> ${cmd.mode.toUpperCase()}`);
        break;
      case "view":
        setViewMode(cmd.mode);
        setCommandFeedback(`view -> ${cmd.mode.toUpperCase()}`);
        break;
      case "frame":
        snapCamera("reset");
        setCommandFeedback("camera -> frame all");
        break;
      case "toggleOrbit":
        toggleAutoOrbit();
        setCommandFeedback(`orbit -> ${!autoOrbit ? "ON" : "OFF"}`);
        break;
      case "clear":
        setSelectedNodeId(null);
        setCommandFeedback("selection cleared");
        break;
      case "focus": {
        const match = findMatchingSpatialNode(graph, cmd.query);
        if (match) {
          setSelectedNodeId(match.id, match.vectorAddress);
          setCommandFeedback(`node ${match.vectorAddress} (${match.shortCode})`);
        } else {
          setCommandFeedback(`not found: ${cmd.query}`);
        }
        break;
      }
      case "open": {
        const match = findMatchingSpatialNode(graph, cmd.query);
        if (match && match.href) {
          setSelectedNodeId(match.id, match.vectorAddress);
          openNodeFeature(match);
          setCommandFeedback(`open ${match.href}`);
        } else if (cmd.query.startsWith("/")) {
          if (viewMode === "universe") setViewMode("stage");
          router.push(cmd.query);
          setCommandFeedback(`open ${cmd.query}`);
        } else {
          setCommandFeedback(`unknown route: ${cmd.query}`);
        }
        break;
      }
      case "help":
      case "unknown":
        setCommandFeedback("cmds: strata | kcore | tarjan | bipartite | stage | split | universe | focus <q> | open <mod> | frame");
        break;
    }
  };

  const modeOrder: TopologyMode[] = ["strata", "kcore", "tarjan", "bipartite"];
  const viewOrder: SpatialViewMode[] = ["stage", "split", "universe"];

  return (
    <div data-testid="physis-hud" className="pointer-events-none fixed inset-0 z-30 select-none">
      {/* ── 1. 左上角空间控制岛: 3D Axis Gizmo + 图论透镜 + 视口模式 ── */}
      <div
        className="fixed top-[78px] flex flex-wrap items-center gap-2 transition-all duration-200"
        style={{
          left: "var(--physis-sidebar-w, 12px)",
          right: "calc(var(--chat-rail-w, 56px) + 18px)",
        }}
      >
        <AxisGizmoWidget
          yaw={cameraYaw}
          pitch={cameraPitch}
          autoOrbit={autoOrbit}
          onSnap={(preset) => snapCamera(preset)}
          onToggleOrbit={toggleAutoOrbit}
        />

        {/* 图论拓扑构造模式切换 */}
        <div
          data-testid="physis-topology-switcher"
          className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#4ad0ff]/30 bg-[#0b1024]/85 p-1 backdrop-blur-xl shadow-[0_8px_24px_rgba(3,6,18,0.6)]"
          role="group"
          aria-label="Graph topology construction"
        >
          {modeOrder.map((m) => (
            <button
              key={m}
              type="button"
              data-testid={`physis-topo-${m}`}
              aria-pressed={topologyMode === m}
              title={TOPOLOGY_LABELS[m].hint}
              onClick={() => setTopologyMode(m)}
              className={clsx(
                "rounded-lg px-2 py-1 font-mono text-[10px] font-bold transition-colors",
                topologyMode === m
                  ? "bg-[#4ad0ff]/20 text-[#4ad0ff] border border-[#4ad0ff]/60"
                  : "text-[#a4b0c0] border border-transparent hover:text-[#eef2f8]",
              )}
            >
              {pickLang(language, TOPOLOGY_LABELS[m])}
            </button>
          ))}
        </div>

        {/* 空间模式切换 (Stage / Split / Universe) */}
        <div
          data-testid="physis-viewmode-switcher"
          className="pointer-events-auto flex items-center gap-1 rounded-xl border border-[#ff3d8b]/30 bg-[#0b1024]/85 p-1 backdrop-blur-xl shadow-[0_8px_24px_rgba(3,6,18,0.6)]"
          role="group"
          aria-label="Spatial workspace mode"
        >
          {viewOrder.map((vm) => {
            const Icon = vm === "stage" ? LayoutPanelTop : vm === "split" ? Columns2 : Maximize2;
            return (
              <button
                key={vm}
                type="button"
                data-testid={`physis-view-${vm}`}
                aria-pressed={viewMode === vm}
                onClick={() => setViewMode(vm)}
                className={clsx(
                  "inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] font-bold transition-colors",
                  viewMode === vm
                    ? "bg-[#ff3d8b]/20 text-[#ff3d8b] border border-[#ff3d8b]/60"
                    : "text-[#a4b0c0] border border-transparent hover:text-[#eef2f8]",
                )}
              >
                <Icon size={10} />
                <span className="hidden md:inline">{pickLang(language, VIEW_LABELS[vm])}</span>
              </button>
            );
          })}
          <button
            type="button"
            data-testid="physis-modules-toggle"
            aria-pressed={showModulesInGraph}
            title="Toggle functional modules constellation"
            onClick={() => setShowModulesInGraph(!showModulesInGraph)}
            className={clsx(
              "inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] font-bold transition-colors",
              showModulesInGraph
                ? "bg-[#4adf95]/15 text-[#4adf95] border border-[#4adf95]/45"
                : "text-[#7484ab] border border-transparent hover:text-[#eef2f8]",
            )}
          >
            <Network size={10} />
            <span className="hidden sm:inline">MOD</span>
          </button>
          <button
            type="button"
            data-testid="physis-help-toggle"
            aria-expanded={showHelp}
            title="操作与图例说明"
            onClick={() => setShowHelp((v) => !v)}
            className={clsx(
              "inline-flex items-center justify-center rounded-lg px-1.5 py-1 font-mono text-[10px] font-bold transition-colors",
              showHelp
                ? "bg-[#4ad0ff]/20 text-[#4ad0ff] border border-[#4ad0ff]/60"
                : "text-[#a4b0c0] border border-transparent hover:text-[#eef2f8]",
            )}
          >
            <HelpCircle size={12} />
          </button>
        </div>

        {showHelp && (
          <div
            data-testid="physis-help-popover"
            className="pointer-events-auto w-full max-w-[440px] rounded-xl border border-[#4ad0ff]/35 bg-[#0b1024]/92 p-3 font-mono text-[10px] text-[#eef2f8] backdrop-blur-xl shadow-[0_16px_40px_rgba(2,5,16,0.85)]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <span className="font-bold text-[#4ad0ff]">PHYSIS 3D 空间图谱操作指南</span>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="text-[#a4b0c0] hover:text-white"
                aria-label="关闭操作指南"
              >
                <X size={12} />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-[#a4b0c0]">
              <div><span className="text-[#eef2f8]">左键拖拽</span> 旋转视角</div>
              <div><span className="text-[#eef2f8]">滚轮</span> 缩放远近</div>
              <div><span className="text-[#eef2f8]">单击节点/边</span> 检视指标</div>
              <div><span className="text-[#eef2f8]">双击节点</span> 直达功能页</div>
              <div><span className="text-[#4ad0ff]">F / Space</span> 归位 / 暂停旋转</div>
              <div><span className="text-[#4ad0ff]">Alt+G / Esc</span> 切换形态 / 返回</div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2 text-[9px]">
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#4ad0ff]" /> Project</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#ffa14a]" /> Lane</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#4adf95]" /> Worktree</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#ff3d8b]" /> Agent</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#5ea2ff]" /> Module</span>
            </div>
          </div>
        )}
      </div>

      {/* ── 2. 全景模式轻量引导胶囊 (未选中且未手动关闭时展示) ── */}
      {viewMode === "universe" && !selectedNode && !selectedEdge && !hintDismissed && (
        <div
          data-testid="physis-universe-hint"
          className="pointer-events-auto fixed bottom-[58px] left-1/2 z-30 -translate-x-1/2 hidden sm:flex items-center gap-2 rounded-full border border-[#4ad0ff]/30 bg-[#0b1024]/82 px-3.5 py-1 font-mono text-[10px] text-[#a4b0c0] backdrop-blur-xl shadow-[0_8px_24px_rgba(2,5,16,0.75)]"
        >
          <span className="size-1.5 rounded-full bg-[#4ad0ff]" />
          <span>
            单击节点/连线检视 · 双击直达工作台 · 或在左上切换「立体浮台 / 图谱分屏」
          </span>
          <button
            type="button"
            aria-label="隐藏引导提示"
            onClick={() => setHintDismissed(true)}
            className="text-[#6878a0] hover:text-[#eef2f8]"
          >
            <X size={11} />
          </button>
        </div>
      )}

      {/* ── 3. 选中节点 / 边检视器 (GOS N.12 雾面玻璃) ── */}
      {selectedNode && (
        <SelectedNodeInspector
          node={selectedNode}
          graph={graph}
          onSelectNeighbor={(target) => setSelectedNodeId(target.id, target.vectorAddress)}
          onOpenNodeRoute={openNodeFeature}
          onFrameAll={() => snapCamera("reset")}
          onClose={() => setSelectedNodeId(null)}
        />
      )}
      {!selectedNode && selectedEdge && (
        <SelectedEdgeInspector
          edge={selectedEdge}
          graph={graph}
          onSelectNode={(target) => setSelectedNodeId(target.id, target.vectorAddress)}
          onOpenNodeRoute={openNodeFeature}
          onClose={() => setSelectedEdgeId(null)}
        />
      )}

      {/* ── 3. 底栏单条紧凑型图控制条 (GOSKernel N.17: 遥测 + 边图例 + 图命令输入) ── */}
      <div
        data-testid="physis-command-strip"
        className="pointer-events-auto fixed bottom-2.5 z-40 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4ad0ff]/35 bg-[#0a0f24]/90 px-3 py-1.5 font-mono text-[11px] text-[#eef2f8] backdrop-blur-xl shadow-[0_12px_36px_rgba(2,5,16,0.85)] transition-all duration-200"
        style={{
          left: "var(--physis-sidebar-w, 12px)",
          right: "calc(var(--chat-rail-w, 56px) + 18px)",
        }}
      >
        {/* 左侧图论遥测 */}
        <div className="flex items-center gap-2 text-[10px]">
          <span className="flex items-center gap-1.5 font-bold text-[#4ad0ff]">
            <Compass size={12} />
            <span>PHYSIS·G</span>
          </span>
          <span className="text-[#495a84]">·</span>
          <span title="Total nodes">{graph.metrics.nodeCount}N</span>
          <span className="text-[#495a84]">·</span>
          <span title="Total edges">{graph.metrics.edgeCount}E</span>
          <span className="text-[#495a84]">·</span>
          <span className="text-[#4adf95]" title="Maximum k-core degeneracy">
            k={graph.metrics.maxCore}
          </span>
          <span className="hidden sm:inline text-[#495a84]">·</span>
          <span className="hidden sm:inline text-[#ffa14a]" title="Tarjan articulation points & bridges">
            ART={graph.metrics.articulationCount}/BRG={graph.metrics.bridgeCount}
          </span>
          <span
            className={clsx(
              "ml-1 size-1.5 rounded-full transition-opacity",
              graph.metrics.hasLiveEntities ? "bg-[#4adf95]" : "bg-[#ffa14a]",
              tickDot ? "opacity-100" : "opacity-40",
            )}
            title={
              graph.metrics.hasLiveEntities
                ? `Live entities: ${graph.metrics.liveEntityCount}`
                : "0 live store entities — module graph only"
            }
          />
          {!graph.metrics.hasLiveEntities && (
            <span data-testid="physis-empty-live-badge" className="text-[9px] text-[#ffa14a]">
              0 LIVE
            </span>
          )}
        </div>

        {/* 中段边语义迷你图例 (GOS I.4.5 简化) */}
        <div className="hidden xl:flex items-center gap-2.5 text-[9px] text-[#a4b0c0]">
          <span className="inline-flex items-center gap-1">
            <span className="h-[2px] w-3 bg-[#4ad0ff]" /> MNT
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-[1.5px] w-3 border-t border-dashed border-[#4adf95]" /> USE
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-[2px] w-3 bg-[#ff3d8b]" /> SIG
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-[1.5px] w-3 border-t border-dotted border-[#7a8cff]" /> DEP
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-[2px] w-3 bg-[#ffa14a]" /> BRG
          </span>
        </div>

        {/* 中右命令行输入框 */}
        <div className="flex flex-1 items-center justify-end gap-1.5 min-w-[140px]">
          {commandFeedback && (
            <span
              data-testid="physis-command-feedback"
              className="hidden md:inline-flex items-center rounded-md border border-[#4ad0ff]/40 bg-[#4ad0ff]/12 px-2 py-0.5 text-[10px] text-[#4ad0ff]"
            >
              {commandFeedback}
            </span>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!cmdText.trim()) return;
              executeGraphCommand(cmdText);
              setCmdText("");
            }}
            className="flex min-w-[130px] flex-1 max-w-[360px] items-center gap-1.5 rounded-lg border border-[#4ad0ff]/35 bg-[#05080f]/80 px-2 py-1 focus-within:border-[#4ad0ff]/75"
          >
          <span className="font-bold text-[#4ad0ff]" aria-hidden>
            ›
          </span>
          <input
            ref={cmdInputRef}
            type="text"
            value={cmdText}
            onChange={(e) => setCmdText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Tab" && lastClickedVector) {
                e.preventDefault();
                setCmdText((prev) => (prev ? `${prev} ${lastClickedVector}` : `focus ${lastClickedVector}`));
              }
            }}
            data-testid="physis-command-input"
            placeholder={
              commandFeedback ??
              "kcore · tarjan · bipartite · focus <node> · Tab=vec"
            }
            aria-label="Graph command bar"
            className="w-full bg-transparent text-[10px] text-[#eef2f8] placeholder-[#6878a0] focus:outline-none"
          />
          <button
            type="button"
            onClick={openCommandBar}
            title="Open Star Global Search (⌘K)"
            className="inline-flex shrink-0 items-center gap-0.5 rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-[#a4b0c0] hover:border-[#4ad0ff]/60 hover:text-[#4ad0ff]"
          >
            <Search size={9} />
            <span>⌘K</span>
          </button>
        </form>
        </div>
      </div>
    </div>
  );
}
