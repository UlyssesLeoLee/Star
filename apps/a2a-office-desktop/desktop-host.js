// SPDX-License-Identifier: MIT
// Zero-dependency Node.js Desktop Host & A2A Protocol Server (127.0.0.1:19420)
// Serves the A2A Office Desktop UI, persistent local workspace (/api/workspace/docs),
// local disk export (/api/files/export), and standard A2A endpoints with CORS + PNA
// so both standalone desktop window mode and STAR Web (/office, /delivery) interoperate seamlessly.
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {
  DESKTOP_AGENT_CARD,
  createDefaultWorkspaceDocs,
  executeDesktopA2aTask,
  normalizeThemeId,
  normalizeWorkspaceDoc,
} = require("./src/officeCore");

const A2A_PORT = Number(process.env.A2A_OFFICE_PORT || 19420);
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_A2A_TASKS = 100;

const ALLOWED_ORIGINS = new Set([
  "https://star-ca.vercel.app",
  "http://localhost:3119",
  "http://127.0.0.1:3119",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  `http://127.0.0.1:${A2A_PORT}`,
  `http://localhost:${A2A_PORT}`,
]);
const ALLOWED_HOSTS = new Set([`127.0.0.1:${A2A_PORT}`, `localhost:${A2A_PORT}`]);

const DATA_DIR = path.join(
  process.env.LOCALAPPDATA || os.tmpdir(),
  "A2AOfficeDesktop",
);
const WORKSPACE_FILE = path.join(DATA_DIR, "workspace.json");
const EXPORT_DIR = path.join(os.homedir(), "Documents", "A2AOfficeExports");

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function loadWorkspace() {
  try {
    if (fs.existsSync(WORKSPACE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(WORKSPACE_FILE, "utf8"));
      if (parsed && Array.isArray(parsed.docs) && parsed.docs.length > 0) {
        const docs = parsed.docs.map(normalizeWorkspaceDoc).filter(Boolean);
        if (docs.length > 0) {
          return {
            docs,
            tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, MAX_A2A_TASKS) : [],
            prefs: {
              theme: normalizeThemeId(parsed.prefs?.theme),
              deckStyle: typeof parsed.prefs?.deckStyle === "string" ? parsed.prefs.deckStyle : "midnight",
            },
          };
        }
      }
    }
  } catch {
    // Fall back to default seeded docs
  }
  return {
    docs: createDefaultWorkspaceDocs(),
    tasks: [],
    prefs: { theme: "cyber", deckStyle: "midnight" },
  };
}

