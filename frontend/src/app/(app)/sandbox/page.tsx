/*
@cypher schema=1 source_sha256=efa68c11b66204c89ac6a6a1cc134e43053231fe8bfbcaecccb0cde72007bd78
MERGE (self:File {path:"frontend/src/app/(app)/sandbox/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/sandbox/page.tsx::SandboxPage",kind:"component"})
MERGE (portalRoot:Variable {id:"frontend/src/app/(app)/sandbox/page.tsx::portalRoot",kind:"state"})
MERGE (appMain:DomBoundary {id:"data-testid=app-main",kind:"portal-host"})
MERGE (createPortal:ExternalService {name:"react-dom/createPortal"})
MERGE (useEffect:ExternalService {name:"react/useEffect"})
MERGE (self)-[:DEFINES]->(page)
MERGE (page)-[:USES]->(portalRoot)
MERGE (page)-[:USES]->(appMain)
MERGE (page)-[:CALLS]->(createPortal)
MERGE (page)-[:CALLS]->(useEffect)
@endcypher
*/
// =====================================================================
// /sandbox — 2c · 沙盒 (对齐 docs/prototypes/star-branch-workspace/Sandbox.dc.html)
// 结构: 左 资源树(实体机/虚拟机/容器·沙箱 + 预览标记 + 观测四级说明)
//      + 主区 沙盒详情(主机联动 + 启动/停止/快照/销毁未接入边界
//        + 概览/Worktree/终端/Docker/观测 5 tabs 完整切换)
//      + 开设 Worktree (含 3 种代码进入方式) + 操作任务列表(预览)
// =====================================================================
"use client";

import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Server,
  Play,
  Square,
  Camera,
  Trash2,
  GitBranch,
  CheckCircle2,
  Loader2,
  XCircle,
  Clock,
  ShieldAlert,
  LogIn,
  RefreshCw,
  Cloud,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "@/lib/store";
import { useWorktreeGroupApi } from "@/lib/group/groupProjection";
import {
  getHostBrokerState,
  HostBrokerClientError,
  probeLocalHostCapabilities,
  type HostSandboxCapabilities,
  type PairedHostIdentity,
} from "@/lib/agent/hostBrokerClient";

const SANDBOX_TABS = ["概览", "Worktree", "终端", "Docker", "观测"] as const;
type SandboxTab = (typeof SANDBOX_TABS)[number];

type BridgeMode = "clone" | "bridge" | "readonly";

const BRIDGE_MODES: { id: BridgeMode; label: string; note: string }[] = [
  {
    id: "clone",
    label: "在沙盒内克隆",
    note: "沙盒内独立克隆仓库并检出 Branch，与宿主完全隔离，推荐。",
  },
  {
    id: "bridge",
    label: "限路径同步（可审计）",
    note: "只同步选定路径，每次同步留痕，不开放宿主任意目录。",
  },
  {
    id: "readonly",
    label: "只读挂载",
    note: "只读挂载宿主 Worktree，适合只跑测试，不能写回。",
  },
];

interface Resource {
  name: string;
  sub: string;
  meta: string;
  badge: string;
  badgeTone: string;
  health: "ok" | "warn" | "off";
  kind: string;
  os: string;
  res: string;
  via: string;
  egress: string;
  short: string;
}

const RESOURCES: { group: string; hint?: string; items: Resource[] }[] = [
  {
    group: "实体机",
    hint: "经 Worker 接入",
    items: [
      {
        name: "ws-office",
        sub: "实体机 · Controller",
        meta: "Windows 11 · 本机",
        badge: "原生",
        badgeTone: "bg-ok/10 text-ok",
        health: "ok",
        kind: "实体机（Controller）",
        os: "Windows 11 Pro",
        res: "16 核 · 64 GB · 1.2 TB 可用",
        via: "本机",
        egress: "开放",
        short: "ws",
      },
      {
        name: "lab-01",
        sub: "实体机 · Worker · WireGuard",
        meta: "Ubuntu 24.04",
        badge: "执行",
        badgeTone: "bg-accent/10 text-accent",
        health: "ok",
        kind: "实体机（Worker）",
        os: "Ubuntu 24.04",
        res: "32 核 · 128 GB",
        via: "Worker 守护进程 · WireGuard",
        egress: "仅允许代码托管与镜像仓库",
        short: "lab01",
      },
      {
        name: "mbp-ulysses",
        sub: "实体机 · 离线 2 小时",
        meta: "macOS",
        badge: "元数据",
        badgeTone: "bg-bg-soft text-ink-dim",
        health: "off",
        kind: "实体机（Worker）",
        os: "macOS 15",
        res: "—",
        via: "Worker 守护进程",
        egress: "—",
        short: "mbp",
      },
    ],
  },
  {
    group: "虚拟机",
    hint: "Multipass 最多保留 2 台",
    items: [
      {
        name: "star-k3s-1",
        sub: "Multipass · K3s 节点",
        meta: "Ubuntu 24.04 · 4 核 8 GB",
        badge: "执行",
        badgeTone: "bg-accent/10 text-accent",
        health: "ok",
        kind: "虚拟机（Multipass）",
        os: "Ubuntu 24.04",
        res: "4 核 · 8 GB · 40 GB",
        via: "宿主管理进程（受信）",
        egress: "严格出站（已封印）",
        short: "k3s1",
      },
      {
        name: "star-k3s-2",
        sub: "Multipass · 已停止",
        meta: "Ubuntu 24.04",
        badge: "元数据",
        badgeTone: "bg-bg-soft text-ink-dim",
        health: "warn",
        kind: "虚拟机（Multipass）",
        os: "Ubuntu 24.04",
        res: "2 核 · 4 GB",
        via: "宿主管理进程（受信）",
        egress: "严格出站",
        short: "k3s2",
      },
      {
        name: "wsb-relation",
        sub: "Windows Sandbox",
        meta: "Windows 沙盒",
        badge: "探针",
        badgeTone: "bg-[var(--color-accent-violet)]/15 text-[var(--color-accent-violet)]",
        health: "ok",
        kind: "虚拟机（Windows Sandbox）",
        os: "Windows Sandbox",
        res: "4 GB",
        via: ".wsb 配置 · 探针",
        egress: "禁止写回宿主目录",
        short: "wsb",
      },
    ],
  },
  {
    group: "容器 / 沙箱",
    hint: "容器内 Worktree 与宿主隔离",
    items: [
      {
        name: "podman",
        sub: "Podman 沙箱引擎 · 沙箱隔离工作区",
        meta: "Podman Engine",
        badge: "沙箱",
        badgeTone: "bg-accent/10 text-accent",
        health: "ok",
        kind: "Podman 沙箱引擎",
        os: "Linux 容器运行时",
        res: "容器 — · Compose 组 —",
        via: "本机无根守护进程",
        egress: "严格出站",
        short: "podman",
      },
      {
        name: "docker",
        sub: "本机 Docker 守护进程 · 容器 —",
        meta: "Docker Engine",
        badge: "原生",
        badgeTone: "bg-ok/10 text-ok",
        health: "ok",
        kind: "Docker 守护进程",
        os: "Docker Engine 27",
        res: "容器 — · Compose 组 —",
        via: "本机守护进程",
        egress: "按容器网络策略",
        short: "docker",
      },
      {
        name: "sbx-relation",
        sub: "Docker 沙盒 · 集成测试",
        meta: "隔离容器沙盒",
        badge: "探针",
        badgeTone: "bg-[var(--color-accent-violet)]/15 text-[var(--color-accent-violet)]",
        health: "ok",
        kind: "Docker 沙盒",
        os: "Debian 12",
        res: "2 核 · 4 GB",
        via: "沙盒 API",
        egress: "严格出站",
        short: "sbx",
      },
    ],
  },
];

