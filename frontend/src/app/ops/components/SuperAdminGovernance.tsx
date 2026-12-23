"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Lock, RotateCcw, Server, ShieldCheck } from "lucide-react";
import { clsx } from "clsx";
import type {
  HotUpdateChannel,
  SuperAdminAppRelease,
  SuperAdminSnapshot,
  SuperAdminTenant,
  SuperAdminUser,
} from "@/app/api/ops/super-admin/_store";
import type { OpsOverviewResponse } from "@/lib/agent/coreEdgeClients";
import { ClusterTab } from "./ClusterTab";
import { DocsTab } from "./DocsTab";
import { LogAITab } from "./LogAITab";
import { MetricsTab } from "./MetricsTab";

export const OPS_TABS = ["运营数据", "App 集群", "租户", "用户与权限", "审计"] as const;
export type OpsTab = (typeof OPS_TABS)[number];

class SidecarBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          data-testid="ops-sidecar-fallback"
          className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs text-warn"
        >
          Sidecar (:8090) 面板离线或上下文不可用：{this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

interface SuperAdminGovernanceProps {
  activeTab: OpsTab;
  envName: "dev" | "staging" | "prod";
  snapshot: SuperAdminSnapshot;
  edgeOverview?: OpsOverviewResponse;
  mutating: boolean;
  onMutate: (payload: Record<string, unknown>, successText: string) => Promise<boolean>;
}

const APP_STATUS_STYLE: Record<SuperAdminAppRelease["status"], { label: string; cls: string }> = {
  healthy: { label: "健康", cls: "bg-ok/10 text-ok" },
  canary: { label: "灰度中", cls: "bg-accent/15 text-accent" },
  degraded: { label: "降级", cls: "bg-warn/10 text-warn" },
  rolled_back: { label: "已回滚", cls: "bg-err/10 text-err" },
};

const CANARY_STEPS = [10, 30, 60, 100] as const;

export function SuperAdminGovernance({
  activeTab,
  envName,
  snapshot,
  edgeOverview,
  mutating,
  onMutate,
}: SuperAdminGovernanceProps) {
  // Platform controls form state
  const [maintenanceMode, setMaintenanceMode] = useState(snapshot.platformControls.maintenanceMode);
  const [teamCreationEnabled, setTeamCreationEnabled] = useState(
    snapshot.platformControls.teamCreationEnabled,
  );
  const [hotUpdateChannel, setHotUpdateChannel] = useState<HotUpdateChannel>(
    snapshot.platformControls.hotUpdateChannel,
  );
  const [minCoveragePct, setMinCoveragePct] = useState(
    snapshot.platformControls.regressionMinCoveragePct,
  );
  const [maxRunsPerTenant, setMaxRunsPerTenant] = useState(
    snapshot.platformControls.maxConcurrentRunsPerTenant,
  );

  useEffect(() => {
    setMaintenanceMode(snapshot.platformControls.maintenanceMode);
    setTeamCreationEnabled(snapshot.platformControls.teamCreationEnabled);
    setHotUpdateChannel(snapshot.platformControls.hotUpdateChannel);
    setMinCoveragePct(snapshot.platformControls.regressionMinCoveragePct);
    setMaxRunsPerTenant(snapshot.platformControls.maxConcurrentRunsPerTenant);
  }, [snapshot.platformControls]);

  // App release panel state
  const [selectedAppName, setSelectedAppName] = useState("domain-canvas");
  const selectedApp =
    snapshot.apps.find((a) => a.appName === selectedAppName) ?? snapshot.apps[0];
  const [canaryWeight, setCanaryWeight] = useState<number>(
    selectedApp && selectedApp.canaryWeight > 0 ? selectedApp.canaryWeight : 30,
  );
  const [targetVersionInput, setTargetVersionInput] = useState<string>(
    selectedApp ? (selectedApp.targetVersion ?? selectedApp.currentVersion) : "",
  );
  const [rollbackReason, setRollbackReason] = useState<string>("");

  const selectApp = (app: SuperAdminAppRelease) => {
    setSelectedAppName(app.appName);
    setCanaryWeight(app.canaryWeight > 0 ? app.canaryWeight : 30);
    setTargetVersionInput(app.targetVersion ?? app.currentVersion);
  };

  // Tenant quota editor state
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [quotaRuns, setQuotaRuns] = useState<number>(20);
  const [quotaStorage, setQuotaStorage] = useState<number>(200);

  const startQuotaEdit = (tenant: SuperAdminTenant) => {
    setEditingTenantId(tenant.id);
    setQuotaRuns(tenant.concurrentRunLimit);
    setQuotaStorage(tenant.storageLimitGb);
  };

  // Operator role confirmation state
  const [pendingRoleConfirm, setPendingRoleConfirm] = useState<{
    user: SuperAdminUser;
    action: "grant_operator" | "revoke_operator";
  } | null>(null);

  // Collapsible :8090 sidecar sections (never auto-fetch when offline)
  const [showMetricsSidecar, setShowMetricsSidecar] = useState(false);
  const [showClusterSidecar, setShowClusterSidecar] = useState(false);
  const [showDocsSidecar, setShowDocsSidecar] = useState(false);

  if (activeTab === "运营数据") {
    const kpis = [
      {
        label: "活跃租户",
        value: `${snapshot.summary.activeTenants} / ${snapshot.summary.totalTenants}`,
        sub: `已停用 ${snapshot.summary.suspendedTenants}`,
      },
      {
        label: "平台用户与超管",
        value: `${snapshot.summary.activeUsers} / ${snapshot.summary.totalUsers}`,
        sub: `活跃超管 ${snapshot.summary.activeOperators} 位`,
      },
      {
        label: "灰度发布 App",
        value: `${snapshot.summary.canaryApps} / ${snapshot.apps.length}`,
        sub: `健康服务 ${snapshot.summary.healthyApps}`,
      },
      {
        label: "审计事件",
        value: String(snapshot.summary.auditCount),
        sub: `环境 ${envName}`,
      },
    ];

    return (
      <div data-testid="ops-overview-panel" className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {kpis.map((k) => (
            <section key={k.label} className="bg-bg-card rounded-xl border border-line p-4">
              <div className="text-xs text-ink-dim">{k.label}</div>
              <div className="mt-1 text-2xl font-bold font-mono text-ink">{k.value}</div>
              <div className="mt-0.5 text-[11px] text-ink-mute">{k.sub}</div>
            </section>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            data-testid="ops-platform-controls-form"
            onSubmit={async (e) => {
              e.preventDefault();
              await onMutate(
                {
                  action: "update_platform_controls",
                  maintenanceMode,
                  teamCreationEnabled,
                  hotUpdateChannel,
                  regressionMinCoveragePct: minCoveragePct,
                  maxConcurrentRunsPerTenant: maxRunsPerTenant,
                },
                "平台运行控制配置已保存",
              );
            }}
            className="bg-bg-card rounded-xl border border-line p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">平台运行控制</h2>
              <span className="text-[11px] font-mono text-ink-mute">env={envName}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="control-maintenance-mode"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="accent-accent"
                />
                <span className="text-ink">维护模式 (Maintenance)</span>
              </label>

              <label className="flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="control-team-creation"
                  checked={teamCreationEnabled}
                  onChange={(e) => setTeamCreationEnabled(e.target.checked)}
                  className="accent-accent"
                />
                <span className="text-ink">开放团队创建</span>
              </label>

              <label className="space-y-1">
                <span className="block text-ink-dim">热更新通道</span>
                <select
                  data-testid="control-hot-update-channel"
                  value={hotUpdateChannel}
                  onChange={(e) => setHotUpdateChannel(e.target.value as HotUpdateChannel)}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-ink"
                >
                  <option value="stable">stable</option>
                  <option value="canary">canary</option>
                  <option value="pinned">pinned</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-ink-dim">回归最低覆盖率 (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  data-testid="control-min-coverage"
                  value={minCoveragePct}
                  onChange={(e) => setMinCoveragePct(Number(e.target.value))}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-ink"
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="block text-ink-dim">单租户默认并发 Run 上限</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  data-testid="control-max-runs"
                  value={maxRunsPerTenant}
                  onChange={(e) => setMaxRunsPerTenant(Number(e.target.value))}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-ink"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-ink-mute font-mono">
                最近更新: {snapshot.platformControls.updatedAt}
              </span>
              <button
                type="submit"
                disabled={mutating}
                data-testid="control-save-btn"
                className="px-3.5 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {mutating ? "保存中…" : "保存平台配置"}
              </button>
            </div>
          </form>

          <section className="bg-bg-card rounded-xl border border-line p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-ink flex items-center gap-1.5">
              <Server size={14} className="text-accent" /> 边缘健康服务 (/api/ops)
            </h2>
            {edgeOverview ? (
              <div className="divide-y divide-line/60 text-xs">
                {edgeOverview.health.services.map((svc) => (
                  <div key={svc.name} className="flex items-center justify-between py-2 gap-2">
                    <span className="font-mono font-semibold text-ink">{svc.name}</span>
                    <span className="text-ink-dim">
                      {svc.region} · {svc.activeWorkers} workers
                    </span>
                    <span className={svc.status === "healthy" ? "text-ok font-semibold" : "text-warn font-semibold"}>
                      {svc.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-dim">边缘健康摘要暂未连接或正在同步，平台治理存储独立可用。</p>
            )}
          </section>
        </div>

        <section className="bg-bg-card rounded-xl border border-line p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-ink">本地 Ops Sidecar 监控与日志 AI (:8090)</h3>
              <p className="text-xs text-ink-dim">可选挂载 MetricsTab 与 LogAITab；Sidecar 离线时按需折叠以保证零误报。</p>
            </div>
            <button
              type="button"
              data-testid="ops-toggle-sidecar-metrics"
              onClick={() => setShowMetricsSidecar((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-line text-xs text-ink hover:bg-bg-soft"
            >
              {showMetricsSidecar ? "收起 Sidecar 监控" : "展开 Sidecar (:8090) 监控"}
            </button>
          </div>
          {showMetricsSidecar && (
            <SidecarBoundary key="sidecar-metrics">
              <div className="space-y-4">
                <MetricsTab />
                <LogAITab />
              </div>
            </SidecarBoundary>
          )}
        </section>
      </div>
    );
  }

  if (activeTab === "App 集群") {
    return (
      <div data-testid="ops-app-cluster" className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-ink">原子化 App 发布编排 ({envName})</h2>
          <span className="text-[11px] text-ink-dim">
            支持独立灰度权重切换、版本晋级与即时回滚，所有操作实时写入超管审计账本
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
          <div className="bg-bg-card rounded-xl border border-line shadow-soft overflow-x-auto">
            <table data-testid="ops-app-table" className="w-full text-xs">
              <thead>
                <tr className="text-left text-ink-mute border-b border-line bg-bg">
                  <th className="py-2.5 px-3 font-medium">App</th>
                  <th className="py-2.5 px-3 font-medium">当前版本</th>
                  <th className="py-2.5 px-3 font-medium">目标版本</th>
                  <th className="py-2.5 px-3 font-medium">灰度</th>
                  <th className="py-2.5 px-3 font-medium">状态</th>
                  <th className="py-2.5 px-3 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.apps.map((row) => {
                  const isSelected = row.appName === selectedApp?.appName;
                  const statusMeta = APP_STATUS_STYLE[row.status];
                  return (
                    <tr
                      key={row.appName}
                      data-testid={`ops-app-${row.appName}`}
                      onClick={() => selectApp(row)}
                      className={clsx(
                        "border-b border-line/60 cursor-pointer transition-colors",
                        isSelected ? "bg-accent/10" : "hover:bg-bg-soft/60",
                      )}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-ink">{row.appName}</div>
                        <div className="text-[10px] text-ink-mute">{row.kind}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-ink-dim">{row.currentVersion}</td>
                      <td className="py-2.5 px-3 font-mono text-accent">{row.targetVersion ?? "已最新"}</td>
                      <td className="py-2.5 px-3 font-mono text-ink">{row.canaryWeight}%</td>
                      <td className="py-2.5 px-3">
                        <span className={clsx("text-[10px] px-1.5 py-0.5 rounded font-semibold", statusMeta.cls)}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => selectApp(row)}
                            className="px-2 py-0.5 rounded border border-line text-[11px] text-ink hover:bg-bg-soft"
                          >
                            管理
                          </button>
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() =>
                              void onMutate(
                                {
                                  action: "rollback_app_release",
                                  appName: row.appName,
                                  reason: `Row quick rollback (${envName})`,
                                },
                                `${row.appName} 已回滚至 ${row.previousVersion ?? row.currentVersion}`,
                              )
                            }
                            className="px-2 py-0.5 rounded border border-err/40 text-[11px] text-err hover:bg-err/10 disabled:opacity-50"
                          >
                            回滚
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedApp && (
            <section data-testid="ops-release-check" className="bg-bg-card rounded-xl border border-line shadow-soft p-4 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  {selectedApp.appName} · {selectedApp.currentVersion} → {selectedApp.targetVersion ?? "已最新"}
                </h3>
                <p className="text-xs text-ink-dim mt-0.5">兼容性检查与渐进灰度控制</p>
              </div>

              <ul className="space-y-1.5">
                {selectedApp.checks.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs">
                    {c.ok ? (
                      <Check size={13} className="text-ok mt-0.5 shrink-0" />
                    ) : (
                      <AlertTriangle size={13} className="text-warn mt-0.5 shrink-0" />
                    )}
                    <span className={c.ok ? "text-ink-dim" : "text-warn"}>{c.text}</span>
                  </li>
                ))}
              </ul>

              <label className="block space-y-1 text-xs">
                <span className="text-ink-dim">目标版本</span>
                <input
                  type="text"
                  data-testid="ops-canary-target-version"
                  value={targetVersionInput}
                  onChange={(e) => setTargetVersionInput(e.target.value)}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-ink"
                />
              </label>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-ink-dim">灰度流量权重</span>
                  <span className="font-mono font-semibold text-accent">{canaryWeight}%</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {CANARY_STEPS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      data-testid={`ops-canary-step-${pct}`}
                      onClick={() => setCanaryWeight(pct)}
                      className={clsx(
                        "text-center px-2 py-1 rounded border font-mono transition-colors",
                        canaryWeight === pct
                          ? "border-accent bg-accent/15 text-accent font-semibold"
                          : "border-line bg-bg text-ink-dim hover:bg-bg-soft",
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={canaryWeight}
                  onChange={(e) => setCanaryWeight(Number(e.target.value))}
                  data-testid="ops-canary-weight-slider"
                  aria-label="灰度流量滑块"
                  className="w-full accent-accent"
                />
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-ink-dim">回滚 / 变更备注（可选）</span>
                <input
                  type="text"
                  data-testid="ops-rollback-reason-input"
                  value={rollbackReason}
                  onChange={(e) => setRollbackReason(e.target.value)}
                  placeholder="例如：P95 延迟升高或回归验证回退"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-ink"
                />
              </label>

              <div className="flex items-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  disabled={mutating}
                  data-testid="ops-trigger-canary-btn"
                  onClick={() =>
                    void onMutate(
                      {
                        action: "trigger_app_canary",
                        appName: selectedApp.appName,
                        canaryWeight,
                        ...(targetVersionInput.trim()
                          ? { targetVersion: targetVersionInput.trim() }
                          : {}),
                        ...(rollbackReason.trim() ? { reason: rollbackReason.trim() } : {}),
                      },
                      `${selectedApp.appName} 灰度流量已更新为 ${canaryWeight}%`,
                    )
                  }
                  className="text-xs px-3 py-2 rounded-lg bg-accent text-white font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  触发灰度发布
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  data-testid="ops-rollback-btn"
                  onClick={() =>
                    void onMutate(
                      {
                        action: "rollback_app_release",
                        appName: selectedApp.appName,
                        ...(rollbackReason.trim() ? { reason: rollbackReason.trim() } : {}),
                      },
                      `${selectedApp.appName} 已执行立即回滚`,
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs px-3 py-2 rounded-lg border border-err/50 text-err hover:bg-err/10 disabled:opacity-50"
                >
                  <RotateCcw size={12} /> 立即回滚
                </button>
              </div>
            </section>
          )}
        </div>

        <section data-testid="ops-cluster-tab" className="bg-bg-card rounded-xl border border-line p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-ink">集群更新 Sidecar (F-01 :8090)</h2>
            <button
              type="button"
              data-testid="ops-toggle-sidecar-cluster"
              onClick={() => setShowClusterSidecar((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-line text-xs text-ink hover:bg-bg-soft"
            >
              {showClusterSidecar ? "收起 ClusterTab" : "展开 ClusterTab (:8090)"}
            </button>
          </div>
          {showClusterSidecar && (
            <SidecarBoundary key="sidecar-cluster">
              <ClusterTab />
            </SidecarBoundary>
          )}
        </section>
      </div>
    );
  }

  if (activeTab === "租户") {
    return (
      <section data-testid="ops-tenants-panel" className="bg-bg-card rounded-xl border border-line overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line flex-wrap">
          <div>
            <h2 className="text-sm font-bold text-ink">多租户配额与状态治理</h2>
            <p className="text-xs text-ink-dim">支持在线调整 Run 并发配额、存储配额与租户启停</p>
          </div>
          <span className="text-xs font-mono text-ink-mute">共 {snapshot.tenants.length} 个租户</span>
        </div>

        {editingTenantId && (
          <form
            data-testid="tenant-quota-editor"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await onMutate(
                {
                  action: "update_tenant_quota",
                  tenantId: editingTenantId,
                  concurrentRunLimit: quotaRuns,
                  storageLimitGb: quotaStorage,
                },
                "租户配额已更新",
              );
              if (ok) setEditingTenantId(null);
            }}
            className="px-4 py-3 bg-bg-soft/70 border-b border-line flex flex-wrap items-end gap-3 text-xs"
          >
            <label className="space-y-1">
              <span className="block text-ink-dim">Run 并发上限</span>
              <input
                type="number"
                min={1}
                max={1000}
                data-testid="tenant-quota-runs-input"
                value={quotaRuns}
                onChange={(e) => setQuotaRuns(Number(e.target.value))}
                className="w-28 rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-ink-dim">存储上限 (GB)</span>
              <input
                type="number"
                min={1}
                max={100000}
                data-testid="tenant-quota-storage-input"
                value={quotaStorage}
                onChange={(e) => setQuotaStorage(Number(e.target.value))}
                className="w-28 rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-ink"
              />
            </label>
            <button
              type="submit"
              disabled={mutating}
              data-testid="tenant-quota-save-btn"
              className="px-3 py-1.5 rounded-lg bg-accent text-white font-semibold disabled:opacity-50"
            >
              保存配额
            </button>
            <button
              type="button"
              onClick={() => setEditingTenantId(null)}
              className="px-3 py-1.5 rounded-lg border border-line text-ink-dim hover:bg-bg"
            >
              取消
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table data-testid="ops-tenants-table" className="w-full text-xs">
            <thead>
              <tr className="text-left text-ink-mute border-b border-line bg-bg-soft/60">
                <th className="py-2 px-3 font-medium">租户</th>
                <th className="py-2 px-3 font-medium">成员</th>
                <th className="py-2 px-3 font-medium">Project</th>
                <th className="py-2 px-3 font-medium">配额（Run 并发 / 存储）</th>
                <th className="py-2 px-3 font-medium">状态</th>
                <th className="py-2 px-3 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.tenants.map((t) => (
                <tr key={t.id} data-testid={`ops-tenant-row-${t.id}`} className="border-b border-line/60">
                  <td className="py-2.5 px-3 font-semibold text-ink">{t.name}</td>
                  <td className="py-2.5 px-3">{t.memberCount}</td>
                  <td className="py-2.5 px-3">{t.projectCount}</td>
                  <td className="py-2.5 px-3 font-mono text-ink-dim">
                    {t.concurrentRunLimit} Run · {t.storageUsedGb} / {t.storageLimitGb} GB
                  </td>
                  <td className={clsx("py-2.5 px-3 font-semibold", t.status === "active" ? "text-ok" : "text-warn")}>
                    {t.status === "active" ? "正常" : "已停用"}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`tenant-edit-quota-${t.id}`}
                        onClick={() => startQuotaEdit(t)}
                        className="px-2 py-0.5 rounded border border-line text-[11px] text-ink hover:bg-bg-soft"
                      >
                        调整配额
                      </button>
                      <button
                        type="button"
                        disabled={mutating}
                        data-testid={`tenant-toggle-status-${t.id}`}
                        onClick={() =>
                          void onMutate(
                            {
                              action: "toggle_tenant_status",
                              tenantId: t.id,
                              status: t.status === "active" ? "suspended" : "active",
                            },
                            `租户 ${t.name} 状态已切换`,
                          )
                        }
                        className={clsx(
                          "px-2 py-0.5 rounded border text-[11px]",
                          t.status === "active"
                            ? "border-warn/50 text-warn hover:bg-warn/10"
                            : "border-ok/50 text-ok hover:bg-ok/10",
                        )}
                      >
                        {t.status === "active" ? "停用" : "恢复"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (activeTab === "用户与权限") {
    return (
      <div data-testid="ops-users-panel" className="space-y-3">
        <section
          data-testid="ops-superadmin-protection-banner"
          className="rounded-xl border border-err/40 bg-err/10 px-4 py-3 text-xs text-err flex items-start gap-2"
        >
          <Lock size={14} className="mt-0.5 shrink-0" />
          <div>
            主超级管理员锁定保护：<strong>lidian727@gmail.com</strong> 为受保护的主超级管理员账号（不可撤销超管、不可停用），且系统强制至少保留一名活跃{" "}
            <code className="font-mono">platform_operator</code>（409 防锁死守门）。
          </div>
        </section>

        {pendingRoleConfirm && (
          <div
            data-testid="user-operator-confirm"
            className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
          >
            <span className="text-ink">
              二次确认：确定对 <strong>{pendingRoleConfirm.user.email}</strong> 执行{" "}
              <span className="font-mono font-semibold">
                {pendingRoleConfirm.action === "grant_operator" ? "授予 platform_operator" : "撤销 platform_operator"}
              </span>
              ？此操作将写入审计日志。
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={mutating}
                data-testid="user-operator-confirm-btn"
                onClick={async () => {
                  const current = pendingRoleConfirm;
                  setPendingRoleConfirm(null);
                  await onMutate(
                    { action: current.action, userId: current.user.id },
                    current.action === "grant_operator"
                      ? `已授予 ${current.user.email} 超级管理员权限`
                      : `已撤销 ${current.user.email} 超级管理员权限`,
                  );
                }}
                className="px-3 py-1 rounded-lg bg-accent text-white font-semibold disabled:opacity-50"
              >
                确认执行
              </button>
              <button
                type="button"
                onClick={() => setPendingRoleConfirm(null)}
                className="px-3 py-1 rounded-lg border border-line text-ink-dim hover:bg-bg"
              >
                取消
              </button>
            </div>
          </div>
        )}

        <section className="bg-bg-card rounded-xl border border-line overflow-hidden">
          <div className="overflow-x-auto">
            <table data-testid="ops-users-table" className="w-full text-xs">
              <thead>
                <tr className="text-left text-ink-mute border-b border-line bg-bg-soft/60">
                  <th className="py-2 px-3 font-medium">用户 / Agent</th>
                  <th className="py-2 px-3 font-medium">租户与职责</th>
                  <th className="py-2 px-3 font-medium">平台角色</th>
                  <th className="py-2 px-3 font-medium">状态</th>
                  <th className="py-2 px-3 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.users.map((u) => {
                  const isOperator = u.role === "platform_operator";
                  return (
                    <tr key={u.id} data-testid={`ops-user-row-${u.id}`} className="border-b border-line/60">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-ink flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {u.isPrimarySuperAdmin && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-err/15 px-1.5 py-0.5 text-[10px] font-mono text-err">
                              <ShieldCheck size={10} /> PRIMARY
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-mute font-mono">{u.email}</div>
                      </td>
                      <td className="py-2.5 px-3 text-ink-dim">
                        <div>{u.tenantName}</div>
                        <div className="text-[11px] text-ink-mute">{u.tenantRole}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={clsx(
                            "px-2 py-0.5 rounded text-[11px] font-mono font-semibold",
                            isOperator ? "bg-err/10 text-err" : "bg-bg-soft text-ink-dim",
                          )}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className={clsx("py-2.5 px-3 font-semibold", u.status === "active" ? "text-ok" : "text-warn")}>
                        {u.status === "active" ? "活跃" : "已停用"}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isOperator ? (
                            <button
                              type="button"
                              disabled={mutating}
                              data-testid={`user-operator-btn-${u.id}`}
                              onClick={() => {
                                if (u.isPrimarySuperAdmin) {
                                  void onMutate(
                                    { action: "revoke_operator", userId: u.id },
                                    "已撤销",
                                  );
                                } else {
                                  setPendingRoleConfirm({ user: u, action: "revoke_operator" });
                                }
                              }}
                              className="px-2 py-0.5 rounded border border-line text-[11px] text-ink hover:bg-bg-soft"
                            >
                              {u.isPrimarySuperAdmin ? "不可降级（验证防锁死）" : "撤销超管"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={mutating}
                              data-testid={`user-operator-btn-${u.id}`}
                              onClick={() =>
                                setPendingRoleConfirm({ user: u, action: "grant_operator" })
                              }
                              className="px-2 py-0.5 rounded border border-accent/50 text-[11px] text-accent hover:bg-accent/10"
                            >
                              授予超管
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={mutating}
                            data-testid={`user-status-btn-${u.id}`}
                            onClick={() =>
                              void onMutate(
                                {
                                  action: "toggle_user_status",
                                  userId: u.id,
                                  status: u.status === "active" ? "suspended" : "active",
                                },
                                `账号 ${u.email} 状态已更新`,
                              )
                            }
                            className={clsx(
                              "px-2 py-0.5 rounded border text-[11px]",
                              u.status === "active"
                                ? "border-warn/50 text-warn hover:bg-warn/10"
                                : "border-ok/50 text-ok hover:bg-ok/10",
                            )}
                          >
                            {u.isPrimarySuperAdmin
                              ? "不可停用（受保护）"
                              : u.status === "active"
                                ? "停用"
                                : "恢复"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // Active tab: "审计"
  return (
    <div data-testid="ops-audit-panel" className="space-y-4">
      <section data-testid="ops-audit-trail" className="bg-bg-card rounded-xl border border-line overflow-hidden">
        <div className="px-4 py-2.5 border-b border-line bg-bg-soft/60 text-xs font-semibold text-ink flex items-center justify-between">
          <span>超级管理员不可变审计账本</span>
          <span className="font-mono text-ink-mute">{snapshot.auditTrail.length} 条记录</span>
        </div>
        {snapshot.auditTrail.length === 0 ? (
          <p className="px-4 py-6 text-xs text-ink-dim">
            暂无超级管理员变更记录 — 执行平台配置、灰度发布、租户配额或权限变更后将自动写入。
          </p>
        ) : (
          <div className="divide-y divide-line/60 text-xs">
            {snapshot.auditTrail.map((entry) => (
              <div
                key={entry.id}
                data-testid={`audit-entry-${entry.action}`}
                className="grid grid-cols-1 md:grid-cols-[170px_180px_minmax(0,1fr)_140px] gap-2 px-4 py-2.5"
              >
                <span className="text-ink-mute font-mono">{entry.createdAt}</span>
                <span className="font-mono text-ink truncate">
                  {entry.actorEmail ?? entry.actorId}
                </span>
                <span className="text-ink-dim">
                  {entry.summary}
                  {entry.reason ? ` (${entry.reason})` : ""}
                </span>
                <span className="text-ink-mute font-mono md:text-right">{entry.action}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section data-testid="ops-edge-audit-events" className="bg-bg-card rounded-xl border border-line overflow-hidden">
        <div className="px-4 py-2.5 border-b border-line bg-bg-soft/60 text-xs font-semibold text-ink flex items-center justify-between">
          <span>边缘 Ops 审计事件 (/api/ops)</span>
          <span className="font-mono text-ink-mute">{edgeOverview?.auditEvents.length ?? 0} 条</span>
        </div>
        {!edgeOverview || edgeOverview.auditEvents.length === 0 ? (
          <p className="px-4 py-4 text-xs text-ink-dim">暂无边缘运维动作事件。</p>
        ) : (
          <div className="divide-y divide-line/60 text-xs">
            {edgeOverview.auditEvents.map((ev) => (
              <div key={ev.id} className="grid grid-cols-1 md:grid-cols-[170px_140px_minmax(0,1fr)_120px] gap-2 px-4 py-2.5">
                <span className="text-ink-mute font-mono">{ev.createdAt}</span>
                <span className="font-mono text-ink">{ev.actorId}</span>
                <span className="text-ink-dim">
                  {ev.action} → {ev.target}
                  {ev.reason ? ` (${ev.reason})` : ""}
                </span>
                <span className="text-ok font-mono md:text-right">{ev.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-bg-card rounded-xl border border-line p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-ink">运维文档 Sidecar (F-04 :8090)</h3>
          <button
            type="button"
            data-testid="ops-toggle-sidecar-docs"
            onClick={() => setShowDocsSidecar((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-line text-xs text-ink hover:bg-bg-soft"
          >
            {showDocsSidecar ? "收起 DocsTab" : "展开 DocsTab (:8090)"}
          </button>
        </div>
        {showDocsSidecar && (
          <SidecarBoundary key="sidecar-docs">
            <DocsTab />
          </SidecarBoundary>
        )}
      </section>
    </div>
  );
}
