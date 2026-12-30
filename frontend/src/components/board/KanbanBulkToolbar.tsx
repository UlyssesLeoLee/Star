// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useEffect, useState } from "react";
import { Bookmark, CheckSquare, Cpu, Filter, Layers, Trash2, X } from "lucide-react";
import type { WorkItem, WorkItemStatus } from "@/types/ids";

type WorkItemPriority = WorkItem["priority"];

export interface SavedKanbanView {
  id: string;
  name: string;
  query: string;
}

const STORAGE_KEY = "star:kanban:saved-views:v1";

const DEFAULT_VIEWS: SavedKanbanView[] = [
  { id: "preset-blocked", name: "阻塞项", query: "status:blocked" },
  { id: "preset-p0p1", name: "高优 P0/P1", query: "priority:p0,p1" },
  { id: "preset-review", name: "待评审", query: "status:review" },
];

export interface KanbanBulkToolbarProps {
  query: string;
  onQueryChange: (q: string) => void;
  visibleItems: readonly WorkItem[];
  disabled?: boolean;
  onBulkTransition: (ids: string[], status: WorkItemStatus) => void | Promise<void>;
  onBulkPriority?: (ids: string[], priority: WorkItemPriority) => void;
  onBulkVmioConcurrent?: (items: WorkItem[]) => void | Promise<void>;
}

function loadSavedViews(): SavedKanbanView[] {
  if (typeof window === "undefined") return DEFAULT_VIEWS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VIEWS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_VIEWS;
    const valid = parsed.filter(
      (v): v is SavedKanbanView =>
        Boolean(v) &&
        typeof (v as SavedKanbanView).id === "string" &&
        typeof (v as SavedKanbanView).name === "string" &&
        typeof (v as SavedKanbanView).query === "string",
    );
    return valid.length > 0 ? valid : DEFAULT_VIEWS;
  } catch {
    return DEFAULT_VIEWS;
  }
}

/**
 * Atomic STAR-QL Filter, Saved Views & Multi-Select Bulk Action bar for `/kanban`.
 */
