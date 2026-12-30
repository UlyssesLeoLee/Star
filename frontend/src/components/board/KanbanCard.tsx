/*
@cypher schema=1 source_sha256=5aff6a2e955dc3d142532dcc223d527fd78d0208e79f8a929ad4f93f949669ff
MERGE (self:File {path:"frontend/src/components/board/KanbanCard.tsx"})
MERGE (card:Symbol {id:"frontend/src/components/board/KanbanCard.tsx::KanbanCard",kind:"component"})
MERGE (chatStore:Symbol {id:"frontend/src/lib/chat/chatStore.ts::useChatStore",kind:"hook"})
MERGE (self)-[:DEFINES]->(card)
MERGE (self)-[:LINKS_TO]->(chatStore)
@endcypher
*/
"use client";

// =====================================================================
// KanbanCard — 可拖动卡片 (per dynamic-interaction-design.md §3.4)
// =====================================================================
// 职责:
//   1. 渲染 work-item 关键信息 (key/title/kind/priority/SP/assignee)
//   2. HTML5 native drag, 拖动时降低 opacity
//   3. onClick → 跳 /work-item/{id} (per §7 跨模块联动)
//   4. onDragStart 通过 dataTransfer 传递 issue id
//   5. 架构查看器 (per ADR-0041-arch-agent-graph-viewer v0.1):
//      - onArchClick prop 可选, 父组件传 = 卡片第 4 行显示 🕸 Arch icon
//      - 点击 → onArchClick(workItem) 父组件弹 ArchGraphModal
//      - e.stopPropagation() 防冒泡, 不影响 onClick 跳详情逻辑
//
// 设计:
//   - 用 HTML5 native (per §2.4), 不引 dnd-kit / react-dnd
//   - StatusPill 复用现有 components/StatusPill.tsx
//   - 拖动中 opacity-50 + 蓝边 (drag-over 高亮由父 KanbanBoard 控制)
// =====================================================================

import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { StatusPill } from "@/components/StatusPill";
import { TaskStatusLamp } from "./TaskStatusLamp";
import { Flag, User, Network, FileText, MessageSquare } from "lucide-react";
import type { WorkItem, Identity } from "@/types/ids";
import { useTranslation } from "@/lib/i18n";
import { openWorkItemDocument, DOCUMENT_KIND_META } from "@/lib/documents";

export interface KanbanCardProps {
  workItem: WorkItem;
  /** 父组件传 onDragStart 钩子, 卡片触发时设置 dataTransfer */
  onDragStart?: (e: React.DragEvent<HTMLDivElement>, workItem: WorkItem) => void;
  /** 父组件传 onDragEnd, 用来清 isDragging 状态 */
  onDragEnd?: (e: React.DragEvent<HTMLDivElement>) => void;
  /** 当前是否处于拖动态 (用于 opacity 0.5) */
  isDragging?: boolean;
  /** 解析后的 assignee Identity (供卡片显示 display_name) */
  assignee?: Identity | undefined;
  /** 点击跳详情, 默认跳 /work-item/{id} */
  onClick?: (workItem: WorkItem) => void;
  /**
   * 架构查看器触发 (per ADR-0041)
   * 父组件传此回调, 卡片显示 🕸 Arch icon 按钮
   * 点击 → onArchClick(workItem) 父组件弹 ArchGraphModal
   * 不传 = 按钮隐藏
   */
  onArchClick?: (workItem: WorkItem) => void;
}

const PRIORITY_COLOR: Record<WorkItem["priority"], string> = {
  p0: "border-l-err",
  p1: "border-l-warn",
  p2: "border-l-info",
  p3: "border-l-ink-mute",
};

