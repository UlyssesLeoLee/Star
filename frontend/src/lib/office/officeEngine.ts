"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";

export type OfficeDocKind = "writer" | "calc" | "deck";

export interface OfficeSlide {
  id: string;
  title: string;
  bullets: string[];
  notes?: string;
}

export interface OfficeDocument {
  id: string;
  kind: OfficeDocKind;
  title: string;
  projectId?: string;
  linkedWorkItemId?: string;
  /** Markdown content for Writer */
  content: string;
  /** Raw cell inputs keyed by e.g. "A1", "B2" for Calc */
  cells: Record<string, string>;
  /** Slides for Deck */
  slides: OfficeSlide[];
  /** Monotonic optimistic-concurrency version */
  version?: number;
  updatedAt: string;
}

export const CALC_COLS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export const CALC_ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] as const;

export function renderWriterMarkdownHtml(md: string): string {
  const escaped = md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .split("\n")
    .map((line) => {
      if (line.startsWith("### ")) return `<h3>${line.slice(4)}</h3>`;
      if (line.startsWith("## ")) return `<h2>${line.slice(3)}</h2>`;
      if (line.startsWith("# ")) return `<h1>${line.slice(2)}</h1>`;
      if (line.startsWith("- [x] ")) return `<div>☑ ${line.slice(6)}</div>`;
      if (line.startsWith("- [ ] ")) return `<div>☐ ${line.slice(6)}</div>`;
      if (line.startsWith("- ")) return `<li>${line.slice(2)}</li>`;
      if (line.startsWith("> ")) return `<blockquote>${line.slice(2)}</blockquote>`;
      if (!line.trim()) return "<br/>";
      return `<p>${line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>")}</p>`;
    })
    .join("\n");
}

function colToIndex(col: string): number {
  return col.toUpperCase().charCodeAt(0) - 65;
}

function indexToCol(idx: number): string {
  return String.fromCharCode(65 + idx);
}

function expandRange(startRef: string, endRef: string): string[] {
  const m1 = /^([A-Za-z])(\d+)$/.exec(startRef.trim());
  const m2 = /^([A-Za-z])(\d+)$/.exec(endRef.trim());
  if (!m1 || !m2) return [];
  const c1 = colToIndex(m1[1]);
  const r1 = Number(m1[2]);
  const c2 = colToIndex(m2[1]);
  const r2 = Number(m2[2]);
  const minC = Math.max(0, Math.min(c1, c2));
  const maxC = Math.min(CALC_COLS.length - 1, Math.max(c1, c2));
  const minR = Math.max(1, Math.min(r1, r2));
  const maxR = Math.min(CALC_ROWS.length, Math.max(r1, r2));
  const refs: string[] = [];
  for (let r = minR; r <= maxR; r += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      refs.push(`${indexToCol(c)}${r}`);
    }
  }
  return refs;
}

/**
 * Safe recursive-descent formula evaluator supporting SUM, AVG, MIN, MAX, COUNT,
 * cell references (e.g. A1), and arithmetic (+ - * / parentheses) without eval().
 */
