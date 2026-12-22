/*
@cypher schema=1 source_sha256=95e397fe25690e10e1a91110683d6ca31d9f9df13e2a5f15ff76b354b7a573c0
MERGE (self:File {path:"frontend/src/components/team/TeamPanel.tsx"})
MERGE (teamPanel:Function {name:"TeamPanel",type:"function",language:"tsx",visibility:"public",complexity:"complex"})
MERGE (fetchRuntimeList:Function {name:"fetchRuntimeList",type:"function",language:"typescript",visibility:"exported",complexity:"moderate"})
MERGE (registerRuntime:Function {name:"registerRuntime",type:"function",language:"typescript",visibility:"exported",complexity:"simple"})
MERGE (sendHeartbeat:Function {name:"sendHeartbeat",type:"function",language:"typescript",visibility:"exported",complexity:"simple"})
MERGE (localRuntime:Type {id:"frontend/src/types/ids.ts::LocalRuntime",kind:"interface"})
MERGE (runtimeStatus:Type {id:"frontend/src/types/ids.ts::RuntimeStatus",kind:"type"})
MERGE (useStore:Symbol {id:"frontend/src/lib/store.ts::useStore",kind:"function"})
MERGE (self)-[:DEFINES]->(teamPanel)
MERGE (self)-[:IMPORTS]->(fetchRuntimeList)
MERGE (self)-[:IMPORTS]->(registerRuntime)
MERGE (self)-[:IMPORTS]->(sendHeartbeat)
MERGE (teamPanel)-[:CALLS]->(fetchRuntimeList)
MERGE (teamPanel)-[:CALLS]->(registerRuntime)
MERGE (teamPanel)-[:CALLS]->(sendHeartbeat)
MERGE (teamPanel)-[:CALLS]->(useStore)
MERGE (self)-[:USES_TYPE]->(localRuntime)
MERGE (self)-[:USES_TYPE]->(runtimeStatus)
@endcypher
*/
"use client";

// =====================================================================
// TeamPanel — group 页右栏 Team tab 内容 (运行时与 Agent 小队管理)
// =====================================================================
// 职责:
//   1. Runtime / Daemon 管理区:
//      - 挂载时 GET /api/v1/runtime (runtimeApi.fetchRuntimeList) 拉真实列表;
//        成功 → 用 API 数据渲染, 移除该区 "预览数据" / 行尾 "未接入" 徽标,
//        启用 注册 / 心跳 动作;
//        失败/超时 → 保留 store.localRuntimes seed 预览 + "未接入" 徽标,
//        全部动作保持禁用 (诚实原则 per 缺标比错标: 不生成演示执行状态
//        冒充真实记录)。
//      - 注册 (POST /api/v1/runtime/register) 与心跳
//        (POST /api/v1/runtime/{id}/heartbeat) 成功后刷新列表;
//        启动 / 停止 / 重启仍禁用 (宿主控制通道未接) + title 原因。
//   2. Worker / Router 小队区: store 无小队集合, 渲染本地 TEAM_SQUAD_PREVIEW
//      常量 (预览数据, 宿主 daemon 投影接入后替换)。
// =====================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Bot,
  Cpu,
  Play,
  Plus,
  RotateCw,
  Search,
  Square,
  UserMinus,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useStore } from "@/lib/store";
import type { LocalRuntime, RuntimeStatus } from "@/types/ids";
import { fetchRuntimeList, registerRuntime, sendHeartbeat } from "./runtimeApi";

type RuntimeAction = "start" | "stop" | "restart";
type SquadAction = "assign" | "recall";
type ApiState = "connecting" | "connected" | "unreachable";
type RuntimeFilter = "all" | "online" | "inactive";

interface TeamSquadRow {
  id: string;
  role: "worker" | "router";
  name: string;
  currentTask: string;
}

