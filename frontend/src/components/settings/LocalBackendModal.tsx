"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FolderCog,
  Play,
  RefreshCw,
  Terminal,
  X,
} from "lucide-react";
import {
  buildInstallPathFromDrive,
  EXPECTED_LOCAL_BACKEND_VERSION,
  normalizeInstallPath,
  probeBackendHealth,
  quotePowerShellSingle,
  triggerLocalBackendProtocol,
  type BackendProbeResult,
} from "@/lib/backendTarget";

export type LocalBackendModalKind = "launch" | "install" | "update" | null;

const DRIVE_CHOICES = ["C", "D", "E", "F"] as const;
const DEFAULT_VERCEL_ORIGIN = "https://star-ca.vercel.app";
const INSTALL_SCRIPT_PATH = "/scripts/install-local-backend.ps1";
const LATEST_RELEASE_URL = "https://github.com/UlyssesLeoLee/Star/releases/latest";

function resolveInstallScriptUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    try {
      const parsed = new URL(window.location.origin);
      // Only allow HTTPS origins (or local dev loopback) to prevent MITM RCE via `irm | iex`
      const isTrustedLoopback =
        parsed.protocol === "http:" &&
        (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
      if (parsed.protocol === "https:" || isTrustedLoopback) {
        return `${parsed.origin}${INSTALL_SCRIPT_PATH}`;
      }
    } catch {
      // Fall through to canonical HTTPS origin
    }
  }
  return `${DEFAULT_VERCEL_ORIGIN}${INSTALL_SCRIPT_PATH}`;
}

function safeDriveLetter(raw: string): string {
  const upper = raw.trim().toUpperCase();
  return (DRIVE_CHOICES as readonly string[]).includes(upper) ? upper : "D";
}

interface LocalBackendModalProps {
  openKind: LocalBackendModalKind;
  localOrigin: string;
  installPath?: string;
  currentVersion?: string;
  expectedVersion?: string;
  autoLaunchAttempted?: boolean;
  isAlreadyConnected?: boolean;
  onClose: () => void;
  onSwitchToCloud: () => void;
  onSaveInstallPath: (path: string | undefined) => void;
  onSwitchKind: (kind: "launch" | "install" | "update") => void;
  onConnected: (result: BackendProbeResult) => void;
  onOutdated?: (result: BackendProbeResult) => void;
}

