// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import {
  Bot,
  Clock,
  Code2,
  ExternalLink,
  FileText,
  FolderGit2,
  GitBranch,
  Globe,
  KanbanSquare,
  Merge,
  Play,
  Plus,
  Repeat,
  Search,
  ShieldCheck,
  Split,
  StickyNote,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import type {
  CanvasConnector,
  CanvasElement,
  CanvasElementKind,
  WorkItem,
  WorkItemStatus,
} from "@/types/ids";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { starEventBus } from "@/lib/events/starEventBus";
import { ensureStarDomainSubscribers } from "@/lib/events/registerDefaultSubscribers";
import { StatusPill } from "@/components/StatusPill";
import type { UnifiedFlowRunResult } from "@/lib/canvas/unifiedFlowRunner";
import { FLOW_NODE_REGISTRY } from "@/lib/canvas/flowNodeRegistry";
import type { SavedCanvasWorkflowTemplate } from "@/lib/canvas/workflowTemplateStore";
import {
  CanvasFlowOverviewPanel,
  SelectedFlowNodeEditor,
} from "@/components/canvas/CanvasFlowInspector";
import {
  CanvasAgentOverviewPanel,
  CanvasGitOverviewPanel,
} from "@/components/canvas/CanvasGitAgentInspector";

export interface PaletteNodeSpec {
  id: string;
  category: "miro" | "flow" | "git" | "agent";
  label: string;
  subtitle: string;
  kind: CanvasElementKind;
  width: number;
  height: number;
  content: CanvasElement["content"];
}

const FLOW_PALETTE_SUBTITLES: Record<string, { id: string; subtitle: string; text: string }> = {
  trigger: { id: "tpl-flow-trigger", subtitle: "新任务 / PR / 定时", text: "触发器 · 任务/PR 事件" },
  agent: { id: "tpl-flow-agent", subtitle: "调用 Runtime Agent", text: "AI Agent 执行任务" },
  "if-else": { id: "tpl-flow-ifelse", subtitle: "表达式路由", text: "条件判断 · status == ok" },
  switch: { id: "tpl-flow-switch", subtitle: "按类型分发", text: "多路分发 · Switch" },
  "for-loop": { id: "tpl-flow-loop", subtitle: "蜂群并发 / 迭代", text: "循环处理 · For Loop" },
  merge: { id: "tpl-flow-merge", subtitle: "多路结果合并", text: "汇聚结果 · Merge" },
  code: { id: "tpl-flow-code", subtitle: "JS / Python 转换", text: "脚本变换 · Code" },
  http: { id: "tpl-flow-http", subtitle: "外部 API 调用", text: "HTTP 请求 / Webhook" },
  wait: { id: "tpl-flow-wait", subtitle: "定时暂停 / 人工等待", text: "等待 · Wait 5s" },
  verify: { id: "tpl-flow-verify", subtitle: "单测 / 契约 / 审查", text: "确定性验证门禁" },
  human_gate: { id: "tpl-flow-human-gate", subtitle: "LangGraph 挂起至收件箱", text: "独立人工审批门" },
  "ipa-skill": { id: "tpl-flow-ipa", subtitle: "要件 / 设计 / 测试书", text: "IPA 规范文档生成与验收" },
  ship: { id: "tpl-flow-ship", subtitle: "提交 PR / 发布证据", text: "交付 · GitHub PR & 证据" },
};

/**
 * Single-source-of-truth palette templates: all low-code flow entries are derived directly
 * from `FLOW_NODE_REGISTRY` to avoid duplicated flow metadata.
 */
