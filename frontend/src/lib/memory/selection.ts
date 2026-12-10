// =====================================================================
// 手账与生效预览的选择函数 (FR-MU-030 / FR-MU-040 / FR-MU-042) — 纯函数
// =====================================================================

import type { MemoryEntry, MemoryTiming } from "./types";

export interface EffectItem {
  entry: MemoryEntry;
  /** true 表示未绑定流程 (全局), 不区分时间点。 */
  global: boolean;
}

function byPinnedThenImportance(a: MemoryEntry, b: MemoryEntry): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  if (a.importance !== b.importance) return b.importance - a.importance;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * 生效预览: 只包含生效 (active) 条目。绑定条目须同时匹配流程与时间点;
 * 未绑定流程的条目视为全局, 纳入所有流程的预览 (FR-MU-042)。
 */
export function entriesTakingEffect(
  entries: readonly MemoryEntry[],
  ipaSkillId: string,
  timing: MemoryTiming,
): EffectItem[] {
  const items: EffectItem[] = [];
  for (const entry of entries) {
    if (entry.state !== "active") continue;
    if (entry.ipaSkillId === null) {
      items.push({ entry, global: true });
    } else if (entry.ipaSkillId === ipaSkillId && entry.timing === timing) {
      items.push({ entry, global: false });
    }
  }
  return items.sort((a, b) => byPinnedThenImportance(a.entry, b.entry));
}

/** 手账栏位: 某流程的某个生效时间点下的全部条目 (含草稿与归档, 由界面显示状态)。 */
export function entriesForJournalSlot(
  entries: readonly MemoryEntry[],
  ipaSkillId: string,
  timing: MemoryTiming,
): MemoryEntry[] {
  return entries
    .filter((entry) => entry.ipaSkillId === ipaSkillId && entry.timing === timing)
    .sort(byPinnedThenImportance);
}

/** 未绑定任何流程的全局条目。 */
export function unboundEntries(entries: readonly MemoryEntry[]): MemoryEntry[] {
  return entries.filter((entry) => entry.ipaSkillId === null).sort(byPinnedThenImportance);
}

/** 备忘日历: 某一天的条目, 按最近更新优先。 */
export function notebookEntriesOn(entries: readonly MemoryEntry[], date: string): MemoryEntry[] {
  return entries
    .filter((entry) => entry.calendarDate === date)
    .sort((a, b) => {
      if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
      if (a.id === b.id) return 0;
      return a.id < b.id ? -1 : 1;
    });
}

/** 备忘日历徽标: 每个日期的条目数量。 */
export function countByDate(entries: readonly MemoryEntry[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of entries) {
    counts[entry.calendarDate] = (counts[entry.calendarDate] ?? 0) + 1;
  }
  return counts;
}
