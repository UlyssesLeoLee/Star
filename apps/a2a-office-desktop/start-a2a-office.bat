@echo off
title A2A Office Desktop v1.0.0
cd /d "%~dp0"
if not exist node_modules (
  echo [A2A Office] Installing dependencies...
  call npm install --no-audit --no-fund
)
echo [A2A Office] Starting Electron Desktop App + A2A Server (127.0.0.1:19420)...
call npm start
