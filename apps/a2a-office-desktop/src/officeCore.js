// SPDX-License-Identifier: MIT
"use strict";

const CALC_COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const CALC_ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function escapeHtml(raw) {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInlineMarkdown(escapedLine) {
  return escapedLine
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function renderWriterMarkdownHtml(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const html = [];
  let inList = false;
  let inCode = false;

  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (line.startsWith("```")) {
      closeList();
      if (!inCode) {
        html.push("<pre><code>");
        inCode = true;
      } else {
        html.push("</code></pre>");
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      html.push(`${escapeHtml(rawLine)}\n`);
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (line.startsWith("### ")) {
      closeList();
      html.push(`<h3>${renderInlineMarkdown(escapeHtml(line.slice(4)))}</h3>`);
    } else if (line.startsWith("## ")) {
      closeList();
      html.push(`<h2>${renderInlineMarkdown(escapeHtml(line.slice(3)))}</h2>`);
    } else if (line.startsWith("# ")) {
      closeList();
      html.push(`<h1>${renderInlineMarkdown(escapeHtml(line.slice(2)))}</h1>`);
    } else if (line.startsWith("> ")) {
      closeList();
      html.push(`<blockquote>${renderInlineMarkdown(escapeHtml(line.slice(2)))}</blockquote>`);
    } else if (line.startsWith("- [x] ") || line.startsWith("- [X] ")) {
      closeList();
      html.push(`<div class="todo-item done">☑ ${renderInlineMarkdown(escapeHtml(line.slice(6)))}</div>`);
    } else if (line.startsWith("- [ ] ")) {
      closeList();
      html.push(`<div class="todo-item">☐ ${renderInlineMarkdown(escapeHtml(line.slice(6)))}</div>`);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${renderInlineMarkdown(escapeHtml(line.slice(2)))}</li>`);
    } else if (line === "---") {
      closeList();
      html.push("<hr/>");
    } else {
      closeList();
      html.push(`<p>${renderInlineMarkdown(escapeHtml(line))}</p>`);
    }
  }
  closeList();
  if (inCode) html.push("</code></pre>");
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

  // IF(cond, a, b)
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
    const chosen = (cond ? ifMatch[2] : ifMatch[3]).trim();
    if (/^["'].*["']$/.test(chosen)) {
      return chosen.slice(1, -1);
    }
    return evalFormulaExpr(chosen, cells, visiting);
  }

  // Replace aggregate functions SUM/AVG/AVERAGE/MIN/MAX/COUNT(...)
  const replacedFns = trimmed.replace(
    /\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([^)]+)\)/gi,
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
      if (fn === "AVG" || fn === "AVERAGE") {
        return String(values.reduce((a, b) => a + b, 0) / values.length);
      }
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

function createDefaultWorkspaceDocs() {
  const now = new Date().toISOString();
  return [
    {
      id: "doc-a2a-spec",
      kind: "writer",
      title: "A2A 办公软件架构与发布说明",
      content: [
        "# A2A Office Desktop v1.1.0",
        "",
        "> 由 STAR 平台全流程研发、打包并经系统操作安装运行",
        "",
        "## 核心模块",
        "- [x] **Writer**：多文档 Markdown 编辑、工具栏、实时预览与本地/HTML 导出",
        "- [x] **Calc**：公式栏 `fx` + 完整函数（`SUM`/`AVG`/`AVERAGE`/`MIN`/`MAX`/`COUNT`/`ROUND`/`ABS`/`IF`）+ 环路/除零保护 + CSV 导出",
        "- [x] **Deck**：多页幻灯片增删改、讲者备注与全屏演示模式",
        "- [x] **A2A 协同服务**：内置 `http://127.0.0.1:19420` 协议服务与 STAR Web `/office` 双向文档互通",
      ].join("\n"),
      cells: {},
      slides: [],
      version: 1,
      updatedAt: now,
    },
    {
      id: "doc-a2a-budget",
      kind: "calc",
      title: "A2A 办公软件交付指标表",
      content: "",
      cells: {
        A1: "功能模块",
        B1: "工时(h)",
        C1: "单价",
        D1: "小计",
        E1: "验收状态",
        A2: "Writer 文档引擎",
        B2: "8",
        C2: "120",
        D2: "=B2*C2",
        E2: "已完成",
        A3: "Calc 公式引擎",
        B3: "12",
        C3: "120",
        D3: "=B3*C3",
        E3: "已完成",
        A4: "Deck 演示引擎",
        B4: "6",
        C4: "120",
        D4: "=B4*C4",
        E4: "已完成",
        A5: "A2A & STAR 互通",
        B5: "10",
        C5: "150",
        D5: "=B5*C5",
        E5: "已完成",
        A6: "合计 / 均值",
        B6: "=SUM(B2:B5)",
        C6: "=ROUND(AVG(B2:B5), 2)",
        D6: "=SUM(D2:D5)",
        E6: '=IF(D6>3000,"达标","待补")',
      },
      slides: [],
      version: 1,
      updatedAt: now,
    },
    {
      id: "doc-a2a-deck",
      kind: "deck",
      title: "STAR A2A Office 发布汇报",
      content: "",
      cells: {},
      slides: [
        {
          id: "sl-1",
          title: "A2A Office Desktop v1.1.0",
          bullets: [
            "Writer · Calc · Deck 桌面一体化办公套件",
            "内置 127.0.0.1:19420 原生 A2A HTTP Server & 工作区持久化",
            "WiX 5 MSI 一键安装，零额外下载秒级启动",
          ],
          notes: "介绍桌面版核心定位与离线可用优势",
        },
        {
          id: "sl-2",
          title: "STAR 平台全链路数据互通",
          bullets: [
            "看板任务卡 ↔ 无限画布 ↔ A2A Office ↔ 交付中心事件总线实时联动",
            "STAR Web /office ↔ 桌面端 127.0.0.1:19420 双向文档同步与 A2A 任务派发",
            "VMIO 系统操作能力完成自动安装、启动与桌面窗口核验",
          ],
          notes: "演示端到端数据互通与系统操作闭环",
        },
      ],
      version: 1,
      updatedAt: now,
    },
  ];
}

function normalizeWorkspaceDoc(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = raw.kind === "calc" || raw.kind === "deck" ? raw.kind : "writer";
  const id = String(raw.id || `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`).trim();
  if (!id) return null;
  return {
    id: id.slice(0, 120),
    kind,
    title: String(raw.title || "未命名文档").trim().slice(0, 160),
    projectId: raw.projectId ? String(raw.projectId) : undefined,
    linkedWorkItemId: raw.linkedWorkItemId ? String(raw.linkedWorkItemId) : undefined,
    content: typeof raw.content === "string" ? raw.content : "",
    cells: raw.cells && typeof raw.cells === "object" && !Array.isArray(raw.cells) ? { ...raw.cells } : {},
    slides: Array.isArray(raw.slides)
      ? raw.slides.map((sl, idx) => ({
          id: String(sl?.id || `sl-${idx + 1}`),
          title: String(sl?.title || `第 ${idx + 1} 页`),
          bullets: Array.isArray(sl?.bullets) ? sl.bullets.map((b) => String(b)) : [],
          notes: typeof sl?.notes === "string" ? sl.notes : "",
        }))
      : [],
    version: typeof raw.version === "number" && Number.isFinite(raw.version) ? Math.max(1, Math.floor(raw.version)) : 1,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
  };
}

const ALLOWED_THEMES = new Set(["cyber", "light", "paper", "contrast"]);

function normalizeThemeId(raw) {
  const id = String(raw || "cyber").trim().toLowerCase();
  return ALLOWED_THEMES.has(id) ? id : "cyber";
}

function extractMarkdownOutline(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const headings = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(#{1,3})\s+(.+)$/.exec(lines[i].trim());
    if (m) {
      headings.push({
        level: m[1].length,
        text: m[2].trim(),
        line: i + 1,
        slug: `h-${i + 1}`,
      });
    }
  }
  return headings;
}

function computeWriterStats(markdown) {
  const text = String(markdown || "");
  const chars = text.length;
  const nonSpaceChars = text.replace(/\s+/g, "").length;
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinWords = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9_'-]+/g) || []).length;
  const wordCount = cjkCount + latinWords;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 300));
  const lines = text ? text.split(/\r?\n/).length : 0;
  return { chars, nonSpaceChars, wordCount, readingMinutes, lines };
}

