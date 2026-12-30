/*
@cypher schema=1 source_sha256=08325aafdcd95276724f475a938e85a4af7fe8ffc0e085f66d3552854abf9f2e
MERGE (self:File {path:"frontend/src/components/chat/RightChatRail.tsx"})
MERGE (rail:Symbol {id:"frontend/src/components/chat/RightChatRail.tsx::RightChatRail",kind:"component"})
MERGE (panel:Symbol {id:"frontend/src/components/chat/SideChatPanel.tsx::SideChatPanel",kind:"component"})
MERGE (self)-[:DEFINES]->(rail)
MERGE (self)-[:IMPORTS]->(panel)
@endcypher
*/
"use client";

// =====================================================================
// RightChatRail — 全局右侧可折叠聊天栏 (per 2026-11-14 用户发令:
//   "右侧的可折叠聊天栏位……所有界面都要")
//   折叠态: 56px 边条 (图标 + 未读徽标 + 展开按钮)
//   展开态: w-80 聊天面板 (任务卡聊天/全局聊天, 复用 chatStore)
//   状态持久化 localStorage
// =====================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, PanelRightClose, PanelRightOpen, Braces, MessagesSquare, RefreshCw, ListTodo, Share2, ShieldCheck } from "lucide-react";
import { clsx } from "clsx";
import { SideChatPanel } from "./SideChatPanel";
import { useChatStore, CHAT_MODELS, type ChatEffort } from "@/lib/chat/chatStore";
import { MODEL_SOURCE_LABELS, useAvailableModels } from "@/lib/providers/useAvailableModels";
import { ContextPanel, estimateTokens } from "@/components/agent/ContextPanel";
import { ApprovalCard } from "@/components/agent/ApprovalCard";
import type { ApprovalTicket, ShadowCheckpoint } from "@/lib/agent/approvalCheckpoint";
import {
  TranscriptArchive,
  compactContextTwoTierAsync,
  type InternalContext,
  type InternalMessage,
} from "@/lib/agent/transcriptArchive";
import { summarizeArchivedTurnsWithFastTier } from "@/lib/agent/liveChatClient";
import { DmCenterPanel } from "@/components/chat/DmCenterPanel";
import { getSession } from "@/lib/auth";
import { getBackendTarget } from "@/lib/backendTarget";
import { useTranslation } from "@/lib/i18n";

function buildSessionAuthHeaders(
  extra?: Record<string, string>,
  includeTenantHeader = false,
): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const session = getSession();
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }
  if (includeTenantHeader && session?.payload.tenant_id) {
    headers["x-star-tenant-id"] = session.payload.tenant_id;
  }
  return headers;
}

function getApprovalsEndpoint(): { url: string; isLocal: boolean } {
  const target = getBackendTarget();
  if (target.mode === "local") {
    return {
      url: `${target.localOrigin}/api/v1/runtime/approvals`,
      isLocal: true,
    };
  }
  return {
    url: "/api/agent/approvals",
    isLocal: false,
  };
}

function unwrapApprovalsPayload<T>(raw: unknown): T {
  if (raw && typeof raw === "object" && "data" in raw) {
    const wrapped = (raw as { data?: unknown }).data;
    if (wrapped && typeof wrapped === "object") {
      return wrapped as T;
    }
  }
  return (raw ?? {}) as T;
}

function computeChatRailCssWidth(isOpen: boolean): string {
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    return "0px";
  }
  return isOpen ? "320px" : "56px";
}

