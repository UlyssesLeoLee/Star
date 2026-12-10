"use client";

// 手账页签 (FR-MU-040 / 042): 复用 IPA 流程的阶段列与技能栏位, 按流程和三个生效时间点展示记忆。
// 复用的是目录数据与栏位结构; 不复用 IPA 的任务创建与工作目录逻辑。

import { useMemo, useState } from "react";
import { IPA_PHASE_COLUMNS, IPA_SKILL_BY_ID, IPA_SKILL_CATALOG } from "@/lib/ipa-skills/catalog";
import { useMemoryStore } from "@/lib/memory/store";
import { entriesForJournalSlot, entriesTakingEffect, unboundEntries } from "@/lib/memory/selection";
import {
  MEMORY_STATE_LABEL,
  MEMORY_TIMINGS,
  MEMORY_TIMING_HINT,
  MEMORY_TIMING_LABEL,
} from "@/lib/memory/types";
import type { MemoryEntry, MemoryEntryInput, MemoryTiming } from "@/lib/memory/types";
import { MemoryEntryEditor } from "./MemoryEntryEditor";
import { MemoryRequirementImport } from "./MemoryRequirementImport";
import { MemoryStorageNotice } from "./shared";

type EditorState =
  | { mode: "closed" }
  | { mode: "edit"; entryId: string }
  | { mode: "new"; initial: Partial<MemoryEntryInput> };

function EntryChip({ entry, onOpen }: { entry: MemoryEntry; onOpen: (entry: MemoryEntry) => void }) {
  return (
    <button
      type="button"
      data-testid={`memory-journal-entry-${entry.id}`}
      onClick={() => onOpen(entry)}
      className="block w-full truncate rounded border border-line/60 bg-bg-soft/60 px-1.5 py-0.5 text-left text-[10px] text-ink hover:border-accent"
      title={entry.title}
    >
      {entry.pinned ? "📌 " : ""}
      {entry.requirementCode !== null && (
        <span data-testid={`memory-journal-code-${entry.id}`} className="mr-1 font-mono text-accent">
          {entry.requirementCode}
        </span>
      )}
      {entry.title}
      <span className="ml-1 text-ink-mute">{MEMORY_STATE_LABEL[entry.state]}</span>
    </button>
  );
}

