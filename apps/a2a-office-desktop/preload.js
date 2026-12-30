// SPDX-License-Identifier: MIT
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("a2aDesktop", {
  saveFile: (defaultName, content) => ipcRenderer.invoke("office:save-file", { defaultName, content }),
  runA2aTask: (params) => ipcRenderer.invoke("office:run-a2a", params),
});
