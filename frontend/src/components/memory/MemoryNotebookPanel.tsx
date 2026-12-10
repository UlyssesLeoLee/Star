"use client";

// 备忘页签 (FR-MU-030): 人类用日历区分记忆。按日期列出条目, 支持月份切换与新增备忘。

import { useMemo, useState } from "react";
import { useMemoryStore } from "@/lib/memory/store";
import { daysInMonth, localIsoDate, monthGrid, shiftMonth } from "@/lib/memory/calendar";
import { countByDate, notebookEntriesOn } from "@/lib/memory/selection";
import { MEMORY_STATE_LABEL } from "@/lib/memory/types";
import type { MemoryEntry, MemoryEntryInput } from "@/lib/memory/types";
import { MemoryEntryEditor } from "./MemoryEntryEditor";
import { MemoryStorageNotice } from "./shared";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

type EditorState = { mode: "closed" } | { mode: "edit"; entryId: string } | { mode: "new" };

export function MemoryNotebookPanel() {
  const entries = useMemoryStore((s) => s.entries);
  const today = useMemo(() => localIsoDate(), []);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [yearMonth, setYearMonth] = useState(() => {
    const [year, month] = today.split("-").map(Number);
    return { year, month };
  });
  const [editor, setEditor] = useState<EditorState>({ mode: "closed" });
  const [notice, setNotice] = useState<string | null>(null);

  const weeks = useMemo(() => monthGrid(yearMonth.year, yearMonth.month), [yearMonth]);
  const counts = useMemo(() => countByDate(entries), [entries]);
  const dayEntries = useMemo(() => notebookEntriesOn(entries, selectedDate), [entries, selectedDate]);
  const editing: MemoryEntry | null =
    editor.mode === "edit" ? (entries.find((item) => item.id === editor.entryId) ?? null) : null;
  const monthLabel = `${yearMonth.year} 年 ${yearMonth.month} 月`;
  const monthHasDays = daysInMonth(yearMonth.year, yearMonth.month) > 0;

  const moveMonth = (delta: number) => setYearMonth((current) => shiftMonth(current.year, current.month, delta));
  const jumpToday = () => {
    const [year, month] = today.split("-").map(Number);
    setYearMonth({ year, month });
    setSelectedDate(today);
  };
  const finish = (message: string) => {
    setNotice(message);
    setEditor({ mode: "closed" });
  };

  const newInitial: Partial<MemoryEntryInput> = {
    calendarDate: selectedDate,
    scope: "user_global",
    kind: "user",
    state: "draft",
    ipaSkillId: null,
    timing: null,
  };

  return (
    <div data-testid="memory-notebook-panel" className="space-y-4">
      <MemoryStorageNotice />
      {notice !== null && (
        <p data-testid="memory-notebook-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section data-testid="memory-calendar" className="rounded-xl border border-line bg-bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button type="button" data-testid="memory-calendar-prev" onClick={() => moveMonth(-1)} className="rounded border border-line px-2 py-0.5 text-xs text-ink hover:border-accent">
                ‹
              </button>
              <h3 data-testid="memory-calendar-title" className="min-w-[8rem] text-center text-sm font-semibold text-ink">
                {monthLabel}
              </h3>
              <button type="button" data-testid="memory-calendar-next" onClick={() => moveMonth(1)} className="rounded border border-line px-2 py-0.5 text-xs text-ink hover:border-accent">
                ›
              </button>
            </div>
            <button type="button" data-testid="memory-calendar-today" onClick={jumpToday} className="rounded border border-line px-2 py-0.5 text-[11px] text-ink-dim hover:text-ink">
              今天
            </button>
          </div>
          {monthHasDays && (
            <table className="w-full table-fixed border-separate border-spacing-1 text-center text-[11px]">
              <thead>
                <tr>
                  {WEEKDAYS.map((day) => (
                    <th key={day} className="pb-1 font-normal text-ink-mute">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week, rowIndex) => (
                  <tr key={rowIndex}>
                    {week.map((cell, colIndex) => {
                      if (cell.date === null || cell.day === null) {
                        return <td key={colIndex} />;
                      }
                      const count = counts[cell.date] ?? 0;
                      const selected = cell.date === selectedDate;
                      return (
                        <td key={colIndex}>
                          <button
                            type="button"
                            data-testid={`memory-calendar-day-${cell.date}`}
                            aria-pressed={selected}
                            onClick={() => {
                              setSelectedDate(cell.date as string);
                              setEditor({ mode: "closed" });
                            }}
                            className={`flex h-12 w-full flex-col items-center justify-center rounded border text-xs ${
                              selected
                                ? "border-accent bg-accent/10 text-accent"
                                : cell.date === today
                                  ? "border-accent/40 text-ink"
                                  : "border-line/60 text-ink-dim hover:border-accent/60"
                            }`}
                          >
                            <span>{cell.day}</span>
                            {count > 0 && (
                              <span data-testid={`memory-calendar-count-${cell.date}`} className="mt-0.5 rounded bg-accent/20 px-1 text-[9px] text-accent">
                                {count}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="space-y-3">
          <section className="rounded-xl border border-line bg-bg-card p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 data-testid="memory-notebook-date" className="text-sm font-semibold text-ink">
                {selectedDate} · {dayEntries.length} 条
              </h3>
              <button
                type="button"
                data-testid="memory-notebook-new"
                onClick={() => setEditor({ mode: "new" })}
                className="rounded border border-accent/50 px-2 py-0.5 text-[11px] text-accent hover:bg-accent/10"
              >
                ＋ 新增备忘
              </button>
            </div>
            <ul data-testid="memory-notebook-list" className="space-y-1">
              {dayEntries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    data-testid={`memory-notebook-item-${entry.id}`}
                    onClick={() => setEditor({ mode: "edit", entryId: entry.id })}
                    className="w-full rounded border border-line/60 bg-bg-soft/50 px-2 py-1.5 text-left hover:border-accent"
                  >
                    <span className="block truncate text-[11px] text-ink">{entry.title}</span>
                    <span className="text-[10px] text-ink-mute">
                      {MEMORY_STATE_LABEL[entry.state]}
                      {entry.ipaSkillId ? ` · ${entry.ipaSkillId}` : " · 全局"}
                    </span>
                  </button>
                </li>
              ))}
              {dayEntries.length === 0 && <li className="text-[11px] text-ink-mute">这一天还没有备忘。</li>}
            </ul>
          </section>

          {editor.mode === "new" && (
            <MemoryEntryEditor key={`notebook-new-${selectedDate}`} entry={null} initial={newInitial} onFinished={finish} onCancel={() => setEditor({ mode: "closed" })} />
          )}
          {editor.mode === "edit" && editing && (
            <MemoryEntryEditor key={editing.id} entry={editing} onFinished={finish} onCancel={() => setEditor({ mode: "closed" })} />
          )}
        </aside>
      </div>
    </div>
  );
}