const DESKTOP_AGENT_CARD = {
  name: "A2A Office Desktop Agent",
  description:
    "Desktop Office Suite v1.2.0 (Writer, Calc, Deck + 4 Themes + TOC/Grid-Nav/Presenter) with native A2A protocol server and bidirectional STAR bridge.",
  url: "http://127.0.0.1:19420/api/a2a/tasks",
  version: "1.2.0",
  protocolVersion: "0.2.1",
  capabilities: {
    streaming: false,
    pushNotifications: false,
    stateTransitionHistory: true,
    workspaceSync: true,
    themeSync: true,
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
                id: `sl-${Date.now().toString(36)}-1`,
                title: clean,
                bullets: [
                  "桌面端原生运行，自带 127.0.0.1:19420 A2A 服务端与持久化工作区",
                  "完整支持 Writer / Calc / Deck 与本地文件系统导出",
                  "与 STAR Web /office、交付中心与 VMIO 系统操作无缝互通",
                ],
                notes: "桌面版核心亮点概览",
              },
            ],
          },
        },
      ],
    };
  } else if (skillId === "a2a_handoff_to_star") {
    artifact = {
      name: "STAR 交付交接单",
      parts: [
        {
          type: "data",
          data: {
            kind: "writer",
            title: `STAR 交接 · ${clean.slice(0, 24)}`,
            content: `# STAR A2A 交付交接单：${clean}\n\n- 发起方：${fromAgentId}\n- 接收方：${toAgentId}\n- 桌面服务：http://127.0.0.1:19420\n- [x] 本地工作区已持久化\n- [x] 可直接同步至 STAR 看板、无限画布与交付中心`,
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
            content: `# ${clean}\n\n> A2A 协同：${fromAgentId} → ${toAgentId} (${skillId})\n\n## 核心能力\n- Markdown 实时预览、工具栏与本地/HTML 导出\n- 电子表格公式栏计算与 CSV 导出\n- 多页幻灯片编辑与全屏放映\n- 原生 A2A HTTP Server (127.0.0.1:19420) 与 STAR 双向同步`,
          },
        },
      ],
    };
  }

  return {
    id: `a2a-desktop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CALC_COLS,
    CALC_ROWS,
    escapeHtml,
    renderWriterMarkdownHtml,
    evaluateSheetCell,
    exportSheetToCsv,
    createDefaultWorkspaceDocs,
    normalizeWorkspaceDoc,
    normalizeThemeId,
    extractMarkdownOutline,
    computeWriterStats,
    DESKTOP_AGENT_CARD,
    executeDesktopA2aTask,
  };
} else if (typeof window !== "undefined") {
  window.A2AOfficeCore = {
    CALC_COLS,
    CALC_ROWS,
    escapeHtml,
    renderWriterMarkdownHtml,
    evaluateSheetCell,
    exportSheetToCsv,
    createDefaultWorkspaceDocs,
    normalizeWorkspaceDoc,
    normalizeThemeId,
    extractMarkdownOutline,
    computeWriterStats,
    DESKTOP_AGENT_CARD,
    executeDesktopA2aTask,
  };
}