export function RightChatRail() {
  const { t } = useTranslation();
  const topics = useChatStore((s) => s.topics);
  const chatScope = useChatStore((s) => s.chatScope);
  const setChatScope = useChatStore((s) => s.setChatScope);
  const activeTopicId = useChatStore((s) => s.activeTopicId);
  const compressContext = useChatStore((s) => s.compressContext);
  const todosByTopic = useChatStore((s) => s.todosByTopic);
  const sharedFacts = useChatStore((s) => s.sharedFacts);
  const addTodo = useChatStore((s) => s.addTodo);
  const toggleTodoStatus = useChatStore((s) => s.toggleTodoStatus);
  const reopenOrReconnectTopic = useChatStore((s) => s.reopenOrReconnectTopic);
  const publishSharedFact = useChatStore((s) => s.publishSharedFact);
  const pullSharedFactIntoTopic = useChatStore((s) => s.pullSharedFactIntoTopic);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [dmOpen, setDmOpen] = useState(false);
  const [todoHubOpen, setTodoHubOpen] = useState(false);
  const [newTodoText, setNewTodoText] = useState("");
  const [newFactText, setNewFactText] = useState("");
  const [lastCompactSummary, setLastCompactSummary] = useState<string | null>(null);
  const [reconnectNotice, setReconnectNotice] = useState<string | null>(null);
  const [approvalTickets, setApprovalTickets] = useState<ApprovalTicket[]>([]);
  const [shadowCheckpoints, setShadowCheckpoints] = useState<ShadowCheckpoint[]>([]);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalNotice, setApprovalNotice] = useState<string | null>(null);

  const fetchApprovals = useCallback(async () => {
    setApprovalLoading(true);
    setApprovalNotice(null);
    const endpoint = getApprovalsEndpoint();
    try {
      const res = await fetch(endpoint.url, {
        credentials: endpoint.isLocal ? "same-origin" : "include",
        headers: buildSessionAuthHeaders(undefined, endpoint.isLocal),
      });
      if (res.status === 401) {
        setApprovalTickets([]);
        setShadowCheckpoints([]);
        setApprovalNotice("请先登录后查看待审批项与 Shadow 快照");
        return;
      }
      if (!res.ok) {
        setApprovalNotice(`加载审批列表失败 (${res.status})`);
        return;
      }
      const raw = (await res.json()) as unknown;
      const data = unwrapApprovalsPayload<{
        tickets?: ApprovalTicket[];
        checkpoints?: ShadowCheckpoint[];
      }>(raw);
      setApprovalTickets(Array.isArray(data.tickets) ? data.tickets : []);
      setShadowCheckpoints(Array.isArray(data.checkpoints) ? data.checkpoints : []);
    } catch {
      setApprovalNotice("无法连接审批服务");
    } finally {
      setApprovalLoading(false);
    }
  }, []);

  useEffect(() => {
    if (todoHubOpen) {
      void fetchApprovals();
    }
  }, [todoHubOpen, fetchApprovals]);

  const postApprovalAction = useCallback(
    async <T extends { message?: string }>(
      payload: Record<string, unknown>,
      fallbackErr: string,
    ): Promise<T | null> => {
      setApprovalNotice(null);
      const endpoint = getApprovalsEndpoint();
      try {
        const res = await fetch(endpoint.url, {
          method: "POST",
          credentials: endpoint.isLocal ? "same-origin" : "include",
          headers: buildSessionAuthHeaders({ "Content-Type": "application/json" }, endpoint.isLocal),
          body: JSON.stringify(payload),
        });
        const raw = (await res.json().catch(() => ({}))) as unknown;
        if (!res.ok) {
          const errObj =
            raw && typeof raw === "object" && "error" in raw && typeof (raw as { error?: unknown }).error === "object"
              ? ((raw as { error?: { message?: string } }).error ?? {})
              : (raw as { message?: string });
          setApprovalNotice(errObj.message ?? `${fallbackErr} (${res.status})`);
          return null;
        }
        return unwrapApprovalsPayload<T>(raw);
      } catch {
        setApprovalNotice(fallbackErr);
        return null;
      }
    },
    [],
  );

  const handleApproveTicket = useCallback(
    async (approvedTicket: ApprovalTicket) => {
      const data = await postApprovalAction<{
        ticket?: ApprovalTicket;
        oneTimeToken?: string;
        message?: string;
      }>({ action: "approve", ticketId: approvedTicket.ticketId }, "批准请求失败");
      if (!data?.ticket) return;
      const nextTicket: ApprovalTicket = {
        ...data.ticket,
        oneTimeToken: data.oneTimeToken ?? null,
      };
      setApprovalTickets((prev) =>
        prev.map((item) => (item.ticketId === nextTicket.ticketId ? nextTicket : item)),
      );
      setApprovalNotice("已批准并签发一次性令牌");
    },
    [postApprovalAction],
  );

  const handleRejectTicket = useCallback(
    async (rejectedTicket: ApprovalTicket) => {
      const data = await postApprovalAction<{ ticket?: ApprovalTicket; message?: string }>(
        { action: "reject", ticketId: rejectedTicket.ticketId },
        "拒绝请求失败",
      );
      if (!data?.ticket) return;
      const updatedTicket = data.ticket;
      setApprovalTickets((prev) =>
        prev.map((item) => (item.ticketId === updatedTicket.ticketId ? updatedTicket : item)),
      );
      setApprovalNotice("已拒绝审批请求");
    },
    [postApprovalAction],
  );

  const handleRollbackCheckpoint = useCallback(
    async (checkpoint: ShadowCheckpoint) => {
      const data = await postApprovalAction<{ checkpoint?: ShadowCheckpoint; message?: string }>(
        { action: "rollback", checkpointId: checkpoint.checkpointId },
        "回滚快照请求失败",
      );
      if (!data?.checkpoint) return;
      const updatedCheckpoint = data.checkpoint;
      setShadowCheckpoints((prev) =>
        prev.map((item) =>
          item.checkpointId === updatedCheckpoint.checkpointId ? updatedCheckpoint : item,
        ),
      );
      setApprovalNotice(`已回滚 Shadow 快照 ${updatedCheckpoint.gitRef}`);
    },
    [postApprovalAction],
  );

  const pendingApprovalCount = approvalTickets.filter((tkt) => tkt.status === "pending").length;

  const activeTopic = topics.find((tp) => tp.id === activeTopicId) ?? null;
  const activeTodos = activeTopic ? (todosByTopic[activeTopic.id] ?? []) : [];
  const pendingTodoCount = activeTodos.filter((t) => t.status !== "done").length;
  const activeTopicMessages = (activeTopic?.messages ?? []).map((msg) => ({
    id: msg.id,
    role: msg.authorKind,
    content: msg.text,
    timestamp: msg.at,
  }));
  const ctxTokenEstimate = activeTopicMessages.reduce((sum, m) => sum + estimateTokens(m.content), 0);
  const transcriptArchiveRef = useRef<TranscriptArchive | null>(null);
  if (!transcriptArchiveRef.current) {
    transcriptArchiveRef.current = new TranscriptArchive();
  }
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    setLastCompactSummary(null);
  }, [activeTopicId]);

  const compactContext = async () => {
    if (!activeTopic) return;
    const targetTopicId = activeTopic.id;
    const internalMessages: InternalMessage[] = activeTopic.messages.map((msg, idx) => ({
      id: msg.id,
      role:
        msg.authorKind === "system"
          ? "system"
          : msg.authorKind === "agent"
            ? "assistant"
            : "user",
      content: msg.text,
      seq: msg.sequence ?? idx + 1,
    }));
    const internalContext: InternalContext = {
      messages: internalMessages,
      tools: [],
      tokenEstimate: ctxTokenEstimate,
    };
    const twoTier = await compactContextTwoTierAsync(
      getSession()?.payload.tenant_id ?? "default",
      targetTopicId,
      internalContext,
      {
        maxContextTokens: Math.max(1, ctxTokenEstimate),
        compactTriggerRatioPct: 1,
        keepRecentMessages: 10,
        maxToolOutputChars: 1200,
        preservePmAnchors: true,
      },
      transcriptArchiveRef.current!,
      {
        summarizeAsync: (turns) => summarizeArchivedTurnsWithFastTier(turns),
      },
    );
    if (!mountedRef.current || useChatStore.getState().activeTopicId !== targetTopicId) {
      return;
    }
    const report = compressContext(targetTopicId, 10);
    const archivedCount = twoTier.report.archivedCount || report.foldedCount;
    const savedTokens = Math.max(twoTier.report.savedTokens, report.savedTokens);
    if (archivedCount > 0) {
      const refsHint =
        twoTier.report.preservedRefs.length > 0
          ? `，保留 ${twoTier.report.preservedRefs.length} 处引用`
          : "";
      setLastCompactSummary(
        `已归档折叠 ${archivedCount} 条，节省 ≈${savedTokens} tokens${refsHint}`,
      );
    } else {
      setLastCompactSummary("上下文仍在保留窗口内，无需折叠");
    }
  };