// 预览数据, 宿主 daemon 投影接入后替换 — store 尚无 Worker/Router 小队集合;
// 宿主小队目录接入后改为从 store 读取并删除本常量。
const TEAM_SQUAD_PREVIEW: TeamSquadRow[] = [
  { id: "sq-001", role: "worker", name: "Worker · 编码执行小队", currentTask: "上下文编译 · wt-001" },
  { id: "sq-002", role: "worker", name: "Worker · 验证小队", currentTask: "空闲 (预览)" },
  { id: "sq-003", role: "router", name: "Router · 任务路由小队", currentTask: "路由规划 · prj-stargate" },
];

const RUNTIME_ACTIONS: Array<{ action: RuntimeAction; label: string; icon: LucideIcon }> = [
  { action: "start", label: "启动", icon: Play },
  { action: "stop", label: "停止", icon: Square },
  { action: "restart", label: "重启", icon: RotateCw },
];

const SQUAD_ACTIONS: Array<{ action: SquadAction; label: string; icon: LucideIcon }> = [
  { action: "assign", label: "分配", icon: UserPlus },
  { action: "recall", label: "回收", icon: UserMinus },
];

const RUNTIME_STATUS_META: Record<RuntimeStatus, { label: string; cls: string }> = {
  online: { label: "在线", cls: "border-ok/40 text-ok bg-ok/10" },
  offline: { label: "离线", cls: "border-line text-ink-dim bg-bg-soft" },
  registered: { label: "已注册", cls: "border-info/40 text-info bg-info/10" },
  compromised: { label: "已入侵", cls: "border-err/40 text-err bg-err/10" },
  revoked: { label: "已吊销", cls: "border-line text-ink-dim bg-bg-soft" },
};

// 动作按钮未接入原因 (宿主控制通道就绪后接线真实命令并解除禁用)
const RUNTIME_ACTION_REASON = "宿主 daemon 控制通道未接入";
const SQUAD_ACTION_REASON = "宿主小队调度通道未接入";
// star-api-rest 不可达时的降级原因 (注册 / 心跳同样禁用)
const RUNTIME_API_UNREACHABLE_REASON = "star-api-rest 不可达 (预览数据, 未接入)";

