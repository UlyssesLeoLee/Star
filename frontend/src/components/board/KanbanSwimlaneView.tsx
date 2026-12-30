// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { ChevronDown, ChevronRight, Layers, Plus } from "lucide-react";
import type {
  Board,
  Identity,
  WorkItem,
  WorkItemPriority,
  WorkItemStatus,
} from "@/types/ids";
import { WT_M_FROM_KIND, WT_M_LABELS } from "@/types/ids";
import { KANBAN_COLUMNS } from "@/mocks/data";
import { TaskStatusLamp } from "./TaskStatusLamp";

export type SwimlaneGroupBy = "priority" | "assignee" | "branch" | "wtm";

export interface KanbanSwimlaneViewProps {
  board?: Board | null;
  workItems: WorkItem[];
  identities: Identity[];
  onTransition: (workItemId: string, toStatus: WorkItemStatus) => void;
  onWorkItemClick: (workItem: WorkItem) => void;
  onRequestNewWorkItem?: (status: WorkItemStatus) => void;
}

interface SwimlaneBucket {
  id: string;
  label: string;
  badgeClass: string;
  items: WorkItem[];
}

const PRIORITY_META: Record<
  WorkItemPriority,
  { label: string; badgeClass: string; order: number }
> = {
  p0: { label: "P0 · 紧急", badgeClass: "border-err/40 bg-err/15 text-err", order: 0 },
  p1: { label: "P1 · 高优", badgeClass: "border-warn/40 bg-warn/15 text-warn", order: 1 },
  p2: { label: "P2 · 标准", badgeClass: "border-accent/40 bg-accent/15 text-accent", order: 2 },
  p3: { label: "P3 · 低优", badgeClass: "border-line bg-bg-soft text-ink-dim", order: 3 },
};

const GROUP_OPTIONS: ReadonlyArray<{ id: SwimlaneGroupBy; label: string }> = [
  { id: "priority", label: "按优先级" },
  { id: "assignee", label: "按负责人 / Agent" },
  { id: "branch", label: "按分支 / Worktree" },
  { id: "wtm", label: "按 W / T / M" },
];

const STATUS_LABEL: Record<string, string> = {
  todo: "待办",
  in_progress: "进行中",
  review: "评审中",
  blocked: "阻塞",
  done: "已完成",
  wontfix: "归档",
};

/**
 * Interactive Horizontal Swimlane Board inside `/kanban` (next to Burndown).
 * Supports grouping by Priority / Assignee / Branch / W-T-M, collapsible rows,
 * drag-and-drop status transition, click-to-open detail drawer, and inline creation.
 */
