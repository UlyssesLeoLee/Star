"use client";

// 记忆模块的公共界面件: 未接入说明、校验列表、错误文案、冲突提示 (FR-MU-050 / FR-MU-011)

import type { ReactNode } from "react";
import type { MemoryMutationError } from "@/lib/memory/store";
import { MEMORY_ISSUE_MESSAGE, type MemoryIssue } from "@/lib/memory/validation";

export function MemoryStorageNotice() {
  return (
    <div
      data-testid="memory-storage-status"
      className="rounded-lg border border-line bg-bg-soft/60 px-3 py-2 text-[11px] leading-relaxed text-ink-dim"
    >
      <span className="font-semibold text-ink">本地草稿</span>：保存于本浏览器（localStorage 键 star-memory:v1）
      <span className="mx-1.5 text-ink-mute">·</span>未接入记忆所有者（Memory Owner）
      <span className="mx-1.5 text-ink-mute">·</span>不参与任何 Agent / Run 注入
    </div>
  );
}

export function MemoryIssueList({ issues }: { issues: readonly MemoryIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul data-testid="memory-errors" className="space-y-0.5 rounded-lg border border-err/40 bg-err/10 px-3 py-2 text-[11px] text-err">
      {issues.map((issue, index) => (
        <li key={`${issue.code}-${issue.field}-${index}`}>
          {MEMORY_ISSUE_MESSAGE[issue.code]}（{issue.field}）
        </li>
      ))}
    </ul>
  );
}

export function describeMemoryError(error: MemoryMutationError): string {
  switch (error.code) {
    case "validation":
      return error.issues.map((issue) => MEMORY_ISSUE_MESSAGE[issue.code]).join("；");
    case "revision_conflict":
      return `已被其他窗口修改（当前 revision ${error.currentRevision}）`;
    case "not_found":
      return "该条目已不存在，请刷新页面";
    case "capacity_full":
      return `条目数量已达上限 ${error.max}，请先遗忘不再需要的条目`;
  }
}

export function MemoryConflictBanner({ children, onReload }: { children: ReactNode; onReload: () => void }) {
  return (
    <div data-testid="memory-conflict" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
      <span>{children}</span>
      <button
        type="button"
        data-testid="memory-reload"
        onClick={onReload}
        className="rounded border border-warn/50 px-2 py-0.5 text-[11px] text-warn hover:bg-warn/10"
      >
        重新载入（放弃本地草稿）
      </button>
    </div>
  );
}
