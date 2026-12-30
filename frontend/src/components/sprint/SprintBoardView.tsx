/*
@cypher schema=1 source_sha256=35a0c2ad1815218697c67fcb2291199b661ef81bd414f2b800e5a741ccac945d
MERGE (self:File {path:"frontend/src/components/sprint/SprintBoardView.tsx"})
MERGE (reactDom:ExternalService {name:"react-dom"})
MERGE (sprintBoard:Symbol {id:"frontend/src/components/sprint/SprintBoardView.tsx::SprintBoardView",kind:"component"})
MERGE (createSprint:Symbol {id:"frontend/src/components/sprint/SprintBoardView.tsx::CreateSprintDialog",kind:"component"})
MERGE (completeSprint:Symbol {id:"frontend/src/components/sprint/SprintBoardView.tsx::CompleteSprintDialog",kind:"component"})
MERGE (self)-[:IMPORTS]->(reactDom)
MERGE (self)-[:DEFINES]->(sprintBoard)
MERGE (self)-[:DEFINES]->(createSprint)
MERGE (self)-[:DEFINES]->(completeSprint)
MERGE (sprintBoard)-[:CALLS]->(createSprint)
MERGE (sprintBoard)-[:CALLS]->(completeSprint)
@endcypher
*/
"use client";

/**
 * SprintBoardView — Sprint 页面看板视图重写 (per 2026-09-05 19:32 JST 拍板)
 *
 * 布局 (神作级, 色彩心理学 + 平面设计 4 律):
 *   - 顶部 action bar: 搜索 + 创建 Sprint 按钮 (主操作, 电光青霓虹)
 *   - 左侧 Backlog (30%): sprint_id 缺省 workItems 列表, 拖出到 Sprint
 *   - 右侧 Sprint 栈 (70%): active 在顶 + planned 可折叠 + completed 折叠
 *   - 每张 Sprint 卡: 头部 (HUD 角标) + 4 列 kanban (todo/doing/review/done) + 操作 (启动/完成/删除/改名)
 *
 * 跨区拖动: @dnd-kit/core DndContext + useDraggable + useDroppable
 * 7 动作: 走 store (createSprint/startSprint/completeSprint/deleteSprint/renameSprint/addToSprint/removeFromSprint)
 */

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  Calendar,
  Plus,
  Play,
  CheckCircle2,
  Trash2,
  Edit3,
  Search,
  Inbox,
  X,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Target,
  Clock,
  TrendingUp,
  Sparkles,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useNemaStore } from "@/lib/nema/nemaStore";
import { useRunDirectory } from "@/lib/run/runDirectorySession";
import { createUnifiedWorkItemFromDrawer } from "@/app/(app)/kanban/unifiedWorkItems";
import { WorkItemDetailDrawer, type WorkItemCreateCommand, type WorkItemDrawerMode } from "@/components/board/WorkItemDetailDrawer";
import { TaskStatusLamp } from "@/components/board/TaskStatusLamp";
import { getSession } from "@/lib/auth";
import type { WorkItem, Sprint, Identity } from "@/types/ids";

