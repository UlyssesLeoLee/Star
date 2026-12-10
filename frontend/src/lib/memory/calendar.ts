// =====================================================================
// 备忘日历 (FR-MU-030) — 纯函数
// =====================================================================
// 日期统一使用 YYYY-MM-DD 字符串并按 UTC 计算, 避免本地时区导致的日期偏移。
// 每周从周一开始 (ISO 8601)。
// =====================================================================

export interface CalendarCell {
  /** 该格对应的日期; 月外格为 null。 */
  date: string | null;
  day: number | null;
}

export interface YearMonth {
  year: number;
  /** 1–12。 */
  month: number;
}

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 严格的 YYYY-MM-DD, 且为真实存在的日期 (例如拒绝 2026-02-30)。 */
export function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = ISO_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

export function isIsoDate(value: string): boolean {
  return parseIsoDate(value) !== null;
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 某年某月 (1–12) 的天数。 */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 月历网格: 每行 7 格, 周一开始; 月外补空格使行数完整。 */
export function monthGrid(year: number, month: number): CalendarCell[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const leading = (first.getUTCDay() + 6) % 7;
  const total = daysInMonth(year, month);
  const cells: CalendarCell[] = [];
  for (let i = 0; i < leading; i += 1) cells.push({ date: null, day: null });
  for (let day = 1; day <= total; day += 1) {
    cells.push({ date: formatIsoDate(year, month, day), day });
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, day: null });
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** 按月份偏移 (可为负)。 */
export function shiftMonth(year: number, month: number, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** 本地日期的 YYYY-MM-DD (供界面默认选中今天)。 */
export function localIsoDate(now: Date = new Date()): string {
  return formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