export function TeamPanel() {
  const storeRuntimes = useStore((s) => s.localRuntimes);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isNarrowContainer, setIsNarrowContainer] = useState(false);

  // liveRuntimes === null 表示 API 列表尚未到达 (连接中/失败), 此时降级到 store 预览
  const [liveRuntimes, setLiveRuntimes] = useState<LocalRuntime[] | null>(null);
  const [apiState, setApiState] = useState<ApiState>("connecting");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [runtimeFilter, setRuntimeFilter] = useState<RuntimeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const connected = apiState === "connected";
  const runtimes = useMemo(
    () => (connected && liveRuntimes !== null ? liveRuntimes : storeRuntimes),
    [connected, liveRuntimes, storeRuntimes],
  );

  useEffect(() => {
    const el = panelRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = (width: number) => {
      if (width > 0) setIsNarrowContainer(width < 640);
    };
    updateWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchRuntimeList()
      .then((list) => {
        if (cancelled) return;
        setLiveRuntimes(list);
        setApiState("connected");
      })
      .catch(() => {
        if (cancelled) return;
        // 降级: 保留 store 预览数据 + 未接入徽标 + 动作禁用 (诚实原则)
        setApiState("unreachable");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshList = useCallback(async () => {
    const list = await fetchRuntimeList();
    setLiveRuntimes(list);
    setApiState("connected");
  }, []);

  const handleRegister = useCallback(async () => {
    if (busyAction) return;
    setBusyAction("register");
    setActionError(null);
    try {
      await registerRuntime();
      await refreshList();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }, [busyAction, refreshList]);

  const handleHeartbeat = useCallback(
    async (id: string) => {
      if (busyAction) return;
      setBusyAction(`heartbeat:${id}`);
      setActionError(null);
      try {
        await sendHeartbeat(id);
        await refreshList();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, refreshList],
  );

  const onlineCount = useMemo(
    () => runtimes.filter((r) => r.status === "online").length,
    [runtimes],
  );
  const workerCount = useMemo(
    () => TEAM_SQUAD_PREVIEW.filter((s) => s.role === "worker").length,
    [],
  );
  const routerCount = useMemo(
    () => TEAM_SQUAD_PREVIEW.filter((s) => s.role === "router").length,
    [],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasActiveFilter = runtimeFilter !== "all" || normalizedQuery.length > 0;

  const filteredRuntimes = useMemo(
    () =>
      runtimes.filter((runtime) => {
        if (runtimeFilter === "online" && runtime.status !== "online") return false;
        if (runtimeFilter === "inactive" && runtime.status === "online") return false;
        if (!normalizedQuery) return true;
        return [
          runtime.hostname,
          runtime.id,
          runtime.mount_root,
          runtime.bound_user_id,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      }),
    [runtimes, runtimeFilter, normalizedQuery],
  );

  const filteredSquads = useMemo(
    () =>
      TEAM_SQUAD_PREVIEW.filter((squad) => {
        if (!normalizedQuery) return true;
        return [squad.name, squad.currentTask, squad.role, squad.id]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      }),
    [normalizedQuery],
  );

  const resetFilters = useCallback(() => {
    setRuntimeFilter("all");
    setSearchQuery("");
  }, []);

  return (
    <div ref={panelRef} data-testid="team-panel" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-mute">TEAM</div>
          <h2 className="text-sm font-semibold text-ink">运行时与 Agent 小队</h2>
          <p className="mt-1 text-[10px] leading-relaxed text-ink-mute">
            Runtime / Daemon 与 Worker / Router 小队统一在团队管理；控制通道未接入前只读展示。
          </p>
        </div>
      </div>

      {/* 精简状态条: 在线节点数 + 小队统计 + 连接/预览徽标 */}
      <div
        data-testid="team-panel-status-strip"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg-soft/40 px-2.5 py-2"
      >
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            data-testid="team-panel-online-count"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-ok/30 bg-ok/10 px-2 py-0.5 font-mono font-semibold text-ok tabular-nums whitespace-nowrap"
          >
            在线节点 {onlineCount}/{runtimes.length}
          </span>
          <span
            data-testid="team-panel-squad-count"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-line bg-bg px-2 py-0.5 font-mono text-ink-dim tabular-nums whitespace-nowrap"
          >
            协作小队 {TEAM_SQUAD_PREVIEW.length} · W{workerCount}/R{routerCount}
          </span>
        </div>
        {connected ? (
          <span
            data-testid="team-panel-connection-badge"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-ok/40 bg-ok/10 px-2 py-0.5 text-[10px] font-medium text-ok whitespace-nowrap"
          >
            实时已连接
          </span>
        ) : (
          <span
            data-testid="team-panel-connection-badge"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-[10px] font-medium text-warn whitespace-nowrap"
            title={
              apiState === "unreachable"
                ? "后端 API 不可达 (GET /api/v1/runtime), 当前展示本地 seed 预览数据, 非授权服务端运行时事实; 接入前动作保持禁用"
                : "当前展示本地 seed 预览数据, 正在尝试接入 star-api-rest; 接入成功后替换为真实数据"
            }
          >
            预览数据
          </span>
        )}
      </div>

      {/* 本地筛选条 (只读视图过滤, 不改写 store/服务端状态) */}
      <div data-testid="team-panel-filters" className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[160px] flex-1">
          <Search
            size={12}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-mute"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="team-panel-search"
            aria-label="筛选 Runtime 节点或小队"
            placeholder="筛选主机名、挂载目录或小队…"
            className="w-full rounded-lg border border-line bg-bg pl-7 pr-7 py-1.5 text-[11px] text-ink outline-none focus:border-accent"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              data-testid="team-panel-search-clear"
              aria-label="清除搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-mute hover:text-ink"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ["all", "全部"],
              ["online", "仅在线"],
              ["inactive", "离线/待命"],
            ] as const
          ).map(([id, label]) => {
            const active = runtimeFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setRuntimeFilter(id)}
                data-testid={`team-panel-filter-${id}`}
                aria-pressed={active}
                className={`inline-flex shrink-0 items-center rounded-lg border px-2 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line bg-bg-soft/40 text-ink-dim hover:text-ink"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 响应式分栏卡片: Runtime/Daemon 节点 vs Worker/Router 小队 */}
      <div className={isNarrowContainer ? "grid grid-cols-1 gap-3" : "grid grid-cols-1 xl:grid-cols-2 gap-3"}>
        <section
          aria-label="Runtime / Daemon 管理"
          className="min-w-0 rounded-xl border border-line bg-bg-card p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Cpu size={13} className="text-accent shrink-0" />
              Runtime / Daemon
            </span>
            <span className="min-w-0 truncate font-normal text-ink-mute">
              {connected ? "star-api-rest /api/v1/runtime · 实时数据" : "store.localRuntimes · seed 预览"}
            </span>
            <span className="flex-1" />
            <button
              type="button"
              data-testid="team-action-register"
              onClick={handleRegister}
              disabled={!connected || busyAction !== null}
              aria-disabled={!connected || busyAction !== null}
              title={
                connected
                  ? "注册当前设备为 Runtime (POST /api/v1/runtime/register) 并刷新列表"
                  : `注册未接入：${RUNTIME_API_UNREACHABLE_REASON}`
              }
              className="inline-flex shrink-0 items-center gap-1 rounded border border-accent/50 px-2 py-1 text-[10px] text-accent whitespace-nowrap hover:bg-accent/10 disabled:cursor-not-allowed disabled:border-line disabled:text-ink-dim disabled:opacity-60"
            >
              <Plus size={10} />
              注册
            </button>
          </div>
          <div className="space-y-2">
            {runtimes.length === 0 && (
              <p
                data-testid="team-runtime-empty"
                className="rounded-lg border border-dashed border-line p-3 text-center text-[10px] text-ink-mute"
              >
                暂无 Runtime 记录
              </p>
            )}
            {runtimes.length > 0 && filteredRuntimes.length === 0 && (
              <div
                data-testid="team-runtime-filtered-empty"
                className="rounded-lg border border-dashed border-line p-3 text-center text-[10px] text-ink-mute space-y-1.5"
              >
                <p>无匹配的 Runtime 节点</p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    data-testid="team-panel-reset-filters"
                    className="inline-flex shrink-0 items-center rounded border border-line bg-bg px-2 py-0.5 text-[10px] text-accent whitespace-nowrap hover:border-accent"
                  >
                    重置筛选
                  </button>
                )}
              </div>
            )}
            {filteredRuntimes.map((runtime: LocalRuntime) => {
              const status = RUNTIME_STATUS_META[runtime.status];
              const statusLabel = connected ? status.label : "预览 · " + status.label;
              return (
                <div
                  key={runtime.id}
                  data-testid={`team-runtime-row-${runtime.id}`}
                  className="min-w-0 rounded-lg border border-line bg-bg-soft/40 p-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink"
                      title={`${runtime.hostname} · ${runtime.id}`}
                    >
                      {runtime.hostname}
                    </span>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] whitespace-nowrap ${status.cls}`}>
                      {statusLabel}
                    </span>
                    {!connected && (
                      <span className="shrink-0 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-[9px] text-warn whitespace-nowrap">
                        未接入
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="min-w-0 truncate font-mono text-[9px] text-ink-mute"
                      title="租约到期信息未由宿主投影提供"
                    >
                      租约到期 <span className="text-ink-dim">—</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        data-testid={`team-action-heartbeat-${runtime.id}`}
                        onClick={() => handleHeartbeat(runtime.id)}
                        disabled={!connected || busyAction !== null}
                        aria-disabled={!connected || busyAction !== null}
                        title={
                          connected
                            ? `发送心跳 (POST /api/v1/runtime/${runtime.id}/heartbeat) 并刷新列表`
                            : `心跳未接入：${RUNTIME_API_UNREACHABLE_REASON}`
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-info/50 px-1.5 py-0.5 text-[10px] text-info whitespace-nowrap hover:bg-info/10 disabled:cursor-not-allowed disabled:border-line disabled:text-ink-dim disabled:opacity-60"
                      >
                        <Activity size={10} />
                        心跳
                      </button>
                      {RUNTIME_ACTIONS.map(({ action, label, icon: Icon }) => (
                        <button
                          key={action}
                          type="button"
                          disabled
                          aria-disabled="true"
                          title={`${label}未接入：${RUNTIME_ACTION_REASON}`}
                          data-testid={`team-action-${action}-${runtime.id}`}
                          className="inline-flex shrink-0 cursor-not-allowed items-center gap-1 rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-dim opacity-60 whitespace-nowrap"
                        >
                          <Icon size={10} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {actionError && (
            <p
              data-testid="team-runtime-action-error"
              className="mt-1.5 rounded border border-err/30 bg-err/5 px-2 py-1 text-[9px] text-err"
            >
              操作失败：{actionError}（展示数据未变，未生成虚假执行状态）
            </p>
          )}
        </section>

        <section
          aria-label="Worker / Router 小队"
          className="min-w-0 rounded-xl border border-line bg-bg-card p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Bot size={13} className="text-accent shrink-0" />
              Worker / Router 小队
            </span>
            <span className="min-w-0 truncate font-normal text-ink-mute">
              本地预览常量 · 宿主投影接入后替换
            </span>
          </div>
          <div className="space-y-2">
            {filteredSquads.length === 0 && (
              <div
                data-testid="team-squad-filtered-empty"
                className="rounded-lg border border-dashed border-line p-3 text-center text-[10px] text-ink-mute space-y-1.5"
              >
                <p>无匹配的 Worker / Router 小队</p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex shrink-0 items-center rounded border border-line bg-bg px-2 py-0.5 text-[10px] text-accent whitespace-nowrap hover:border-accent"
                  >
                    重置筛选
                  </button>
                )}
              </div>
            )}
            {filteredSquads.map((squad) => (
              <div
                key={squad.id}
                data-testid={`team-squad-row-${squad.id}`}
                className="min-w-0 rounded-lg border border-line bg-bg-soft/40 p-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold whitespace-nowrap ${
                      squad.role === "worker"
                        ? "border-info/40 text-info bg-info/10"
                        : "border-warn/40 text-warn bg-warn/10"
                    }`}
                  >
                    {squad.role === "worker" ? "Worker" : "Router"}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink">{squad.name}</span>
                  <span className="shrink-0 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-[9px] text-warn whitespace-nowrap">
                    未接入
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate text-[10px] text-ink-mute">
                    当前任务 <span className="text-ink-dim">{squad.currentTask}</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {SQUAD_ACTIONS.map(({ action, label, icon: Icon }) => (
                      <button
                        key={action}
                        type="button"
                        disabled
                        aria-disabled="true"
                        title={`${label}未接入：${SQUAD_ACTION_REASON}`}
                        data-testid={`team-action-${action}-${squad.id}`}
                        className="inline-flex shrink-0 cursor-not-allowed items-center gap-1 rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-dim opacity-60 whitespace-nowrap"
                      >
                        <Icon size={10} />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <p className="rounded border border-dashed border-line px-2.5 py-1.5 text-[9px] leading-relaxed text-ink-mute">
        {connected
          ? "已接入 star-api-rest 数据通道：注册 / 心跳可用；启动 / 停止 / 重启与小队分配 / 回收仍待宿主控制通道接入。"
          : "控制通道未接入：启动 / 停止 / 重启 / 分配 / 回收按钮均不可用；接入前不生成演示执行状态，不冒充真实记录。"}
      </p>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Link href="/local-runtime" className="inline-flex items-center gap-1 text-[10px] text-accent whitespace-nowrap">
          管理 Runtime <ArrowUpRight size={10} />
        </Link>
        <Link href="/canvas" className="inline-flex items-center gap-1 text-[10px] text-accent whitespace-nowrap">
          管理小队关系 <ArrowUpRight size={10} />
        </Link>
        <Link href="/agents" className="inline-flex items-center gap-1 text-[10px] text-accent whitespace-nowrap">
          Agent 会话 <ArrowUpRight size={10} />
        </Link>
        <Link href="/remote" className="inline-flex items-center gap-1 text-[10px] text-accent whitespace-nowrap">
          远程协作 <ArrowUpRight size={10} />
        </Link>
      </div>
    </div>
  );
}
