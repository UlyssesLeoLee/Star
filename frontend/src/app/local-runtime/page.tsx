"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Heart,
  Link2,
  MapPin,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Trash2,
  Wifi,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatusPill } from "@/components/StatusPill";
import { AgentWorkspaceNav } from "@/components/agent-view/AgentWorkspaceNav";
import { ComputerUsePanel } from "@/components/runtime/ComputerUsePanel";
import { GithubBridgePanel } from "@/components/runtime/GithubBridgePanel";
import { useStore } from "@/lib/store";
import { useTranslation } from "@/lib/i18n";
import {
  probeBackendHealth,
  triggerLocalBackendProtocol,
} from "@/lib/backendTarget";
import {
  LOCAL_AGENT_PROTOCOL_LABELS,
  MAINSTREAM_LOCAL_AGENTS,
  useLocalRuntimeAgentStore,
  type LocalAgentProtocol,
  type LocalAgentStatus,
} from "@/lib/runtime/localRuntimeAgentStore";

type RuntimeTab = "overview" | "discover" | "custom" | "computer-use" | "bridge";

const TABS: readonly { id: RuntimeTab; label: string; icon: typeof Server }[] = [
  { id: "overview", label: "概览与控制", icon: Settings2 },
  { id: "discover", label: "自动识别", icon: Search },
  { id: "custom", label: "自定义 Agent", icon: Plus },
  { id: "computer-use", label: "Computer Use", icon: Monitor },
  { id: "bridge", label: "桥接与日志", icon: ScrollText },
];

function StatusBadge({ status }: { status: LocalAgentStatus }) {
  const styles: Record<LocalAgentStatus, string> = {
    connected: "border-ok/30 bg-ok/10 text-ok",
    detected: "border-accent/30 bg-accent/10 text-accent",
    not_found: "border-line bg-bg-soft text-ink-mute",
    error: "border-err/30 bg-err/10 text-err",
    unknown: "border-line bg-bg-soft text-ink-dim",
  };
  const labels: Record<LocalAgentStatus, string> = {
    connected: "已连接",
    detected: "已发现",
    not_found: "未检测到",
    error: "异常",
    unknown: "待扫描",
  };
  return (
    <span className={clsx("inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold", styles[status])}>
      {labels[status]}
    </span>
  );
}

