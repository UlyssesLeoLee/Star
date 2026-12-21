/*
@cypher schema=1 source_sha256=6db8ab17e6e5c5f901e5500b74b73cf7438512efb2c8bfa52c626862c2894cc8
MERGE (self:File {path:"frontend/src/app/ops/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/ops/page.tsx::OpsPage",kind:"component"})
MERGE (self)-[:DEFINES]->(page)
@endcypher
*/
"use client";

/**
 * /ops — 7 · 运维控制台（仅管理员）
 * 对齐 docs/prototypes/star-branch-workspace/Ops.dc.html:
 * 5 tab: 运维数据 / App 集群 / 租户 / 用户与权限 / 审计
 * 保留既有 MetricsTab / LogAITab / DocsTab / ClusterTab，补齐租户、用户与权限、
 * App 行选中联动、集群与节点/告警、审计事件预览与环境选择器，并诚实标注未接入边界。
 */

import { useEffect, useState } from "react";
import { ShieldAlert, Check, AlertTriangle } from "lucide-react";
import { clsx } from "clsx";
import { getSession, subscribeToAuthSessionChanges } from "@/lib/auth";
import {
  CoreEdgeClientError,
  fetchOpsOverview,
  type OpsOverviewResponse,
} from "@/lib/agent/coreEdgeClients";
import { LogAITab } from "./components/LogAITab";
import { MetricsTab } from "./components/MetricsTab";
import { DocsTab } from "./components/DocsTab";
import { ClusterTab } from "./components/ClusterTab";

const OPS_TABS = ["运维数据", "App 集群", "租户", "用户与权限", "审计"] as const;
type OpsTab = (typeof OPS_TABS)[number];

interface AppRow {
  app: string;
  kind: string;
  current: string;
  upgrade: string | null;
  contract: string;
  contractTone: "ok" | "warn";
  health: string;
  healthTone: string;
  checks: { ok: boolean; text: string }[];
}

const APPS: AppRow[] = [
  {
    app: "star-api-rest",
    kind: "服务 · REST API",
    current: "0.4.2",
    upgrade: "0.4.3",
    contract: "v3 兼容",
    contractTone: "ok",
    health: "健康",
    healthTone: "bg-ok/10 text-ok",
    checks: [
      { ok: true, text: "镜像已签名，SBOM 通过" },
      { ok: true, text: "API 契约与依赖方兼容" },
      { ok: true, text: "无破坏性数据库迁移" },
      { ok: true, text: "事件 schema 向后兼容" },
    ],
  },
  {
    app: "star-bff",
    kind: "服务 · 前端网关",
    current: "0.2.0",
    upgrade: null,
    contract: "v3 兼容",
    contractTone: "ok",
    health: "健康",
    healthTone: "bg-ok/10 text-ok",
    checks: [{ ok: true, text: "没有可升级的新版本" }],
  },
  {
    app: "canvas-engine",
    kind: "服务 · 画布平台",
    current: "0.3.1",
    upgrade: "0.3.2",
    contract: "v2 兼容",
    contractTone: "ok",
    health: "健康",
    healthTone: "bg-ok/10 text-ok",
    checks: [
      { ok: true, text: "镜像已签名，SBOM 通过" },
      { ok: true, text: "API 契约与依赖方兼容" },
      { ok: true, text: "无破坏性数据库迁移" },
    ],
  },
  {
    app: "domain-canvas",
    kind: "服务 · 画布业务域",
    current: "0.3.0",
    upgrade: "0.4.0",
    contract: "需迁移",
    contractTone: "warn",
    health: "健康",
    healthTone: "bg-ok/10 text-ok",
    checks: [
      { ok: true, text: "镜像已签名，SBOM 无新增阻断许可证" },
      { ok: true, text: "对外 API v3 不变，新增字段向后兼容" },
      { ok: false, text: "数据库迁移含删列：需先发布「扩展」步骤，旧版本仍可读写" },
      { ok: true, text: "依赖方 canvas-engine 0.3.1 满足 requires ≥ 0.3.0" },
      { ok: true, text: "事件 schema canvas.element.v2 兼容旧消费者" },
    ],
  },
  {
    app: "canvas-realtime",
    kind: "服务 · 实时协作",
    current: "0.2.4",
    upgrade: "0.2.5",
    contract: "v1 兼容",
    contractTone: "ok",
    health: "降级",
    healthTone: "bg-warn/10 text-warn",
    checks: [
      { ok: true, text: "镜像已签名，SBOM 通过" },
      { ok: true, text: "API 契约与依赖方兼容" },
    ],
  },
  {
    app: "web",
    kind: "前端 · 独立发布",
    current: "2026.11.14",
    upgrade: null,
    contract: "—",
    contractTone: "ok",
    health: "健康",
    healthTone: "bg-ok/10 text-ok",
    checks: [{ ok: true, text: "没有可升级的新版本" }],
  },
  {
    app: "star-desktop",
    kind: "桌面 · 独立发布链",
    current: "0.9.0",
    upgrade: "0.9.1",
    contract: "—",
    contractTone: "ok",
    health: "—",
    healthTone: "bg-bg-soft text-ink-dim",
    checks: [{ ok: true, text: "桌面端独立签名发布链路" }],
  },
];