export function KanbanBulkToolbar({
  query,
  onQueryChange,
  visibleItems,
  disabled = false,
  onBulkTransition,
  onBulkPriority,
  onBulkVmioConcurrent,
}: KanbanBulkToolbarProps) {
  const [vmioRunning, setVmioRunning] = useState(false);
  const [savedViews, setSavedViews] = useState<SavedKanbanView[]>(DEFAULT_VIEWS);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<WorkItemStatus>("in_progress");
  const [bulkPriority, setBulkPriority] = useState<WorkItemPriority>("p1");
  const [viewName, setViewName] = useState("");
  const [savingOpen, setSavingOpen] = useState(false);

  useEffect(() => {
    setSavedViews(loadSavedViews());
  }, []);

  const persistViews = (next: SavedKanbanView[]) => {
    setSavedViews(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
    }
  };

  const visibleIdSet = new Set(visibleItems.map((w) => w.id));
  const activeSelected = selectedIds.filter((id) => visibleIdSet.has(id));
  const allVisibleSelected =
    visibleItems.length > 0 && activeSelected.length === visibleItems.length;

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleItems.map((w) => w.id));
    }
  };

  const handleSaveView = () => {
    const trimmedQuery = query.trim();
    const trimmedName = viewName.trim();
    if (!trimmedQuery || !trimmedName) return;
    const next: SavedKanbanView[] = [
      { id: `view-${Date.now().toString(36)}`, name: trimmedName, query: trimmedQuery },
      ...savedViews.filter((v) => v.name !== trimmedName),
    ].slice(0, 12);
    persistViews(next);
    setViewName("");
    setSavingOpen(false);
  };

  const handleDeleteView = (id: string) => {
    persistViews(savedViews.filter((v) => v.id !== id));
  };

  const handleApplyBulkStatus = async () => {
    if (disabled || activeSelected.length === 0) return;
    await onBulkTransition(activeSelected, bulkStatus);
    setSelectedIds([]);
  };

  const handleApplyBulkPriority = () => {
    if (disabled || activeSelected.length === 0 || !onBulkPriority) return;
    onBulkPriority(activeSelected, bulkPriority);
    setSelectedIds([]);
  };

  return (
    <div
      data-testid="kanban-bulk-toolbar"
      className="mb-3 rounded-lg border border-line bg-bg-soft/60 p-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Filter
            size={12}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-mute"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="STAR-QL / ~向量语义检索，如: ~鉴权 或 status:blocked priority:p0"
            aria-label="STAR-QL 看板筛选"
            data-testid="kanban-starql-input"
            className="h-7 w-full rounded-md border border-line bg-bg-card pl-7 pr-7 font-mono text-[11px] text-ink focus:border-accent focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="清空 STAR-QL"
              onClick={() => onQueryChange("")}
              className="cursor-pointer absolute right-2 top-1/2 -translate-y-1/2 text-ink-mute hover:text-ink"
            >
              <X size={11} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSavingOpen((v) => !v)}
          disabled={!query.trim()}
          data-testid="kanban-save-view-toggle"
          className="cursor-pointer inline-flex h-7 items-center gap-1 rounded-md border border-line bg-bg-card px-2 text-[11px] text-ink-dim hover:border-accent hover:text-ink disabled:opacity-40"
        >
          <Bookmark size={11} /> 保存视图
        </button>

        <button
          type="button"
          onClick={toggleSelectAll}
          disabled={disabled || visibleItems.length === 0}
          data-testid="kanban-select-all-btn"
          className="cursor-pointer inline-flex h-7 items-center gap-1 rounded-md border border-line bg-bg-card px-2 text-[11px] text-ink-dim hover:border-accent hover:text-ink disabled:opacity-40"
        >
          <CheckSquare size={11} />
          {allVisibleSelected
            ? `取消全选 (${activeSelected.length})`
            : `批量全选可见 (${visibleItems.length})`}
        </button>
      </div>

      {savingOpen && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            placeholder="输入保存视图名称（如：本周高优阻塞）"
            data-testid="kanban-save-view-name"
            className="h-7 flex-1 rounded-md border border-line bg-bg-card px-2 text-[11px] text-ink"
          />
          <button
            type="button"
            onClick={handleSaveView}
            disabled={!viewName.trim() || !query.trim()}
            data-testid="kanban-save-view-confirm"
            className="cursor-pointer h-7 rounded-md bg-accent px-2.5 text-[11px] font-semibold text-[#111827] disabled:opacity-40"
          >
            保存
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-ink-mute">
            <Layers size={10} /> 快捷视图:
          </span>
          {savedViews.map((v) => {
            const active = query.trim() === v.query.trim();
            return (
              <span
                key={v.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                  active
                    ? "border-accent bg-accent/15 text-accent font-semibold"
                    : "border-line bg-bg-card text-ink-dim"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onQueryChange(active ? "" : v.query)}
                  className="cursor-pointer hover:text-ink"
                >
                  {v.name}
                </button>
                {!v.id.startsWith("preset-") && (
                  <button
                    type="button"
                    aria-label={`删除视图 ${v.name}`}
                    onClick={() => handleDeleteView(v.id)}
                    className="cursor-pointer text-ink-mute hover:text-err"
                  >
                    <Trash2 size={9} />
                  </button>
                )}
              </span>
            );
          })}
        </div>

        {activeSelected.length > 0 && (
          <div
            data-testid="kanban-bulk-actions"
            className="flex flex-wrap items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[11px]"
          >
            <span className="font-mono font-semibold text-accent">
              已选 {activeSelected.length} 项
            </span>
            <select
              aria-label="批量目标状态"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as WorkItemStatus)}
              className="h-6 rounded border border-line bg-bg-card px-1.5 text-[10px] text-ink"
            >
              <option value="todo">待办</option>
              <option value="in_progress">进行中</option>
              <option value="review">评审中</option>
              <option value="blocked">阻塞</option>
              <option value="done">完成</option>
            </select>
            <button
              type="button"
              data-testid="kanban-bulk-apply-status"
              onClick={() => void handleApplyBulkStatus()}
              className="cursor-pointer rounded bg-accent px-2 py-0.5 text-[10px] font-semibold text-[#111827]"
            >
              批量流转
            </button>
            {onBulkPriority && (
              <>
                <select
                  aria-label="批量优先级"
                  value={bulkPriority}
                  onChange={(e) => setBulkPriority(e.target.value as WorkItemPriority)}
                  className="h-6 rounded border border-line bg-bg-card px-1.5 text-[10px] text-ink"
                >
                  <option value="p0">P0</option>
                  <option value="p1">P1</option>
                  <option value="p2">P2</option>
                  <option value="p3">P3</option>
                </select>
                <button
                  type="button"
                  data-testid="kanban-bulk-apply-priority"
                  onClick={handleApplyBulkPriority}
                  className="cursor-pointer rounded border border-line bg-bg-card px-2 py-0.5 text-[10px] text-ink hover:border-accent"
                >
                  改优先级
                </button>
              </>
            )}
            {onBulkVmioConcurrent && (
              <button
                type="button"
                disabled={vmioRunning || disabled}
                data-testid="kanban-vmio-concurrent-btn"
                onClick={async () => {
                  const chosen = visibleItems.filter((w) => activeSelected.includes(w.id));
                  if (chosen.length === 0 || vmioRunning) return;
                  setVmioRunning(true);
                  try {
                    await onBulkVmioConcurrent(chosen);
                  } finally {
                    setVmioRunning(false);
                  }
                }}
                className="cursor-pointer inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                <Cpu size={10} />
                {vmioRunning ? "VMIO 并发中…" : `VMIO 并发执行 (${activeSelected.length})`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