export default function LocalRuntimePage() {
  const { t } = useTranslation();
  const hostRuntimes = useStore((s) => s.localRuntimes);

  const config = useLocalRuntimeAgentStore((s) => s.config);
  const discovered = useLocalRuntimeAgentStore((s) => s.discovered);
  const customAgents = useLocalRuntimeAgentStore((s) => s.customAgents);
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);
  const defaultBridgedAgentId = useLocalRuntimeAgentStore((s) => s.defaultBridgedAgentId);
  const logs = useLocalRuntimeAgentStore((s) => s.logs);
  const updateConfig = useLocalRuntimeAgentStore((s) => s.updateConfig);
  const setDefaultBridgedAgent = useLocalRuntimeAgentStore((s) => s.setDefaultBridgedAgent);
  const setDiscoveredState = useLocalRuntimeAgentStore((s) => s.setDiscoveredState);
  const toggleBuiltinBridge = useLocalRuntimeAgentStore((s) => s.toggleBuiltinBridge);
  const addCustomAgent = useLocalRuntimeAgentStore((s) => s.addCustomAgent);
  const updateCustomAgent = useLocalRuntimeAgentStore((s) => s.updateCustomAgent);
  const removeCustomAgent = useLocalRuntimeAgentStore((s) => s.removeCustomAgent);
  const addCustomBot = useLocalRuntimeAgentStore((s) => s.addCustomBot);
  const appendLog = useLocalRuntimeAgentStore((s) => s.appendLog);
  const clearLogs = useLocalRuntimeAgentStore((s) => s.clearLogs);

  const [tab, setTab] = useState<RuntimeTab>("overview");
  const [now, setNow] = useState(0);

  // Local backend probe & lifecycle
  const [probeState, setProbeState] = useState<{
    status: "idle" | "checking" | "online" | "offline" | "restarting";
    latencyMs?: number;
    version?: string;
    message?: string;
  }>({ status: "idle" });

  // Draft config form
  const [draftConfig, setDraftConfig] = useState(config);
  const [configSavedNotice, setConfigSavedNotice] = useState<string | null>(null);

  // Scanning state
  const [scanning, setScanning] = useState(false);

  // Custom agent form
  const [customForm, setCustomForm] = useState({
    name: "",
    protocol: "stdio" as LocalAgentProtocol,
    commandOrUrl: "",
    args: "",
    modelId: "",
  });
  const [customFormError, setCustomFormError] = useState<string | null>(null);

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const runProbe = async (silent = false) => {
    if (!silent) {
      setProbeState((p) => ({ ...p, status: "checking" }));
    }
    const result = await probeBackendHealth(config.endpointUrl);
    if (result.reachable) {
      setProbeState({
        status: "online",
        latencyMs: result.latencyMs,
        version: result.version,
        message: `在线 (${result.status} · ${result.latencyMs}ms)`,
      });
      if (!silent) {
        appendLog("info", "probe", `本地 Runtime 在线: ${config.endpointUrl} (${result.latencyMs}ms)`);
      }
    } else {
      setProbeState({
        status: "offline",
        latencyMs: result.latencyMs,
        message: result.error || "无法连接本地 Runtime",
      });
      if (!silent) {
        appendLog("warn", "probe", `本地 Runtime 不可达: ${result.error || "offline"}`);
      }
    }
  };

  useEffect(() => {
    void runProbe(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRestartRuntime = async () => {
    setProbeState({ status: "restarting", message: "正在触发重启…" });
    appendLog("info", "lifecycle", "请求重启本地 Runtime");
    try {
      const res = await fetch(`${config.endpointUrl.replace(/\/+$/, "")}/api/v1/runtime/restart`, {
        method: "POST",
      });
      if (res.ok) {
        appendLog("info", "lifecycle", "重启指令已接收，正在等待健康检查恢复");
      } else {
        triggerLocalBackendProtocol("start");
        appendLog("warn", "lifecycle", `REST 重启返回 ${res.status}，已尝试通过本地协议重新拉起`);
      }
    } catch {
      triggerLocalBackendProtocol("start");
      appendLog("warn", "lifecycle", "无法直连重启端点，已触发 star-local://start 拉起本地后端");
    }
    window.setTimeout(() => {
      void runProbe(false);
    }, 1500);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateConfig(draftConfig);
    setConfigSavedNotice("已保存并应用 Runtime 配置");
    window.setTimeout(() => setConfigSavedNotice(null), 2500);
  };

  const handleScanLocalAgents = async () => {
    setScanning(true);
    appendLog("info", "discover", "开始扫描本地主流 Agent…");
    const checkedAt = new Date().toLocaleTimeString();
    try {
      const res = await fetch(`${config.endpointUrl.replace(/\/+$/, "")}/api/v1/runtime/agents`, {
        method: "GET",
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          agents?: Array<{ id?: string; command?: string; status?: LocalAgentStatus; version?: string; path?: string }>;
        } | null;
        const foundList = data?.agents ?? [];
        for (const spec of MAINSTREAM_LOCAL_AGENTS) {
          const hit = foundList.find((a) => a.id === spec.id || a.command === spec.command);
          if (hit) {
            setDiscoveredState(spec.id, {
              status: hit.status ?? "detected",
              version: hit.version,
              path: hit.path,
              lastCheckedAt: checkedAt,
              bridged: config.autoBridgeDetected ? true : (discovered[spec.id]?.bridged ?? false),
            });
          } else {
            setDiscoveredState(spec.id, {
              status: "not_found",
              lastCheckedAt: checkedAt,
            });
          }
        }
        appendLog("info", "discover", `扫描完成：检测到 ${foundList.length} 个本地 Agent`);
      } else {
        for (const spec of MAINSTREAM_LOCAL_AGENTS) {
          setDiscoveredState(spec.id, { status: "unknown", lastCheckedAt: checkedAt });
        }
        appendLog(
          "warn",
          "discover",
          `本地后端未提供 /api/v1/runtime/agents (${res.status})，请在「自定义 Agent」中手动登记`,
        );
      }
    } catch {
      appendLog("warn", "discover", "本地 Runtime 离线，无法自动扫描；可先拉起本地后端或手动登记自定义 Agent");
    } finally {
      setScanning(false);
    }
  };

  const handleAddCustomAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customForm.name.trim() || !customForm.commandOrUrl.trim()) {
      setCustomFormError("请填写 Agent 名称以及可执行命令或 Endpoint URL。");
      return;
    }
    setCustomFormError(null);
    addCustomAgent({
      name: customForm.name,
      protocol: customForm.protocol,
      commandOrUrl: customForm.commandOrUrl,
      args: customForm.args,
      modelId: customForm.modelId,
      bridged: true,
    });
    setCustomForm({
      name: "",
      protocol: "stdio",
      commandOrUrl: "",
      args: "",
      modelId: "",
    });
  };

  const handleProbeCustomAgent = async (agentId: string, protocol: LocalAgentProtocol, target: string) => {
    const checkedAt = new Date().toLocaleTimeString();
    if (protocol === "http_openai" && /^https?:\/\//i.test(target)) {
      const result = await probeBackendHealth(target);
      updateCustomAgent(agentId, {
        status: result.reachable ? "connected" : "error",
        lastCheckedAt: checkedAt,
        lastError: result.reachable ? undefined : result.error,
      });
      appendLog(
        result.reachable ? "info" : "warn",
        "custom-agent",
        `探测 ${target}: ${result.reachable ? `成功 (${result.latencyMs}ms)` : result.error}`,
      );
      return;
    }
    updateCustomAgent(agentId, {
      status: "detected",
      lastCheckedAt: checkedAt,
      lastError: undefined,
    });
    appendLog("info", "custom-agent", `已登记本地命令型 Agent (${target})，实际拉起由本地 Runtime 执行`);
  };

  const bridgedBuiltins = MAINSTREAM_LOCAL_AGENTS.filter((a) => discovered[a.id]?.bridged);
  const bridgedCustom = customAgents.filter((a) => a.bridged);
  const totalBridged = bridgedBuiltins.length + bridgedCustom.length;

  return (
    <div className="max-w-7xl space-y-4">
      <PageHeader
        title={t.pageTitles["/local-runtime"]?.title ?? "本地 Runtime"}
        subtitle="管理本机打开的所有 Agent，桥接到 STAR 作为 AI 执行与对话能力（参考 Orca / Multica）。"
        icon={<Server className="text-accent" size={20} />}
        track="E"
        count={totalBridged}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <AgentWorkspaceNav />
            <Link
              href="/local-backend-admin"
              data-testid="open-local-backend-admin"
              className="btn-primary text-xs"
            >
              本地后端管理后台 →
            </Link>
          </div>
        }
      />

      {/* 顶部简洁状态栏 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-line bg-bg-card p-3">
          <div className="text-[10px] text-ink-mute">Runtime 状态</div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-bold">
            <span
              className={clsx(
                "size-2 rounded-full",
                probeState.status === "online"
                  ? "bg-ok"
                  : probeState.status === "checking" || probeState.status === "restarting"
                    ? "bg-warn animate-pulse"
                    : "bg-err",
              )}
            />
            <span>
              {probeState.status === "online"
                ? "在线"
                : probeState.status === "restarting"
                  ? "重启中…"
                  : probeState.status === "checking"
                    ? "探测中…"
                    : "离线"}
            </span>
          </div>
          <div className="mt-0.5 text-[10px] font-mono text-ink-mute truncate">
            {probeState.message ?? config.endpointUrl}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-bg-card p-3">
          <div className="text-[10px] text-ink-mute">已桥接 Agent</div>
          <div className="mt-1 text-lg font-bold font-mono">{totalBridged}</div>
          <div className="text-[10px] text-ink-mute">
            主流 {bridgedBuiltins.length} · 自定义 {bridgedCustom.length}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-bg-card p-3">
          <div className="text-[10px] text-ink-mute">默认桥接目标</div>
          <div className="mt-1 text-sm font-bold truncate">
            {defaultBridgedAgentId ?? "未指定"}
          </div>
          <div className="text-[10px] text-ink-mute">用于 STAR 任务与聊天路由</div>
        </div>
        <div className="rounded-xl border border-line bg-bg-card p-3 flex flex-col justify-between">
          <div className="text-[10px] text-ink-mute">快捷操作</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="runtime-probe-btn"
              onClick={() => void runProbe(false)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-bg-soft px-2 py-1 text-[11px] hover:border-accent active:scale-[0.97]"
            >
              <Wifi size={11} /> 探测
            </button>
            <button
              type="button"
              data-testid="runtime-restart-btn"
              onClick={() => void handleRestartRuntime()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-bg-soft px-2 py-1 text-[11px] hover:border-accent active:scale-[0.97]"
            >
              <RotateCcw size={11} /> 重启
            </button>
            <button
              type="button"
              data-testid="runtime-launch-btn"
              onClick={() => {
                triggerLocalBackendProtocol("start");
                appendLog("info", "lifecycle", "已发送 star-local://start 拉起指令");
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-accent px-2 py-1 text-[11px] font-semibold text-[#111827] hover:bg-accent-soft active:scale-[0.97]"
            >
              <Play size={11} /> 拉起
            </button>
          </div>
        </div>
      </div>

      {/* 选项卡导航 */}
      <div
        role="tablist"
        aria-label="Local Runtime 管理选项卡"
        data-testid="runtime-tabs"
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-line bg-bg-soft p-1 text-xs"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`runtime-tab-${id}`}
              onClick={() => setTab(id)}
              className={clsx(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all active:scale-[0.97]",
                active
                  ? "bg-accent text-[#111827] font-bold shadow-sm"
                  : "text-ink-dim hover:bg-bg-card hover:text-ink",
              )}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: 概览与控制 */}
      {tab === "overview" && (
        <div className="space-y-4" data-testid="runtime-panel-overview">
          <form onSubmit={handleSaveConfig} className="rounded-xl border border-line bg-bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Settings2 size={14} className="text-accent" />
                Runtime 配置
              </h2>
              {configSavedNotice && (
                <span className="text-[11px] text-ok font-semibold">{configSavedNotice}</span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">本地 Runtime 地址</span>
                <input
                  type="text"
                  data-testid="runtime-endpoint-input"
                  value={draftConfig.endpointUrl}
                  onChange={(e) => setDraftConfig((c) => ({ ...c, endpointUrl: e.target.value }))}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">本地后端安装目录</span>
                <input
                  type="text"
                  data-testid="runtime-install-root-input"
                  value={draftConfig.installRoot}
                  onChange={(e) => setDraftConfig((c) => ({ ...c, installRoot: e.target.value }))}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">工作区挂载根目录 (mount_root)</span>
                <input
                  type="text"
                  value={draftConfig.mountRoot}
                  onChange={(e) => setDraftConfig((c) => ({ ...c, mountRoot: e.target.value }))}
                  placeholder="留空则由本地后端自动解析"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">心跳检测间隔（秒）</span>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={draftConfig.heartbeatIntervalSec}
                  onChange={(e) =>
                    setDraftConfig((c) => ({
                      ...c,
                      heartbeatIntervalSec: Math.max(5, Number(e.target.value) || 15),
                    }))
                  }
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.autoLaunchOnLogin}
                  onChange={(e) =>
                    setDraftConfig((c) => ({ ...c, autoLaunchOnLogin: e.target.checked }))
                  }
                  className="rounded border-line text-accent focus:ring-accent"
                />
                登录本地模式时自动拉起 Runtime
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.autoBridgeDetected}
                  onChange={(e) =>
                    setDraftConfig((c) => ({ ...c, autoBridgeDetected: e.target.checked }))
                  }
                  className="rounded border-line text-accent focus:ring-accent"
                />
                自动桥接扫描到的主流 Agent
              </label>
              <button
                type="submit"
                data-testid="runtime-save-config-btn"
                className="ml-auto cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft active:scale-[0.97]"
              >
                保存配置
              </button>
            </div>
          </form>

          {/* 已注册宿主执行器节点 */}
          {hostRuntimes.length > 0 && (
            <div className="card overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Hostname</th>
                    <th>Status</th>
                    <th>Bound user</th>
                    <th><MapPin size={10} className="inline" /> Mount root</th>
                    <th><Heart size={10} className="inline" /> Heartbeat</th>
                    <th><AlertTriangle size={10} className="inline" /> Violations</th>
                  </tr>
                </thead>
                <tbody>
                  {hostRuntimes.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono text-xs">{r.id}</td>
                      <td className="font-medium">{r.hostname}</td>
                      <td><StatusPill value={r.status} /></td>
                      <td className="font-mono text-xs">{r.bound_user_id}</td>
                      <td className="font-mono text-xs text-ink-dim">{r.mount_root}</td>
                      <td className="text-xs">
                        <span className={now > 0 && now - new Date(r.last_heartbeat_at).getTime() > 60_000 ? "text-warn" : "text-ok"}>
                          {new Date(r.last_heartbeat_at).toLocaleTimeString()}
                        </span>
                      </td>
                      <td>
                        {r.policy_violations > 0 ? (
                          <span className="text-err font-mono text-xs">{r.policy_violations}</span>
                        ) : (
                          <span className="text-ok font-mono text-xs">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="rounded-xl border border-line bg-bg-soft/40 p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-ink-mute mb-2 flex items-center gap-1.5">
              <ShieldCheck size={12} className="text-accent" />
              三重绑定安全校验 (INV-LR-01~05)
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-xs text-ink-dim">
              <li>✓ <span className="font-mono">device_id</span> 与设备指纹绑定</li>
              <li>✓ <span className="font-mono">tenant_id</span> 与登录用户租户一致</li>
              <li>✓ <span className="font-mono">user_id</span> 与当前会话一致</li>
              <li>✓ <span className="font-mono">mount_root</span> 位于 policy.allowlist 内</li>
            </ul>
          </div>
        </div>
      )}

      {/* Tab 2: 主流 Agent 自动识别 */}
      {tab === "discover" && (
        <div className="space-y-3" data-testid="runtime-panel-discover">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-card px-4 py-3">
            <div className="text-xs text-ink-dim">
              支持自动识别 Claude Code、Codex、Gemini、Qwen Code、Cursor、Windsurf、Cline、Aider、OpenCode、Copilot CLI 等主流本地 Agent。
            </div>
            <button
              type="button"
              disabled={scanning}
              data-testid="runtime-scan-btn"
              onClick={() => void handleScanLocalAgents()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50 active:scale-[0.97]"
            >
              <RefreshCw size={12} className={clsx(scanning && "animate-spin")} />
              {scanning ? "扫描中…" : "扫描本地 Agent"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {MAINSTREAM_LOCAL_AGENTS.map((agent) => {
              const state = discovered[agent.id] ?? { status: "unknown" as const, bridged: false };
              const isDefault = defaultBridgedAgentId === agent.id;
              return (
                <div
                  key={agent.id}
                  data-testid={`runtime-agent-${agent.id}`}
                  className="rounded-xl border border-line bg-bg-card p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Bot size={13} className="text-accent shrink-0" />
                        <span className="text-xs font-bold text-ink">{agent.name}</span>
                        <span className="rounded bg-bg-soft px-1.5 py-0.5 text-[10px] font-mono text-ink-mute">
                          {LOCAL_AGENT_PROTOCOL_LABELS[agent.protocol]}
                        </span>
                        <StatusBadge status={state.status} />
                      </div>
                      <div className="mt-1 text-[10px] text-ink-mute">{agent.description}</div>
                      <div className="mt-1 text-[10px] font-mono text-ink-dim">
                        cmd: {agent.command}
                        {state.version ? ` · v${state.version}` : ""}
                        {state.lastCheckedAt ? ` · ${state.lastCheckedAt}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/50">
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={state.bridged}
                        onChange={() => toggleBuiltinBridge(agent.id)}
                        data-testid={`runtime-bridge-toggle-${agent.id}`}
                        className="rounded border-line text-accent focus:ring-accent"
                      />
                      桥接到 STAR
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`runtime-create-bot-${agent.id}`}
                        onClick={() => {
                          if (!state.bridged) toggleBuiltinBridge(agent.id);
                          addCustomBot({
                            name: `${agent.name} Bot`,
                            role: "本地执行 Bot",
                            agentId: agent.id,
                            agentName: agent.name,
                            protocol: agent.protocol,
                            commandOrUrl: state.path || agent.command,
                          });
                        }}
                        className="cursor-pointer rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/20"
                      >
                        + 创建 Bot
                      </button>
                      <button
                        type="button"
                        disabled={!state.bridged}
                        onClick={() => setDefaultBridgedAgent(isDefault ? null : agent.id)}
                        className={clsx(
                          "cursor-pointer rounded px-2 py-0.5 text-[10px] border transition-colors disabled:opacity-40",
                          isDefault
                            ? "border-accent bg-accent/15 text-accent font-semibold"
                            : "border-line text-ink-dim hover:text-ink",
                        )}
                      >
                        {isDefault ? "默认桥接中" : "设为默认"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: 自定义 Agent */}
      {tab === "custom" && (
        <div className="space-y-4" data-testid="runtime-panel-custom">
          <form onSubmit={handleAddCustomAgent} className="rounded-xl border border-line bg-bg-card p-4 space-y-3">
            <h2 className="text-sm font-bold">登记自定义本地 Agent</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">显示名称 *</span>
                <input
                  type="text"
                  data-testid="custom-agent-name"
                  value={customForm.name}
                  onChange={(e) => setCustomForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="如 Ollama Qwen3 / 自研 Agent"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 focus:border-accent focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">接入协议</span>
                <select
                  data-testid="custom-agent-protocol"
                  value={customForm.protocol}
                  onChange={(e) =>
                    setCustomForm((f) => ({ ...f, protocol: e.target.value as LocalAgentProtocol }))
                  }
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 focus:border-accent focus:outline-none"
                >
                  {(Object.keys(LOCAL_AGENT_PROTOCOL_LABELS) as LocalAgentProtocol[]).map((p) => (
                    <option key={p} value={p}>{LOCAL_AGENT_PROTOCOL_LABELS[p]}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">可执行命令或 Endpoint URL *</span>
                <input
                  type="text"
                  data-testid="custom-agent-target"
                  value={customForm.commandOrUrl}
                  onChange={(e) => setCustomForm((f) => ({ ...f, commandOrUrl: e.target.value }))}
                  placeholder="如 ollama run qwen3 或 http://127.0.0.1:11434/v1"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-mute">启动参数 / 默认模型 ID（可选）</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customForm.args}
                    onChange={(e) => setCustomForm((f) => ({ ...f, args: e.target.value }))}
                    placeholder="参数如 --mcp"
                    className="w-1/2 rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customForm.modelId}
                    onChange={(e) => setCustomForm((f) => ({ ...f, modelId: e.target.value }))}
                    placeholder="模型如 qwen3:8b"
                    className="w-1/2 rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
                  />
                </div>
              </label>
            </div>
            {customFormError && (
              <p role="alert" className="text-xs text-err">{customFormError}</p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                data-testid="custom-agent-add-btn"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft active:scale-[0.97]"
              >
                <Plus size={12} /> 添加并桥接
              </button>
            </div>
          </form>

          {customAgents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-bg-soft/30 p-6 text-center text-xs text-ink-mute">
              尚未登记自定义本地 Agent。在上方填写命令或地址即可桥接到 STAR。
            </div>
          ) : (
            <div className="space-y-2.5">
              {customAgents.map((a) => {
                const isDefault = defaultBridgedAgentId === a.id;
                return (
                  <div
                    key={a.id}
                    data-testid={`custom-agent-card-${a.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-card p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold">{a.name}</span>
                        <span className="rounded bg-bg-soft px-1.5 py-0.5 text-[10px] font-mono text-ink-mute">
                          {LOCAL_AGENT_PROTOCOL_LABELS[a.protocol]}
                        </span>
                        <StatusBadge status={a.status} />
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-ink-dim truncate">
                        {a.commandOrUrl}
                        {a.args ? ` ${a.args}` : ""}
                        {a.modelId ? ` · model:${a.modelId}` : ""}
                      </div>
                      {a.lastError && (
                        <div className="mt-0.5 text-[10px] text-warn">{a.lastError}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => void handleProbeCustomAgent(a.id, a.protocol, a.commandOrUrl)}
                        className="cursor-pointer rounded border border-line px-2 py-1 text-[10px] hover:border-accent"
                      >
                        探测
                      </button>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={a.bridged}
                          onChange={() => updateCustomAgent(a.id, { bridged: !a.bridged })}
                          className="rounded border-line text-accent focus:ring-accent"
                        />
                        桥接
                      </label>
                      <button
                        type="button"
                        disabled={!a.bridged}
                        onClick={() => setDefaultBridgedAgent(isDefault ? null : a.id)}
                        className={clsx(
                          "cursor-pointer rounded border px-2 py-0.5 text-[10px] disabled:opacity-40",
                          isDefault
                            ? "border-accent bg-accent/15 text-accent font-semibold"
                            : "border-line text-ink-dim hover:text-ink",
                        )}
                      >
                        {isDefault ? "默认中" : "设为默认"}
                      </button>
                      <button
                        type="button"
                        aria-label={`删除 ${a.name}`}
                        onClick={() => removeCustomAgent(a.id)}
                        className="cursor-pointer rounded p-1 text-ink-mute hover:text-err"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Computer Use (VMIO MCP 桌面与窗口隔离控制) */}
      {tab === "computer-use" && (
        <ComputerUsePanel endpointUrl={config.endpointUrl} onLog={appendLog} />
      )}

      {/* Tab 5: 桥接总览与日志 */}
      {tab === "bridge" && (
        <div className="space-y-4" data-testid="runtime-panel-bridge">
          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Link2 size={14} className="text-accent" />
                当前已桥接到 STAR 的 Agent ({totalBridged})
              </h2>
              <div className="flex items-center gap-3 text-xs">
                <Link href="/agents" className="text-accent hover:underline">
                  前往 Agent 列表管理 Bot ({customBots.length}) →
                </Link>
                <Link href="/git" className="text-accent hover:underline">
                  打开 Git 管理模块 →
                </Link>
                <Link href="/settings?tab=providers" className="text-ink-dim hover:text-ink hover:underline">
                  大模型提供商设置 →
                </Link>
              </div>
            </div>
            {totalBridged === 0 ? (
              <p className="text-xs text-ink-mute">
                暂无已桥接的本地 Agent。前往「自动识别」或「自定义 Agent」选项卡启用桥接。
              </p>
            ) : (
              <ul className="divide-y divide-line/60 text-xs">
                {bridgedBuiltins.map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 size={13} className="text-ok" />
                      <span className="font-semibold">{a.name}</span>
                      <span className="font-mono text-[10px] text-ink-mute">{a.command}</span>
                    </span>
                    <span className="font-mono text-[10px] text-ink-dim">
                      {defaultBridgedAgentId === a.id ? "默认" : "已桥接"}
                    </span>
                  </li>
                ))}
                {bridgedCustom.map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 size={13} className="text-ok" />
                      <span className="font-semibold">{a.name}</span>
                      <span className="font-mono text-[10px] text-ink-mute">{a.commandOrUrl}</span>
                    </span>
                    <span className="font-mono text-[10px] text-ink-dim">
                      {defaultBridgedAgentId === a.id ? "默认" : "自定义"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <GithubBridgePanel endpointUrl={config.endpointUrl} onLog={appendLog} />

          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Activity size={14} className="text-accent" />
                Runtime 运行日志
              </h2>
              <button
                type="button"
                onClick={clearLogs}
                className="cursor-pointer text-[11px] text-ink-mute hover:text-ink"
              >
                清空日志
              </button>
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-ink-mute">暂无日志记录。</p>
            ) : (
              <ul className="max-h-64 overflow-y-auto space-y-1 font-mono text-[11px]">
                {logs.map((entry) => (
                  <li
                    key={entry.id}
                    className={clsx(
                      "rounded px-2 py-1",
                      entry.level === "error"
                        ? "bg-err/10 text-err"
                        : entry.level === "warn"
                          ? "bg-warn/10 text-warn"
                          : "bg-bg-soft text-ink-dim",
                    )}
                  >
                    <span className="text-ink-mute">[{entry.at}]</span>{" "}
                    <span className="font-semibold">[{entry.source}]</span> {entry.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
