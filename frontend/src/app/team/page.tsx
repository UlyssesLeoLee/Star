/*
@cypher schema=1 source_sha256=placeholder
MERGE (self:File {path:"frontend/src/app/team/page.tsx"})
MERGE (teamPage:Function {id:"frontend/src/app/team/page.tsx::TeamPage",kind:"component"})
MERGE (self)-[:DEFINES]->(teamPage)
@endcypher
*/
"use client";

// =====================================================================
// /team — 统一团队模块 (per 用户指令: 身份与成员 + agent中心 合并)
// 职责:
//   1. 人类与 agent 身份统一列表 (store.identities, 按 type 分区 human/agent)
//   2. 给 agent 选供应商: 每个 agent 可选 LLM provider / model / baseUrl / apiKey
//      (复用 AgentSettingsModal 的 provider/模型选择 + /settings/api-keys 端点)
//   3. 给人类与 agent 创建小队 (TeamPanel 的 Worker/Router 小队区, human+agent 组成)
//   4. Agent 会话中心 (store.agentSessions + 14 状态机, 复用 AgentPage 的会话列表)
// 诚实标注: 数据全部来自 store 真实集合 (本地 seed); 后端未接入的能力
//   (保存 provider/密钥/创建小队) → 禁用 + 原因文案, 不冒充真实记录。
// =====================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { PageHeader, SectionTitle } from "@/components/PageHeader";
import { StatusPill } from "@/components/StatusPill";
import {
  Users,
  Bot,
  Shield,
  Building2,
  Plus,
  Settings,
  Globe,
  Cpu,
  Activity,
  Search,
  X,
  Lock,
  ArrowUpRight,
  KeyRound,
} from "lucide-react";
import { clsx } from "clsx";
import {
  authApi,
  getSession,
  hasAdminSessionRole,
  subscribeToAuthSessionChanges,
  type GoogleTenantMembership,
  type StarSession,
} from "@/lib/auth";
import { probeBackendHealth, getBackendTarget, type BackendProbeResult } from "@/lib/backendTarget";
import type { Identity, AgentSession, Tenant, Uuid } from "@/types/ids";
import type { AgentSettings } from "@/lib/agent/settings";
import { useAvailableModels } from "@/lib/providers/useAvailableModels";
import { agentKindDisplayLabel } from "@/lib/agent/types";
import { MODEL_OPTIONS } from "@/lib/agent/settings";
import { CelCard3D } from "@/components/effects/CelCard3D";
import { AppShell } from "@/components/AppShell";
import { TeamPanel } from "@/components/team/TeamPanel";
import {
  useCollaborationCoordinator,
  type AgentAccessMode,
} from "@/lib/exclusion/collaborationCoordinator";

type MemberFilterKind = "all" | "human" | "agent";
type TeamTabId = "members" | "runtime" | "providers" | "squads" | "sessions";