export function evaluateSheetCell(
  ref: string,
  cells: Record<string, string>,
  visited: Set<string> = new Set(),
): string {
  const key = ref.toUpperCase();
  if (visited.has(key)) return "#CYCLE!";
  const raw = (cells[key] ?? "").trim();
  if (!raw.startsWith("=")) return raw;

  const nextVisited = new Set(visited);
  nextVisited.add(key);

  let expr = raw.slice(1).trim();

  // Resolve aggregate functions SUM/AVG/MIN/MAX/COUNT(arg1, arg2, A1:A5)
  expr = expr.replace(
    /\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\s*\(([^()]*)\)/gi,
    (_full, fnRaw: string, argsRaw: string) => {
      const fn = fnRaw.toUpperCase();
      const nums: number[] = [];
      for (const part of argsRaw.split(",")) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const rangeMatch = /^([A-Za-z]\d+)\s*:\s*([A-Za-z]\d+)$/.exec(trimmed);
        if (rangeMatch) {
          for (const cellRef of expandRange(rangeMatch[1], rangeMatch[2])) {
            const val = evaluateSheetCell(cellRef, cells, nextVisited);
            if (val.startsWith("#")) return val;
            const num = Number(val);
            if (val !== "" && Number.isFinite(num)) nums.push(num);
          }
        } else if (/^[A-Za-z]\d+$/.test(trimmed)) {
          const val = evaluateSheetCell(trimmed, cells, nextVisited);
          if (val.startsWith("#")) return val;
          const num = Number(val);
          if (val !== "" && Number.isFinite(num)) nums.push(num);
        } else {
          const num = Number(trimmed);
          if (Number.isFinite(num)) nums.push(num);
        }
      }
      if (fn === "COUNT") return String(nums.length);
      if (nums.length === 0) return "0";
      if (fn === "SUM") return String(nums.reduce((a, b) => a + b, 0));
      if (fn === "AVG" || fn === "AVERAGE") {
        return String(nums.reduce((a, b) => a + b, 0) / nums.length);
      }
      if (fn === "MIN") return String(Math.min(...nums));
      if (fn === "MAX") return String(Math.max(...nums));
      return "0";
    },
  );

  if (expr.includes("#CYCLE!")) return "#CYCLE!";

  // Resolve ABS(x) and ROUND(x, digits)
  expr = expr.replace(/\bABS\s*\(([^()]*)\)/gi, (_f, argRaw: string) => {
    const val = evaluateArithmeticExpression(
      argRaw.replace(/\b([A-Za-z]\d+)\b/g, (r) => evaluateSheetCell(r, cells, nextVisited) || "0"),
    );
    return typeof val === "number" ? String(Math.abs(val)) : "#ERROR!";
  });
  expr = expr.replace(/\bROUND\s*\(([^(),]+)(?:,\s*([^()]+))?\)/gi, (_f, argRaw: string, digitsRaw?: string) => {
    const val = evaluateArithmeticExpression(
      argRaw.replace(/\b([A-Za-z]\d+)\b/g, (r) => evaluateSheetCell(r, cells, nextVisited) || "0"),
    );
    if (typeof val !== "number") return "#ERROR!";
    const digits = digitsRaw ? Math.max(0, Math.min(8, Math.floor(Number(digitsRaw) || 0))) : 0;
    const factor = 10 ** digits;
    return String(Math.round(val * factor) / factor);
  });

  // Resolve IF(left op right, trueVal, falseVal)
  const ifMatch = /^IF\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/i.exec(expr);
  if (ifMatch) {
    const condRaw = ifMatch[1].replace(/\b([A-Za-z]\d+)\b/g, (r) => evaluateSheetCell(r, cells, nextVisited) || "0");
    const cmp = /^(.+?)\s*(>=|<=|!=|=|>|<)\s*(.+)$/.exec(condRaw);
    if (!cmp) return "#ERROR!";
    const l = evaluateArithmeticExpression(cmp[1].trim());
    const r = evaluateArithmeticExpression(cmp[3].trim());
    if (typeof l !== "number" || typeof r !== "number") return "#ERROR!";
    const op = cmp[2];
    const ok =
      op === ">=" ? l >= r :
      op === "<=" ? l <= r :
      op === "!=" ? l !== r :
      op === "=" ? l === r :
      op === ">" ? l > r : l < r;
    const chosen = (ok ? ifMatch[2] : ifMatch[3]).trim().replace(/^["']|["']$/g, "");
    if (/^[A-Za-z]\d+$/.test(chosen)) {
      return evaluateSheetCell(chosen, cells, nextVisited);
    }
    return chosen;
  }

  // Replace remaining cell references like A1, B12
  expr = expr.replace(/\b([A-Za-z]\d+)\b/g, (cellRef) => {
    const val = evaluateSheetCell(cellRef, cells, nextVisited);
    if (val.startsWith("#")) return val;
    if (val === "") return "0";
    const n = Number(val);
    return Number.isFinite(n) ? String(n) : "NaN";
  });

  if (expr.includes("#CYCLE!")) return "#CYCLE!";
  if (expr.includes("#DIV/0!")) return "#DIV/0!";
  if (expr.includes("#ERROR!")) return "#ERROR!";

  // Safe arithmetic parser (tokens: numbers, + - * / ( ))
  const result = evaluateArithmeticExpression(expr);
  if (result === null) return "#ERROR!";
  if (result === "DIV0") return "#DIV/0!";
  return Number.isInteger(result) ? String(result) : String(Number(result.toFixed(4)));
}

function evaluateArithmeticExpression(expr: string): number | "DIV0" | null {
  const tokens = expr.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens || tokens.join("") !== expr.replace(/\s+/g, "")) {
    return null;
  }
  let pos = 0;

  function parseExpr(): number | "DIV0" | null {
    let left = parseTerm();
    if (left === null || left === "DIV0") return left;
    while (pos < tokens!.length && (tokens![pos] === "+" || tokens![pos] === "-")) {
      const op = tokens![pos++];
      const right = parseTerm();
      if (right === null || right === "DIV0") return right;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | "DIV0" | null {
    let left = parseFactor();
    if (left === null || left === "DIV0") return left;
    while (pos < tokens!.length && (tokens![pos] === "*" || tokens![pos] === "/")) {
      const op = tokens![pos++];
      const right = parseFactor();
      if (right === null || right === "DIV0") return right;
      if (op === "/") {
        if (right === 0) return "DIV0";
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | "DIV0" | null {
    if (pos >= tokens!.length) return null;
    if (tokens![pos] === "-") {
      pos += 1;
      const v = parseFactor();
      return typeof v === "number" ? -v : v;
    }
    if (tokens![pos] === "(") {
      pos += 1;
      const v = parseExpr();
      if (pos >= tokens!.length || tokens![pos] !== ")") return null;
      pos += 1;
      return v;
    }
    const n = Number(tokens![pos++]);
    return Number.isFinite(n) ? n : null;
  }

  const out = parseExpr();
  if (pos !== tokens.length) return null;
  return out;
}

export function exportSheetToCsv(cells: Record<string, string>): string {
  const rows: string[] = [];
  for (const r of CALC_ROWS) {
    const line = CALC_COLS.map((c) => {
      const val = evaluateSheetCell(`${c}${r}`, cells);
      return val.includes(",") || val.includes('"')
        ? `"${val.replace(/"/g, '""')}"`
        : val;
    });
    rows.push(line.join(","));
  }
  return rows.join("\n");
}

export interface OfficeStoreState {
  documents: OfficeDocument[];
  activeDocId: string | null;
  createDocument: (kind: OfficeDocKind, title?: string, projectId?: string) => OfficeDocument;
  setActiveDocId: (id: string | null) => void;
  updateDocument: (id: string, patch: Partial<OfficeDocument>) => void;
  setSheetCell: (docId: string, ref: string, rawValue: string) => void;
  deleteDocument: (id: string) => void;
}

export const useOfficeStore = create<OfficeStoreState>()(
  persist(
    (set) => ({
      documents: [],
      activeDocId: null,

      createDocument: (kind, title, projectId) => {
        const now = new Date().toISOString();
        const defaultTitle =
          title?.trim() ||
          (kind === "writer" ? "未命名文档" : kind === "calc" ? "未命名表格" : "未命名演示文稿");
        const doc: OfficeDocument = {
          id: `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          kind,
          title: defaultTitle,
          projectId,
          content:
            kind === "writer"
              ? `# ${defaultTitle}\n\n## 背景与目标\n- 使用 STAR A2A 协同起草与评审\n\n## 交付清单\n- [ ] 核心功能实现\n- [ ] 自动化测试验证\n`
              : "",
          cells:
            kind === "calc"
              ? {
                  A1: "模块",
                  B1: "人天",
                  C1: "状态",
                  A2: "文档 Writer",
                  B2: "3",
                  C2: "Ready",
                  A3: "表格 Calc",
                  B3: "4",
                  C3: "Ready",
                  A4: "演示 Deck",
                  B4: "3",
                  C4: "Ready",
                  A5: "合计",
                  B5: "=SUM(B2:B4)",
                }
              : {},
          slides:
            kind === "deck"
              ? [
                  {
                    id: `sl-${Date.now().toString(36)}-1`,
                    title: defaultTitle,
                    bullets: ["STAR A2A Office 协同演示", "支持 Writer / Calc / Deck 与 Agent-to-Agent 编排"],
                    notes: "开场说明项目目标与 A2A 协同架构",
                  },
                ]
              : [],
          version: 1,
          updatedAt: now,
        };
        set((s) => ({
          documents: [doc, ...s.documents],
          activeDocId: doc.id,
        }));
        return doc;
      },

      setActiveDocId: (id) => set({ activeDocId: id }),

      updateDocument: (id, patch) => {
        set((s) => ({
          documents: s.documents.map((d) =>
            d.id === id
              ? {
                  ...d,
                  ...patch,
                  version: (d.version ?? 1) + 1,
                  updatedAt: new Date().toISOString(),
                }
              : d,
          ),
        }));
      },

      setSheetCell: (docId, ref, rawValue) => {
        const key = ref.toUpperCase();
        set((s) => ({
          documents: s.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  cells: { ...d.cells, [key]: rawValue },
                  version: (d.version ?? 1) + 1,
                  updatedAt: new Date().toISOString(),
                }
              : d,
          ),
        }));
      },

      deleteDocument: (id) => {
        set((s) => {
          const remaining = s.documents.filter((d) => d.id !== id);
          return {
            documents: remaining,
            activeDocId: s.activeDocId === id ? (remaining[0]?.id ?? null) : s.activeDocId,
          };
        });
      },
    }),
    {
      name: "star.office.v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({
        documents: s.documents,
        activeDocId: s.activeDocId,
      }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useOfficeStore.setState({
      documents: [],
      activeDocId: null,
    });
  },
  rehydrate: () => useOfficeStore.persist.rehydrate(),
});