export function LocalBackendModal({
  openKind,
  localOrigin,
  installPath,
  currentVersion,
  expectedVersion = EXPECTED_LOCAL_BACKEND_VERSION,
  autoLaunchAttempted = false,
  isAlreadyConnected = false,
  onClose,
  onSwitchToCloud,
  onSaveInstallPath,
  onSwitchKind,
  onConnected,
  onOutdated,
}: LocalBackendModalProps) {
  const [drive, setDrive] = useState<string>("D");
  const [pathInput, setPathInput] = useState<string>(
    installPath ?? buildInstallPathFromDrive("D"),
  );
  const [editingPath, setEditingPath] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [wakeHint, setWakeHint] = useState<string | null>(null);
  const [lastProbe, setLastProbe] = useState<BackendProbeResult | null>(null);

  useEffect(() => {
    if (!openKind) {
      setWakeHint(null);
      setEditingPath(false);
      return;
    }
    if (openKind === "launch" && autoLaunchAttempted && !isAlreadyConnected) {
      setWakeHint(
        "已自动发起 star-local://start 拉起本地后端；若浏览器弹出提示请允许打开，启动完成后将自动连接。",
      );
    }
    if (installPath) {
      setPathInput(installPath);
      const match = /^([A-Za-z]):/.exec(installPath);
      if (match) setDrive(match[1].toUpperCase());
    }
  }, [autoLaunchAttempted, installPath, isAlreadyConnected, openKind]);

  useEffect(() => {
    if (!openKind) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, openKind]);

  useEffect(() => {
    if (!openKind) return;
    let active = true;
    const poll = async () => {
      const res = await probeBackendHealth(localOrigin);
      if (!active) return;
      setLastProbe(res);
      if (res.reachable) {
        if (res.outdated) {
          if (openKind !== "update") {
            if (onOutdated) onOutdated(res);
            else onSwitchKind("update");
          }
        } else if (!isAlreadyConnected || openKind === "update") {
          onConnected(res);
        }
      }
    };
    const timer = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isAlreadyConnected, localOrigin, onConnected, onOutdated, onSwitchKind, openKind]);

  if (!openKind) return null;

  const safeDrive = safeDriveLetter(drive);
  const effectiveInstallPath =
    normalizeInstallPath(pathInput) ?? buildInstallPathFromDrive(safeDrive);
  const installScriptUrl = resolveInstallScriptUrl();
  const quotedUrl = quotePowerShellSingle(installScriptUrl);
  const installCommand = `$env:STAR_INSTALL_DRIVE=${quotePowerShellSingle(safeDrive)}; irm ${quotedUrl} | iex`;
  const launchCommand = `powershell -ExecutionPolicy Bypass -File ${quotePowerShellSingle(`${effectiveInstallPath}\\start-star-backend.ps1`)}`;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard may be blocked in non-secure contexts
    }
  };

  const downloadInstallPs1 = () => {
    const script = [
      `$env:STAR_INSTALL_DRIVE = ${quotePowerShellSingle(safeDrive)}`,
      `irm ${quotedUrl} | iex`,
      "",
    ].join("\r\n");
    const blob = new Blob([script], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `install-star-local-${safeDrive}.ps1`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleProbeSuccess = (res: BackendProbeResult) => {
    if (res.outdated) {
      if (onOutdated) onOutdated(res);
      else onSwitchKind("update");
    } else {
      onConnected(res);
    }
  };

  const handleProbeNow = async () => {
    setProbing(true);
    const res = await probeBackendHealth(localOrigin);
    setLastProbe(res);
    setProbing(false);
    if (res.reachable) {
      handleProbeSuccess(res);
    }
  };

  const handleWakeLocal = () => {
    const ok = triggerLocalBackendProtocol("start");
    setWakeHint(
      ok
        ? "已发起 star-local://start 唤醒请求；若浏览器弹出提示请允许打开，窗口将自动检测连接。"
        : "浏览器未能直接调起协议，请复制下方启动命令在 PowerShell 中运行。",
    );
  };

  const handleUpdateLocal = () => {
    const ok = triggerLocalBackendProtocol("update");
    setWakeHint(
      ok
        ? "已发起 star-local://update 更新请求；更新完成并重启后窗口将自动检测新版本。"
        : "浏览器未能直接调起更新协议，请复制下方更新命令在 PowerShell 中运行。",
    );
  };

  const handleSavePath = async () => {
    const normalized = normalizeInstallPath(pathInput);
    onSaveInstallPath(normalized);
    setEditingPath(false);
    const res = await probeBackendHealth(localOrigin);
    setLastProbe(res);
    if (res.reachable) {
      handleProbeSuccess(res);
    } else if (openKind === "install" && normalized) {
      onSwitchKind("launch");
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      data-testid={
        openKind === "install"
          ? "local-backend-install-modal"
          : openKind === "update"
            ? "local-backend-update-modal"
            : "local-backend-launch-modal"
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-bg-card shadow-2xl text-xs">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-bg-soft/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Terminal size={15} className="text-accent" />
            <h3 className="text-sm font-bold text-ink">
              {openKind === "install"
                ? "安装本地后端（未检测到安装路径）"
                : openKind === "update"
                  ? "更新本地后端（检测到旧版本）"
                  : isAlreadyConnected
                    ? "管理本地后端（服务运行中）"
                    : "启动本地后端（正在自动拉起）"}
            </h3>
          </div>
          <button
            type="button"
            aria-label="关闭窗口"
            data-testid="modal-close-btn"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-mute hover:bg-bg hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div
            className={
              isAlreadyConnected && openKind === "launch"
                ? "rounded-xl border border-ok/30 bg-ok/10 px-3.5 py-2.5 text-ok leading-relaxed"
                : "rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-warn leading-relaxed"
            }
          >
            {openKind === "install"
              ? `当前为本地模式（${localOrigin}），尚未检测到已安装的本地后端路径。请先在本地电脑完成安装并保存安装路径。`
              : openKind === "update"
                ? `检测到本地后端版本过旧（当前 v${currentVersion ?? "unknown"}，要求 ≥ v${expectedVersion}）。请执行更新以保持与当前前端兼容；现有 .env.local 与数据库数据会被保留。`
                : isAlreadyConnected
                  ? `当前为本地模式（${localOrigin}），服务已正常运行${currentVersion ? `（v${currentVersion}）` : ""}。可在此管理安装路径 ${effectiveInstallPath} 或重新拉起服务。`
                  : `当前为本地模式（${localOrigin}），已记录安装路径 ${effectiveInstallPath}，但本地服务尚未启动。${autoLaunchAttempted ? "已尝试自动拉起，请稍候或手动确认。" : ""}`}
          </div>

          {openKind === "update" ? (
            <>
              <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">版本信息</span>
                  <span className="font-mono text-[11px] text-warn">
                    当前 v{currentVersion ?? "unknown"} → 目标 ≥ v{expectedVersion}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-ink-dim break-all">
                  安装路径：{effectiveInstallPath}
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-ink">执行一键更新（保留配置与数据库数据）</div>
                <code className="block break-all rounded-lg border border-line bg-bg p-2.5 font-mono text-[11px] text-ink-dim">
                  {installCommand}
                </code>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="modal-update-local-btn"
                    onClick={handleUpdateLocal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 font-semibold text-white hover:opacity-90"
                  >
                    <RefreshCw size={13} />
                    一键更新并重启
                  </button>
                  <button
                    type="button"
                    data-testid="modal-copy-update-cmd"
                    onClick={() => void copyText("update", installCommand)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-ink hover:border-accent"
                  >
                    {copied === "update" ? <Check size={13} /> : <Copy size={13} />}
                    复制更新命令
                  </button>
                  <button
                    type="button"
                    data-testid="modal-download-update-ps1"
                    onClick={downloadInstallPs1}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-ink hover:border-accent"
                  >
                    <Download size={13} />
                    下载更新脚本 (.ps1)
                  </button>
                  <a
                    href={LATEST_RELEASE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-ink-dim hover:text-accent underline underline-offset-2"
                  >
                    GitHub Release 包 <ExternalLink size={11} />
                  </a>
                </div>
                {wakeHint && <p className="text-[11px] text-accent">{wakeHint}</p>}
              </div>
            </>
          ) : openKind === "install" ? (
            <>
              <div className="space-y-2">
                <div className="font-semibold text-ink">1. 选择安装盘符与目录（由网页版记录管理）</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DRIVE_CHOICES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      data-testid={`modal-drive-${d}`}
                      onClick={() => {
                        setDrive(d);
                        setPathInput(buildInstallPathFromDrive(d));
                      }}
                      className={`rounded-lg border px-3 py-1 font-mono text-xs ${
                        drive === d
                          ? "border-accent bg-accent/15 text-accent font-semibold"
                          : "border-line bg-bg text-ink-dim hover:text-ink"
                      }`}
                    >
                      {d}: 盘
                    </button>
                  ))}
                  <input
                    type="text"
                    aria-label="自定义安装路径"
                    data-testid="modal-install-path-input"
                    value={pathInput}
                    onChange={(e) => setPathInput(e.target.value)}
                    className="flex-1 min-w-[160px] rounded-lg border border-line bg-bg px-2.5 py-1 font-mono text-xs text-ink"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-ink">2. 在 PowerShell 中执行一键安装</div>
                <code className="block break-all rounded-lg border border-line bg-bg p-2.5 font-mono text-[11px] text-ink-dim">
                  {installCommand}
                </code>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="modal-copy-install-cmd"
                    onClick={() => void copyText("install", installCommand)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 font-semibold text-accent hover:bg-accent/25"
                  >
                    {copied === "install" ? <Check size={13} /> : <Copy size={13} />}
                    复制一键安装命令
                  </button>
                  <button
                    type="button"
                    data-testid="modal-download-install-ps1"
                    onClick={downloadInstallPs1}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-ink hover:border-accent"
                  >
                    <Download size={13} />
                    下载安装脚本 (.ps1)
                  </button>
                  <a
                    href={LATEST_RELEASE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-ink-dim hover:text-accent underline underline-offset-2"
                  >
                    GitHub Release 包 <ExternalLink size={11} />
                  </a>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  data-testid="modal-save-install-path"
                  onClick={() => void handleSavePath()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 font-semibold text-white hover:opacity-90"
                >
                  <FolderCog size={13} />
                  我已安装，保存路径并连接
                </button>
                <button
                  type="button"
                  data-testid="modal-already-installed-switch"
                  onClick={() => onSwitchKind("launch")}
                  className="text-[11px] text-ink-dim hover:text-accent underline underline-offset-2"
                >
                  已安装？切到启动窗口
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">已管理的安装路径</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="modal-edit-path-toggle"
                      onClick={() => setEditingPath((v) => !v)}
                      className="text-[11px] text-accent hover:underline"
                    >
                      {editingPath ? "取消" : "修改路径"}
                    </button>
                    <button
                      type="button"
                      data-testid="modal-reinstall-switch"
                      onClick={() => onSwitchKind("install")}
                      className="text-[11px] text-ink-dim hover:text-accent underline"
                    >
                      未安装/重装
                    </button>
                  </div>
                </div>
                {editingPath ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      data-testid="modal-launch-path-input"
                      value={pathInput}
                      onChange={(e) => setPathInput(e.target.value)}
                      className="flex-1 rounded border border-line bg-bg-card px-2 py-1 font-mono text-[11px] text-ink"
                    />
                    <button
                      type="button"
                      data-testid="modal-launch-path-save"
                      onClick={() => void handleSavePath()}
                      className="rounded border border-accent bg-accent/15 px-2.5 py-1 text-[11px] font-semibold text-accent"
                    >
                      保存
                    </button>
                  </div>
                ) : (
                  <div className="font-mono text-[11px] text-ink-dim break-all">
                    {effectiveInstallPath}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="modal-wake-local-btn"
                    onClick={handleWakeLocal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 font-semibold text-white hover:opacity-90"
                  >
                    <Play size={13} />
                    一键唤醒本地后端
                  </button>
                  <button
                    type="button"
                    data-testid="modal-copy-launch-cmd"
                    onClick={() => void copyText("launch", launchCommand)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-ink hover:border-accent"
                  >
                    {copied === "launch" ? <Check size={13} /> : <Copy size={13} />}
                    复制启动命令
                  </button>
                </div>
                <code className="block break-all rounded-lg border border-line bg-bg p-2 font-mono text-[11px] text-ink-dim">
                  {launchCommand}
                </code>
                {wakeHint && (
                  <p className="text-[11px] text-accent">{wakeHint}</p>
                )}
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="modal-probe-now"
                disabled={probing}
                onClick={() => void handleProbeNow()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-ink hover:border-accent disabled:opacity-50"
              >
                <RefreshCw size={12} className={probing ? "animate-spin" : ""} />
                重新探测
              </button>
              <span aria-live="polite" className="font-mono text-[10px] text-ink-mute">
                {lastProbe
                  ? lastProbe.reachable
                    ? lastProbe.outdated
                      ? `▲ 版本过旧 (v${lastProbe.version ?? "?"})`
                      : `● 已连接 (${lastProbe.status})`
                    : `○ 未启动 (${lastProbe.error ?? "UNREACHABLE"})`
                  : "自动轮询中…"}
              </span>
            </div>

            <button
              type="button"
              data-testid="modal-switch-cloud"
              onClick={onSwitchToCloud}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg px-3 py-1.5 text-ink-dim hover:border-accent hover:text-ink"
            >
              <Cloud size={12} />
              切回云端模式
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
