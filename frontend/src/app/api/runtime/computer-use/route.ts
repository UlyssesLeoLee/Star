// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Local-Only Same-Origin STAR System Operations & VMIO Computer Use Bridge.
 *
 * Unblocks browser CORS restrictions when talking to local F:\MMK VMIO (127.0.0.1:8765)
 * and provides strictly allowlisted, human-approval-gated local delivery operations:
 *  - GET  : Probes VMIO health, A2A Office Desktop (127.0.0.1:19420) health, MSI install status & manifest.
 *  - POST :
 *      * action = "vmio_call"   -> allowlisted VMIO MCP tool proxy (non-read-only requires approvedByHuman)
 *      * action = "build_msi"   -> executes fixed apps/a2a-office-desktop/scripts/build-msi.ps1
 *      * action = "install_msi" -> executes perUser msiexec /i for verified manifest MSI
 *      * action = "launch_app"  -> launches installed A2A Office Desktop + verifies via 19420 & VMIO windows
 *
 * Security Invariant: Strictly fail-closed on Vercel cloud (`VERCEL === "1"`) and non-loopback hosts.
 */

import { NextRequest, NextResponse } from "next/server";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ALLOWED_VMIO_TOOLS } from "@/lib/agent/vmioSwarmAdapter";
import { recordSecurityAuditEvent } from "@/lib/security/securityAuditLog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VMIO_URL = (process.env.STAR_VMIO_HTTP_URL || "http://127.0.0.1:8765").replace(/\/+$/, "");
const DESKTOP_URL = (process.env.STAR_A2A_DESKTOP_URL || "http://127.0.0.1:19420").replace(/\/+$/, "");

const READ_ONLY_TOOLS = new Set<string>([
  "vmio_screenshot",
  "vmio_ui_tree",
  "vmio_list_windows",
  "vmio_list_monitors",
  "vmio_list_devices",
  "vmio_status",
  "vmio_assert",
  "vmio_agents",
  "vmio_events",
  "vmio_release",
]);

const SAFE_MSI_FILENAME_RE = /^A2A-Office-Desktop-v\d+\.\d+\.\d+\.msi$/;

function isLoopbackLocalRuntime(req: NextRequest): boolean {
  if (process.env.VERCEL === "1" || process.env.VERCEL_ENV === "production") {
    return false;
  }
  const host = (req.headers.get("host") || req.nextUrl.host || "").toLowerCase();
  const hostname = host.replace(/:\d+$/, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function resolveRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "apps", "a2a-office-desktop"))) return cwd;
  const parent = path.resolve(cwd, "..");
  if (fs.existsSync(path.join(parent, "apps", "a2a-office-desktop"))) return parent;
  return cwd;
}

function resolveInstallDir(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "Programs", "A2AOfficeDesktop");
}