export function KanbanCard({
  workItem,
  onDragStart,
  onDragEnd,
  isDragging,
  assignee,
  onClick,
  onArchClick,
}: KanbanCardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const pColor = PRIORITY_COLOR[workItem.priority] ?? "border-l-ink-mute";
  // 优先级显示文本 (P0/P1/P2/P3 — 简写, 全语言通用)
  const PRIORITY_LABEL: Record<WorkItem["priority"], string> = {
    p0: t.workItem.priorityP0,
    p1: t.workItem.priorityP1,
    p2: t.workItem.priorityP2,
    p3: t.workItem.priorityP3,
  };
  const priorityLabel = PRIORITY_LABEL[workItem.priority];

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    // HTML5 native drag API: dataTransfer 传 issue id
    e.dataTransfer.setData("text/issue-id", workItem.id);
    e.dataTransfer.effectAllowed = "move";
    onDragStart?.(e, workItem);
  };

  const handleClick = () => {
    if (onClick) {
      onClick(workItem);
    } else {
      // 默认行为: 跳 work-item 详情页 (per §7 跨模块联动)
      router.push(`/work-item/${workItem.id}`);
    }
  };

  const handleArchClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // 阻止冒泡到 onClick, 避免同时跳详情 (per ADR-0041 §2.3.1)
    e.stopPropagation();
    e.preventDefault();
    onArchClick?.(workItem);
  };

  return (
    <div
      role="article"
      data-testid={`kanban-card-${workItem.id}`}
      data-issue-id={workItem.id}
      draggable
      onDragStart={(e) => {
        e.currentTarget.style.transform = "";
        handleDragStart(e);
      }}
      onDragEnd={onDragEnd}
      onClick={handleClick}
      onMouseMove={(e) => {
        if (isDragging) return;
        if (
          typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        const rx = (-ny * 3).toFixed(2);
        const ry = (nx * 3.5).toFixed(2);
        e.currentTarget.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(0px)`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "";
      }}
      style={{ transformStyle: "preserve-3d" }}
      className={clsx(
        "card card-compact !px-3.5 !py-3 border-l-4 cursor-pointer select-none transition-all duration-150 will-change-transform",
        pColor,
        isDragging && "opacity-50 ring-2 ring-[var(--cel-cyan)] shadow-[0_0_15px_rgba(0,240,255,0.4)]",
      )}
    >
      {/* Row 1: Agent-style LED status lamp + key + priority + story_points */}
      <div style={{ transform: "translateZ(2px)" }} className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5">
          <TaskStatusLamp status={workItem.status} workItemId={workItem.id} size="md" />
          <span className="font-mono text-[10px] text-ink-mute font-normal">//</span>
          <span className="font-mono text-xs text-info font-bold tracking-tight">
            {workItem.key}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {workItem.story_points !== undefined && (
            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border border-line/60 bg-bg-card text-ink-mute">
              {workItem.story_points} {t.workItem.storyPointsUnit}
            </span>
          )}
          <span className={clsx(
            "font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border border-line/60 bg-bg-card",
            workItem.priority === "p0" && "text-err",
            workItem.priority === "p1" && "text-warn",
            workItem.priority === "p2" && "text-info",
            workItem.priority === "p3" && "text-ink-dim",
          )}>
            {priorityLabel}
          </span>
        </div>
      </div>

      {/* Row 2: title */}
      <div style={{ transform: "translateZ(3px)" }} className="text-sm font-semibold text-ink line-clamp-2 mb-1.5 leading-snug">
        {workItem.title}
      </div>

      {/* Row 3: kind + status pills */}
      <div style={{ transform: "translateZ(2px)" }} className="flex flex-wrap items-center gap-1 mb-1">
        <StatusPill value={workItem.kind} size="xs" translateAs="workItemKind" />
        <StatusPill value={workItem.status} size="xs" translateAs="workItem" />
      </div>

      {/* Row 4: assignee + chat + arch */}
      <div className="flex items-center justify-between text-[10px] text-ink-mute pt-1 border-t border-line/40">
        <div className="flex items-center gap-1.5">
          {/* 聊天按钮 (per 2026-11-14 用户发令: 点击任务卡打开与该任务卡相关的聊天页) */}
          <a
            href={`/worktree/chat?task=${encodeURIComponent(workItem.key)}&title=${encodeURIComponent(workItem.title)}`}
            data-testid={`kanban-card-chat-${workItem.id}`}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Open chat for ${workItem.key}`}
            title="打开该任务卡的聊天"
            className="text-ink-mute hover:text-accent transition-colors p-0.5 rounded hover:bg-accent/10"
          >
            <MessageSquare size={10} />
          </a>
          {/* Arch icon button (per ADR-0041 §2.3.1) */}
          {onArchClick && (
            <button
              type="button"
              data-testid={`kanban-card-arch-${workItem.id}`}
              onClick={handleArchClick}
              aria-label={`View architecture graph for ${workItem.key}`}
              title="View architecture context (cypher graph)"
              className="text-ink-mute hover:text-accent transition-colors p-0.5 rounded hover:bg-accent/10"
            >
              <Network size={10} className="text-accent/80" />
            </button>
          )}
          {assignee && (
            <span className="flex items-center gap-1 truncate max-w-[90px] font-mono text-[9px] text-ink-dim" title={assignee.display_name}>
              <User size={9} className="text-accent" />
              <span className="truncate">{assignee.display_name}</span>
            </span>
          )}
        </div>
      </div>

      {/* Row 5: labels (前 2 个) */}
      {workItem.labels.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {workItem.labels.slice(0, 2).map((l) => (
            <span key={l} className="text-[10px] font-mono font-medium text-ink-mute px-1.5 py-0.5 rounded bg-bg-card/90 border border-line/40">
              #{l}
            </span>
          ))}
        </div>
      )}

      {/* Row 6: 关联文档 (per 2026-11-11 用户发令: 一卡多文档, 点击直接打开) */}
      {(workItem.documents?.length ?? 0) > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1" data-testid={`kanban-card-docs-${workItem.id}`}>
          {workItem.documents!.slice(0, 3).map((doc) => (
            <button
              key={doc.id}
              type="button"
              data-testid={`kanban-card-doc-${workItem.id}-${doc.id}`}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                openWorkItemDocument(doc);
              }}
              title={`${doc.path} — 点击打开`}
              className={`flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border bg-bg-card/90 hover:brightness-125 transition ${DOCUMENT_KIND_META[doc.kind].tone}`}
            >
              <FileText size={9} />
              <span className="truncate max-w-[110px]">{doc.title}</span>
            </button>
          ))}
          {(workItem.documents?.length ?? 0) > 3 && (
            <span className="text-[10px] font-mono text-ink-mute px-1 py-0.5 rounded bg-bg-card/90 border border-line/40">
              +{workItem.documents!.length - 3}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
