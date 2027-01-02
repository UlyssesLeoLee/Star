@echo off
title A2A Office Desktop v1.1.0
cd /d "%~dp0"

if exist "node_modules\.bin\electron.cmd" (
  echo [A2A Office] Starting Electron Desktop App + A2A Server (127.0.0.1:19420)...
  start "" /B "node_modules\.bin\electron.cmd" .
  exit /b 0
)

echo [A2A Office] Starting Zero-Dependency Local A2A Host Server (127.0.0.1:19420)...
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath 'node' -ArgumentList ('\"' + '%~dp0desktop-host.js' + '\"') -WorkingDirectory '%~dp0' -WindowStyle Hidden"

powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:19420/health' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 200 }"

set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist "%EDGE_EXE%" (
  echo [A2A Office] Launching Standalone Desktop Window via Edge App Mode...
  start "" "%EDGE_EXE%" --app=http://127.0.0.1:19420/ --window-size=1280,840 --user-data-dir="%LOCALAPPDATA%\A2AOfficeDesktop\edge-profile"
) else (
  echo [A2A Office] Opening default browser at http://127.0.0.1:19420/...
  start "" "http://127.0.0.1:19420/"
)
exit /b 0
