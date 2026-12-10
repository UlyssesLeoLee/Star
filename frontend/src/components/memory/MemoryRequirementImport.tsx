"use client";

// 要件定义导入 (FR-MU-024): 解析要件定义文本, 把 FR-/NFR- 编号条目逐条保存为项目作用域的生效锚点。
// 解析是纯函数 (requirements.ts); 保存经 store.createEntry (校验 + 同一作用域内编号唯一)。
// 导入不是原子操作: 逐条保存, 结果中逐条列出成功与失败。

import { useMemo, useState } from "react";
import { localIsoDate } from "@/lib/memory/calendar";
import { parseRequirementDefinition, requirementToEntryInput } from "@/lib/memory/requirements";
import type { RequirementImportDefaults } from "@/lib/memory/requirements";
import { useMemoryStore } from "@/lib/memory/store";
import { MEMORY_LIMITS, MEMORY_REQUIREMENT_KIND_LABEL, MEMORY_TIMINGS, MEMORY_TIMING_LABEL } from "@/lib/memory/types";
import type { MemoryTiming } from "@/lib/memory/types";
import { describeMemoryError } from "./shared";

const SKIP_REASON_LABEL = {
  duplicate_in_text: "原文中重复出现",
  over_limit: `超过导入上限 ${MEMORY_LIMITS.requirementImportMax} 条`,
} as const;

const FIELD_CLASS =
  "w-full rounded border border-line bg-bg-soft px-2 py-1.5 text-xs text-ink outline-none focus:border-accent";
const LABEL_CLASS = "block space-y-1 text-[11px] text-ink-dim";

export interface MemoryRequirementImportProps {
  /** 导入完成后调用, 父级据此显示结果。 */
  onImported: (message: string) => void;
}

export function MemoryRequirementImport({ onImported }: MemoryRequirementImportProps) {
  const [text, setText] = useState("");
  const [calendarDate, setCalendarDate] = useState(() => localIsoDate());
  const [scopeRef, setScopeRef] = useState("");
  const [timing, setTiming] = useState<MemoryTiming>("main");
  const [report, setReport] = useState<string | null>(null);

  const parsed = useMemo(() => parseRequirementDefinition(text), [text]);
  const importable = parsed.items.length > 0;

  const handleImport = () => {
    if (!importable) return;
    const defaults: RequirementImportDefaults = { calendarDate, scopeRef: scopeRef.trim(), timing };
    const store = useMemoryStore.getState();
    let created = 0;
    const failures: string[] = [];
    for (const item of parsed.items) {
      const result = store.createEntry(requirementToEntryInput(item, defaults));
      if (result.ok) created += 1;
      else failures.push(`${item.code}：${describeMemoryError(result.error)}`);
    }
    const skippedText =
      parsed.skipped.length > 0
        ? `；跳过 ${parsed.skipped.length} 条（${parsed.skipped.map((s) => `${s.code} ${SKIP_REASON_LABEL[s.reason]}`).join("、")}）`
        : "";
    const failedText = failures.length > 0 ? `；失败 ${failures.length} 条（${failures.join("；")}）` : "";
    const message = `已导入 ${created} 条要件锚点${skippedText}${failedText}`;
    setReport(message);
    onImported(message);
    if (failures.length === 0) setText("");
  };

  return (
    <details data-testid="memory-requirement-import" className="rounded-xl border border-line bg-bg-card p-3">
      <summary className="cursor-pointer text-xs font-semibold text-ink">导入要件定义（FR-/NFR- 要件锚点）</summary>
      <div className="mt-3 space-y-3">
        <p className="text-[11px] text-ink-dim">
          粘贴要件定义正文。表格首列为编号、或以编号开头的段落会被识别为一条锚点；次列为追溯引用（如 AC-、UT-）的行不计入。每条锚点保存为项目作用域的生效记忆，并绑定到对应的要件定义流程。最多 {MEMORY_LIMITS.requirementImportMax} 条。
        </p>
        <label className={LABEL_CLASS}>
          要件定义正文
          <textarea
            data-testid="memory-requirement-text"
            rows={6}
            className={`${FIELD_CLASS} font-mono`}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setReport(null);
            }}
            placeholder={"| 编号 | 名称 |\n| FR-MU-020 | 压缩 |"}
          />
        </label>
        <div className="grid gap-2 md:grid-cols-4">
          <label className={LABEL_CLASS}>
            日历日期
            <input data-testid="memory-requirement-date" type="date" className={FIELD_CLASS} value={calendarDate} onChange={(e) => setCalendarDate(e.target.value)} />
          </label>
          <label className={LABEL_CLASS}>
            生效时间点
            <select data-testid="memory-requirement-timing" className={FIELD_CLASS} value={timing} onChange={(e) => setTiming(e.target.value as MemoryTiming)}>
              {MEMORY_TIMINGS.map((item) => (
                <option key={item} value={item}>
                  {MEMORY_TIMING_LABEL[item]}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL_CLASS}>
            作用域标识（可选，文本）
            <input data-testid="memory-requirement-scope-ref" className={FIELD_CLASS} value={scopeRef} onChange={(e) => setScopeRef(e.target.value)} />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              data-testid="memory-requirement-import-run"
              disabled={!importable}
              onClick={handleImport}
              className="w-full rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              导入 {parsed.items.length} 条锚点
            </button>
          </div>
        </div>
        <p data-testid="memory-requirement-summary" className="text-[11px] text-ink-dim">
          识别 {parsed.items.length} 条{parsed.skipped.length > 0 ? `，跳过 ${parsed.skipped.length} 条` : ""}。
        </p>
        {parsed.items.length > 0 && (
          <ul data-testid="memory-requirement-preview" className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-line/60 bg-bg-soft/40 p-2">
            {parsed.items.map((item) => (
              <li key={`${item.code}-${item.line}`} data-testid={`memory-requirement-preview-${item.code}`} className="text-[11px] text-ink-dim">
                <span className="font-mono text-ink">{item.code}</span> · {MEMORY_REQUIREMENT_KIND_LABEL[item.kind]} · {item.title}
                {item.truncated ? "（正文已截断）" : ""}
              </li>
            ))}
          </ul>
        )}
        {report !== null && (
          <p data-testid="memory-requirement-report" className="text-[11px] text-ink-dim">
            {report}
          </p>
        )}
      </div>
    </details>
  );
}
