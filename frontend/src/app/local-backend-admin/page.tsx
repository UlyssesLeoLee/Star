"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  Activity,
  CheckCircle2,
  Database,
  FileTerminal,
  KeyRound,
  Play,
  RefreshCw,
  RotateCw,
  Server,
  Settings2,
  ShieldAlert,
  Square,
  ScrollText,
  PlugZap,
} from "lucide-react";
import { PageHeader, Stat } from "@/components/PageHeader";
import { getBackendTarget, setBackendTarget } from "@/lib/backendTarget";

type HealthState = "healthy" | "degraded" | "unhealthy" | "unknown";
type AdminTab = "health" | "servers" | "config" | "audit";

interface DependencyCheck {
  key: string;
  label: string;
  status: HealthState;
  target: string | null;
  latencyMs: number | null;
  httpStatus?: number | null;
  error: string | null;
  optional?: boolean;
}

interface AdminAuditEntry {
  id: string;
  timestamp: string;
  action: string;
  result: "ok" | "error";
  detail: string;
}

interface AdminSnapshot {
  overallStatus: HealthState;
  checkedAt: string;
  installRoot: string;
  origin: string;
  bindHost: string;
  port: number;
  binary: {
    path: string;
    exists: boolean;
    sizeBytes: number | null;
    updatedAt: string | null;
  };
  process: {
    managedRunning: boolean;
    pid: number | null;
    startedAt: string | null;
    lastExitCode: number | null;
  };
  dependencies: DependencyCheck[];
  config: {
    installRoot: string;
    bindAddr: string;
    databaseMasked: string | null;
    databaseHostPort: string | null;
    hasDatabaseUrl: boolean;
    hasGoogleClientId: boolean;
    hasJwtKeys: boolean;
  };
  logs: string[];
  auditLogs: AdminAuditEntry[];
}

const STATUS_META: Record<HealthState, { label: string; cls: string }> = {
  healthy: { label: "健康", cls: "border-ok/40 bg-ok/10 text-ok" },
  degraded: { label: "降级", cls: "border-warn/40 bg-warn/10 text-warn" },
  unhealthy: { label: "异常", cls: "border-err/40 bg-err/10 text-err" },
  unknown: { label: "未知", cls: "border-line bg-bg-soft text-ink-mute" },
};

