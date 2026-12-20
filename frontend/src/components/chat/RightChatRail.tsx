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

import { useEffect, useState } from "react";
import { MessageSquare, PanelRightClose, PanelRightOpen, Braces, MessagesSquare } from "lucide-react";
import { clsx } from "clsx";
import { SideChatPanel } from "./SideChatPanel";
import { useChatStore, CHAT_MODELS, type ChatEffort } from "@/lib/chat/chatStore";
import { MODEL_SOURCE_LABELS, useAvailableModels } from "@/lib/providers/useAvailableModels";
import { ContextPanel, estimateTokens } from "@/components/agent/ContextPanel";
import { DmCenterPanel } from "@/components/chat/DmCenterPanel";
import { useTranslation } from "@/lib/i18n";

export function RightChatRail() {
  const { t } = useTranslation();
  const topics = useChatStore((s) => s.topics);
  const chatScope = useChatStore((s) => s.chatScope);
  const setChatScope = useChatStore((s) => s.setChatScope);
  const activeTopicId = useChatStore((s) => s.activeTopicId);
  const compressContext = useChatStore((s) => s.compressContext);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [dmOpen, setDmOpen] = useState(false);
  const [lastCompactSummary, setLastCompactSummary] = useState<string | null>(null);

  const activeTopic = topics.find((tp) => tp.id === activeTopicId) ?? null;
  const activeTopicMessages = (activeTopic?.messages ?? []).map((msg) => ({
    id: msg.id,
    role: msg.authorKind,
    content: msg.text,
    timestamp: msg.at,
  }));
  const ctxTokenEstimate = activeTopicMessages.reduce((sum, m) => sum + estimateTokens(m.content), 0);
  const compactContext = async () => {
    if (!activeTopic) return;
    const report = compressContext(activeTopic.id, 10);
    setLastCompactSummary(
      report.foldedCount > 0
        ? `已折叠 ${report.foldedCount} 条，节省 ≈${report.savedTokens} tokens`
        : "上下文仍在保留窗口内，无需折叠",
    );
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
      // 顶端内容 (AppHeader) 随展开/折叠自适应排版
      document.documentElement.style.setProperty("--chat-rail-w", next ? "320px" : "56px");
      return next;
    });
  };

  // 初始化 CSS 变量 (恢复持久化状态)
  useEffect(() => {
    document.documentElement.style.setProperty("--chat-rail-w", open ? "320px" : "56px");
    return () => {
      document.documentElement.style.removeProperty("--chat-rail-w");
    };
  }, [open]);

  const agentSettings = useChatStore((s) => s.agentSettings);
  const setAgentSettings = useChatStore((s) => s.setAgentSettings);
  const dynamicModels = useAvailableModels(open);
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
        // per 2026-11-15 用户发令: 右侧聊天栏顶格 (fixed top-0 顶到视口最顶, 不被 header 挤压)
        "fixed top-0 right-0 z-40 h-screen border-l-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))]/95 backdrop-blur-xl flex flex-col transition-all duration-200",
        open ? "w-80" : "w-14",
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
            data-testid="chat-rail-dm-toggle"
            onClick={() => setDmOpen((v) => !v)}
            className="cel-btn-3d flex w-full items-center gap-1.5 px-2.5 py-1.5 text-[9px] font-semibold text-ink-dim hover:text-accent"
          >
            <MessagesSquare size={11} />
            即时通信
            <span className="ml-auto text-[8px] text-ink-mute">{dmOpen ? "收起" : "展开"}</span>
          </button>
          {dmOpen && (
            <div className="max-h-80 overflow-hidden border-t border-line" data-testid="chat-rail-dm-panel">
              <DmCenterPanel />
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