const PREVIEW_KPIS = [
  { label: "在线用户", value: "—", sub: "近 24 小时" },
  { label: "运行中的 Run", value: "—", sub: "并发上限 —" },
  { label: "API 错误率", value: "—", sub: "目标 < 0.5%" },
  { label: "事件积压", value: "—", sub: "告警阈值 —" },
] as const;

const PREVIEW_CLUSTERS = [
  { name: "local-a", meta: "K3s · 2 节点 · Multipass", state: "就绪", tone: "text-ok" },
  { name: "local-b", meta: "K3s · 实验", state: "未接入", tone: "text-ink-mute" },
] as const;

const PREVIEW_ALERTS = [
  { level: "警告", badge: "bg-warn/10 text-warn", text: "canvas-realtime P95 延迟升高", when: "5 分钟前" },
  { level: "信息", badge: "bg-accent/10 text-accent", text: "domain-canvas 0.4.0 可升级，含数据库迁移", when: "1 小时前" },
  { level: "严重", badge: "bg-err/10 text-err", text: "未接入：生产集群监控数据源", when: "—" },
] as const;

const PREVIEW_TENANTS = [
  { name: "Physis 研发", members: "12", projects: "3", quota: "20 / 200 GB", state: "正常", ok: true },
  { name: "StarGate", members: "4", projects: "1", quota: "5 / 50 GB", state: "正常", ok: true },
  { name: "试用 · Mobile", members: "2", projects: "1", quota: "2 / 10 GB", state: "即将到期", ok: false },
] as const;

const PREVIEW_USERS = [
  { name: "平台管理员（唯一）", id: "user · 平台", tenant: "全部", role: "平台管理员", trole: "所有租户 · 所有者", action: "不可降级", admin: true },
  { name: "Ulysses", id: "user · u-102", tenant: "Physis 研发", role: "成员", trole: "Project 管理员", action: "停用", admin: false },
  { name: "林", id: "user · u-118", tenant: "Physis 研发", role: "成员", trole: "开发者", action: "停用", admin: false },
  { name: "Agent B", id: "agent · ag-7", tenant: "Physis 研发", role: "服务账号", trole: "Worker · 仅本 Worktree", action: "吊销", admin: false },
] as const;

const PREVIEW_AUDIT = [
  { when: "11-14 14:20", who: "platform-admin", text: "单独更新 canvas-engine 0.3.1 → 0.3.2（staging）", scope: "App 集群" },
  { when: "11-14 13:02", who: "platform-admin", text: "调整租户 Physis 研发 Run 并发上限 16 → 20", scope: "租户" },
  { when: "11-13 22:40", who: "Kargo", text: "canvas-realtime 0.2.4 自动回滚（P95 超阈值）", scope: "App 集群" },
  { when: "11-13 18:11", who: "platform-admin", text: "吊销 Agent C 的服务账号", scope: "用户与权限" },
] as const;

const PREVIEW_TAG = (
  <span className="ml-1.5 inline-flex items-center rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-warn">
    预览
  </span>
);

