// SPDX-License-Identifier: MIT
"use strict";

const CALC_COLS = ["A", "B", "C", "D", "E", "F"];
const CALC_ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function escapeHtml(raw) {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderWriterMarkdownHtml(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const html = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (line.startsWith("### ")) {
      closeList();
      html.push(`<h3>${escapeHtml(line.slice(4))}</h3>`);
    } else if (line.startsWith("## ")) {
      closeList();
      html.push(`<h2>${escapeHtml(line.slice(3))}</h2>`);
    } else if (line.startsWith("# ")) {
      closeList();
      html.push(`<h1>${escapeHtml(line.slice(2))}</h1>`);
    } else if (line.startsWith("> ")) {
      closeList();
      html.push(`<blockquote>${escapeHtml(line.slice(2))}</blockquote>`);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${escapeHtml(line.slice(2))}</li>`);
    } else {
      closeList();
      html.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  closeList();
  return html.join("\n");
}

function parseCellRef(ref) {
  const m = /^([A-Z]+)(\d+)$/i.exec(String(ref).trim());
  if (!m) return null;
  return { col: m[1].toUpperCase(), row: Number(m[2]) };
}

function colToIndex(col) {
  let idx = 0;
  for (let i = 0; i < col.length; i += 1) {
    idx = idx * 26 + (col.charCodeAt(i) - 64);
  }
  return idx;
}

function indexToCol(idx) {
  let n = idx;
  let col = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function expandRange(startRef, endRef) {
  const s = parseCellRef(startRef);
  const e = parseCellRef(endRef);
  if (!s || !e) return [];
  const colStart = Math.min(colToIndex(s.col), colToIndex(e.col));
  const colEnd = Math.max(colToIndex(s.col), colToIndex(e.col));
  const rowStart = Math.min(s.row, e.row);
  const rowEnd = Math.max(s.row, e.row);
  const out = [];
  for (let c = colStart; c <= colEnd; c += 1) {
    const colLabel = indexToCol(c);
    for (let r = rowStart; r <= rowEnd; r += 1) {
      out.push(`${colLabel}${r}`);
    }
  }
  return out;
}

function evaluateSheetCell(cells, ref, visiting = new Set()) {
  const key = String(ref).trim().toUpperCase();
  const raw = cells[key];
  if (raw === undefined || raw === null || raw === "") return "";
  const str = String(raw).trim();
  if (!str.startsWith("=")) return str;
  if (visiting.has(key)) return "#CYCLE!";

  const nextVisiting = new Set(visiting);
  nextVisiting.add(key);

  try {
    const expr = str.slice(1).trim();
    const numeric = evalFormulaExpr(expr, cells, nextVisiting);
    if (typeof numeric === "string") return numeric;
    if (!Number.isFinite(numeric)) return "#DIV/0!";
    return Number.isInteger(numeric) ? String(numeric) : String(Number(numeric.toFixed(4)));
  } catch (err) {
    if (err instanceof Error && err.message === "CYCLE") return "#CYCLE!";
    if (err instanceof Error && err.message === "DIV0") return "#DIV/0!";
    return "#ERR!";
  }
}

function toNumeric(cells, ref, visiting) {
  const val = evaluateSheetCell(cells, ref, visiting);
  if (val === "#CYCLE!") throw new Error("CYCLE");
  if (val === "#DIV/0!") throw new Error("DIV0");
  if (val === "") return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function evalFormulaExpr(expr, cells, visiting) {
  const trimmed = expr.trim();

  // ROUND(x, digits)
  const roundMatch = /^ROUND\((.+),\s*(\d+)\)$/i.exec(trimmed);
  if (roundMatch) {
    const val = Number(evalFormulaExpr(roundMatch[1], cells, visiting));
    const digits = Number(roundMatch[2]);
    const factor = 10 ** digits;
    return Math.round(val * factor) / factor;
  }

  // ABS(x)
  const absMatch = /^ABS\((.+)\)$/i.exec(trimmed);
  if (absMatch) {
    return Math.abs(Number(evalFormulaExpr(absMatch[1], cells, visiting)));
  }

  // IF(cond, a, b) with simple >, <, = comparisons
  const ifMatch = /^IF\(([^,]+),([^,]+),([^)]+)\)$/i.exec(trimmed);
  if (ifMatch) {
    const condRaw = ifMatch[1].trim();
    const cmp = /^(.+?)(>=|<=|!=|=|>|<)(.+)$/.exec(condRaw);
    let cond = false;
    if (cmp) {
      const left = Number(evalFormulaExpr(cmp[1], cells, visiting));
      const right = Number(evalFormulaExpr(cmp[3], cells, visiting));
      if (cmp[2] === ">") cond = left > right;
      else if (cmp[2] === "<") cond = left < right;
      else if (cmp[2] === ">=") cond = left >= right;
      else if (cmp[2] === "<=") cond = left <= right;
      else if (cmp[2] === "!=") cond = left !== right;
      else cond = left === right;
    }
    return evalFormulaExpr(cond ? ifMatch[2] : ifMatch[3], cells, visiting);
  }

  // Replace aggregate functions SUM/AVG/MIN/MAX/COUNT(...)
  const replacedFns = trimmed.replace(
    /\b(SUM|AVG|MIN|MAX|COUNT)\(([^)]+)\)/gi,
    (_m, fnRaw, argRaw) => {
      const fn = String(fnRaw).toUpperCase();
      const parts = String(argRaw)
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const values = [];
      for (const part of parts) {
        if (part.includes(":")) {
          const [s, e] = part.split(":");
          for (const r of expandRange(s, e)) {
            const rawCell = cells[r];
            if (rawCell !== undefined && String(rawCell).trim() !== "") {
              values.push(toNumeric(cells, r, visiting));
            }
          }
        } else if (/^[A-Z]+\d+$/i.test(part)) {
          values.push(toNumeric(cells, part, visiting));
        } else {
          const n = Number(part);
          if (Number.isFinite(n)) values.push(n);
        }
      }
      if (fn === "COUNT") return String(values.length);
      if (values.length === 0) return "0";
      if (fn === "SUM") return String(values.reduce((a, b) => a + b, 0));
      if (fn === "AVG") return String(values.reduce((a, b) => a + b, 0) / values.length);
      if (fn === "MIN") return String(Math.min(...values));
      if (fn === "MAX") return String(Math.max(...values));
      return "0";
    },
  );

  // Replace individual cell references
  const resolved = replacedFns.replace(/\b([A-Z]+\d+)\b/gi, (_m, cellRef) => {
    return String(toNumeric(cells, cellRef, visiting));
  });

  if (!/^[\d+\-*/().\s]+$/.test(resolved)) {
    throw new Error("SYNTAX");
  }
  const result = evaluateArithmeticExpr(resolved);
  if (!Number.isFinite(result)) throw new Error("DIV0");
  return result;
}

function evaluateArithmeticExpr(input) {
  let pos = 0;
  const skipWs = () => {
    while (pos < input.length && /\s/.test(input[pos])) pos += 1;
  };
  const parseExpr = () => {
    let val = parseTerm();
    while (true) {
      skipWs();
      if (input[pos] === "+") {
        pos += 1;
        val += parseTerm();
      } else if (input[pos] === "-") {
        pos += 1;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  };
  const parseTerm = () => {
    let val = parseFactor();
    while (true) {
      skipWs();
      if (input[pos] === "*") {
        pos += 1;
        val *= parseFactor();
      } else if (input[pos] === "/") {
        pos += 1;
        const denom = parseFactor();
        if (denom === 0) throw new Error("DIV0");
        val /= denom;
      } else {
        break;
      }
    }
    return val;
  };
  const parseFactor = () => {
    skipWs();
    if (input[pos] === "+") {
      pos += 1;
      return parseFactor();
    }
    if (input[pos] === "-") {
      pos += 1;
      return -parseFactor();
    }
    if (input[pos] === "(") {
      pos += 1;
      const val = parseExpr();
      skipWs();
      if (input[pos] !== ")") throw new Error("SYNTAX");
      pos += 1;
      return val;
    }
    const start = pos;
    while (pos < input.length && /[\d.]/.test(input[pos])) pos += 1;
    if (start === pos) throw new Error("SYNTAX");
    const num = Number(input.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("SYNTAX");
    return num;
  };
  const out = parseExpr();
  skipWs();
  if (pos < input.length) throw new Error("SYNTAX");
  return out;
}

function exportSheetToCsv(cells, rows = CALC_ROWS, cols = CALC_COLS) {
  return rows
    .map((r) =>
      cols
        .map((c) => {
          const v = evaluateSheetCell(cells, `${c}${r}`);
          const escaped = String(v).replace(/"/g, '""');
          return /[",\n]/.test(escaped) ? `"${escaped}"` : escaped;
        })
        .join(","),
    )
    .join("\n");
}

const DESKTOP_AGENT_CARD = {
  name: "A2A Office Desktop Agent",
  description:
    "Desktop Office Suite (Writer, Calc, Deck) with native A2A protocol server and STAR / WorkBuddy bridge.",
  url: "http://127.0.0.1:19420/api/a2a/tasks",
  version: "1.0.0",
  protocolVersion: "0.2.1",
  capabilities: {
    streaming: false,
    pushNotifications: false,
    stateTransitionHistory: true,
  },
  skills: [
    { id: "office_writer", name: "Desktop Writer 文档生成" },
    { id: "office_calc", name: "Desktop Calc 公式表格建模" },
    { id: "office_deck", name: "Desktop Deck 演示文稿生成" },
    { id: "a2a_handoff_to_star", name: "同步交付结果到 STAR 看板" },
  ],
};

function executeDesktopA2aTask({ fromAgentId = "desktop-user", toAgentId = "office-agent", skillId = "office_writer", prompt = "" }) {
  const now = new Date().toISOString();
  const clean = String(prompt || "A2A 办公软件桌面版协同文档").trim();
  let artifact;

  if (skillId === "office_calc") {
    artifact = {
      name: "Desktop Calc 预算表",
      parts: [
        {
          type: "data",
          data: {
            kind: "calc",
            title: `桌面表格 · ${clean.slice(0, 24)}`,
            cells: {
              A1: "模块",
              B1: "工时(h)",
              C1: "单价",
              D1: "小计",
              A2: "Writer 引擎",
              B2: "6",
              C2: "120",
              D2: "=B2*C2",
              A3: "Calc 公式引擎",
              B3: "10",
              C3: "120",
              D3: "=B3*C3",
              A4: "A2A 桌面服务",
              B4: "8",
              C4: "150",
              D4: "=B4*C4",
              A5: "合计 / 均值",
              B5: "=SUM(B2:B4)",
              C5: "=ROUND(AVG(B2:B4), 2)",
              D5: "=SUM(D2:D4)",
            },
          },
        },
      ],
    };
  } else if (skillId === "office_deck") {
    artifact = {
      name: "Desktop Deck 演示文稿",
      parts: [
        {
          type: "data",
          data: {
            kind: "deck",
            title: `桌面演示 · ${clean.slice(0, 24)}`,
            slides: [
              {
                title: clean,
                bullets: [
                  "Electron 桌面端原生运行，自带 127.0.0.1:19420 A2A 服务端",
                  "完整支持 Writer / Calc / Deck 与本地文件系统导出",
                  "可联动 WorkBuddy (hy-4.1-flash) 与 STAR 看板/交付中心",
                ],
                notes: "桌面版核心亮点概览",
              },
            ],
          },
        },
      ],
    };
  } else {
    artifact = {
      name: "Desktop Writer 文档",
      parts: [
        {
          type: "data",
          data: {
            kind: "writer",
            title: `桌面文档 · ${clean.slice(0, 24)}`,
            content: `# ${clean}\n\n> A2A 协同：${fromAgentId} → ${toAgentId} (${skillId})\n\n## 核心能力\n- Markdown 实时预览与本地导出\n- 电子表格公式计算与 CSV 导出\n- 原生 A2A HTTP Server (127.0.0.1:19420)`,
          },
        },
      ],
    };
  }

  return {
    id: `a2a-desktop-${Date.now().toString(36)}`,
    fromAgentId,
    toAgentId,
    skillId,
    prompt: clean,
    status: "completed",
    artifacts: [artifact],
    createdAt: now,
    updatedAt: now,
  };
}

module.exports = {
  CALC_COLS,
  CALC_ROWS,
  escapeHtml,
  renderWriterMarkdownHtml,
  evaluateSheetCell,
  exportSheetToCsv,
  DESKTOP_AGENT_CARD,
  executeDesktopA2aTask,
};
