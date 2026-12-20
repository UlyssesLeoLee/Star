/*
@cypher schema=1 source_sha256=05c6b534cdf3a3ab7acfc212a762885db43d88483bb47acfff8d5d417a7f3021
MERGE (self:File {path:"frontend/src/components/auth/GoogleTenantManagement.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::GoogleTenantManagement",kind:"component"})
MERGE (clearTenantData:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::clearTenantData",kind:"function"})
MERGE (sessionIsCurrent:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::sessionIsCurrent",kind:"function"})
MERGE (invalidatePendingRequests:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::invalidatePendingRequests",kind:"function"})
MERGE (load:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::load",kind:"function"})
MERGE (handleSessionChange:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::handleSessionChange",kind:"function"})
MERGE (createInvitation:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::createInvitation",kind:"function"})
MERGE (copyInvitation:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::copyInvitation",kind:"function"})
MERGE (revokeInvitation:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::revokeInvitation",kind:"function"})
MERGE (revokeMember:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::revokeMember",kind:"function"})
MERGE (auth:File {path:"frontend/src/lib/auth.ts"})
MERGE (getSession:Symbol {id:"frontend/src/lib/auth.ts::getSession",kind:"function"})
MERGE (subscribeSession:Symbol {id:"frontend/src/lib/auth.ts::subscribeToAuthSessionChanges",kind:"function"})
MERGE (authApi:Symbol {id:"frontend/src/lib/auth.ts::authApi",kind:"module"})
MERGE (self)-[:DEFINES]->(component)
MERGE (self)-[:DEFINES]->(clearTenantData)
MERGE (self)-[:DEFINES]->(sessionIsCurrent)
MERGE (self)-[:DEFINES]->(invalidatePendingRequests)
MERGE (self)-[:DEFINES]->(load)
MERGE (self)-[:DEFINES]->(handleSessionChange)
MERGE (self)-[:DEFINES]->(createInvitation)
MERGE (self)-[:DEFINES]->(copyInvitation)
MERGE (self)-[:DEFINES]->(revokeInvitation)
MERGE (self)-[:DEFINES]->(revokeMember)
MERGE (self)-[:IMPORTS]->(auth)
MERGE (component)-[:CALLS]->(load)
MERGE (component)-[:CALLS]->(handleSessionChange)
MERGE (load)-[:CALLS]->(clearTenantData)
MERGE (load)-[:CALLS]->(sessionIsCurrent)
MERGE (load)-[:CALLS]->(getSession)
MERGE (load)-[:CALLS]->(authApi)
MERGE (handleSessionChange)-[:CALLS]->(clearTenantData)
MERGE (handleSessionChange)-[:CALLS]->(load)
MERGE (createInvitation)-[:CALLS]->(getSession)
MERGE (createInvitation)-[:CALLS]->(authApi)
MERGE (createInvitation)-[:CALLS]->(sessionIsCurrent)
MERGE (createInvitation)-[:CALLS]->(load)
MERGE (copyInvitation)-[:CALLS]->(getSession)
MERGE (copyInvitation)-[:CALLS]->(sessionIsCurrent)
MERGE (revokeInvitation)-[:CALLS]->(getSession)
MERGE (revokeInvitation)-[:CALLS]->(authApi)
MERGE (revokeInvitation)-[:CALLS]->(sessionIsCurrent)
MERGE (revokeInvitation)-[:CALLS]->(load)
MERGE (revokeMember)-[:CALLS]->(getSession)
MERGE (revokeMember)-[:CALLS]->(authApi)
MERGE (revokeMember)-[:CALLS]->(sessionIsCurrent)
MERGE (revokeMember)-[:CALLS]->(load)
MERGE (component)-[:CALLS]->(subscribeSession)
@endcypher
*/
"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRightLeft, Copy, Mail, PauseCircle, RefreshCw, UserMinus, UserPlus } from "lucide-react";

import {
  authApi,
  getSession,
  setSessionToken,
  subscribeToAuthSessionChanges,
  type GoogleTenantInvitation,
  type GoogleTenantMembership,
  type StarSession,
} from "@/lib/auth";

