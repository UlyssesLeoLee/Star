// SPDX-License-Identifier: MIT
"use strict";

const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const { DESKTOP_AGENT_CARD, executeDesktopA2aTask } = require("./src/officeCore");

const A2A_PORT = 19420;
const MAX_A2A_BODY_BYTES = 1024 * 1024;
const MAX_A2A_TASKS = 100;
const ALLOWED_ORIGINS = new Set([
  "https://star-ca.vercel.app",
  "http://localhost:3119",
  "http://127.0.0.1:3119",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
const ALLOWED_HOSTS = new Set([`127.0.0.1:${A2A_PORT}`, `localhost:${A2A_PORT}`]);
let a2aServer = null;
const a2aTasks = [];

function startA2aHttpServer() {
  if (a2aServer) return a2aServer;
  a2aServer = http.createServer((req, res) => {
    const host = String(req.headers.host || "").toLowerCase();
    if (host && !ALLOWED_HOSTS.has(host)) {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "HOST_NOT_ALLOWED" }));
      return;
    }
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && (req.url === "/.well-known/agent.json" || req.url === "/api/a2a/agent-card")) {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(DESKTOP_AGENT_CARD));
      return;
    }

    if (req.method === "GET" && req.url === "/api/a2a/tasks") {
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "ORIGIN_NOT_ALLOWED" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ tasks: a2aTasks }));
      return;
    }

    if (req.method === "POST" && req.url === "/api/a2a/tasks") {
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "ORIGIN_NOT_ALLOWED" }));
        return;
      }
      let body = "";
      let receivedBytes = 0;
      let aborted = false;
      req.on("data", (chunk) => {
        if (aborted) return;
        receivedBytes += chunk.length;
        if (receivedBytes > MAX_A2A_BODY_BYTES) {
          aborted = true;
          res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: false, error: "PAYLOAD_TOO_LARGE" }));
          req.destroy();
          return;
        }
        body += chunk;
      });
      req.on("end", () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(body || "{}");
          const params = parsed.params || parsed;
          const task = executeDesktopA2aTask({
            fromAgentId: params.fromAgentId,
            toAgentId: params.toAgentId,
            skillId: params.skillId,
            prompt: params.prompt,
          });
          a2aTasks.unshift(task);
          if (a2aTasks.length > MAX_A2A_TASKS) {
            a2aTasks.length = MAX_A2A_TASKS;
          }
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: true, task }));
        } catch (err) {
          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "INVALID_JSON" }));
        }
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "NOT_FOUND" }));
  });

  a2aServer.on("error", (err) => {
    console.error("[a2a-desktop] HTTP server error:", err.message);
  });
  a2aServer.listen(A2A_PORT, "127.0.0.1");
  return a2aServer;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    title: "A2A Office Desktop",
    backgroundColor: "#090d16",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  win.loadFile(path.join(__dirname, "src", "index.html"));
}

ipcMain.handle("office:save-file", async (_event, { defaultName, content }) => {
  const safeName = path.basename(String(defaultName || "document.md"));
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: safeName,
  });
  if (canceled || !filePath) return { saved: false };
  try {
    await fs.promises.writeFile(filePath, String(content ?? ""), "utf8");
    return { saved: true, filePath };
  } catch (err) {
    return { saved: false, error: err instanceof Error ? err.message : "WRITE_FAILED" };
  }
});

ipcMain.handle("office:run-a2a", async (_event, params) => {
  const task = executeDesktopA2aTask(params || {});
  a2aTasks.unshift(task);
  if (a2aTasks.length > MAX_A2A_TASKS) {
    a2aTasks.length = MAX_A2A_TASKS;
  }
  return { ok: true, task, endpoint: `http://127.0.0.1:${A2A_PORT}` };
});

app.whenReady().then(() => {
  startA2aHttpServer();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (a2aServer) a2aServer.close();
  if (process.platform !== "darwin") app.quit();
});