const ALL_RESOURCES: Resource[] = RESOURCES.flatMap((g) => g.items);

const PREVIEW_CONTAINERS = [
  { name: "star-api-rest", image: "star-api-rest:0.4.2", group: "star-dev", state: "运行中", ok: true },
  { name: "postgres", image: "postgres:16", group: "star-dev", state: "运行中", ok: true },
  { name: "nats", image: "nats:2.10", group: "star-dev", state: "运行中", ok: true },
  { name: "canvas-realtime", image: "canvas-realtime:0.2.4", group: "canvas", state: "重启中", ok: false },
] as const;

const PREVIEW_OBSERVATIONS = [
  { key: "CPU 使用", value: "38%", mode: "原生", trust: "高", when: "3 秒前" },
  { key: "进程列表", value: "142 个", mode: "执行", trust: "高", when: "10 秒前" },
  { key: "文件系统", value: "已用 61%", mode: "执行", trust: "高", when: "1 分钟前" },
  { key: "嵌套容器", value: "2 个", mode: "探针", trust: "中", when: "2 分钟前" },
  { key: "网络连接", value: "仅白名单", mode: "元数据", trust: "低", when: "15 分钟前" },
] as const;

const OP_TASKS = [
  { title: "开设 Worktree", state: "完成", detail: "star-k3s-1 · wt-relation-bfs · 2 分钟前", icon: CheckCircle2, tone: "text-ok" },
  { title: "快照", state: "运行中", detail: "star-k3s-1 · 第 2/3 步", icon: Loader2, tone: "text-accent animate-spin" },
  { title: "启动虚拟机", state: "待授权", detail: "star-k3s-2 · 需要你确认", icon: Clock, tone: "text-warn" },
  { title: "重启容器", state: "失败", detail: "canvas-realtime · 健康检查超时", icon: XCircle, tone: "text-err" },
] as const;

const PREVIEW_BADGE = (
  <span className="ml-1.5 inline-flex items-center rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-warn">
    预览
  </span>
);

function healthBadge(health: Resource["health"]): { label: string; className: string; dotClass: string } {
  switch (health) {
    case "ok":
      return { label: "在线", className: "bg-ok/10 text-ok", dotClass: "bg-ok" };
    case "warn":
      return { label: "已停止", className: "bg-warn/10 text-warn", dotClass: "bg-warn" };
    case "off":
      return { label: "离线", className: "bg-bg-soft text-ink-dim", dotClass: "bg-ink-mute" };
  }
}