function saveWorkspace(state) {
  try {
    ensureDir(DATA_DIR);
    const tmp = `${WORKSPACE_FILE}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify(
        {
          version: "1.2.0",
          updatedAt: new Date().toISOString(),
          docs: state.docs,
          tasks: state.tasks.slice(0, MAX_A2A_TASKS),
          prefs: state.prefs || { theme: "cyber", deckStyle: "midnight" },
        },
        null,
        2,
      ),
      "utf8",
    );
    fs.renameSync(tmp, WORKSPACE_FILE);
  } catch (err) {
    console.error("[a2a-office-host] workspace save failed:", err.message);
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;
    let done = false;
    req.on("data", (chunk) => {
      if (done) return;
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        done = true;
        reject(Object.assign(new Error("PAYLOAD_TOO_LARGE"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(Object.assign(new Error("INVALID_JSON"), { statusCode: 400 }));
      }
    });
    req.on("error", (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function createA2aDesktopServer(opts = {}) {
  const port = opts.port ?? A2A_PORT;
  const shouldPersist = opts.persist !== false;
  const state = opts.initialState ?? loadWorkspace();
  const persistNow = () => {
    if (shouldPersist) saveWorkspace(state);
  };
  const srcDir = path.join(__dirname, "src");
  const startedAt = new Date().toISOString();

  const server = http.createServer(async (req, res) => {
    const addr = server.address();
    const activePort = addr && typeof addr === "object" ? addr.port : port;
    const host = String(req.headers.host || "").toLowerCase();
    const expectedHosts = new Set([`127.0.0.1:${activePort}`, `localhost:${activePort}`, ...ALLOWED_HOSTS]);
    if (host && !expectedHosts.has(host)) {
      sendJson(res, 403, { ok: false, error: "HOST_NOT_ALLOWED" });
      return;
    }

    const origin = req.headers.origin;
    if (origin && (ALLOWED_ORIGINS.has(origin) || origin === `http://127.0.0.1:${activePort}` || origin === `http://localhost:${activePort}`)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Private-Network", "true");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || "/", `http://127.0.0.1:${activePort}`);
    const pathname = urlObj.pathname;

    // Health endpoint
    if (req.method === "GET" && pathname === "/health") {
      sendJson(res, 200, {
        ok: true,
        service: "a2a-office-desktop",
        version: "1.2.0",
        port: activePort,
        startedAt,
        workspaceFile: WORKSPACE_FILE,
        docCount: state.docs.length,
        taskCount: state.tasks.length,
        theme: normalizeThemeId(state.prefs?.theme),
      });
      return;
    }

    // Static UI assets for standalone desktop window
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const html = fs.readFileSync(path.join(srcDir, "index.html"), "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    if (req.method === "GET" && (pathname === "/officeCore.js" || pathname === "/src/officeCore.js")) {
      const js = fs.readFileSync(path.join(srcDir, "officeCore.js"), "utf8");
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(js);
      return;
    }
    if (req.method === "GET" && (pathname === "/renderer.js" || pathname === "/src/renderer.js")) {
      const js = fs.readFileSync(path.join(srcDir, "renderer.js"), "utf8");
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(js);
      return;
    }

    // A2A Agent Card
    if (req.method === "GET" && (pathname === "/.well-known/agent.json" || pathname === "/api/a2a/agent-card")) {
      sendJson(res, 200, DESKTOP_AGENT_CARD);
      return;
    }

    // Enforce origin check on API endpoints if browser sends Origin header
    if (
      origin &&
      !ALLOWED_ORIGINS.has(origin) &&
      origin !== `http://127.0.0.1:${activePort}` &&
      origin !== `http://localhost:${activePort}`
    ) {
      sendJson(res, 403, { ok: false, error: "ORIGIN_NOT_ALLOWED" });
      return;
    }

    // Workspace Preferences (Theme & Deck Style bidirectional sync with STAR Web /office)
    if (req.method === "GET" && pathname === "/api/workspace/prefs") {
      sendJson(res, 200, {
        ok: true,
        prefs: state.prefs || { theme: "cyber", deckStyle: "midnight" },
      });
      return;
    }

    if ((req.method === "POST" || req.method === "PUT") && pathname === "/api/workspace/prefs") {
      try {
        const body = await readJsonBody(req);
        const cur = state.prefs || { theme: "cyber", deckStyle: "midnight" };
        state.prefs = {
          theme: body.theme !== undefined ? normalizeThemeId(body.theme) : cur.theme,
          deckStyle:
            typeof body.deckStyle === "string" && ["midnight", "business", "warm"].includes(body.deckStyle)
              ? body.deckStyle
              : cur.deckStyle,
        };
        persistNow();
        sendJson(res, 200, { ok: true, prefs: state.prefs });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      }
      return;
    }

    // Workspace Docs CRUD (Bidirectional STAR Web <-> Desktop Sync)
    if (req.method === "GET" && pathname === "/api/workspace/docs") {
      sendJson(res, 200, { ok: true, docs: state.docs, workspaceFile: WORKSPACE_FILE });
      return;
    }

    if ((req.method === "POST" || req.method === "PUT") && pathname === "/api/workspace/docs") {
      try {
        const body = await readJsonBody(req);
        const incomingList = Array.isArray(body.docs) ? body.docs : [body.doc || body];
        const upserted = [];
        for (const raw of incomingList) {
          const normalized = normalizeWorkspaceDoc(raw);
          if (!normalized) continue;
          const idx = state.docs.findIndex((d) => d.id === normalized.id);
          if (idx >= 0) {
            const existing = state.docs[idx];
            const nextVersion = Math.max(existing.version || 1, normalized.version || 1) + (body.preserveVersion ? 0 : 1);
            const merged = {
              ...existing,
              ...normalized,
              version: nextVersion,
              updatedAt: new Date().toISOString(),
            };
            state.docs[idx] = merged;
            upserted.push(merged);
          } else {
            state.docs.unshift(normalized);
            upserted.push(normalized);
          }
        }
        persistNow();
        sendJson(res, 200, { ok: true, upserted, docs: state.docs });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      }
      return;
    }

    if (req.method === "DELETE" && pathname.startsWith("/api/workspace/docs/")) {
      const targetId = decodeURIComponent(pathname.slice("/api/workspace/docs/".length));
      const before = state.docs.length;
      state.docs = state.docs.filter((d) => d.id !== targetId);
      persistNow();
      sendJson(res, 200, { ok: true, deleted: before - state.docs.length, docs: state.docs });
      return;
    }

    // Export file directly to user's Documents/A2AOfficeExports folder
    if (req.method === "POST" && pathname === "/api/files/export") {
      try {
        const body = await readJsonBody(req);
        const safeName = path.basename(String(body.fileName || "a2a-office-export.md")).replace(/[<>:"/\\|?*]/g, "_");
        ensureDir(EXPORT_DIR);
        const outPath = path.join(EXPORT_DIR, safeName);
        fs.writeFileSync(outPath, String(body.content ?? ""), "utf8");
        sendJson(res, 200, { ok: true, filePath: outPath, bytes: Buffer.byteLength(String(body.content ?? ""), "utf8") });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      }
      return;
    }

    // A2A Tasks API
    if (req.method === "GET" && pathname === "/api/a2a/tasks") {
      sendJson(res, 200, { ok: true, tasks: state.tasks });
      return;
    }

    if (req.method === "POST" && pathname === "/api/a2a/tasks") {
      try {
        const parsed = await readJsonBody(req);
        const params = parsed.params || parsed;
        const task = executeDesktopA2aTask({
          fromAgentId: params.fromAgentId,
          toAgentId: params.toAgentId,
          skillId: params.skillId,
          prompt: params.prompt,
        });
        state.tasks.unshift(task);
        if (state.tasks.length > MAX_A2A_TASKS) state.tasks.length = MAX_A2A_TASKS;

        // Optionally auto-import generated artifact into desktop workspace
        let createdDoc = null;
        if (params.autoImport !== false) {
          const partData = task.artifacts[0]?.parts[0]?.data;
          if (partData && partData.kind) {
            createdDoc = normalizeWorkspaceDoc({
              id: `doc-${task.id}`,
              kind: partData.kind,
              title: partData.title || `A2A ${partData.kind}`,
              content: partData.content || "",
              cells: partData.cells || {},
              slides: partData.slides || [],
              version: 1,
            });
            if (createdDoc) state.docs.unshift(createdDoc);
          }
        }
        persistNow();
        sendJson(res, 200, { ok: true, task, doc: createdDoc, docs: state.docs });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
  });

  return { server, state };
}

if (require.main === module) {
  const { server } = createA2aDesktopServer({ port: A2A_PORT });
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.log(`[a2a-office-host] Port ${A2A_PORT} already active — reusing running instance.`);
      process.exit(0);
    }
    console.error("[a2a-office-host] Server error:", err.message);
    process.exit(1);
  });
  server.listen(A2A_PORT, "127.0.0.1", () => {
    console.log(`[a2a-office-host] A2A Office Desktop v1.1.0 listening on http://127.0.0.1:${A2A_PORT}`);
    console.log(`[a2a-office-host] Workspace persisted at ${WORKSPACE_FILE}`);
  });
}

module.exports = { createA2aDesktopServer, A2A_PORT };