export function GoogleTenantManagement() {
  const [active, setActive] = useState<GoogleTenantMembership | null>(null);
  const [members, setMembers] = useState<GoogleTenantMembership[]>([]);
  const [invitations, setInvitations] = useState<GoogleTenantInvitation[]>([]);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
  const [oneTimeLink, setOneTimeLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sessionGeneration = useRef(0);
  const loadGeneration = useRef(0);
  const observedSessionToken = useRef<string | null>(null);

  const clearTenantData = useCallback((clearInvitationLink = true) => {
    setActive(null);
    setMembers([]);
    setInvitations([]);
    if (clearInvitationLink) setOneTimeLink("");
    setNotice(null);
    setError(null);
  }, []);

  const sessionIsCurrent = useCallback((session: StarSession | null, generation: number) => {
    if (!session || sessionGeneration.current !== generation) return false;
    const current = getSession();
    return current?.token === session.token &&
      current.payload.user_id === session.payload.user_id &&
      current.payload.tenant_id === session.payload.tenant_id;
  }, []);

  const invalidatePendingRequests = useCallback(() => {
    sessionGeneration.current += 1;
    loadGeneration.current += 1;
  }, []);

  const load = useCallback(async () => {
    const request = ++loadGeneration.current;
    const generation = sessionGeneration.current;
    const session = getSession();
    const currentToken = session?.token ?? null;
    const sessionChanged = observedSessionToken.current !== currentToken;
    observedSessionToken.current = currentToken;
    if (sessionChanged) {
      clearTenantData();
      setEmail("");
      setInviteRole("member");
    } else {
      clearTenantData(false);
    }
    if (!session || session.payload.auth_provider !== "google") {
      setError("需要有效的 Google 登录会话。");
      return;
    }

    const requestIsCurrent = () =>
      loadGeneration.current === request && sessionIsCurrent(session, generation);
    const tenants = await authApi.tenants();
    if (!requestIsCurrent()) return;
    if (!tenants.body) {
      setOneTimeLink("");
      setError(`租户读取失败：${tenants.error ?? tenants.status}`);
      return;
    }
    const current = tenants.body.items.find((item) => item.tenant_id === session.payload.tenant_id) ?? null;
    setActive(current);
    if (!current) {
      setOneTimeLink("");
      setError("当前会话租户不在可访问的租户列表中。");
      return;
    }
    if (current.tenant_kind !== "team") {
      setOneTimeLink("");
      return;
    }
    const [memberResponse, invitationResponse] = await Promise.all([
      authApi.tenantMembers(),
      authApi.invitations(),
    ]);
    if (!requestIsCurrent()) return;
    if (!memberResponse.body || !invitationResponse.body) {
      const failure = memberResponse.error ?? invitationResponse.error ?? "TENANT_ACCESS_UNAVAILABLE";
      setMembers([]);
      setInvitations([]);
      setOneTimeLink("");
      setError(failure === "TENANT_ACTION_FORBIDDEN" ? "只有团队所有者或管理员可以管理成员。" : `成员权限读取失败：${failure}`);
      return;
    }
    setMembers(memberResponse.body.items);
    setInvitations(invitationResponse.body.items);
    if (current.role !== "owner" && current.role !== "admin") setOneTimeLink("");
    setError(null);
  }, [clearTenantData, sessionIsCurrent]);

  const handleSessionChange = useCallback(() => {
    invalidatePendingRequests();
    clearTenantData();
    setEmail("");
    setInviteRole("member");
    setBusy(false);
    void load();
  }, [clearTenantData, invalidatePendingRequests, load]);

  useEffect(() => {
    const unsubscribe = subscribeToAuthSessionChanges(handleSessionChange);
    const onFocus = () => {
      const currentToken = getSession()?.token ?? null;
      if (currentToken !== observedSessionToken.current) {
        handleSessionChange();
        return;
      }
      void load();
    };
    window.addEventListener("focus", onFocus);
    void load();
    return () => {
      unsubscribe();
      window.removeEventListener("focus", onFocus);
      invalidatePendingRequests();
    };
  }, [handleSessionChange, invalidatePendingRequests, load]);

  const canManageMembers = active?.tenant_kind === "team" &&
    (active.role === "owner" || active.role === "admin") &&
    error === null;

  const createInvitation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const session = getSession();
    const generation = sessionGeneration.current;
    if (!canManageMembers || !session || session.payload.auth_provider !== "google" || active?.tenant_id !== session.payload.tenant_id) {
      clearTenantData();
      setError("登录会话已失效或租户已切换，请刷新租户状态后重试。");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const response = await authApi.createInvitation(email.trim(), inviteRole);
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(false);
    if (!response.body) {
      setError(`无法创建邀请：${response.error ?? response.status}`);
      return;
    }
    setOneTimeLink(`${window.location.origin}/invitations/accept#invite=${encodeURIComponent(response.body.token)}`);
    setEmail("");
    setNotice("邀请已创建。链接只在此页面显示一次，请复制后发给受邀成员。");
    await load();
  };

  const copyInvitation = async () => {
    const session = getSession();
    const generation = sessionGeneration.current;
    if (!canManageMembers || !oneTimeLink || !session || active?.tenant_id !== session.payload.tenant_id) return;
    try {
      await navigator.clipboard.writeText(oneTimeLink);
      if (!sessionIsCurrent(session, generation)) return;
      setNotice("邀请链接已复制。");
    } catch {
      if (!sessionIsCurrent(session, generation)) return;
      setNotice("无法访问剪贴板；请手动复制下方链接。");
    }
  };

  const revokeInvitation = async (invitationId: string) => {
    const session = getSession();
    const generation = sessionGeneration.current;
    const invitation = invitations.find((item) => item.invitation_id === invitationId);
    if (!canManageMembers || !session || active?.tenant_id !== session.payload.tenant_id || invitation?.tenant_id !== session.payload.tenant_id) {
      void load();
      return;
    }
    setBusy(true);
    const response = await authApi.revokeInvitation(invitationId);
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(false);
    if (response.error) setError(`无法撤销邀请：${response.error}`);
    else await load();
  };

  const revokeMember = async (membershipId: string) => {
    const session = getSession();
    const generation = sessionGeneration.current;
    const member = members.find((item) => item.membership_id === membershipId);
    if (!canManageMembers || !session || active?.tenant_id !== session.payload.tenant_id || member?.tenant_id !== session.payload.tenant_id || member.role === "owner") {
      void load();
      return;
    }
    if (!window.confirm("撤销此成员后，其当前租户会话将立即失效。继续吗？")) return;
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(true);
    const response = await authApi.revokeMembership(membershipId);
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(false);
    if (response.error) setError(`无法撤销成员：${response.error}`);
    else await load();
  };

  const changeMemberRole = async (membershipId: string, nextRole: "admin" | "member") => {
    const session = getSession();
    const generation = sessionGeneration.current;
    const member = members.find((item) => item.membership_id === membershipId);
    if (!canManageMembers || !session || active?.tenant_id !== session.payload.tenant_id || member?.tenant_id !== session.payload.tenant_id || member.role === "owner") {
      void load();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const response = await authApi.updateMembershipRole(membershipId, nextRole);
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(false);
    if (!response.body) {
      setError(`无法更新成员角色：${response.error ?? response.status}`);
      return;
    }
    setNotice(`已将 ${member.email} 的角色更新为 ${nextRole}。`);
    await load();
  };

  const transferOwnership = async (membershipId: string) => {
    const session = getSession();
    const generation = sessionGeneration.current;
    const member = members.find((item) => item.membership_id === membershipId);
    if (
      !canManageMembers ||
      active?.role !== "owner" ||
      !session ||
      active.tenant_id !== session.payload.tenant_id ||
      member?.tenant_id !== session.payload.tenant_id ||
      member.role === "owner"
    ) {
      void load();
      return;
    }
    if (!window.confirm(`确认将团队所有权转移给 ${member.email}？转移后您的角色将降级为团队管理员。`)) return;
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const response = await authApi.transferOwnership(membershipId);
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(false);
    if (!response.body) {
      setError(`无法转移所有权：${response.error ?? response.status}`);
      return;
    }
    setSessionToken(response.body.access_token);
    setNotice(`已将团队所有权转移给 ${member.email}。`);
  };

  const suspendTeam = async () => {
    const session = getSession();
    const generation = sessionGeneration.current;
    if (!canManageMembers || active?.role !== "owner" || !session || active.tenant_id !== session.payload.tenant_id) {
      void load();
      return;
    }
    if (!window.confirm(`确认停用团队「${active.tenant_name}」？停用后成员将无法继续访问此团队。`)) return;
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const response = await authApi.updateTenantStatus("suspended");
    if (!sessionIsCurrent(session, generation)) return;
    setBusy(false);
    if (!response.body) {
      setError(`无法停用团队：${response.error ?? response.status}`);
      return;
    }
    if (response.body.access_token) {
      setSessionToken(response.body.access_token);
      setNotice(`团队「${response.body.tenant_name}」已停用。`);
      return;
    }
    setNotice(`团队「${response.body.tenant_name}」已停用。`);
    await load();
  };

  if (!active) {
    return (
      <section data-testid="google-tenant-management" className="rounded-xl border border-line bg-bg-card p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Mail size={15} />团队成员与邀请</h3>
        <p className="mt-2 text-xs text-ink-dim">{error ?? "请选择租户。团队邀请只适用于团队租户。"}</p>
      </section>
    );
  }
  if (active.tenant_kind !== "team") {
    return (
      <section data-testid="google-tenant-management" className="rounded-xl border border-line bg-bg-card p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Mail size={15} />团队成员与邀请</h3>
        <p className="mt-2 text-xs text-ink-dim">当前是个人租户。请先在顶栏切换器创建团队租户，再邀请成员。</p>
        {error && <p role="alert" className="mt-2 text-xs text-err">{error}</p>}
      </section>
    );
  }

  return (
    <section data-testid="google-tenant-management" className="space-y-4 rounded-xl border border-line bg-bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Mail size={15} />{active.tenant_name} · 成员与邀请</h3>
          <p className="mt-1 text-xs text-ink-dim">仅团队所有者或管理员可发送邀请和撤销成员。邮箱只用于邀请匹配。</p>
        </div>
        <div className="flex items-center gap-1.5">
          {canManageMembers && active.role === "owner" && (
            <button
              type="button"
              disabled={busy}
              aria-label="停用当前团队"
              onClick={() => void suspendTeam()}
              className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-err hover:bg-err/10"
            >
              <PauseCircle size={13} />停用团队
            </button>
          )}
          <button type="button" aria-label="刷新成员与邀请" onClick={() => void load()} className="btn-secondary p-2"><RefreshCw size={13} /></button>
        </div>
      </div>

      <form onSubmit={(event) => void createInvitation(event)} className="grid gap-2 md:grid-cols-[1fr_140px_auto]">
        <input
          type="email"
          required
          disabled={!canManageMembers || busy}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="member@example.com"
          aria-label="受邀成员邮箱"
          className="rounded-md border border-line bg-bg px-3 py-2 text-xs text-ink"
        />
        <select aria-label="受邀成员角色" disabled={!canManageMembers || busy} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as "member" | "admin")} className="rounded-md border border-line bg-bg px-2 py-2 text-xs text-ink">
          <option value="member">成员</option>
          <option value="admin">团队管理员</option>
        </select>
        <button type="submit" disabled={!canManageMembers || busy} className="btn-primary inline-flex items-center justify-center gap-1.5 text-xs"><UserPlus size={13} />发送邀请</button>
      </form>

      {oneTimeLink && canManageMembers && (
        <div className="rounded-lg border border-accent/30 bg-accent/5 p-3">
          <p className="text-xs text-ink">一次性邀请链接</p>
          <div className="mt-2 flex gap-2">
            <input readOnly value={oneTimeLink} aria-label="一次性邀请链接" className="min-w-0 flex-1 rounded border border-line bg-bg px-2 py-1.5 text-[10px] text-ink" />
            <button type="button" onClick={() => void copyInvitation()} className="btn-secondary inline-flex items-center gap-1 text-xs"><Copy size={12} />复制</button>
          </div>
        </div>
      )}

      <div>
        <h4 className="mb-2 text-xs font-semibold text-ink">当前成员 ({members.length})</h4>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {members.map((member) => (
            <li key={member.membership_id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-ink">{member.display_name || member.email}</div>
                <div className="truncate text-[10px] text-ink-mute">{member.email}</div>
              </div>
              {member.role !== "owner" && canManageMembers ? (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`调整 ${member.email} 角色`}
                    disabled={busy}
                    value={member.role}
                    onChange={(event) => void changeMemberRole(member.membership_id, event.target.value as "admin" | "member")}
                    className="rounded border border-line bg-bg px-1.5 py-1 text-[10px] text-ink"
                  >
                    <option value="member">member</option>
                    <option value="admin">admin</option>
                  </select>
                  {active.role === "owner" && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`转移所有权给 ${member.email}`}
                      title="转移团队所有权"
                      onClick={() => void transferOwnership(member.membership_id)}
                      className="rounded p-1.5 text-ink-mute hover:bg-accent/10 hover:text-accent"
                    >
                      <ArrowRightLeft size={13} />
                    </button>
                  )}
                  <button type="button" disabled={busy} aria-label={`撤销 ${member.email}`} onClick={() => void revokeMember(member.membership_id)} className="rounded p-1.5 text-ink-mute hover:bg-err/10 hover:text-err"><UserMinus size={13} /></button>
                </div>
              ) : (
                <span className="text-[10px] text-ink-dim">{member.role}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-semibold text-ink">待接受邀请 ({invitations.length})</h4>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {invitations.map((invitation) => (
            <li key={invitation.invitation_id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-ink">{invitation.email}</div>
                <div className="text-[10px] text-ink-mute">{invitation.role} · 截止 {new Date(invitation.expires_at).toLocaleDateString()}</div>
              </div>
              <button type="button" disabled={!canManageMembers || busy} onClick={() => void revokeInvitation(invitation.invitation_id)} className="text-[10px] text-err hover:underline">撤销</button>
            </li>
          ))}
          {invitations.length === 0 && <li className="px-3 py-3 text-[11px] text-ink-mute">当前没有待接受邀请。</li>}
        </ul>
      </div>
      {notice && <p role="status" className="text-xs text-ok">{notice}</p>}
      {error && <p role="alert" className="text-xs text-err">{error}</p>}
    </section>
  );
}