// =====================================================================
// 工件卡 (可拖动)
// =====================================================================
function DraggableWorkItemCard({
  item,
  identities,
  onClick,
}: {
  item: WorkItem;
  identities: Identity[];
  onClick?: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { type: "workItem", workItemId: item.id, fromSprintId: item.sprint_id },
  });
  const assignee = identities.find((i) => i.id === item.assignee_id);
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onClick?.(item.id)}
      data-testid={`sprint-card-${item.id}`}
      className={`group anime-panel p-3 cursor-grab active:cursor-grabbing transition-all ${
        isDragging ? "opacity-30" : "lift-on-hover"
      }`}
    >
      <div className="flex items-start gap-2">
        <GripVertical className="w-3 h-3 text-ink-mute opacity-0 group-hover:opacity-100 transition-opacity mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            <TaskStatusLamp status={item.status} workItemId={item.id} size="sm" />
            <span className="font-mono text-[10px] text-info font-semibold">{item.key}</span>
            <span
              className={`font-mono text-[9px] px-1.5 py-0.5 rounded font-bold ${
                item.priority === "p0" ? "text-err" :
                item.priority === "p1" ? "text-warn" :
                item.priority === "p2" ? "text-info" : "text-ink-mute"
              }`}
            >
              {item.priority.toUpperCase()}
            </span>
            {item.story_points != null && (
              <span className="anime-hud-tag text-[9px] ml-auto">{item.story_points} SP</span>
            )}
          </div>
          <div className="text-[12px] text-ink-DEFAULT leading-snug line-clamp-2">{item.title}</div>
          {assignee && (
            <div className="flex items-center gap-1 mt-1.5 text-[10px] text-ink-mute font-mono">
              <span className="inline-block w-3 h-3 rounded-full bg-accent/30 border border-accent/50" />
              {assignee.display_name}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// =====================================================================
// Drop zone
// =====================================================================
function DroppableSprintColumn({
  sprintId,
  status,
  children,
  label,
  count,
}: {
  sprintId: string;
  status: "todo" | "in_progress" | "review" | "done";
  children: React.ReactNode;
  label: string;
  count: number;
}) {
  const id = `sprint-${sprintId}-${status}`;
  const { setNodeRef, isOver } = useDroppable({ id, data: { sprintId, status, type: "column" } });
  const tone =
    status === "todo" ? "var(--color-text-mute)" :
    status === "in_progress" ? "var(--color-primary)" :
    status === "review" ? "var(--color-accent-violet)" :
    "var(--ok-DEFAULT)";
  return (
    <div
      ref={setNodeRef}
      data-testid={`sprint-col-${sprintId}-${status}`}
      className="rounded-md p-2 min-h-[120px] border transition-all"
      style={{
        background: isOver ? "color-mix(in srgb, var(--color-primary) 10%, transparent)" : "var(--bg-soft)",
        borderColor: isOver ? "var(--color-primary)" : "var(--color-border-subtle)",
        borderStyle: isOver ? "solid" : "dashed",
      }}
    >
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: tone, boxShadow: `0 0 6px ${tone}` }} />
          <span className="text-[10px] font-mono uppercase tracking-wider font-semibold" style={{ color: tone }}>
            {label}
          </span>
        </div>
        <span className="text-[10px] text-ink-mute font-mono">{count}</span>
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

// =====================================================================
// Backlog (整个左列是 1 个 drop zone, 拖到 backlog = removeFromSprint)
// =====================================================================
function BacklogDropZone({ children, count, onRequestAdd }: { children: React.ReactNode; count: number; onRequestAdd?: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: "backlog", data: { type: "backlog" } });
  return (
    <div
      ref={setNodeRef}
      data-testid="sprint-backlog"
      className="rounded-lg p-3 border-2 transition-all"
      style={{
        background: isOver ? "color-mix(in srgb, var(--color-secondary) 10%, transparent)" : "var(--bg-card)",
        borderColor: isOver ? "var(--color-secondary)" : "var(--color-border-subtle)",
        borderStyle: isOver ? "solid" : "dashed",
      }}
    >
      <div className="flex items-center gap-2 mb-3">
        <Inbox className="w-4 h-4" style={{ color: "var(--color-secondary)" }} />
        <h3 className="text-sm font-bold text-ink-DEFAULT">Backlog</h3>
        <span className="anime-hud-tag ml-auto">{count}</span>
      </div>
      {onRequestAdd && (
        <button
          type="button"
          data-testid="sprint-backlog-add-card"
          onClick={onRequestAdd}
          className="btn-primary cel-btn-3d mb-3 w-full inline-flex items-center justify-center gap-1.5 !min-h-[34px] !px-2.5 !py-1.5 text-[11px] font-extrabold group"
          title="添加任务卡到 Backlog"
        >
          <Plus size={12} className="group-hover:rotate-90 transition-transform duration-200" />
          <span>添加 Backlog</span>
        </button>
      )}
      <p className="text-[10px] text-ink-mute font-mono mb-3">
        拖动卡片到右侧 Sprint 加入计划
      </p>
      <div className="space-y-2 max-h-[calc(100vh-360px)] overflow-y-auto pr-1">{children}</div>
    </div>
  );
}

// =====================================================================
// Sprint 卡片 (右侧一张)
// =====================================================================
function SprintCard({
  sprint,
  items,
  identities,
  onStart,
  onComplete,
  onDelete,
  onRename,
}: {
  sprint: Sprint;
  items: WorkItem[];
  identities: Identity[];
  onStart: () => void;
  onComplete: () => void;
  onDelete: () => void;
  onRename: (name: string, goal: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(sprint.name);
  const [editGoal, setEditGoal] = useState(sprint.goal);

  const statusTone =
    sprint.status === "active" ? "var(--color-primary)" :
    sprint.status === "completed" ? "var(--ok-DEFAULT)" :
    sprint.status === "cancelled" ? "var(--err-DEFAULT)" :
    "var(--color-accent-violet)";
  const statusLabel =
    sprint.status === "active" ? "進行中" :
    sprint.status === "completed" ? "已完成" :
    sprint.status === "cancelled" ? "已取消" : "計劃中";

  const committedPts = items.reduce((sum, w) => sum + (w.story_points ?? 0), 0);
  const donePts = items.filter((w) => w.status === "done").reduce((sum, w) => sum + (w.story_points ?? 0), 0);
  const progressPct = committedPts > 0 ? Math.round((donePts / committedPts) * 100) : 0;
  const capacityUsedPct = sprint.capacity_points > 0 ? Math.round((committedPts / sprint.capacity_points) * 100) : 0;

  const cols = [
    { status: "todo" as const, label: "TODO" },
    { status: "in_progress" as const, label: "DOING" },
    { status: "review" as const, label: "REVIEW" },
    { status: "done" as const, label: "DONE" },
  ];

  return (
    <div
      data-testid={`sprint-block-${sprint.id}`}
      className="anime-panel anime-chamfer p-4 mb-3"
      style={{ borderLeft: `3px solid ${statusTone}` }}
    >
      {/* 头部 */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Target className="w-3.5 h-3.5 shrink-0" style={{ color: statusTone }} />
            {editing ? (
              <input
                data-testid={`sprint-rename-input-${sprint.id}`}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="text-sm font-bold bg-bg-soft border border-line rounded px-2 py-0.5 flex-1"
                autoFocus
              />
            ) : (
              <h3 className="text-sm font-bold text-ink-DEFAULT truncate">{sprint.name}</h3>
            )}
            <span
              className="anime-hud-tag text-[9px]"
              style={{ color: statusTone, borderColor: `color-mix(in srgb, ${statusTone} 40%, transparent)`, background: `color-mix(in srgb, ${statusTone} 12%, transparent)` }}
            >
              {statusLabel}
            </span>
            {sprint.status === "active" && <span className="w-1.5 h-1.5 rounded-full pulse-ok" style={{ background: statusTone, boxShadow: `0 0 8px ${statusTone}` }} />}
          </div>
          {editing ? (
            <input
              value={editGoal}
              onChange={(e) => setEditGoal(e.target.value)}
              className="text-[11px] text-ink-dim bg-bg-soft border border-line rounded px-2 py-0.5 w-full"
              placeholder="Sprint goal"
            />
          ) : (
            sprint.goal && <p className="text-[11px] text-ink-dim line-clamp-1">{sprint.goal}</p>
          )}
          <div className="flex items-center gap-3 mt-1.5 text-[10px] text-ink-mute font-mono">
            <span className="flex items-center gap-1"><Clock className="w-2.5 h-2.5" />{sprint.start_date.slice(0, 10)} → {sprint.end_date.slice(0, 10)}</span>
            <span>·</span>
            <span>{items.length} cards</span>
            <span>·</span>
            <span style={{ color: capacityUsedPct > 100 ? "var(--err-DEFAULT)" : "inherit" }}>{committedPts}/{sprint.capacity_points} SP ({capacityUsedPct}%)</span>
          </div>
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center gap-1 shrink-0">
          {editing ? (
            <>
              <button
                onClick={() => { onRename(editName, editGoal); setEditing(false); }}
                className="btn-primary text-[10px] py-1"
                data-testid={`sprint-rename-save-${sprint.id}`}
              >
                <CheckCircle2 className="w-3 h-3" />
              </button>
              <button onClick={() => { setEditName(sprint.name); setEditGoal(sprint.goal); setEditing(false); }} className="btn text-[10px] py-1">
                <X className="w-3 h-3" />
              </button>
            </>
          ) : (
            <>
              {sprint.status === "planned" && (
                <button onClick={onStart} className="btn-primary text-[10px] py-1" data-testid={`sprint-start-${sprint.id}`}>
                  <Play className="w-3 h-3" /> 启动
                </button>
              )}
              {sprint.status === "active" && (
                <button onClick={onComplete} className="btn-primary text-[10px] py-1" data-testid={`sprint-complete-${sprint.id}`} style={{ background: "var(--ok-DEFAULT)", borderColor: "var(--ok-DEFAULT)" }}>
                  <CheckCircle2 className="w-3 h-3" /> 完成
                </button>
              )}
              {sprint.status !== "active" && sprint.status !== "completed" && (
                <button onClick={() => setEditing(true)} className="btn text-[10px] py-1" data-testid={`sprint-edit-${sprint.id}`}>
                  <Edit3 className="w-3 h-3" />
                </button>
              )}
              {(sprint.status === "planned" || sprint.status === "cancelled") && (
                <button onClick={onDelete} className="btn text-[10px] py-1 hover:text-err" data-testid={`sprint-delete-${sprint.id}`}>
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* 进度条 (active 才显示) */}
      {sprint.status === "active" && (
        <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] text-ink-mute font-mono flex items-center gap-1">
              <TrendingUp className="w-2.5 h-2.5" />完成度
            </span>
            <span className="text-[10px] font-mono font-bold" style={{ color: statusTone }}>{progressPct}% ({donePts}/{committedPts} SP)</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-surface-elevated)" }}>
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, var(--color-primary), var(--ok-DEFAULT))`,
                boxShadow: "0 0 6px color-mix(in srgb, var(--color-primary) 50%, transparent)",
              }}
            />
          </div>
        </div>
      )}

      {/* 4 列 kanban */}
      <div className="grid grid-cols-4 gap-2">
        {cols.map((c) => (
          <DroppableSprintColumn
            key={c.status}
            sprintId={sprint.id}
            status={c.status}
            label={c.label}
            count={items.filter((w) => w.status === c.status).length}
          >
            {items.filter((w) => w.status === c.status).map((w) => (
              <DraggableWorkItemCard key={w.id} item={w} identities={identities} />
            ))}
          </DroppableSprintColumn>
        ))}
      </div>
    </div>
  );
}

// =====================================================================
// 创建 Sprint Dialog
// =====================================================================
function CreateSprintDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (input: { name: string; goal: string; start_date: string; end_date: string; capacity_points: number }) => void }) {
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [start, setStart] = useState(new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [capacity, setCapacity] = useState(40);
  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);
  if (!open || !portalRoot) return null;
  return createPortal(
    <div className={`${portalRoot.inAppMain ? "absolute" : "fixed"} inset-0 z-50 overflow-hidden`} style={{ background: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <div className="anime-panel anime-chamfer h-full min-h-0 w-full max-w-none overflow-y-auto p-6" onClick={(e) => e.stopPropagation()} data-testid="sprint-create-dialog">
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="w-4 h-4" style={{ color: "var(--color-primary)" }} />
          <h3 className="text-title font-bold">创建新 Sprint</h3>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-1">名称</label>
            <input data-testid="sprint-create-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm" placeholder="Sprint 25 — …" />
          </div>
          <div>
            <label className="block text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-1">目标 (Goal)</label>
            <input data-testid="sprint-create-goal" value={goal} onChange={(e) => setGoal(e.target.value)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm" placeholder="Sprint 目标" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-1">开始日期</label>
              <input data-testid="sprint-create-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-1">结束日期</label>
              <input data-testid="sprint-create-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-1">容量 (SP)</label>
            <input data-testid="sprint-create-capacity" type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(parseInt(e.target.value) || 40)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm font-mono" />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 mt-5">
          <button onClick={onClose} className="btn text-xs">取消</button>
          <button
            data-testid="sprint-create-submit"
            onClick={() => {
              if (!name.trim()) return;
              onCreate({ name: name.trim(), goal: goal.trim(), start_date: new Date(start).toISOString(), end_date: new Date(end).toISOString(), capacity_points: capacity });
              setName(""); setGoal(""); onClose();
            }}
            className="btn-primary text-xs"
          >
            <Plus className="w-3 h-3" /> 创建
          </button>
        </div>
      </div>
    </div>,
    portalRoot.target,
  );
}

// =====================================================================
// 完成 Sprint Dialog (move_uncompleted_to 选择)
// =====================================================================
function CompleteSprintDialog({ open, sprint, onClose, onComplete }: { open: boolean; sprint: Sprint | null; onClose: () => void; onComplete: (move: 'backlog' | 'new_sprint', newSprint?: { name: string; goal: string; start_date: string; end_date: string; capacity_points: number }) => void }) {
  const [move, setMove] = useState<'backlog' | 'new_sprint'>('backlog');
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [capacity, setCapacity] = useState(40);
  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);
  if (!open || !sprint || !portalRoot) return null;
  return createPortal(
    <div className={`${portalRoot.inAppMain ? "absolute" : "fixed"} inset-0 z-50 overflow-hidden`} style={{ background: "rgba(0,0,0,0.6)" }} onClick={onClose}>
      <div className="anime-panel anime-chamfer h-full min-h-0 w-full max-w-none overflow-y-auto p-6" onClick={(e) => e.stopPropagation()} data-testid="sprint-complete-dialog">
        <div className="flex items-center gap-2 mb-4">
          <CheckCircle2 className="w-4 h-4" style={{ color: "var(--ok-DEFAULT)" }} />
          <h3 className="text-title font-bold">完成 Sprint: {sprint.name}</h3>
        </div>
        <p className="text-[12px] text-ink-dim mb-3">未完成卡片如何处理?</p>
        <div className="space-y-2 mb-4">
          <label className="flex items-center gap-2 p-3 rounded border cursor-pointer" style={{ borderColor: move === 'backlog' ? "var(--color-primary)" : "var(--color-border)" }}>
            <input type="radio" checked={move === 'backlog'} onChange={() => setMove('backlog')} />
            <div>
              <div className="text-sm font-semibold">回 Backlog</div>
              <div className="text-[10px] text-ink-mute font-mono">所有未完成卡片 sprint_id 置空</div>
            </div>
          </label>
          <label className="flex items-center gap-2 p-3 rounded border cursor-pointer" style={{ borderColor: move === 'new_sprint' ? "var(--color-primary)" : "var(--color-border)" }}>
            <input type="radio" checked={move === 'new_sprint'} onChange={() => setMove('new_sprint')} />
            <div>
              <div className="text-sm font-semibold">新建 Sprint</div>
              <div className="text-[10px] text-ink-mute font-mono">未完成卡片自动加入新 Sprint</div>
            </div>
          </label>
        </div>
        {move === 'new_sprint' && (
          <div className="space-y-2 mb-4 pl-6 border-l-2" style={{ borderColor: "var(--color-accent-violet)" }}>
            <input data-testid="sprint-complete-newsprint-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm" placeholder="新 Sprint 名称" />
            <input value={goal} onChange={(e) => setGoal(e.target.value)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm" placeholder="Goal" />
            <input type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(parseInt(e.target.value) || 40)} className="w-full bg-bg-soft border border-line rounded px-3 py-1.5 text-sm font-mono" placeholder="Capacity SP" />
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button onClick={onClose} className="btn text-xs">取消</button>
          <button
            data-testid="sprint-complete-submit"
            onClick={() => {
              onComplete(move, move === 'new_sprint' ? { name: name.trim() || "Sprint (续)", goal: goal.trim(), start_date: new Date().toISOString(), end_date: new Date(Date.now() + 14 * 86400000).toISOString(), capacity_points: capacity } : undefined);
              onClose();
            }}
            className="btn-primary text-xs"
            style={{ background: "var(--ok-DEFAULT)", borderColor: "var(--ok-DEFAULT)" }}
          >
            <CheckCircle2 className="w-3 h-3" /> 完成
          </button>
        </div>
      </div>
    </div>,
    portalRoot.target,
  );
}

// =====================================================================
// 主组件
// =====================================================================
export function SprintBoardView({ onSelect, onRequestNewBacklog, worktreeId, projectId, branch }: {
  onSelect?: (id: string) => void;
  /** 与看板 + Add task 共用同一 WorkItemDetailDrawer 新建流程; 未传时组件内自托管 Drawer */
  onRequestNewBacklog?: () => void;
  /** per 2026-11-15: Worktree 隔离 — 传入则只显示该 worktree 的任务/冲刺 */
  worktreeId?: string;
  projectId?: string;
  /** per 2026-11-21 用户发令: branch 级隔离 — 传入则只显示该 branch 的任务;
   *  未绑定 branch (branch_id=null) 的任务全局可见; 不传 = 不过滤 (旧行为) */
  branch?: string;
}) {
  const sprints = useStore((s) => s.sprints);
  const allWorkItems = useStore((s) => s.workItems);
  // per G-9: Backlog 快捷新增走 owner 写入路径（与看板/缺陷页同一写入路径）
  const runDirectory = useRunDirectory();
  // 幂等键（per FR-DI-020；同一用户动作重试复用同一键）
  const newIdempotencyKey = () =>
    `sprint-backlog-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // per 2026-11-17 功能补齐: projectId prop 接线 (此前声明未用) — 按 project_id
  // 过滤 sprints/workItems; 未传保持全局旧行为。
  const visibleSprints = projectId ? sprints.filter((s) => s.project_id === projectId) : sprints;
  const scopedWorkItems = projectId
    ? allWorkItems.filter((w) => w.project_id === projectId)
    : allWorkItems;
  // per 2026-11-15: Worktree 隔离 (未传 worktreeId = 全局视图, 保持旧行为)
  const worktreeScoped = worktreeId
    ? scopedWorkItems.filter((w) => w.worktree_id === worktreeId)
    : scopedWorkItems;
  // per 2026-11-21: branch 级隔离 — 选中 branch 时只显示该 branch + 未绑定的任务
  const workItems = branch
    ? worktreeScoped.filter((w) => !w.branch_id || w.branch_name === branch || w.branch_id === branch)
    : worktreeScoped;
  const identities = useStore((s) => s.identities);
  // per 2026-11-21: 真实会话身份替换占位 UUID — reporter/tenant 从已验证 JWT 取;
  // 无会话时 reporter 留空 (后端从会话注入), 不再伪造 usr-002 / 全零 tenant。
  const session = getSession();
  const createSprint = useStore((s) => s.createSprint);
  const startSprint = useStore((s) => s.startSprint);
  const completeSprint = useStore((s) => s.completeSprint);
  const deleteSprint = useStore((s) => s.deleteSprint);
  const renameSprint = useStore((s) => s.renameSprint);
  const addToSprint = useStore((s) => s.addToSprint);
  const removeFromSprint = useStore((s) => s.removeFromSprint);
  const projects = useStore((s) => s.projects);

  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [backlogDrawerMode, setBacklogDrawerMode] = useState<WorkItemDrawerMode | null>(null);
  const [completeSprintId, setCompleteSprintId] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  const activeProj = projects.find((p) => p.id === projectId) ?? projects[0];
  const handleBacklogServerCreate = useCallback(async (cmd: WorkItemCreateCommand): Promise<string | null> => {
    const client = runDirectory.client;
    if (!client || !worktreeId) return null;
    const created = await createUnifiedWorkItemFromDrawer(
      client,
      runDirectory.focus,
      worktreeId,
      cmd,
      newIdempotencyKey(),
    );
    return created.id;
  }, [runDirectory.client, runDirectory.focus, worktreeId]);

  // 过滤
  const filtered = useMemo(() => {
    if (!search.trim()) return workItems;
    const q = search.toLowerCase();
    return workItems.filter((w) => w.title.toLowerCase().includes(q) || w.key.toLowerCase().includes(q));
  }, [workItems, search]);

  const backlogItems = useMemo(() => filtered.filter((w) => !w.sprint_id), [filtered]);
  const nemaTasks = useNemaStore((s) => s.nemaTasks);
  const openNemaAsStarTask = useNemaStore((s) => s.openNemaAsStarTask);
  const promoteAllNemaToBacklog = useNemaStore((s) => s.promoteAllNemaToBacklog);
  const unlinkedNemaTasks = useMemo(() => nemaTasks.filter((t) => !t.workItemId), [nemaTasks]);

  const activeSprints = useMemo(() => visibleSprints.filter((s) => s.status === "active"), [visibleSprints]);
  const plannedSprints = useMemo(() => visibleSprints.filter((s) => s.status === "planned"), [visibleSprints]);
  const completedSprints = useMemo(() => visibleSprints.filter((s) => s.status === "completed" || s.status === "cancelled"), [visibleSprints]);

  // 拖动 sensors
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  // 拖动处理
  const handleDragStart = (e: DragStartEvent) => {
    setActiveDragId(e.active.id as string);
  };
  const handleDragEnd = (e: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = e;
    if (!over) return;
    const workItemId = active.id as string;
    const item = workItems.find((w) => w.id === workItemId);
    if (!item) return;
    const overData = over.data.current as { type?: string; sprintId?: string; status?: string } | undefined;
    if (overData?.type === "backlog") {
      // 拖到 Backlog = remove
      if (item.sprint_id) removeFromSprint(workItemId);
    } else if (overData?.sprintId) {
      // 拖到某 Sprint 列
      if (item.sprint_id !== overData.sprintId) {
        addToSprint(overData.sprintId, workItemId);
      }
    }
  };

  // DragOverlay
  const draggingItem = activeDragId ? workItems.find((w) => w.id === activeDragId) : null;

  // 关闭 dialog 用的 ref
  const completeSprintTarget = completeSprintId ? visibleSprints.find((s) => s.id === completeSprintId) ?? null : null;

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex flex-col h-full" data-testid="sprint-board-view">
        {/* 顶部 action bar */}
        <div className="flex items-center gap-2 mb-4">
          <div className="anime-panel flex-1 flex items-center gap-2 px-3 py-1.5">
            <Search className="w-3.5 h-3.5 text-ink-mute" />
            <input
              data-testid="sprint-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索 work-item (title / key)..."
              className="bg-transparent flex-1 text-sm focus:outline-none placeholder:text-ink-mute"
            />
            {search && (
              <button onClick={() => setSearch("")} className="text-ink-mute hover:text-ink">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            data-testid="sprint-create-button"
            onClick={() => setShowCreate(true)}
            className="btn-primary text-xs shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> 创建 Sprint
          </button>
        </div>

        {/* 主区: 左 Backlog / 右 Sprint 栈 */}
        <div className="grid grid-cols-12 gap-4 flex-1 min-h-0">
          {/* 左侧 Backlog */}
          <div className="col-span-12 lg:col-span-4">
            <BacklogDropZone
              count={backlogItems.length}
              onRequestAdd={
                onRequestNewBacklog ??
                (() => setBacklogDrawerMode({ kind: "new", defaultStatus: "todo", targetLabel: "Backlog" }))
              }
            >
              {backlogItems.length === 0 ? (
                <div className="text-center text-ink-mute italic py-6 text-xs">无 Backlog 卡片</div>
              ) : (
                backlogItems.map((w) => <DraggableWorkItemCard key={w.id} item={w} identities={identities} onClick={onSelect} />)
              )}
              {unlinkedNemaTasks.length > 0 && (
                <div
                  data-testid="sprint-backlog-nema-import"
                  className="mt-2 rounded-lg border border-accent/30 bg-accent/5 p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-accent">
                    <span>.nema 文件任务 ({unlinkedNemaTasks.length})</span>
                    <button
                      type="button"
                      data-testid="sprint-import-all-nema"
                      onClick={() =>
                        void promoteAllNemaToBacklog({
                          projectId: projectId ?? activeProj?.id,
                          worktreeId,
                          tenantId: activeProj?.tenant_id,
                        })
                      }
                      className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 hover:bg-accent/20"
                    >
                      全部转入 Backlog
                    </button>
                  </div>
                  <ul className="space-y-1">
                    {unlinkedNemaTasks.map((t) => (
                      <li
                        key={t.id}
                        data-testid={`sprint-nema-task-${t.id}`}
                        className="flex items-center justify-between gap-2 rounded border border-line bg-bg-card px-2 py-1 text-[11px]"
                      >
                        <span className="truncate font-mono text-ink" title={t.filePath}>
                          {t.title || t.filePath}
                        </span>
                        <button
                          type="button"
                          data-testid={`sprint-import-nema-${t.id}`}
                          onClick={() =>
                            void openNemaAsStarTask(t.id, {
                              status: "todo",
                              projectId: projectId ?? activeProj?.id,
                              worktreeId,
                              tenantId: activeProj?.tenant_id,
                            })
                          }
                          className="shrink-0 rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent hover:bg-accent/20"
                        >
                          转入 Backlog
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </BacklogDropZone>
          </div>

          {/* 右侧 Sprint 栈 */}
          <div className="col-span-12 lg:col-span-8 overflow-y-auto pr-1" data-testid="sprint-list">
            {/* Active 永远展开在顶 */}
            {activeSprints.map((sp) => (
              <SprintCard
                key={sp.id}
                sprint={sp}
                items={filtered.filter((w) => w.sprint_id === sp.id)}
                identities={identities}
                onStart={() => startSprint(sp.id)}
                onComplete={() => setCompleteSprintId(sp.id)}
                onDelete={() => deleteSprint(sp.id)}
                onRename={(name, goal) => renameSprint(sp.id, name, goal)}
              />
            ))}

            {/* Planned 展开 */}
            {plannedSprints.length > 0 && (
              <div className="mb-3">
                <h4 className="text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-2 flex items-center gap-1">
                  <ChevronDown className="w-3 h-3" /> 計劃中 ({plannedSprints.length})
                </h4>
                {plannedSprints.map((sp) => (
                  <SprintCard
                    key={sp.id}
                    sprint={sp}
                    items={filtered.filter((w) => w.sprint_id === sp.id)}
                    identities={identities}
                    onStart={() => startSprint(sp.id)}
                    onComplete={() => setCompleteSprintId(sp.id)}
                    onDelete={() => deleteSprint(sp.id)}
                    onRename={(name, goal) => renameSprint(sp.id, name, goal)}
                  />
                ))}
              </div>
            )}

            {/* Completed 折叠 */}
            {completedSprints.length > 0 && (
              <div className="mb-3">
                <button
                  onClick={() => setShowCompleted((s) => !s)}
                  className="text-[10px] text-ink-mute font-mono uppercase tracking-wider mb-2 flex items-center gap-1 hover:text-ink"
                  data-testid="sprint-completed-toggle"
                >
                  {showCompleted ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  {showCompleted ? "收起" : "展开"} 已完成 ({completedSprints.length})
                </button>
                {showCompleted && completedSprints.map((sp) => (
                  <SprintCard
                    key={sp.id}
                    sprint={sp}
                    items={filtered.filter((w) => w.sprint_id === sp.id)}
                    identities={identities}
                    onStart={() => startSprint(sp.id)}
                    onComplete={() => setCompleteSprintId(sp.id)}
                    onDelete={() => deleteSprint(sp.id)}
                    onRename={(name, goal) => renameSprint(sp.id, name, goal)}
                  />
                ))}
              </div>
            )}

            {visibleSprints.length === 0 && (
              <div className="anime-panel p-13 text-center">
                <Target className="w-10 h-10 mx-auto mb-3 text-ink-mute" />
                <h3 className="text-title font-bold mb-1">尚無 Sprint</h3>
                <p className="text-sm text-ink-dim mb-4">创建第一个 Sprint 开始计划</p>
                <button onClick={() => setShowCreate(true)} className="btn-primary text-sm">
                  <Plus className="w-4 h-4" /> 创建 Sprint
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Dialogs */}
        <CreateSprintDialog
          open={showCreate}
          onClose={() => setShowCreate(false)}
          onCreate={(input) => createSprint(projectId ? { ...input, project_id: projectId } : input)}
        />
        <CompleteSprintDialog
          open={!!completeSprintId}
          sprint={completeSprintTarget}
          onClose={() => setCompleteSprintId(null)}
          onComplete={(move, newSprint) => {
            if (completeSprintId) completeSprint(completeSprintId, move, newSprint);
          }}
        />
        {!onRequestNewBacklog && (
          <WorkItemDetailDrawer
            open={backlogDrawerMode}
            onClose={() => setBacklogDrawerMode(null)}
            projectId={projectId || activeProj?.id || ""}
            tenantId={session?.payload.tenant_id ?? activeProj?.tenant_id ?? ""}
            reporterId={session?.payload.user_id ?? activeProj?.owner_id}
            onCreate={runDirectory.client && worktreeId ? handleBacklogServerCreate : undefined}
          />
        )}

        {/* Drag overlay */}
        <DragOverlay>
          {draggingItem ? (
            <div className="anime-panel p-3 opacity-90 rotate-2 shadow-2xl" style={{ boxShadow: "var(--shadow-lg)" }}>
              <div className="font-mono text-[10px] text-info">{draggingItem.key}</div>
              <div className="text-[12px] text-ink-DEFAULT line-clamp-1">{draggingItem.title}</div>
            </div>
          ) : null}
        </DragOverlay>
      </div>
    </DndContext>
  );
}
