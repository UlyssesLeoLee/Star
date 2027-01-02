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
    theme: localStorage.getItem("a2a.office.theme") || "cyber",
    deckStyle: localStorage.getItem("a2a.office.deckStyle") || "midnight",
    writerMode: "split", // split | edit | preview
    selectedCell: "B6",
    slideIdx: 0,
    presenting: false,
    lastGeneratedDocId: null,
    saveTimer: null,
  };

  const views = ["writer", "calc", "deck", "a2a"];
  const statusMsg = document.getElementById("status-msg");
  const syncStatus = document.getElementById("sync-status");
  const autosaveBadge = document.getElementById("autosave-badge");
  const docVersionEl = document.getElementById("doc-version");
  const docCountEl = document.getElementById("doc-count");
  const docListEl = document.getElementById("doc-list");
  const titleInput = document.getElementById("active-doc-title");
  const writerLayout = document.getElementById("writer-layout");
  const writerToc = document.getElementById("writer-toc");
  const writerStats = document.getElementById("writer-stats");
  const writerInput = document.getElementById("writer-input");
  const writerPreview = document.getElementById("writer-preview");
  const calcTable = document.getElementById("calc-table");
  const calcRefEl = document.getElementById("calc-selected-ref");
  const calcFormulaInput = document.getElementById("calc-formula-input");
  const deckThumbs = document.getElementById("deck-thumbs");
  const deckStage = document.getElementById("deck-stage");
  const deckCounter = document.getElementById("deck-counter");
  const deckStyleSelect = document.getElementById("deck-style-select");
  const a2aLog = document.getElementById("a2a-log");
  const a2aOpenLastBtn = document.getElementById("a2a-open-last");

  function setStatus(msg) {
    statusMsg.textContent = `${new Date().toLocaleTimeString()} · ${msg}`;
  }

  function updateFooterMeta() {
    const doc = getActiveDoc();
    docVersionEl.textContent = `v${doc?.version || 1} · 主题: ${state.theme}`;
  }

  // A2AO-1: Multi-theme engine with localStorage + Host /api/workspace/prefs sync
  function applyTheme(themeId, persist = true) {
    const clean = core.normalizeThemeId ? core.normalizeThemeId(themeId) : themeId;
    state.theme = clean;
    document.documentElement.setAttribute("data-theme", clean);
    try {
      localStorage.setItem("a2a.office.theme", clean);
    } catch {
      // ignore storage errors
    }
    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeSet === clean);
    });
    updateFooterMeta();
    if (persist) {
      void fetch(`${API_BASE}/api/workspace/prefs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: clean, deckStyle: state.deckStyle }),
      }).catch(() => {});
      setStatus(`已切换主题：${clean}`);
    }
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

  function scheduleAutoSave(doc) {
    autosaveBadge.textContent = "待保存…";
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      void saveDocToHost(doc);
    }, 550);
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
        if (Array.isArray(data.docs)) state.docs = data.docs;
        syncStatus.textContent = "已同步本地工作区";
        autosaveBadge.textContent = "已自动保存";
        renderDocList();
        updateFooterMeta();
      }
    } catch {
      syncStatus.textContent = "离线内存模式";
      autosaveBadge.textContent = "本地缓存";
    }
  }

  async function loadWorkspaceFromHost() {
    try {
      const [docsRes, prefsRes] = await Promise.all([
        fetch(`${API_BASE}/api/workspace/docs`),
        fetch(`${API_BASE}/api/workspace/prefs`).catch(() => null),
      ]);
      if (prefsRes && prefsRes.ok) {
        const pd = await prefsRes.json();
        if (pd?.prefs?.theme) applyTheme(pd.prefs.theme, false);
        if (pd?.prefs?.deckStyle) {
          state.deckStyle = pd.prefs.deckStyle;
          deckStyleSelect.value = state.deckStyle;
        }
      }
      if (docsRes.ok) {
        const data = await docsRes.json();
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
      // fall back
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

  // A2AO-3: Writer with live TOC + stats + split/edit/preview modes
  function setWriterMode(mode) {
    state.writerMode = mode;
    writerLayout.className = `writer-layout${mode === "edit" ? " mode-edit" : mode === "preview" ? " mode-preview" : ""}`;
    writerInput.classList.toggle("hidden", mode === "preview");
    writerPreview.classList.toggle("hidden", mode === "edit");
    document.getElementById("writer-mode-split").classList.toggle("active", mode === "split");
    document.getElementById("writer-mode-edit").classList.toggle("active", mode === "edit");
    document.getElementById("writer-mode-preview").classList.toggle("active", mode === "preview");
  }

  function renderWriter(doc) {
    const content = doc.content || "";
    writerInput.value = content;
    writerPreview.innerHTML = core.renderWriterMarkdownHtml(content);

    const stats = core.computeWriterStats(content);
    writerStats.textContent = `${stats.wordCount} 词 · ${stats.chars} 字符 · 预计 ${stats.readingMinutes} 分钟`;

    const outline = core.extractMarkdownOutline(content);
    writerToc.innerHTML = "";
    if (outline.length === 0) {
      writerToc.innerHTML = '<span style="font-size:11px;color:var(--mute);">输入 # 标题生成大纲</span>';
    } else {
      for (const h of outline) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `toc-item lvl-${h.level}`;
        item.textContent = h.text;
        item.title = `第 ${h.line} 行：${h.text}`;
        item.addEventListener("click", () => {
          const lines = writerInput.value.split("\n");
          let pos = 0;
          for (let i = 0; i < Math.min(h.line - 1, lines.length); i += 1) {
            pos += lines[i].length + 1;
          }
          writerInput.focus();
          writerInput.setSelectionRange(pos, pos);
          const headingEls = writerPreview.querySelectorAll("h1,h2,h3");
          for (const el of headingEls) {
            if (el.textContent?.trim() === h.text) {
              el.scrollIntoView({ behavior: "smooth", block: "nearest" });
              break;
            }
          }
        });
        writerToc.appendChild(item);
      }
    }
  }

  // A2AO-4: Calc with Grid Keyboard Nav, Formula Indicator, & Double-Click Inline Edit
  function parseRef(ref) {
    const m = /^([A-H])(\d+)$/.exec(ref);
    if (!m) return { c: 0, r: 0 };
    return {
      c: core.CALC_COLS.indexOf(m[1]),
      r: core.CALC_ROWS.indexOf(Number(m[2])),
    };
  }

  function renderCalc(doc) {
    const cells = doc.cells || {};
    calcRefEl.textContent = state.selectedCell;
    calcFormulaInput.value = cells[state.selectedCell] ?? "";

    const header = `<tr><th></th>${core.CALC_COLS.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    const body = core.CALC_ROWS.map((r) => {
      const tds = core.CALC_COLS.map((c) => {
        const ref = `${c}${r}`;
        const raw = String(cells[ref] ?? "");
        const val = core.evaluateSheetCell(cells, ref);
        const isSel = ref === state.selectedCell;
        const isFormula = raw.trim().startsWith("=");
        const isErr = String(val).startsWith("#");
        return `<td class="cell${isSel ? " selected" : ""}${isFormula ? " is-formula" : ""}${isErr ? " error" : ""}" data-ref="${ref}" title="${core.escapeHtml(raw || ref)}">${core.escapeHtml(val)}</td>`;
      }).join("");
      return `<tr><th>${r}</th>${tds}</tr>`;
    }).join("");
    calcTable.innerHTML = header + body;

    calcTable.querySelectorAll("td[data-ref]").forEach((td) => {
      td.addEventListener("click", () => {
        state.selectedCell = td.dataset.ref;
        renderCalc(doc);
        calcTable.focus();
      });
      td.addEventListener("dblclick", () => {
        const ref = td.dataset.ref;
        state.selectedCell = ref;
        const inlineInput = document.createElement("input");
        inlineInput.type = "text";
        inlineInput.value = doc.cells[ref] ?? "";
        inlineInput.style.padding = "2px 4px";
        inlineInput.style.fontSize = "12px";
        td.innerHTML = "";
        td.appendChild(inlineInput);
        inlineInput.focus();
        inlineInput.select();
        const commit = () => {
          doc.cells[ref] = inlineInput.value;
          renderCalc(doc);
          scheduleAutoSave(doc);
          setStatus(`已更新单元格 ${ref} = ${inlineInput.value}`);
        };
        inlineInput.addEventListener("blur", commit);
        inlineInput.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            inlineInput.blur();
          } else if (ev.key === "Escape") {
            renderCalc(doc);
          }
        });
      });
    });
  }

  calcTable.addEventListener("keydown", (e) => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "calc") return;
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    const { c, r } = parseRef(state.selectedCell);
    let nc = c;
    let nr = r;
    if (e.key === "ArrowRight" || e.key === "Tab") {
      e.preventDefault();
      nc = Math.min(core.CALC_COLS.length - 1, c + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      nc = Math.max(0, c - 1);
    } else if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      nr = Math.min(core.CALC_ROWS.length - 1, r + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nr = Math.max(0, r - 1);
    } else {
      return;
    }
    state.selectedCell = `${core.CALC_COLS[nc]}${core.CALC_ROWS[nr]}`;
    renderCalc(doc);
  });

  // A2AO-5: Deck with Thumbnails, 3 Templates & F5 Immersive Presenter
  function renderDeck(doc) {
    const slides =
      Array.isArray(doc.slides) && doc.slides.length > 0
        ? doc.slides
        : [{ id: "sl-init", title: doc.title, bullets: ["点击编辑幻灯片要点"], notes: "" }];
    doc.slides = slides;
    state.slideIdx = Math.max(0, Math.min(state.slideIdx, slides.length - 1));
    const current = slides[state.slideIdx];
    deckCounter.textContent = `Slide ${state.slideIdx + 1} / ${slides.length}`;
    document.getElementById("deck-present").textContent = state.presenting ? "退出放映 (Esc)" : "全屏放映 (F5)";

    deckThumbs.innerHTML = "";
    slides.forEach((sl, idx) => {
      const thumb = document.createElement("button");
      thumb.type = "button";
      thumb.className = `deck-thumb${idx === state.slideIdx ? " active" : ""}`;
      thumb.innerHTML = `<span style="font-size:10px;color:var(--accent);font-family:Consolas,monospace;">#${idx + 1}</span><strong style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${core.escapeHtml(sl.title)}</strong><span style="font-size:10px;color:var(--mute);">${sl.bullets.length} 条要点</span>`;
      thumb.addEventListener("click", () => {
        state.slideIdx = idx;
        renderDeck(doc);
      });
      deckThumbs.appendChild(thumb);
    });

    const pct = Math.round(((state.slideIdx + 1) / slides.length) * 100);
    if (state.presenting) {
      deckStage.innerHTML = `
        <div class="slide-present tpl-${state.deckStyle}">
          <div>
            <h2>${core.escapeHtml(current.title)}</h2>
            <ul>${current.bullets.map((b) => `<li>${core.escapeHtml(b)}</li>`).join("")}</ul>
          </div>
          <div>
            ${current.notes ? `<p style="font-size:12px;opacity:0.75;">讲者备注：${core.escapeHtml(current.notes)}</p>` : ""}
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%;"></div></div>
          </div>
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
      scheduleAutoSave(doc);
    });
    document.getElementById("deck-slide-bullets").addEventListener("input", (e) => {
      current.bullets = e.target.value.split("\n");
      scheduleAutoSave(doc);
    });
    document.getElementById("deck-slide-notes").addEventListener("input", (e) => {
      current.notes = e.target.value;
      scheduleAutoSave(doc);
    });
  }

  function renderAll() {
    renderDocList();
    const doc = getActiveDoc();
    if (!doc) return;
    titleInput.value = doc.title || "";
    updateFooterMeta();
    if (doc.kind === "writer") renderWriter(doc);
    else if (doc.kind === "calc") renderCalc(doc);
    else if (doc.kind === "deck") renderDeck(doc);
  }

  // Theme pills
  document.querySelectorAll("[data-theme-set]").forEach((btn) => {
    btn.addEventListener("click", () => applyTheme(btn.dataset.themeSet, true));
  });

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

  // Global keyboard shortcuts (Ctrl+S save, Ctrl+B bold in Writer, F5/Esc/Arrows in Deck)
  window.addEventListener("keydown", (e) => {
    const doc = getActiveDoc();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (doc) {
        void saveDocToHost(doc);
        setStatus(`已保存「${doc.title}」(Ctrl+S)`);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && doc?.kind === "writer" && document.activeElement === writerInput) {
      e.preventDefault();
      const s = writerInput.selectionStart;
      const end = writerInput.selectionEnd;
      const sel = writerInput.value.slice(s, end) || "加粗文本";
      writerInput.setRangeText(`**${sel}**`, s, end, "select");
      doc.content = writerInput.value;
      renderWriter(doc);
      scheduleAutoSave(doc);
      return;
    }
    if (e.key === "F5" && state.activeTab === "deck" && doc?.kind === "deck") {
      e.preventDefault();
      state.presenting = !state.presenting;
      renderDeck(doc);
      return;
    }
    if (state.presenting && doc?.kind === "deck") {
      if (e.key === "Escape") {
        state.presenting = false;
        renderDeck(doc);
      } else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        state.slideIdx = Math.min(doc.slides.length - 1, state.slideIdx + 1);
        renderDeck(doc);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        state.slideIdx = Math.max(0, state.slideIdx - 1);
        renderDeck(doc);
      }
    }
  });

  function createDoc(kind) {
    const label = kind === "calc" ? "新建表格" : kind === "deck" ? "新建演示" : "新建文档";
    const doc = core.normalizeWorkspaceDoc({
      id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      title: `${label} ${state.docs.length + 1}`,
      content: kind === "writer" ? `# ${label}\n\n## 目标\n- [ ] 待完善内容` : "",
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
    scheduleAutoSave(doc);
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

  // Writer controls
  writerInput.addEventListener("input", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "writer") return;
    doc.content = writerInput.value;
    renderWriter(doc);
    scheduleAutoSave(doc);
  });
  document.getElementById("writer-mode-split").addEventListener("click", () => setWriterMode("split"));
  document.getElementById("writer-mode-edit").addEventListener("click", () => setWriterMode("edit"));
  document.getElementById("writer-mode-preview").addEventListener("click", () => setWriterMode("preview"));

  document.querySelectorAll("button[data-md]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const doc = getActiveDoc();
      if (!doc || doc.kind !== "writer") return;
      const snippet = btn.dataset.md.replace(/\\n/g, "\n");
      doc.content = `${doc.content}${snippet}`;
      renderWriter(doc);
      scheduleAutoSave(doc);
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

  // Calc controls
  calcFormulaInput.addEventListener("change", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "calc") return;
    doc.cells[state.selectedCell] = calcFormulaInput.value;
    renderCalc(doc);
    scheduleAutoSave(doc);
    setStatus(`已更新单元格 ${state.selectedCell} = ${calcFormulaInput.value}`);
  });
  document.querySelectorAll("button[data-fn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const doc = getActiveDoc();
      if (!doc || doc.kind !== "calc") return;
      doc.cells[state.selectedCell] = btn.dataset.fn;
      renderCalc(doc);
      scheduleAutoSave(doc);
      setStatus(`已在 ${state.selectedCell} 插入公式 ${btn.dataset.fn}`);
    });
  });
  document.getElementById("btn-export-csv").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (doc) void exportFile(`${doc.title}.csv`, core.exportSheetToCsv(doc.cells));
  });

  // Deck controls
  deckStyleSelect.value = state.deckStyle;
  deckStyleSelect.addEventListener("change", () => {
    state.deckStyle = deckStyleSelect.value;
    try {
      localStorage.setItem("a2a.office.deckStyle", state.deckStyle);
    } catch {
      // ignore
    }
    void fetch(`${API_BASE}/api/workspace/prefs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: state.theme, deckStyle: state.deckStyle }),
    }).catch(() => {});
    const doc = getActiveDoc();
    if (doc?.kind === "deck") renderDeck(doc);
  });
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
    scheduleAutoSave(doc);
  });
  document.getElementById("deck-remove").addEventListener("click", () => {
    const doc = getActiveDoc();
    if (!doc || doc.kind !== "deck" || doc.slides.length <= 1) return;
    doc.slides.splice(state.slideIdx, 1);
    state.slideIdx = Math.max(0, state.slideIdx - 1);
    renderDeck(doc);
    scheduleAutoSave(doc);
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

  // A2AO-6: A2A scenario templates & one-click open generated artifact
  document.querySelectorAll("button[data-a2a-tpl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [skillId, prompt] = btn.dataset.a2aTpl.split("|");
      document.getElementById("a2a-skill").value = skillId;
      document.getElementById("a2a-prompt").value = prompt;
      setStatus(`已载入场景模板 (${skillId})`);
    });
  });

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
        if (data.doc?.id) {
          state.lastGeneratedDocId = data.doc.id;
          a2aOpenLastBtn.classList.remove("hidden");
        }
        renderDocList();
        setStatus(`A2A 协同 (${skillId}) 完成并已自动导入工作区`);
      }
    } catch (err) {
      const task = core.executeDesktopA2aTask({ skillId, prompt });
      a2aLog.textContent = JSON.stringify({ ok: true, offline: true, task, error: String(err) }, null, 2);
    }
  });

  a2aOpenLastBtn.addEventListener("click", () => {
    if (!state.lastGeneratedDocId) return;
    const doc = state.docs.find((d) => d.id === state.lastGeneratedDocId);
    if (!doc) return;
    state.activeDocId = doc.id;
    switchTab(doc.kind);
    renderAll();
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

  applyTheme(state.theme, false);
  setWriterMode("split");
  void loadWorkspaceFromHost();
})();
