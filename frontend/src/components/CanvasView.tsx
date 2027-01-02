/*
@cypher schema=1 source_sha256=e2c6269d15c388b75ef7a1138fddc9718e6a225be6844f674d174cdfc0294c20
MERGE (self:File {path:"frontend/src/components/CanvasView.tsx"})
MERGE (props:Type {id:"frontend/src/components/CanvasView.tsx::CanvasViewProps",kind:"interface"})
MERGE (view:Symbol {id:"frontend/src/components/CanvasView.tsx::CanvasView",kind:"component"})
MERGE (self)-[:DEFINES]->(props)
MERGE (self)-[:DEFINES]->(view)
MERGE (svgPointFromClient:Symbol {id:"frontend/src/components/CanvasView.tsx::svgPointFromClient",kind:"function"})
MERGE (createElementAtWorld:Symbol {id:"frontend/src/components/CanvasView.tsx::createElementAtWorld",kind:"function"})
MERGE (duplicateElement:Symbol {id:"frontend/src/components/CanvasView.tsx::duplicateElement",kind:"function"})
MERGE (bringToFront:Symbol {id:"frontend/src/components/CanvasView.tsx::bringToFront",kind:"function"})
MERGE (sendToBack:Symbol {id:"frontend/src/components/CanvasView.tsx::sendToBack",kind:"function"})
MERGE (deleteByIds:Symbol {id:"frontend/src/components/CanvasView.tsx::deleteByIds",kind:"function"})
MERGE (openElementMenu:Symbol {id:"frontend/src/components/CanvasView.tsx::openElementMenu",kind:"function"})
MERGE (openBlankMenu:Symbol {id:"frontend/src/components/CanvasView.tsx::openBlankMenu",kind:"function"})
MERGE (openConnectorMenu:Symbol {id:"frontend/src/components/CanvasView.tsx::openConnectorMenu",kind:"function"})
MERGE (self)-[:DEFINES]->(svgPointFromClient)
MERGE (self)-[:DEFINES]->(createElementAtWorld)
MERGE (self)-[:DEFINES]->(duplicateElement)
MERGE (self)-[:DEFINES]->(bringToFront)
MERGE (self)-[:DEFINES]->(sendToBack)
MERGE (self)-[:DEFINES]->(deleteByIds)
MERGE (self)-[:DEFINES]->(openElementMenu)
MERGE (self)-[:DEFINES]->(openBlankMenu)
MERGE (self)-[:DEFINES]->(openConnectorMenu)
@endcypher
*/
/*
CYPHER STRUCTURE MANIFEST
CREATE
  (file:File {name:"frontend/src/components/CanvasView.tsx",type:"file",language:"tsx"}),
  (props:Class {name:"CanvasViewProps",type:"class",visibility:"private"}),
  (view:Function {name:"CanvasView",type:"function",signature:"CanvasView(props: CanvasViewProps): JSX.Element",visibility:"public",complexity:"complex"}),
  (updateViewport:Function {name:"updateViewport",type:"function",signature:"updateViewport(nextViewport: CanvasViewport): void",visibility:"private",complexity:"simple"}),
  (onMouseMove:Function {name:"onMouseMove",type:"function",signature:"onMouseMove(event: React.MouseEvent): void",visibility:"private",complexity:"moderate"}),
  (onMouseUp:Function {name:"onMouseUp",type:"function",signature:"onMouseUp(): void",visibility:"private",complexity:"moderate"}),
  (displayElements:Variable {name:"displayElements",type:"variable",language:"typescript"}),
  (dragPreview:Variable {name:"dragPreview",type:"variable",language:"typescript"}),
  (dragPreviewRef:Variable {name:"dragPreviewRef",type:"variable",language:"typescript"}),
  (positionChange:Variable {name:"onElementPositionChange",type:"variable",language:"typescript"}),
  (selectionChange:Variable {name:"onSelectionChange",type:"variable",language:"typescript"}),
  (deleteElements:Variable {name:"onDeleteElements",type:"variable",language:"typescript"}),
  (deleteSelection:Function {name:"deleteSelection",type:"function",signature:"deleteSelection(): Promise<void>",visibility:"private",complexity:"moderate"}),
  (viewport:Variable {name:"viewport",type:"variable",language:"typescript"}),
  (onViewportChange:Variable {name:"onViewportChange",type:"variable",language:"typescript"}),
  (file)-[:CONTAINS]->(props),(file)-[:CONTAINS]->(view),(view)-[:CONTAINS]->(updateViewport),(view)-[:CONTAINS]->(onMouseMove),(view)-[:CONTAINS]->(onMouseUp),(view)-[:CONTAINS]->(displayElements),
  (view)-[:CONTAINS]->(deleteSelection),(view)-[:USES]->(viewport),(view)-[:USES]->(onViewportChange),(view)-[:USES]->(positionChange),(view)-[:USES]->(selectionChange),(view)-[:USES]->(deleteElements),(view)-[:USES]->(dragPreview),(view)-[:USES]->(dragPreviewRef),(view)-[:CALLS]->(updateViewport),(view)-[:CALLS]->(onMouseMove),(view)-[:CALLS]->(onMouseUp),(view)-[:CALLS]->(displayElements),(view)-[:CALLS]->(deleteSelection),(onMouseMove)-[:USES]->(positionChange),(onMouseMove)-[:USES]->(dragPreviewRef),(onMouseUp)-[:USES]->(dragPreviewRef),(onMouseUp)-[:CALLS]->(positionChange),(displayElements)-[:USES]->(dragPreview),(updateViewport)-[:USES]->(viewport),(updateViewport)-[:USES]->(onViewportChange),(deleteSelection)-[:USES]->(deleteElements);
*/

"use client";

/**
 * CanvasView - 无限协作画布
 *
 * 继承 frontend-canvas-design.md v0.1:
 * - 无限世界坐标,viewport 转换
 * - 7 种 element 渲染
 * - Bezier connector(复用 StateMachineDiagram 算法)
 * - worktree_node 状态色码走 StatusPill 60+ 同步(联动 3)
 * - work_item_card 双击跳详情(联动 2)
 * - frame 分区(可作 slide)
 */

import type {
  Canvas, CanvasElement, CanvasConnector, CanvasViewport, Worktree, WorkItem, AgentSession, AutomationRule, Feedback,
} from "@/types/ids";
import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { useStore } from "@/lib/store";
import { useCollaborationCoordinator } from "@/lib/exclusion/collaborationCoordinator";
import { StatusPill } from "./StatusPill";
import { getTaskStatusLampMeta } from "./board/TaskStatusLamp";
import { MousePointer2, Hand, Plus, Trash2, ZoomIn, ZoomOut, Maximize2, StickyNote, Type, Square, Frame, Brush, Minus, MessageSquare, Eraser, Undo2, Redo2, Layers, Eye, EyeOff, Lock, Unlock, ArrowUp, ArrowDown, KanbanSquare, LocateFixed } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { ContextMenu, type ContextMenuItem } from "./context-menu/ContextMenu";
import { useContextMenu } from "./context-menu/useContextMenu";
import { uiLangOf, type UiLang } from "./context-menu/messages";
import { CANVAS_VIEWBOX, clientToWorld, clientDeltaToWorld, clientToSvg, svgToWorld, worldRectToContainerCss, worldToSvg, type RectLike } from "@/lib/canvas/coords";
import { getFlowNodeMeta } from "@/lib/canvas/flowNodeRegistry";

/** 右键菜单文案 (三语, 不碰共享 dictionary; 按 useTranslation().language 取值) */
interface CanvasMenuLabels {
  paste: string;
  pasteUnavailable: string;
  newSticky: string;
  newText: string;
  newShape: string;
  resetZoomHere: string;
  edit: string;
  duplicate: string;
  delete: string;
  deleteSelection: string;
  bringToFront: string;
  sendToBack: string;
  bringSelectionToFront: string;
  lock: string;
  unlock: string;
  hide: string;
  show: string;
  deleteConnector: string;
  connectorColor: string;
  connectorMenuPending: string;
}

const CANVAS_MENU_LABELS: Record<UiLang, CanvasMenuLabels> = {
  "zh-CN": {
    paste: "粘贴",
    pasteUnavailable: "剪贴板状态未接入 (待后端)",
    newSticky: "新建便利贴",
    newText: "新建文字",
    newShape: "新建图形",
    resetZoomHere: "此处缩放重置 (100%)",
    edit: "编辑",
    duplicate: "复制",
    delete: "删除",
    deleteSelection: "批量删除",
    bringToFront: "置顶",
    sendToBack: "置底",
    bringSelectionToFront: "批量置顶",
    lock: "锁定",
    unlock: "解锁",
    hide: "隐藏",
    show: "显示",
    deleteConnector: "删除连接线",
    connectorColor: "更改颜色",
    connectorMenuPending: "连接线写入待后端接入",
  },
  en: {
    paste: "Paste",
    pasteUnavailable: "Clipboard state not wired (backend pending)",
    newSticky: "New sticky note",
    newText: "New text",
    newShape: "New shape",
    resetZoomHere: "Reset zoom here (100%)",
    edit: "Edit",
    duplicate: "Duplicate",
    delete: "Delete",
    deleteSelection: "Delete selection",
    bringToFront: "Bring to front",
    sendToBack: "Send to back",
    bringSelectionToFront: "Bring selection to front",
    lock: "Lock",
    unlock: "Unlock",
    hide: "Hide",
    show: "Show",
    deleteConnector: "Delete connector",
    connectorColor: "Change color",
    connectorMenuPending: "Connector writes await backend",
  },
  ja: {
    paste: "貼り付け",
    pasteUnavailable: "クリップボード状態未接続 (バックエンド待ち)",
    newSticky: "付箋を新規作成",
    newText: "テキストを新規作成",
    newShape: "図形を新規作成",
    resetZoomHere: "ここでズームをリセット (100%)",
    edit: "編集",
    duplicate: "複製",
    delete: "削除",
    deleteSelection: "選択を一括削除",
    bringToFront: "最前面へ",
    sendToBack: "最背面へ",
    bringSelectionToFront: "選択を最前面へ",
    lock: "ロック",
    unlock: "ロック解除",
    hide: "非表示",
    show: "表示",
    deleteConnector: "コネクタを削除",
    connectorColor: "色を変更",
    connectorMenuPending: "コネクタ書き込みはバックエンド接続待ち",
  },
};

interface CanvasViewProps {
  canvas: Pick<Canvas, "id" | "viewport" | "frames">;
  elements: CanvasElementView[];
  connectors: CanvasConnectorView[];
  highlightElementId?: string;
  readOnly?: boolean;
  groupWorkItems?: Array<Pick<WorkItem, "id" | "key" | "title" | "status">>;
  groupWorktrees?: Array<Pick<Worktree, "id" | "branch" | "status">>;
  onOpenWorkItem?: (workItemId: string, worktreeId?: string) => void;
  onViewportChange?: (viewport: CanvasViewport) => void;
  onElementPositionChange?: (position: { elementId: string; x: number; y: number; expectedVersion: number }) => Promise<void>;
  onSelectionChange?: (elementIds: string[]) => void;
  onDeleteElements?: (elementIds: string[]) => Promise<void>;
  /** Update element content patch (double-click inline editing & inspector edits). */
  onUpdateElementContent?: (elementId: string, patch: Partial<CanvasElement["content"]>) => void;
  /** Enable local Zustand store controls (undo/redo, layer order/lock/visibility) even when onCreateElement is provided. */
  localStoreMode?: boolean;
  /** Prevent port-drag from writing into local Zustand store (e.g. in server-authoritative Group mode). */
  disableLocalConnectorWrite?: boolean;
  /** Live execution highlight state for ComfyUI/low-code flow nodes on the unified canvas. */
  flowExecutionState?: Record<string, "idle" | "running" | "passed" | "failed">;
  /**
   * 新增元素回调 (per 2026-10-01 OOB: 恢复丢失的画笔/创建功能).
   * - element 字段按 CanvasElement 形状 (id/created_at/created_by 由后端生成)
   * - worktree-id 通过 groupApi 上下文获取
   */
  onCreateElement?: (body: {
    kind: CanvasElement["kind"];
    x: number;
    y: number;
    width: number;
    height: number;
    z_index: number;
    content: CanvasElement["content"];
  }) => Promise<{ id?: string } | void>;
}

type CanvasElementView = Pick<CanvasElement,
  "id" | "canvas_id" | "kind" | "x" | "y" | "width" | "height" | "rotation" | "z_index" | "entity_ref" | "content" | "locked" | "hidden"
> & { version?: number };
type CanvasConnectorView = Pick<CanvasConnector,
  "id" | "canvas_id" | "kind" | "from_element_id" | "to_element_id" | "from_port" | "to_port" | "routing" | "arrow_start" | "arrow_end" | "color" | "width" | "label"
>;

const STICKY_PALETTE = ["#f9d77e", "#ffb3c1", "#a3d9ff", "#b8f0c4", "#d4b3ff"];
// per 2026-10-01 OOB 自由画笔 (path element) - 主题感知色 + 亮色 fallback
const BRUSH_PALETTE = ["#e6edf3", "#79c0ff", "#ff7b72", "#a5d6ff", "#ffa657"];
const BRUSH_SIZES = [2, 4, 8, 12];

type CanvasTool = "select" | "pan" | "sticky" | "text" | "shape" | "frame-select" | "brush" | "eraser" | "line" | "comment";

// Miro 级形状库 (per WBS-BACKEND-SUPPORT-001 W3.1)
const SHAPE_KINDS = ["rect", "rounded", "circle", "diamond", "triangle"] as const;
type ShapeKind = (typeof SHAPE_KINDS)[number];
const SHAPE_SVG_PATH: Record<ShapeKind, string> = {
  rect: "",
  rounded: "",
  circle: "",
  diamond: "",
  triangle: "",
};