export function MemoryJournalPanel() {
  const entries = useMemoryStore((s) => s.entries);
  const [editor, setEditor] = useState<EditorState>({ mode: "closed" });
  const [notice, setNotice] = useState<string | null>(null);
  const [effectSkill, setEffectSkill] = useState<string>(IPA_SKILL_CATALOG[0]?.id ?? "");
  const [effectTiming, setEffectTiming] = useState<MemoryTiming>("main");

  const global = useMemo(() => unboundEntries(entries), [entries]);
  const effect = useMemo(
    () => (effectSkill ? entriesTakingEffect(entries, effectSkill, effectTiming) : []),
    [entries, effectSkill, effectTiming],
  );
  const editing = editor.mode === "edit" ? entries.find((item) => item.id === editor.entryId) ?? null : null;

  const openEntry = (entry: MemoryEntry) => setEditor({ mode: "edit", entryId: entry.id });
  const openNew = (initial: Partial<MemoryEntryInput>) => setEditor({ mode: "new", initial });
  const finish = (message: string) => {
    setNotice(message);
    setEditor({ mode: "closed" });
  };

  return (
    <div data-testid="memory-journal-panel" className="space-y-4">
      <MemoryStorageNotice />
      <p className="text-[11px] text-ink-dim">
        每个 IPA 流程栏位内分为三个生效时间点：<strong>前处理</strong>（流程开始前）、<strong>主处理</strong>（执行中）、<strong>后处理</strong>（结束后）。
        未绑定流程的条目列在顶部"全局"区。下方的生效预览只是预览，未注入任何 Agent。
      </p>
      {notice !== null && (
        <p data-testid="memory-journal-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <MemoryRequirementImport onImported={(message) => setNotice(message)} />

          <section data-testid="memory-journal-global" className="rounded-xl border border-line bg-bg-card p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-ink">全局（未绑定流程）· {global.length}</h3>
              <button
                type="button"
                data-testid="memory-journal-new-global"
                onClick={() => openNew({ ipaSkillId: null, timing: null })}
                className="rounded border border-accent/50 px-2 py-0.5 text-[11px] text-accent hover:bg-accent/10"
              >
                ＋ 新增全局记忆
              </button>
            </div>
            <div className="grid gap-1 md:grid-cols-3">
              {global.map((entry) => (
                <EntryChip key={entry.id} entry={entry} onOpen={openEntry} />
              ))}
              {global.length === 0 && <p className="text-[11px] text-ink-mute">暂无全局记忆。</p>}
            </div>
          </section>

          <div className="flex gap-3 overflow-x-auto pb-2" data-testid="memory-journal-board">
            {IPA_PHASE_COLUMNS.map((column) => {
              const skills = IPA_SKILL_CATALOG.filter((skill) => skill.phase === column.phase);
              return (
                <section
                  key={column.phase}
                  data-testid={`memory-journal-phase-${column.phase}`}
                  className="min-w-[260px] shrink-0 space-y-2 rounded-xl border border-line bg-bg-card p-2"
                >
                  <header className="px-1">
                    <p className="text-xs font-semibold text-ink">{column.zh}</p>
                    <p className="text-[10px] text-ink-mute">
                      {column.ja} · {skills.length} 个流程
                    </p>
                  </header>
                  {skills.map((skill) => {
                    const total = entries.filter((item) => item.ipaSkillId === skill.id).length;
                    return (
                      <article key={skill.id} data-testid={`memory-journal-slot-${skill.id}`} className="space-y-1.5 rounded-lg border border-line/70 bg-bg-soft/40 p-2">
                        <header className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-[11px] font-mono text-ink">
                            {skill.id} <span className="font-sans text-ink-dim">{skill.titleJa}</span>
                          </p>
                          <span className="shrink-0 text-[10px] text-ink-mute">{total}</span>
                        </header>
                        {MEMORY_TIMINGS.map((timing) => {
                          const slot = entriesForJournalSlot(entries, skill.id, timing);
                          return (
                            <div key={timing} data-testid={`memory-journal-lane-${skill.id}-${timing}`} className="space-y-0.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] text-ink-dim" title={MEMORY_TIMING_HINT[timing]}>
                                  {MEMORY_TIMING_LABEL[timing]}
                                </span>
                                <button
                                  type="button"
                                  data-testid={`memory-journal-add-${skill.id}-${timing}`}
                                  onClick={() => openNew({ ipaSkillId: skill.id, timing })}
                                  className="text-[10px] text-accent hover:underline"
                                >
                                  ＋
                                </button>
                              </div>
                              {slot.map((entry) => (
                                <EntryChip key={entry.id} entry={entry} onOpen={openEntry} />
                              ))}
                            </div>
                          );
                        })}
                      </article>
                    );
                  })}
                </section>
              );
            })}
          </div>

          <section data-testid="memory-effect" className="rounded-xl border border-line bg-bg-card p-3">
            <h3 className="mb-2 text-xs font-semibold text-ink">生效预览（预览，未注入）</h3>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
              <select
                data-testid="memory-effect-skill"
                value={effectSkill}
                onChange={(e) => setEffectSkill(e.target.value)}
                className="max-w-xs rounded border border-line bg-bg-soft px-2 py-1 text-[11px] text-ink"
              >
                {IPA_SKILL_CATALOG.map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.id} {skill.titleJa}
                  </option>
                ))}
              </select>
              <select
                data-testid="memory-effect-timing"
                value={effectTiming}
                onChange={(e) => setEffectTiming(e.target.value as MemoryTiming)}
                className="rounded border border-line bg-bg-soft px-2 py-1 text-[11px] text-ink"
              >
                {MEMORY_TIMINGS.map((timing) => (
                  <option key={timing} value={timing}>
                    {MEMORY_TIMING_LABEL[timing]}
                  </option>
                ))}
              </select>
              <span className="text-ink-mute">{effectSkill ? IPA_SKILL_BY_ID.get(effectSkill)?.phaseZh : ""}</span>
            </div>
            <ul data-testid="memory-effect-list" className="space-y-1">
              {effect.map((item) => (
                <li key={item.entry.id} data-testid={`memory-effect-item-${item.entry.id}`} className="text-[11px] text-ink-dim">
                  {item.entry.requirementCode !== null ? `${item.entry.requirementCode} ` : ""}
                  {item.entry.title}
                  {item.global ? "（全局）" : ""}
                  {item.entry.compressed ? "（已压缩）" : ""}
                </li>
              ))}
              {effect.length === 0 && <li className="text-[11px] text-ink-mute">该流程与时间点下没有生效的记忆。</li>}
            </ul>
          </section>
        </div>

        <aside className="space-y-3">
          {editor.mode === "closed" && (
            <div className="rounded-xl border border-dashed border-line p-4 text-[11px] text-ink-mute">
              点击栏位中的条目可编辑，或点击"＋"在某个流程的某个时间点新增记忆草稿。
            </div>
          )}
          {editor.mode === "new" && (
            <MemoryEntryEditor key={`new-${editor.initial.ipaSkillId ?? "global"}-${editor.initial.timing ?? "none"}`} entry={null} initial={editor.initial} onFinished={finish} onCancel={() => setEditor({ mode: "closed" })} />
          )}
          {editor.mode === "edit" && editing && (
            <MemoryEntryEditor key={editing.id} entry={editing} onFinished={finish} onCancel={() => setEditor({ mode: "closed" })} />
          )}
          {editor.mode === "edit" && !editing && (
            <div className="rounded-xl border border-line p-4 text-[11px] text-warn">该条目已不存在。</div>
          )}
        </aside>
      </div>
    </div>
  );
}