const [open, setOpen] = useState(false);

  // 持久化展开状态
  useEffect(() => {
    try {
      const saved = localStorage.getItem("star-chat-rail-open");
      if (saved !== null) setOpen(saved === "1");
    } catch {
      /* ignore */
    }
  }, []);
  const toggle = () => {
    setOpen((v) => {
      const next = !v;
      try {
        localStorage.setItem("star-chat-rail-open", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      // 顶端内容 (AppHeader) 随展开/折叠自适应排版（移动端覆盖不挤压主内容区）
      document.documentElement.style.setProperty("--chat-rail-w", computeChatRailCssWidth(next));
      return next;
    });
  };

  // 初始化 CSS 变量 (恢复持久化状态) 并响应视口变化
  useEffect(() => {
    const syncWidth = () => {
      document.documentElement.style.setProperty("--chat-rail-w", computeChatRailCssWidth(open));
    };
    syncWidth();
    window.addEventListener("resize", syncWidth);
    return () => {
      window.removeEventListener("resize", syncWidth);
      document.documentElement.style.removeProperty("--chat-rail-w");
    };
  }, [open]);

  const agentSettings = useChatStore((s) => s.agentSettings);
  const setAgentSettings = useChatStore((s) => s.setAgentSettings);
  const dynamicModels = useAvailableModels(open);
  useEffect(() => {
    const liveModels = dynamicModels.filter((m) => m.source !== "builtin");
    if (liveModels.length === 0) return;
    if (!liveModels.some((m) => m.id === agentSettings.model)) {
      setAgentSettings({ model: liveModels[0].id });
    }
  }, [dynamicModels, agentSettings.model, setAgentSettings]);
  const modelOptions = (() => {
    const seen = new Set<string>();
    const list: { id: string; label: string }[] = [];
    for (const m of dynamicModels) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      list.push({
        id: m.id,
        label:
          m.source === "doubao_work" || m.source === "workbuddy"
            ? `${MODEL_SOURCE_LABELS[m.source]} · ${m.name}`
            : `${m.providerName} · ${m.id}`,
      });
    }
    for (const id of CHAT_MODELS) {
      if (seen.has(id)) continue;
      seen.add(id);
      list.push({ id, label: id });
    }
    return list;
  })();

  const totalMessages = topics.reduce((acc, t) => acc + t.messages.length, 0);

  return (
    <div
      data-testid="right-chat-rail"
      className={clsx(
        // per 2026-11-15 用户发令: 右侧聊天栏顶格 (fixed top-0 顶到视口最顶, 不被 header 挤压); 移动端避让顶栏与底栏
        "fixed right-0 z-40 border-l-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))]/95 backdrop-blur-xl flex flex-col transition-all duration-200",
        open
          ? "w-80 top-12 bottom-14 md:top-0 md:bottom-0 md:h-screen"
          : "w-14 top-0 h-screen",
      )}
    >
      {/* 顶部 header 行: 占满上方空间 (per 2026-11-14 用户发令) */}
      <div className="shrink-0 border-b-2 border-[var(--cel-ink,var(--color-border))] flex items-center justify-between px-3 py-2.5 bg-[var(--cel-surface-card,var(--color-surface-2))]">
        {open ? (
          <>
            <span className="text-xs font-black tracking-wide text-[var(--cel-text-primary,var(--color-text))] flex items-center gap-2">
              <MessageSquare size={13} className="text-[var(--cel-gold,var(--color-accent))]" /> 聊天
            </span>
            <button
              type="button"
              onClick={toggle}
              data-testid="chat-rail-collapse"
              aria-label="折叠聊天栏"
              title="折叠聊天栏"
              className="cel-btn-3d p-1 rounded border border-line/60 bg-bg-soft hover:bg-bg-card text-ink-mute hover:text-accent transition-all"
            >
              <PanelRightClose size={14} />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={toggle}
            data-testid="chat-rail-expand"
            aria-label="展开聊天栏"
            title="展开聊天栏"
            className="cel-btn-3d flex flex-col items-center gap-2 w-full py-2.5 rounded-lg border border-line/60 bg-bg-soft text-ink-mute hover:text-accent hover:bg-accent/10 transition-all"
          >
            {/* 折叠/展开按钮在上 (用户一眼识别) */}
            <PanelRightOpen size={14} />
            {/* 聊天图标在下 (带未读徽标) */}
            <span className="relative">
              <MessageSquare size={16} />
              {totalMessages > 0 && (
                <span
                  data-testid="chat-rail-badge"
                  className="absolute -top-1.5 -right-1.5 min-w-[14px] h-3.5 rounded-full bg-err text-white text-[8px] font-mono grid place-items-center px-0.5"
                >
                  {totalMessages > 99 ? "99+" : totalMessages}
                </span>
              )}
            </span>
          </button>
        )}
      </div>

      {/* Agent 设置行 (per 2026-11-15: 主流 agent 功能 — 模型/effort/思考模式/自动模式) */}
      {open && (
        <div
          className="shrink-0 border-b border-line bg-bg-card px-2 py-1.5 space-y-1"
          data-testid="chat-rail-agent-settings"
        >
          <div className="flex items-center gap-1">
            <label className="w-10 shrink-0 text-[9px] font-mono uppercase tracking-wider text-ink-mute">模型</label>
            <select
              value={agentSettings.model}
              onChange={(e) => setAgentSettings({ model: e.target.value })}
              data-testid="chat-rail-model"
              className="h-6 flex-1 min-w-0 rounded border border-line bg-bg-soft px-1.5 text-[10px] text-ink focus:border-accent focus:outline-none"
            >
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1">
            <label className="w-10 shrink-0 text-[9px] font-mono uppercase tracking-wider text-ink-mute">Effort</label>
            <select
              value={agentSettings.effort}
              onChange={(e) => setAgentSettings({ effort: e.target.value as ChatEffort })}
              data-testid="chat-rail-effort"
              className="h-6 flex-1 min-w-0 rounded border border-line bg-bg-soft px-1.5 text-[10px] text-ink focus:border-accent focus:outline-none"
            >
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAgentSettings({ thinkingMode: !agentSettings.thinkingMode })}
              aria-pressed={agentSettings.thinkingMode}
              data-active={agentSettings.thinkingMode ? "true" : "false"}
              data-testid="chat-rail-thinking"
              className={`ui-3d-chip flex-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-all ${agentSettings.thinkingMode ? "border-accent bg-accent/15 text-accent font-bold" : "border-line text-ink-mute hover:text-ink"}`}
            >
              思考模式 {agentSettings.thinkingMode ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={() => setAgentSettings({ autoMode: !agentSettings.autoMode })}
              aria-pressed={agentSettings.autoMode}
              data-active={agentSettings.autoMode ? "true" : "false"}
              data-testid="chat-rail-automode"
              className={`ui-3d-chip flex-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-all ${agentSettings.autoMode ? "border-accent bg-accent/15 text-accent font-bold" : "border-line text-ink-mute hover:text-ink"}`}
            >
              自动模式 {agentSettings.autoMode ? "ON" : "OFF"}
            </button>
          </div>
          <div className="relative flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              data-testid="chat-rail-context-toggle"
              onClick={() => setCtxOpen((v) => !v)}
              className="ui-3d-chip flex flex-1 items-center justify-between rounded border border-line bg-bg-soft px-1.5 py-0.5 text-[9px] text-ink-dim hover:border-accent hover:text-accent"
            >
              <span className="flex items-center gap-1">
                <Braces size={10} /> 上下文 ≈{ctxTokenEstimate}t
              </span>
              <span className="font-mono text-[8px] text-ink-mute">
                删除:{agentSettings.deletePolicy === "deny" ? "禁" : agentSettings.deletePolicy === "scoped_allow" ? "限" : "审"}
              </span>
            </button>
            {ctxOpen && (
              <ContextPanel
                messages={activeTopicMessages}
                maxContextTokens={agentSettings.maxContextTokens ?? 160_000}
                autoCompactThresholdPct={agentSettings.autoCompactThresholdPct ?? 75}
                lastCompactionSummary={lastCompactSummary}
                onCompact={activeTopic ? compactContext : undefined}
                onClose={() => setCtxOpen(false)}
              />
            )}
          </div>
        </div>
      )}

      {/* 用户间即时通信 (IM1.0 对齐 — DM/群聊) */}
      {open && (
        <div className="shrink-0 border-b border-line bg-bg-card">
          <button
            type="button"
            data-testid="chat-rail-todo-hub-toggle"
            onClick={() => setTodoHubOpen((v) => !v)}
            className="cel-btn-3d flex w-full items-center gap-1.5 px-2.5 py-1.5 text-[9px] font-semibold text-ink-dim hover:text-accent border-b border-line/60"
          >
            <ListTodo size={11} />
            Todo / 重连重开 · 跨会话同步
            <span className="ml-auto font-mono text-[8px] text-ink-mute">
              待办:{pendingTodoCount} · 事实:{sharedFacts.length}
            </span>
          </button>
          {todoHubOpen && (
            <div
              data-testid="chat-rail-todo-hub"
              className="max-h-[60vh] overflow-y-auto border-b border-line bg-bg-soft/40 p-2 space-y-2 text-[10px]"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9px] text-ink-mute">
                  当前话题 Todo ({pendingTodoCount}/{activeTodos.length})
                </span>
                <button
                  type="button"
                  data-testid="chat-rail-reconnect-btn"
                  disabled={!activeTopic}
                  onClick={() => {
                    if (!activeTopic) return;
                    const res = reopenOrReconnectTopic(activeTopic.id, "user_reopen");
                    setReconnectNotice(`已重连/重开 #${res.reconnectCount}（保留 ${res.pendingTodos} 条待办）`);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-accent/50 bg-accent/10 px-1.5 py-0.5 text-[9px] font-semibold text-accent hover:bg-accent/20 disabled:opacity-40"
                >
                  <RefreshCw size={9} /> 重连 / 重开任务
                </button>
              </div>
              {reconnectNotice && (
                <p className="text-[9px] text-ok" data-testid="chat-rail-reconnect-notice">
                  {reconnectNotice}
                </p>
              )}
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newTodoText}
                  onChange={(e) => setNewTodoText(e.target.value)}
                  placeholder="添加任务 Todo（断线重连自动保留）"
                  className="input h-6 flex-1 px-1.5 text-[10px]"
                />
                <button
                  type="button"
                  disabled={!activeTopic || !newTodoText.trim()}
                  onClick={() => {
                    if (!activeTopic || !newTodoText.trim()) return;
                    addTodo(activeTopic.id, newTodoText);
                    setNewTodoText("");
                  }}
                  className="rounded border border-line bg-bg-card px-2 text-[9px] hover:border-accent disabled:opacity-40"
                >
                  +Todo
                </button>
              </div>
              {activeTodos.length > 0 && (
                <ul className="max-h-24 space-y-1 overflow-y-auto">
                  {activeTodos.map((item) => (
                    <li key={item.id} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => activeTopic && toggleTodoStatus(activeTopic.id, item.id)}
                        className="rounded border border-line px-1 py-0.5 font-mono text-[8px] text-ink-mute hover:border-accent"
                      >
                        {item.status === "done" ? "✓" : item.status === "in_progress" ? "▶" : "○"}
                      </button>
                      <span className={item.status === "done" ? "line-through text-ink-mute truncate" : "text-ink truncate"}>
                        {item.title}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-line/60 pt-1.5 space-y-1">
                <div className="flex items-center gap-1 font-mono text-[9px] text-ink-mute">
                  <Share2 size={9} /> 跨会话共享事实 / 信息同步
                </div>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={newFactText}
                    onChange={(e) => setNewFactText(e.target.value)}
                    placeholder="发布本会话结论供其他会话 Agent 获取"
                    className="input h-6 flex-1 px-1.5 text-[10px]"
                  />
                  <button
                    type="button"
                    disabled={!activeTopic || !newFactText.trim()}
                    onClick={() => {
                      if (!activeTopic || !newFactText.trim()) return;
                      publishSharedFact(activeTopic.id, "PM-L0", newFactText, ["pm"]);
                      setNewFactText("");
                    }}
                    className="rounded border border-line bg-bg-card px-2 text-[9px] hover:border-accent disabled:opacity-40"
                  >
                    发布
                  </button>
                </div>
                {sharedFacts.slice(0, 3).map((fact) => (
                  <div
                    key={fact.id}
                    className="flex items-center justify-between gap-1 rounded bg-bg-card px-1.5 py-1 text-[9px]"
                  >
                    <span className="truncate text-ink-dim">
                      [{fact.fromTopicTitle}] {fact.summary}
                    </span>
                    {activeTopic && fact.fromTopicId !== activeTopic.id && (
                      <button
                        type="button"
                        onClick={() => pullSharedFactIntoTopic(activeTopic.id, fact.id)}
                        className="shrink-0 rounded border border-accent/40 px-1 text-[8px] text-accent hover:bg-accent/10"
                      >
                        拉入上下文
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div
                data-testid="chat-rail-approval-section"
                className="border-t border-line/60 pt-1.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1 font-mono text-[9px] text-ink-mute">
                  <span className="flex items-center gap-1">
                    <ShieldCheck size={9} /> 待审批 / Shadow 快照 ({pendingApprovalCount})
                  </span>
                  <button
                    type="button"
                    data-testid="chat-rail-approval-refresh"
                    disabled={approvalLoading}
                    onClick={() => void fetchApprovals()}
                    className="inline-flex items-center gap-0.5 rounded border border-line bg-bg-card px-1.5 py-0.5 text-[8px] text-ink-dim hover:border-accent hover:text-accent disabled:opacity-40"
                  >
                    <RefreshCw size={8} className={approvalLoading ? "animate-spin" : undefined} />
                    刷新
                  </button>
                </div>
                {approvalNotice && (
                  <p className="text-[9px] text-ink-dim" data-testid="chat-rail-approval-notice">
                    {approvalNotice}
                  </p>
                )}
                {approvalTickets.length === 0 ? (
                  <p className="text-[9px] text-ink-mute">
                    {approvalLoading ? "正在加载待审批项..." : "暂无待审批操作"}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {approvalTickets.map((ticket) => {
                      const matchedCheckpoint = shadowCheckpoints.find(
                        (cp) => cp.sessionId === ticket.sessionId,
                      );
                      return (
                        <ApprovalCard
                          key={ticket.ticketId}
                          ticket={ticket}
                          checkpoint={matchedCheckpoint}
                          onApprove={(approved) => void handleApproveTicket(approved)}
                          onReject={(rejected) => void handleRejectTicket(rejected)}
                          onRollback={(cp) => void handleRollbackCheckpoint(cp)}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          <button
            type="button"
            data-testid="chat-rail-dm-toggle"
            onClick={() => setDmOpen((v) => !v)}
            className="cel-btn-3d flex w-full items-center gap-1.5 px-2.5 py-1.5 text-[9px] font-semibold text-ink-dim hover:text-accent"
          >
            <MessagesSquare size={11} />
            即时通信
            <span className="ml-auto text-[8px] text-ink-mute">{dmOpen ? "收起" : "展开"}</span>
          </button>
          {dmOpen && (
            <div className="h-80 overflow-hidden border-t border-line" data-testid="chat-rail-dm-panel">
              <DmCenterPanel compact />
            </div>
          )}
        </div>
      )}

      {/* 范围切换器 (per 2026-11-15 任务: 展开面板顶部, 清楚展示当前范围) */}
      {open && (
        <div
          className="shrink-0 border-b border-line bg-bg-card px-2 py-1.5"
          data-testid="chat-rail-scope-bar"
        >
          <div className="flex items-center gap-1.5 rounded-lg bg-bg-soft p-1" role="group" aria-label="聊天范围">
            <button
              type="button"
              onClick={() => setChatScope("WORKTREE")}
              data-testid="chat-rail-scope-worktree"
              aria-pressed={chatScope === "WORKTREE"}
              data-active={chatScope === "WORKTREE" ? "true" : "false"}
              className={clsx(
                "ui-3d-chip flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-all",
                chatScope === "WORKTREE"
                  ? "bg-accent text-white shadow-sm font-bold"
                  : "text-ink-dim hover:text-ink",
              )}
            >
              {t.chatScope.worktree}
            </button>
            <button
              type="button"
              onClick={() => setChatScope("GLOBAL")}
              data-testid="chat-rail-scope-global"
              aria-pressed={chatScope === "GLOBAL"}
              data-active={chatScope === "GLOBAL" ? "true" : "false"}
              className={clsx(
                "ui-3d-chip flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-all",
                chatScope === "GLOBAL"
                  ? "bg-accent text-white shadow-sm font-bold"
                  : "text-ink-dim hover:text-ink",
              )}
            >
              {t.chatScope.global}
            </button>
          </div>
          <p className="mt-1 px-0.5 text-[9px] leading-relaxed text-ink-mute" data-testid="chat-rail-scope-label">
            {chatScope === "WORKTREE"
              ? t.chatScope["label.worktree"]
              : t.chatScope["label.global"]}
          </p>
        </div>
      )}

      {/* 聊天面板 */}
      {open && (
        <div className="flex-1 min-h-0" data-testid="chat-rail-panel">
          <SideChatPanel compact />
        </div>
      )}
    </div>
  );
}