function readMsiManifest(repoRoot: string): Record<string, unknown> | null {
  const manifestPath = path.join(repoRoot, "frontend", "public", "downloads", "msi-manifest.json");
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const raw = fs.readFileSync(manifestPath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function probeJson(url: string, timeoutMs = 2500): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

async function callVmioDirect(
  tool: string,
  params: Record<string, unknown>,
  workerId?: string,
  timeoutMs = 25_000,
): Promise<{ ok: boolean; result?: unknown; error?: string; code?: string }> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (workerId) {
      headers["x-vmio-agent"] = encodeURIComponent(`star/local/${workerId}`);
    }
    const res = await fetch(`${VMIO_URL}/call`, {
      method: "POST",
      headers,
      body: JSON.stringify({ method: tool, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: unknown;
      error?: string;
      code?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? `VMIO HTTP ${res.status}`, code: data?.code };
    }
    return { ok: true, result: data.result };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to reach local VMIO service",
    };
  }
}

function runCommandAsync(
  exe: string,
  args: string[],
  cwd: string,
  timeoutMs = 90_000,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(exe, args, { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          child.kill();
        } catch {
          // ignore
        }
        resolve({ exitCode: 124, stdout, stderr: `${stderr}\nCommand timed out after ${timeoutMs}ms` });
      }
    }, timeoutMs);

    child.stdout?.on("data", (d) => {
      stdout += String(d);
    });
    child.stderr?.on("data", (d) => {
      stderr += String(d);
    });
    child.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ exitCode: 1, stdout, stderr: err.message });
      }
    });
    child.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ exitCode: code ?? 1, stdout, stderr });
      }
    });
  });
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!isLoopbackLocalRuntime(req)) {
    return NextResponse.json(
      { ok: false, error: "LOCAL_RUNTIME_ONLY", message: "本地系统操作桥仅允许在本地主机运行" },
      { status: 403 },
    );
  }

  const repoRoot = resolveRepoRoot();
  const installDir = resolveInstallDir();
  const startBatPath = path.join(installDir, "start-a2a-office.bat");
  const installed = fs.existsSync(startBatPath);

  const [vmioHealth, desktopHealth] = await Promise.all([
    probeJson(`${VMIO_URL}/health`),
    probeJson(`${DESKTOP_URL}/health`),
  ]);

  const vmioAvailable = Boolean(vmioHealth?.ok && String(vmioHealth?.service || "").toLowerCase() === "vmio");
  const manifest = readMsiManifest(repoRoot);

  return NextResponse.json({
    ok: true,
    localRuntime: true,
    vmio: {
      reachable: vmioAvailable,
      available: vmioAvailable,
      endpoint: VMIO_URL,
      version: vmioHealth?.version ?? null,
      engine: vmioHealth?.engine ?? null,
      allowlistedToolCount: ALLOWED_VMIO_TOOLS.size,
      supportedModes: ["window", "focus", "global"],
    },
    desktopApp: {
      installed,
      installDir,
      startBatPath,
      running: Boolean(desktopHealth?.ok),
      endpoint: DESKTOP_URL,
      health: desktopHealth,
    },
    manifest,
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!isLoopbackLocalRuntime(req)) {
    return NextResponse.json(
      { ok: false, error: "LOCAL_RUNTIME_ONLY", message: "本地系统操作桥仅允许在本地主机运行" },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
  }

  const action = body.action.trim();
  const approvedByHuman = body.approvedByHuman === true;
  const repoRoot = resolveRepoRoot();

  // 1. Allowlisted VMIO Computer Use Proxy (solves browser CORS to 127.0.0.1:8765)
  if (action === "vmio_call") {
    const rawTool = typeof body.tool === "string" ? body.tool.trim() : "";
    const tool = rawTool.startsWith("vmio_") ? rawTool : `vmio_${rawTool}`;
    if (!ALLOWED_VMIO_TOOLS.has(tool)) {
      recordSecurityAuditEvent({
        tenantId: "local",
        actorId: "local-operator",
        category: "computer_use",
        action: `vmio.denied.${tool}`,
        outcome: "deny",
        resourceType: "vmio_tool",
        resourceId: tool,
      });
      return NextResponse.json(
        { ok: false, error: `工具不在白名单中: ${tool}`, code: "DENIED" },
        { status: 403 },
      );
    }
    if (!READ_ONLY_TOOLS.has(tool) && !approvedByHuman) {
      return NextResponse.json(
        { ok: false, error: "变更类桌面操作必须经人工确认 (approvedByHuman=true)", code: "APPROVAL_REQUIRED" },
        { status: 403 },
      );
    }
    const params =
      body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments)
        ? (body.arguments as Record<string, unknown>)
        : {};
    const workerId = typeof body.workerId === "string" ? body.workerId.trim() : undefined;
    const timeoutMs = typeof body.timeoutMs === "number" ? Math.min(60_000, Math.max(2000, body.timeoutMs)) : 25_000;

    const callRes = await callVmioDirect(tool, params, workerId, timeoutMs);
    recordSecurityAuditEvent({
      tenantId: "local",
      actorId: workerId || "local-operator",
      category: "computer_use",
      action: `vmio.${tool}`,
      outcome: callRes.ok ? "allow" : "error",
      resourceType: "vmio_tool",
      resourceId: tool,
      metadata: { ok: callRes.ok, code: callRes.code },
    });
    if (!callRes.ok) {
      return NextResponse.json(callRes, { status: 502 });
    }
    return NextResponse.json({ ok: true, result: callRes.result });
  }

  // 2. Build real Windows MSI via fixed allowlisted script
  if (action === "build_msi") {
    if (!approvedByHuman) {
      return NextResponse.json(
        { ok: false, error: "编译 MSI 需要人工确认 (approvedByHuman=true)" },
        { status: 403 },
      );
    }
    const scriptPath = path.join(repoRoot, "apps", "a2a-office-desktop", "scripts", "build-msi.ps1");
    if (!fs.existsSync(scriptPath)) {
      return NextResponse.json({ ok: false, error: "BUILD_SCRIPT_NOT_FOUND" }, { status: 404 });
    }
    const psExe = fs.existsSync("C:\\Program Files\\PowerShell\\7\\pwsh.exe") ? "pwsh" : "powershell.exe";
    const run = await runCommandAsync(
      psExe,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
      path.join(repoRoot, "apps", "a2a-office-desktop"),
      90_000,
    );
    const manifest = readMsiManifest(repoRoot);
    recordSecurityAuditEvent({
      tenantId: "local",
      actorId: "local-operator",
      category: "computer_use",
      action: "delivery.build_msi",
      outcome: run.exitCode === 0 ? "allow" : "error",
      resourceType: "msi_package",
      resourceId: String(manifest?.fileName ?? "a2a-office-desktop"),
      metadata: { exitCode: run.exitCode },
    });
    if (run.exitCode !== 0) {
      return NextResponse.json(
        { ok: false, error: "MSI_BUILD_FAILED", exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr },
        { status: 500 },
      );
    }
    return NextResponse.json({
      ok: true,
      manifest,
      logs: run.stdout.split(/\r?\n/).filter(Boolean),
    });
  }

  // 3. Install real Windows perUser MSI into %LOCALAPPDATA%\Programs\A2AOfficeDesktop
  if (action === "install_msi") {
    if (!approvedByHuman) {
      return NextResponse.json(
        { ok: false, error: "安装 MSI 需要人工确认 (approvedByHuman=true)" },
        { status: 403 },
      );
    }
    const manifest = readMsiManifest(repoRoot);
    const fileName = typeof manifest?.fileName === "string" ? manifest.fileName : "A2A-Office-Desktop-v1.1.0.msi";
    if (!SAFE_MSI_FILENAME_RE.test(fileName)) {
      return NextResponse.json({ ok: false, error: "INVALID_MSI_FILENAME" }, { status: 400 });
    }
    const msiPath = path.join(repoRoot, "frontend", "public", "downloads", fileName);
    if (!fs.existsSync(msiPath)) {
      return NextResponse.json(
        { ok: false, error: "MSI_NOT_BUILT", message: `未找到安装包 ${fileName}，请先编译 MSI` },
        { status: 404 },
      );
    }
    const logPath = path.join(os.tmpdir(), `a2a-office-msi-install-${Date.now()}.log`);
    const run = await runCommandAsync(
      "msiexec.exe",
      ["/i", msiPath, "/qn", "/norestart", "/l*v", logPath],
      path.dirname(msiPath),
      60_000,
    );
    const installDir = resolveInstallDir();
    const installedFiles = fs.existsSync(installDir) ? fs.readdirSync(installDir) : [];
    const ok = run.exitCode === 0 && installedFiles.includes("start-a2a-office.bat");

    recordSecurityAuditEvent({
      tenantId: "local",
      actorId: "local-operator",
      category: "computer_use",
      action: "delivery.install_msi",
      outcome: ok ? "allow" : "error",
      resourceType: "msi_package",
      resourceId: fileName,
      metadata: { exitCode: run.exitCode, installDir, fileCount: installedFiles.length },
    });

    if (!ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "MSI_INSTALL_FAILED",
          exitCode: run.exitCode,
          installDir,
          logPath,
          stderr: run.stderr,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      fileName,
      msiPath,
      installDir,
      installedFiles,
      logPath,
      exitCode: run.exitCode,
    });
  }

  // 4. Launch installed A2A Office Desktop & verify live 19420 + VMIO desktop window
  if (action === "launch_app") {
    if (!approvedByHuman) {
      return NextResponse.json(
        { ok: false, error: "启动桌面应用需要人工确认 (approvedByHuman=true)" },
        { status: 403 },
      );
    }
    const installDir = resolveInstallDir();
    const startBat = path.join(installDir, "start-a2a-office.bat");
    const hostJs = path.join(installDir, "desktop-host.js");
    if (!fs.existsSync(startBat) || !fs.existsSync(hostJs)) {
      return NextResponse.json(
        { ok: false, error: "APP_NOT_INSTALLED", message: "尚未安装 A2A Office Desktop，请先执行 MSI 安装" },
        { status: 409 },
      );
    }

    // 4a. Ensure installed desktop-host.js A2A server is running on 127.0.0.1:19420
    let desktopHealth = await probeJson(`${DESKTOP_URL}/health`, 1000);
    if (!desktopHealth?.ok) {
      const hostChild = spawn(process.execPath, [hostJs], {
        cwd: installDir,
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      hostChild.unref();

      for (let i = 0; i < 25; i += 1) {
        desktopHealth = await probeJson(`${DESKTOP_URL}/health`, 1000);
        if (desktopHealth?.ok) break;
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    // 4b. Launch real native standalone desktop window (Edge App Mode / Electron) if not already open
    const preWinRes = await callVmioDirect("vmio_list_windows", {
      filter: "A2A Office",
      visible_only: true,
    });
    const existingWins = Array.isArray(preWinRes.result) ? preWinRes.result : [];
    if (desktopHealth?.ok && existingWins.length === 0) {
      const edgeCandidates = [
        path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
        path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
      ];
      const edgeExe = edgeCandidates.find((p) => fs.existsSync(p));
      if (edgeExe) {
        const profileDir = path.join(
          process.env.LOCALAPPDATA || os.tmpdir(),
          "A2AOfficeDesktop",
          "edge-profile",
        );
        fs.mkdirSync(profileDir, { recursive: true });
        const uiChild = spawn(
          edgeExe,
          [
            `--app=${DESKTOP_URL}/`,
            "--window-size=1280,840",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${profileDir}`,
          ],
          {
            cwd: installDir,
            detached: true,
            stdio: "ignore",
            windowsHide: false,
          },
        );
        uiChild.unref();
      } else {
        const batChild = spawn("cmd.exe", ["/c", startBat], {
          cwd: installDir,
          detached: true,
          stdio: "ignore",
          windowsHide: false,
        });
        batChild.unref();
      }
    }

    // 4c. Poll VMIO until the live A2A Office Desktop window appears (up to 6s)
    let windows: unknown[] = existingWins;
    for (let i = 0; i < 15 && windows.length === 0; i += 1) {
      await new Promise((r) => setTimeout(r, 400));
      const winRes = await callVmioDirect("vmio_list_windows", {
        filter: "A2A Office",
        visible_only: true,
      });
      if (Array.isArray(winRes.result) && winRes.result.length > 0) {
        windows = winRes.result;
        break;
      }
    }

    const ok = Boolean(desktopHealth?.ok);
    recordSecurityAuditEvent({
      tenantId: "local",
      actorId: "local-operator",
      category: "computer_use",
      action: "delivery.launch_app",
      outcome: ok ? "allow" : "error",
      resourceType: "desktop_app",
      resourceId: "A2AOfficeDesktop",
      metadata: { running: ok, windowCount: windows.length },
    });

    return NextResponse.json(
      {
        ok,
        installDir,
        endpoint: DESKTOP_URL,
        desktopHealth,
        vmioWindows: windows,
      },
      { status: ok ? 200 : 504 },
    );
  }

  return NextResponse.json(
    { ok: false, error: "UNSUPPORTED_ACTION", message: "支持动作: vmio_call / build_msi / install_msi / launch_app" },
    { status: 400 },
  );
}