export function KanbanSwimlaneView({
  board,
  workItems,
  identities,
  onTransition,
  onWorkItemClick,
  onRequestNewWorkItem,
}: KanbanSwimlaneViewProps) {
  const [groupBy, setGroupBy] = useState<SwimlaneGroupBy>("priority");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropCellKey, setDropCellKey] = useState<string | null>(null);

  const columns = useMemo(() => {
    if (board?.columns && board.columns.length > 0) {
      return board.columns.map((c) => ({
        status: c.status,
        label: STATUS_LABEL[c.status] ?? c.name ?? c.status,
      }));
    }
    return KANBAN_COLUMNS.map((status) => ({
      status,
      label: STATUS_LABEL[status] ?? status,
    }));
  }, [board]);

  const identityMap = useMemo(
    () => new Map(identities.map((u) => [u.id, u.display_name || u.email || u.id])),
    [identities],
  );

  const lanes = useMemo<SwimlaneBucket[]>(() => {
    if (groupBy === "priority") {
      const order: WorkItemPriority[] = ["p0", "p1", "p2", "p3"];
      return order.map((p) => ({
        id: `prio-${p}`,
        label: PRIORITY_META[p].label,
        badgeClass: PRIORITY_META[p].badgeClass,
        items: workItems.filter((w) => (w.priority ?? "p2") === p),
      }));
    }

    if (groupBy === "assignee") {
      const buckets = new Map<string, WorkItem[]>();
      for (const wi of workItems) {
        const key = wi.assignee_id?.trim() || "__unassigned__";
        const list = buckets.get(key) ?? [];
        list.push(wi);
        buckets.set(key, list);
      }
      if (buckets.size === 0) {
        buckets.set("__unassigned__", []);
      }
      return Array.from(buckets.entries())
        .sort(([a], [b]) =>
          a === "__unassigned__" ? 1 : b === "__unassigned__" ? -1 : a.localeCompare(b),
        )
        .map(([key, items]) => ({
          id: `assignee-${key}`,
          label:
            key === "__unassigned__"
              ? "未指派"
              : identityMap.get(key) ?? key,
          badgeClass:
            key === "__unassigned__"
              ? "border-line bg-bg-soft text-ink-mute"
              : "border-accent/40 bg-accent/10 text-accent",
          items,
        }));
    }

    if (groupBy === "branch") {
      const buckets = new Map<string, WorkItem[]>();
      for (const wi of workItems) {
        const key = wi.branch_name?.trim() || wi.worktree_id?.trim() || "__unbound__";
        const list = buckets.get(key) ?? [];
        list.push(wi);
        buckets.set(key, list);
      }
      if (buckets.size === 0) {
        buckets.set("__unbound__", []);
      }
      return Array.from(buckets.entries())
        .sort(([a], [b]) =>
          a === "__unbound__" ? 1 : b === "__unbound__" ? -1 : a.localeCompare(b),
        )
        .map(([key, items]) => ({
          id: `branch-${key}`,
          label: key === "__unbound__" ? "未绑定分支" : key,
          badgeClass:
            key === "__unbound__"
              ? "border-line bg-bg-soft text-ink-mute"
              : "border-ok/40 bg-ok/10 text-ok",
          items,
        }));
    }

    // W / T / M
    const order = ["W", "T", "M"] as const;
    return order.map((cat) => ({
      id: `wtm-${cat}`,
      label: WT_M_LABELS[cat].zh,
      badgeClass: "border-accent/30 bg-accent/10 text-accent",
      items: workItems.filter((w) => (WT_M_FROM_KIND[w.kind] ?? "T") === cat),
    }));
  }, [groupBy, identityMap, workItems]);

  const toggleLane = (laneId: string) => {
    setCollapsed((prev) => ({ ...prev, [laneId]: !prev[laneId] }));
  };

  return (
    <div className="space-y-3" data-testid="kanban-swimlane-board">
      {/* Toolbar: Group-By switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex items-center gap-2 text-xs">
          <Layers size={14} className="text-accent" />
          <span className="font-semibold text-ink">泳道分组</span>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-line bg-bg-soft p-0.5">
            {GROUP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`swimlane-group-${opt.id}`}
                onClick={() => setGroupBy(opt.id)}
                className={clsx(
                  "cursor-pointer rounded-md px-2.5 py-1 text-[11px] transition-colors",
                  groupBy === opt.id
                    ? "bg-accent text-[#111827] font-semibold"
                    : "text-ink-dim hover:text-ink",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <span className="font-mono text-[11px] text-ink-mute">
          {lanes.length} 条泳道 · {workItems.length} 张任务卡（支持拖拽跨列流转）
        </span>
      </div>

      {/* Column Headers */}
      <div className="overflow-x-auto">
        <div className="min-w-[760px] space-y-2.5">
          <div
            className="grid gap-2 px-2 text-[11px] font-semibold text-ink-dim"
            style={{
              gridTemplateColumns: `repeat(${columns.length}, minmax(160px, 1fr))`,
            }}
          >
            {columns.map((col) => {
              const count = workItems.filter((w) => w.status === col.status).length;
              return (
                <div
                  key={col.status}
                  className="flex items-center justify-between rounded-lg border border-line/70 bg-bg-soft/70 px-2.5 py-1.5"
                >
                  <span>{col.label}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-ink-mute">{count}</span>
                    {onRequestNewWorkItem && (
                      <button
                        type="button"
                        aria-label={`在 ${col.label} 新建任务`}
                        onClick={() => onRequestNewWorkItem(col.status)}
                        className="cursor-pointer rounded p-0.5 text-ink-mute hover:bg-bg-card hover:text-accent"
                      >
                        <Plus size={11} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Horizontal Swimlane Rows */}
          {lanes.map((lane) => {
            const isCollapsed = Boolean(collapsed[lane.id]);
            return (
              <div
                key={lane.id}
                data-testid={`swimlane-row-${lane.id}`}
                className="rounded-xl border border-line bg-bg-soft/30 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleLane(lane.id)}
                  data-testid={`swimlane-toggle-${lane.id}`}
                  className="cursor-pointer flex w-full items-center justify-between gap-2 bg-bg-soft/70 px-3 py-2 text-left hover:bg-bg-soft transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight size={13} className="text-ink-mute shrink-0" />
                    ) : (
                      <ChevronDown size={13} className="text-ink-mute shrink-0" />
                    )}
                    <span
                      className={clsx(
                        "rounded border px-2 py-0.5 text-[11px] font-semibold truncate",
                        lane.badgeClass,
                      )}
                    >
                      {lane.label}
                    </span>
                    <span className="font-mono text-[10px] text-ink-mute">
                      {lane.items.length} 项
                    </span>
                  </div>
                  <span className="text-[10px] text-ink-mute">
                    {isCollapsed ? "展开" : "折叠"}
                  </span>
                </button>

                {!isCollapsed && (
                  <div
                    className="grid gap-2 p-2"
                    style={{
                      gridTemplateColumns: `repeat(${columns.length}, minmax(160px, 1fr))`,
                    }}
                  >
                    {columns.map((col) => {
                      const cellKey = `${lane.id}:${col.status}`;
                      const cellItems = lane.items.filter((w) => w.status === col.status);
                      const isDropTarget = dropCellKey === cellKey;
                      return (
                        <div
                          key={cellKey}
                          data-testid={`swimlane-cell-${lane.id}-${col.status}`}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDropCellKey(cellKey);
                          }}
                          onDragLeave={() => {
                            if (dropCellKey === cellKey) setDropCellKey(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDropCellKey(null);
                            const id =
                              e.dataTransfer.getData("text/plain") || draggingId;
                            setDraggingId(null);
                            if (id) onTransition(id, col.status);
                          }}
                          className={clsx(
                            "min-h-[82px] rounded-lg border p-1.5 space-y-1.5 transition-colors",
                            isDropTarget
                              ? "border-accent bg-accent/10"
                              : "border-line/50 bg-bg-card/60",
                          )}
                        >
                          {cellItems.length === 0 ? (
                            <div className="flex h-full min-h-[64px] items-center justify-center text-[10px] text-ink-mute/60">
                              —
                            </div>
                          ) : (
                            cellItems.map((wi) => (
                              <div
                                key={wi.id}
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.setData("text/plain", wi.id);
                                  setDraggingId(wi.id);
                                }}
                                onDragEnd={() => {
                                  setDraggingId(null);
                                  setDropCellKey(null);
                                }}
                                onClick={() => onWorkItemClick(wi)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    onWorkItemClick(wi);
                                  }
                                }}
                                data-testid={`swimlane-card-${wi.id}`}
                                className={clsx(
                                  "cursor-pointer rounded-lg border border-line bg-bg-card p-2 text-xs shadow-sm transition-all hover:border-accent",
                                  draggingId === wi.id && "opacity-50",
                                )}
                              >
                                <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-ink-mute">
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <TaskStatusLamp status={wi.status} workItemId={wi.id} size="sm" />
                                    <span className="truncate">{wi.key}</span>
                                  </span>
                                  <span className="uppercase shrink-0">{wi.priority}</span>
                                </div>
                                <div className="mt-1 font-medium text-ink line-clamp-2">
                                  {wi.title}
                                </div>
                                {wi.branch_name && (
                                  <div className="mt-1 truncate font-mono text-[10px] text-ok">
                                    {wi.branch_name}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