export const UNIFIED_NODE_TEMPLATES: ReadonlyArray<PaletteNodeSpec> = [
  // Miro & 协作
  {
    id: "tpl-sticky",
    category: "miro",
    label: "便利贴",
    subtitle: "想法 / 评审备注",
    kind: "sticky_note",
    width: 190,
    height: 130,
    content: { text: "新便签 · 双击编辑", color: "#fef08a" },
  },
  {
    id: "tpl-shape-box",
    category: "miro",
    label: "架构模块框",
    subtitle: "系统 / 子系统边界",
    kind: "shape",
    width: 220,
    height: 88,
    content: { shape_kind: "rounded", text: "核心模块", color: "#f59e0b" },
  },
  {
    id: "tpl-shape-diamond",
    category: "miro",
    label: "决策网关",
    subtitle: "人工审批 / 里程碑",
    kind: "shape",
    width: 160,
    height: 100,
    content: { shape_kind: "diamond", text: "评审决策", color: "#38bdf8" },
  },
  {
    id: "tpl-task",
    category: "miro",
    label: "新建任务卡",
    subtitle: "同步写入项目看板",
    kind: "work_item_card",
    width: 240,
    height: 100,
    content: { text: "新任务卡", color: "#22c55e" },
  },
  // ComfyUI / n8n low-code nodes derived directly from FLOW_NODE_REGISTRY
  ...Object.values(FLOW_NODE_REGISTRY).map((meta): PaletteNodeSpec => {
    const extra = FLOW_PALETTE_SUBTITLES[meta.kind];
    return {
      id: extra?.id ?? `tpl-flow-${meta.kind}`,
      category: "flow",
      label: meta.label,
      subtitle: extra?.subtitle ?? meta.badge,
      kind: "automation_node",
      width: 220,
      height: 82,
      content: {
        text: extra?.text ?? meta.label,
        subtitle: meta.badge,
        flow_kind: meta.kind,
        flow_config: { ...meta.defaultConfig },
        color: meta.color,
      },
    };
  }),
  // Git & Agent
  {
    id: "tpl-git-branch",
    category: "git",
    label: "Git 分支节点",
    subtitle: "Worktree / Branch",
    kind: "worktree_node",
    width: 240,
    height: 86,
    content: { text: "feat/new-branch", branch_name: "feat/new-branch", color: "#0ea5e9" },
  },
  {
    id: "tpl-agent-bot",
    category: "agent",
    label: "Agent 执行节点",
    subtitle: "Runtime Bot 协作槽",
    kind: "agent_cursor",
    width: 210,
    height: 72,
    content: { text: "Runtime Agent", subtitle: "就绪 · 点击右侧指派任务", color: "#f97316" },
  },
];

function templateIcon(tpl: PaletteNodeSpec) {
  if (tpl.kind === "sticky_note") return <StickyNote size={12} className="text-amber-400" />;
  if (tpl.kind === "work_item_card") return <KanbanSquare size={12} className="text-emerald-400" />;
  if (tpl.kind === "worktree_node") return <GitBranch size={12} className="text-sky-400" />;
  if (tpl.kind === "agent_cursor") return <Bot size={12} className="text-orange-400" />;
  switch (tpl.content.flow_kind) {
    case "trigger": return <Play size={12} className="text-lime-400" />;
    case "if-else": return <GitBranch size={12} className="text-amber-400" />;
    case "switch": return <Split size={12} className="text-pink-400" />;
    case "for-loop": return <Repeat size={12} className="text-violet-400" />;
    case "merge": return <Merge size={12} className="text-sky-400" />;
    case "code": return <Code2 size={12} className="text-emerald-400" />;
    case "http": return <Globe size={12} className="text-blue-400" />;
    case "verify": return <ShieldCheck size={12} className="text-cyan-400" />;
    case "ipa-skill": return <FileText size={12} className="text-teal-400" />;
    case "wait": return <Clock size={12} className="text-slate-400" />;
    default: return <Workflow size={12} className="text-purple-400" />;
  }
}

export interface UnifiedNodePaletteProps {
  readOnly?: boolean;
  onAddTemplate: (tpl: PaletteNodeSpec) => void;
  onInsertStarterPipeline?: () => void;
  onClose: () => void;
}

