// SPDX-License-Identifier: MIT
"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const { createA2aDesktopServer, A2A_PORT } = require("./desktop-host");
const { executeDesktopA2aTask } = require("./src/officeCore");

let hostHandle = null;

function ensureHostServer() {
  if (hostHandle) return hostHandle;
  hostHandle = createA2aDesktopServer({ port: A2A_PORT });
  hostHandle.server.on("error", (err) => {
    console.error("[a2a-desktop] HTTP server error:", err.message);
  });
  hostHandle.server.listen(A2A_PORT, "127.0.0.1");
  return hostHandle;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    title: "A2A Office Desktop v1.1.0",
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
    if (!url.startsWith("file://") && !url.startsWith(`http://127.0.0.1:${A2A_PORT}`)) {
      event.preventDefault();
    }
  });
  win.loadURL(`http://127.0.0.1:${A2A_PORT}/`);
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
  return { ok: true, task, endpoint: `http://127.0.0.1:${A2A_PORT}` };
});

app.whenReady().then(() => {
  ensureHostServer();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (hostHandle?.server) hostHandle.server.close();
  if (process.platform !== "darwin") app.quit();
});