function AppClusterPanel() {
  const [selectedAppName, setSelectedAppName] = useState<string>("domain-canvas");
  const selectedApp = APPS.find((a) => a.app === selectedAppName) ?? APPS[3];

  return (
    <div data-testid="ops-app-cluster" className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-sm font-bold text-ink flex items-center">
          原子化 App {PREVIEW_TAG}
        </h2>
        <span className="text-[11px] text-ink-dim">每个 App 独立构建、独立晋级、独立回滚（按 App Kargo/Rollouts 未接入）</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <div className="bg-bg-card rounded-xl border border-line shadow-soft overflow-x-auto">
          <table data-testid="ops-app-table" className="w-full text-xs">
            <thead>
              <tr className="text-left text-ink-mute border-b border-line bg-bg">
                <th className="py-2.5 px-3 font-medium">App</th>
                <th className="py-2.5 px-3 font-medium">当前版本</th>
                <th className="py-2.5 px-3 font-medium">可升级到</th>
                <th className="py-2.5 px-3 font-medium">契约</th>
                <th className="py-2.5 px-3 font-medium">健康</th>
                <th className="py-2.5 px-3 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {APPS.map((row) => {
                const isSelected = row.app === selectedApp.app;
                return (
                  <tr
                    key={row.app}
                    data-testid={`ops-app-${row.app}`}
                    onClick={() => setSelectedAppName(row.app)}
                    className={clsx(
                      "border-b border-line/60 cursor-pointer transition-colors",
                      isSelected ? "bg-accent/10" : "hover:bg-bg-soft/60",
                    )}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-semibold text-ink">{row.app}</div>
                      <div className="text-[10px] text-ink-mute">{row.kind}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-ink-dim">{row.current}</td>
                    <td className="py-2.5 px-3 font-mono text-accent">{row.upgrade ?? "—"}</td>
                    <td className={clsx("py-2.5 px-3", row.contractTone === "warn" ? "text-warn font-semibold" : "text-ink-dim")}>
                      {row.contract}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={clsx("text-[10px] px-1.5 py-0.5 rounded font-semibold", row.healthTone)}>
                        {row.health}
                      </span>
                    </td>
                    <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                      <span className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled
                          title="未接入：App 独立晋级通道未接入"
                          className="text-ink-mute opacity-60 cursor-not-allowed"
                        >
                          更新·未接入
                        </button>
                        <button
                          type="button"
                          disabled
                          title="未接入：App 回滚通道未接入"
                          className="text-ink-mute opacity-60 cursor-not-allowed"
                        >
                          回滚·未接入
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 选中 App 的兼容性与渐进发布详情 */}
        <section data-testid="ops-release-check" className="bg-bg-card rounded-xl border border-line shadow-soft p-4">
          <h3 className="text-sm font-bold text-ink flex items-center">
            {selectedApp.app} {selectedApp.current} → {selectedApp.upgrade ?? "已是最新"} {PREVIEW_TAG}
          </h3>
          <p className="text-xs text-ink-dim mt-0.5">兼容性检查（晋级前必过）</p>
          <ul className="mt-3 space-y-1.5">
            {selectedApp.checks.map((c, i) => (
              <li key={i} className="flex items-start gap-2 text-xs">
                {c.ok ? (
                  <Check size={13} className="text-ok mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle size={13} className="text-warn mt-0.5 shrink-0" />
                )}
                <span className={c.ok ? "text-ink-dim" : "text-warn"}>{c.text}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center gap-2 text-xs flex-wrap">
            <span className="text-ink-dim">晋级路径</span>
            <span className="px-2 py-1 rounded border border-line bg-bg font-mono">dev</span>
            <span className="text-ink-mute">→</span>
            <span className="px-2 py-1 rounded border border-line bg-bg font-mono">staging</span>
            <span className="text-ink-mute">→</span>
            <span className="px-2 py-1 rounded border border-accent/50 bg-accent/10 font-mono text-accent">prod（需审批）</span>
          </div>

          <div className="mt-3 space-y-1.5 text-xs">
            <span className="text-ink-dim block">渐进发布</span>
            <div className="grid grid-cols-4 gap-1.5">
              {["10%", "30%", "60%", "100%"].map((p, i) => (
                <span
                  key={p}
                  className={clsx(
                    "text-center px-2 py-1 rounded border font-mono",
                    i === 0 ? "border-accent/60 bg-accent/10 text-accent font-semibold" : "border-line bg-bg text-ink-dim",
                  )}
                >
                  {p}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-ink-dim">每一步跑分析门禁（错误率、P95 延迟、事件积压），失败自动回滚，只影响这一个 App</p>
          </div>

          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled
              data-testid="ops-release-go"
              title="未接入：渐进发布执行器未接入"
              className="text-xs px-3 py-2 rounded-lg bg-accent text-white opacity-50 cursor-not-allowed"
            >
              {selectedApp.upgrade ? "单独更新 · 未接入" : "已是最新"}
            </button>
            <button
              type="button"
              disabled
              title="未接入：渐进发布控制未接入"
              className="text-xs px-3 py-2 rounded-lg border border-line text-ink-mute opacity-50 cursor-not-allowed"
            >
              暂停 · 未接入
            </button>
            <button
              type="button"
              disabled
              title="未接入：发布记录查询未接入"
              className="text-xs px-3 py-2 rounded-lg border border-line text-ink-mute opacity-50 cursor-not-allowed"
            >
              发布记录 · 未接入
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function OpsPage() {
  const [activeTab, setActiveTab] = useState<OpsTab>("App 集群");
  const [envName, setEnvName] = useState<"dev" | "staging" | "prod">("staging");
  const [edgeState, setEdgeState] = useState<{
    status: "unauthenticated" | "loading" | "ready" | "error";
    roles: string[];
    isAdmin: boolean;
    overview?: OpsOverviewResponse;
    errorText?: string;
  }>({ status: "unauthenticated", roles: [], isAdmin: false });

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;

    const syncEdgeStatus = () => {
      controller?.abort();
      const session = getSession();
      if (!session?.token) {
        setEdgeState({ status: "unauthenticated", roles: [], isAdmin: false });
        return;
      }

      const roles = Array.isArray(session.payload?.roles) ? session.payload.roles : [];
      const isAdmin = Boolean(session.isAdmin);
      setEdgeState({ status: "loading", roles, isAdmin });

      controller = new AbortController();
      void fetchOpsOverview({ signal: controller.signal })
        .then((overview) => {
          if (cancelled) return;
          setEdgeState({ status: "ready", roles, isAdmin, overview });
        })
        .catch((err: unknown) => {
          if (cancelled || (err instanceof DOMException && err.name === "AbortError")) {
            return;
          }
          const detail =
            err instanceof CoreEdgeClientError
              ? `${err.code} (${err.status})`
              : "连接失败";
          setEdgeState({ status: "error", roles, isAdmin, errorText: detail });
        });
    };

    syncEdgeStatus();
    const unsubscribe = subscribeToAuthSessionChanges(syncEdgeStatus);

    return () => {
      cancelled = true;
      controller?.abort();
      unsubscribe();
    };
  }, []);

  return (
    <div data-testid="ops-page" className="flex flex-col h-full bg-bg">
      {/* 头部 */}
      <header className="bg-bg-card border-b border-line px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5">
          <div className="size-8 rounded-lg bg-accent/15 grid place-items-center text-accent">
            <ShieldAlert size={15} />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-ink">Star 运维控制台</h1>
            <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">仅管理员</span>
          </div>
        </div>

        <nav aria-label="运维页签" className="flex items-center gap-1.5 ml-2 overflow-x-auto">
          {OPS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              data-testid={`ops-tab-${tab}`}
              className={clsx(
                "px-3 py-1.5 text-sm rounded-t-lg border-b-2 transition-colors whitespace-nowrap",
                activeTab === tab ? "border-accent text-accent font-semibold" : "border-transparent text-ink-dim hover:text-ink",
              )}
            >
              {tab}
            </button>
          ))}
        </nav>

        <div className="flex-1" />

        <label className="flex items-center gap-1.5 text-xs text-ink-dim">
          <span>环境</span>
          <select
            value={envName}
            onChange={(e) => setEnvName(e.target.value as "dev" | "staging" | "prod")}
            data-testid="ops-env"
            aria-label="目标环境"
            className="rounded-lg border border-line bg-bg-soft px-2 py-1 font-mono text-xs text-ink"
          >
            <option value="dev">dev</option>
            <option value="staging">staging</option>
            <option value="prod">prod</option>
          </select>
        </label>
        <span className="size-7 rounded-full bg-bg-soft text-ink-dim font-bold grid place-items-center text-[10px]">A</span>
        <span className="text-xs text-ink-dim">平台运营身份</span>
        <div
          data-testid="ops-edge-status"
          className={clsx(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]",
            edgeState.status === "ready"
              ? "border-ok/30 bg-ok/10 text-ok"
              : edgeState.status === "error"
                ? "border-warn/30 bg-warn/10 text-warn"
                : "border-line bg-bg-soft text-ink-dim",
          )}
        >
          <span>
            {edgeState.status === "unauthenticated"
              ? "云端边缘: 未登录"
              : edgeState.status === "loading"
                ? "云端边缘: 同步中…"
                : edgeState.status === "error"
                  ? `云端边缘: ${edgeState.errorText ?? "不可用"}`
                  : `云端边缘: ${edgeState.overview?.health.status === "healthy" ? "健康" : "降级"} (${edgeState.overview?.health.services.length ?? 0} 服务 · ${edgeState.overview?.auditEvents.length ?? 0} 审计)`}
          </span>
          {edgeState.status !== "unauthenticated" && (
            <span className="font-mono text-[10px] opacity-85">
              · RBAC {edgeState.roles.length > 0 ? edgeState.roles.join("/") : edgeState.isAdmin ? "admin" : "只读"}
            </span>
          )}
        </div>
      </header>

      {/* 内容 */}
      <main className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeTab === "App 集群" && (
          <div className="space-y-4">
            <AppClusterPanel />
            <section data-testid="ops-cluster-tab" className="bg-bg-card rounded-xl border border-line shadow-soft p-4">
              <h2 className="text-sm font-bold text-ink mb-2">集群更新（F-01 实装）</h2>
              <ClusterTab />
            </section>
          </div>
        )}

        {activeTab === "运维数据" && (
          <div data-testid="ops-overview-panel" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {PREVIEW_KPIS.map((k) => (
                <section key={k.label} className="bg-bg-card rounded-xl border border-line p-4">
                  <div className="text-xs text-ink-dim flex items-center gap-1.5">
                    <span>{k.label}</span>
                    <span className="rounded border border-err/30 bg-err/10 px-1.5 py-0.5 text-[10px] text-err">未接入</span>
                  </div>
                  <div className="mt-1 text-2xl font-bold font-mono text-ink">{k.value}</div>
                  <div className="mt-0.5 text-[11px] text-ink-mute">{k.sub}</div>
                </section>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <section className="bg-bg-card rounded-xl border border-line p-4">
                <h2 className="text-sm font-bold text-ink mb-2 flex items-center">
                  集群与节点 {PREVIEW_TAG}
                </h2>
                <div className="divide-y divide-line/60 text-xs">
                  {PREVIEW_CLUSTERS.map((c) => (
                    <div key={c.name} className="flex items-center gap-3 py-2">
                      <span className="font-mono font-semibold text-ink w-28">{c.name}</span>
                      <span className="text-ink-dim flex-1">{c.meta}</span>
                      <span className={c.tone}>{c.state}</span>
                    </div>
                  ))}
                </div>
              </section>
              <section className="bg-bg-card rounded-xl border border-line p-4">
                <h2 className="text-sm font-bold text-ink mb-2 flex items-center">
                  告警 {PREVIEW_TAG}
                </h2>
                <div className="divide-y divide-line/60 text-xs">
                  {PREVIEW_ALERTS.map((a) => (
                    <div key={a.text} className="flex items-center gap-2.5 py-2">
                      <span className={clsx("px-1.5 py-0.5 rounded text-[10px] font-semibold", a.badge)}>{a.level}</span>
                      <span className="flex-1 text-ink">{a.text}</span>
                      <span className="text-ink-mute">{a.when}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
            <MetricsTab />
            <LogAITab />
          </div>
        )}

        {activeTab === "租户" && (
          <section data-testid="ops-tenants-panel" className="bg-bg-card rounded-xl border border-line overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
              <h2 className="text-sm font-bold text-ink flex items-center">
                租户 {PREVIEW_TAG}
              </h2>
              <button
                type="button"
                disabled
                title="未接入：租户创建管理端未接入"
                className="ml-auto text-xs px-3 py-1.5 rounded-lg bg-accent text-white opacity-50 cursor-not-allowed"
              >
                + 新建租户 · 未接入
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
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
                  {PREVIEW_TENANTS.map((t) => (
                    <tr key={t.name} className="border-b border-line/60">
                      <td className="py-2.5 px-3 font-semibold text-ink">{t.name}</td>
                      <td className="py-2.5 px-3">{t.members}</td>
                      <td className="py-2.5 px-3">{t.projects}</td>
                      <td className="py-2.5 px-3 font-mono text-ink-dim">{t.quota}</td>
                      <td className={clsx("py-2.5 px-3 font-semibold", t.ok ? "text-ok" : "text-warn")}>{t.state}</td>
                      <td className="py-2.5 px-3">
                        <span className="flex items-center gap-1.5">
                          <button type="button" disabled className="px-2 py-0.5 rounded border border-line text-[11px] text-ink-mute opacity-50 cursor-not-allowed">
                            配额·未接入
                          </button>
                          <button type="button" disabled className="px-2 py-0.5 rounded border border-line text-[11px] text-ink-mute opacity-50 cursor-not-allowed">
                            停用·未接入
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === "用户与权限" && (
          <div data-testid="ops-users-panel" className="space-y-3">
            <section className="rounded-xl border border-err/40 bg-err/10 px-4 py-3 text-xs text-err">
              平台管理员保护：系统至少保留一名平台管理员，最后一名管理员不能被降级或删除；增删管理员需要二次确认并写入审计。（后台管理员 RBAC 接口尚未接入）
            </section>
            <section className="bg-bg-card rounded-xl border border-line overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-ink-mute border-b border-line bg-bg-soft/60">
                      <th className="py-2 px-3 font-medium">用户 / Agent {PREVIEW_TAG}</th>
                      <th className="py-2 px-3 font-medium">租户</th>
                      <th className="py-2 px-3 font-medium">平台角色</th>
                      <th className="py-2 px-3 font-medium">租户内角色</th>
                      <th className="py-2 px-3 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PREVIEW_USERS.map((u) => (
                      <tr key={u.name} className="border-b border-line/60">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-ink">{u.name}</div>
                          <div className="text-[11px] text-ink-mute font-mono">{u.id}</div>
                        </td>
                        <td className="py-2.5 px-3 text-ink-dim">{u.tenant}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={clsx(
                              "px-2 py-0.5 rounded text-[11px] font-semibold",
                              u.admin ? "bg-err/10 text-err" : "bg-bg-soft text-ink-dim",
                            )}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-ink-dim">{u.trole}</td>
                        <td className="py-2.5 px-3">
                          <span className="flex items-center gap-1.5">
                            <button type="button" disabled className="px-2 py-0.5 rounded border border-line text-[11px] text-ink-mute opacity-50 cursor-not-allowed">
                              权限·未接入
                            </button>
                            <button type="button" disabled className="px-2 py-0.5 rounded border border-line text-[11px] text-ink-mute opacity-50 cursor-not-allowed">
                              {u.action}
                            </button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {activeTab === "审计" && (
          <div data-testid="ops-audit-panel" className="space-y-4">
            <section className="bg-bg-card rounded-xl border border-line overflow-hidden">
              <div className="px-4 py-2.5 border-b border-line bg-bg-soft/60 text-xs font-semibold text-ink flex items-center">
                审计事件 {PREVIEW_TAG}
              </div>
              <div className="divide-y divide-line/60 text-xs">
                {PREVIEW_AUDIT.map((au) => (
                  <div key={au.when + au.text} className="grid grid-cols-[110px_140px_minmax(0,1fr)_100px] gap-2 px-4 py-2.5">
                    <span className="text-ink-mute font-mono">{au.when}</span>
                    <span className="font-mono text-ink">{au.who}</span>
                    <span className="text-ink-dim">{au.text}</span>
                    <span className="text-ink-mute text-right">{au.scope}</span>
                  </div>
                ))}
              </div>
            </section>
            <DocsTab />
          </div>
        )}
      </main>
    </div>
  );
}
