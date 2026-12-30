/*
@cypher schema=1 source_sha256=7d52df3bbfc71154cec295cb1f57da0cfa4a2370dff5148ae88a1fae45db66a7
MERGE (self:File {path:"frontend/src/components/settings/BackendTargetCard.tsx"})
MERGE (card:Symbol {id:"frontend/src/components/settings/BackendTargetCard.tsx::BackendTargetCard",kind:"component"})
MERGE (target:File {path:"frontend/src/lib/backendTarget.ts"})
MERGE (self)-[:DEFINES]->(card)
MERGE (self)-[:IMPORTS]->(target)
@endcypher
*/
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Cloud, Copy, ExternalLink, Laptop, Play, RefreshCw } from "lucide-react";
import {
  DEFAULT_LOCAL_BACKEND_ORIGIN,
  EXPECTED_LOCAL_BACKEND_VERSION,
  getBackendTarget,
  normalizeBackendOrigin,
  normalizeInstallPath,
  probeBackendHealth,
  setBackendTarget,
  subscribeToBackendTargetChanges,
  triggerLocalBackendProtocol,
  type BackendProbeResult,
  type BackendTargetConfig,
  type BackendTargetMode,
} from "@/lib/backendTarget";
import { LocalBackendModal, type LocalBackendModalKind } from "@/components/settings/LocalBackendModal";
import { getSession } from "@/lib/auth";

interface BackendTargetCardProps {
  compact?: boolean;
}

const ONE_CLICK_WIN =
  "powershell -ExecutionPolicy Bypass -File scripts/install-local-backend.ps1";
const ONE_CLICK_REMOTE_WIN =
  "irm https://star-ca.vercel.app/scripts/install-local-backend.ps1 | iex";
const ONE_CLICK_UNIX =
  "bash scripts/start-local-backend.sh --pull --generate-dev-keys";
export const STAR_GITHUB_RELEASES_URL = "https://github.com/UlyssesLeoLee/Star/releases";
export const STAR_GITHUB_LATEST_RELEASE_URL = "https://github.com/UlyssesLeoLee/Star/releases/latest";

