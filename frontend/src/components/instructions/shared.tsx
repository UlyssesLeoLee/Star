"use client";

// 指令配置界面的共用部件: 执行状态说明、错误与警告列表、任务类型选择、写入错误的中文说明。
// 执行状态诚实标注: 配置只用于预览, 不发送给模型, 不执行工具, 不注入每轮引导。

import type { MutationError } from "@/lib/instructions/profiles";
import { TOOL_ENTRY_ISSUE_MESSAGE } from "@/lib/instructions/toolEntries";
import type { ToolEntryIssue } from "@/lib/instructions/toolEntries";
import { TASK_KINDS } from "@/lib/instructions/types";
import type { TaskKind } from "@/lib/instructions/types";
import { ISSUE_MESSAGE, WARNING_MESSAGE } from "@/lib/instructions/validation";
import type { ValidationIssue, WarningCode } from "@/lib/instructions/validation";

export const FIELD_CLASS =
  "w-full rounded border border-line bg-bg-soft px-2 py-1.5 text-xs text-ink outline-none focus:border-accent";
export const LABEL_CLASS = "block space-y-1 text-[11px] text-ink-dim";
export const PRIMARY_BUTTON =
  "rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50";
export const GHOST_BUTTON =
  "rounded-lg border border-line px-3 py-1.5 text-xs text-ink-dim hover:bg-bg-soft disabled:cursor-not-allowed disabled:opacity-50";
export const DANGER_BUTTON =
  "rounded-lg border border-err/50 px-3 py-1.5 text-xs text-err hover:bg-err/10 disabled:cursor-not-allowed disabled:opacity-50";

export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  story: "用户故事",
  task: "任务",
  bug: "缺陷",
  spike: "探索",
  epic: "史诗",
};

export function ExecutionNotice() {
  return (
    <div data-testid="instruction-execution-notice" className="space-y-1 rounded-lg border border-line bg-bg-soft/60 p-3 text-[11px] text-ink-dim">
      <p>配置只保存在本浏览器（localStorage）；服务端同步未接入。</p>
      <p>执行状态：未接入。这里的配置只用于预览快照，不会发送给模型，也不会执行工具或注入每轮引导。</p>
    </div>
  );
}

export function LoadingCard({ testId }: { testId: string }) {
  return (
    <div data-testid={testId} className="rounded-xl border border-line bg-bg-card p-4 text-xs text-ink-mute">
      正在载入本地配置…
    </div>
  );
}

export function PersistenceBanner({ message }: { message: string | null }) {
  if (message === null) return null;
  return (
    <p data-testid="instruction-persistence-error" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
      {message}
    </p>
  );
}

export function IssueList({
  errors,
  warnings,
}: {
  errors: ValidationIssue[];
  warnings: ValidationIssue<WarningCode>[];
}) {
  if (errors.length === 0 && warnings.length === 0) return null;
  return (
    <ul data-testid="instruction-issues" className="space-y-1 rounded-lg border border-line bg-bg-soft/60 p-3">
      {errors.map((issue, index) => (
        <li key={`e-${issue.field}-${issue.code}-${index}`} className="text-[11px] text-err">
          {issue.field}：{ISSUE_MESSAGE[issue.code]}
        </li>
      ))}
      {warnings.map((issue, index) => (
        <li key={`w-${issue.field}-${issue.code}-${index}`} className="text-[11px] text-warn">
          {issue.field}：{WARNING_MESSAGE[issue.code]}
        </li>
      ))}
    </ul>
  );
}

export function ToolIssueList({ issues }: { issues: ToolEntryIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul data-testid="instruction-tool-issues" className="space-y-1 rounded-lg border border-line bg-bg-soft/60 p-3">
      {issues.map((issue, index) => (
        <li key={`${issue.field}-${issue.code}-${index}`} className="text-[11px] text-err">
          {issue.field}：{TOOL_ENTRY_ISSUE_MESSAGE[issue.code]}
        </li>
      ))}
    </ul>
  );
}

export function KindPicker({
  value,
  onChange,
  testId,
}: {
  value: TaskKind[];
  onChange: (next: TaskKind[]) => void;
  testId: string;
}) {
  const toggle = (kind: TaskKind) =>
    onChange(value.includes(kind) ? value.filter((item) => item !== kind) : [...value, kind]);
  return (
    <fieldset data-testid={testId} className="space-y-1">
      <legend className="text-[11px] text-ink-dim">默认适用的任务类型（不选则不作为任何类型的默认）</legend>
      <div className="flex flex-wrap gap-2">
        {TASK_KINDS.map((kind) => (
          <label
            key={kind}
            className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] ${
              value.includes(kind) ? "border-accent text-accent" : "border-line text-ink-dim"
            }`}
          >
            <input type="checkbox" data-testid={`${testId}-${kind}`} checked={value.includes(kind)} onChange={() => toggle(kind)} />
            {TASK_KIND_LABEL[kind]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** 写入失败的中文说明 (校验错误由 IssueList 单独展示)。 */
export function describeMutationError(error: MutationError): string {
  switch (error.code) {
    case "validation":
      return "请先修正上方的问题，配置未保存。";
    case "tool_validation":
      return "工具信息未通过校验，未保存。";
    case "capacity_full":
      return "工具数量已达上限，请先删除不再使用的工具。";
    case "name_duplicate":
      return ISSUE_MESSAGE.name_duplicate;
    case "revision_conflict":
      return `保存被拒绝：配置已被其他窗口修改（当前版本 ${error.currentRevision}）。草稿已保留，可重新载入。`;
    case "not_found":
      return "该配置已不存在。";
    case "in_use":
      return `正被 ${error.workItemIds.length} 个任务卡绑定，请先解除绑定后再删除。`;
    case "tool_in_use":
      return `正被 ${error.profileIds.length} 个函数调用配置选用，请先从这些配置中移除后再改名或删除。`;
    case "unknown_profile":
      return "绑定的配置不存在，请重新选择。";
  }
}