export function CanvasView(props: CanvasViewProps) {
  const { canvas, elements, connectors, highlightElementId, readOnly = false, groupWorkItems, groupWorktrees, onOpenWorkItem, onViewportChange, onElementPositionChange, onSelectionChange, onDeleteElements, onCreateElement, onUpdateElementContent, localStoreMode, disableLocalConnectorWrite = false, flowExecutionState } = props;
  const isLocalStoreMode = localStoreMode ?? (onCreateElement === undefined);
  const { t, language } = useTranslation();
  const lang = uiLangOf(language);
  const L = CANVAS_MENU_LABELS[lang];
  const { menu, openMenu, closeMenu } = useContextMenu();
  // viewport: 世界坐标 (与外部共享视口保持同步)
  const [viewport, setViewport] = useState(canvas.viewport);
  useEffect(() => {
    setViewport((prev) =>
      prev.x === canvas.viewport.x &&
      prev.y === canvas.viewport.y &&
      prev.zoom === canvas.viewport.zoom
        ? prev
        : canvas.viewport,
    );
  }, [canvas.viewport]);
  const [selected, setSelected] = useState<string[]>([]);
  const [tool, setTool] = useState<CanvasTool>("select");
  // Miro 级形状库 (per WBS-BACKEND-SUPPORT-001 W3.1)
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  // 直线工具起点 (mousedown 记录, mouseup 提交 line element)
  const [lineStart, setLineStart] = useState<{ x: number; y: number } | null>(null);
  // Space 临时平移 (Miro 标准, per 2026-11-14 调研)
  const [spacePanning, setSpacePanning] = useState(false);
  // 图层面板 (per 2026-11-14: Miro 图层管理)
  const [layersOpen, setLayersOpen] = useState(false);
  // 看板任务投影面板 (看板创建内容 → 画布实时反映/钉选)
  const [kanbanOpen, setKanbanOpen] = useState(false);
  const [kanbanFilter, setKanbanFilter] = useState<"all" | "active" | "done">("all");
  // 撤销/重做栈 (per WBS W3.2; 仅 store 模式 onCreateElement===undefined 时生效)
  const undoStackRef = useRef<typeof elements[]>([]);
  const redoStackRef = useRef<typeof elements[]>([]);
  const pushUndoSnapshot = useCallback(() => {
    undoStackRef.current = [...undoStackRef.current.slice(-29), elements];
    redoStackRef.current = [];
  }, [elements]);

  /** 图层操作: 上移/下移/显隐/锁定 (store 模式 replaceCanvasElements) */
  const moveLayer = useCallback((id: string, dir: 1 | -1) => {
    if (!isLocalStoreMode) return;
    pushUndoSnapshot();
    const els = [...elements].sort((a, b) => a.z_index - b.z_index);
    const idx = els.findIndex((e) => e.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= els.length) return;
    const zi = els[idx].z_index;
    els[idx] = { ...els[idx], z_index: els[target].z_index };
    els[target] = { ...els[target], z_index: zi };
    useStore.getState().replaceCanvasElements(els);
  }, [elements, isLocalStoreMode, pushUndoSnapshot]);

  const toggleLayerVisible = useCallback((id: string) => {
    if (!isLocalStoreMode) return;
    const els = elements.map((e) => (e.id === id ? { ...e, hidden: !e.hidden } : e));
    useStore.getState().replaceCanvasElements(els);
  }, [elements, isLocalStoreMode]);

  const toggleLayerLock = useCallback((id: string) => {
    if (!isLocalStoreMode) return;
    const els = elements.map((e) => (e.id === id ? { ...e, locked: !e.locked } : e));
    useStore.getState().replaceCanvasElements(els);
  }, [elements, isLocalStoreMode]);
  // 双击编辑 (per W3.4): 编辑中的 text/sticky/shape/flow element id
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const editClosedRef = useRef(false);
  const [, setContainerResizeTick] = useState(0);
  const [pendingFrameId, setPendingFrameId] = useState<string | null>(null);
  const [createPending, setCreatePending] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  // 自由画笔 (per 2026-10-01 OOB 恢复丢失的画笔功能 - 鼠标轨迹 SVG path)
  const [brushColor, setBrushColor] = useState<string>(BRUSH_PALETTE[0]);
  const [brushSize, setBrushSize] = useState<number>(BRUSH_SIZES[1]);
  const [drawingPath, setDrawingPath] = useState<{
    points: Array<{ x: number; y: number }>;
    /** 包围盒 (用于 element width/height) */
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragPreview, setDragPreview] = useState<{ elementId: string; x: number; y: number } | null>(null);
  const dragPreviewRef = useRef<{ elementId: string; x: number; y: number } | null>(null);
  // 输入/输出端点拖线 (per WBS §23.35 + 多端口低代码流: 记录源节点/端口/方向与 SVG 视图坐标)
  type PortDragState = {
    fromElementId: string;
    fromPortId: string;
    fromSide: "input" | "output";
    svgX: number;
    svgY: number;
  };
  const [portDrag, setPortDrag] = useState<PortDragState | null>(null);
  const portDragRef = useRef<PortDragState | null>(null);
  const [hoveredElementId, setHoveredElementId] = useState<string | null>(null);
  const [hoveredPortKey, setHoveredPortKey] = useState<string | null>(null);
  const dragState = useRef<{ type: "pan" | "element" | null; startX: number; startY: number; elX: number; elY: number; elId: string | null; expectedVersion: number }>({
    type: null, startX: 0, startY: 0, elX: 0, elY: 0, elId: null, expectedVersion: 0,
  });

  const worktrees = useStore((s) => s.worktrees);
  const agentSessions = useStore((s) => s.agentSessions);
  const automationRules = useStore((s) => s.automationRules);
  const feedbacks = useStore((s) => s.feedbacks);
  // per 2026-11-13 联动修复: workItems 走 selector 订阅 (此前 getState() 渲染路径读,
  // kanban 拖卡后 canvas 卡片内容不刷新 — 联动断点)
  const storeWorkItems = useStore((s) => s.workItems);
  const moveCanvasElement = useStore((s) => s.moveCanvasElement);
  const deleteCanvasElement = useStore((s) => s.deleteCanvasElement);
  const addCanvasConnector = useStore((s) => s.addCanvasConnector);
  const deleteCanvasConnector = useStore((s) => s.deleteCanvasConnector);
  const addCanvasElement = useStore((s) => s.addCanvasElement);
  const replaceCanvasElements = useStore((s) => s.replaceCanvasElements);
  const availableWorkItems = groupWorkItems ?? storeWorkItems;
  const availableWorktrees = groupWorktrees ?? worktrees;
  const collabLeases = useCollaborationCoordinator((s) => s.humanLeases);
  const collabConflicts = useCollaborationCoordinator((s) => s.conflicts);
  const canvasResourceKey = `canvas:${canvas.id}`;
  const canvasLeaseCount = collabLeases.filter((l) => l.resourceKey === canvasResourceKey).length;
  const canvasUnreadConflicts = collabConflicts.filter(
    (c) => c.resourceKey === canvasResourceKey && c.status === "unread",
  ).length;

  // 容器尺寸变化 (窗口缩放 / 节点库或检查器展开收起) 时重算 HTML 编辑浮层投影
  useEffect(() => {
    const svg = svgRef.current;
    const bump = () => setContainerResizeTick((v) => v + 1);
    window.addEventListener("resize", bump);
    let observer: ResizeObserver | null = null;
    if (svg && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(bump);
      observer.observe(svg);
    }
    return () => {
      window.removeEventListener("resize", bump);
      observer?.disconnect();
    };
  }, []);

  const canInlineEdit = !readOnly && (Boolean(onUpdateElementContent) || isLocalStoreMode);

  const openInlineEdit = useCallback((id: string, initialText: string) => {
    editClosedRef.current = false;
    setEditingId(id);
    setEditingText(initialText);
  }, []);

  const commitInlineEdit = useCallback(() => {
    if (!editingId || editClosedRef.current) return;
    editClosedRef.current = true;
    const el = elements.find((x) => x.id === editingId);
    if (el && !readOnly) {
      if (onUpdateElementContent) {
        onUpdateElementContent(editingId, { text: editingText });
      } else if (isLocalStoreMode) {
        useStore.getState().replaceCanvasElementContent?.(editingId, { text: editingText });
      }
    }
    setEditingId(null);
  }, [editingId, editingText, elements, isLocalStoreMode, onUpdateElementContent, readOnly]);

  // 主 SVG 的 rect (坐标换算统一从这里取)
  const svgRect = useCallback((): RectLike | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    return svg.getBoundingClientRect();
  }, []);

  /** 客户端像素 → SVG viewBox 坐标 (port 拖线预览与连线共用同一 SVG 空间; 0x0 退化 rect 时安全回落) */
  const svgCoordFromClient = useCallback((e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const rect = svgRect();
    if (!rect) return null;
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    return clientToSvg(e, rect, CANVAS_VIEWBOX);
  }, [svgRect]);

  // =====================================================================
  // 输入/输出端点 (per WBS §23.35 + N23.1 多端口低代码流)
  // =====================================================================
  const getElementPorts = useCallback((el: CanvasElementView) => {
    if (el.kind === "automation_node") {
      const meta = getFlowNodeMeta(el.content.flow_kind);
      return { inputs: meta.inputs, outputs: meta.outputs };
    }
    return {
      inputs: [{ id: "input", label: "In", color: "var(--cel-cyan, var(--color-primary))" }],
      outputs: [{ id: "output", label: "Out", color: "var(--cel-cyan, var(--color-primary))" }],
    };
  }, []);

  /** 端点世界坐标: input=左侧, output=右侧 (多端点纵向均分) */
  const portWorldPos = useCallback((el: CanvasElementView, side: "input" | "output", index = 0, count = 1) => {
    const yFraction = count <= 1 ? 0.5 : (index + 1) / (count + 1);
    return {
      x: side === "input" ? el.x : el.x + el.width,
      y: el.y + el.height * yFraction,
    };
  }, []);

  /** 按节点与端口 ID 解析精确世界坐标 (拖线起点 / 连线端点 / 端口渲染共用单一真源) */
  const resolvePortWorldPos = useCallback((el: CanvasElementView, side: "input" | "output", portId?: string) => {
    const { inputs, outputs } = getElementPorts(el);
    const list = side === "input" ? inputs : outputs;
    if (list.length === 0) {
      return portWorldPos(el, side);
    }
    const idx = portId ? list.findIndex((p) => p.id === portId) : 0;
    return portWorldPos(el, side, idx >= 0 ? idx : 0, list.length);
  }, [getElementPorts, portWorldPos]);

  /** 连接线端点坐标: 按 from_port/to_port 精确吸附对应多端口位置, 无端口字段回落中心点 (兼容旧数据) */
  const connectorEndpoints = useCallback((c: CanvasConnectorView, from: CanvasElementView, to: CanvasElementView) => {
    const fromPorts = getElementPorts(from);
    const toPorts = getElementPorts(to);

    let fromPt: { x: number; y: number };
    if (c.from_port) {
      const outIdx = fromPorts.outputs.findIndex((p) => p.id === c.from_port);
      const inIdx = fromPorts.inputs.findIndex((p) => p.id === c.from_port);
      if (outIdx >= 0) fromPt = portWorldPos(from, "output", outIdx, fromPorts.outputs.length);
      else if (inIdx >= 0) fromPt = portWorldPos(from, "input", inIdx, fromPorts.inputs.length);
      else if (c.from_port === "input") fromPt = portWorldPos(from, "input");
      else fromPt = portWorldPos(from, "output");
    } else {
      fromPt = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    }

    let toPt: { x: number; y: number };
    if (c.to_port) {
      const inIdx = toPorts.inputs.findIndex((p) => p.id === c.to_port);
      const outIdx = toPorts.outputs.findIndex((p) => p.id === c.to_port);
      if (inIdx >= 0) toPt = portWorldPos(to, "input", inIdx, toPorts.inputs.length);
      else if (outIdx >= 0) toPt = portWorldPos(to, "output", outIdx, toPorts.outputs.length);
      else if (c.to_port === "output") toPt = portWorldPos(to, "output");
      else toPt = portWorldPos(to, "input");
    } else {
      toPt = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    }

    return { fx: fromPt.x, fy: fromPt.y, tx: toPt.x, ty: toPt.y };
  }, [getElementPorts, portWorldPos]);

  /** 端点拖线开始 (支持从输出端正向拖线，也支持从输入端反向拖线) */
  const startPortDrag = useCallback((
    fromElementId: string,
    fromPortId: string,
    fromSide: "input" | "output",
    e: React.MouseEvent,
  ) => {
    if (readOnly || tool === "pan" || spacePanning) return;
    e.stopPropagation();
    e.preventDefault();
    const svgPt = svgCoordFromClient(e);
    if (!svgPt) return;
    const state: PortDragState = {
      fromElementId,
      fromPortId,
      fromSide,
      svgX: svgPt.x,
      svgY: svgPt.y,
    };
    portDragRef.current = state;
    setPortDrag(state);
  }, [readOnly, spacePanning, svgCoordFromClient, tool]);

  /** 端点拖线结束 (落到兼容端口时创建连接，并保留精确 from_port / to_port 且去重) */
  const finishPortDrag = useCallback((
    targetElementId: string,
    targetPortId: string,
    targetSide: "input" | "output",
    e: React.MouseEvent,
  ) => {
    const drag = portDragRef.current;
    portDragRef.current = null;
    setPortDrag(null);
    setHoveredPortKey(null);
    if (!drag) return;
    e.stopPropagation();
    e.preventDefault();
    if (readOnly || disableLocalConnectorWrite || drag.fromElementId === targetElementId || drag.fromSide === targetSide) {
      return;
    }

    const fromElementId = drag.fromSide === "output" ? drag.fromElementId : targetElementId;
    const fromPort = drag.fromSide === "output" ? drag.fromPortId : targetPortId;
    const toElementId = drag.fromSide === "output" ? targetElementId : drag.fromElementId;
    const toPort = drag.fromSide === "output" ? targetPortId : drag.fromPortId;

    const duplicate = connectors.some(
      (c) =>
        c.from_element_id === fromElementId &&
        c.to_element_id === toElementId &&
        (c.from_port ?? "output") === fromPort &&
        (c.to_port ?? "input") === toPort,
    );
    if (duplicate) return;

    const sourceEl = elements.find((el) => el.id === fromElementId);
    const sourcePortSpec = sourceEl
      ? getElementPorts(sourceEl).outputs.find((p) => p.id === fromPort)
      : undefined;

    addCanvasConnector({
      id: `cn-${globalThis.crypto.randomUUID()}`,
      canvas_id: canvas.id,
      kind: "dependency",
      from_element_id: fromElementId,
      to_element_id: toElementId,
      from_port: fromPort,
      to_port: toPort,
      routing: "curved",
      arrow_start: false,
      arrow_end: true,
      color: sourcePortSpec?.color ?? "var(--cel-cyan, var(--color-primary))",
      width: 2,
    });
  }, [addCanvasConnector, canvas.id, connectors, disableLocalConnectorWrite, elements, getElementPorts, readOnly]);

  /** 拖线释放到目标节点主体时自动吸附最近的兼容端口 (降低精确命中圆点门槛) */
  const finishPortDragOnElement = useCallback((el: CanvasElementView, e: React.MouseEvent) => {
    const drag = portDragRef.current;
    if (!drag || drag.fromElementId === el.id) return;
    const targetSide: "input" | "output" = drag.fromSide === "output" ? "input" : "output";
    const { inputs, outputs } = getElementPorts(el);
    const candidates = targetSide === "input" ? inputs : outputs;
    if (candidates.length === 0) {
      portDragRef.current = null;
      setPortDrag(null);
      setHoveredPortKey(null);
      e.stopPropagation();
      return;
    }
    const rect = svgRect();
    const worldPt =
      rect && rect.width > 0 && rect.height > 0
        ? clientToWorld(e, rect, CANVAS_VIEWBOX, viewport)
        : null;
    let chosen = candidates[0];
    if (worldPt && candidates.length > 1) {
      let bestDist = Infinity;
      candidates.forEach((port, idx) => {
        const pos = portWorldPos(el, targetSide, idx, candidates.length);
        const dist = Math.abs(pos.y - worldPt.y);
        if (dist < bestDist) {
          bestDist = dist;
          chosen = port;
        }
      });
    }
    finishPortDrag(el.id, chosen.id, targetSide, e);
  }, [finishPortDrag, getElementPorts, portWorldPos, svgRect, viewport]);

  /** 取消拖线 (SVG 空白处 mouseup) */
  const cancelPortDrag = useCallback(() => {
    portDragRef.current = null;
    setPortDrag(null);
    setHoveredPortKey(null);
  }, []);

  useEffect(() => {
    onSelectionChange?.(selected);
  }, [onSelectionChange, selected]);

  // 世界坐标 → SVG user 坐标 (渲染用; 单一真源 worldToSvg)
  const worldToScreen = useCallback((wx: number, wy: number) => worldToSvg(wx, wy, viewport), [viewport]);

  const updateViewport = useCallback((nextViewport: CanvasViewport) => {
    setViewport(nextViewport);
    onViewportChange?.(nextViewport);
  }, [onViewportChange]);

  // 自动滚动到高亮 element
  useEffect(() => {
    if (!highlightElementId) return;
    const el = elements.find((e) => e.id === highlightElementId);
    if (!el) return;
    // 计算 fit to element (中心对齐视口)
    const targetX = el.x + el.width / 2;
    const targetY = el.y + el.height / 2;
    setViewport({ x: targetX - CANVAS_VIEWBOX.width / viewport.zoom / 2, y: targetY - CANVAS_VIEWBOX.height / viewport.zoom / 2, zoom: viewport.zoom });
  }, [highlightElementId]);  // eslint-disable-line react-hooks/exhaustive-deps

  // pan / drag 处理
  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && tool === "pan") || e.shiftKey || spacePanning) {
      // 中键 / pan 工具 / shift = pan viewport
      dragState.current = { type: "pan", startX: e.clientX, startY: e.clientY, elX: viewport.x, elY: viewport.y, elId: null, expectedVersion: 0 };
    } else if (e.button === 0 && tool === "brush" && !readOnly) {
      // 自由画笔 (per 2026-10-01 OOB 恢复丢失的画笔功能)
      // - mousedown 在 SVG 任意位置启动 (不限于空白区, 笔画重叠允许)
      // - 在 SVG 坐标系内取点 (因为 path_data 相对 element bbox)
      const svgPt = svgPointFromClient(e);
      if (!svgPt) return;
      setDrawingPath({ points: [svgPt], minX: svgPt.x, minY: svgPt.y, maxX: svgPt.x, maxY: svgPt.y });
    } else if (e.button === 0 && tool === "line" && !readOnly) {
      // 直线/箭头工具 (per WBS-BACKEND-SUPPORT-001 W3.1): mousedown 记起点
      const svgPt = svgPointFromClient(e);
      if (!svgPt) return;
      setLineStart(svgPt);
    } else if (e.button === 0 && tool === "comment" && !readOnly && onCreateElement) {
      // 注释工具 (per W3.1): 点击空白区创建注释便签
      void createElementAt(e, "sticky_note", 160, 96, { text: "💬 注释", is_comment: true });
    }
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const ds = dragState.current;
    if (ds.type === "pan") {
      // pan 位移: 客户端像素 → 世界位移 (单一真源 clientDeltaToWorld)
      const rect = svgRect();
      if (!rect) return;
      const d = clientDeltaToWorld(e.clientX - ds.startX, e.clientY - ds.startY, rect, CANVAS_VIEWBOX, viewport);
      updateViewport({ ...viewport, x: ds.elX - d.x, y: ds.elY - d.y });
    } else if (portDragRef.current) {
      // 端口拖线预览跟随鼠标 (使用 SVG viewBox 坐标, 与起点 worldToScreen 同坐标系)
      const svgPt = svgCoordFromClient(e);
      if (!svgPt) return;
      const state: PortDragState = {
        ...portDragRef.current,
        svgX: svgPt.x,
        svgY: svgPt.y,
      };
      portDragRef.current = state;
      setPortDrag(state);
    } else if (ds.type === "element" && ds.elId && (!readOnly || onElementPositionChange)) {
      // 物件拖拽 delta: 与绘制/新建同一换算比例 (单一真源)
      const rect = svgRect();
      if (!rect) return;
      const d = clientDeltaToWorld(e.clientX - ds.startX, e.clientY - ds.startY, rect, CANVAS_VIEWBOX, viewport);
      const nextX = ds.elX + d.x;
      const nextY = ds.elY + d.y;
      if (onElementPositionChange) {
        const preview = { elementId: ds.elId, x: nextX, y: nextY };
        dragPreviewRef.current = preview;
        setDragPreview(preview);
      }
      else moveCanvasElement(ds.elId, nextX, nextY);
    } else if (drawingPath) {
      // 自由画笔 (per 2026-10-01 OOB 恢复丢失的画笔功能)
      // - 累计路径点 (按距离阈值采样, 避免冗余点)
      // - 更新包围盒
      const svgPt = svgPointFromClient(e);
      if (!svgPt) return;
      const lastPt = drawingPath.points[drawingPath.points.length - 1];
      const dist = Math.hypot(svgPt.x - lastPt.x, svgPt.y - lastPt.y);
      if (dist < 1.5) return; // 过滤掉抖动冗余点
      setDrawingPath({
        points: [...drawingPath.points, svgPt],
        minX: Math.min(drawingPath.minX, svgPt.x),
        minY: Math.min(drawingPath.minY, svgPt.y),
        maxX: Math.max(drawingPath.maxX, svgPt.x),
        maxY: Math.max(drawingPath.maxY, svgPt.y),
      });
    }
  };

  const onMouseUp = (e: React.MouseEvent) => {
    const ds = dragState.current;
    dragState.current = { type: null, startX: 0, startY: 0, elX: 0, elY: 0, elId: null, expectedVersion: 0 };
    const preview = dragPreviewRef.current;
    dragPreviewRef.current = null;
    cancelPortDrag();
    if (ds.type === "element" && ds.elId && ds.expectedVersion > 0 && onElementPositionChange && preview?.elementId === ds.elId) {
      const position = { elementId: ds.elId, x: preview.x, y: preview.y, expectedVersion: ds.expectedVersion };
      if (position.x !== ds.elX || position.y !== ds.elY) {
        void onElementPositionChange(position).catch(() => undefined).finally(() => setDragPreview(null));
        return;
      }
    }
    // 自由画笔 (per 2026-10-01 OOB) - mouseup 提交当前 path 为 element
    if (drawingPath) {
      void createPathElement(drawingPath);
      // 不切回 select tool (用户连续画); 仅 setDrawingPath 在 createPathElement finally 里清空
      return;
    }
    // 直线工具 (per W3.1): mouseup 提交直线元素 (path element, 两点)
    if (lineStart) {
      const end = svgPointFromClient(e);
      setLineStart(null);
      if (end && onCreateElement && !readOnly && !createPending) {
        const dist = Math.hypot(end.x - lineStart.x, end.y - lineStart.y);
        if (dist > 4) {
          void createPathElement({
            points: [lineStart, end],
            minX: Math.min(lineStart.x, end.x),
            minY: Math.min(lineStart.y, end.y),
            maxX: Math.max(lineStart.x, end.x),
            maxY: Math.max(lineStart.y, end.y),
          });
        }
      }
      return;
    }
    setDragPreview(null);
  };

  // 滚轮 zoom (以光标为锚点, 换算走单一真源)
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.1, Math.min(4, viewport.zoom * delta));
    const rect = svgRect();
    if (!rect) return;
    // 光标处 SVG user 坐标与对应世界坐标
    const svgPt = clientToSvg(e, rect, CANVAS_VIEWBOX);
    const worldPt = svgToWorld(svgPt, viewport);
    // 保持光标下的世界点不动: viewport.x = world - svg / newZoom
    updateViewport({ x: worldPt.x - svgPt.x / newZoom, y: worldPt.y - svgPt.y / newZoom, zoom: newZoom });
  };

  const onElementMouseDown = (e: React.MouseEvent, el: CanvasElementView) => {
    if (tool === "pan" || spacePanning) return;
    // 创建类工具 (文字/便签/图形/画笔/直线/注释) 下不抢占元素拖拽，让事件落到画布在点击处精准创建
    if (
      tool === "text" ||
      tool === "sticky" ||
      tool === "shape" ||
      tool === "brush" ||
      tool === "line" ||
      tool === "comment"
    ) {
      return;
    }
    e.stopPropagation();
    // 橡皮擦: 划过/点击元素即删除 (per WBS-BACKEND-SUPPORT-001 W3.1, Miro eraser 语义)
    if (tool === "eraser" && !readOnly) {
      if (onCreateElement === undefined) pushUndoSnapshot();
      if (onDeleteElements) void onDeleteElements([el.id]).catch(() => undefined);
      else deleteCanvasElement(el.id);
      return;
    }
    if (e.shiftKey) {
      setSelected((current) => current.includes(el.id)
        ? current.filter((selectedId) => selectedId !== el.id)
        : [...current, el.id]);
      return;
    }
    setSelected([el.id]);
    dragPreviewRef.current = null;
    setDragPreview(null);
    if (!el.locked && (!readOnly || onElementPositionChange)) {
      dragState.current = {
        type: "element",
        startX: e.clientX,
        startY: e.clientY,
        elX: el.x,
        elY: el.y,
        elId: el.id,
        expectedVersion: el.version ?? 0,
      };
    }
  };

  const deleteSelection = async () => {
    if (selected.length === 0) return;
    try {
      if (onCreateElement === undefined) pushUndoSnapshot();
      if (onDeleteElements) await onDeleteElements(selected);
      else selected.forEach((id) => deleteCanvasElement(id));
      setSelected([]);
    } catch {
      // The owning Group page reports the API failure and keeps this selection available for retry.
    }
  };

  // 键盘快捷键 (per WBS-BACKEND-SUPPORT-001 W3.3, Miro 风格)
  // V=select H=pan P=brush S=shape T=text N=sticky L=line E=eraser C=comment Delete=删除
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (editingId) return;
      // Space 按住 = 临时平移 (Miro/FigJam 标准)
      if (ev.code === "Space" && !ev.repeat) {
        setSpacePanning(true);
        return;
      }
      if (ev.ctrlKey || ev.metaKey) {
        // 撤销/重做 (store 模式)
        if (ev.key.toLowerCase() === "z" && onCreateElement === undefined && !readOnly) {
          ev.preventDefault();
          if (ev.shiftKey) {
            const redoEls = redoStackRef.current.pop();
            if (redoEls) {
              undoStackRef.current = [...undoStackRef.current, elements];
              useStore.getState().replaceCanvasElements(redoEls);
            }
          } else {
            const prevEls = undoStackRef.current.pop();
            if (prevEls) {
              redoStackRef.current = [...redoStackRef.current, elements];
              useStore.getState().replaceCanvasElements(prevEls);
            }
          }
        }
        return;
      }
      switch (ev.key.toLowerCase()) {
        // Shift+1 适应全部 / Shift+2 适应选中 (Miro 标准)
        case "!": {
          if (ev.shiftKey) {
            updateViewport({ x: minX - 40, y: minY - 40, zoom: Math.min(CANVAS_VIEWBOX.width / (maxX - minX + 80), CANVAS_VIEWBOX.height / (maxY - minY + 80), 1) });
          }
          break;
        }
        case "@": {
          if (ev.shiftKey && selected.length > 0) {
            const selEls = elements.filter((el) => selected.includes(el.id));
            if (selEls.length > 0) {
              const sx = Math.min(...selEls.map((e) => e.x));
              const sy = Math.min(...selEls.map((e) => e.y));
              const ex = Math.max(...selEls.map((e) => e.x + e.width));
              const ey = Math.max(...selEls.map((e) => e.y + e.height));
              updateViewport({ x: sx - 40, y: sy - 40, zoom: Math.min(CANVAS_VIEWBOX.width / (ex - sx + 80), CANVAS_VIEWBOX.height / (ey - sy + 80), 1.5) });
            }
          }
          break;
        }
        case "v": setTool("select"); break;
        case "h": setTool("pan"); break;
        case "p": setTool("brush"); break;
        case "s": setTool("shape"); break;
        case "t": setTool("text"); break;
        case "n": setTool("sticky"); break;
        case "l": setTool("line"); break;
        case "e": setTool("eraser"); break;
        case "c": setTool("comment"); break;
        case "delete":
        case "backspace":
          if (selected.length > 0) void deleteSelection();
          break;
        case "escape":
          setSelected([]);
          setEditingId(null);
          setLineStart(null);
          break;
        default: break;
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.code === "Space") setSpacePanning(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, editingId, readOnly, tool]);

  const onElementDoubleClick = (el: CanvasElementView) => {
    // 双击编辑 text/sticky/shape/automation_node (per WBS-BACKEND-SUPPORT-001 W3.4)
    if (
      canInlineEdit &&
      (el.kind === "text" ||
        el.kind === "sticky_note" ||
        el.kind === "shape" ||
        (el.kind === "automation_node" && !el.content.automation_id)) &&
      !el.locked
    ) {
      openInlineEdit(el.id, el.content.text ?? "");
      return;
    }
    const workItemId = el.entity_ref
      ? el.entity_ref.ref_type === "work_item" ? el.entity_ref.ref_id : undefined
      : el.content.work_item_id;
    if (workItemId && onOpenWorkItem) {
      onOpenWorkItem(workItemId, el.entity_ref?.worktree_id);
      return;
    }

    // 联动 2:work_item_card / worktree_node / agent_cursor / automation_node → 跳真实详情路由
    const ref = el.entity_ref
      ? el.entity_ref.ref_id
      : el.content.work_item_id || el.content.worktree_id || el.content.agent_session_id || el.content.automation_id;
    const kind = el.entity_ref?.ref_type === "work_item" ? "work-item"
      : el.entity_ref?.ref_type === "worktree" ? "worktree"
      : el.entity_ref?.ref_type === "agent_session" ? "agent"
      : el.entity_ref?.ref_type === "automation" ? "automation"
      : el.entity_ref ? null
      : el.content.work_item_id ? "work-item"
      : el.content.worktree_id ? "worktree"
      : el.content.agent_session_id ? "agent"
      : el.content.automation_id ? "automation"
      : null;
    if (ref && kind) {
      const encoded = encodeURIComponent(ref);
      const targetHref =
        kind === "work-item"
          ? `/work-item/${encoded}`
          : kind === "worktree"
            ? `/worktree/${encoded}/group`
            : kind === "agent"
              ? `/agents?selected=${encoded}`
              : `/automation?selected=${encoded}`;
      window.location.href = targetHref;
    }
  };

  /**
   * SVG client coords -> 世界坐标 (单一真源 clientToWorld, 含 viewBox 比例 + letterbox)
   * - 修复「画笔/鼠标偏离」根因: 旧公式缺 viewBox↔rect 比例与 meet letterbox 偏移
   * - 不依赖 onMouseDown only target=svg (也适用于 element 上的事件)
   * - 不调用 React.hooks (helper function)
   */
  const svgPointFromClient = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const rect = svgRect();
    if (!rect) return null;
    return clientToWorld(e, rect, CANVAS_VIEWBOX, viewport);
  };

  const displayElements = dragPreview
    ? elements.map((element) => element.id === dragPreview.elementId ? { ...element, x: dragPreview.x, y: dragPreview.y } : element)
    : elements;

  /**
   * 新增元素 (per 2026-10-01 OOB: 恢复丢失的画笔/创建功能)
   * - sticky_note / text / shape 工具在 SVG 空白区点击时触发
   * - worktree canvas 走 onCreateElement (group page 接到 groupApi.createCanvasElement)
   * - 本地 store canvas (preview mode) 走 addCanvasElement 直接入 store
   * - frame-select mode 已确定目标 frame 后创建
   */
  const createElementAtWorld = async (
    world: { x: number; y: number },
    kind: "sticky_note" | "text" | "shape",
    width: number,
    height: number,
    content: CanvasElement["content"] = {},
  ) => {
    if (readOnly || (!onCreateElement && !isLocalStoreMode) || createPending) return;
    pushUndoSnapshot();
    setCreateError(null);
    setCreatePending(true);
    // 文字左对齐: 水平直接锚定点击处 world.x, 垂直对齐首行中心 (避免 -width/2 导致文字左跳 100px 错位)
    const x = kind === "text" ? Math.round(world.x) : Math.round(world.x - width / 2);
    const y = kind === "text" ? Math.round(world.y - 12) : Math.round(world.y - height / 2);
    try {
      let createdId: string | undefined;
      if (onCreateElement) {
        const result = await onCreateElement({
          kind,
          x,
          y,
          width,
          height,
          z_index: elements.length + 1,
          content,
        });
        createdId = result?.id;
      } else {
        const now = new Date().toISOString();
        createdId = `el-${globalThis.crypto.randomUUID()}`;
        addCanvasElement({
          id: createdId,
          canvas_id: canvas.id,
          kind,
          x,
          y,
          width,
          height,
          rotation: 0,
          z_index: elements.length + 1,
          content,
          locked: false,
          hidden: false,
          created_by: "usr-001",
          created_at: now,
          updated_at: now,
        });
      }
      // 切回 select tool, 选中新建元素; 文字元素立即进入行内编辑
      if (createdId) {
        setSelected([createdId]);
        if (kind === "text" && canInlineEdit) {
          openInlineEdit(createdId, content.text ?? "");
        }
      }
      setTool("select");
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create element");
    } finally {
      setCreatePending(false);
    }
  };

  /** client 事件 → 世界坐标后创建 (坐标换算走 svgPointFromClient = clientToWorld) */
  const createElementAt = (
    e: React.MouseEvent,
    kind: "sticky_note" | "text" | "shape",
    width: number,
    height: number,
    content: CanvasElement["content"] = {},
  ) => {
    const world = svgPointFromClient(e);
    if (!world) return;
    return createElementAtWorld(world, kind, width, height, content);
  };

  /**
   * 自由画笔创建 (per 2026-10-01 OOB 恢复丢失的画笔功能)
   * - 鼠标按下记录起点, 拖动累积 path points, 抬起 → 创建 element
   * - path_data 用 SVG d 属性 (M x0 y0 L x1 y1 ...); 坐标相对 element bbox 起点
   * - bbox 留 4px padding (避免 stroke 半截)
   */
  const createPathElement = async (path: NonNullable<typeof drawingPath>) => {
    if (readOnly || !onCreateElement || createPending) return;
    pushUndoSnapshot();
    if (path.points.length < 2) {
      // 误触 (单击未拖), 丢弃
      setDrawingPath(null);
      return;
    }
    const PAD = Math.max(2, brushSize);
    const x = path.minX - PAD;
    const y = path.minY - PAD;
    const width = Math.max(2, path.maxX - path.minX + PAD * 2);
    const height = Math.max(2, path.maxY - path.minY + PAD * 2);
    const pathData =
      "M " + path.points.map((p) => `${(p.x - x).toFixed(1)} ${(p.y - y).toFixed(1)}`).join(" L ");
    setCreateError(null);
    setCreatePending(true);
    try {
      const result = await onCreateElement({
        kind: "path",
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(width),
        height: Math.round(height),
        z_index: elements.length + 1,
        content: {
          path_data: pathData,
          brush_size: brushSize,
          brush_color: brushColor,
        },
      });
      if (result?.id) setSelected([result.id]);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to save brush stroke");
    } finally {
      setDrawingPath(null);
      setCreatePending(false);
    }
  };

  // =====================================================================
  // 右键菜单 (per canvas-ux 任务 §D: Miro 式情景菜单)
  // 复用现有 store action / props 回调, 不新造数据; readOnly 时写动作 disabled。
  // =====================================================================

  /** 删除物件集合 (复用 onDeleteElements 或 deleteCanvasElement, 语义与工具栏一致) */
  const deleteByIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    if (onCreateElement === undefined) pushUndoSnapshot();
    if (onDeleteElements) void onDeleteElements(ids).catch(() => undefined);
    else ids.forEach((id) => deleteCanvasElement(id));
    setSelected([]);
  }, [onCreateElement, onDeleteElements, deleteCanvasElement, pushUndoSnapshot]);

  /** 复制物件: store 模式 addCanvasElement / 回调模式 onCreateElement (同形状偏移 +24) */
  const duplicateElement = useCallback((el: CanvasElementView) => {
    const nextZ = elements.length + 1;
    if (onCreateElement === undefined) {
      pushUndoSnapshot();
      const now = new Date().toISOString();
      addCanvasElement({
        ...el,
        id: `el-${globalThis.crypto.randomUUID()}`,
        x: el.x + 24,
        y: el.y + 24,
        z_index: nextZ,
        created_by: (el as CanvasElement & { created_by?: string }).created_by ?? "usr-001",
        created_at: now,
        updated_at: now,
      } as CanvasElement);
    } else {
      void onCreateElement({
        kind: el.kind,
        x: el.x + 24,
        y: el.y + 24,
        width: el.width,
        height: el.height,
        z_index: nextZ,
        content: el.content,
      }).catch(() => undefined);
    }
  }, [elements.length, onCreateElement, addCanvasElement, pushUndoSnapshot]);

  /** z_index 调整 (store 模式, 复用 replaceCanvasElements) */
  const setZIndex = useCallback((id: string, z: number) => {
    if (!isLocalStoreMode) return;
    replaceCanvasElements(elements.map((el) => (el.id === id ? { ...el, z_index: z } : el)));
  }, [isLocalStoreMode, elements, replaceCanvasElements]);

  const bringToFront = useCallback((id: string) => {
    const maxZ = elements.reduce((m, e) => Math.max(m, e.z_index), 0);
    pushUndoSnapshot();
    setZIndex(id, maxZ + 1);
  }, [elements, pushUndoSnapshot, setZIndex]);

  const sendToBack = useCallback((id: string) => {
    const minZ = elements.reduce((m, e) => Math.min(m, e.z_index), 0);
    pushUndoSnapshot();
    setZIndex(id, minZ - 1);
  }, [elements, pushUndoSnapshot, setZIndex]);

  const bringSelectionToFront = useCallback((ids: string[]) => {
    if (!isLocalStoreMode) return;
    let maxZ = elements.reduce((m, e) => Math.max(m, e.z_index), 0);
    pushUndoSnapshot();
    replaceCanvasElements(elements.map((el) => (ids.includes(el.id) ? { ...el, z_index: ++maxZ } : el)));
  }, [isLocalStoreMode, elements, pushUndoSnapshot, replaceCanvasElements]);

  /** 此处缩放重置: 光标下的世界点保持不动, zoom → 1 */
  const resetZoomAt = useCallback((client: { clientX: number; clientY: number }) => {
    const rect = svgRect();
    if (!rect) return;
    const svgPt = clientToSvg(client, rect, CANVAS_VIEWBOX);
    const worldPt = svgToWorld(svgPt, viewport);
    updateViewport({ x: worldPt.x - svgPt.x, y: worldPt.y - svgPt.y, zoom: 1 });
  }, [svgRect, viewport, updateViewport]);

  /** 单物件 / 多选 情景菜单 */
  const openElementMenu = useCallback((e: React.MouseEvent, el: CanvasElementView) => {
    e.preventDefault();
    e.stopPropagation();
    const storeMode = isLocalStoreMode;
    const isMulti = selected.length > 1 && selected.includes(el.id);
    if (!isMulti) setSelected([el.id]);

    if (isMulti) {
      const selEls = elements.filter((x) => selected.includes(x.id));
      const anyLocked = selEls.some((x) => x.locked);
      const items: ContextMenuItem[] = [
        { id: "delete", label: L.deleteSelection, danger: true, disabled: readOnly || anyLocked, onSelect: () => deleteByIds(selected) },
        { id: "bring-to-front", label: L.bringSelectionToFront, disabled: readOnly || !storeMode, onSelect: () => bringSelectionToFront(selected) },
      ];
      openMenu(e, items);
      return;
    }

    const editable = el.kind === "text" || el.kind === "sticky_note";
    const items: ContextMenuItem[] = [
      {
        id: "edit",
        label: L.edit,
        disabled: readOnly || !editable || el.locked,
        onSelect: () => {
          openInlineEdit(el.id, el.content.text ?? "");
        },
      },
      { id: "duplicate", label: L.duplicate, disabled: readOnly || el.locked, onSelect: () => duplicateElement(el) },
      { id: "delete", label: L.delete, danger: true, disabled: readOnly || el.locked, onSelect: () => deleteByIds([el.id]) },
      { id: "sep-layer", label: "", separator: true },
      { id: "bring-to-front", label: L.bringToFront, disabled: readOnly || !storeMode || el.locked, onSelect: () => bringToFront(el.id) },
      { id: "send-to-back", label: L.sendToBack, disabled: readOnly || !storeMode || el.locked, onSelect: () => sendToBack(el.id) },
      { id: "sep-state", label: "", separator: true },
      { id: "toggle-lock", label: el.locked ? L.unlock : L.lock, disabled: readOnly || !storeMode, onSelect: () => toggleLayerLock(el.id) },
      { id: "toggle-visible", label: el.hidden ? L.show : L.hide, disabled: readOnly || !storeMode, onSelect: () => toggleLayerVisible(el.id) },
    ];
    openMenu(e, items);
  }, [L, selected, elements, readOnly, onCreateElement, deleteByIds, duplicateElement, bringToFront, sendToBack, bringSelectionToFront, toggleLayerLock, toggleLayerVisible, openMenu]);

  /** 空白处情景菜单 */
  const openBlankMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const world = svgPointFromClient(e);
    if (!world) return;
    const items: ContextMenuItem[] = [
      // 剪贴板状态尚未接入 → 诚实 disabled + 原因
      { id: "paste", label: L.paste, disabled: true, disabledReason: L.pasteUnavailable },
      { id: "sep-create", label: "", separator: true },
      {
        id: "new-sticky",
        label: L.newSticky,
        disabled: readOnly || (!onCreateElement && !isLocalStoreMode),
        onSelect: () => void createElementAtWorld(world, "sticky_note", 180, 100, { color: STICKY_PALETTE[0], text: "" }),
      },
      {
        id: "new-text",
        label: L.newText,
        disabled: readOnly || (!onCreateElement && !isLocalStoreMode),
        onSelect: () => void createElementAtWorld(world, "text", 200, 60, { text: "" }),
      },
      {
        id: "new-shape",
        label: L.newShape,
        disabled: readOnly || (!onCreateElement && !isLocalStoreMode),
        onSelect: () => void createElementAtWorld(world, "shape", 120, 120, { shape_kind: shapeKind }),
      },
      { id: "sep-view", label: "", separator: true },
      { id: "reset-zoom-here", label: L.resetZoomHere, onSelect: () => resetZoomAt(e) },
    ];
    openMenu(e, items);
  }, [L, readOnly, onCreateElement, shapeKind, resetZoomAt, createElementAtWorld, svgPointFromClient, openMenu]);

  /** 连接线情景菜单: 本地模式支持直接删除连接线，Group 服务端模式诚实 disabled */
  const openConnectorMenu = useCallback((e: React.MouseEvent, connectorId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const canDeleteLocal = isLocalStoreMode && !readOnly && !disableLocalConnectorWrite;
    const items: ContextMenuItem[] = [
      {
        id: "delete-connector",
        label: L.deleteConnector,
        danger: true,
        disabled: !canDeleteLocal,
        disabledReason: canDeleteLocal ? undefined : L.connectorMenuPending,
        onSelect: () => {
          if (canDeleteLocal) deleteCanvasConnector(connectorId);
        },
      },
      { id: "connector-color", label: L.connectorColor, disabled: true, disabledReason: L.connectorMenuPending },
    ];
    openMenu(e, items);
  }, [L, deleteCanvasConnector, disableLocalConnectorWrite, isLocalStoreMode, openMenu, readOnly]);

  // =====================================================================
  // 输入/输出端点渲染 (per WBS §23.35 + N23.1 多端口类型化节点)
  // =====================================================================
  const renderPortHandles = (el: CanvasElementView, w: number, h: number) => {
    const connected = connectors.some((c) => c.from_element_id === el.id || c.to_element_id === el.id);
    const isFlowNode = el.kind === "automation_node";
    const isDropCandidate = Boolean(portDrag && portDrag.fromElementId !== el.id);
    const isDragSource = Boolean(portDrag && portDrag.fromElementId === el.id);
    const visible =
      isFlowNode ||
      selected.includes(el.id) ||
      hoveredElementId === el.id ||
      connected ||
      isDropCandidate ||
      isDragSource;

    const portR = Math.max(4.5, Math.min(8, 5.5 * viewport.zoom));
    const hitR = Math.max(12, 11 * viewport.zoom);
    const { inputs: inputPorts, outputs: outputPorts } = getElementPorts(el);
    const showInputLabels = isFlowNode && (inputPorts.length > 1 || hoveredElementId === el.id || isDropCandidate);
    const showOutputLabels = isFlowNode && (outputPorts.length > 1 || hoveredElementId === el.id || isDropCandidate);

    return (
      <g
        data-testid={`canvas-ports-${el.id}`}
        style={{ opacity: visible ? 1 : 0, pointerEvents: visible ? "auto" : "none" }}
      >
        {inputPorts.map((port, idx) => {
          const cy = inputPorts.length <= 1 ? h / 2 : (h * (idx + 1)) / (inputPorts.length + 1);
          const testId = idx === 0 ? `canvas-port-${el.id}-input` : `canvas-port-${el.id}-${port.id}`;
          const portKey = `${el.id}:in:${port.id}`;
          const isValidTarget = Boolean(portDrag && portDrag.fromElementId !== el.id && portDrag.fromSide === "output");
          const isPortHovered = hoveredPortKey === portKey;
          const r = isValidTarget || isPortHovered ? portR + 1.5 : portR;
          return (
            <g
              key={`in-${port.id}`}
              onMouseEnter={() => setHoveredPortKey(portKey)}
              onMouseLeave={() => setHoveredPortKey((cur) => (cur === portKey ? null : cur))}
            >
              {/* 加大透明命中热区，便于高速拖拽精准吸附 */}
              <circle
                cx={0}
                cy={cy}
                r={hitR}
                fill="transparent"
                style={{ cursor: "crosshair" }}
                onMouseDown={(e) => startPortDrag(el.id, port.id, "input", e)}
                onMouseUp={(e) => finishPortDrag(el.id, port.id, "input", e)}
              />
              {isValidTarget && (
                <circle
                  cx={0}
                  cy={cy}
                  r={r + 3.5}
                  fill={port.color}
                  fillOpacity={isPortHovered ? 0.32 : 0.16}
                  pointerEvents="none"
                />
              )}
              <circle
                data-testid={testId}
                cx={0}
                cy={cy}
                r={r}
                fill={isPortHovered ? port.color : "var(--cel-surface-card, var(--color-surface-2))"}
                stroke={port.color}
                strokeWidth={isValidTarget ? 2 : 1.5}
                style={{ cursor: "crosshair" }}
                onMouseDown={(e) => startPortDrag(el.id, port.id, "input", e)}
                onMouseUp={(e) => finishPortDrag(el.id, port.id, "input", e)}
              >
                <title>{port.label}</title>
              </circle>
              {showInputLabels && (
                <text
                  x={r + 4}
                  y={cy + 3}
                  fontSize={Math.max(7.5, Math.min(10, 8.5 * viewport.zoom))}
                  fill="var(--cel-text-secondary, color-mix(in srgb, var(--color-text) 72%, transparent))"
                  fontFamily="ui-monospace, monospace"
                  pointerEvents="none"
                >
                  {port.label}
                </text>
              )}
            </g>
          );
        })}
        {outputPorts.map((port, idx) => {
          const cy = outputPorts.length <= 1 ? h / 2 : (h * (idx + 1)) / (outputPorts.length + 1);
          const testId = idx === 0 ? `canvas-port-${el.id}-output` : `canvas-port-${el.id}-${port.id}`;
          const portKey = `${el.id}:out:${port.id}`;
          const isValidTarget = Boolean(portDrag && portDrag.fromElementId !== el.id && portDrag.fromSide === "input");
          const isPortHovered = hoveredPortKey === portKey;
          const r = isValidTarget || isPortHovered ? portR + 1.5 : portR;
          return (
            <g
              key={`out-${port.id}`}
              onMouseEnter={() => setHoveredPortKey(portKey)}
              onMouseLeave={() => setHoveredPortKey((cur) => (cur === portKey ? null : cur))}
            >
              <circle
                cx={w}
                cy={cy}
                r={hitR}
                fill="transparent"
                style={{ cursor: "crosshair" }}
                onMouseDown={(e) => startPortDrag(el.id, port.id, "output", e)}
                onMouseUp={(e) => finishPortDrag(el.id, port.id, "output", e)}
              />
              {isValidTarget && (
                <circle
                  cx={w}
                  cy={cy}
                  r={r + 3.5}
                  fill={port.color}
                  fillOpacity={isPortHovered ? 0.32 : 0.16}
                  pointerEvents="none"
                />
              )}
              <circle
                data-testid={testId}
                cx={w}
                cy={cy}
                r={r}
                fill={isPortHovered ? port.color : "var(--cel-surface-card, var(--color-surface-2))"}
                stroke={port.color}
                strokeWidth={isValidTarget ? 2 : 1.5}
                style={{ cursor: "crosshair" }}
                onMouseDown={(e) => startPortDrag(el.id, port.id, "output", e)}
                onMouseUp={(e) => finishPortDrag(el.id, port.id, "output", e)}
              >
                <title>{port.label}</title>
              </circle>
              {showOutputLabels && (
                <text
                  x={w - r - 4}
                  y={cy + 3}
                  textAnchor="end"
                  fontSize={Math.max(7.5, Math.min(10, 8.5 * viewport.zoom))}
                  fill="var(--cel-text-secondary, color-mix(in srgb, var(--color-text) 72%, transparent))"
                  fontFamily="ui-monospace, monospace"
                  pointerEvents="none"
                >
                  {port.label}
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  // render element
  const renderElement = (el: CanvasElementView) => {
    const isHighlighted = el.id === highlightElementId;
    const isSelected = selected.includes(el.id);
    const stroke = isHighlighted ? "var(--cel-cyan, var(--color-primary))" : isSelected ? "var(--cel-cyan, var(--color-primary))" : "var(--cel-ink, var(--color-border))";
    const strokeWidth = isHighlighted || isSelected ? 2 : 1;
    const pos = worldToScreen(el.x, el.y);
    const w = el.width * viewport.zoom;
    const h = el.height * viewport.zoom;

    switch (el.kind) {
      case "path": {
        // 自由画笔 (per 2026-10-01 OOB 恢复丢失的画笔功能)
        // path_data 存世界坐标偏移, 内层按 viewport.zoom 缩放确保任意倍率下零错位
        const pathData = el.content.path_data;
        if (!pathData) return null;
        const bw = el.content.brush_size ?? 4;
        const bc = el.content.brush_color ?? "var(--cel-text-primary, var(--color-text))";
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }}>
            <rect width={w} height={h} fill="transparent" />
            <g transform={`scale(${viewport.zoom})`}>
              <path
                d={pathData}
                stroke={bc}
                strokeWidth={bw}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
            {(isHighlighted || isSelected) && (
              <rect width={w} height={h} fill="none" stroke={stroke} strokeWidth={1} strokeDasharray="4 4" />
            )}
          </g>
        );
      }
      case "sticky_note": {
        const color = el.content.color || STICKY_PALETTE[0];
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }}>
            <rect width={w} height={h} fill={color} stroke={stroke} strokeWidth={strokeWidth} rx={6} />
            {editingId !== el.id && (
              <foreignObject x={6 * viewport.zoom} y={6 * viewport.zoom} width={Math.max(0, w - 12 * viewport.zoom)} height={Math.max(0, h - 12 * viewport.zoom)}>
                <div style={{ fontSize: 11 * viewport.zoom, color: "#111827", lineHeight: 1.35, fontFamily: "system-ui, sans-serif", whiteSpace: "pre-wrap", wordBreak: "break-word", overflow: "hidden" }}>
                  {el.content.text || "双击输入便签内容"}
                </div>
              </foreignObject>
            )}
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "text": {
        const hasText = Boolean(el.content.text && el.content.text.length > 0);
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }}>
            <rect
              width={w}
              height={h}
              fill="transparent"
              stroke={isSelected || isHighlighted ? stroke : (!hasText ? "var(--cel-ink, var(--color-border))" : "transparent")}
              strokeWidth={isSelected || isHighlighted ? 1.5 : 1}
              strokeDasharray={!hasText && !isSelected ? "4 3" : undefined}
              rx={4}
            />
            {editingId !== el.id && (
              <foreignObject width={w} height={h}>
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    boxSizing: "border-box",
                    padding: `${4 * viewport.zoom}px ${6 * viewport.zoom}px`,
                    fontSize: 14 * viewport.zoom,
                    color: hasText
                      ? "var(--cel-text-primary, var(--color-text))"
                      : "var(--cel-text-mute, color-mix(in srgb, var(--color-text) 55%, transparent))",
                    lineHeight: 1.4,
                    fontFamily: "system-ui, sans-serif",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    overflow: "hidden",
                  }}
                >
                  {el.content.text || "双击输入文字"}
                </div>
              </foreignObject>
            )}
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "work_item_card": {
        const workItemId = el.entity_ref
          ? el.entity_ref.ref_type === "work_item" ? el.entity_ref.ref_id : undefined
          : el.content.work_item_id;
        const wi = availableWorkItems.find((w) => w.id === workItemId);
        const cardKey = wi?.key ?? "TASK";
        const cardTitle = wi?.title ?? el.content.text ?? "未关联任务卡";
        const cardStatus = wi?.status ?? "todo";
        const lamp = getTaskStatusLampMeta(cardStatus);
        const lampR = 4 * viewport.zoom;
        const lampCx = 14 * viewport.zoom;
        const lampCy = 13 * viewport.zoom;
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
            <rect width={w} height={h} fill="var(--cel-surface-card, var(--color-surface-2))" stroke={isSelected ? stroke : lamp.color} strokeWidth={isSelected ? 2 : 1.25} rx={8} />
            <rect width={4} height={h} fill={lamp.color} rx={2} />
            {/* Agent-style LED status lamp */}
            {lamp.pulse && (
              <circle cx={lampCx} cy={lampCy} r={lampR * 1.75} fill={lamp.color} opacity={0.28}>
                <animate attributeName="r" values={`${lampR * 1.15};${lampR * 1.9};${lampR * 1.15}`} dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.38;0.1;0.38" dur="1.8s" repeatCount="indefinite" />
              </circle>
            )}
            <circle cx={lampCx} cy={lampCy} r={lampR} fill={lamp.color} stroke="rgba(255,255,255,0.45)" strokeWidth={0.75 * viewport.zoom}>
              <title>{`状态灯：${lamp.label}`}</title>
            </circle>
            <text x={24 * viewport.zoom} y={16 * viewport.zoom} fontSize={10 * viewport.zoom} fill={lamp.color} fontFamily="ui-monospace, monospace" fontWeight={600}>
              {cardKey}
            </text>
            <foreignObject x={12} y={20 * viewport.zoom} width={Math.max(0, w - 20)} height={Math.max(0, h - 42 * viewport.zoom)}>
              <div style={{ fontSize: 11 * viewport.zoom, color: "var(--cel-text-primary, var(--color-text))", lineHeight: 1.3, fontFamily: "system-ui", overflow: "hidden" }}>
                {cardTitle}
              </div>
            </foreignObject>
            <g transform={`translate(12, ${Math.max(4, h - 22 * viewport.zoom)})`}>
              <StatusPill value={cardStatus} size="xs" />
            </g>
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "worktree_node": {
        const worktreeId = el.entity_ref
          ? el.entity_ref.ref_type === "worktree" ? el.entity_ref.ref_id : undefined
          : el.content.worktree_id;
        const wt = availableWorktrees.find((w) => w.id === worktreeId);
        const branchLabel = wt?.branch ?? el.content.branch_name ?? el.content.text ?? "branch";
        const wtSub = wt ? "worktree" : "git branch";
        const wtStatus = wt?.status ?? "active";
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
            <rect width={w} height={h} fill="var(--cel-surface-card, var(--color-surface-2))" stroke={isSelected ? stroke : "#0ea5e9"} strokeWidth={isSelected ? 2 : 1.25} rx={16} />
            <text x={12 * viewport.zoom} y={18 * viewport.zoom} fontSize={9.5 * viewport.zoom} fill="#38bdf8" fontFamily="ui-monospace, monospace">
              ⎇ {wtSub}
            </text>
            <text x={12 * viewport.zoom} y={36 * viewport.zoom} fontSize={11.5 * viewport.zoom} fill="var(--cel-text-primary, var(--color-text))" fontFamily="ui-monospace, monospace" fontWeight={600}>
              {branchLabel.length > 26 ? `${branchLabel.slice(0, 25)}…` : branchLabel}
            </text>
            <g transform={`translate(${Math.max(10, w - 88 * viewport.zoom)}, ${Math.max(6, h - 22 * viewport.zoom)})`}>
              <StatusPill value={wtStatus} size="xs" />
            </g>
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "agent_cursor": {
        const ag = agentSessions.find((a) => a.id === el.content.agent_session_id);
        if (!ag) {
          // Local Runtime Bot / standalone Agent node on unified canvas
          const accent = el.content.color || "#f97316";
          const agentLabel = el.content.text || "Agent 节点";
          const agentSub = el.content.subtitle || "Runtime Bot · 就绪";
          return (
            <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
              <rect width={w} height={h} fill="var(--cel-surface-card, var(--color-surface-2))" stroke={isSelected ? stroke : accent} strokeWidth={isSelected ? 2 : 1.5} rx={10} />
              <circle cx={16 * viewport.zoom} cy={h / 2} r={5 * viewport.zoom} fill="#22c55e" />
              <text x={28 * viewport.zoom} y={24 * viewport.zoom} fontSize={11 * viewport.zoom} fill="var(--cel-text-primary, var(--color-text))" fontFamily="system-ui" fontWeight={600}>
                {agentLabel.length > 22 ? `${agentLabel.slice(0, 21)}…` : agentLabel}
              </text>
              <text x={28 * viewport.zoom} y={42 * viewport.zoom} fontSize={9.5 * viewport.zoom} fill="var(--cel-text-secondary, color-mix(in srgb, var(--color-text) 70%, transparent))" fontFamily="ui-monospace, monospace">
                {agentSub.length > 26 ? `${agentSub.slice(0, 25)}…` : agentSub}
              </text>
              {renderPortHandles(el, w, h)}
            </g>
          );
        }
        // 像素风机器人 (per 2026-09-06 12:34 JST 用户发令)
        // 32x32 内部 pixel grid, 用 SVG <rect> 绘制保证缩放清晰
        // 状态色码: running/active → LED 绿, paused/awaiting → LED 黄, failed/cancelled → LED 红 + 报警底色
        const ledColor =
          ag.status === "failed" || ag.status === "cancelled" ? "#ff4757"
          : ag.status === "paused" || ag.status === "awaiting_feedback" || ag.status === "awaiting_human" || ag.status === "awaiting_tool" ? "#fbbf24"
          : ag.status === "completed" ? "#94a3b8"
          : "#51cf66";
        const bodyColor =
          ag.agent_kind === "claude-sonnet" ? "#a78bfa"
          : ag.agent_kind === "gpt-4o" ? "#10b981"
          : ag.agent_kind === "codex" ? "#22d3ee"
          : "#3b5bdb";
        const bodyDark =
          ag.agent_kind === "claude-sonnet" ? "#7c3aed"
          : ag.agent_kind === "gpt-4o" ? "#047857"
          : ag.agent_kind === "codex" ? "#0e7490"
          : "#1c2e6e";
        const isAlert = ag.status === "failed" || ag.status === "cancelled";
        // 16x16 像素精灵, 占 element 短边的 60% (per 2026-10-01 OOB: 角色外观不能太小)
        const targetSize = Math.floor(Math.min(w, h) * 0.6);
        const cellSize = Math.max(3, Math.floor(targetSize / 16));  // 每 pixel cell 实际渲染大小
        const spriteSize = cellSize * 16;  // sprite 总尺寸 (16 unit grid)
        const gridOriginX = (w - spriteSize) / 2;
        const gridOriginY = (h - spriteSize) / 2;
        // 简化像素精灵 (16x16)
        // 0 = 透明, 1 = outline, 2 = body, 3 = bodyDark, 4 = bodyLight, 5 = LED
        // 造型: 双天线 + 头部-眼带 + 躯干-胸灯 + 腰甲 + 双脚
        const sprite: number[][] = [
          [0,0,0,0,0,1,1,1,1,1,0,0,0,0,0,0],
          [0,0,0,0,1,2,2,1,2,2,1,0,0,0,0,0],
          [0,0,0,0,1,2,5,1,5,2,1,0,0,0,0,0],
          [0,0,0,0,1,2,2,2,2,2,1,0,0,0,0,0],
          [0,0,0,0,1,2,5,5,5,2,1,0,0,0,0,0],
          [0,0,0,0,1,2,5,2,5,2,1,0,0,0,0,0],
          [0,1,1,1,1,2,2,2,2,2,1,1,1,1,0,0],
          [1,2,2,1,2,2,2,2,2,2,2,1,2,2,1,0],
          [1,2,4,1,2,4,4,2,4,4,2,1,4,2,1,0],
          [1,2,2,2,2,2,2,5,2,2,2,2,2,2,1,0],
          [1,2,2,2,2,2,2,2,2,2,2,2,2,2,1,0],
          [1,2,2,2,2,1,2,2,2,1,2,2,2,2,1,0],
          [0,1,2,2,2,1,1,2,1,1,2,2,2,1,0,0],
          [0,1,2,2,1,0,1,2,1,0,1,2,2,1,0,0],
          [0,0,1,1,0,0,1,2,1,0,0,1,1,0,0,0],
          [0,0,1,1,0,0,1,1,1,0,0,1,1,0,0,0],
        ];
        const colorFor = (cell: number): string | null => {
          switch (cell) {
            case 1: return "#0a0e1a";
            case 2: return bodyColor;
            case 3: return bodyDark;
            case 4: return "#748ffc";
            case 5: return ledColor;
            default: return null;
          }
        };
        const spriteRectX = gridOriginX;
        const spriteRectY = gridOriginY;
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
            {isAlert && <rect x={0} y={0} width={w} height={h} fill="#ff475722" rx={6} />}
            {/* 阴影 */}
            <ellipse cx={w / 2} cy={h - 4} rx={w / 2 - 6} ry={3} fill="rgba(0,0,0,0.25)" />
            {/* 像素精灵 */}
            <g transform={`translate(${spriteRectX}, ${spriteRectY}) scale(${cellSize})`} shapeRendering="crispEdges">
              {sprite.map((row, y) =>
                row.map((cell, x) => {
                  const c = colorFor(cell);
                  return c ? <rect key={`px-${x}-${y}`} x={x} y={y} width={1} height={1} fill={c} /> : null;
                }),
              )}
            </g>
            {/* name label */}
            <text x={w / 2} y={h - Math.max(8, cellSize * 2)} textAnchor="middle" fontSize={Math.max(8, cellSize * 1.2)} fill="var(--cel-text-primary, var(--color-text))" fontFamily="ui-monospace, monospace" style={{ paintOrder: "stroke", stroke: "var(--cel-surface-stage, var(--color-surface))", strokeWidth: 2 }}>
              {ag.name}
            </text>
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "automation_node": {
        const au = automationRules.find((a) => a.id === el.content.automation_id);
        const flowKind = el.content.flow_kind ?? (au ? "trigger" : "agent");
        const flowStatus = flowExecutionState?.[el.id] ?? el.content.flow_status ?? "idle";
        const FLOW_COLOR: Record<string, string> = {
          trigger: "#84cc16",
          agent: "#a855f7",
          "if-else": "#f59e0b",
          switch: "#ec4899",
          "for-loop": "#8b5cf6",
          merge: "#0ea5e9",
          code: "#10b981",
          http: "#3b82f6",
          wait: "#94a3b8",
          verify: "#06b6d4",
          ship: "#22c55e",
          "ipa-skill": "#14b8a6",
        };
        const headerColor = el.content.color || FLOW_COLOR[flowKind] || "#a855f7";
        const statusDotColor =
          flowStatus === "passed"
            ? "#22c55e"
            : flowStatus === "failed"
              ? "#ef4444"
              : flowStatus === "running"
                ? "#f59e0b"
                : "#64748b";
        const title = au?.name ?? el.content.text ?? "低代码节点";
        const subtitle = el.content.subtitle ?? flowKind.toUpperCase();
        const headerH = Math.min(22 * viewport.zoom, h * 0.36);
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
            <rect width={w} height={h} fill="var(--cel-surface-card, var(--color-surface-2))" stroke={isSelected ? stroke : headerColor} strokeWidth={isSelected ? 2 : 1.4} rx={8} />
            <rect width={w} height={headerH} fill={headerColor} fillOpacity={0.16} rx={8} />
            <line x1={0} y1={headerH} x2={w} y2={headerH} stroke={headerColor} strokeOpacity={0.35} strokeWidth={1} />
            <circle cx={10 * viewport.zoom} cy={headerH / 2} r={3.5 * viewport.zoom} fill={statusDotColor} />
            <text x={19 * viewport.zoom} y={headerH * 0.68} fontSize={9 * viewport.zoom} fill={headerColor} fontFamily="ui-monospace, monospace" fontWeight={700}>
              {subtitle.length > 22 ? `${subtitle.slice(0, 21)}…` : subtitle}
            </text>
            {editingId !== el.id && (
              <foreignObject x={10} y={headerH + 4} width={Math.max(0, w - 20)} height={Math.max(0, h - headerH - 8)}>
                <div style={{ fontSize: 11 * viewport.zoom, color: "var(--cel-text-primary, var(--color-text))", lineHeight: 1.3, fontFamily: "system-ui, sans-serif", overflow: "hidden", fontWeight: 500 }}>
                  {title}
                </div>
              </foreignObject>
            )}
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "comment_pin": {
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
            <circle cx={w / 2} cy={h / 2} r={Math.min(w, h) / 2} fill="rgba(121, 192, 255, 0.2)" stroke={stroke} strokeWidth={strokeWidth} />
            <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fontSize={10 * viewport.zoom} fill="var(--cel-cyan, var(--color-primary))" fontFamily="ui-monospace, monospace">
              💬
            </text>
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "shape": {
        // Miro 级形状库 (per WBS-BACKEND-SUPPORT-001 W3.1): shape_kind 决定几何 + 文本与端口渲染
        const sk = el.content.shape_kind ?? "rect";
        const shapeStroke = isSelected ? stroke : (el.content.color || stroke);
        const hasTint = Boolean(el.content.color);
        const shapeFill = hasTint ? el.content.color! : "var(--cel-surface-card, var(--color-surface-2))";
        const shapeFillOpacity = hasTint ? 0.14 : 1;
        const renderShape = () => {
          switch (sk) {
            case "circle":
              return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={shapeFill} fillOpacity={shapeFillOpacity} stroke={shapeStroke} strokeWidth={strokeWidth} />;
            case "diamond":
              return <polygon points={`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`} fill={shapeFill} fillOpacity={shapeFillOpacity} stroke={shapeStroke} strokeWidth={strokeWidth} />;
            case "triangle":
              return <polygon points={`${w / 2},0 ${w},${h} 0,${h}`} fill={shapeFill} fillOpacity={shapeFillOpacity} stroke={shapeStroke} strokeWidth={strokeWidth} />;
            case "rounded":
              return <rect width={w} height={h} fill={shapeFill} fillOpacity={shapeFillOpacity} stroke={shapeStroke} strokeWidth={strokeWidth} rx={Math.min(14, Math.min(w, h) * 0.25)} />;
            case "rect":
            default:
              return <rect width={w} height={h} fill={shapeFill} fillOpacity={shapeFillOpacity} stroke={shapeStroke} strokeWidth={strokeWidth} rx={4} />;
          }
        };
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }}>
            {renderShape()}
            {el.content.text && editingId !== el.id && (
              <foreignObject x={10} y={8} width={Math.max(0, w - 20)} height={Math.max(0, h - 16)}>
                <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 12 * viewport.zoom, fontWeight: 600, color: "var(--cel-text-primary, var(--color-text))", lineHeight: 1.3, fontFamily: "system-ui, sans-serif", overflow: "hidden" }}>
                  {el.content.text}
                </div>
              </foreignObject>
            )}
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "embed": {
        const embedColor = el.content.color || "#0ea5e9";
        const lines = (el.content.text || el.content.repo_full_name || el.content.embed_url || "GitHub / 嵌入卡片").split("\n");
        const header = lines[0] ?? "GitHub";
        const sub = lines.slice(1).join(" · ") || el.content.embed_url || "";
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ cursor: "pointer" }} onMouseDown={(e) => onElementMouseDown(e, el)}>
            <rect width={w} height={h} fill="var(--cel-surface-card, var(--color-surface-2))" stroke={isSelected ? stroke : embedColor} strokeWidth={isSelected ? 2 : 1.4} rx={8} />
            <rect width={w} height={Math.min(20 * viewport.zoom, h * 0.34)} fill={embedColor} fillOpacity={0.16} rx={8} />
            <text x={10} y={14 * viewport.zoom} fontSize={9.5 * viewport.zoom} fill={embedColor} fontFamily="ui-monospace, monospace" fontWeight={700}>
              GITHUB / REPO
            </text>
            <foreignObject x={10} y={22 * viewport.zoom} width={Math.max(0, w - 20)} height={Math.max(0, h - 26 * viewport.zoom)}>
              <div style={{ fontSize: 11 * viewport.zoom, color: "var(--cel-text-primary, var(--color-text))", lineHeight: 1.35, fontFamily: "ui-monospace, monospace", overflow: "hidden" }}>
                <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{header}</div>
                {sub && (
                  <div style={{ fontSize: 9.5 * viewport.zoom, opacity: 0.78, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {sub}
                  </div>
                )}
              </div>
            </foreignObject>
            {renderPortHandles(el, w, h)}
          </g>
        );
      }
      case "image":
      default:
        return (
          <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`}>
            <rect width={w} height={h} fill="var(--cel-ink, var(--color-border))" stroke={stroke} strokeWidth={strokeWidth} rx={4} />
            {renderPortHandles(el, w, h)}
          </g>
        );
    }
  };

  // render frame(画布分区)
  const renderFrame = (frame: typeof canvas.frames[number]) => {
    const pos = worldToScreen(frame.x, frame.y);
    const w = frame.width * viewport.zoom;
    const h = frame.height * viewport.zoom;
    return (
      <g key={frame.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ pointerEvents: "none" }}>
        <rect width={w} height={h} fill="color-mix(in srgb, var(--cel-surface-stage, var(--color-surface)) 10%, transparent)" stroke="var(--cel-ink, var(--color-border))" strokeWidth={1} strokeDasharray="4 4" rx={6} />
        <text x={10} y={16 * viewport.zoom} fontSize={11 * viewport.zoom} fill="var(--cel-text-secondary, color-mix(in srgb, var(--color-text) 70%, transparent))" fontFamily="system-ui">
          {frame.title}
        </text>
        {frame.is_slide && (
          <text x={w - 30 * viewport.zoom} y={16 * viewport.zoom} fontSize={9 * viewport.zoom} fill="var(--cel-text-mute, color-mix(in srgb, var(--color-text) 55%, transparent))" fontFamily="system-ui">
            [slide]
          </text>
        )}
      </g>
    );
  };

  // render connector(bezier 复用 SmView 算法)
  const renderConnector = (c: CanvasConnectorView) => {
    const from = displayElements.find((e) => e.id === c.from_element_id);
    const to = displayElements.find((e) => e.id === c.to_element_id);
    if (!from || !to) return null;
    // per WBS §23.35: 端点吸附 (from_port/to_port) — 无端口字段回落中心点
    const { fx, fy, tx, ty } = connectorEndpoints(c, from, to);
    const dx = tx - fx;
    const dy = ty - fy;
    let path: string;
    if (c.routing === "straight") {
      path = `M ${fx} ${fy} L ${tx} ${ty}`;
    } else if (c.routing === "orthogonal") {
      const midX = fx + dx / 2;
      path = `M ${fx} ${fy} L ${midX} ${fy} L ${midX} ${ty} L ${tx} ${ty}`;
    } else {
      // curved (bezier, 复用 SmView 算法)
      const c1x = fx + dx * 0.25;
      const c1y = fy + dy * 0.1;
      const c2x = tx - dx * 0.25;
      const c2y = ty - dy * 0.1;
      path = `M ${fx} ${fy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;
    }
    // 转为屏幕坐标
    const fx_s = (fx - viewport.x) * viewport.zoom;
    const fy_s = (fy - viewport.y) * viewport.zoom;
    const tx_s = (tx - viewport.x) * viewport.zoom;
    const ty_s = (ty - viewport.y) * viewport.zoom;
    let screenPath: string;
    if (c.routing === "straight") {
      screenPath = `M ${fx_s} ${fy_s} L ${tx_s} ${ty_s}`;
    } else if (c.routing === "orthogonal") {
      const midX = fx_s + (tx_s - fx_s) / 2;
      screenPath = `M ${fx_s} ${fy_s} L ${midX} ${fy_s} L ${midX} ${ty_s} L ${tx_s} ${ty_s}`;
    } else {
      const dx_s = tx_s - fx_s;
      const dy_s = ty_s - fy_s;
      const c1x = fx_s + dx_s * 0.25;
      const c1y = fy_s + dy_s * 0.1;
      const c2x = tx_s - dx_s * 0.25;
      const c2y = ty_s - dy_s * 0.1;
      screenPath = `M ${fx_s} ${fy_s} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx_s} ${ty_s}`;
    }
    const midScreenX = (fx_s + tx_s) / 2;
    const midScreenY = (fy_s + ty_s) / 2;
    return (
      <g key={c.id} onContextMenu={(e) => openConnectorMenu(e, c.id)} data-testid={`canvas-connector-${c.id}`}>
        {/* 加宽透明命中区 (右键好点中细线) */}
        <path
          d={screenPath}
          fill="none"
          stroke="transparent"
          strokeWidth={Math.max(12, c.width * viewport.zoom * 2)}
          style={{ pointerEvents: "stroke", cursor: "context-menu" }}
        />
        <path
          d={screenPath}
          fill="none"
          stroke={c.color}
          strokeWidth={c.width * viewport.zoom}
          markerEnd={c.arrow_end ? "url(#canvas-arrow)" : undefined}
          markerStart={c.arrow_start ? "url(#canvas-arrow-start)" : undefined}
        />
        {c.label && (
          <g transform={`translate(${midScreenX}, ${midScreenY})`}>
            <rect x={-c.label.length * 3.5} y={-8} width={c.label.length * 7} height={14} fill="var(--cel-surface-stage, var(--color-surface))" stroke={c.color} rx={3} />
            <text textAnchor="middle" y={3} fontSize={9} fill={c.color} fontFamily="ui-monospace, monospace">
          {c.label}
            </text>
          </g>
        )}
      </g>
    );
  };

  // minimap(右下角,显示 viewport 范围)
  const allX = displayElements.map((e) => e.x);
  const allY = displayElements.map((e) => e.y);
  const minX = allX.length > 0 ? Math.min(...allX) - 100 : 0;
  const minY = allY.length > 0 ? Math.min(...allY) - 100 : 0;
  const maxX = allX.length > 0 ? Math.max(...allX.map((x, i) => x + displayElements[i].width)) + 100 : CANVAS_VIEWBOX.width;
  const maxY = allY.length > 0 ? Math.max(...allY.map((y, i) => y + displayElements[i].height)) + 100 : CANVAS_VIEWBOX.height;

  return (
    <div data-testid="canvas-container" className="relative w-full h-full bg-bg overflow-hidden select-none">
      {/* Toolbar (使用 inset-x-2 mx-auto w-fit 享满容器宽度，窄画布/三栏全开下紧凑折行不遮挡画布区) */}
      <div data-testid="canvas-toolbar" className="absolute top-2 inset-x-2 mx-auto w-fit max-w-[calc(100%-1rem)] z-20 flex flex-wrap items-center justify-center gap-1 bg-bg-card/95 border border-line rounded-md p-1 shadow-soft">
        <button onClick={() => setTool("select")} className={`btn p-1.5 ${tool === "select" ? "border-accent text-accent" : ""}`} title={t.ariaLabels.canvasSelect}>
          <MousePointer2 size={14} />
        </button>
        <button onClick={() => setTool("pan")} className={`btn p-1.5 ${tool === "pan" ? "border-accent text-accent" : ""}`} title={t.ariaLabels.canvasPan}>
          <Hand size={14} />
        </button>
        {/* 新增元素工具 (per 2026-10-01 OOB 恢复丢失的画笔/创建功能) - 仅 write mode 显示 */}
        {!readOnly && onCreateElement && (
          <>
            <div className="w-px h-5 bg-line" />
            <button
          onClick={() => setTool("sticky")}
          className={`btn p-1.5 ${tool === "sticky" ? "border-accent text-accent" : ""}`}
          title="新增便利贴 (sticky note)"
          data-testid="canvas-tool-sticky"
            >
          <StickyNote size={14} />
            </button>
            <button
          onClick={() => setTool("text")}
          className={`btn p-1.5 ${tool === "text" ? "border-accent text-accent" : ""}`}
          title="新增文字 (text)"
          data-testid="canvas-tool-text"
            >
          <Type size={14} />
            </button>
            <button
              onClick={() => setTool("shape")}
              className={`btn p-1.5 ${tool === "shape" ? "border-accent text-accent" : ""}`}
              title="新增图形 (shape) — S"
              data-testid="canvas-tool-shape"
            >
              <Square size={14} />
            </button>
            {/* Miro 级形状库 (per WBS-BACKEND-SUPPORT-001 W3.1): shape 工具时展开 5 形状 */}
            {tool === "shape" && (
              <div className="flex items-center gap-1" data-testid="canvas-shape-palette">
                <div className="w-px h-5 bg-line" />
                {SHAPE_KINDS.map((k) => (
                  <button
                    key={k}
                    onClick={() => setShapeKind(k)}
                    className={`btn px-1.5 py-0.5 text-[10px] ${shapeKind === k ? "border-accent text-accent" : ""}`}
                    title={`形状: ${k}`}
                    data-testid={`canvas-shape-${k}`}
                  >
                    {k === "rect" ? "▭" : k === "rounded" ? "▢" : k === "circle" ? "◯" : k === "diamond" ? "◇" : "△"}
                  </button>
                ))}
              </div>
            )}
            {/* 直线/箭头 (per W3.1) */}
            <button
              onClick={() => setTool("line")}
              className={`btn p-1.5 ${tool === "line" ? "border-accent text-accent" : ""}`}
              title="直线 (line) — L"
              data-testid="canvas-tool-line"
            >
              <Minus size={14} />
            </button>
            {/* 注释 (per W3.1) */}
            <button
              onClick={() => setTool("comment")}
              className={`btn p-1.5 ${tool === "comment" ? "border-accent text-accent" : ""}`}
              title="注释 (comment) — C"
              data-testid="canvas-tool-comment"
            >
              <MessageSquare size={14} />
            </button>
            {/* 橡皮擦 (per W3.1) */}
            <button
              onClick={() => setTool("eraser")}
              className={`btn p-1.5 ${tool === "eraser" ? "border-accent text-accent" : ""}`}
              title="橡皮擦 (eraser) — E"
              data-testid="canvas-tool-eraser"
            >
              <Eraser size={14} />
            </button>
            <button onClick={() => setTool("frame-select")} className={`btn p-1.5 ${tool === "frame-select" ? "border-accent text-accent" : ""}`} title="选中 frame 后插入 (下一阶段)" data-testid="canvas-tool-frame-select">
              <Frame size={14} />
            </button>
            {/* 自由画笔 (per 2026-10-01 OOB 恢复丢失的画笔功能) */}
            <button
              onClick={() => setTool("brush")}
              className={`btn p-1.5 ${tool === "brush" ? "border-accent text-accent" : ""}`}
              title="自由画笔 (brush)"
              data-testid="canvas-tool-brush"
            >
              <Brush size={14} />
            </button>
            {/* 画笔调色盘 + 笔刷大小 - 选 brush tool 后展开 */}
            {tool === "brush" && (
              <>
                <div className="w-px h-5 bg-line" />
                <div className="flex items-center gap-1" data-testid="canvas-brush-palette">
                  {BRUSH_PALETTE.map((c) => (
                    <button
                      key={c}
                      onClick={() => setBrushColor(c)}
                      className={`w-4 h-4 rounded-sm border ${brushColor === c ? "border-accent" : "border-line"}`}
                      style={{ background: c }}
                      aria-label={`brush color ${c}`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1" data-testid="canvas-brush-size">
                  {BRUSH_SIZES.map((s) => (
                    <button
                      key={s}
                      onClick={() => setBrushSize(s)}
                      className={`btn px-1.5 py-0.5 text-[10px] ${brushSize === s ? "border-accent text-accent" : ""}`}
                      aria-label={`brush size ${s}px`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        <div className="w-px h-5 bg-line" />
        <button onClick={() => updateViewport({ ...viewport, zoom: Math.min(4, viewport.zoom * 1.2) })} className="btn p-1.5" title={t.ariaLabels.canvasZoomIn}>
          <ZoomIn size={14} />
        </button>
        <button onClick={() => updateViewport({ ...viewport, zoom: Math.max(0.1, viewport.zoom / 1.2) })} className="btn p-1.5" title={t.ariaLabels.canvasZoomOut}>
          <ZoomOut size={14} />
        </button>
        <button onClick={() => {
          // fit to content
          updateViewport({ x: minX, y: minY, zoom: Math.min(CANVAS_VIEWBOX.width / (maxX - minX), CANVAS_VIEWBOX.height / (maxY - minY), 1) });
        }} className="btn p-1.5" title={t.ariaLabels.canvasFit}>
          <Maximize2 size={14} />
        </button>
        <span className="text-[10px] text-ink-dim font-mono px-2">{Math.round(viewport.zoom * 100)}%</span>
        <div className="w-px h-5 bg-line" />
        <button
          onClick={() => setLayersOpen((v) => !v)}
          className={`btn p-1.5 ${layersOpen ? "border-accent text-accent" : ""}`}
          title="图层 (Layers)"
          data-testid="canvas-tool-layers"
        >
          <Layers size={14} />
        </button>
        <button
          onClick={() => setKanbanOpen((v) => !v)}
          className={`btn px-2 py-1 flex items-center gap-1 text-[11px] ${kanbanOpen ? "border-accent text-accent" : ""}`}
          title="看板任务投影到画布"
          data-testid="canvas-tool-kanban"
        >
          <KanbanSquare size={14} />
          <span>看板 ({availableWorkItems.length})</span>
        </button>
        {isLocalStoreMode && !readOnly && (
          <>
            <div className="w-px h-5 bg-line" />
            <button
              onClick={() => {
                const prevEls = undoStackRef.current.pop();
                if (prevEls) {
                  redoStackRef.current = [...redoStackRef.current, elements];
                  useStore.getState().replaceCanvasElements(prevEls);
                }
              }}
              disabled={undoStackRef.current.length === 0}
              className="btn p-1.5 disabled:opacity-40"
              title="撤销 (Ctrl+Z)"
              data-testid="canvas-tool-undo"
            >
              <Undo2 size={14} />
            </button>
            <button
              onClick={() => {
                const redoEls = redoStackRef.current.pop();
                if (redoEls) {
                  undoStackRef.current = [...undoStackRef.current, elements];
                  useStore.getState().replaceCanvasElements(redoEls);
                }
              }}
              disabled={redoStackRef.current.length === 0}
              className="btn p-1.5 disabled:opacity-40"
              title="重做 (Ctrl+Shift+Z)"
              data-testid="canvas-tool-redo"
            >
              <Redo2 size={14} />
            </button>
          </>
        )}
        <div className="w-px h-5 bg-line" />
        {selected.length > 0 && (!readOnly || onDeleteElements) && (
          <button onClick={() => void deleteSelection()} disabled={selected.some((id) => elements.some((element) => element.id === id && element.locked))} className="btn p-1.5 text-err disabled:opacity-40" title={t.ariaLabels.canvasDelete}>
            <Trash2 size={14} />
          </button>
        )}
      </div>

      {/* 双击 / 新建文字行内编辑浮层 (单一真源 worldRectToContainerCss, 彻底消除 letterbox/缩放错位) */}
      {editingId && (() => {
        const editingEl = elements.find((el) => el.id === editingId);
        if (!editingEl) return null;
        const rect = svgRect() ?? { left: 0, top: 0, width: 0, height: 0 };
        const cssBox = worldRectToContainerCss(editingEl, rect, CANVAS_VIEWBOX, viewport);
        const baseFontSize =
          editingEl.kind === "text" ? 14 : editingEl.kind === "shape" ? 12 : 11;
        const padX = 6;
        const padY = editingEl.kind === "text" ? 4 : 6;
        const lineHeight = editingEl.kind === "text" ? 1.4 : 1.35;
        return (
          <div
            data-testid="canvas-edit-overlay"
            className="absolute z-30"
            style={{
              left: cssBox.left,
              top: cssBox.top,
              width: Math.max(40, cssBox.width),
              height: Math.max(24, cssBox.height),
            }}
          >
            <textarea
              autoFocus
              value={editingText}
              onChange={(e) => setEditingText(e.target.value)}
              onBlur={commitInlineEdit}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  editClosedRef.current = true;
                  setEditingId(null);
                  return;
                }
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  commitInlineEdit();
                }
              }}
              data-testid="canvas-edit-textarea"
              placeholder={editingEl.kind === "text" ? "输入文字…" : "输入内容…"}
              className="w-full h-full box-border resize-none rounded border border-accent bg-bg-card/95 text-ink focus:outline-none shadow-soft select-text"
              style={{
                fontSize: (baseFontSize * viewport.zoom) / cssBox.scale,
                lineHeight,
                fontFamily: "system-ui, sans-serif",
                padding: `${(padY * viewport.zoom) / cssBox.scale}px ${(padX * viewport.zoom) / cssBox.scale}px`,
              }}
            />
            <p className="pointer-events-none absolute -bottom-5 left-0 whitespace-nowrap text-[9px] font-mono text-ink-mute bg-bg-card/90 px-1 rounded">
              点击空白 / Ctrl+Enter 保存 · Esc 取消
            </p>
          </div>
        );
      })()}

      {/* SVG Canvas */}
      <svg
        ref={svgRef}
        data-testid="canvas-svg"
        viewBox={`${CANVAS_VIEWBOX.x} ${CANVAS_VIEWBOX.y} ${CANVAS_VIEWBOX.width} ${CANVAS_VIEWBOX.height}`}
        className="block w-full h-full"
        style={{
          cursor:
            tool === "pan" || spacePanning
              ? "grab"
              : portDrag
                ? "crosshair"
                : tool === "text"
                  ? "text"
                  : tool === "sticky" || tool === "shape" || tool === "brush" || tool === "line" || tool === "comment"
                    ? "crosshair"
                    : "default",
          backgroundColor: "var(--cel-surface-stage, var(--color-surface))",
          backgroundImage: "radial-gradient(circle, var(--cel-ink, var(--color-border)) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        onWheel={onWheel}
        onContextMenu={(e) => {
          // 空白处右键 → 情景菜单 (物件/连接线已 stopPropagation, 不会走到这里)
          if ((e.target as Element).tagName?.toLowerCase() !== "svg") return;
          openBlankMenu(e);
        }}
        onClick={(e) => {
          // 新增元素工具 (sticky / text / shape) 在画布任意处点击精准创建
          if (readOnly || (!onCreateElement && !isLocalStoreMode)) return;
          if (tool === "sticky") {
            void createElementAt(e, "sticky_note", 180, 100, { color: STICKY_PALETTE[0], text: "" });
          } else if (tool === "text") {
            void createElementAt(e, "text", 200, 60, { text: "" });
          } else if (tool === "shape") {
            // 形状库 (per WBS-BACKEND-SUPPORT-001 W3.1): shape_kind 传入 content
            void createElementAt(e, "shape", 120, 120, { shape_kind: shapeKind });
          }
        }}
      >
        <defs>
          <marker id="canvas-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
          </marker>
          <marker id="canvas-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 10 0 L 0 5 L 10 10 z" fill="context-stroke" />
          </marker>
        </defs>

        {/* Frame (画布分区) */}
        {canvas.frames.map((f) => (
          <g key={f.id} data-testid={`canvas-frame-${f.id}`}>
            {renderFrame(f)}
          </g>
        ))}

        {/* Connector(在 element 下面) */}
        {connectors.map(renderConnector)}

        {/* 端口拖线预览 (与 renderConnector 同处 SVG viewBox 坐标系, 精确锚定实际拖拽端口) */}
        {portDrag && (() => {
          const from = displayElements.find((e) => e.id === portDrag.fromElementId);
          if (!from) return null;
          const fromWorld = resolvePortWorldPos(from, portDrag.fromSide, portDrag.fromPortId);
          const fromPos = worldToScreen(fromWorld.x, fromWorld.y);
          const fx = fromPos.x;
          const fy = fromPos.y;
          const tx = portDrag.svgX;
          const ty = portDrag.svgY;
          const dir = portDrag.fromSide === "output" ? 1 : -1;
          const bend = Math.max(40, Math.abs(tx - fx) * 0.4);
          const cx1 = fx + dir * bend;
          const cx2 = tx - dir * bend;
          return (
            <path
              data-testid="canvas-port-drag-preview"
              d={`M ${fx} ${fy} C ${cx1} ${fy}, ${cx2} ${ty}, ${tx} ${ty}`}
              stroke="var(--cel-cyan, var(--color-primary))"
              strokeWidth={2}
              strokeDasharray="6 4"
              fill="none"
              pointerEvents="none"
            />
          );
        })()}

        {/* 自由画笔 in-progress path (per 2026-10-01 OOB 恢复丢失的画笔功能) */}
        {drawingPath && drawingPath.points.length >= 2 && (() => {
          const PAD = Math.max(2, brushSize);
          const x = drawingPath.minX - PAD;
          const y = drawingPath.minY - PAD;
          const d = "M " + drawingPath.points.map((p) => `${(p.x - x).toFixed(1)} ${(p.y - y).toFixed(1)}`).join(" L ");
          return (
            <g transform={`translate(${worldToScreen(x, y).x}, ${worldToScreen(x, y).y}) scale(${viewport.zoom})`} data-testid="canvas-drawing-path" pointerEvents="none">
              <path d={d} stroke={brushColor} strokeWidth={brushSize} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
            </g>
          );
        })()}

        {/* Element */}
        {displayElements.map((el) => (
          <g
            key={`wrapper-${el.id}`}
            data-testid={`canvas-element-${el.id}`}
            onMouseDown={(e) => onElementMouseDown(e, el)}
            onMouseUp={(e) => finishPortDragOnElement(el, e)}
            onMouseEnter={() => setHoveredElementId(el.id)}
            onMouseLeave={() => setHoveredElementId((current) => (current === el.id ? null : current))}
            onDoubleClick={() => onElementDoubleClick(el)}
            onContextMenu={(e) => openElementMenu(e, el)}
          >
            {renderElement(el)}
          </g>
        ))}
      </svg>

      {/* Minimap */}
      {/* 图层面板 (per 2026-11-14: Miro 图层管理) */}
      {layersOpen && (
        <div
          data-testid="canvas-layers-panel"
          className="absolute top-14 right-3 z-20 w-60 max-h-[60%] overflow-y-auto rounded-lg border border-line bg-bg-card shadow-soft"
        >
          <div className="px-3 py-2 border-b border-line text-[10px] font-mono uppercase tracking-wider text-ink-mute flex items-center justify-between">
            图层 · {elements.length}
            <button onClick={() => setLayersOpen(false)} className="text-ink-mute hover:text-ink">✕</button>
          </div>
          <ul className="p-1.5 space-y-0.5">
            {[...elements]
              .sort((a, b) => b.z_index - a.z_index)
              .map((el) => (
                <li
                  key={el.id}
                  data-testid={`canvas-layer-${el.id}`}
                  className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] ${
                    selected.includes(el.id) ? "bg-accent/10 text-accent" : "text-ink hover:bg-bg-soft"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelected([el.id])}
                    className="flex-1 text-left truncate font-mono"
                    title={`${el.id} · z=${el.z_index}`}
                  >
                    <span className={el.hidden ? "line-through opacity-50" : ""}>
                      {el.kind}{el.entity_ref ? ` · ${el.id.slice(0, 10)}` : ""}
                    </span>
                  </button>
                  {isLocalStoreMode && (
                    <>
                      <button type="button" onClick={() => moveLayer(el.id, -1)} title="上移一层" className="p-0.5 rounded hover:bg-bg-soft text-ink-mute hover:text-accent" data-testid={`canvas-layer-up-${el.id}`}>
                        <ArrowUp size={10} />
                      </button>
                      <button type="button" onClick={() => moveLayer(el.id, 1)} title="下移一层" className="p-0.5 rounded hover:bg-bg-soft text-ink-mute hover:text-accent" data-testid={`canvas-layer-down-${el.id}`}>
                        <ArrowDown size={10} />
                      </button>
                      <button type="button" onClick={() => toggleLayerVisible(el.id)} title="显隐" className="p-0.5 rounded hover:bg-bg-soft text-ink-mute" data-testid={`canvas-layer-eye-${el.id}`}>
                        {el.hidden ? <EyeOff size={10} /> : <Eye size={10} />}
                      </button>
                      <button type="button" onClick={() => toggleLayerLock(el.id)} title="锁定" className="p-0.5 rounded hover:bg-bg-soft text-ink-mute" data-testid={`canvas-layer-lock-${el.id}`}>
                        {el.locked ? <Lock size={10} /> : <Unlock size={10} />}
                      </button>
                    </>
                  )}
                </li>
              ))}
            {elements.length === 0 && (
              <li className="px-2 py-3 text-center text-[11px] text-ink-mute">无元素</li>
            )}
          </ul>
        </div>
      )}

      {/* 看板任务投影面板: 看板创建/更新的 WorkItem 在画布侧实时可见并可钉到画布 */}
      {kanbanOpen && (() => {
        const pinnedMap = new Map<string, CanvasElementView>();
        for (const el of elements) {
          if (el.kind === "work_item_card") {
            const wid = el.entity_ref?.ref_type === "work_item" ? el.entity_ref.ref_id : el.content.work_item_id;
            if (wid && !pinnedMap.has(wid)) pinnedMap.set(wid, el);
          }
        }
        const filteredKanban = availableWorkItems.filter((w) => {
          if (kanbanFilter === "done") return w.status === "done" || w.status === "wontfix";
          if (kanbanFilter === "active") return w.status !== "done" && w.status !== "wontfix";
          return true;
        });
        const pinToCanvas = async (wi: Pick<WorkItem, "id" | "key" | "title" | "status">) => {
          if (readOnly || createPending) return;
          const existingCount = pinnedMap.size;
          const worldX = Math.round(viewport.x + 120 + (existingCount % 3) * 240);
          const worldY = Math.round(viewport.y + 100 + Math.floor(existingCount / 3) * 130);
          if (onCreateElement) {
            setCreatePending(true);
            setCreateError(null);
            try {
              const res = await onCreateElement({
                kind: "work_item_card",
                x: worldX,
                y: worldY,
                width: 220,
                height: 100,
                z_index: elements.length + 1,
                content: { work_item_id: wi.id },
              });
              if (res?.id) setSelected([res.id]);
            } catch (err) {
              setCreateError(err instanceof Error ? err.message : "Failed to pin work item");
            } finally {
              setCreatePending(false);
            }
          } else {
            pushUndoSnapshot();
            const id = `el-${globalThis.crypto.randomUUID()}`;
            addCanvasElement({
              id,
              canvas_id: canvas.id,
              kind: "work_item_card",
              x: worldX,
              y: worldY,
              width: 220,
              height: 100,
              rotation: 0,
              z_index: elements.length + 1,
              content: { work_item_id: wi.id },
              locked: false,
              hidden: false,
              created_by: "usr-001",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
            setSelected([id]);
          }
        };
        const focusOnCard = (el: CanvasElementView) => {
          const next = {
            ...viewport,
            x: Math.round(el.x + el.width / 2 - CANVAS_VIEWBOX.width / (2 * viewport.zoom)),
            y: Math.round(el.y + el.height / 2 - CANVAS_VIEWBOX.height / (2 * viewport.zoom)),
          };
          updateViewport(next);
          setSelected([el.id]);
        };
        return (
          <div
            data-testid="canvas-kanban-panel"
            className="absolute top-14 left-3 z-20 w-72 max-h-[65%] overflow-y-auto rounded-lg border border-line bg-bg-card shadow-soft"
          >
            <div className="px-3 py-2 border-b border-line text-[10px] font-mono uppercase tracking-wider text-ink-mute flex items-center justify-between">
              <span>看板任务投影 · {availableWorkItems.length}</span>
              <button type="button" onClick={() => setKanbanOpen(false)} className="text-ink-mute hover:text-ink">✕</button>
            </div>
            <div className="px-2 py-1.5 border-b border-line flex items-center gap-1 text-[10px]">
              {(["all", "active", "done"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  data-testid={`canvas-kanban-filter-${f}`}
                  onClick={() => setKanbanFilter(f)}
                  className={`rounded px-2 py-0.5 border ${
                    kanbanFilter === f ? "border-accent bg-accent/10 text-accent" : "border-line text-ink-dim hover:text-ink"
                  }`}
                >
                  {f === "all" ? "全部" : f === "active" ? "进行中/待办" : "已完成"}
                </button>
              ))}
            </div>
            <ul className="p-1.5 space-y-1">
              {filteredKanban.map((wi) => {
                const pinnedEl = pinnedMap.get(wi.id);
                return (
                  <li
                    key={wi.id}
                    data-testid={`canvas-kanban-item-${wi.id}`}
                    className="rounded-md border border-line bg-bg/50 px-2.5 py-1.5 text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] text-ink-mute">{wi.key}</span>
                      <StatusPill value={wi.status} size="xs" />
                    </div>
                    <div className="font-medium text-ink truncate" title={wi.title}>{wi.title}</div>
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      {pinnedEl ? (
                        <button
                          type="button"
                          data-testid={`canvas-kanban-focus-${wi.id}`}
                          onClick={() => focusOnCard(pinnedEl)}
                          className="inline-flex items-center gap-1 rounded border border-ok/40 bg-ok/10 px-1.5 py-0.5 text-[10px] text-ok hover:bg-ok/20"
                        >
                          <LocateFixed size={10} /> 已在画布 · 定位
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`canvas-kanban-pin-${wi.id}`}
                          disabled={readOnly || createPending}
                          onClick={() => void pinToCanvas(wi)}
                          className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent hover:bg-accent/20 disabled:opacity-40"
                        >
                          <Plus size={10} /> 钉到画布
                        </button>
                      )}
                      {onOpenWorkItem ? (
                        <button
                          type="button"
                          onClick={() => onOpenWorkItem(wi.id)}
                          className="text-[10px] text-ink-dim hover:text-accent"
                        >
                          详情
                        </button>
                      ) : (
                        <a href={`/work-item/${wi.id}`} className="text-[10px] text-ink-dim hover:text-accent">
                          详情
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
              {filteredKanban.length === 0 && (
                <li className="px-2 py-4 text-center text-[11px] text-ink-mute">
                  暂无看板任务 — 在看板或 Backlog 创建后会实时同步到此
                </li>
              )}
            </ul>
          </div>
        );
      })()}

      <div data-testid="canvas-minimap" className="absolute bottom-3 right-3 z-20 w-40 h-28 bg-bg-card border border-line rounded-md overflow-hidden shadow-soft">
        <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} className="w-full h-full">
          {/* viewport rect */}
          <rect
            x={viewport.x}
            y={viewport.y}
            width={CANVAS_VIEWBOX.width / viewport.zoom}
            height={CANVAS_VIEWBOX.height / viewport.zoom}
            fill="none"
            stroke="var(--cel-cyan, var(--color-primary))"
            strokeWidth={2}
          />
          {/* elements dots */}
          {displayElements.map((e) => (
            <rect key={e.id} x={e.x} y={e.y} width={e.width} height={e.height} fill="#3fb950" opacity={0.6} />
          ))}
        </svg>
      </div>

      {/* Status bar */}
      <div className="absolute bottom-3 left-3 z-20 text-[10px] text-ink-mute font-mono flex gap-3">
        <span>zoom {Math.round(viewport.zoom * 100)}%</span>
        <span>elements {elements.length}</span>
        <span>connectors {connectors.length}</span>
        <span>selected {selected.length}</span>
        <span
          data-testid="canvas-collab-status"
          className={canvasUnreadConflicts > 0 ? "text-warn" : ""}
        >
          leases {canvasLeaseCount} · conflicts {canvasUnreadConflicts}
        </span>
      </div>

      {/* 共享右键菜单 (portal 到 body, 避开画布层叠) */}
      <ContextMenu state={menu} onClose={closeMenu} />
    </div>
  );
}