function formatBytes(bytes: number | null): string {
  if (!bytes) return "—";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function LocalBackendAdminPage() {
  const [tab, setTab] = useState<AdminTab>("health");
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<"cloud" | "local">(() => getBackendTarget().mode);

  // 配置中心表单状态
  const [databaseUrlInput, setDatabaseUrlInput] = useState("");
  const [bindAddrInput, setBindAddrInput] = useState("");
  const [googleClientIdInput, setGoogleClientIdInput] = useState("");

  const fetchSnapshot = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/local-backend-admin", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message || `HTTP ${res.status}`);
        return;
      }
      setSnapshot(data as AdminSnapshot);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSnapshot(false);
  }, [fetchSnapshot]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      void fetchSnapshot(true);
    }, 5_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, fetchSnapshot]);

  const runAction = async (
    action: "start" | "stop" | "restart" | "update-config",
    extra?: Record<string, string>,
  ) => {
    setActionBusy(action);
    try {
      const res = await fetch("/api/local-backend-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (data?.snapshot) {
        setSnapshot(data.snapshot as AdminSnapshot);
      }
      if (!res.ok || data?.ok === false) {
        toast.error(data?.message || "操作失败");
      } else {
        toast.success(data?.message || "操作成功");
        if (action === "update-config") {
          setDatabaseUrlInput("");
          setBindAddrInput("");
          setGoogleClientIdInput("");
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setActionBusy(null);
    }
  };

  const activateLocalBackendMode = () => {
    const saved = setBackendTarget({
      mode: "local",
      localOrigin: snapshot?.origin || "http://127.0.0.1:8081",
      installPath: snapshot?.installRoot,
    });
    setTargetMode(saved.mode);
    toast.success(`前端已切换至本地后端模式 (${saved.localOrigin})`);
  };

  const apiDep = snapshot?.dependencies.find((d) => d.key === "backendApi");
  const pgDep = snapshot?.dependencies.find((d) => d.key === "postgres");
  const jwtDep = snapshot?.dependencies.find((d) => d.key === "jwtKeys");
  const overallMeta = STATUS_META[snapshot?.overallStatus ?? "unknown"];

  return (
    <div className="max-w-7xl mx-auto" data-testid="local-backend-admin-page">
      <PageHeader
        title="本地后端管理后台"
        subtitle="参考 ROPE_CS GM Control Plane 架构：实时依赖健康矩阵、star-api-rest 启停与日志、配置中心（脱敏）及操作审计。"
        icon={<Server className="text-accent" size={20} />}
        track="OPS"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="lba-activate-local-mode"
              onClick={activateLocalBackendMode}
              className="btn-primary text-xs inline-flex items-center gap-1.5"
            >
              <PlugZap size={13} />
              {targetMode === "local" ? "当前：本地后端模式" : "切换至本地后端模式"}
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink-dim cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="accent-accent"
              />
              5s 自动刷新
            </label>
            <button
              type="button"
              data-testid="lba-refresh-btn"
              onClick={() => void fetchSnapshot(false)}
              disabled={loading}
              className="btn text-xs inline-flex items-center gap-1.5"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              刷新
            </button>
          </div>
        }
      />

      {error && (
        <div className="card mb-4 border-err/50 bg-err/10 text-err text-xs flex items-center gap-2">
          <ShieldAlert size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* 顶部核心状态概览 (ROPE_CS SummaryGrid 模式) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat
          label="综合健康态"
          value={overallMeta.label}
          hint={snapshot ? `检查于 ${new Date(snapshot.checkedAt).toLocaleTimeString()}` : "加载中..."}
          tone={snapshot?.overallStatus === "healthy" ? "ok" : snapshot?.overallStatus === "degraded" ? "warn" : "err"}
          icon={Activity}
        />
        <Stat
          label="Backend API"
          value={apiDep?.status === "healthy" ? "在线" : "离线"}
          hint={apiDep?.latencyMs !== null && apiDep?.latencyMs !== undefined ? `${snapshot?.origin} · ${apiDep.latencyMs}ms` : snapshot?.origin}
          tone={apiDep?.status === "healthy" ? "ok" : "err"}
          icon={Server}
        />
        <Stat
          label="PostgreSQL"
          value={pgDep?.status === "healthy" ? "已连通" : "不可达"}
          hint={pgDep?.target ? `${pgDep.target}${pgDep.latencyMs ? ` · ${pgDep.latencyMs}ms` : ""}` : "未配置 DATABASE_URL"}
          tone={pgDep?.status === "healthy" ? "ok" : "err"}
          icon={Database}
        />
        <Stat
          label="JWT / 鉴权密钥"
          value={jwtDep?.status === "healthy" ? "就绪" : "待生成"}
          hint={snapshot?.config.hasGoogleClientId ? "Google OAuth 已配置" : "Google OAuth 可选未配"}
          tone={jwtDep?.status === "healthy" ? "ok" : "warn"}
          icon={KeyRound}
        />
      </div>

      {/* 4 分区 Tabs (对齐 ROPE_CS GM 后台: 系统健康 / 服务控制 / 配置中心 / 操作审计) */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-2 mb-5">
        {(
          [
            { id: "health", label: "系统健康", icon: Activity },
            { id: "servers", label: "服务与进程控制", icon: FileTerminal },
            { id: "config", label: "配置中心", icon: Settings2 },
            { id: "audit", label: `操作审计 (${snapshot?.auditLogs.length ?? 0})`, icon: ScrollText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`lba-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-bg-card text-ink-dim hover:text-ink"
              }`}
            >
              <Icon size={13} />
              {item.label}
            </button>
          );
        })}
        <Link
          href="/local-runtime"
          className="ml-auto text-xs text-ink-dim hover:text-accent transition-colors"
        >
          返回 Local Runtime →
        </Link>
      </div>

      {/* TAB 1: 系统健康矩阵 */}
      {tab === "health" && (
        <div className="space-y-4" data-testid="lba-panel-health">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(snapshot?.dependencies ?? []).map((dep) => {
              const meta = STATUS_META[dep.status];
              return (
                <div key={dep.key} className="card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-ink flex items-center gap-2">
                      {dep.status === "healthy" ? (
                        <CheckCircle2 size={15} className="text-ok" />
                      ) : (
                        <ShieldAlert size={15} className={dep.status === "degraded" ? "text-warn" : "text-err"} />
                      )}
                      {dep.label}
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-mono ${meta.cls}`}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-ink-dim break-all">
                    目标：{dep.target ?? "—"}
                    {dep.latencyMs !== null ? ` · 延迟 ${dep.latencyMs}ms` : ""}
                    {dep.httpStatus ? ` · HTTP ${dep.httpStatus}` : ""}
                  </div>
                  {dep.error && (
                    <div className="rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-1.5 text-xs text-warn">
                      诊断：{dep.error}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {pgDep && pgDep.status !== "healthy" && (
            <div className="card border-warn/40 bg-warn/10 text-xs text-ink space-y-1.5">
              <div className="font-semibold text-warn">PostgreSQL 未就绪 — 本地后端启动前置条件</div>
              <p className="text-ink-dim">
                当前 `D:\StarBackend\.env.local` 指向 <span className="font-mono text-ink">{pgDep.target ?? "未配置"}</span>，但该端口暂无监听。请启动对应 PostgreSQL 服务，或在「配置中心」更新 `DATABASE_URL` 后点击「启动」。
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 服务与进程控制 + 实时日志 */}
      {tab === "servers" && (
        <div className="space-y-4" data-testid="lba-panel-servers">
          <div className="card flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-ink">star-api-rest 本地服务端</span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-mono ${STATUS_META[apiDep?.status ?? "unknown"].cls}`}>
                  {apiDep?.status === "healthy" ? "运行中" : snapshot?.process.managedRunning ? "启动中" : "已停止"}
                </span>
              </div>
              <div className="text-xs font-mono text-ink-dim break-all">
                二进制：{snapshot?.binary.path ?? "—"} ({snapshot?.binary.exists ? formatBytes(snapshot.binary.sizeBytes) : "缺失"})
              </div>
              <div className="text-xs font-mono text-ink-mute">
                安装目录：{snapshot?.installRoot ?? "—"} · PID：{snapshot?.process.pid ?? "—"}
                {snapshot?.process.lastExitCode !== null && snapshot?.process.lastExitCode !== undefined
                  ? ` · 上次退出码 ${snapshot.process.lastExitCode}`
                  : ""}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="lba-btn-start"
                disabled={actionBusy !== null}
                onClick={() => void runAction("start")}
                className="btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <Play size={13} />
                {actionBusy === "start" ? "启动中..." : "启动"}
              </button>
              <button
                type="button"
                data-testid="lba-btn-restart"
                disabled={actionBusy !== null}
                onClick={() => void runAction("restart")}
                className="btn text-xs inline-flex items-center gap-1.5"
              >
                <RotateCw size={13} className={actionBusy === "restart" ? "animate-spin" : ""} />
                重启
              </button>
              <button
                type="button"
                data-testid="lba-btn-stop"
                disabled={actionBusy !== null}
                onClick={() => void runAction("stop")}
                className="rounded-lg border border-err/40 bg-err/10 px-3 py-1.5 text-xs font-medium text-err hover:bg-err/20 inline-flex items-center gap-1.5"
              >
                <Square size={12} />
                停机
              </button>
            </div>
          </div>

          <div className="card space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-dim font-mono">
                实时进程日志（最近 {snapshot?.logs.length ?? 0} 行）
              </span>
            </div>
            <pre className="max-h-80 overflow-y-auto rounded-lg border border-line bg-bg-soft/70 p-3 text-[11px] font-mono text-ink-dim whitespace-pre-wrap">
              {snapshot?.logs && snapshot.logs.length > 0
                ? snapshot.logs.join("\n")
                : "暂无托管进程输出。点击上方「启动」运行 star-api-rest 后将在此实时展示日志。"}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 3: 配置中心 (脱敏读 + 安全写入 .env.local) */}
      {tab === "config" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="lba-panel-config">
          <div className="card space-y-3">
            <h3 className="text-sm font-semibold text-ink">当前生效配置（敏感字段已脱敏）</h3>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2 border-b border-line/60 pb-1.5">
                <dt className="text-ink-mute">安装根目录</dt>
                <dd className="font-mono text-ink">{snapshot?.config.installRoot ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-line/60 pb-1.5">
                <dt className="text-ink-mute">监听地址</dt>
                <dd className="font-mono text-ink">{snapshot?.config.bindAddr ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-line/60 pb-1.5">
                <dt className="text-ink-mute">DATABASE_URL</dt>
                <dd className="font-mono text-ink break-all">{snapshot?.config.databaseMasked ?? "未配置"}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-line/60 pb-1.5">
                <dt className="text-ink-mute">JWT 密钥对</dt>
                <dd className="font-mono text-ink">{snapshot?.config.hasJwtKeys ? "已就绪 (.star-local/jwt)" : "缺失"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-mute">Google Client ID</dt>
                <dd className="font-mono text-ink">{snapshot?.config.hasGoogleClientId ? "已配置" : "未配置"}</dd>
              </div>
            </dl>
          </div>

          <form
            className="card space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void runAction("update-config", {
                ...(databaseUrlInput.trim() ? { databaseUrl: databaseUrlInput.trim() } : {}),
                ...(bindAddrInput.trim() ? { bindAddr: bindAddrInput.trim() } : {}),
                ...(googleClientIdInput.trim() ? { googleClientId: googleClientIdInput.trim() } : {}),
              });
            }}
          >
            <h3 className="text-sm font-semibold text-ink">更新本地后端配置（写入 .env.local）</h3>
            <div className="space-y-1">
              <label className="block text-xs text-ink-dim">PostgreSQL DATABASE_URL（留空则保持不变）</label>
              <input
                type="password"
                value={databaseUrlInput}
                onChange={(e) => setDatabaseUrlInput(e.target.value)}
                placeholder="postgres://user:pass@127.0.0.1:5432/star"
                className="w-full rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs font-mono text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-ink-dim">监听地址（仅允许回环地址）</label>
              <input
                type="text"
                value={bindAddrInput}
                onChange={(e) => setBindAddrInput(e.target.value)}
                placeholder="127.0.0.1:8081"
                className="w-full rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs font-mono text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-ink-dim">GOOGLE_CLIENT_ID（可选）</label>
              <input
                type="text"
                value={googleClientIdInput}
                onChange={(e) => setGoogleClientIdInput(e.target.value)}
                placeholder="xxx.apps.googleusercontent.com"
                className="w-full rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs font-mono text-ink"
              />
            </div>
            <button
              type="submit"
              data-testid="lba-save-config"
              disabled={actionBusy !== null}
              className="btn-primary text-xs"
            >
              {actionBusy === "update-config" ? "保存中..." : "保存配置并刷新探测"}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: 操作审计 */}
      {tab === "audit" && (
        <div className="card" data-testid="lba-panel-audit">
          <h3 className="text-sm font-semibold text-ink mb-3">操作审计日志（最近 50 条）</h3>
          {!snapshot?.auditLogs.length ? (
            <div className="text-xs text-ink-mute py-6 text-center">暂无管理操作记录</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>动作</th>
                  <th>结果</th>
                  <th>详情</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.auditLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="font-mono text-xs text-ink-mute">{new Date(a.timestamp).toLocaleTimeString()}</td>
                    <td className="font-mono text-xs text-ink">{a.action}</td>
                    <td>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-mono ${a.result === "ok" ? "border-ok/40 text-ok bg-ok/10" : "border-err/40 text-err bg-err/10"}`}>
                        {a.result}
                      </span>
                    </td>
                    <td className="text-xs text-ink-dim">{a.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