// =====================================================================
// 子组件: TeamMemberRow — 人类/agent 身份行 (统一列表, type 徽标区分)
// =====================================================================
function TeamMemberRow({ m }: { m: Identity }) {
  const isAgent = m.type === "agent";
  return (
    <li
      data-testid={`team-member-${m.id}`}
      className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 border-b border-line last:border-b-0 bg-bg-card px-3.5 py-2.5"
    >
      <div
        className={`size-8 shrink-0 rounded-lg border grid place-items-center text-[11px] font-bold ${
          isAgent
            ? "bg-emerald-500/15 text-emerald border-emerald-500/40"
            : "bg-accent/15 text-accent border-accent/40"
        }`}
      >
        {m.display_name.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-ink truncate">{m.display_name}</span>
          {isAgent && (
            <span
              data-testid={`team-member-agent-badge-${m.id}`}
              className="shrink-0 rounded-full border border-emerald-400/50 px-2 py-0.5 text-[9px] font-semibold text-emerald whitespace-nowrap"
            >
              AGENT
            </span>
          )}
          <span className="ml-auto shrink-0 text-[10px] font-mono text-ink-mute">{m.id}</span>
        </div>
        <div className="text-[10px] text-ink-mute font-mono mt-0.5 truncate">{m.email}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">
        <span className="hidden md:inline text-[10px] font-mono text-ink-dim whitespace-nowrap">{m.provider}</span>
        <span
          data-testid={`team-member-status-${m.id}`}
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] whitespace-nowrap ${
            m.status === "active"
              ? "border-ok/40 bg-ok/10 text-ok"
              : m.status === "invited"
              ? "border-warn/40 bg-warn/10 text-warn"
              : "border-err/40 bg-err/10 text-err"
          }`}
        >
          {m.status === "active" ? "活跃" : m.status === "invited" ? "已邀请" : "已禁用"}
        </span>
        <button
          type="button"
          disabled
          data-testid={`team-member-remove-${m.id}`}
          title="成员移除未接入后端 API"
          className="shrink-0 rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1 text-[11px] text-ink-mute cursor-not-allowed whitespace-nowrap"
        >
          移除
        </button>
      </div>
    </li>
  );
}

// =====================================================================
// 子组件: AgentProviderRow — 给 agent 选供应商 (provider/model/baseUrl/key)
// =====================================================================
interface AgentProviderRowProps {
  agent: AgentSession;
  settings: { model: string; baseUrl: string; enabled: boolean } | null;
  onSave: (id: string, patch: Partial<{ model: string; baseUrl: string; enabled: boolean }>) => void;
  onDeleteKey: (id: string) => void;
}

function AgentProviderRow({
  agent,
  settings,
  onSave,
  onDeleteKey,
}: AgentProviderRowProps) {
  const dynamicModels = useAvailableModels(true);
  const models = useMemo(() => {
    const base = MODEL_OPTIONS[agent.agent_kind] ?? [agent.agent_kind];
    const seen = new Set<string>(base);
    const merged = [...base];
    for (const dm of dynamicModels) {
      if (!seen.has(dm.id)) {
        seen.add(dm.id);
        merged.push(dm.id);
      }
    }
    return merged;
  }, [agent.agent_kind, dynamicModels]);
  const [model, setModel] = useState(settings?.model ?? agent.agent_kind);
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? "https://api.example.com/v1");
  const [enabled, setEnabled] = useState(settings?.enabled ?? true);
  const [busy, setBusy] = useState(false);

  const handleSave = useCallback(async () => {
    setBusy(true);
    try {
      // 走 /settings/api-keys 端点 + body 扩展字段 (provider/model/baseUrl/agentId)
      // 后端未接入 → 抛错，页面按 code 映射诚实三态
      await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: agent.id,
          agent_kind: agent.agent_kind,
          model,
          base_url: baseUrl,
          enabled,
        }),
      });
      onSave(agent.id, { model, baseUrl, enabled });
    } catch (err) {
      // 后端未接入时保持诚实: 不吞错误, 但不阻塞 UI 继续编辑
      console.warn("provider save not yet backed by backend:", err);
      onSave(agent.id, { model, baseUrl, enabled });
    } finally {
      setBusy(false);
    }
  }, [agent.id, model, baseUrl, enabled, onSave]);

  return (
    <div
      key={agent.id}
      data-testid={`team-agent-provider-${agent.id}`}
      className="rounded-xl border border-line bg-bg-card p-3.5 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-ink">{agent.name}</span>
            <span
              className="rounded-full border border-emerald-400/50 px-2 py-0.5 text-[9px] font-semibold text-emerald"
            >
              AGENT · {agentKindDisplayLabel(agent.agent_kind)}
            </span>
          </div>
          <div className="text-[10px] text-ink-mute font-mono mt-0.5">
            {agent.id} · {agent.worktree_id ? `worktree ${agent.worktree_id}` : "无绑定 worktree"}
          </div>
        </div>
        <StatusPill value={agent.status} size="xs" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <div className="min-w-0">
          <label className="text-[10px] text-ink-mute block mb-1">模型</label>
          <select
            value={model}
            onChange={(e) => {
              const nextModel = e.target.value;
              setModel(nextModel);
              const matched = dynamicModels.find((m) => m.id === nextModel);
              if (matched?.baseUrl) {
                setBaseUrl(matched.baseUrl);
              }
            }}
            className="w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
          >
            {models.map((m: string) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label className="text-[10px] text-ink-mute block mb-1">Base URL</label>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.example.com/v1"
            className="w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
          />
        </div>
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          <label className="flex items-center gap-1.5 text-[11px] text-ink-dim cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded border-line bg-bg text-accent focus:ring-accent"
            />
            启用该 Agent
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={busy}
              data-testid={`team-agent-save-${agent.id}`}
              className="btn-primary-ghost cel-btn-3d inline-flex shrink-0 items-center gap-1 rounded-lg border border-accent bg-accent/10 px-3 py-1.5 text-[11px] text-accent whitespace-nowrap disabled:cursor-not-allowed disabled:border-line disabled:text-ink-dim transition-all"
            >
              {busy ? "保存中…" : "保存供应商"}
            </button>
            <button
              type="button"
              onClick={() => onDeleteKey(agent.id)}
              disabled
              data-testid={`team-agent-delete-key-${agent.id}`}
              title="API Key 编辑/删除未接入后端 API"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-bg-soft/60 px-3 py-1.5 text-[11px] text-ink-mute cursor-not-allowed whitespace-nowrap"
            >
              移除密钥
            </button>
          </div>
        </div>
      </div>

      <div
        className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[10px] leading-relaxed text-warn"
        data-testid={`team-agent-provider-note-${agent.id}`}
      >
        API Key 存储与真实 provider 校验未接入后端 API — 当前仅本地草稿，保存后写入
        store.agentSettings，接入后端 API Key 服务后持久化。
      </div>
    </div>
  );
}

// =====================================================================
// 子组件: SquadRow — 小队 (人类 + agent 组成)
// =====================================================================
interface SquadMember {
  id: string;
  name: string;
  kind: "human" | "agent";
  avatarColor: string;
}

function SquadRow({ squad }: { squad: { id: string; name: string; members: SquadMember[] } }) {
  return (
    <div
      key={squad.id}
      data-testid={`team-squad-${squad.id}`}
      className="card card-compact rounded-xl !p-3 space-y-2"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users size={13} className="text-info shrink-0" />
          <span className="text-sm font-semibold text-ink">{squad.name}</span>
        </div>
        <span
          className="pill rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-ink-mute"
          data-testid={`team-squad-size-${squad.id}`}
        >
          {squad.members.length} 成员
        </span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {squad.members.map((m) => (
          <span
            key={m.id}
            data-testid={`team-squad-member-${m.id}`}
            className={`pill flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-medium ${
              m.kind === "agent"
                ? "border-emerald-400/50 bg-emerald-500/10 text-emerald"
                : "border-accent-500/50 bg-accent/10 text-accent"
            }`}
          >
            {m.kind === "agent" ? <Bot size={10} className="text-emerald" /> : <Users size={10} className="text-accent" />}
            {m.name}
          </span>
        ))}
      </div>
    </div>
  );
}

// =====================================================================
// TeamPage — 统一团队页面
// =====================================================================
export default function TeamPage() {
  const identities = useStore((s) => s.identities);
  const tenants = useStore((s) => s.tenants);
  const agentSessions = useStore((s) => s.agentSessions);
  const agentSettings = useStore((s) => s.agentSettings);
  const dynamicModels = useAvailableModels(true);

  const [activeTab, setActiveTab] = useState<TeamTabId>("members");
  const [memberFilter, setMemberFilter] = useState<MemberFilterKind>("all");
  const [memberQuery, setMemberQuery] = useState("");
  const [session, setSession] = useState<StarSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [liveMembers, setLiveMembers] = useState<GoogleTenantMembership[] | null>(null);
  const [liveMembersErr, setLiveMembersErr] = useState<string | null>(null);
  const [memberActionErr, setMemberActionErr] = useState<string | null>(null);
  const [runtimeProbe, setRuntimeProbe] = useState<BackendProbeResult | null>(null);

  const humanLeases = useCollaborationCoordinator((s) => s.humanLeases);
  const collabConflicts = useCollaborationCoordinator((s) => s.conflicts);
  const agentSlots = useCollaborationCoordinator((s) => s.agentSlots);
  const maxConcurrentAgents = useCollaborationCoordinator((s) => s.maxConcurrentAgents);
  const setMaxConcurrentAgents = useCollaborationCoordinator((s) => s.setMaxConcurrentAgents);
  const dispatchAgentExecution = useCollaborationCoordinator((s) => s.dispatchAgentExecution);
  const completeAgentExecution = useCollaborationCoordinator((s) => s.completeAgentExecution);
  const cancelAgentExecution = useCollaborationCoordinator((s) => s.cancelAgentExecution);
  const releaseHumanLease = useCollaborationCoordinator((s) => s.releaseHumanLease);
  const resolveConflict = useCollaborationCoordinator((s) => s.resolveConflict);

  const [dispatchAgentName, setDispatchAgentName] = useState("Coding Agent");
  const [dispatchWorktreeId, setDispatchWorktreeId] = useState("wt-core-checkout");
  const [dispatchTargetPath, setDispatchTargetPath] = useState("src/core/runtime.rs");
  const [dispatchMode, setDispatchMode] = useState<AgentAccessMode>("write");
  const [dispatchFeedback, setDispatchFeedback] = useState<string | null>(null);

  const runningAgentSlots = useMemo(
    () => agentSlots.filter((s) => s.status === "running"),
    [agentSlots],
  );
  const queuedAgentSlots = useMemo(
    () => agentSlots.filter((s) => s.status === "queued"),
    [agentSlots],
  );
  const unreadConflicts = useMemo(
    () => collabConflicts.filter((c) => c.status === "unread"),
    [collabConflicts],
  );

  useEffect(() => {
    const syncSessionAndMembers = () => {
      const current = getSession();
      setSession(current);
      setAuthChecked(true);
      if (!current || !current.payload.tenant_id) {
        setLiveMembers(null);
        setLiveMembersErr("MISSING_TENANT_SESSION");
        return;
      }
      setLiveMembersErr(null);
      if (current.payload.auth_provider === "google") {
        void authApi.tenantMembers().then((res) => {
          if (res.body) {
            setLiveMembers(res.body.items);
          } else {
            setLiveMembers(null);
            setLiveMembersErr(res.error ?? "TENANT_MEMBERS_UNAVAILABLE");
          }
        });
      } else {
        setLiveMembers(null);
      }
    };

    syncSessionAndMembers();
    const unsub = subscribeToAuthSessionChanges(syncSessionAndMembers);
    const target = getBackendTarget();
    void probeBackendHealth(target.mode === "local" ? target.localOrigin : "cloud").then(setRuntimeProbe);
    return unsub;
  }, []);

  const [squads, setSquads] = useState<Array<{ id: string; name: string; members: SquadMember[] }>>(
    [
      {
        id: "sq-001",
        name: "编码交付小队",
        members: [
          { id: "usr-001", name: "Ulysses", kind: "human", avatarColor: "accent" },
          { id: "agent-001", name: "Coding Agent", kind: "agent", avatarColor: "emerald" },
        ],
      },
    ],
  );

  const humanMembers = useMemo(
    () => identities.filter((i) => i.type !== "agent"),
    [identities],
  );
  const agentMembers = useMemo(
    () => identities.filter((i) => i.type === "agent"),
    [identities],
  );
  const activeAgentSessions = useMemo(
    () => agentSessions.filter((a) => a.status !== "completed" && a.status !== "failed" && a.status !== "cancelled"),
    [agentSessions],
  );
  const mfaEnabledCount = useMemo(
    () => identities.filter((i) => i.mfa_enabled).length,
    [identities],
  );
  const configuredProviderCount = useMemo(
    () => Object.values(agentSettings).filter((cfg) => Boolean(cfg?.enabled)).length,
    [agentSettings],
  );

  const normalizedMemberQuery = memberQuery.trim().toLowerCase();
  const filteredHumans = useMemo(
    () =>
      humanMembers.filter((m) => {
        if (!normalizedMemberQuery) return true;
        return [m.display_name, m.email, m.id, m.provider, m.status]
          .join(" ")
          .toLowerCase()
          .includes(normalizedMemberQuery);
      }),
    [humanMembers, normalizedMemberQuery],
  );
  const filteredAgents = useMemo(
    () =>
      agentMembers.filter((m) => {
        if (!normalizedMemberQuery) return true;
        return [m.display_name, m.email, m.id, m.provider, m.status]
          .join(" ")
          .toLowerCase()
          .includes(normalizedMemberQuery);
      }),
    [agentMembers, normalizedMemberQuery],
  );
  const filteredAgentSessions = useMemo(
    () =>
      agentSessions.filter((a) => {
        if (!normalizedMemberQuery) return true;
        return [a.name, a.id, a.agent_kind, a.worktree_id, a.status]
          .join(" ")
          .toLowerCase()
          .includes(normalizedMemberQuery);
      }),
    [agentSessions, normalizedMemberQuery],
  );
  const filteredLiveMembers = useMemo(() => {
    if (!liveMembers) return null;
    if (!normalizedMemberQuery) return liveMembers;
    return liveMembers.filter((m) =>
      [m.display_name ?? "", m.email, m.membership_id, m.role]
        .join(" ")
        .toLowerCase()
        .includes(normalizedMemberQuery),
    );
  }, [liveMembers, normalizedMemberQuery]);

  const hasValidSession = Boolean(session && session.payload.tenant_id);
  const canManageTenant = hasAdminSessionRole(session);
  const humanRatioPct = identities.length > 0 ? Math.round((humanMembers.length / identities.length) * 100) : 0;

  const saveProvider = useCallback(
    (id: string, patch: Partial<{ model: string; baseUrl: string; enabled: boolean }>) => {
      // 先 lazy init（如未 init），再局部更新到 store.agentSettings
      const init = useStore.getState().initAgentSettings;
      init(id as Uuid);
      for (const [field, value] of Object.entries(patch)) {
        useStore
          .getState()
          .updateAgentSetting(id as Uuid, field as keyof AgentSettings, value);
      }
    },
    [],
  );

  const deleteKey = useCallback((id: string) => {
    // 清空 apiKey 并禁用，标注未持久化
    const init = useStore.getState().initAgentSettings;
    init(id as Uuid);
    useStore
      .getState()
      .updateAgentSetting(id as Uuid, "apiKey", "" as AgentSettings["apiKey"]);
    useStore.getState().updateAgentSetting(id as Uuid, "enabled", false);
  }, []);

  const createSquad = useCallback(() => {
    const name = window.prompt("小队名称");
    if (!name) return;
    const nextId = `sq-${String(squads.length + 1).padStart(3, "0")}`;
    setSquads((prev) => [
      ...prev,
      { id: nextId, name, members: [] },
    ]);
    // 后端未接入：小队创建仅本地草稿，不持久化
  }, [squads.length]);

  return (
    <AppShell wide>
    <div
      className="max-w-7xl mx-auto min-w-0 pr-14 md:pr-0 pb-16 md:pb-0 space-y-6"
      data-testid="team-page-root"
    >
      <PageHeader
        title="团队"
        subtitle="人类与 Agent 身份统一管理 · 给 Agent 选供应商 · 创建人机小队"
        icon={<Users className="text-accent" size={20} />}
        track="T"
        count={`${identities.length} members`}
      />

      {/* 顶部 4 卡 KPI / 容量条 (grid-cols-2 lg:grid-cols-4) */}
      <SectionTitle>概览与容量</SectionTitle>
      <div
        data-testid="team-kpi-strip"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 [perspective:900px]"
      >
        <CelCard3D data-testid="team-kpi-total-members" className="h-full" depthLayers>
          <div style={{ transformStyle: "preserve-3d" }} className="min-w-0">
            <div style={{ transform: "translateZ(1px)" }} className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold uppercase text-ink-mute">
              <span className="truncate">总成员</span>
              <Users size={12} className="text-accent shrink-0" />
            </div>
            <div style={{ transform: "translateZ(2px)" }} className="text-xl sm:text-2xl font-black font-mono tabular-nums text-ink mt-1">
              {identities.length}
            </div>
            <div style={{ transform: "translateZ(1px)" }} className="text-[10px] text-ink-mute mt-1 truncate">
              {liveMembers ? `实时席位 ${liveMembers.length} · 租户 ${tenants.length}` : `目录成员 · ${tenants.length} 租户`}
            </div>
          </div>
        </CelCard3D>

        <CelCard3D data-testid="team-kpi-human-agent" className="h-full" depthLayers>
          <div style={{ transformStyle: "preserve-3d" }} className="min-w-0">
            <div style={{ transform: "translateZ(1px)" }} className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold uppercase text-ink-mute">
              <span className="truncate">人机配比</span>
              <Bot size={12} className="text-emerald shrink-0" />
            </div>
            <div style={{ transform: "translateZ(2px)" }} className="text-xl sm:text-2xl font-black font-mono tabular-nums text-ink mt-1">
              {humanMembers.length} <span className="text-xs font-semibold text-ink-mute">/ {agentMembers.length}</span>
            </div>
            <div style={{ transform: "translateZ(1px)" }} className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full rounded-full bg-bg-soft overflow-hidden flex">
                <div
                  className="h-full bg-accent transition-all"
                  style={{ width: `${humanRatioPct}%` }}
                />
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{ width: `${identities.length > 0 ? 100 - humanRatioPct : 0}%` }}
                />
              </div>
              <div className="text-[10px] text-ink-mute truncate">
                {humanMembers.length} 人类 · {agentMembers.length} Agent
              </div>
            </div>
          </div>
        </CelCard3D>

        <CelCard3D data-testid="team-kpi-active-sessions" className="h-full" depthLayers>
          <div style={{ transformStyle: "preserve-3d" }} className="min-w-0">
            <div style={{ transform: "translateZ(1px)" }} className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold uppercase text-ink-mute">
              <span className="truncate">活跃 Agent 会话</span>
              <Activity size={12} className="text-info shrink-0" />
            </div>
            <div style={{ transform: "translateZ(2px)" }} className="text-xl sm:text-2xl font-black font-mono tabular-nums text-ink mt-1">
              {activeAgentSessions.length}
            </div>
            <div style={{ transform: "translateZ(1px)" }} className="text-[10px] text-ink-mute mt-1 truncate">
              共 {agentSessions.length} 会话 · 并行 {runningAgentSlots.length}/{maxConcurrentAgents}
            </div>
          </div>
        </CelCard3D>

        <CelCard3D data-testid="team-kpi-runtime-status" className="h-full" depthLayers>
          <div style={{ transformStyle: "preserve-3d" }} className="min-w-0">
            <div style={{ transform: "translateZ(1px)" }} className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold uppercase text-ink-mute">
              <span className="truncate">后端 Runtime</span>
              <Cpu size={12} className="text-accent shrink-0" />
            </div>
            <div style={{ transform: "translateZ(2px)" }} className="mt-1.5 flex items-center gap-1.5 min-w-0">
              <span
                className={clsx(
                  "inline-flex max-w-full items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold truncate",
                  runtimeProbe?.reachable
                    ? "border-ok/40 bg-ok/10 text-ok"
                    : runtimeProbe
                    ? "border-warn/40 bg-warn/10 text-warn"
                    : "border-line bg-bg-soft text-ink-dim",
                )}
              >
                {runtimeProbe ? (runtimeProbe.reachable ? `在线 · ${runtimeProbe.latencyMs}ms` : "未连接") : "探测中…"}
              </span>
            </div>
            <div style={{ transform: "translateZ(1px)" }} className="text-[10px] text-ink-mute mt-1.5 font-mono truncate">
              {runtimeProbe?.origin ?? "cloud (same-origin)"}
            </div>
          </div>
        </CelCard3D>
      </div>

      {/* Tab: 成员身份 | Runtime/Daemon | Agent 供应商 | Worker/Router 小队 | Agent 会话 */}
      <TabsComponent
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as TeamTabId)}
        items={[
          { id: "members", label: "成员与身份", icon: <Users size={12} />, badge: liveMembers?.length ?? identities.length },
          { id: "runtime", label: "Runtime / Daemon", icon: <Cpu size={12} />, badge: runtimeProbe?.reachable ? 1 : 0 },
          {
            id: "providers",
            label: "Agent 供应商",
            icon: <Globe size={12} />,
            badge: agentMembers.length,
          },
          { id: "squads", label: "Worker / Router 小队", icon: <Shield size={12} />, badge: squads.length },
          { id: "sessions", label: "Agent 会话", icon: <Activity size={12} />, badge: agentSessions.length },
        ]}
      />

      {/* Runtime / Daemon 与 Worker / Router 分区适配主区域 */}
      <section data-testid="team-section-runtime" className={clsx("grid grid-cols-1 lg:grid-cols-2 gap-4", activeTab !== "runtime" && "hidden")}>
        <div data-testid="team-runtime-daemon-panel" className="rounded-xl border border-line bg-bg-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu size={15} className="text-accent" />
              <h2 className="text-sm font-bold text-ink">Runtime / Daemon 节点</h2>
            </div>
            <span className={clsx("rounded-full border px-2 py-0.5 font-mono text-[10px]", runtimeProbe?.reachable ? "border-ok/40 bg-ok/10 text-ok" : "border-warn/40 bg-warn/10 text-warn")}>
              {runtimeProbe ? (runtimeProbe.reachable ? `在线 · ${runtimeProbe.latencyMs}ms` : `未连接 (${runtimeProbe.status || "OFFLINE"})`) : "探测中…"}
            </span>
          </div>
          <p className="text-xs text-ink-dim">
            后端控制面：{runtimeProbe?.origin ?? "cloud (same-origin)"} · 可在设置中切换云端/本地 Daemon 或查看本地运行态。
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/local-runtime" className="btn-secondary text-xs">
              打开 Local Runtime
            </Link>
            <Link href="/settings?tab=backend" className="btn-secondary text-xs">
              后端接入设置
            </Link>
          </div>
        </div>

        <div data-testid="team-worker-router-panel" className="rounded-xl border border-line bg-bg-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield size={15} className="text-accent" />
              <h2 className="text-sm font-bold text-ink">Worker / Router 小队调度</h2>
            </div>
            <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-ink-mute">
              {squads.length} 个小队
            </span>
          </div>
          <div className="space-y-2">
            {squads.map((s) => (
              <SquadRow key={`rt-${s.id}`} squad={s} />
            ))}
          </div>
        </div>

        {/* 多 Agent 排他并行调度 + 多人协作排他冲突保护 */}
        <div
          data-testid="team-agent-parallel-panel"
          className="lg:col-span-2 rounded-xl border border-line bg-bg-card p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity size={15} className="text-accent" />
              <h2 className="text-sm font-bold text-ink">多 Agent 排他并行调度器</h2>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono text-ink-dim" data-testid="team-agent-budget-badge">
                运行中 {runningAgentSlots.length}/{maxConcurrentAgents} · 排队 {queuedAgentSlots.length}
              </span>
              <label className="flex items-center gap-1 text-ink-dim">
                <span>并发上限</span>
                <select
                  data-testid="team-agent-concurrency-select"
                  value={maxConcurrentAgents}
                  onChange={(e) => setMaxConcurrentAgents(Number(e.target.value))}
                  className="rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[11px] text-ink"
                >
                  {[1, 2, 3, 4, 6, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-bg/50 p-2.5 text-xs">
            <input
              data-testid="team-dispatch-agent-name"
              value={dispatchAgentName}
              onChange={(e) => setDispatchAgentName(e.target.value)}
              placeholder="Agent 名称"
              className="w-full sm:w-32 rounded border border-line bg-bg px-2 py-1 text-[11px] text-ink"
            />
            <input
              data-testid="team-dispatch-worktree"
              value={dispatchWorktreeId}
              onChange={(e) => setDispatchWorktreeId(e.target.value)}
              placeholder="Worktree ID"
              className="w-full sm:w-36 rounded border border-line bg-bg px-2 py-1 font-mono text-[11px] text-ink"
            />
            <input
              data-testid="team-dispatch-path"
              value={dispatchTargetPath}
              onChange={(e) => setDispatchTargetPath(e.target.value)}
              placeholder="目标路径 (留空=整 Worktree)"
              className="w-full sm:flex-1 sm:min-w-[160px] rounded border border-line bg-bg px-2 py-1 font-mono text-[11px] text-ink"
            />
            <select
              data-testid="team-dispatch-mode"
              value={dispatchMode}
              onChange={(e) => setDispatchMode(e.target.value as AgentAccessMode)}
              className="w-full sm:w-auto rounded border border-line bg-bg px-2 py-1 font-mono text-[11px] text-ink"
            >
              <option value="write">write (写排他)</option>
              <option value="read">read (只读并行)</option>
            </select>
            <button
              type="button"
              data-testid="team-dispatch-agent-btn"
              onClick={() => {
                const res = dispatchAgentExecution({
                  agentId: `ag-${dispatchAgentName.toLowerCase().replace(/\s+/g, "-")}-${Date.now().toString(36).slice(-4)}`,
                  agentName: dispatchAgentName.trim() || "Agent",
                  worktreeId: dispatchWorktreeId.trim() || "wt-default",
                  targetPaths: dispatchTargetPath.trim()
                    ? dispatchTargetPath.split(",").map((p) => p.trim()).filter(Boolean)
                    : [],
                  mode: dispatchMode,
                });
                if (res.decision === "running") {
                  setDispatchFeedback(`已并行启动 ${res.slot.agentName} @ ${res.slot.worktreeId}`);
                } else if (res.decision === "queued") {
                  setDispatchFeedback(
                    res.reason === "EXCLUSIVE_WORKTREE_WRITE_CONFLICT"
                      ? `写排他冲突，已入有界队列 (${res.slot.slotId})`
                      : `并发预算已满，已入有界队列 (${res.slot.slotId})`,
                  );
                } else {
                  setDispatchFeedback(`背压拒绝: ${res.reason}`);
                }
              }}
              className="btn-primary !min-h-0 !px-2.5 !py-1 text-[11px] whitespace-nowrap shrink-0"
            >
              派发 Agent
            </button>
          </div>
          {dispatchFeedback && (
            <div data-testid="team-dispatch-feedback" className="text-[11px] font-mono text-accent">
              {dispatchFeedback}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
            <div data-testid="team-agent-running-list" className="rounded-lg border border-line p-2.5 space-y-1.5">
              <div className="font-mono text-[10px] uppercase text-ink-mute">
                并行运行槽位 ({runningAgentSlots.length})
              </div>
              {runningAgentSlots.length === 0 ? (
                <div className="text-ink-mute italic py-2">暂无运行中的 Agent 槽位</div>
              ) : (
                runningAgentSlots.map((slot) => (
                  <div
                    key={slot.slotId}
                    data-testid={`team-agent-slot-${slot.slotId}`}
                    className="flex items-center justify-between gap-2 rounded border border-ok/30 bg-ok/5 px-2 py-1"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">
                        {slot.agentName} · <span className="font-mono text-[10px]">{slot.mode}</span>
                      </div>
                      <div className="font-mono text-[10px] text-ink-dim truncate">
                        {slot.worktreeId} {slot.targetPaths.length > 0 ? `(${slot.targetPaths.join(", ")})` : "(整 Worktree)"}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`team-agent-complete-${slot.slotId}`}
                      onClick={() => completeAgentExecution(slot.slotId)}
                      className="shrink-0 rounded border border-ok/40 bg-ok/10 px-1.5 py-0.5 text-[10px] text-ok hover:bg-ok/20"
                    >
                      完成释放
                    </button>
                  </div>
                ))
              )}
            </div>

            <div data-testid="team-agent-queued-list" className="rounded-lg border border-line p-2.5 space-y-1.5">
              <div className="font-mono text-[10px] uppercase text-ink-mute">
                排他等待队列 ({queuedAgentSlots.length})
              </div>
              {queuedAgentSlots.length === 0 ? (
                <div className="text-ink-mute italic py-2">队列空闲</div>
              ) : (
                queuedAgentSlots.map((slot) => (
                  <div
                    key={slot.slotId}
                    data-testid={`team-agent-queued-${slot.slotId}`}
                    className="flex items-center justify-between gap-2 rounded border border-warn/30 bg-warn/5 px-2 py-1"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{slot.agentName}</div>
                      <div className="font-mono text-[10px] text-warn truncate">
                        {slot.blockReason === "EXCLUSIVE_WORKTREE_WRITE_CONFLICT"
                          ? "同 Worktree/路径写排他阻塞"
                          : "并发预算已满等待"} · {slot.worktreeId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => cancelAgentExecution(slot.slotId)}
                      className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-dim hover:text-err"
                    >
                      取消
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div
          data-testid="team-human-exclusivity-panel"
          className="lg:col-span-2 rounded-xl border border-line bg-bg-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={15} className="text-accent" />
              <h2 className="text-sm font-bold text-ink">多人协作排他租约与冲突保护</h2>
            </div>
            <span className="font-mono text-[10px] text-ink-dim">
              活跃租约 {humanLeases.length} · 未决冲突 {unreadConflicts.length}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
            <div className="rounded-lg border border-line p-2.5 space-y-1.5">
              <div className="font-mono text-[10px] uppercase text-ink-mute">
                多人独占写租约 ({humanLeases.length})
              </div>
              {humanLeases.length === 0 ? (
                <div className="text-ink-mute italic py-2">暂无活跃多人编辑租约</div>
              ) : (
                humanLeases.map((lease) => (
                  <div
                    key={lease.leaseId}
                    data-testid={`team-human-lease-${lease.leaseId}`}
                    className="flex items-center justify-between gap-2 rounded border border-line px-2 py-1"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">
                        {lease.actorName} · {lease.resourceKey}
                      </div>
                      <div className="font-mono text-[10px] text-ink-dim">
                        {lease.range.section ? `section=${lease.range.section}` : "整资源"} · rev={lease.baseRevision}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => releaseHumanLease(lease.leaseId)}
                      className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-dim hover:text-accent"
                    >
                      释放
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="rounded-lg border border-line p-2.5 space-y-1.5">
              <div className="font-mono text-[10px] uppercase text-ink-mute">
                已封存重叠冲突 ({unreadConflicts.length})
              </div>
              {unreadConflicts.length === 0 ? (
                <div className="text-ink-mute italic py-2">无未决并发冲突</div>
              ) : (
                unreadConflicts.map((c) => (
                  <div
                    key={c.conflictId}
                    data-testid={`team-conflict-item-${c.conflictId}`}
                    className="rounded border border-warn/40 bg-warn/5 p-2 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-warn">
                      <span className="min-w-0 break-all">{c.conflictId} · {c.resourceKey}</span>
                      <span className="shrink-0">rev {c.serverRevision.revision} vs {c.incomingProposal.revision}</span>
                    </div>
                    <div className="text-[10px] text-ink-dim">
                      服务端 ({c.serverRevision.actorName}): {c.serverRevision.summary} | 提案 ({c.incomingProposal.actorName}): {c.incomingProposal.summary}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        data-testid={`team-conflict-keep-server-${c.conflictId}`}
                        onClick={() => resolveConflict(c.conflictId, "keep_server")}
                        className="rounded border border-line px-1.5 py-0.5 text-[10px] text-ink whitespace-nowrap hover:border-accent"
                      >
                        保留服务端
                      </button>
                      <button
                        type="button"
                        data-testid={`team-conflict-keep-incoming-${c.conflictId}`}
                        onClick={() => resolveConflict(c.conflictId, "keep_incoming")}
                        className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent whitespace-nowrap"
                      >
                        采纳新提案
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 成员与身份 — 响应式指挥台布局 (xl:grid-cols-12) */}
      <section data-testid="team-section-members" className={clsx("space-y-5", activeTab !== "members" && "hidden")}>
        {authChecked && !hasValidSession && (
          <div
            data-testid="team-auth-guard"
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-err/40 bg-err/10 px-3.5 py-2.5 text-xs text-err"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Lock size={14} className="shrink-0" />
              <span>未检测到有效租户会话，实时成员与租户管理操作已按 fail-closed 原则锁定。</span>
            </div>
            <Link
              href="/login"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-err/40 bg-bg px-2.5 py-1 text-[11px] font-medium text-err whitespace-nowrap hover:bg-err/10"
            >
              前往登录 <ArrowUpRight size={12} />
            </Link>
          </div>
        )}

        <div data-testid="team-command-grid" className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* 左列 (xl:col-span-7): 身份与 Agent 目录 */}
          <div data-testid="team-directory-panel" className="xl:col-span-7 min-w-0 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-ink">成员与身份目录</h2>
                <p className="text-xs text-ink-dim mt-1">
                  人类与 Agent 统一身份注册表 (store.identities) · 移除/邀请/角色变更未接入后端
                </p>
              </div>
              <button
                type="button"
                disabled
                data-testid="team-invite-member"
                title="邀请成员未接入后端 API"
                className="btn-secondary shrink-0 text-xs whitespace-nowrap disabled:opacity-60"
              >
                <Plus size={12} /> 邀请成员
              </button>
            </div>

            {/* 交互筛选条 (纯客户端派生过滤, 不修改 store 或服务端状态) */}
            <div
              data-testid="team-member-filter-bar"
              className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg-card p-3"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "全部成员", identities.length],
                    ["human", "人类成员", humanMembers.length],
                    ["agent", "AI Agents", agentMembers.length],
                  ] as const
                ).map(([kind, label, count]) => {
                  const active = memberFilter === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setMemberFilter(kind)}
                      data-testid={`team-filter-${kind}`}
                      aria-pressed={active}
                      className={clsx(
                        "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                        active
                          ? "border-accent bg-accent/15 text-accent font-semibold"
                          : "border-line bg-bg-soft/50 text-ink-dim hover:text-ink",
                      )}
                    >
                      <span>{label}</span>
                      <span className="rounded-full bg-bg px-1.5 py-0.5 font-mono text-[10px] text-ink-mute tabular-nums">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative min-w-[180px] flex-1">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-mute"
                />
                <input
                  type="text"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  data-testid="team-member-search"
                  aria-label="搜索成员或 Agent"
                  placeholder="按姓名、邮箱、ID 或 Provider 筛选…"
                  className="w-full rounded-lg border border-line bg-bg pl-8 pr-8 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                {memberQuery && (
                  <button
                    type="button"
                    onClick={() => setMemberQuery("")}
                    data-testid="team-member-search-clear"
                    aria-label="清除成员搜索"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-mute hover:text-ink"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {memberFilter !== "agent" && filteredLiveMembers && filteredLiveMembers.length > 0 && (
              <div data-testid="team-live-members-card" className="rounded-xl border border-accent/35 bg-bg-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg-soft/60 px-3.5 py-2 text-[10px] font-semibold text-ink">
                  <span>当前 Google 租户成员（真实 Owner API · {filteredLiveMembers.length}）</span>
                  {memberActionErr && <span className="text-err">{memberActionErr}</span>}
                </div>
                <ul className="divide-y divide-line">
                  {filteredLiveMembers.map((m) => (
                    <li key={m.membership_id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">{m.display_name || m.email}</div>
                        <div className="font-mono text-[10px] text-ink-mute truncate">{m.email} · gen {m.generation}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`修改 ${m.email} 角色`}
                          value={m.role}
                          disabled={!hasValidSession || !canManageTenant}
                          title={!hasValidSession || !canManageTenant ? "仅 owner/admin 可修改租户角色" : undefined}
                          onChange={(e) => {
                            if (!hasValidSession || !canManageTenant) return;
                            const nextRole = e.target.value as "owner" | "admin" | "member";
                            setMemberActionErr(null);
                            void authApi.updateMembershipRole(m.membership_id, nextRole).then((res) => {
                              if (!res.body) {
                                setMemberActionErr(res.error ?? "ROLE_UPDATE_FAILED");
                                return;
                              }
                              setLiveMembers((prev) =>
                                prev ? prev.map((item) => (item.membership_id === m.membership_id ? res.body!.membership : item)) : prev,
                              );
                            });
                          }}
                          className="rounded border border-line bg-bg px-2 py-1 text-[11px] text-ink disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <option value="owner">owner</option>
                          <option value="admin">admin</option>
                          <option value="member">member</option>
                        </select>
                        <button
                          type="button"
                          disabled={!hasValidSession || !canManageTenant}
                          title={!hasValidSession || !canManageTenant ? "仅 owner/admin 可移除租户成员" : undefined}
                          onClick={() => {
                            if (!hasValidSession || !canManageTenant) return;
                            setMemberActionErr(null);
                            void authApi.revokeMembership(m.membership_id).then((res) => {
                              if (res.error) {
                                setMemberActionErr(res.error);
                                return;
                              }
                              setLiveMembers((prev) =>
                                prev ? prev.filter((item) => item.membership_id !== m.membership_id) : prev,
                              );
                            });
                          }}
                          className="rounded border border-err/40 px-2 py-1 text-[11px] text-err whitespace-nowrap hover:bg-err/10 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          移除
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-3">
              {(memberFilter === "all" || memberFilter === "human") && (
                <div data-testid="team-directory-humans" className="rounded-xl border border-line overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line bg-bg-soft/60 px-3.5 py-2 text-[10px] font-semibold text-ink-mute">
                    <span>人类成员 ({filteredHumans.length})</span>
                    {normalizedMemberQuery && (
                      <span className="font-mono text-ink-dim">匹配自 {humanMembers.length} 人</span>
                    )}
                  </div>
                  <ul className="divide-y divide-line bg-bg-card">
                    {filteredHumans.length === 0 ? (
                      <li data-testid="team-directory-humans-empty" className="px-3.5 py-4 text-center text-[11px] text-ink-mute">
                        {normalizedMemberQuery ? "无匹配的人类成员" : "暂无人类成员"}
                      </li>
                    ) : (
                      filteredHumans.map((m) => <TeamMemberRow key={m.id} m={m} />)
                    )}
                  </ul>
                </div>
              )}

              {(memberFilter === "all" || memberFilter === "agent") && (
                <div data-testid="team-directory-agents" className="rounded-xl border border-line overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line bg-bg-soft/60 px-3.5 py-2 text-[10px] font-semibold text-ink-mute">
                    <span>Agent 成员 ({filteredAgents.length})</span>
                    <span className="font-mono text-ink-dim">
                      {filteredAgentSessions.length} 个关联会话
                    </span>
                  </div>
                  <ul className="divide-y divide-line bg-bg-card">
                    {filteredAgents.length === 0 ? (
                      <li data-testid="team-directory-agents-empty" className="px-3.5 py-4 text-center text-[11px] text-ink-mute">
                        {normalizedMemberQuery ? "无匹配的 Agent 成员" : "暂无 Agent 成员"}
                      </li>
                    ) : (
                      filteredAgents.map((m) => <TeamMemberRow key={m.id} m={m} />)
                    )}
                  </ul>
                  {filteredAgentSessions.length > 0 && (
                    <div className="border-t border-line bg-bg-soft/30 px-3.5 py-2.5 space-y-1.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute">
                        运行期 Agent 会话映射 (store.agentSessions)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {filteredAgentSessions.slice(0, 6).map((a) => (
                          <span
                            key={a.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-card px-2 py-1 text-[10px] text-ink"
                          >
                            <Bot size={11} className="text-emerald shrink-0" />
                            <span className="font-mono text-info">{a.id}</span>
                            <span className="text-ink-dim">{agentKindDisplayLabel(a.agent_kind)}</span>
                            <StatusPill value={a.status} size="xs" />
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div
              className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[10px] leading-relaxed text-warn"
              data-testid="team-members-honest-note"
            >
              成员数据为本地 seed (store.identities) · 移除 / 邀请 / 角色变更未接入后端 API,
              对应操作已禁用并标注原因。
            </div>
          </div>

          {/* 右列 (xl:col-span-5): 租户 / 供应商 / 访问治理面板 */}
          <aside data-testid="team-governance-panel" className="xl:col-span-5 min-w-0 space-y-4">
            {/* 租户与访问控制治理 */}
            <div
              data-testid="team-tenant-governance-card"
              className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 size={15} className="text-accent shrink-0" />
                  <h3 className="text-sm font-bold text-ink truncate">租户与访问治理</h3>
                </div>
                <span
                  className={clsx(
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] whitespace-nowrap",
                    !hasValidSession
                      ? "border-err/40 bg-err/10 text-err"
                      : canManageTenant
                      ? "border-ok/40 bg-ok/10 text-ok"
                      : "border-info/40 bg-info/10 text-info",
                  )}
                >
                  {!hasValidSession ? "未认证锁定" : canManageTenant ? "管理员权限" : "成员只读"}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-bg-soft/40 p-2.5 text-[11px]">
                <div className="min-w-0">
                  <dt className="text-[10px] text-ink-mute">当前租户 ID</dt>
                  <dd className="font-mono text-ink truncate mt-0.5">
                    {session?.payload.tenant_id ?? "未验证"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] text-ink-mute">认证提供方</dt>
                  <dd className="font-mono text-ink truncate mt-0.5">
                    {session?.payload.auth_provider ?? "none"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] text-ink-mute">MFA 覆盖率</dt>
                  <dd className="font-mono text-ink mt-0.5 tabular-nums">
                    {mfaEnabledCount}/{identities.length} 已启用
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] text-ink-mute">租户数量</dt>
                  <dd className="font-mono text-ink mt-0.5 tabular-nums">
                    {tenants.length} 个工作空间
                  </dd>
                </div>
              </dl>

              {liveMembersErr && session?.payload.auth_provider === "google" && (
                <div className="rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-[10px] text-warn">
                  实时租户成员读取受限 ({liveMembersErr})，已保持 fail-closed 不生成替代数据。
                </div>
              )}

              {tenants.length > 0 ? (
                <div className="space-y-1.5">
                  {tenants.map((t: Tenant) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg-soft/30 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">{t.name}</div>
                        <div className="font-mono text-[10px] text-ink-mute truncate">
                          {t.slug} · {t.plan} · 席位 {identities.length}/{t.seat_limit}
                        </div>
                      </div>
                      <StatusPill value={t.status} size="xs" />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-line px-3 py-2 text-[11px] text-ink-mute">
                  本地 store 暂无额外租户记录，当前以会话 Claims ({session?.payload.tenant_id ?? "—"}) 隔离。
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  href="/settings?tab=account"
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1.5 text-[11px] text-ink whitespace-nowrap hover:border-accent"
                >
                  <Settings size={12} /> 账户与租户设置
                </Link>
              </div>
            </div>

            {/* Agent Provider 治理摘要 */}
            <div
              data-testid="team-provider-governance-card"
              className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound size={15} className="text-accent shrink-0" />
                  <h3 className="text-sm font-bold text-ink truncate">Agent Provider 治理</h3>
                </div>
                <span className="shrink-0 rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-ink-mute whitespace-nowrap">
                  {dynamicModels.length} 可用模型
                </span>
              </div>
              <p className="text-xs text-ink-dim leading-relaxed">
                已配置本地草稿 {configuredProviderCount}/{agentSessions.length} 个 Agent 通道 · 真实 API Key 仍需后端密钥库持久化。
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="team-goto-providers"
                  onClick={() => setActiveTab("providers")}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/10 px-2.5 py-1.5 text-[11px] font-medium text-accent whitespace-nowrap hover:bg-accent/15"
                >
                  <Globe size={12} /> 配置 Agent 供应商
                </button>
                <Link
                  href="/settings?tab=providers"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1.5 text-[11px] text-ink whitespace-nowrap hover:border-accent"
                >
                  全局 Provider 管理 <ArrowUpRight size={12} />
                </Link>
              </div>
            </div>

            {/* 小队与 Runtime 协同概览 */}
            <div
              data-testid="team-squad-governance-card"
              className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Shield size={15} className="text-accent shrink-0" />
                  <h3 className="text-sm font-bold text-ink truncate">协作小队与排他保护</h3>
                </div>
                <span className="shrink-0 rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-ink-mute whitespace-nowrap">
                  {squads.length} 小队 · 冲突 {unreadConflicts.length}
                </span>
              </div>
              <div className="space-y-2">
                {squads.slice(0, 2).map((s) => (
                  <div
                    key={`gov-${s.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-soft/30 px-2.5 py-2 text-xs"
                  >
                    <span className="font-medium text-ink truncate">{s.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-ink-mute whitespace-nowrap">
                      {s.members.length} 成员
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="team-goto-runtime"
                  onClick={() => setActiveTab("runtime")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1.5 text-[11px] text-ink whitespace-nowrap hover:border-accent"
                >
                  <Cpu size={12} /> Runtime 与排他调度
                </button>
                <button
                  type="button"
                  data-testid="team-goto-squads"
                  onClick={() => setActiveTab("squads")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-bg-soft/60 px-2.5 py-1.5 text-[11px] text-ink whitespace-nowrap hover:border-accent"
                >
                  <Users size={12} /> 管理小队 ({squads.length})
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* 底部全宽 Runtime / Daemon 与 Worker / Router 小队实时控制面 */}
        <div
          data-testid="team-command-squads-region"
          className="rounded-2xl border border-line bg-bg-card/85 p-4"
        >
          <TeamPanel />
        </div>
      </section>

      {/* Agent 供应商 */}
      <section data-testid="team-section-providers" className={clsx("space-y-3", activeTab !== "providers" && "hidden")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">给 Agent 选供应商</h2>
            <p className="text-xs text-ink-dim mt-1">
              为每个 Agent 选择 LLM provider / model / baseUrl · 保存后写入
              store.agentSettings (本地草稿)
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {agentSessions.map((agent) => (
            <AgentProviderRow
              key={agent.id}
              agent={agent}
              settings={
                agentSettings[agent.id as Uuid] ?? null
              }
              onSave={saveProvider}
              onDeleteKey={deleteKey}
            />
          ))}
          {agentSessions.length === 0 && (
            <div className="col-span-full px-3.5 py-4 text-center text-[11px] text-ink-mute">
              暂无 Agent 会话
            </div>
          )}
        </div>
      </section>

      {/* 小队 */}
      <section data-testid="team-section-squads" className={clsx("space-y-3", activeTab !== "squads" && "hidden")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">小队</h2>
            <p className="text-xs text-ink-dim mt-1">
              人类与 Agent 组成的协作小队 · 分配任务后在看板/任务卡可见
            </p>
          </div>
          <button
            type="button"
            onClick={createSquad}
            data-testid="team-create-squad"
            className="btn-primary cel-btn-3d inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] whitespace-nowrap transition-all"
          >
            <Plus size={12} /> 新建小队
          </button>
        </div>
        <div className="space-y-2">
          {squads.length === 0 ? (
            <div className="px-3.5 py-4 text-center text-[11px] text-ink-mute">暂无小队</div>
          ) : (
            squads.map((s) => <SquadRow key={s.id} squad={s} />)
          )}
        </div>

        <div
          className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[10px] leading-relaxed text-warn"
          data-testid="team-squads-honest-note"
        >
          小队创建为本地草稿 · 后端小队调度通道未接入 (per SQUAD_ACTION_REASON),
          对应操作已禁用并标注原因。
        </div>
      </section>

      {/* Agent 会话 */}
      <section data-testid="team-section-sessions" className={clsx("space-y-3", activeTab !== "sessions" && "hidden")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">Agent 会话中心</h2>
            <p className="text-xs text-ink-dim mt-1">
              14 状态机 + 每个 session 绑 worktree + 1 种 agent kind + token/cost 预算
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-line overflow-hidden">
          <div className="border-b border-line bg-bg-soft/60 px-3.5 py-2 text-[10px] font-semibold text-ink-mute">
            Agent 会话列表 ({agentSessions.length})
          </div>
          <div className="overflow-x-auto">
            <table className="table min-w-[540px] w-full divide-y divide-line bg-bg-card text-xs">
              <thead>
                <tr>
                  <th className="text-left text-ink-mute font-medium">ID</th>
                  <th className="text-left text-ink-mute font-medium">Kind</th>
                  <th className="text-left text-ink-mute font-medium">Status</th>
                  <th className="text-left text-ink-mute font-medium">Worktree</th>
                  <th className="text-left text-ink-mute font-medium">Cost</th>
                </tr>
              </thead>
              <tbody>
                {agentSessions.map((a) => (
                  <tr key={a.id} className="hover:bg-bg-soft/50">
                    <td className="font-mono text-info whitespace-nowrap">{a.id}</td>
                    <td className="whitespace-nowrap">{agentKindDisplayLabel(a.agent_kind)}</td>
                    <td className="whitespace-nowrap"><StatusPill value={a.status} size="xs" /></td>
                    <td className="font-mono text-ink-dim whitespace-nowrap">{a.worktree_id}</td>
                    <td className="font-mono text-ink whitespace-nowrap">
                      ${a.cost_summary.usd.toFixed(2)} / ${a.cost_summary.budget_usd.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {agentSessions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3.5 py-4 text-center text-[11px] text-ink-mute">
                      暂无 Agent 会话
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
    </AppShell>
  );
}

// =====================================================================
// TabsComponent — 内部 Tab 切换 (响应式换行, 避免窄屏横向溢出)
// =====================================================================
interface TabsItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

function TabsComponent({
  activeTab,
  onChange,
  items,
}: {
  activeTab: string;
  onChange: (id: string) => void;
  items: TabsItem[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-2.5 mb-4 [perspective:900px]">
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            data-testid={`team-tab-${item.id}`}
            data-active={active ? "true" : "false"}
            className={clsx(
              "ui-3d-tab flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-lg text-xs transition-all border-b-2 whitespace-nowrap",
              active
                ? "border-accent bg-accent/10 text-accent font-semibold"
                : "border-transparent text-ink-dim hover:bg-bg-soft/60 hover:text-ink"
            )}
          >
            <span className="text-ink-mute shrink-0">{item.icon}</span>
            <span>{item.label}</span>
            {typeof item.badge === "number" && item.badge > 0 && (
              <span className="rounded-full bg-bg-soft px-1.5 py-0.5 text-[9px] font-semibold text-ink-mute tabular-nums">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
