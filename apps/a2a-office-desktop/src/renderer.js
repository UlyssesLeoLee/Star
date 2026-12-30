// SPDX-License-Identifier: MIT
"use strict";

(function () {
  const core = window.module?.exports || window;
  const views = ["writer", "calc", "deck", "a2a"];

  function switchTab(active) {
    for (const v of views) {
      document.getElementById(`tab-${v}`).classList.toggle("active", v === active);
      document.getElementById(`view-${v}`).classList.toggle("hidden", v !== active);
    }
  }
  for (const v of views) {
    document.getElementById(`tab-${v}`).addEventListener("click", () => switchTab(v));
  }

  // Writer
  const writerInput = document.getElementById("writer-input");
  const writerPreview = document.getElementById("writer-preview");
  const updateWriter = () => {
    writerPreview.innerHTML = core.renderWriterMarkdownHtml(writerInput.value);
  };
  writerInput.addEventListener("input", updateWriter);
  updateWriter();

  document.getElementById("btn-save-md").addEventListener("click", async () => {
    if (window.a2aDesktop) {
      await window.a2aDesktop.saveFile("a2a-office-doc.md", writerInput.value);
    }
  });

  // Calc
  const cells = {
    A1: "功能模块", B1: "工时", C1: "状态",
    A2: "Writer", B2: "8", C2: "已完成",
    A3: "Calc", B3: "12", C3: "已完成",
    A4: "Deck", B4: "6", C4: "已完成",
    A5: "合计 / 均值", B5: "=SUM(B2:B4)", C5: "=ROUND(AVG(B2:B4), 2)",
  };
  const calcTable = document.getElementById("calc-table");
  function renderCalc() {
    const header = `<tr><th></th>${core.CALC_COLS.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    const body = core.CALC_ROWS.slice(0, 8)
      .map((r) => {
        const tds = core.CALC_COLS.map((c) => {
          const ref = `${c}${r}`;
          const val = core.evaluateSheetCell(cells, ref);
          return `<td><input data-ref="${ref}" value="${String(val).replace(/"/g, "&quot;")}" /></td>`;
        }).join("");
        return `<tr><th>${r}</th>${tds}</tr>`;
      })
      .join("");
    calcTable.innerHTML = header + body;
    calcTable.querySelectorAll("input[data-ref]").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        cells[e.target.dataset.ref] = e.target.value;
        renderCalc();
      });
    });
  }
  renderCalc();
  document.getElementById("btn-export-csv").addEventListener("click", async () => {
    if (window.a2aDesktop) {
      await window.a2aDesktop.saveFile("a2a-office-sheet.csv", core.exportSheetToCsv(cells));
    }
  });

  // Deck
  const slides = [
    { title: "A2A Office Desktop 1.0", bullets: ["Writer / Calc / Deck 桌面一体化", "内置 A2A 协议服务端 (127.0.0.1:19420)"] },
    { title: "STAR & WorkBuddy 协同", bullets: ["支持 hy-4.1-flash 模型协同起草", "一键交付产物至 STAR 交付中心"] },
  ];
  let slideIdx = 0;
  function renderDeck() {
    const s = slides[slideIdx];
    const esc = core.escapeHtml || ((v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
    document.getElementById("deck-counter").textContent = `Slide ${slideIdx + 1} / ${slides.length}`;
    document.getElementById("deck-stage").innerHTML = `<h2>${esc(s.title)}</h2><ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`;
  }
  document.getElementById("deck-prev").addEventListener("click", () => { slideIdx = Math.max(0, slideIdx - 1); renderDeck(); });
  document.getElementById("deck-next").addEventListener("click", () => { slideIdx = Math.min(slides.length - 1, slideIdx + 1); renderDeck(); });
  renderDeck();

  // A2A
  document.getElementById("a2a-run").addEventListener("click", async () => {
    const prompt = document.getElementById("a2a-prompt").value;
    const res = window.a2aDesktop
      ? await window.a2aDesktop.runA2aTask({ skillId: "office_writer", prompt })
      : { ok: true, task: core.executeDesktopA2aTask({ skillId: "office_writer", prompt }) };
    document.getElementById("a2a-log").textContent = JSON.stringify(res, null, 2);
  });
})();
