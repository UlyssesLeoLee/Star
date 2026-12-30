// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { clsx } from "clsx";
import type { WorkItemStatus } from "@/types/ids";
import {
  useLangGraphRuntimeStore,
  type LangGraphThreadStatus,
} from "@/lib/langgraph/starLangGraphOrchestrator";

export interface TaskStatusLampMeta {
  /** Canonical tone key for data attributes & testing. */
  toneKey: "idle" | "running" | "review" | "blocked" | "done" | "archived";
  /** Solid hex color for SVG / inline LED glow. */
  color: string;
  /** Glow halo RGBA string for LED bloom. */
  glowRgba: string;
  /** Human-readable status description (tooltip / aria-label). */
  label: string;
  /** Whether the lamp emits a breathing pulse ring (active / attention needed). */
  pulse: boolean;
}

const STATUS_LAMP_MAP: Record<WorkItemStatus, TaskStatusLampMeta> = {
  todo: {
    toneKey: "idle",
    color: "#94a3b8",
    glowRgba: "rgba(148, 163, 184, 0.35)",
    label: "待办 (空闲)",
    pulse: false,
  },
  in_progress: {
    toneKey: "running",
    color: "#38bdf8",
    glowRgba: "rgba(56, 189, 248, 0.85)",
    label: "进行中 (执行中)",
    pulse: true,
  },
  review: {
    toneKey: "review",
    color: "#f59e0b",
    glowRgba: "rgba(245, 158, 11, 0.85)",
    label: "评审中 (待人工确认)",
    pulse: true,
  },
  blocked: {
    toneKey: "blocked",
    color: "#ef4444",
    glowRgba: "rgba(239, 68, 68, 0.85)",
    label: "阻塞 (需要处理)",
    pulse: true,
  },
  done: {
    toneKey: "done",
    color: "#22c55e",
    glowRgba: "rgba(34, 197, 94, 0.8)",
    label: "已完成",
    pulse: false,
  },
  wontfix: {
    toneKey: "archived",
    color: "#64748b",
    glowRgba: "rgba(100, 116, 139, 0.3)",
    label: "已归档",
    pulse: false,
  },
};

/**
 * Single-source-of-truth LED status lamp descriptor shared by HTML cards
 * (Kanban, Swimlane, Sprint, Sidebar) and SVG nodes (Unified Infinite Canvas).
 */
export function getTaskStatusLampMeta(
  status: WorkItemStatus | string,
  langGraphStatus?: LangGraphThreadStatus | null,
): TaskStatusLampMeta {
  if (langGraphStatus === "running") {
    return {
      toneKey: "running",
      color: "#38bdf8",
      glowRgba: "rgba(56, 189, 248, 0.9)",
      label: "进行中 · Agent 正在执行",
      pulse: true,
    };
  }
  if (langGraphStatus === "interrupted") {
    return {
      toneKey: "review",
      color: "#f59e0b",
      glowRgba: "rgba(245, 158, 11, 0.9)",
      label: "待审批 · LangGraph 人工门禁挂起",
      pulse: true,
    };
  }
  if (status in STATUS_LAMP_MAP) {
    return STATUS_LAMP_MAP[status as WorkItemStatus];
  }
  return STATUS_LAMP_MAP.todo;
}

export interface TaskStatusLampProps {
  status: WorkItemStatus | string;
  /** Optional workItemId to reflect live LangGraph running/interrupted LED state. */
  workItemId?: string;
  size?: "xs" | "sm" | "md";
  showLabel?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: { outer: "size-2", core: "size-1.5" },
  sm: { outer: "size-2.5", core: "size-2" },
  md: { outer: "size-3", core: "size-2.5" },
} as const;

/**
 * Agent-style LED status lamp for task cards across STAR:
 * - Distinct semantic color per task state (slate/cyan/amber/red/green)
 * - Soft LED bloom + breathing halo for active/attention states
 * - Respects `prefers-reduced-motion` and exposes accessible status text
 */
export function TaskStatusLamp({
  status,
  workItemId,
  size = "sm",
  showLabel = false,
  className,
}: TaskStatusLampProps) {
  const activeThreadStatus = useLangGraphRuntimeStore((s) => {
    if (!workItemId) return null;
    let latest: { status: LangGraphThreadStatus; updatedAt: string } | null = null;
    for (const t of Object.values(s.threads)) {
      if (t.workItemId !== workItemId) continue;
      if (t.status !== "running" && t.status !== "interrupted") continue;
      if (!latest || t.updatedAt > latest.updatedAt) {
        latest = { status: t.status, updatedAt: t.updatedAt };
      }
    }
    return latest?.status ?? null;
  });

  const meta = getTaskStatusLampMeta(status, activeThreadStatus);
  const dims = SIZE_MAP[size];

  return (
    <span
      role="status"
      aria-label={`任务状态灯：${meta.label}`}
      title={`状态灯：${meta.label}`}
      data-testid={workItemId ? `task-status-lamp-${workItemId}` : "task-status-lamp"}
      data-status-lamp={meta.toneKey}
      className={clsx("inline-flex items-center gap-1.5 shrink-0", className)}
    >
      <span className={clsx("relative inline-flex items-center justify-center", dims.outer)}>
        {meta.pulse && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping"
            style={{ backgroundColor: meta.color }}
          />
        )}
        <span
          aria-hidden="true"
          className={clsx(
            "relative inline-block rounded-full border border-white/30",
            dims.core,
          )}
          style={{
            backgroundColor: meta.color,
            boxShadow: `0 0 8px ${meta.glowRgba}, inset 0 1px 1px rgba(255,255,255,0.55)`,
          }}
        />
      </span>
      {showLabel && (
        <span className="text-[10px] font-medium text-ink-dim">{meta.label}</span>
      )}
    </span>
  );
}
