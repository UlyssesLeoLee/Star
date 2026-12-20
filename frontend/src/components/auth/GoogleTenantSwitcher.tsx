/*
@cypher schema=1 source_sha256=3e63f0841f7b462c442cbbe2c31d09d4b87366f208917560d39a8648565e0cd1
MERGE (self:File {path:"frontend/src/components/auth/GoogleTenantSwitcher.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/auth/GoogleTenantSwitcher.tsx::GoogleTenantSwitcher",kind:"component"})
MERGE (self)-[:DEFINES]->(component)
@endcypher
*/
"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronDown, Users } from "lucide-react";

import {
  authApi,
  getSession,
  setSessionToken,
  subscribeToAuthSessionChanges,
  type GoogleTenantMembership,
} from "@/lib/auth";

const PENDING_TEAM_CREATE_KEY = "star.google.pending-team-create.v1";

export function GoogleTenantSwitcher() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [memberships, setMemberships] = useState<GoogleTenantMembership[]>([]);
  const [teamCreationEnabled, setTeamCreationEnabled] = useState(false);
  const [activeTenantId, setActiveTenantId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [teamName, setTeamName] = useState("");
  const [createIdempotencyKey, setCreateIdempotencyKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestGeneration = useRef(0);

  const refresh = useCallback(async () => {
    const generation = ++requestGeneration.current;
    const session = getSession();
    if (!session || session.payload.auth_provider !== "google") {
      setMemberships([]);
      setActiveTenantId("");
      setOpen(false);
      setRenameOpen(false);
      setCreateOpen(false);
      setError(null);
      return;
    }
    setActiveTenantId(session.payload.tenant_id);
    const response = await authApi.tenants();
    const latest = getSession();
    if (
      requestGeneration.current !== generation ||
      latest?.token !== session.token ||
      latest.payload.user_id !== session.payload.user_id ||
      latest.payload.tenant_id !== session.payload.tenant_id
    ) {
      return;
    }
    if (!response.body) {
      setMemberships([]);
      setError(`租户列表不可用：${response.error ?? response.status}`);
      return;
    }
    setError(null);
    setMemberships(response.body.items);
    setTeamCreationEnabled(response.body.team_creation_enabled);
  }, []);

  useEffect(() => {
    setMounted(true);
    const unsubscribe = subscribeToAuthSessionChanges(() => {
      setMemberships([]);
      setActiveTenantId("");
      setOpen(false);
      setRenameOpen(false);
      setCreateOpen(false);
      setError(null);
      void refresh();
    });
    void refresh();
    const session = getSession();
    const pending = window.sessionStorage.getItem(PENDING_TEAM_CREATE_KEY);
    if (!session || !pending) return unsubscribe;
    try {
      const request = JSON.parse(pending) as { userId?: string; name?: string; idempotencyKey?: string };
      if (
        request.userId === session.payload.user_id &&
        typeof request.name === "string" &&
        request.name.length > 0 &&
        typeof request.idempotencyKey === "string" &&
        /^[0-9a-f-]{36}$/i.test(request.idempotencyKey)
      ) {
        setTeamName(request.name);
        setCreateIdempotencyKey(request.idempotencyKey);
        setCreateOpen(true);
      } else {
        window.sessionStorage.removeItem(PENDING_TEAM_CREATE_KEY);
      }
    } catch {
      window.sessionStorage.removeItem(PENDING_TEAM_CREATE_KEY);
    }
    return unsubscribe;
  }, [refresh]);

  const current = memberships.find((membership) => membership.tenant_id === activeTenantId);
  if (!mounted) return null;
  if (memberships.length === 0) {
    return error ? <span role="status" className="text-[10px] text-warn" title={error}>租户状态暂不可用</span> : null;
  }

  const selectTenant = async (tenantId: string) => {
    if (tenantId === activeTenantId) {
      setOpen(false);
      return;
    }
    setBusy(true);
    setError(null);
    const response = await authApi.selectTenant(tenantId);
    if (!response.body || !setSessionToken(response.body.access_token)) {
      setBusy(false);
      setError(`无法切换租户：${response.error ?? "STAR_SESSION_INVALID"}`);
      return;
    }
    setOpen(false);
    router.refresh();
    window.location.reload();
  };

  const renameCurrentTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = renameValue.trim();
    if (!nextName) return;
    setBusy(true);
    setError(null);
    const response = await authApi.renameTenant(nextName);
    setBusy(false);
    if (!response.body) {
      setError(`无法重命名团队：${response.error ?? "RENAME_FAILED"}`);
      return;
    }
    setRenameOpen(false);
    await refresh();
  };

  const createTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = teamName.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    const idempotencyKey = createIdempotencyKey || crypto.randomUUID();
    setCreateIdempotencyKey(idempotencyKey);
    const session = getSession();
    if (!session) {
      setBusy(false);
      setError("登录会话已失效，请重新登录后再试。");
      return;
    }
    window.sessionStorage.setItem(
      PENDING_TEAM_CREATE_KEY,
      JSON.stringify({ userId: session.payload.user_id, name, idempotencyKey }),
    );
    const response = await authApi.createTeamTenant(name, idempotencyKey);
    if (!response.body || !setSessionToken(response.body.access_token)) {
      setBusy(false);
      setError(`无法创建团队：${response.error ?? "STAR_SESSION_INVALID"}`);
      return;
    }
    setCreateIdempotencyKey("");
    window.sessionStorage.removeItem(PENDING_TEAM_CREATE_KEY);
    window.location.reload();
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="切换租户"
        data-testid="google-tenant-switcher"
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 max-w-52 items-center gap-2 rounded-md border border-line px-2.5 text-xs text-ink hover:bg-bg-soft"
      >
        {current?.tenant_kind === "team" ? <Users size={14} /> : <Building2 size={14} />}
        <span className="truncate">{current?.tenant_name ?? "选择租户"}</span>
        <ChevronDown size={12} className="shrink-0 text-ink-mute" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-50 w-72 rounded-xl border border-line bg-bg-card p-2 shadow-xl">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-mute">你的租户</div>
          {memberships.map((membership) => (
            <button
              key={membership.membership_id}
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void selectTenant(membership.tenant_id)}
              className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-xs hover:bg-bg-soft disabled:opacity-50"
            >
              <span className="truncate text-ink">{membership.tenant_name}</span>
              <span className="ml-2 shrink-0 text-[10px] text-ink-mute">{membership.role}</span>
            </button>
          ))}
          <div className="my-2 border-t border-line" />
          <a href="/invitations/accept" className="block rounded-lg px-2 py-2 text-xs text-accent hover:bg-bg-soft">
            使用团队邀请链接
          </a>
          {current?.tenant_kind === "team" && (current.role === "owner" || current.role === "admin") && (
            renameOpen ? (
              <form onSubmit={(event) => void renameCurrentTeam(event)} className="space-y-2 p-2">
                <input
                  aria-label="新团队名称"
                  disabled={busy}
                  maxLength={120}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  className="w-full rounded-md border border-line bg-bg px-2 py-1.5 text-xs text-ink"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-secondary text-xs" onClick={() => setRenameOpen(false)}>取消</button>
                  <button type="submit" className="btn-primary text-xs" disabled={busy || !renameValue.trim()}>保存名称</button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="w-full rounded-lg px-2 py-2 text-left text-xs text-ink hover:bg-bg-soft"
                onClick={() => {
                  setRenameValue(current.tenant_name);
                  setRenameOpen(true);
                }}
              >
                重命名当前团队
              </button>
            )
          )}
          {!teamCreationEnabled ? (
            <p className="px-2 py-2 text-[11px] text-ink-mute">平台尚未启用团队创建。</p>
          ) : createOpen ? (
            <form onSubmit={(event) => void createTeam(event)} className="space-y-2 p-2">
              <label className="block text-[11px] text-ink-dim" htmlFor="google-team-name">新团队名称</label>
              <input
                id="google-team-name"
                autoFocus
                disabled={busy}
                maxLength={100}
                value={teamName}
                onChange={(event) => {
                  setTeamName(event.target.value);
                  setCreateIdempotencyKey("");
                  window.sessionStorage.removeItem(PENDING_TEAM_CREATE_KEY);
                }}
                className="w-full rounded-md border border-line bg-bg px-2 py-1.5 text-xs text-ink"
              />
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary text-xs" onClick={() => setCreateOpen(false)}>取消</button>
                <button type="submit" className="btn-primary text-xs" disabled={busy || !teamName.trim()}>创建团队</button>
              </div>
            </form>
          ) : (
            <button type="button" className="w-full rounded-lg px-2 py-2 text-left text-xs text-ink hover:bg-bg-soft" onClick={() => setCreateOpen(true)}>
              + 创建团队租户
            </button>
          )}
          {error && <p role="alert" className="px-2 py-1 text-[11px] text-err">{error}</p>}
        </div>
      )}
    </div>
  );
}
