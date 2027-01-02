// SPDX-License-Identifier: MIT
"use strict";

(function () {
  const core = window.A2AOfficeCore || window.module?.exports || window;
  const API_BASE =
    window.location.protocol === "http:" || window.location.protocol === "https:"
      ? ""
      : "http://127.0.0.1:19420";

  const state = {
    docs: core.createDefaultWorkspaceDocs(),
    activeDocId: null,
    activeTab: "writer",
    selectedCell: "B6",
    slideIdx: 0,
    presenting: false,
  };

  const views = ["writer", "calc", "deck", "a2a"];
  const statusMsg = document.getElementById("status-msg");
  const syncStatus = document.getElementById("sync-status");
  const docVersionEl = document.getElementById("doc-version");
  const docCountEl = document.getElementById("doc-count");
  const docListEl = document.getElementById("doc-list");
  const titleInput = document.getElementById("active-doc-title");
  const writerInput = document.getElementById("writer-input");
  const writerPreview = document.getElementById("writer-preview");
  const calcTable = document.getElementById("calc-table");
  const calcRefEl = document.getElementById("calc-selected-ref");
  const calcFormulaInput = document.getElementById("calc-formula-input");
  const deckStage = document.getElementById("deck-stage");
  const deckCounter = document.getElementById("deck-counter");
  const a2aLog = document.getElementById("a2a-log");

  function setStatus(msg) {
    statusMsg.textContent = `${new Date().toLocaleTimeString()} · ${msg}`;
  }

  function getActiveDoc() {
    let doc = state.docs.find((d) => d.id === state.activeDocId);
    if (!doc) {
      doc = state.docs[0] || null;
      state.activeDocId = doc ? doc.id : null;
    }
    return doc;
  }

  function switchTab(active) {
    state.activeTab = active;
    for (const v of views) {
      document.getElementById(`tab-${v}`).classList.toggle("active", v === active);
      document.getElementById(`view-${v}`).classList.toggle("hidden", v !== active);
    }
  }

  async function saveDocToHost(doc) {
    if (!doc) return;
    try {
      const res = await fetch(`${API_BASE}/api/workspace/docs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doc }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.docs)) {
          state.docs = data.docs;
        }
        syncStatus.textContent = "已同步本地工作区";
        renderDocList();
        const fresh = getActiveDoc();
        if (fresh) docVersionEl.textContent = `v${fresh.version || 1}`;
      }
    } catch {
      syncStatus.textContent = "离线内存模式";
    }
  }

  async function loadWorkspaceFromHost() {
    try {
      const res = await fetch(`${API_BASE}/api/workspace/docs`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.docs) && data.docs.length > 0) {
          state.docs = data.docs;
          if (!state.docs.some((d) => d.id === state.activeDocId)) {
            state.activeDocId = state.docs[0].id;
          }
          syncStatus.textContent = `已联通工作区 (${state.docs.length} 份)`;
          renderAll();
          return;
        }
      }
    } catch {
      syncStatus.textContent = "本地独立模式";
    }
    state.activeDocId = state.docs[0]?.id || null;
    renderAll();
  }

  async function exportFile(fileName, content) {
    if (window.a2aDesktop && typeof window.a2aDesktop.saveFile === "function") {
      const r = await window.a2aDesktop.saveFile(fileName, content);
      if (r?.saved) setStatus(`已导出文件：${r.filePath}`);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/files/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName, content }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setStatus(`已导出到本地磁盘：${data.filePath} (${data.bytes} bytes)`);
        return;
      }
    } catch {
      // Fall back to browser download
    }
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`已触发下载：${fileName}`);
  }

  function renderDocList() {
    docCountEl.textContent = String(state.docs.length);
    docListEl.innerHTML = "";
    for (const doc of state.docs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `doc-item${doc.id === state.activeDocId ? " selected" : ""}`;
      btn.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${core.escapeHtml(doc.title)}</span><span class="doc-kind">${doc.kind}</span>`;
      btn.addEventListener("click", () => {
        state.activeDocId = doc.id;
        state.slideIdx = 0;
        state.presenting = false;
        switchTab(doc.kind);
        renderAll();
      });
      docListEl.appendChild(btn);
    }
  }

  function renderWriter(doc) {
    writerInput.value = doc.content || "";
    writerPreview.innerHTML = core.renderWriterMarkdownHtml(doc.content || "");
  }

  function renderCalc(doc) {
    const cells = doc.cells || {};
    calcRefEl.textContent = state.selectedCell;
    calcFormulaInput.value = cells[state.selectedCell] ?? "";

    const header = `<tr><th></th>${core.CALC_COLS.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    const body = core.CALC_ROWS.map((r) => {
      const tds = core.CALC_COLS.map((c) => {
        const ref = `${c}${r}`;
        const val = core.evaluateSheetCell(cells, ref);
        const isSel = ref === state.selectedCell;
        const isErr = String(val).startsWith("#");
        return `<td class="cell${isSel ? " selected" : ""}${isErr ? " error" : ""}" data-ref="${ref}">${core.escapeHtml(val)}</td>`;
      }).join("");
      return `<tr><th>${r}</th>${tds}</tr>`;
    }).join("");
    calcTable.innerHTML = header + body;
    calcTable.querySelectorAll("td[data-ref]").forEach((td) => {
      td.addEventListener("click", () => {
        state.selectedCell = td.dataset.ref;
        renderCalc(doc);
        calcFormulaInput.focus();
      });
    });
  }

  function renderDeck(doc) {
    const slides = Array.isArray(doc.slides) && doc.slides.length > 0
      ? doc.slides
      : [{ id: "sl-init", title: doc.title, bullets: ["点击编辑幻灯片要点"], notes: "" }];
    doc.slides = slides;
    state.slideIdx = Math.max(0, Math.min(state.slideIdx, slides.length - 1));
    const current = slides[state.slideIdx];
    deckCounter.textContent = `Slide ${state.slideIdx + 1} / ${slides.length}`;
    document.getElementById("deck-present").textContent = state.presenting ? "退出放映" : "开始放映";

    if (state.presenting) {
      deckStage.innerHTML = `
        <div class="slide-present">
          <h2>${core.escapeHtml(current.title)}</h2>
          <ul>${current.bullets.map((b) => `<li>${core.escapeHtml(b)}</li>`).join("")}</ul>
          ${current.notes ? `<p style="margin-top:24px;font-size:12px;color:var(--mute);">备注：${core.escapeHtml(current.notes)}</p>` : ""}
        </div>`;
      return;
    }

    deckStage.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:8px;">
        <label style="font-size:11px;color:var(--mute);">幻灯片标题</label>
        <input id="deck-slide-title" type="text" value="${core.escapeHtml(current.title)}" />
        <label style="font-size:11px;color:var(--mute);">要点（每行一条）</label>
        <textarea id="deck-slide-bullets" rows="7">${core.escapeHtml(current.bullets.join("\n"))}</textarea>
        <label style="font-size:11px;color:var(--mute);">讲者备注</label>
        <input id="deck-slide-notes" type="text" value="${core.escapeHtml(current.notes || "")}" />
      </div>`;

    document.getElementById("deck-slide-title").addEventListener("input", (e) => {
      current.title = e.target.value;
    });
    document.getElementById("deck-slide-bullets").addEventListener("input", (e) => {
      current.bullets = e.target.value.split("\n");
    });
    document.getElementById("deck-slide-notes").addEventListener("input", (e) => {
      current.notes = e.target.value;
    });
  }

  function renderAll() {
    renderDocList();
    const doc = getActiveDoc();
    if (!doc) return;
    titleInput.value = doc.title || "";
    docVersionEl.textContent = `v${doc.version || 1}`;
    if (doc.kind === "writer") renderWriter(doc);
    else if (doc.kind === "calc") renderCalc(doc);
    else if (doc.kind === "deck") renderDeck(doc);
  }

  // Tab bindings
  for (const v of views) {
    document.getElementById(`tab-${v}`).addEventListener("click", () => {
      switchTab(v);
      if (v !== "a2a") {
        const match = state.docs.find((d) => d.kind === v);
        if (match) {
          state.activeDocId = match.id;
          renderAll();
        }
      }
    });
  }

  // Create new docs
  function createDoc(kind) {
    const label = kind === "calc" ? "新建表格" : kind === "deck" ? "新建演示" : "新建文档";
    const doc = core.normalizeWorkspaceDoc({
      id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      title: `${label} ${state.docs.length + 1}`,
      content: kind === "writer" ? `# ${label}\n\n- [ ] 待完善内容` : "",
      cells: kind === "calc" ? { A1: "项目", B1: "数值", A2: "示例", B2: "100", A3: "合计", B3: "=SUM(B2:B2)" } : {},
      slides: kind === "deck" ? [{ id: "sl-1", title: label, bullets: ["核心要点 1"], notes: "" }] : [],
      version: 1,
    });
    state.docs.unshift(doc);
    state.activeDocId = doc.id;
    switchTab(kind);
    renderAll();
    void saveDocToHost(doc);
    setStatus(`已创建 ${doc.title}`);
  }

  document.getElementById("new-writer").addEventListener("click", () => createDoc("writer"));
  document.getElementById("new-calc").addEventListener("click", () => createDoc("calc"));
  document.getElementById("new-deck").addEventListener("click", () => createDoc("deck"));

  titleInput.addEventListener("input", () => {
    const doc = getActiveDoc();
    if (!doc) return;
    doc.title = titleInput.value;
    renderDocList();
  });

  document.getElementById("btn-save-workspace").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc) return;
    void saveDocToHost(doc);
    setStatus(`已保存「${doc.title}」到本地工作区`);
  });

  document.getElementById("btn-delete-doc").addEventListener("click", async () => {
    const doc = getActiveDoc();
    if (!doc || state.docs.length <= 1) return;
    state.docs = state.docs.filter((d) => d.id !== doc.id);
    state.activeDocId = state.docs[0]?.id || null;
    try {
      await fetch(`${API_BASE}/api/workspace/docs/${encodeURIComponent(doc.id)}`, { method: "DELETE" });
    } catch {
      // ignore offline
    }
    renderAll();
    setStatus(`已删除「${doc.title}」`);
  });

  // Writer bindings
  writerInput.addEventListener("input", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "writer") return;
    doc.content = writerInput.value;
    writerPreview.innerHTML = core.renderWriterMarkdownHtml(doc.content);
  });

  document.querySelectorAll("button[data-md]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const doc = getActiveDoc();
      if (!doc || doc.kind !== "writer") return;
      const snippet = btn.dataset.md.replace(/\\n/g, "\n");
      doc.content = `${doc.content}${snippet}`;
      renderWriter(doc);
      void saveDocToHost(doc);
    });
  });

  document.getElementById("btn-save-md").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (doc) void exportFile(`${doc.title}.md`, doc.content);
  });
  document.getElementById("btn-save-html").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (doc) {
      const html = `<!doctype html><html><meta charset="utf-8"><title>${core.escapeHtml(doc.title)}</title><body>${core.renderWriterMarkdownHtml(doc.content)}</body></html>`;
      void exportFile(`${doc.title}.html`, html);
    }
  });

  // Calc bindings
  calcFormulaInput.addEventListener("change", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "calc") return;
    doc.cells[state.selectedCell] = calcFormulaInput.value;
    renderCalc(doc);
    void saveDocToHost(doc);
    setStatus(`已更新单元格 ${state.selectedCell} = ${calcFormulaInput.value}`);
  });
  document.getElementById("btn-export-csv").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (doc) void exportFile(`${doc.title}.csv`, core.exportSheetToCsv(doc.cells));
  });

  // Deck bindings
  document.getElementById("deck-add").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "deck") return;
    doc.slides.push({
      id: `sl-${Date.now().toString(36)}`,
      title: `第 ${doc.slides.length + 1} 页`,
      bullets: ["新增要点"],
      notes: "",
    });
    state.slideIdx = doc.slides.length - 1;
    renderDeck(doc);
    void saveDocToHost(doc);
  });
  document.getElementById("deck-remove").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "deck" || doc.slides.length <= 1) return;
    doc.slides.splice(state.slideIdx, 1);
    state.slideIdx = Math.max(0, state.slideIdx - 1);
    renderDeck(doc);
    void saveDocToHost(doc);
  });
  document.getElementById("deck-present").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "deck") return;
    state.presenting = !state.presenting;
    renderDeck(doc);
  });
  document.getElementById("deck-prev").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc) return;
    state.slideIdx = Math.max(0, state.slideIdx - 1);
    renderDeck(doc);
  });
  document.getElementById("deck-next").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc) return;
    state.slideIdx = Math.min((doc.slides?.length || 1) - 1, state.slideIdx + 1);
    renderDeck(doc);
  });
  document.getElementById("deck-export").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (doc) void exportFile(`${doc.title}.deck.json`, JSON.stringify(doc.slides, null, 2));
  });

  // A2A bindings
  document.getElementById("a2a-run").addEventListener("click", async () => {
    const skillId = document.getElementById("a2a-skill").value;
    const prompt = document.getElementById("a2a-prompt").value.trim() || "A2A 办公软件协同产物";
    try {
      const res = await fetch(`${API_BASE}/api/a2a/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "tasks/send",
          params: {
            fromAgentId: "desktop-user",
            toAgentId: "a2a-office-agent",
            skillId,
            prompt,
            autoImport: true,
          },
        }),
      });
      const data = await res.json();
      a2aLog.textContent = JSON.stringify(data, null, 2);
      if (Array.isArray(data.docs)) {
        state.docs = data.docs;
        if (data.doc?.id) state.activeDocId = data.doc.id;
        renderDocList();
        setStatus(`A2A 协同 (${skillId}) 完成并已自动导入工作区`);
      }
    } catch (err) {
      const task = core.executeDesktopA2aTask({ skillId, prompt });
      a2aLog.textContent = JSON.stringify({ ok: true, offline: true, task, error: String(err) }, null, 2);
    }
  });

  document.getElementById("a2a-refresh-card").addEventListener("click", async () => {
    try {
      const res = await fetch(`${API_BASE}/.well-known/agent.json`);
      const card = await res.json();
      a2aLog.textContent = JSON.stringify(card, null, 2);
    } catch {
      a2aLog.textContent = JSON.stringify(core.DESKTOP_AGENT_CARD, null, 2);
    }
  });

  void loadWorkspaceFromHost();
})();
