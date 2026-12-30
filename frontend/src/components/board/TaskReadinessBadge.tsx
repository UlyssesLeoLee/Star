// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import type { OrdinaryStatus } from "@/lib/agent/executionContract";

const READINESS_META: Record<
  OrdinaryStatus,
  { symbol: string; label: string; className: string }
> = {
  ready: {
    symbol: "●",
    label: "就绪",
    className: "border-accent/40 bg-accent/10 text-accent",
  },
  needs_attention: {
    symbol: "▲",
    label: "需关注",
    className: "border-warn/40 bg-warn/10 text-warn",
  },
  blocked: {
    symbol: "■",
    label: "阻塞",
    className: "border-err/40 bg-err/10 text-err",
  },
  completed: {
    symbol: "✓",
    label: "已完成",
    className: "border-ok/40 bg-ok/10 text-ok",
  },
};

export function mapWorkItemStatusToOrdinary(status: string): OrdinaryStatus {
  if (status === "done") return "completed";
  if (status === "blocked") return "blocked";
  if (status === "review" || status === "wontfix") return "needs_attention";
  return "ready";
}

export interface TaskReadinessBadgeProps {
  status: OrdinaryStatus;
  nextAction?: string;
}

/**
 * Level-0 progressive-disclosure badge hiding internal governance/ISO
 * terminology behind plain-language readiness + non-color status symbol.
 */
export function TaskReadinessBadge({ status, nextAction }: TaskReadinessBadgeProps) {
  const meta = READINESS_META[status];
  return (
    <span
      data-testid="task-readiness-badge"
      title={nextAction}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.className}`}
    >
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{meta.label}</span>
    </span>
  );
}