export function UnifiedNodePalette({
  readOnly = false,
  onAddTemplate,
  onInsertStarterPipeline,
  onClose,
}: UnifiedNodePaletteProps) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"all" | "miro" | "flow" | "git" | "agent">("all");
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);
  const managedRepos = useGitModuleStore((s) => s.repos);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return UNIFIED_NODE_TEMPLATES.filter((t) => {
      if (cat !== "all" && t.category !== cat) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        (t.content.flow_kind ?? "").toLowerCase().includes(q)
      );
    });
  }, [cat, query]);

  return (
    <aside
      data-testid="unified-node-palette"
      className="flex h-full w-64 shrink-0 flex-col border-r border-line bg-bg-card/95 text-xs"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="font-semibold text-ink">节点库 · Miro + 低代码</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭节点库"
          className="cursor-pointer rounded p-0.5 text-ink-mute hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>

      <div className="space-y-2 border-b border-line p-2.5">
        <div className="relative">
          <Search size={12} className="absolute left-2 top-2 text-ink-mute" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索流程/任务/Git/Agent 节点…"
            className="w-full rounded-md border border-line bg-bg-soft py-1 pl-7 pr-2 text-[11px] text-ink focus:border-accent focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["all", "全部"],
              ["flow", "低代码"],
              ["miro", "Miro/任务"],
              ["git", "Git"],
              ["agent", "Agent"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setCat(k)}
              className={clsx(
                "cursor-pointer rounded border px-1.5 py-0.5 text-[10px]",
                cat === k
                  ? "border-accent bg-accent/15 text-accent font-semibold"
                  : "border-line bg-bg-soft text-ink-mute hover:text-ink",
              )}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1.5">
        {onInsertStarterPipeline && (cat === "all" || cat === "flow") && (
          <button
            type="button"
            disabled={readOnly}
            data-testid="palette-insert-starter-pipeline"
            onClick={onInsertStarterPipeline}
            className="cursor-pointer flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-purple-300 hover:bg-purple-500/20 disabled:opacity-40"
          >
            <Workflow size={12} /> + 插入 4 步标准流水线模板
          </button>
        )}
        {filtered.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            disabled={readOnly}
            data-testid={`palette-add-${tpl.id}`}
            onClick={() => onAddTemplate(tpl)}
            className="cursor-pointer flex w-full items-center gap-2 rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1.5 text-left transition-colors hover:border-accent/60 hover:bg-bg-soft disabled:opacity-40"
          >
            <span className="shrink-0">{templateIcon(tpl)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-ink">{tpl.label}</span>
              <span className="block truncate text-[10px] text-ink-mute">{tpl.subtitle}</span>
            </span>
            <Plus size={12} className="shrink-0 text-ink-mute" />
          </button>
        ))}

        {customBots.length > 0 && (cat === "all" || cat === "agent") && (
          <div className="pt-2">
            <div className="mb-1 px-1 text-[10px] font-mono uppercase text-ink-mute">
              已桥接本地 Bot ({customBots.length})
            </div>
            <div className="space-y-1">
              {customBots.map((bot) => (
                <button
                  key={bot.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    onAddTemplate({
                      id: `bot-${bot.id}`,
                      category: "agent",
                      label: bot.name,
                      subtitle: bot.agentId,
                      kind: "agent_cursor",
                      width: 210,
                      height: 72,
                      content: {
                        text: bot.name,
                        subtitle: `${bot.agentId} · ${bot.status}`,
                        bot_id: bot.id,
                        color: "#f97316",
                      },
                    })
                  }
                  className="cursor-pointer flex w-full items-center gap-2 rounded-md border border-orange-500/30 bg-orange-500/5 px-2 py-1 text-left hover:border-orange-400"
                >
                  <Bot size={12} className="text-orange-400 shrink-0" />
                  <span className="truncate text-[11px] text-ink">{bot.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {managedRepos.length > 0 && (cat === "all" || cat === "git") && (
          <div className="pt-2">
            <div className="mb-1 px-1 text-[10px] font-mono uppercase text-ink-mute">
              已纳管 GitHub 仓库 ({managedRepos.length})
            </div>
            <div className="space-y-1">
              {managedRepos.map((repo) => (
                <button
                  key={repo.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    onAddTemplate({
                      id: `repo-${repo.id}`,
                      category: "git",
                      label: repo.fullName,
                      subtitle: repo.defaultBranch,
                      kind: "embed",
                      width: 270,
                      height: 90,
                      content: {
                        embed_url: repo.htmlUrl,
                        repo_full_name: repo.fullName,
                        text: `GitHub: ${repo.fullName}\n分支: ${(repo.branches.length > 0 ? repo.branches : [repo.defaultBranch]).join(", ")}`,
                        color: "#0ea5e9",
                      },
                    })
                  }
                  className="cursor-pointer flex w-full items-center gap-2 rounded-md border border-sky-500/30 bg-sky-500/5 px-2 py-1 text-left hover:border-sky-400"
                >
                  <FolderGit2 size={12} className="text-sky-400 shrink-0" />
                  <span className="truncate font-mono text-[10px] text-ink">{repo.fullName}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

export type InspectorSection = "flow" | "git" | "agent";

export interface UnifiedCanvasInspectorProps {
  selectedElement: CanvasElement | null;
  activeSection: InspectorSection;
  onChangeSection: (section: InspectorSection) => void;
  activeProjectId?: string;
  readOnly?: boolean;
  flowResult: UnifiedFlowRunResult | null;
  elements?: CanvasElement[];
  connectors?: CanvasConnector[];
  onRunFlow: (startFromElementId?: string) => void;
  onFocusElement: (elementId: string) => void;
  onUpdateElementContent?: (elementId: string, patch: Partial<CanvasElement["content"]>) => void;
  onDeleteElement?: (elementId: string) => void;
  onOpenWorkItem: (workItemId: string) => void;
  onDropBranchNode?: (branch: string, repoFullName: string) => void;
  onApplyWorkflowTemplate?: (tpl: SavedCanvasWorkflowTemplate) => void;
  onClose: () => void;
}

const WORK_ITEM_STATUS_OPTIONS: WorkItemStatus[] = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
];

export function UnifiedCanvasInspector({
  selectedElement,
  activeSection,
  onChangeSection,
  activeProjectId,
  readOnly = false,
  flowResult,
  elements,
  connectors,
  onRunFlow,
  onFocusElement,
  onUpdateElementContent,
  onDeleteElement,
  onOpenWorkItem,
  onDropBranchNode,
  onApplyWorkflowTemplate,
  onClose,
}: UnifiedCanvasInspectorProps) {
  const allWorkItems = useStore((s) => s.workItems);
  const allWorktrees = useStore((s) => s.worktrees);
  const agentSessions = useStore((s) => s.agentSessions) ?? [];
  const transitionWorkItem = useStore((s) => s.transitionWorkItem);
  const updateWorkItemField = useStore((s) => s.updateWorkItemField);
  const handleTransitionWorkItem = (wi: WorkItem, nextStatus: WorkItemStatus) => {
    const fromStatus = wi.status;
    transitionWorkItem(wi.id, nextStatus);
    if (fromStatus !== nextStatus) {
      ensureStarDomainSubscribers();
      const wt = allWorktrees.find((w) => w.id === wi.worktree_id);
      starEventBus.emit("workItem.moved", {
        workItem: { ...wi, status: nextStatus },
        fromStatus,
        toStatus: nextStatus,
        projectId: wi.project_id,
        branchName: wt?.branch ?? null,
        worktreeId: wi.worktree_id ?? null,
      });
    }
  };
  const workItems = useMemo(
    () => (activeProjectId ? allWorkItems.filter((w) => w.project_id === activeProjectId) : allWorkItems),
    [activeProjectId, allWorkItems],
  );
  const worktrees = useMemo(
    () => (activeProjectId ? allWorktrees.filter((w) => w.project_id === activeProjectId) : allWorktrees),
    [activeProjectId, allWorktrees],
  );
  const canEditContent = !readOnly && Boolean(onUpdateElementContent);

  const agentIdentityKey = (el: CanvasElement): string | undefined =>
    el.content.agent_session_id || el.content.bot_id;

  const agentTasksFor = (el: CanvasElement): WorkItem[] => {
    const sid = el.content.agent_session_id;
    const bid = el.content.bot_id;
    if (!sid && !bid) return [];
    return workItems.filter(
      (wi) => (sid && wi.assignee_id === sid) || (bid && wi.assignee_id === bid),
    );
  };

  return (
    <aside
      data-testid="unified-canvas-inspector"
      className="flex h-full w-80 shrink-0 flex-col border-l border-line bg-bg-card/95 text-xs"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="font-semibold text-ink">
          {selectedElement ? "节点属性与联动" : "全景检查器"}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭检查器"
          className="cursor-pointer rounded p-0.5 text-ink-mute hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>

      {selectedElement ? (
        <div
          className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3"
          data-testid="inspector-selected-node"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-bg-soft px-1.5 py-0.5 font-mono text-[10px] text-accent">
              {selectedElement.kind}
            </span>
            {!readOnly && onDeleteElement && (
              <button
                type="button"
                onClick={() => onDeleteElement(selectedElement.id)}
                className="cursor-pointer inline-flex items-center gap-1 rounded border border-err/40 bg-err/10 px-2 py-0.5 text-[10px] text-err hover:bg-err/20"
              >
                <Trash2 size={10} /> 删除节点
              </button>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-medium text-ink-mute">标题 / 内容</label>
            <textarea
              rows={2}
              disabled={!canEditContent}
              value={selectedElement.content.text ?? ""}
              onChange={(e) =>
                onUpdateElementContent?.(selectedElement.id, { text: e.target.value })
              }
              className="w-full rounded-md border border-line bg-bg-soft p-2 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-50"
            />
          </div>

          {selectedElement.kind === "work_item_card" && (() => {
            const wiId = selectedElement.entity_ref?.ref_id ?? selectedElement.content.work_item_id;
            const wi = workItems.find((w) => w.id === wiId);
            if (!wi) return null;
            return (
              <div className="space-y-2 rounded-lg border border-line bg-bg-soft/60 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-accent">{wi.key}</span>
                  <StatusPill value={wi.status} size="xs" />
                </div>
                <p className="text-xs font-medium text-ink">{wi.title}</p>
                <div className="space-y-1">
                  <label className="text-[10px] text-ink-mute">快速流转状态</label>
                  <select
                    value={wi.status}
                    disabled={readOnly}
                    onChange={(e) => handleTransitionWorkItem(wi, e.target.value as WorkItemStatus)}
                    className="w-full rounded border border-line bg-bg-card px-2 py-1 text-[11px] text-ink"
                  >
                    {WORK_ITEM_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenWorkItem(wi.id)}
                  className="cursor-pointer w-full rounded-md border border-accent/40 bg-accent/10 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent/20"
                >
                  打开完整任务卡 →
                </button>
              </div>
            );
          })()}

          {selectedElement.kind === "agent_cursor" && (
            <div
              className="space-y-2 rounded-lg border border-orange-500/30 bg-orange-500/5 p-2.5"
              data-testid="inspector-agent-tasks"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-orange-300 inline-flex items-center gap-1">
                  <Bot size={12} /> 负责的任务 ({agentTasksFor(selectedElement).length})
                </span>
                <Link href="/agents" className="text-[10px] text-accent hover:underline">
                  Agent 中心 →
                </Link>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {agentTasksFor(selectedElement).length === 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-ink-mute">当前 Agent 暂无已指派任务。</p>
                    {!readOnly && agentIdentityKey(selectedElement) && workItems.length > 0 && (
                      <select
                        aria-label="指派项目任务给该 Agent"
                        defaultValue=""
                        onChange={(e) => {
                          const wiId = e.target.value;
                          const ownerId = agentIdentityKey(selectedElement);
                          if (wiId && ownerId) {
                            updateWorkItemField(wiId, "assignee_id", ownerId);
                            e.target.value = "";
                          }
                        }}
                        className="w-full rounded border border-line bg-bg-card px-2 py-1 text-[10px] text-ink"
                      >
                        <option value="">+ 将项目任务指派给此 Agent…</option>
                        {workItems.map((wi) => (
                          <option key={wi.id} value={wi.id}>
                            {wi.key} · {wi.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  agentTasksFor(selectedElement).map((wi) => (
                    <div key={wi.id} className="rounded border border-line bg-bg-card p-2 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] text-accent">{wi.key}</span>
                        <StatusPill value={wi.status} size="xs" />
                      </div>
                      <div className="truncate text-[11px] font-medium text-ink">{wi.title}</div>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <select
                          aria-label={`修改 ${wi.key} 状态`}
                          value={wi.status}
                          disabled={readOnly}
                          onChange={(e) =>
                            handleTransitionWorkItem(wi, e.target.value as WorkItemStatus)
                          }
                          className="h-6 flex-1 rounded border border-line bg-bg-soft px-1 text-[10px]"
                        >
                          {WORK_ITEM_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onOpenWorkItem(wi.id)}
                          className="cursor-pointer rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent hover:bg-accent/20"
                        >
                          打开卡片
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {(selectedElement.kind === "worktree_node" || selectedElement.kind === "embed") && (
            <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/5 p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sky-300 inline-flex items-center gap-1">
                  <GitBranch size={12} /> Git / 仓库详情
                </span>
                <Link href="/git" className="text-[10px] text-accent hover:underline">
                  Git 管理 →
                </Link>
              </div>
              {selectedElement.content.embed_url && (
                <a
                  href={selectedElement.content.embed_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-accent hover:underline break-all"
                >
                  {selectedElement.content.embed_url}
                  <ExternalLink size={10} />
                </a>
              )}
              {selectedElement.content.branch_name && (
                <div className="font-mono text-[11px] text-ink">
                  分支：{selectedElement.content.branch_name}
                </div>
              )}
            </div>
          )}

          {selectedElement.kind === "automation_node" && (
            <SelectedFlowNodeEditor
              selectedElement={selectedElement}
              canEditContent={canEditContent}
              onUpdateElementContent={onUpdateElementContent}
              onRunFlow={onRunFlow}
            />
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid grid-cols-3 gap-1 border-b border-line p-2">
            {(
              [
                ["flow", "低代码流程"],
                ["git", "Git 拓扑"],
                ["agent", "Agent/任务"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                data-testid={`inspector-section-${k}`}
                onClick={() => onChangeSection(k)}
                className={clsx(
                  "cursor-pointer rounded-md border py-1 text-[11px] font-medium transition-colors",
                  activeSection === k
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line bg-bg-soft text-ink-mute hover:text-ink",
                )}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
            {activeSection === "flow" && (
              <CanvasFlowOverviewPanel
                readOnly={readOnly}
                flowResult={flowResult}
                elements={elements}
                connectors={connectors}
                onRunFlow={onRunFlow}
                onFocusElement={onFocusElement}
                onApplyWorkflowTemplate={onApplyWorkflowTemplate}
              />
            )}

            {activeSection === "git" && (
              <CanvasGitOverviewPanel
                readOnly={readOnly}
                worktrees={worktrees}
                onDropBranchNode={onDropBranchNode}
              />
            )}

            {activeSection === "agent" && (
              <CanvasAgentOverviewPanel
                agentSessions={agentSessions}
                workItems={workItems}
                onOpenWorkItem={onOpenWorkItem}
              />
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