export default function SandboxPage() {
  const [modalHost, setModalHost] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setModalHost({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);

  const storeApi = useStore();
  const worktreeGroupApi = useWorktreeGroupApi();
  const worktrees = storeApi.worktrees;
  const [backendInfo, setBackendInfo] = useState<{
    argoCli?: string[];
    observationLevels?: string[];
  } | null>(null);
  const [localRuntimeStatus, setLocalRuntimeStatus] = useState<
    "checking" | "connected" | "cloud-preview"
  >("checking");
  const [hostBroker, setHostBroker] = useState<{
    loading: boolean;
    hosts: PairedHostIdentity[];
    authRequired: boolean;
    error: boolean;
  }>({ loading: true, hosts: [], authRequired: false, error: false });
  const [hostCapProbe, setHostCapProbe] = useState<{
    status: "idle" | "probing" | "ready" | "offline" | "auth-required" | "error";
    capabilities: HostSandboxCapabilities | null;
    message: string | null;
  }>({
    status: "idle",
    capabilities: null,
    message: null,
  });

  const handleProbeHostCapabilities = useCallback(async () => {
    setHostCapProbe((prev) => ({ ...prev, status: "probing", message: null }));
    try {
      const capabilities = await probeLocalHostCapabilities();
      setHostCapProbe({
        status: "ready",
        capabilities,
        message: null,
      });
    } catch (err) {
      if (err instanceof HostBrokerClientError) {
        if (err.status === 401) {
          setHostCapProbe({
            status: "auth-required",
            capabilities: null,
            message: err.message,
          });
          return;
        }
        if (err.status === 0 || err.status === 404) {
          setHostCapProbe({
            status: "offline",
            capabilities: null,
            message: err.message,
          });
          return;
        }
        setHostCapProbe({
          status: "error",
          capabilities: null,
          message: `${err.code}: ${err.message}`,
        });
        return;
      }
      setHostCapProbe({
        status: "error",
        capabilities: null,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  const refreshHostBroker = useCallback(async (signal?: AbortSignal) => {
    setHostBroker((prev) => ({ ...prev, loading: true, error: false }));
    try {
      const state = await getHostBrokerState({ signal });
      if (signal?.aborted) return;
      setHostBroker({
        loading: false,
        hosts: state.hosts,
        authRequired: false,
        error: false,
      });
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof HostBrokerClientError && err.status === 401) {
        setHostBroker({
          loading: false,
          hosts: [],
          authRequired: true,
          error: false,
        });
        return;
      }
      setHostBroker({
        loading: false,
        hosts: [],
        authRequired: false,
        error: true,
      });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([
      fetch("/api/v1/argo/nodes").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/sandtree/resources").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([argo, st]) => {
        if (!alive) return;
        const argoData = argo.status === "fulfilled" ? argo.value : null;
        const stData = st.status === "fulfilled" ? st.value : null;
        const hasLocal = Boolean(argoData || stData);
        setLocalRuntimeStatus(hasLocal ? "connected" : "cloud-preview");
        setBackendInfo({
          argoCli: argoData?.data?.supported_cli,
          observationLevels: stData?.data?.observation_levels,
        });
      })
      .catch(() => {
        if (!alive) return;
        setLocalRuntimeStatus("cloud-preview");
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshHostBroker(controller.signal);
    return () => {
      controller.abort();
    };
  }, [refreshHostBroker]);

  const [selectedName, setSelectedName] = useState<string>("star-k3s-1");
  const cur = ALL_RESOURCES.find((r) => r.name === selectedName) ?? ALL_RESOURCES[3];
  const curHealth = healthBadge(cur.health);

  const [activeTab, setActiveTab] = useState<SandboxTab>("Worktree");
  const [bridgeMode, setBridgeMode] = useState<BridgeMode>("clone");
  const [wtName, setWtName] = useState("");
  const [wtBranch, setWtBranch] = useState("");
  const [wtBaseBranch, setWtBaseBranch] = useState("");
  const [wtHostPath, setWtHostPath] = useState("");
  const [wtBusy, setWtBusy] = useState(false);
  const [wtError, setWtError] = useState<string | null>(null);
  const [wtCreated, setWtCreated] = useState<string | null>(null);

  const handleCreateWT = async () => {
    if (!wtName.trim() || !wtBranch.trim()) return;
    setWtBusy(true);
    setWtError(null);
    try {
      const newId = storeApi.createWorktree({
        project_id: "physis-project-default",
        name: wtName.trim(),
        branch: wtBranch.trim(),
        base_branch: wtBaseBranch.trim() || "main",
        host_path: wtHostPath.trim() || undefined,
      });
      if (worktreeGroupApi) {
        await worktreeGroupApi.createProjectWorktree(
          "physis-project-default",
          {
            id: newId,
            name: wtName.trim(),
            branch: wtBranch.trim(),
            base_branch: wtBaseBranch.trim() || "main",
            status: "initializing",
            host_path: wtHostPath.trim() || undefined,
          },
          `sandbox-wt-${Date.now()}`,
        );
      }
      setWtCreated(newId);
      setWtName("");
      setWtBranch("");
      setWtBaseBranch("");
      setWtHostPath("");
    } catch (e) {
      setWtError(e instanceof Error ? e.message : String(e));
    } finally {
      setWtBusy(false);
    }
  };

  // 接入实体机表单 (后端未接入 → 本地登记 + 状态说明)
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachForm, setAttachForm] = useState({ host: "", os: "", via: "SSH" });
  const [attachDone, setAttachDone] = useState(false);
  const [attachedHosts, setAttachedHosts] = useState<{ host: string; os: string; via: string; state: string }[]>([]);

  const submitAttach = () => {
    if (!attachForm.host.trim()) return;
    setAttachedHosts((prev) => [...prev, { ...attachForm, host: attachForm.host.trim(), state: "验证中" }]);
    setAttachForm({ host: "", os: "", via: "SSH" });
    setAttachOpen(false);
    setAttachDone(true);
    setTimeout(() => setAttachDone(false), 4000);
  };

  const activeBridge = BRIDGE_MODES.find((b) => b.id === bridgeMode) ?? BRIDGE_MODES[0];
  const cliPreviewRows = backendInfo?.argoCli?.length
    ? backendInfo.argoCli.map((name) => ({
        name,
        state: cur.health === "off" ? "未知" : "已探测",
        ok: cur.health !== "off",
      }))
    : [
        { name: "Claude Code", state: cur.health === "off" ? "未知" : "已登录", ok: cur.health !== "off" },
        { name: "Codex", state: cur.health === "off" ? "未知" : "已登录", ok: cur.health !== "off" },
        { name: "Hermes", state: "未安装", ok: false },
      ];

  return (
    <div className="flex h-full bg-bg">
      {/* ============ 左: 资源树 ============ */}
      <aside data-testid="sandbox-resource-tree" className="w-72 shrink-0 border-r border-line bg-bg-card overflow-y-auto">
        <div className="px-3 py-3 border-b border-line flex items-center gap-2">
          <button
            type="button"
            disabled
            aria-disabled="true"
            title="未接入：沙盒创建通道未接入"
            data-testid="sandbox-new"
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-accent text-white opacity-50 cursor-not-allowed whitespace-nowrap"
          >
            <Plus size={12} /> 新建沙盒 · 未接入
          </button>
          <button
            type="button"
            data-testid="sandbox-attach-bm"
            onClick={() => setAttachOpen(true)}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim hover:border-accent/60 whitespace-nowrap"
          >
            接入实体机
          </button>
        </div>

        <div className="px-3 py-3 space-y-4">
          {attachedHosts.length > 0 && (
            <div data-testid="sandbox-attached-list">
              <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute mb-1.5">已接入实体机</div>
              {attachedHosts.map((h, i) => (
                <div key={h.host + i} className="rounded-lg border border-line bg-bg-soft/50 px-2.5 py-2 text-xs mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="size-1.5 rounded-full bg-warn" />
                    <span className="font-mono font-semibold text-ink flex-1 truncate">{h.host}</span>
                    <span className="text-[10px] text-warn">{h.state}</span>
                  </div>
                  <div className="text-[10px] text-ink-mute mt-0.5">{h.os || "系统待探测"} · {h.via}</div>
                </div>
              ))}
            </div>
          )}
          {RESOURCES.map((group) => (
            <div key={group.group}>
              <div className="flex items-center text-[10px] font-mono uppercase tracking-wider text-ink-mute mb-1.5">
                <span>{group.group}</span>
                {group.hint && <span className="text-ink-mute normal-case tracking-normal ml-1 truncate">· {group.hint}</span>}
                <span className="ml-auto">{PREVIEW_BADGE}</span>
              </div>
              <ul className="space-y-1">
                {group.items.map((r) => {
                  const selected = r.name === cur.name;
                  const h = healthBadge(r.health);
                  return (
                    <li key={r.name}>
                      <button
                        type="button"
                        onClick={() => setSelectedName(r.name)}
                        aria-pressed={selected}
                        data-testid={`sandbox-res-${r.name}`}
                        className={clsx(
                          "w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors",
                          selected ? "border-accent/60 bg-accent/10" : "border-line hover:bg-bg-soft/50",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span className={clsx("size-1.5 rounded-full shrink-0", h.dotClass)} />
                          <span className="font-mono font-semibold text-ink flex-1 truncate">{r.name}</span>
                          <span className={clsx("text-[9px] px-1.5 py-0.5 rounded font-semibold", r.badgeTone)}>{r.badge}</span>
                        </div>
                        <div className="text-[10px] text-ink-dim mt-0.5">{r.sub}</div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          <p data-testid="sandbox-observation-note" className="text-xs text-ink-dim leading-relaxed bg-bg rounded-lg p-3 border border-line">
            {backendInfo?.observationLevels && (
              <span data-testid="sandbox-obs-levels" className="block mb-1 text-accent font-mono">
                观测四级: {backendInfo.observationLevels.join(" → ")} (sandtree-core)
              </span>
            )}
            观测方式：原生 → 执行 → 探针 → 元数据。每个值都标出来源、可信度和新鲜度；离线的主机仍列出，不当作空。
          </p>
        </div>
      </aside>

      {/* 接入实体机对话框 */}
      {attachOpen && modalHost && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="接入实体机"
          data-testid="sandbox-attach-dialog"
          data-modal-host={modalHost.inAppMain ? "app-main" : "viewport"}
          className={clsx(
            modalHost.inAppMain ? "absolute" : "fixed",
            "inset-0 z-50 flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-black/50 p-2 sm:p-3",
          )}
          onClick={() => setAttachOpen(false)}
        >
          <div
            data-testid="sandbox-attach-dialog-content"
            className={clsx(
              "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-bg-card p-4 shadow-soft",
              modalHost.inAppMain ? "h-full w-full max-h-full max-w-none" : "h-auto max-h-full w-full max-w-md",
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-3 text-sm font-bold text-ink">接入实体机</h3>
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto">
              <label className="block">
                <span className="mb-1 block text-[10px] text-ink-mute">主机地址</span>
                <input
                  value={attachForm.host}
                  onChange={(e) => setAttachForm((f) => ({ ...f, host: e.target.value }))}
                  placeholder="192.168.x.x 或主机名"
                  data-testid="sandbox-attach-host"
                  className="h-9 w-full rounded-lg border border-line bg-bg-soft px-2.5 text-xs focus:border-accent focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-ink-mute">系统类型</span>
                <select
                  value={attachForm.os}
                  onChange={(e) => setAttachForm((f) => ({ ...f, os: e.target.value }))}
                  data-testid="sandbox-attach-os"
                  className="h-9 w-full rounded-lg border border-line bg-bg-soft px-2.5 text-xs"
                >
                  <option value="">待探测</option>
                  <option value="Windows 11">Windows 11</option>
                  <option value="Ubuntu 24.04">Ubuntu 24.04</option>
                  <option value="macOS">macOS</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-ink-mute">接入方式</span>
                <select
                  value={attachForm.via}
                  onChange={(e) => setAttachForm((f) => ({ ...f, via: e.target.value }))}
                  data-testid="sandbox-attach-via"
                  className="h-9 w-full rounded-lg border border-line bg-bg-soft px-2.5 text-xs"
                >
                  <option value="SSH">SSH</option>
                  <option value="WinRM">WinRM</option>
                  <option value="Agent">Agent (Worker)</option>
                </select>
              </label>
              <p className="rounded border border-warn/40 bg-warn/10 px-2 py-1.5 text-[10px] text-warn">
                凭据与探测由宿主后端执行 — 当前登记本地记录, 后端接入后走真实验证。
              </p>
            </div>
            <div className="mt-3 flex shrink-0 justify-end gap-2">
              <button type="button" onClick={() => setAttachOpen(false)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-dim">
                取消
              </button>
              <button
                type="button"
                onClick={submitAttach}
                disabled={!attachForm.host.trim()}
                data-testid="sandbox-attach-submit"
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                接入
              </button>
            </div>
          </div>
        </div>,
        modalHost.target,
      )}
      {attachDone && (
        <div data-testid="sandbox-attach-done" className="fixed top-20 right-4 z-50 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-xs text-ok">
          已登记接入请求 — 验证中 (宿主后端接入后完成探测)
        </div>
      )}

      {/* ============ 主区 ============ */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 space-y-4">
        <section
          data-testid="sandbox-host-broker-status"
          className="rounded-xl border border-line bg-bg-card px-4 py-3 shadow-soft flex flex-wrap items-center gap-3 text-xs"
        >
          <div className="size-8 rounded-lg bg-warn/10 text-warn grid place-items-center shrink-0">
            <Cloud size={15} />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">
                {localRuntimeStatus === "connected"
                  ? "本地沙盒宿主已连接"
                  : localRuntimeStatus === "checking"
                    ? "正在检测沙盒运行环境"
                    : "云端预览模式"}
              </span>
              <span
                className={clsx(
                  "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                  localRuntimeStatus === "connected"
                    ? "border-ok/40 bg-ok/10 text-ok"
                    : "border-warn/40 bg-warn/10 text-warn",
                )}
              >
                {localRuntimeStatus === "connected" ? "实时宿主" : "只读预览"}
              </span>
              {(() => {
                const activeHosts = hostBroker.hosts.filter((h) => !h.revoked);
                if (hostBroker.loading) {
                  return (
                    <span className="text-[11px] text-ink-mute">
                      Host Broker：正在读取配对状态…
                    </span>
                  );
                }
                if (hostBroker.authRequired) {
                  return (
                    <span className="text-[11px] text-ink-dim">
                      Host Broker：登录后可查看或管理已配对宿主机
                    </span>
                  );
                }
                if (hostBroker.error) {
                  return (
                    <span className="text-[11px] text-ink-dim">
                      Host Broker：暂无法获取配对状态
                    </span>
                  );
                }
                if (activeHosts.length > 0) {
                  return (
                    <span className="rounded border border-ok/40 bg-ok/10 px-1.5 py-0.5 text-[10px] font-medium text-ok">
                      Host Broker · 已配对 {activeHosts.length} 台宿主机
                    </span>
                  );
                }
                return (
                  <span className="rounded border border-line bg-bg-soft px-1.5 py-0.5 text-[10px] text-ink-dim">
                    Host Broker · 尚未配对宿主机
                  </span>
                );
              })()}
            </div>
            <p className="text-[11px] text-ink-dim leading-relaxed">
              {(() => {
                const activeHosts = hostBroker.hosts.filter((h) => !h.revoked);
                if (hostBroker.authRequired) {
                  return "当前处于云端预览环境，下方资源列表与终端/容器面板仅用于界面预览；登录账户后可查看已配对宿主机并下发受控操作授权。";
                }
                if (activeHosts.length > 0) {
                  return `已配对宿主机：${activeHosts.map((h) => h.label).join("、")}。可通过受控授权与本地工作站安全协同。`;
                }
                return "当前处于云端预览环境，暂未连接本地沙盒服务，下方资源列表与终端/容器视图为只读示例；在本地工作站运行 Host Broker 并完成配对后，即可在此安全下发受控沙盒操作。";
              })()}
            </p>
          </div>
          <button
            type="button"
            data-testid="sandbox-host-broker-refresh"
            onClick={() => void refreshHostBroker()}
            disabled={hostBroker.loading}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink-dim hover:border-accent/60 hover:text-ink disabled:opacity-50"
          >
            <RefreshCw size={12} className={hostBroker.loading ? "animate-spin" : ""} />
            刷新状态
          </button>
          <button
            type="button"
            data-testid="sandbox-probe-host-capabilities"
            onClick={() => void handleProbeHostCapabilities()}
            disabled={hostCapProbe.status === "probing"}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink-dim hover:border-accent/60 hover:text-ink disabled:opacity-50"
          >
            <Server size={12} />
            {hostCapProbe.status === "probing" ? "探测中…" : "探测宿主能力"}
          </button>
          <div
            data-testid="sandbox-host-capabilities-readout"
            className="w-full border-t border-line/60 pt-2 text-[11px] text-ink-dim flex flex-wrap items-center gap-2"
          >
            {hostCapProbe.status === "idle" && (
              <span>本机沙盒能力：未探测（点击「探测宿主能力」查询 git / docker / multipass / wsl / Windows Sandbox）</span>
            )}
            {hostCapProbe.status === "probing" && (
              <span>本机沙盒能力：正在探测本地运行时…</span>
            )}
            {hostCapProbe.status === "ready" && hostCapProbe.capabilities && (
              <>
                <span className="font-semibold text-ink">本机沙盒能力：</span>
                {[
                  { key: "git", ok: hostCapProbe.capabilities.git_available },
                  { key: "docker", ok: hostCapProbe.capabilities.docker_available },
                  { key: "multipass", ok: hostCapProbe.capabilities.multipass_available },
                  { key: "wsl", ok: hostCapProbe.capabilities.wsl_available },
                  { key: "Windows Sandbox", ok: hostCapProbe.capabilities.windows_sandbox_available },
                ].map((cap) => (
                  <span
                    key={cap.key}
                    className={clsx(
                      "rounded border px-1.5 py-0.5 text-[10px] font-mono",
                      cap.ok
                        ? "border-ok/40 bg-ok/10 text-ok"
                        : "border-line bg-bg-soft text-ink-mute",
                    )}
                  >
                    {cap.key}: {cap.ok ? "可用" : "不可用"}
                  </span>
                ))}
              </>
            )}
            {hostCapProbe.status === "auth-required" && (
              <span>本机沙盒能力：需要登录并携带租户上下文（401）</span>
            )}
            {hostCapProbe.status === "offline" && (
              <span>本机沙盒能力：本地运行时离线或处于云端预览模式</span>
            )}
            {hostCapProbe.status === "error" && (
              <span className="text-err">本机沙盒能力探测失败：{hostCapProbe.message}</span>
            )}
          </div>
        </section>

        <section data-testid="sandbox-detail" className="bg-bg-card rounded-xl border border-line shadow-soft overflow-hidden">
          <header className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-3">
            <div className="size-9 rounded-lg bg-accent/15 grid place-items-center text-accent">
              <Server size={16} />
            </div>
            <div>
              <h1 data-testid="sandbox-current-name" className="text-base font-bold text-ink">
                {cur.name}
              </h1>
              <p data-testid="sandbox-current-meta" className="text-xs text-ink-dim">
                {cur.meta}
              </p>
            </div>
            <span
              data-testid="sandbox-current-health"
              className={clsx("text-[11px] px-2 py-0.5 rounded-full font-semibold flex items-center gap-1", curHealth.className)}
            >
              <span className={clsx("size-1.5 rounded-full", curHealth.dotClass)} /> {curHealth.label}
            </span>
            <div className="flex-1" />
            {[
              { id: "start", icon: Play, label: "启动 · 未接入", title: "未接入：宿主生命周期控制通道未接入" },
              { id: "stop", icon: Square, label: "停止 · 未接入", title: "未接入：宿主生命周期控制通道未接入" },
              { id: "snapshot", icon: Camera, label: "快照 · 未接入", title: "未接入：快照通道未接入" },
              { id: "destroy", icon: Trash2, label: "销毁 · 未接入", title: "未接入：销毁通道未接入" },
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                disabled
                aria-disabled="true"
                title={b.title}
                data-testid={`sandbox-action-${b.id}`}
                className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-line text-ink-dim opacity-50 cursor-not-allowed whitespace-nowrap"
              >
                <b.icon size={12} /> {b.label}
              </button>
            ))}
          </header>

          {/* 5 页签切换 */}
          <div role="tablist" aria-label="沙盒页签" data-testid="sandbox-tabs" className="flex items-center gap-1 border-b border-line px-3 overflow-x-auto">
            {SANDBOX_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => setActiveTab(tab)}
                data-testid={`sandbox-tab-${tab}`}
                className={clsx(
                  "px-3 py-2 text-sm border-b-2 -mb-px transition-colors whitespace-nowrap",
                  activeTab === tab ? "border-accent text-accent font-semibold" : "border-transparent text-ink-dim hover:text-ink",
                )}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-4">
            {/* 1. 概览 tab */}
            {activeTab === "概览" && (
              <div data-testid="sandbox-panel-overview" className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <section className="rounded-xl border border-line bg-bg p-4">
                  <div className="flex justify-end mb-2">{PREVIEW_BADGE}</div>
                  <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-y-2 gap-x-3">
                    <dt className="text-ink-mute">类型</dt>
                    <dd className="text-ink">{cur.kind}</dd>
                    <dt className="text-ink-mute">系统</dt>
                    <dd className="text-ink">{cur.os}</dd>
                    <dt className="text-ink-mute">资源</dt>
                    <dd className="text-ink">{cur.res}</dd>
                    <dt className="text-ink-mute">接入方式</dt>
                    <dd className="text-ink">{cur.via}</dd>
                    <dt className="text-ink-mute">网络出站</dt>
                    <dd className="text-ink">{cur.egress}</dd>
                  </dl>
                </section>
                <section className="rounded-xl border border-line bg-bg p-4">
                  <h2 className="font-bold text-ink mb-2 flex items-center">
                    已安装的 Agent CLI {PREVIEW_BADGE}
                  </h2>
                  <ul className="space-y-1.5">
                    {cliPreviewRows.map((cl) => (
                      <li key={cl.name} className="flex items-center justify-between py-0.5">
                        <span className="font-mono text-ink">{cl.name}</span>
                        <span className={cl.ok ? "text-ok font-semibold" : "text-ink-mute"}>{cl.state}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-[11px] text-ink-mute">
                    Worker 心跳 {cur.health === "off" ? "2 小时前" : "3 秒前"} · 任务租约 {cur.health === "ok" ? "—" : "无"}
                  </p>
                </section>
              </div>
            )}

            {/* 2. Worktree tab */}
            {activeTab === "Worktree" && (
              <div data-testid="sandbox-panel-worktree" className="space-y-4">
                <table data-testid="sandbox-worktree-table" className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-ink-mute border-b border-line">
                      <th className="py-2 pr-3 font-medium">
                        Worktree {worktrees.length === 0 && PREVIEW_BADGE}
                      </th>
                      <th className="py-2 pr-3 font-medium">Branch</th>
                      <th className="py-2 pr-3 font-medium">沙盒内路径</th>
                      <th className="py-2 pr-3 font-medium">状态</th>
                      <th className="py-2 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {worktrees.length > 0 ? (
                      worktrees.map((w) => (
                        <tr key={w.id} className="border-b border-line/60">
                          <td className="py-2 pr-3 font-mono font-semibold text-ink">
                            <a
                              href={`/worktree?worktree_id=${encodeURIComponent(w.id)}`}
                              className="hover:underline text-accent"
                              onClick={(e) => {
                                e.preventDefault();
                                window.location.href = `/worktree?worktree_id=${encodeURIComponent(w.id)}`;
                              }}
                            >
                              {w.name}
                            </a>
                          </td>
                          <td className="py-2 pr-3 font-mono text-ink-dim flex items-center gap-1">
                            <GitBranch size={11} /> {w.branch}
                          </td>
                          <td className="py-2 pr-3 font-mono text-ink-dim">{w.host_path}</td>
                          <td className="py-2 pr-3">
                            <span
                              className={clsx(
                                "text-[10px] px-1.5 py-0.5 rounded",
                                w.status === "active" ? "bg-ok/10 text-ok" : "bg-bg-soft text-ink-dim",
                              )}
                            >
                              {w.status}
                            </span>
                          </td>
                          <td className="py-2">
                            <span className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled
                                aria-disabled="true"
                                title="未接入：沙盒会话登录通道未接入"
                                className="flex items-center gap-1 text-ink-mute opacity-60 cursor-not-allowed"
                              >
                                <LogIn size={11} /> 登录·未接入
                              </button>
                              <button
                                type="button"
                                disabled
                                aria-disabled="true"
                                title="未接入：宿主同步通道未接入"
                                className="flex items-center gap-1 text-ink-mute opacity-60 cursor-not-allowed"
                              >
                                <RefreshCw size={11} /> 同步·未接入
                              </button>
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr className="border-b border-line/60">
                        <td colSpan={5} className="py-4 text-xs text-ink-mute text-center">
                          暂无 Worktree (可在下方表单登记本地或已接通的群组 Worktree)
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* 开设 Worktree */}
                <section data-testid="sandbox-open-worktree" className="rounded-xl border border-line bg-bg p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-sm font-bold text-ink">在此沙盒开设 Worktree</h2>
                    {!worktreeGroupApi && (
                      <span className="rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-[10px] text-warn">
                        未连接群组宿主 — 仅登记本浏览器本地 Worktree
                      </span>
                    )}
                  </div>
                  {wtCreated && (
                    <div className="rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-xs text-ok" data-testid="sandbox-wt-created">
                      已创建 Worktree <span className="font-mono font-bold">{wtCreated}</span>，已刷新至左侧导航栏。
                    </div>
                  )}
                  {wtError && (
                    <div className="rounded-lg border border-err/50 bg-err/10 px-3 py-2 text-xs text-err" data-testid="sandbox-wt-error">
                      {wtError}
                    </div>
                  )}
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        data-testid="sandbox-wt-name"
                        type="text"
                        value={wtName}
                        onChange={(e) => setWtName(e.target.value)}
                        placeholder="Worktree 名称 (如 wt-relation-bfs)"
                        className="rounded border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink focus:border-accent"
                      />
                      <input
                        data-testid="sandbox-wt-branch"
                        type="text"
                        value={wtBranch}
                        onChange={(e) => setWtBranch(e.target.value)}
                        placeholder="分支名 (如 feat/x)"
                        className="rounded border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink focus:border-accent"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        data-testid="sandbox-wt-base-branch"
                        type="text"
                        value={wtBaseBranch}
                        onChange={(e) => setWtBaseBranch(e.target.value)}
                        placeholder="基准分支 (默认 main)"
                        className="rounded border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink focus:border-accent"
                      />
                      <input
                        data-testid="sandbox-wt-host-path"
                        type="text"
                        value={wtHostPath}
                        onChange={(e) => setWtHostPath(e.target.value)}
                        placeholder="沙箱挂载路径 (如 ~/worktrees/my-sandbox)"
                        className="rounded border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink focus:border-accent"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <span className="block text-xs text-ink-dim">代码进入方式</span>
                      <div role="group" aria-label="代码进入方式" className="flex flex-wrap gap-1.5">
                        {BRIDGE_MODES.map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            aria-pressed={bridgeMode === mode.id}
                            onClick={() => setBridgeMode(mode.id)}
                            data-testid={`sandbox-bridge-${mode.id}`}
                            className={clsx(
                              "px-2.5 py-1.5 rounded-lg border text-xs transition-colors",
                              bridgeMode === mode.id
                                ? "border-accent bg-accent/10 text-accent font-semibold"
                                : "border-line bg-bg-card text-ink-dim hover:text-ink",
                            )}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                      <p data-testid="sandbox-bridge-note" className="text-[11px] text-ink-mute">
                        {activeBridge.note}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="sandbox-open-worktree-btn"
                      onClick={handleCreateWT}
                      disabled={wtBusy || !wtName.trim() || !wtBranch.trim()}
                      className={`text-xs px-3 py-2 rounded-lg ${
                        wtBusy || !wtName.trim() || !wtBranch.trim()
                          ? "bg-ink-mute/20 text-ink-mute cursor-not-allowed"
                          : "bg-accent text-white hover:bg-accent-soft"
                      }`}
                    >
                      {wtBusy ? "创建中…" : "开设 Worktree"}
                    </button>
                  </div>
                  <p className="text-[10px] text-ink-dim mt-1">
                    创建后 Worktree 将出现在左侧导航树的 Project 节点下；沙盒宿主内真实克隆/同步桥接尚未接通，提交后不直接操控宿主或虚拟机。
                  </p>
                </section>
              </div>
            )}

            {/* 3. 终端 tab */}
            {activeTab === "终端" && (
              <section
                data-testid="sandbox-panel-terminal"
                className="rounded-xl bg-[#0B1020] text-[#E5E7EB] p-4 font-mono text-xs leading-7 min-h-[280px]"
              >
                <div className="text-[#9CA3AF] flex items-center gap-2 flex-wrap">
                  <span className="rounded border border-red-400/70 px-1.5 py-0.5 text-[10px] leading-tight text-red-300">
                    未接入
                  </span>
                  <span>终端未接入 · {cur.name} · 会话 30 分钟后过期 · 命令审计未接入</span>
                </div>
                <div className="mt-2">ulysses@{cur.short}:~/worktrees/wt-relation-bfs$ cargo test -p domain-relation</div>
                <div className="text-red-300">未接入：无真实测试输出</div>
                <div>
                  ulysses@{cur.short}:~/worktrees/wt-relation-bfs${" "}
                  <span className="inline-block w-2 h-3.5 bg-[#E5E7EB] align-middle" />
                </div>
              </section>
            )}

            {/* 4. Docker tab */}
            {activeTab === "Docker" && (
              <section data-testid="sandbox-panel-docker" className="rounded-xl border border-line bg-bg overflow-hidden">
                <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line bg-bg-card flex-wrap">
                  <span className="text-xs font-bold text-ink">Docker</span>
                  <span className="text-xs text-ink-mute">守护进程 · {cur.short}</span>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title="未接入：容器运行通道未接入"
                    data-testid="sandbox-run-container"
                    className="ml-auto text-xs px-2.5 py-1 rounded-lg border border-line text-ink-mute opacity-50 cursor-not-allowed"
                  >
                    + 运行容器 · 未接入
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-ink-mute border-b border-line bg-bg-soft/60">
                        <th className="py-2 px-3 font-medium">容器 {PREVIEW_BADGE}</th>
                        <th className="py-2 px-3 font-medium">镜像</th>
                        <th className="py-2 px-3 font-medium">Compose 组</th>
                        <th className="py-2 px-3 font-medium">状态</th>
                        <th className="py-2 px-3 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PREVIEW_CONTAINERS.map((ct) => (
                        <tr key={ct.name} className="border-b border-line/60">
                          <td className="py-2.5 px-3 font-semibold text-ink">{ct.name}</td>
                          <td className="py-2.5 px-3 font-mono text-ink-dim">{ct.image}</td>
                          <td className="py-2.5 px-3 text-ink-dim">{ct.group}</td>
                          <td className={clsx("py-2.5 px-3 font-semibold", ct.ok ? "text-ok" : "text-warn")}>{ct.state}</td>
                          <td className="py-2.5 px-3">
                            <span className="flex items-center gap-1.5 flex-wrap">
                              {["日志", "进入", "重启"].map((act) => (
                                <button
                                  key={act}
                                  type="button"
                                  disabled
                                  aria-disabled="true"
                                  title={`未接入：容器${act}通道未接入`}
                                  className="px-2 py-0.5 rounded border border-line text-[11px] text-ink-mute opacity-50 cursor-not-allowed"
                                >
                                  {act}·未接入
                                </button>
                              ))}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 5. 观测 tab */}
            {activeTab === "观测" && (
              <section data-testid="sandbox-panel-observe" className="rounded-xl border border-line bg-bg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-ink-mute border-b border-line bg-bg-soft/60">
                        <th className="py-2 px-3 font-medium">观测项 {PREVIEW_BADGE}</th>
                        <th className="py-2 px-3 font-medium">值</th>
                        <th className="py-2 px-3 font-medium">方式</th>
                        <th className="py-2 px-3 font-medium">可信度</th>
                        <th className="py-2 px-3 font-medium">更新于</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PREVIEW_OBSERVATIONS.map((ob) => (
                        <tr key={ob.key} className="border-b border-line/60">
                          <td className="py-2.5 px-3 text-ink">{ob.key}</td>
                          <td className="py-2.5 px-3 font-mono text-ink">{ob.value}</td>
                          <td className="py-2.5 px-3 text-ink-dim">{ob.mode}</td>
                          <td
                            className={clsx(
                              "py-2.5 px-3 font-semibold",
                              ob.trust === "高" ? "text-ok" : ob.trust === "中" ? "text-warn" : "text-ink-mute",
                            )}
                          >
                            {ob.trust}
                          </td>
                          <td className="py-2.5 px-3 text-ink-mute">{ob.when}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 操作任务 (预览) */}
            <section data-testid="sandbox-op-tasks" className="pt-2 border-t border-line">
              <h2 className="text-sm font-bold text-ink mb-2 flex items-center">
                操作任务 {PREVIEW_BADGE}
              </h2>
              <ul className="space-y-1.5">
                {OP_TASKS.map((t) => (
                  <li key={t.title + t.state} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-line bg-bg-card text-xs">
                    <t.icon size={13} className={t.tone} />
                    <span className="font-semibold text-ink">{t.title}</span>
                    <span
                      className={clsx(
                        "text-[10px] px-1.5 py-0.5 rounded font-semibold",
                        t.state === "完成"
                          ? "bg-ok/10 text-ok"
                          : t.state === "失败"
                            ? "bg-err/10 text-err"
                            : t.state === "待授权"
                              ? "bg-warn/10 text-warn"
                              : "bg-accent/10 text-accent",
                      )}
                    >
                      {t.state}
                    </span>
                    <span className="text-ink-dim flex-1 truncate">{t.detail}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* 安全说明 */}
            <p data-testid="sandbox-security-note" className="text-[11px] text-ink-dim flex items-start gap-1.5 leading-relaxed">
              <ShieldAlert size={12} className="text-warn mt-0.5 shrink-0" />
              Agent、插件和任务卡 CLI 拿不到宿主的 Docker 或虚拟机控制权；这些操作只由受信的宿主管理进程执行，并需要你的授权。
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
