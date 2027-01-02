// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

// =====================================================================
// /canvas/[id] — 统一无限画布工作台 (Single Unified Infinite Canvas)
// 不再按画布种类拆分多个割裂页签，在一个无限画布界面内融合全部能力：
//   - Miro 级白板协作（便签/形状/文字/自由画笔/连线/图层/看板任务卡）
//   - ComfyUI / n8n 级低代码节点编排（左侧节点库拖拽/点击上板 + 端口连线 + 实时校验执行）
//   - Agent 拓扑与任务联动（选中 Agent 节点即可查看并控制其负责的任务卡）
//   - Git / Worktree / GitHub 实时可视化（同屏展示仓库/分支节点 + 右侧检测 gh 与快捷建分支）
//   - Group Canvas 授权真源（可写/只读权限快照 + SSE 断线重连 + 409 双方冲突对话框）
// =====================================================================

import { use, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GitBranch, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { CanvasView } from "@/components/CanvasView";
import { DEFAULT_CANVAS_VIEWPORT, type ViewportLike } from "@/lib/canvas/coords";
import { CanvasScopeSelector, type CanvasScope } from "@/components/canvas/CanvasScopeSelector";
import {
  DEFAULT_UNIFIED_LAYERS,
  UnifiedCanvasBar,
  elementMatchesUnifiedLayers,
  type UnifiedCanvasLayerKey,
} from "@/components/canvas/UnifiedCanvasBar";
import {
  UnifiedCanvasInspector,
  UnifiedNodePalette,
  type InspectorSection,
  type PaletteNodeSpec,
} from "@/components/canvas/UnifiedCanvasStudioPanels";
import {
  executeUnifiedCanvasFlow,
  type UnifiedFlowNodeStatus,
  type UnifiedFlowRunResult,
} from "@/lib/canvas/unifiedFlowRunner";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { useNavStore } from "@/lib/nav/navStore";
import { createCanvasLocal, resolveCanvasSource } from "@/lib/canvas-entry";
import { insertStarterPipelineTemplate, syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { starEventBus } from "@/lib/events/starEventBus";
import { ensureStarDomainSubscribers } from "@/lib/events/registerDefaultSubscribers";
import { useCanvasCollaboration } from "@/lib/canvas/useCanvasCollaboration";
import { I18nContext } from "@/lib/i18n/I18nProvider";
import { uiLangOf } from "@/components/context-menu/messages";
import { useWorktreeGroupApi, useWorktreeGroupSessionState } from "@/lib/group/groupProjection";
import {
  CanvasConflictError,
  CanvasDraftStore,
  CanvasDisconnectedError,
  CanvasReadOnlyError,
  GroupCanvasClient,
  type CanvasPendingDraft,
  type GroupCanvasSnapshot,
} from "@/lib/group-api/canvasClient";
import { GroupApiError } from "@/lib/group/worktreeGroupApi";
import type { CanvasElement, CanvasElementKind, CanvasEntityRef } from "@/types/ids";

const UI_TEXT = {
  zh: {
    localBadge: "本地画布 — 未连接服务端",
    groupBadge: (worktreeId: string) => `Group Canvas 授权数据源 · worktree=${worktreeId}`,
    readOnlyHint: "当前会话为只读: 创建/修改/删除按钮已禁用",
    reconnecting: "连接中断, 重试中…",
    conflictTitle: "画布已被他人更新",
    conflictBody: "服务端最新与你的本地草稿均已保留, 请选择保留哪一方 (自动合并后续版本提供)。",
    keepServer: "使用服务端版本 (放弃我的草稿)",
    keepBoth: "保留双方草稿 (我的草稿留在本地, 可稍后恢复)",
    noServerCanvas: "该 Worktree 尚无服务端画布",
    createServerCanvas: "创建服务端画布",
    creatingCanvas: "创建中…",
    loadError: (message: string) => `画布加载失败: ${message}`,
    retry: "重试",
    loading: "加载 Group Canvas 授权数据…",
  },
  en: {
    localBadge: "Local canvas — not connected to server",
    groupBadge: (worktreeId: string) => `Group Canvas authorized source · worktree=${worktreeId}`,
    readOnlyHint: "Read-only session: create / edit / delete buttons are disabled",
    reconnecting: "Connection lost, retrying…",
    conflictTitle: "Canvas was updated elsewhere",
    conflictBody: "Server latest and your local draft are both kept. Choose which side to retain.",
    keepServer: "Use server version (discard my draft)",
    keepBoth: "Keep both drafts (my draft stays local for later recovery)",
    noServerCanvas: "This Worktree has no server canvas yet",
    createServerCanvas: "Create server canvas",
    creatingCanvas: "Creating…",
    loadError: (message: string) => `Canvas load failed: ${message}`,
    retry: "Retry",
    loading: "Loading Group Canvas data…",
  },
  ja: {
    localBadge: "ローカルキャンバス — サーバー未接続",
    groupBadge: (worktreeId: string) => `Group Canvas 承認データソース · worktree=${worktreeId}`,
    readOnlyHint: "読み取り専用: 作成/編集/削除ボタンは無効です",
    reconnecting: "接続が切れました, 再試行中…",
    conflictTitle: "キャンバスが他で更新されました",
    conflictBody: "サーバー最新とローカル下書きの両方を保持しています。どちらを残すか選択してください。",
    keepServer: "サーバー版を使う (下書きを破棄)",
    keepBoth: "両方の下書きを保持 (ローカルに残し後で復元)",
    noServerCanvas: "この Worktree にはまだサーバーキャンバスがありません",
    createServerCanvas: "サーバーキャンバスを作成",
    creatingCanvas: "作成中…",
    loadError: (message: string) => `キャンバス読み込み失敗: ${message}`,
    retry: "再試行",
    loading: "Group Canvas データを読み込み中…",
  },
} as const;

type GroupCanvasViewState =
  | { mode: "loading" }
  | { mode: "live"; snapshot: GroupCanvasSnapshot }
  | { mode: "error"; message: string };

interface CanvasConflictView {
  code: string;
  draft: CanvasPendingDraft;
  latest: GroupCanvasSnapshot | null;
}

export default function CanvasDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const i18n = useContext(I18nContext);
  const uiLang = uiLangOf(i18n?.language);
  const text = UI_TEXT[uiLang === "zh-CN" ? "zh" : uiLang];

  // Unified studio dock & layer state (replaces all legacy canvas sub-tabs)
  const [unifiedLayers, setUnifiedLayers] = useState<Record<UnifiedCanvasLayerKey, boolean>>(
    DEFAULT_UNIFIED_LAYERS,
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorSection, setInspectorSection] = useState<InspectorSection>("flow");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [highlightElementId, setHighlightElementId] = useState<string | undefined>(undefined);
  const [flowResult, setFlowResult] = useState<UnifiedFlowRunResult | null>(null);
  const [liveNodeStatus, setLiveNodeStatus] = useState<Record<string, UnifiedFlowNodeStatus>>({});
  const runtimeEndpointUrl = useLocalRuntimeAgentStore((s) => s.config.endpointUrl);
  const defaultAgentId = useLocalRuntimeAgentStore((s) => s.defaultBridgedAgentId);

  // Backward-compatible ?tab= deep-link mapping → opens matching dock on the SAME unified canvas
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const tab = sp.get("tab");
    if (tab === "git") {
      setInspectorSection("git");
      setInspectorOpen(true);
    } else if (tab === "agent" || tab === "relation") {
      setInspectorSection("agent");
      setInspectorOpen(true);
    } else if (tab === "flow" || tab === "langgraph" || tab === "ipa") {
      setInspectorSection("flow");
      setPaletteOpen(true);
      setInspectorOpen(true);
    }
  }, []);

  const canvases = useStore((s) => s.canvases);
  const canvasElements = useStore((s) => s.canvasElements);
  const canvasConnectors = useStore((s) => s.canvasConnectors);
  const workItems = useStore((s) => s.workItems);
  const worktrees = useStore((s) => s.worktrees);
  const lanes = useStore((s) => s.lanes);
  const canvas = canvases.find((c) => c.id === id);

  // 打开本地项目画布时自动幂等同步项目 / GitHub / Worktree / 任务卡 / Agent 节点 (Group 模式不改本地 store)
  const groupApi = useWorktreeGroupApi();
  const groupSessionState = useWorktreeGroupSessionState();
  const groupSessionReady = Boolean(groupApi) && groupSessionState.status === "ready";
  const selectedWorktreeId = useNavStore((s) => s.selectedWorktreeId);
  const selectedLaneId = useNavStore((s) => s.selectedLaneId);
  const [deepLinkWorktreeId, setDeepLinkWorktreeId] = useState<string | null>(null);

  const [canvasReloadKey, setCanvasReloadKey] = useState(0);
  const [scopeSyncError, setScopeSyncError] = useState<string | null>(null);
  const [scopeNotice, setScopeNotice] = useState<string | null>(null);

  // 切换画布 id 或作用域时清理过期选中项与流程预检结果
  useEffect(() => {
    setSelectedIds([]);
    setHighlightElementId(undefined);
    setFlowResult(null);
  }, [id, canvasReloadKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const wt = new URLSearchParams(window.location.search).get("worktree");
    if (!wt) return;
    const match = useStore.getState().worktrees.find((w) => w.id === wt);
    if (!match) {
      setScopeSyncError(wt);
      return;
    }
    setDeepLinkWorktreeId(wt);
    const nav = useNavStore.getState();
    nav.setSelectedProjectId(match.project_id);
    nav.setLaneContext(match.lane_id ?? "", match.id, match.branch);
  }, []);

  const handleScopeChange = useCallback((scope: CanvasScope) => {
    setScopeSyncError(null);
    setCanvasReloadKey((k) => k + 1);
    setScopeNotice(
      scope.worktreeId
        ? `范围已切换: project=${scope.projectId} lane=${scope.laneId} worktree=${scope.worktreeId}`
        : `范围已切换: project=${scope.projectId}${scope.laneId ? ` lane=${scope.laneId}` : ""}`,
    );
  }, []);

  const localCanvasWorktreeRef =
    canvas?.ref_kind === "worktree" && canvas.ref_id ? canvas.ref_id : null;
  const contextWorktreeId = deepLinkWorktreeId ?? selectedWorktreeId ?? localCanvasWorktreeRef;

  const source = useMemo(
    () =>
      resolveCanvasSource(
        { worktreeId: contextWorktreeId ?? undefined, laneId: selectedLaneId ?? undefined },
        { worktreeId: groupSessionReady ? contextWorktreeId : null },
        worktrees,
        lanes,
        canvases,
      ),
    [canvases, contextWorktreeId, groupSessionReady, lanes, selectedLaneId, worktrees],
  );

  // 仅本地项目画布执行自动幂等同步 (Group 模式下不写入本地 Zustand)
  useEffect(() => {
    if (source.mode === "local" && canvas?.ref_kind === "project" && canvas.ref_id) {
      syncProjectToCanvas(canvas.ref_id);
    }
  }, [source.mode, canvas?.ref_kind, canvas?.ref_id]);

  // Group 模式: 授权真源加载 + SSE 断线恢复 + 冲突可见
  const [groupViewState, setGroupViewState] = useState<GroupCanvasViewState>({ mode: "loading" });
  const [connection, setConnection] = useState<"connected" | "reconnecting">("connected");
  const [conflict, setConflict] = useState<CanvasConflictView | null>(null);
  const [createServerCanvasPending, setCreateServerCanvasPending] = useState(false);

  const [sharedViewport, setSharedViewport] = useState<ViewportLike>(
    () => canvas?.viewport ?? DEFAULT_CANVAS_VIEWPORT,
  );
  const viewportSyncedCanvasRef = useRef<string | null>(canvas?.id ?? null);
  useEffect(() => {
    const serverCanvas = groupViewState.mode === "live" ? groupViewState.snapshot.canvas : null;
    const nextKey = serverCanvas
      ? `group:${serverCanvas.canvasId}`
      : canvas
        ? `local:${canvas.id}`
        : null;
    if (!nextKey || viewportSyncedCanvasRef.current === nextKey) return;
    viewportSyncedCanvasRef.current = nextKey;
    const initial = serverCanvas?.viewport ?? canvas?.viewport ?? DEFAULT_CANVAS_VIEWPORT;
    setSharedViewport(initial);
  }, [canvas, groupViewState]);

  const handleViewportChange = useCallback((nextViewport: ViewportLike) => {
    setSharedViewport(nextViewport);
  }, []);

  useEffect(() => {
    if (source.mode !== "group" || !groupApi) {
      setGroupViewState({ mode: "loading" });
      return;
    }
    const worktreeId = source.worktreeId;
    const client = new GroupCanvasClient(groupApi, worktreeId);
    const controller = new AbortController();
    let active = true;

    const refresh = async (signal: AbortSignal) => {
      const nextSnapshot = await client.loadCanvas(signal);
      if (active && !signal.aborted) {
        setGroupViewState({ mode: "live", snapshot: nextSnapshot });
        setConnection("connected");
      }
    };

    setGroupViewState({ mode: "loading" });
    void refresh(controller.signal).catch((error: unknown) => {
      if (!active || controller.signal.aborted) return;
      setGroupViewState({ mode: "error", message: errorMessage(error) });
    });

    const subscriber = client.makeWakeSubscriber((signal) => refresh(signal));
    const unsubscribe = subscriber.subscribe(controller.signal, (error: unknown) => {
      if (!active || controller.signal.aborted) return;
      if (error instanceof GroupApiError && (error.status === 401 || error.status === 403)) {
        setGroupViewState({ mode: "error", message: "Group 会话已失效, 请重新登录后继续。" });
        return;
      }
      if (error instanceof CanvasReadOnlyError) return;
      setConnection("reconnecting");
    });

    return () => {
      active = false;
      controller.abort();
      unsubscribe();
    };
  }, [source.mode, source.mode === "group" ? source.worktreeId : "", groupApi, canvasReloadKey]);

  const snapshot = groupViewState.mode === "live" ? groupViewState.snapshot : null;
  const serverCanvas = snapshot?.canvas ?? null;
  const canWrite = snapshot?.permission.canWrite ?? false;
  const canCreateCanvas = snapshot?.permission.canCreateCanvas ?? false;
  const isReadOnly = source.mode === "group" ? !canWrite : false;

  const refreshGroup = useCallback(() => setCanvasReloadKey((k) => k + 1), []);

  const openConflict = useCallback(
    async (error: CanvasConflictError, draft: CanvasPendingDraft) => {
      if (!groupApi || source.mode !== "group") return;
      const client = new GroupCanvasClient(groupApi, source.worktreeId);
      const latest = await client.loadCanvas().catch(() => null);
      setConflict({ code: error.code, draft, latest });
    },
    [groupApi, source],
  );

  const handleGroupCreateElement = useCallback(
    async (input: {
      kind: CanvasElementKind;
      x: number;
      y: number;
      width: number;
      height: number;
      z_index: number;
      content: Record<string, unknown>;
    }): Promise<{ id?: string } | void> => {
      if (!groupApi || source.mode !== "group" || !serverCanvas || !canWrite) {
        throw new Error("当前画布不可写");
      }
      const client = new GroupCanvasClient(groupApi, source.worktreeId);
      const draft: CanvasPendingDraft = {
        kind: "element-create",
        payload: input,
        savedAt: new Date().toISOString(),
      };
      CanvasDraftStore.save(source.worktreeId, serverCanvas.canvasId, draft);
      try {
        const { id: elementId } = await client.createElement(
          serverCanvas.canvasId,
          input,
          crypto.randomUUID(),
        );
        CanvasDraftStore.clear(source.worktreeId, serverCanvas.canvasId);
        refreshGroup();
        return { id: elementId };
      } catch (error) {
        if (error instanceof CanvasConflictError) await openConflict(error, draft);
        throw error;
      }
    },
    [canWrite, groupApi, openConflict, refreshGroup, serverCanvas, source],
  );

  const handleGroupElementPositionChange = useCallback(
    async (position: { elementId: string; x: number; y: number; expectedVersion: number }) => {
      if (!groupApi || source.mode !== "group" || !serverCanvas || !canWrite) {
        throw new Error("当前画布不可写");
      }
      const client = new GroupCanvasClient(groupApi, source.worktreeId);
      const draft: CanvasPendingDraft = {
        kind: "element-move",
        elementId: position.elementId,
        payload: position,
        savedAt: new Date().toISOString(),
      };
      CanvasDraftStore.save(source.worktreeId, serverCanvas.canvasId, draft);
      try {
        await client.updateElementPosition(
          serverCanvas.canvasId,
          position.elementId,
          position,
          crypto.randomUUID(),
        );
        CanvasDraftStore.clear(source.worktreeId, serverCanvas.canvasId);
        refreshGroup();
      } catch (error) {
        if (error instanceof CanvasConflictError) await openConflict(error, draft);
        throw error;
      }
    },
    [canWrite, groupApi, openConflict, refreshGroup, serverCanvas, source],
  );

  const handleGroupDeleteElements = useCallback(
    async (elementIds: string[]) => {
      if (!groupApi || source.mode !== "group" || !serverCanvas || !canWrite) {
        throw new Error("当前画布不可写");
      }
      const client = new GroupCanvasClient(groupApi, source.worktreeId);
      for (const elementId of elementIds) {
        const element = snapshot?.elements.find((el) => el.id === elementId);
        const draft: CanvasPendingDraft = {
          kind: "element-delete",
          elementId,
          payload: { expectedVersion: element?.version ?? 0 },
          savedAt: new Date().toISOString(),
        };
        CanvasDraftStore.save(source.worktreeId, serverCanvas.canvasId, draft);
        try {
          await client.deleteElement(
            serverCanvas.canvasId,
            elementId,
            element?.version ?? 0,
            crypto.randomUUID(),
          );
          CanvasDraftStore.clear(source.worktreeId, serverCanvas.canvasId);
        } catch (error) {
          if (error instanceof CanvasConflictError) await openConflict(error, draft);
          throw error;
        }
      }
      refreshGroup();
    },
    [canWrite, groupApi, openConflict, refreshGroup, serverCanvas, snapshot, source],
  );

  const handleCreateServerCanvas = useCallback(async () => {
    if (!groupApi || source.mode !== "group" || !canCreateCanvas || createServerCanvasPending) return;
    setCreateServerCanvasPending(true);
    try {
      const client = new GroupCanvasClient(groupApi, source.worktreeId);
      await client.createCanvas("Worktree Canvas", crypto.randomUUID());
      refreshGroup();
    } catch {
      setScopeNotice("服务端画布创建失败, 请重试。");
    } finally {
      setCreateServerCanvasPending(false);
    }
  }, [canCreateCanvas, createServerCanvasPending, groupApi, refreshGroup, source]);

  const resolveConflictKeepServer = useCallback(() => {
    if (!conflict || source.mode !== "group" || !serverCanvas) return;
    CanvasDraftStore.clear(source.worktreeId, serverCanvas.canvasId);
    setConflict(null);
    refreshGroup();
  }, [conflict, refreshGroup, serverCanvas, source]);

  // Unified active elements & connectors (works in both group & local mode)
  const rawElements: CanvasElement[] = useMemo(() => {
    if (source.mode === "group") {
      if (!snapshot?.canvas) return [];
      const now = new Date().toISOString();
      return snapshot.elements.map((el) => ({
        ...el,
        entity_ref: el.entity_ref
          ? ({
              ref_type: el.entity_ref.ref_type as CanvasEntityRef["ref_type"],
              ref_id: el.entity_ref.ref_id,
              worktree_id: el.entity_ref.worktree_id,
            } satisfies CanvasEntityRef)
          : undefined,
        created_by: "group",
        created_at: now,
        updated_at: now,
      }));
    }
    return canvas ? canvasElements.filter((e) => e.canvas_id === canvas.id) : [];
  }, [source.mode, snapshot, canvas, canvasElements]);

  const rawConnectors = useMemo(() => {
    if (source.mode === "group") {
      return snapshot?.canvas?.connectors ?? [];
    }
    return canvas ? canvasConnectors.filter((c) => c.canvas_id === canvas.id) : [];
  }, [source.mode, snapshot, canvas, canvasConnectors]);

  const visibleElements = useMemo(
    () => rawElements.filter((e) => elementMatchesUnifiedLayers(e, unifiedLayers)),
    [rawElements, unifiedLayers],
  );
  const visibleElementIds = useMemo(
    () => new Set(visibleElements.map((e) => e.id)),
    [visibleElements],
  );
  const visibleConnectors = useMemo(
    () =>
      rawConnectors.filter(
        (c) => visibleElementIds.has(c.from_element_id) && visibleElementIds.has(c.to_element_id),
      ),
    [rawConnectors, visibleElementIds],
  );

  const selectedElement = useMemo(() => {
    if (selectedIds.length === 0) return null;
    return visibleElements.find((e) => e.id === selectedIds[0]) ?? null;
  }, [visibleElements, selectedIds]);

  // Helper to drop a node (from UnifiedCanvasBar or UnifiedNodePalette)
  const insertNodeOnCanvas = useCallback(
    async (spec: {
      kind: CanvasElementKind;
      width: number;
      height: number;
      content: CanvasElement["content"];
    }) => {
      if (isReadOnly) return;
      const offset = visibleElements.length * 28;
      const x = Math.round(sharedViewport.x + 120 + (offset % 360));
      const y = Math.round(sharedViewport.y + 220 + (offset % 220));
      const z_index = rawElements.length + 1;

      if (source.mode === "group") {
        if (!canWrite) return;
        await handleGroupCreateElement({
          kind: spec.kind,
          x,
          y,
          width: spec.width,
          height: spec.height,
          z_index,
          content: spec.content as Record<string, unknown>,
        });
        return;
      }

      if (!canvas) return;
      const content = { ...spec.content };
      // If adding a fresh task card in local project canvas, also create a real WorkItem in store
      if (
        spec.kind === "work_item_card" &&
        !content.work_item_id &&
        canvas.ref_kind === "project" &&
        canvas.ref_id
      ) {
        const st = useStore.getState();
        const proj = st.projects.find((p) => p.id === canvas.ref_id);
        if (proj) {
          const wiId = st.addWorkItem({
            tenant_id: proj.tenant_id,
            project_id: proj.id,
            title: content.text || "画布新建任务卡",
            kind: "task",
            status: "todo",
            priority: "p2",
            reporter_id: st.identities[0]?.id ?? "usr-001",
            labels: ["canvas"],
          });
          content.work_item_id = wiId;
          const createdWi = useStore.getState().workItems.find((w) => w.id === wiId);
          if (createdWi) {
            ensureStarDomainSubscribers();
            starEventBus.emit("workItem.created", {
              workItem: createdWi,
              projectId: proj.id,
            });
          }
        }
      }

      const now = new Date().toISOString();
      const newId = `el-${globalThis.crypto.randomUUID()}`;
      useStore.getState().addCanvasElement({
        id: newId,
        canvas_id: canvas.id,
        kind: spec.kind,
        x,
        y,
        width: spec.width,
        height: spec.height,
        rotation: 0,
        z_index,
        content,
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: now,
        updated_at: now,
      });
      setSelectedIds([newId]);
    },
    [
      canWrite,
      canvas,
      handleGroupCreateElement,
      isReadOnly,
      rawElements.length,
      sharedViewport.x,
      sharedViewport.y,
      source.mode,
      visibleElements.length,
    ],
  );

  const handleQuickAddNode = useCallback(
    (kind: CanvasElementKind, label: string, color?: string) => {
      const content: CanvasElement["content"] = { text: label, color };
      if (kind === "automation_node") {
        content.flow_kind = "agent";
        content.subtitle = "AGENT STEP";
      } else if (kind === "worktree_node") {
        content.branch_name = label.replace(/^branch:\s*/i, "");
      } else if (kind === "agent_cursor") {
        content.subtitle = "Runtime Bot · 就绪";
      }
      void insertNodeOnCanvas({
        kind,
        width: kind === "sticky_note" ? 180 : 220,
        height: kind === "sticky_note" ? 130 : 84,
        content,
      }).catch(() => undefined);
    },
    [insertNodeOnCanvas],
  );

  const handleAddTemplate = useCallback(
    (tpl: PaletteNodeSpec) => {
      void insertNodeOnCanvas({
        kind: tpl.kind,
        width: tpl.width,
        height: tpl.height,
        content: tpl.content,
      }).catch(() => undefined);
    },
    [insertNodeOnCanvas],
  );

  const handleRunFlow = useCallback(
    (startFromElementId?: string) => {
      setInspectorSection("flow");
      setInspectorOpen(true);
      setLiveNodeStatus({});
      void executeUnifiedCanvasFlow(visibleElements, visibleConnectors, {
        canvasId: id,
        projectId: canvas?.ref_kind === "project" ? canvas.ref_id : undefined,
        worktreeId: source.mode === "group" ? source.worktreeId : undefined,
        startFromElementId,
        runtimeEndpointUrl,
        defaultAgentId: defaultAgentId || undefined,
        onNodeStatus: (elementId, status) =>
          setLiveNodeStatus((prev) => ({ ...prev, [elementId]: status })),
      }).then((res) => {
        setFlowResult(res);
        setLiveNodeStatus(res.nodeStatus);
      });
    },
    [canvas?.ref_id, canvas?.ref_kind, defaultAgentId, id, runtimeEndpointUrl, source, visibleConnectors, visibleElements],
  );

  const { collaborators, lockedByOther, checkNodeWriteLock } = useCanvasCollaboration(
    canvas?.id ?? id,
    selectedElement?.id ?? null,
  );

  const handleUpdateElementContent = useCallback(
    (elementId: string, patch: Partial<CanvasElement["content"]>) => {
      if (source.mode === "group" || isReadOnly) return;
      void checkNodeWriteLock(elementId).then((allowed) => {
        if (!allowed) return;
        useStore.getState().replaceCanvasElementContent(elementId, patch);
      });
    },
    [checkNodeWriteLock, isReadOnly, source.mode],
  );

  const handleDeleteSingleElement = useCallback(
    (elementId: string) => {
      if (isReadOnly) return;
      if (source.mode === "group") {
        void handleGroupDeleteElements([elementId])
          .then(() => setSelectedIds([]))
          .catch(() => undefined);
      } else {
        void checkNodeWriteLock(elementId).then((allowed) => {
          if (!allowed) return;
          useStore.getState().deleteCanvasElement(elementId);
          setSelectedIds([]);
        });
      }
    },
    [checkNodeWriteLock, handleGroupDeleteElements, isReadOnly, source.mode],
  );

  const handleSelectionChange = useCallback((ids: string[]) => {
    setSelectedIds(ids);
    if (ids.length > 0) {
      // Automatically open inspector when user clicks an Agent node to show its tasks
      const picked = rawElements.find((e) => e.id === ids[0]);
      if (picked?.kind === "agent_cursor") {
        setInspectorOpen(true);
      }
    }
  }, [rawElements]);

  const handleOpenWorkItem = useCallback(
    (workItemId: string) => router.push(`/work-item/${encodeURIComponent(workItemId)}`),
    [router],
  );

  const handleDropBranchNode = useCallback(
    (branch: string, repoFullName: string) => {
      void insertNodeOnCanvas({
        kind: "worktree_node",
        width: 240,
        height: 86,
        content: {
          text: `${repoFullName}\nbranch: ${branch}`,
          branch_name: branch,
          repo_full_name: repoFullName,
          color: "#0ea5e9",
        },
      }).catch(() => undefined);
    },
    [insertNodeOnCanvas],
  );

  const renderMainStage = () => {
    if (source.mode === "group") {
      if (groupViewState.mode === "loading") {
        return (
          <div className="h-full grid place-items-center" data-testid="canvas-group-loading">
            <p className="text-sm text-ink-mute">{text.loading}</p>
          </div>
        );
      }
      if (groupViewState.mode === "error") {
        return (
          <div className="h-full flex flex-col items-center justify-center gap-3" data-testid="canvas-group-error">
            <p className="text-sm text-err" data-testid="canvas-group-error-hint">
              {text.loadError(groupViewState.message)}
            </p>
            <button
              type="button"
              data-testid="canvas-group-retry"
              onClick={refreshGroup}
              className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/20"
            >
              {text.retry}
            </button>
          </div>
        );
      }
      if (!snapshot?.canvas) {
        return (
          <div className="h-full flex flex-col items-center justify-center gap-3" data-testid="canvas-group-no-canvas">
            <p className="text-sm text-ink-mute" data-testid="canvas-group-no-canvas-hint">
              {text.noServerCanvas}
            </p>
            {canCreateCanvas && (
              <button
                type="button"
                data-testid="canvas-group-create-canvas"
                disabled={createServerCanvasPending}
                onClick={() => void handleCreateServerCanvas()}
                className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50"
              >
                <Plus size={14} /> {createServerCanvasPending ? text.creatingCanvas : text.createServerCanvas}
              </button>
            )}
          </div>
        );
      }
      return (
        <div className="relative flex-1 min-w-0 h-full overflow-hidden" data-testid="canvas-tab-whiteboard">
          <CanvasView
            key={`group:${snapshot.canvas.canvasId}:${snapshot.canvas.version}`}
            canvas={{
              id: snapshot.canvas.canvasId,
              viewport: sharedViewport,
              frames: snapshot.canvas.frames,
            }}
            elements={visibleElements}
            connectors={visibleConnectors}
            highlightElementId={highlightElementId}
            flowExecutionState={Object.keys(liveNodeStatus).length > 0 ? liveNodeStatus : flowResult?.nodeStatus}
            disableLocalConnectorWrite
            readOnly={!canWrite}
            groupWorkItems={workItems.length > 0 ? workItems : undefined}
            groupWorktrees={worktrees.length > 0 ? worktrees : undefined}
            onViewportChange={handleViewportChange}
            onSelectionChange={handleSelectionChange}
            onCreateElement={canWrite ? handleGroupCreateElement : undefined}
            onElementPositionChange={canWrite ? handleGroupElementPositionChange : undefined}
            onDeleteElements={canWrite ? handleGroupDeleteElements : undefined}
            onOpenWorkItem={handleOpenWorkItem}
          />
          {!canWrite && (
            <p
              className="absolute bottom-10 left-3 z-20 rounded border border-warn/40 bg-warn/10 px-2 py-1 font-mono text-[10px] text-warn"
              data-testid="canvas-group-readonly-hint"
            >
              {text.readOnlyHint}
            </p>
          )}
          {conflict && (
            <div
              className="absolute inset-0 z-40 grid place-items-center bg-bg/70 p-6"
              data-testid="canvas-conflict-dialog"
              role="dialog"
              aria-label={text.conflictTitle}
            >
              <div className="w-full max-w-lg rounded-xl border border-warn/40 bg-bg-card p-4 shadow-soft">
                <h3 className="mb-2 text-sm font-semibold text-warn">{text.conflictTitle}</h3>
                <p className="mb-3 text-xs text-ink-mute">{text.conflictBody}</p>
                <div className="mb-3 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded border border-line p-2" data-testid="canvas-conflict-server">
                    <p className="mb-1 font-mono text-ink-mute">服务端最新</p>
                    <p className="break-all font-mono text-ink">
                      {conflict.code} · {conflict.latest ? `version=${conflict.latest.canvas?.version}` : "不可达"}
                    </p>
                  </div>
                  <div className="rounded border border-line p-2" data-testid="canvas-conflict-draft">
                    <p className="mb-1 font-mono text-ink-mute">本地草稿</p>
                    <p className="break-all font-mono text-ink">
                      {conflict.draft.kind} {conflict.draft.elementId ?? ""} · {conflict.draft.savedAt.slice(0, 19)}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    data-testid="canvas-conflict-keep-server"
                    onClick={resolveConflictKeepServer}
                    className="rounded border border-line bg-bg-soft px-3 py-1.5 text-xs text-ink hover:border-accent hover:text-accent"
                  >
                    {text.keepServer}
                  </button>
                  <button
                    type="button"
                    data-testid="canvas-conflict-keep-both"
                    onClick={() => setConflict(null)}
                    className="rounded border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20"
                  >
                    {text.keepBoth}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (!canvas) {
      return (
        <div
          className="flex-1 h-full flex flex-col items-center justify-center gap-3"
          data-testid="canvas-unbound"
        >
          <p className="text-sm text-ink-mute" data-testid="canvas-unbound-hint">
            画布未接入 — 找不到 {id} 对应的画布 (不再回退 seed 默认画布)
          </p>
          <button
            type="button"
            data-testid="canvas-unbound-create"
            onClick={() => createCanvasLocal({ id, title: `画布 ${id}`, ref_kind: "free" })}
            className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/20"
          >
            <Plus size={14} /> 新建画布
          </button>
        </div>
      );
    }

    return (
      <div className="relative flex-1 min-w-0 h-full overflow-hidden" data-testid="canvas-tab-whiteboard">
        <CanvasView
          canvas={{ ...canvas, viewport: sharedViewport }}
          elements={visibleElements}
          connectors={visibleConnectors}
          highlightElementId={highlightElementId}
          flowExecutionState={Object.keys(liveNodeStatus).length > 0 ? liveNodeStatus : flowResult?.nodeStatus}
          localStoreMode
          readOnly={false}
          groupWorkItems={workItems}
          groupWorktrees={worktrees}
          onViewportChange={handleViewportChange}
          onSelectionChange={handleSelectionChange}
          onUpdateElementContent={handleUpdateElementContent}
          onOpenWorkItem={handleOpenWorkItem}
          onCreateElement={async (input) => {
            const el = {
              id: `el-${globalThis.crypto.randomUUID()}`,
              canvas_id: canvas.id,
              kind: input.kind,
              x: input.x,
              y: input.y,
              width: input.width,
              height: input.height,
              rotation: 0,
              z_index: input.z_index,
              content: input.content,
              locked: false,
              hidden: false,
              created_by: "usr-001",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            useStore.getState().addCanvasElement(el);
            return { id: el.id };
          }}
        />
        <span
          className="absolute bottom-9 left-3 z-20 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[9px] text-warn"
          data-testid="canvas-local-mode-badge"
        >
          {text.localBadge}
        </span>
      </div>
    );
  };

  const canRenderUnifiedBar =
    (source.mode === "local" && Boolean(canvas)) ||
    (source.mode === "group" && groupViewState.mode === "live" && Boolean(snapshot?.canvas));

  return (
    <div className="flex h-full flex-col bg-bg" data-testid="canvas-detail-page">
      {/* Slim Scope & Authority Header (no fragmented canvas tabs, no redundant entry pills) */}
      <div
        className="flex flex-wrap items-center gap-2 border-b border-line bg-bg-card px-3 py-1.5"
        data-testid="canvas-worktree-context"
      >
        <GitBranch size={13} className="shrink-0 text-accent" />
        <CanvasScopeSelector onScopeChange={handleScopeChange} />
        {source.mode === "group" ? (
          <span
            data-testid="canvas-worktree-data-scope"
            className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] text-accent"
          >
            {text.groupBadge(source.worktreeId)}
          </span>
        ) : (
          <span
            data-testid="canvas-worktree-data-scope"
            className="rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[9px] text-warn"
          >
            {text.localBadge}
          </span>
        )}
        {source.mode === "group" && connection === "reconnecting" && (
          <span className="text-xs text-warn" data-testid="canvas-connection-reconnecting">
            {text.reconnecting}
          </span>
        )}
        {source.mode === "group" && snapshot?.permission.canWrite === false && (
          <span className="text-[10px] text-ink-mute" data-testid="canvas-group-readonly-bar">
            {text.readOnlyHint}
          </span>
        )}
        {scopeSyncError && (
          <span className="text-xs text-warn" data-testid="canvas-worktree-context-missing">
            Worktree 上下文未找到 / 未授权读取: {scopeSyncError}
          </span>
        )}
      </div>

      {scopeNotice && (
        <div
          data-testid="canvas-entry-scope-notice"
          className="border-b border-line bg-bg-soft px-3 py-1 font-mono text-[10px] text-ink-mute"
        >
          {scopeNotice}
        </div>
      )}

      {/* Single Unified Control Bar: Semantic Layers + Quick-Add + Flow Run + Palette/Inspector Docks */}
      {canRenderUnifiedBar && (
        <UnifiedCanvasBar
          layers={unifiedLayers}
          onToggleLayer={(key) =>
            setUnifiedLayers((prev) => ({ ...prev, [key]: !prev[key] }))
          }
          onQuickAddNode={handleQuickAddNode}
          onRunFlow={handleRunFlow}
          onSyncAll={
            source.mode === "local" && canvas?.ref_kind === "project" && canvas.ref_id
              ? () => syncProjectToCanvas(canvas.ref_id!)
              : undefined
          }
          paletteOpen={paletteOpen}
          onTogglePalette={() => setPaletteOpen((v) => !v)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          readOnly={isReadOnly}
          elementCount={visibleElements.length}
          connectorCount={visibleConnectors.length}
          collaborators={collaborators}
          lockedByOther={lockedByOther}
        />
      )}

      {/* Single Unified Infinite Canvas Workspace (Optional Left Palette + Infinite Canvas + Optional Right Inspector) */}
      <main className="flex flex-1 min-h-0 overflow-hidden" key={canvasReloadKey}>
        {canRenderUnifiedBar && paletteOpen && (
          <UnifiedNodePalette
            readOnly={isReadOnly}
            onAddTemplate={handleAddTemplate}
            onInsertStarterPipeline={
              source.mode === "local" && canvas && !isReadOnly
                ? () => {
                    insertStarterPipelineTemplate(canvas.id);
                  }
                : undefined
            }
            onClose={() => setPaletteOpen(false)}
          />
        )}

        {renderMainStage()}

        {canRenderUnifiedBar && inspectorOpen && (
          <UnifiedCanvasInspector
            selectedElement={selectedElement}
            activeSection={inspectorSection}
            onChangeSection={setInspectorSection}
            activeProjectId={canvas?.ref_kind === "project" ? canvas.ref_id : undefined}
            readOnly={isReadOnly}
            flowResult={flowResult}
            elements={visibleElements}
            connectors={visibleConnectors}
            onRunFlow={handleRunFlow}
            onFocusElement={(elId) => setHighlightElementId(elId)}
            onUpdateElementContent={source.mode === "local" ? handleUpdateElementContent : undefined}
            onDeleteElement={isReadOnly ? undefined : handleDeleteSingleElement}
            onOpenWorkItem={handleOpenWorkItem}
            onDropBranchNode={isReadOnly ? undefined : handleDropBranchNode}
            onApplyWorkflowTemplate={
              source.mode === "local" && canvas && !isReadOnly
                ? (tpl) => {
                    const st = useStore.getState();
                    const originX = 120 + (visibleElements.length % 4) * 40;
                    const originY = 120 + (visibleElements.length % 4) * 32;
                    const idMap = new Map<string, string>();
                    const nowIso = new Date().toISOString();
                    for (const n of tpl.nodes) {
                      const newId = `cel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
                      idMap.set(n.localId, newId);
                      st.addCanvasElement({
                        id: newId,
                        canvas_id: canvas.id,
                        kind: n.kind,
                        x: originX + n.dx,
                        y: originY + n.dy,
                        width: n.width,
                        height: n.height,
                        rotation: 0,
                        z_index: visibleElements.length + idMap.size,
                        locked: false,
                        hidden: false,
                        content: { ...n.content },
                        created_by: "local-user",
                        created_at: nowIso,
                        updated_at: nowIso,
                      });
                    }
                    for (const edge of tpl.edges) {
                      const fromId = idMap.get(edge.fromLocalId);
                      const toId = idMap.get(edge.toLocalId);
                      if (fromId && toId) {
                        st.addCanvasConnector({
                          id: `ccn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                          canvas_id: canvas.id,
                          from_element_id: fromId,
                          to_element_id: toId,
                          from_port: edge.fromPort ?? "output",
                          to_port: edge.toPort ?? "input",
                          kind: "dependency",
                          routing: "curved",
                          arrow_start: false,
                          arrow_end: true,
                          color: edge.color ?? "#38bdf8",
                          width: 2,
                        });
                      }
                    }
                  }
                : undefined
            }
            onClose={() => setInspectorOpen(false)}
          />
        )}
      </main>
    </div>
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof CanvasReadOnlyError) return "当前会话对画布只读。";
  if (error instanceof CanvasDisconnectedError) return "无法连接 Group Canvas 服务, 请检查网络。";
  return error instanceof Error ? error.message : "Group Canvas 请求失败。";
}