export function BackendTargetCard({ compact = false }: BackendTargetCardProps) {
  const [config, setConfig] = useState<BackendTargetConfig>({
    mode: "cloud",
    localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
  });
  const [localInput, setLocalInput] = useState(DEFAULT_LOCAL_BACKEND_ORIGIN);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<BackendProbeResult | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<"win" | "remote" | "unix" | null>(null);
  const [modalKind, setModalKind] = useState<LocalBackendModalKind>(null);
  const [autoLaunchAttempted, setAutoLaunchAttempted] = useState(false);
  const autoLaunchKeyRef = useRef<string | null>(null);
  const [installPathInput, setInstallPathInput] = useState("");
  const [crossBackendAuthWarn, setCrossBackendAuthWarn] = useState(false);

  const verifyCrossBackendSession = useCallback(async (target: BackendTargetConfig) => {
    const session = getSession();
    if (!session) {
      setCrossBackendAuthWarn(false);
      return;
    }
    const url = target.mode === "local" ? `${target.localOrigin}/api/v1/auth/me` : "/api/v1/auth/me";
    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(3_000) : undefined,
      });
      setCrossBackendAuthWarn(res.status === 401);
    } catch {
      setCrossBackendAuthWarn(false);
    }
  }, []);

  const probeAndMaybeOpenModal = useCallback(async (target: BackendTargetConfig) => {
    if (target.mode !== "local") return;
    setProbing(true);
    const res = await probeBackendHealth(target.localOrigin);
    setProbe(res);
    setProbing(false);
    const refreshed = getBackendTarget();
    setConfig(refreshed);
    setInstallPathInput(refreshed.installPath ?? "");
    if (!res.reachable) {
      if (refreshed.installPath) {
        const launchKey = `${refreshed.localOrigin}|${refreshed.installPath}`;
        if (autoLaunchKeyRef.current !== launchKey) {
          autoLaunchKeyRef.current = launchKey;
          const triggered = triggerLocalBackendProtocol("start");
          setAutoLaunchAttempted(triggered);
        }
        setModalKind("launch");
      } else {
        setAutoLaunchAttempted(false);
        setModalKind("install");
      }
    } else if (res.outdated) {
      autoLaunchKeyRef.current = null;
      setAutoLaunchAttempted(false);
      setModalKind("update");
    } else {
      autoLaunchKeyRef.current = null;
      setAutoLaunchAttempted(false);
      setModalKind(null);
    }
  }, []);

  useEffect(() => {
    const saved = getBackendTarget();
    setConfig(saved);
    setLocalInput(saved.localOrigin);
    setInstallPathInput(saved.installPath ?? "");
    if (saved.mode === "local") {
      void probeAndMaybeOpenModal(saved);
    }
    return subscribeToBackendTargetChanges(() => {
      const next = getBackendTarget();
      setConfig(next);
      setLocalInput(next.localOrigin);
      setInstallPathInput(next.installPath ?? "");
    });
  }, [probeAndMaybeOpenModal]);

  const selectMode = (mode: BackendTargetMode) => {
    setUrlError(null);
    const saved = setBackendTarget({ mode, localOrigin: localInput });
    setConfig(saved);
    setLocalInput(saved.localOrigin);
    setProbe(null);
    if (mode === "cloud") {
      autoLaunchKeyRef.current = null;
      setAutoLaunchAttempted(false);
      setModalKind(null);
      void verifyCrossBackendSession(saved);
    } else {
      // Allow a fresh auto-launch attempt whenever the user explicitly selects Local Mode
      autoLaunchKeyRef.current = null;
      setAutoLaunchAttempted(false);
      void probeAndMaybeOpenModal(saved);
      void verifyCrossBackendSession(saved);
    }
  };

  const applyLocalUrl = () => {
    const normalized = normalizeBackendOrigin(localInput);
    if (!normalized) {
      setUrlError("请输入有效的 http://127.0.0.1:<端口>、http://localhost:<端口> 或 https:// 地址");
      return;
    }
    setUrlError(null);
    const saved = setBackendTarget({ mode: "local", localOrigin: normalized });
    setConfig(saved);
    setLocalInput(saved.localOrigin);
  };

  const saveManagedInstallPath = (nextPath: string | undefined) => {
    const saved = setBackendTarget({
      mode: config.mode,
      localOrigin: config.localOrigin,
      installPath: normalizeInstallPath(nextPath),
    });
    setConfig(saved);
    setInstallPathInput(saved.installPath ?? "");
  };

  const runProbe = async () => {
    setProbing(true);
    const res = await probeBackendHealth(
      config.mode === "local" ? config.localOrigin : "cloud",
    );
    setProbe(res);
    setProbing(false);
    const refreshed = getBackendTarget();
    setConfig(refreshed);
    setInstallPathInput(refreshed.installPath ?? "");
    if (config.mode === "local" && !res.reachable) {
      setModalKind(refreshed.installPath ? "launch" : "install");
    } else if (config.mode === "local" && res.outdated) {
      setModalKind("update");
    }
  };

  const copyCommand = async (kind: "win" | "remote" | "unix") => {
    const text =
      kind === "win"
        ? ONE_CLICK_WIN
        : kind === "remote"
          ? ONE_CLICK_REMOTE_WIN
          : ONE_CLICK_UNIX;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(kind);
      window.setTimeout(() => setCopiedCmd(null), 2000);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  return (
    <div
      data-testid="backend-target-card"
      className="rounded-xl border border-line bg-bg p-3.5 space-y-3 text-xs"
    >
      {crossBackendAuthWarn && (
        <div
          data-testid="backend-cross-auth-warn"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-2 text-[11px] text-warn"
        >
          <span>当前会话由原后端签发，与所选后端不互通，请重新登录目标后端。</span>
          <a
            href="/login"
            className="rounded border border-warn/50 bg-warn/15 px-2 py-0.5 font-semibold text-warn hover:bg-warn/25"
          >
            前往登录
          </a>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="font-semibold text-ink whitespace-nowrap">后端接入模式（云端 / 本地）</span>
        <span className="font-mono text-[10px] text-ink-mute truncate max-w-full">
          当前：{config.mode === "local" ? config.localOrigin : "云端同源"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="backend-mode-cloud"
          onClick={() => selectMode("cloud")}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
            config.mode === "cloud"
              ? "border-accent bg-accent/15 text-accent font-semibold"
              : "border-line bg-bg-card text-ink-dim hover:text-ink"
          }`}
        >
          <Cloud size={13} /> 云端后端
        </button>
        <button
          type="button"
          data-testid="backend-mode-local"
          onClick={() => selectMode("local")}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
            config.mode === "local"
              ? "border-accent bg-accent/15 text-accent font-semibold"
              : "border-line bg-bg-card text-ink-dim hover:text-ink"
          }`}
        >
          <Laptop size={13} /> 本地后端
        </button>
      </div>

      {config.mode === "local" && (
        <div className="space-y-2 rounded-lg border border-line bg-bg-card p-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              data-testid="backend-local-url-input"
              value={localInput}
              onChange={(e) => setLocalInput(e.target.value)}
              placeholder={DEFAULT_LOCAL_BACKEND_ORIGIN}
              className="min-w-0 flex-1 rounded border border-line bg-bg px-2 py-1 font-mono text-[11px] text-ink"
            />
            <button
              type="button"
              data-testid="backend-local-url-apply"
              onClick={applyLocalUrl}
              className="shrink-0 whitespace-nowrap rounded border border-line px-2.5 py-1 text-[11px] text-ink hover:border-accent"
            >
              保存地址
            </button>
          </div>
          {urlError && <p className="text-[11px] text-err">{urlError}</p>}

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/60">
            <input
              type="text"
              data-testid="backend-install-path-input"
              value={installPathInput}
              onChange={(e) => setInstallPathInput(e.target.value)}
              placeholder="本地安装路径（如 D:\\StarBackend，连接后自动同步）"
              className="min-w-[160px] flex-1 rounded border border-line bg-bg px-2 py-1 font-mono text-[11px] text-ink"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="backend-install-path-save"
                onClick={() => saveManagedInstallPath(installPathInput)}
                className="shrink-0 whitespace-nowrap rounded border border-line px-2.5 py-1 text-[11px] text-ink hover:border-accent"
              >
                保存路径
              </button>
              <button
                type="button"
                data-testid="backend-open-modal-btn"
                onClick={() => setModalKind(config.installPath ? "launch" : "install")}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent hover:bg-accent/20"
              >
                <Play size={10} />
                {config.installPath ? "启动向导" : "安装向导"}
              </button>
            </div>
          </div>

          <details
            open={!compact}
            className="pt-1 border-t border-line/60 group"
          >
            <summary className="cursor-pointer select-none text-[11px] font-medium text-ink-dim hover:text-ink">
              {compact ? "高级：手动安装命令与 Release 包" : "GitHub Release 启动包与一键安装"}
            </summary>
            <div className="space-y-1.5 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-ink">
                  GitHub Release 服务器启动包（含预编译{" "}
                  <code className="rounded bg-bg px-1 py-0.5 font-mono text-[10px]">star-api-rest</code>{" "}
                  与启动脚本）
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={STAR_GITHUB_LATEST_RELEASE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="backend-release-latest-link"
                    className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/20"
                  >
                    下载最新 Release 启动包 <ExternalLink size={10} />
                  </a>
                  <a
                    href={STAR_GITHUB_RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="backend-release-all-link"
                    className="text-[10px] text-ink-dim hover:text-accent underline underline-offset-2"
                  >
                    全部版本
                  </a>
                </div>
              </div>
              <div className="text-[11px] text-ink-dim">
                单命令本地安装（支持交互选择安装硬盘，优先下载 Release 启动包，否则自动源码编译）：
              </div>
              <div className="space-y-1.5">
                <code className="block w-full overflow-x-auto whitespace-nowrap rounded bg-bg px-2 py-1.5 font-mono text-[10px] text-ink-dim">
                  {ONE_CLICK_REMOTE_WIN}
                </code>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="backend-copy-remote-win"
                    onClick={() => void copyCommand("remote")}
                    className="shrink-0 whitespace-nowrap rounded border border-line px-2 py-1 text-[10px] text-ink hover:border-accent flex items-center gap-1"
                  >
                    {copiedCmd === "remote" ? <Check size={10} /> : <Copy size={10} />}
                    Win 一键安装
                  </button>
                  <button
                    type="button"
                    data-testid="backend-copy-win"
                    onClick={() => void copyCommand("win")}
                    className="shrink-0 whitespace-nowrap rounded border border-line px-2 py-1 text-[10px] text-ink hover:border-accent flex items-center gap-1"
                  >
                    {copiedCmd === "win" ? <Check size={10} /> : <Copy size={10} />}
                    本地脚本
                  </button>
                  {!compact && (
                    <button
                      type="button"
                      data-testid="backend-copy-unix"
                      onClick={() => void copyCommand("unix")}
                      className="shrink-0 whitespace-nowrap rounded border border-line px-2 py-1 text-[10px] text-ink hover:border-accent flex items-center gap-1"
                    >
                      {copiedCmd === "unix" ? <Check size={10} /> : <Copy size={10} />}
                      Linux/macOS
                    </button>
                  )}
                </div>
              </div>
            </div>
          </details>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="backend-probe-btn"
          disabled={probing}
          onClick={() => void runProbe()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-card px-2.5 py-1 text-[11px] text-ink hover:border-accent disabled:opacity-50"
        >
          <RefreshCw size={11} className={probing ? "animate-spin" : ""} />
          探测连接
        </button>
        {probe && (
          <span
            aria-live="polite"
            data-testid="backend-probe-result"
            className={`font-mono text-[10px] ${
              probe.reachable ? (probe.outdated ? "text-warn" : "text-ok") : "text-warn"
            }`}
          >
            {probe.reachable
              ? probe.outdated
                ? `▲ 版本过旧 (v${probe.version ?? "?"} < v${EXPECTED_LOCAL_BACKEND_VERSION})`
                : `● 可达 (${probe.status}${probe.version ? ` · v${probe.version}` : ""} · ${probe.latencyMs}ms)`
              : `○ 未连接 (${probe.error ?? `HTTP_${probe.status}`})`}
          </span>
        )}
      </div>

      <LocalBackendModal
        openKind={modalKind}
        localOrigin={config.localOrigin}
        installPath={config.installPath}
        currentVersion={probe?.version}
        expectedVersion={EXPECTED_LOCAL_BACKEND_VERSION}
        autoLaunchAttempted={autoLaunchAttempted}
        isAlreadyConnected={Boolean(probe?.reachable)}
        onClose={() => setModalKind(null)}
        onSwitchToCloud={() => selectMode("cloud")}
        onSaveInstallPath={saveManagedInstallPath}
        onSwitchKind={(kind) => setModalKind(kind)}
        onOutdated={(res) => {
          setProbe(res);
          const refreshed = getBackendTarget();
          setConfig(refreshed);
          setInstallPathInput(refreshed.installPath ?? "");
          setModalKind("update");
        }}
        onConnected={(res) => {
          setProbe(res);
          const refreshed = getBackendTarget();
          setConfig(refreshed);
          setInstallPathInput(refreshed.installPath ?? "");
          autoLaunchKeyRef.current = null;
          setAutoLaunchAttempted(false);
          setModalKind(null);
        }}
      />
    </div>
  );
}
