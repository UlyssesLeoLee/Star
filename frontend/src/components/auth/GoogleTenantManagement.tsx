/*
@cypher schema=1 source_sha256=ede1307f49d9e91db51ed558fa48d4bce07a1a85cc0cce515b1a60e1b5aed54b
MERGE (self:File {path:"frontend/src/components/auth/GoogleTenantManagement.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::GoogleTenantManagement",kind:"component"})
MERGE (self)-[:DEFINES]->(component)
@endcypher
*/
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Copy, Mail, RefreshCw, UserMinus, UserPlus } from "lucide-react";

import {
  authApi,
  getSession,
  type GoogleTenantInvitation,
  type GoogleTenantMembership,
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

  const load = useCallback(async () => {
    const session = getSession();
    if (!session || session.payload.auth_provider !== "google") {
      setActive(null);
      setError("需要有效的 Google 登录会话。");
      return;
    }
    const tenants = await authApi.tenants();
    if (!tenants.body) {
      setError(`租户读取失败：${tenants.error ?? tenants.status}`);
      return;
    }
    const current = tenants.body.items.find((item) => item.tenant_id === session.payload.tenant_id) ?? null;
    setActive(current);
    if (!current || current.tenant_kind !== "team") {
      setMembers([]);
      setInvitations([]);
      setError(null);
      return;
    }
    const [memberResponse, invitationResponse] = await Promise.all([
      authApi.tenantMembers(),
      authApi.invitations(),
    ]);
    if (!memberResponse.body || !invitationResponse.body) {
      const failure = memberResponse.error ?? invitationResponse.error ?? "TENANT_ACCESS_UNAVAILABLE";
      setMembers([]);
      setInvitations([]);
      setError(failure === "TENANT_ACTION_FORBIDDEN" ? "只有团队所有者或管理员可以管理成员。" : `成员权限读取失败：${failure}`);
      return;
    }
    setMembers(memberResponse.body.items);
    setInvitations(invitationResponse.body.items);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createInvitation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const response = await authApi.createInvitation(email.trim(), inviteRole);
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
    if (!oneTimeLink) return;
    try {
      await navigator.clipboard.writeText(oneTimeLink);
      setNotice("邀请链接已复制。");
    } catch {
      setNotice("无法访问剪贴板；请手动复制下方链接。");
    }
  };

  const revokeInvitation = async (invitationId: string) => {
    setBusy(true);
    const response = await authApi.revokeInvitation(invitationId);
    setBusy(false);
    if (response.error) setError(`无法撤销邀请：${response.error}`);
    else await load();
  };

  const revokeMember = async (membershipId: string) => {
    if (!window.confirm("撤销此成员后，其当前租户会话将立即失效。继续吗？")) return;
    setBusy(true);
    const response = await authApi.revokeMembership(membershipId);
    setBusy(false);
    if (response.error) setError(`无法撤销成员：${response.error}`);
    else await load();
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
        <button type="button" aria-label="刷新成员与邀请" onClick={() => void load()} className="btn-secondary p-2"><RefreshCw size={13} /></button>
      </div>

      <form onSubmit={(event) => void createInvitation(event)} className="grid gap-2 md:grid-cols-[1fr_140px_auto]">
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="member@example.com"
          aria-label="受邀成员邮箱"
          className="rounded-md border border-line bg-bg px-3 py-2 text-xs text-ink"
        />
        <select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as "member" | "admin")} className="rounded-md border border-line bg-bg px-2 py-2 text-xs text-ink">
          <option value="member">成员</option>
          <option value="admin">团队管理员</option>
        </select>
        <button type="submit" disabled={busy} className="btn-primary inline-flex items-center justify-center gap-1.5 text-xs"><UserPlus size={13} />发送邀请</button>
      </form>

      {oneTimeLink && (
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
              <span className="text-[10px] text-ink-dim">{member.role}</span>
              {member.role !== "owner" && (
                <button type="button" disabled={busy} aria-label={`撤销 ${member.email}`} onClick={() => void revokeMember(member.membership_id)} className="rounded p-1.5 text-ink-mute hover:bg-err/10 hover:text-err"><UserMinus size={13} /></button>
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
              <button type="button" disabled={busy} onClick={() => void revokeInvitation(invitation.invitation_id)} className="text-[10px] text-err hover:underline">撤销</button>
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
