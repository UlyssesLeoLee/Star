/*
@cypher schema=1 source_sha256=992ad0f86f52390fb3b714734cc5da5ba0c47d3612b66e756df6fc667f367e26
MERGE (self:File {path:"frontend/src/components/auth/GoogleTenantManagement.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::GoogleTenantManagement",kind:"suite"})
MERGE (component:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.tsx::GoogleTenantManagement",kind:"component"})
MERGE (auth:File {path:"frontend/src/lib/auth.ts"})
MERGE (set_session:Symbol {id:"frontend/src/lib/auth.ts::setSessionToken",kind:"function"})
MERGE (clear_session:Symbol {id:"frontend/src/lib/auth.ts::clearSession",kind:"function"})
MERGE (token_for:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::tokenFor",kind:"function"})
MERGE (membership:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::membership",kind:"function"})
MERGE (deferred:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::deferred",kind:"function"})
MERGE (replacement_test:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::replacement_ignores_old_tenant_responses",kind:"test"})
MERGE (logout_test:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::logout_drops_pending_invitation_result",kind:"test"})
MERGE (storage_test:Symbol {id:"frontend/src/components/auth/GoogleTenantManagement.test.tsx::cross_tab_session_change_clears_previous_tenant",kind:"test"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(component)
MERGE (self)-[:IMPORTS]->(auth)
MERGE (self)-[:DEFINES]->(token_for)
MERGE (self)-[:DEFINES]->(membership)
MERGE (self)-[:DEFINES]->(deferred)
MERGE (suite)-[:CONTAINS]->(replacement_test)
MERGE (suite)-[:CONTAINS]->(logout_test)
MERGE (suite)-[:CONTAINS]->(storage_test)
MERGE (suite)-[:TESTS]->(component)
MERGE (replacement_test)-[:CALLS]->(token_for)
MERGE (replacement_test)-[:CALLS]->(membership)
MERGE (replacement_test)-[:CALLS]->(deferred)
MERGE (replacement_test)-[:CALLS]->(set_session)
MERGE (logout_test)-[:CALLS]->(membership)
MERGE (logout_test)-[:CALLS]->(deferred)
MERGE (logout_test)-[:CALLS]->(set_session)
MERGE (logout_test)-[:CALLS]->(clear_session)
MERGE (storage_test)-[:CALLS]->(token_for)
MERGE (storage_test)-[:CALLS]->(membership)
MERGE (storage_test)-[:CALLS]->(set_session)
@endcypher
*/
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GoogleTenantManagement } from "./GoogleTenantManagement";
import {
  authApi,
  clearSession,
  setSessionToken,
  type GoogleTenantInvitation,
  type GoogleTenantMembership,
} from "@/lib/auth";

function base64Url(value: string): string {
  return btoa(value).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function tokenFor(userId: string, tenantId: string): string {
  const payload = {
    sub: userId,
    iss: "https://issuer.test",
    aud: "star-ui-test",
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
    tenant_id: tenantId,
    user_id: userId,
    roles: ["member"],
    scope: "tenant",
    auth_provider: "google",
  };
  return `header.${base64Url(JSON.stringify(payload))}.signature`;
}

function membership(
  tenantId: string,
  tenantName: string,
  kind: GoogleTenantMembership["tenant_kind"],
  userId: string,
  email: string,
): GoogleTenantMembership {
  return {
    membership_id: `membership-${tenantId}-${userId}`,
    tenant_id: tenantId,
    tenant_kind: kind,
    tenant_name: tenantName,
    user_id: userId,
    role: kind === "team" ? "admin" : "owner",
    generation: 1,
    email,
    display_name: userId,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const ok = <T,>(body: T) => ({ status: 200, body });

const teamA = membership("tenant-a", "Team A", "team", "user-a", "owner-a@example.test");
const nonManagerTeamA = { ...teamA, role: "member" as const };
const teamB = membership("tenant-b", "Team B", "team", "user-b", "owner-b@example.test");
const memberA = membership("tenant-a", "Team A", "team", "member-a", "member-a@example.test");

beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  window.localStorage.clear();
});

describe("GoogleTenantManagement session isolation", () => {
  it("ignores pending team responses after the active session changes tenant", async () => {
    const membersPending = deferred<{ status: number; body: { items: GoogleTenantMembership[] } }>();
    const invitationsPending = deferred<{ status: number; body: { items: GoogleTenantInvitation[] } }>();

    vi.spyOn(authApi, "tenants")
      .mockResolvedValueOnce(ok({ items: [teamA], team_creation_enabled: true }))
      .mockResolvedValueOnce(ok({ items: [teamB], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers")
      .mockReturnValueOnce(membersPending.promise)
      .mockResolvedValue(ok({ items: [teamB] }));
    vi.spyOn(authApi, "invitations")
      .mockReturnValueOnce(invitationsPending.promise)
      .mockResolvedValue(ok({ items: [] }));

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);

    expect(await screen.findByText("Team A · 成员与邀请")).toBeTruthy();
    await waitFor(() => expect(authApi.tenantMembers).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("受邀成员邮箱"), {
      target: { value: "draft@example.test" },
    });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "admin" } });

    act(() => {
      setSessionToken(tokenFor("user-b", "tenant-b"));
    });

    expect(await screen.findByText("Team B · 成员与邀请")).toBeTruthy();
    expect((screen.getByLabelText("受邀成员邮箱") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("受邀成员角色") as HTMLSelectElement).value).toBe("member");
    await act(async () => {
      membersPending.resolve(ok({ items: [memberA] }));
      invitationsPending.resolve(ok({ items: [] }));
      await Promise.all([membersPending.promise, invitationsPending.promise]);
    });

    expect(screen.queryByText("member-a@example.test")).toBeNull();
    expect(screen.queryByText("Team A · 成员与邀请")).toBeNull();
  });

  it("does not restore a pending invitation link after logout", async () => {
    const invitationPending = deferred<{
      status: number;
      body: { invitation: GoogleTenantInvitation; token: string };
    }>();

    vi.spyOn(authApi, "tenants").mockResolvedValue(ok({ items: [teamA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers").mockResolvedValue(ok({ items: [teamA] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));
    vi.spyOn(authApi, "createInvitation").mockReturnValue(invitationPending.promise);

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);
    expect(await screen.findByText("Team A · 成员与邀请")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("受邀成员邮箱"), {
      target: { value: "new-member@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /发送邀请/ }));
    await waitFor(() => expect(authApi.createInvitation).toHaveBeenCalledTimes(1));

    act(() => clearSession());
    expect(screen.queryByText("Team A · 成员与邀请")).toBeNull();

    const invitation: GoogleTenantInvitation = {
      invitation_id: "invitation-a",
      tenant_id: "tenant-a",
      email: "new-member@example.test",
      role: "member",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    await act(async () => {
      invitationPending.resolve({ status: 201, body: { invitation, token: "private-invite-token" } });
      await invitationPending.promise;
    });

    expect(screen.queryByLabelText("一次性邀请链接")).toBeNull();
    expect(screen.queryByText(/private-invite-token/)).toBeNull();
  });

  it("keeps a one-time invitation link on ordinary focus refresh", async () => {
    const invitation: GoogleTenantInvitation = {
      invitation_id: "invitation-focus",
      tenant_id: "tenant-a",
      email: "new-member@example.test",
      role: "member",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    vi.spyOn(authApi, "tenants").mockResolvedValue(ok({ items: [teamA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers").mockResolvedValue(ok({ items: [teamA] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));
    vi.spyOn(authApi, "createInvitation").mockResolvedValue({
      status: 201,
      body: { invitation, token: "private-invite-token" },
    });

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);
    expect(await screen.findByText("Team A · 成员与邀请")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("受邀成员邮箱"), {
      target: { value: "new-member@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /发送邀请/ }));

    const link = await screen.findByLabelText("一次性邀请链接");
    expect((link as HTMLInputElement).value).toContain("private-invite-token");
    await waitFor(() => expect(authApi.tenants).toHaveBeenCalledTimes(2));

    act(() => window.dispatchEvent(new Event("focus")));

    await waitFor(() => expect(authApi.tenants).toHaveBeenCalledTimes(3));
    expect((screen.getByLabelText("一次性邀请链接") as HTMLInputElement).value).toContain("private-invite-token");
  });

  it("disables member management when owner data is unavailable", async () => {
    vi.spyOn(authApi, "tenants").mockResolvedValue(ok({ items: [teamA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers").mockResolvedValue({
      status: 503,
      body: null,
      error: "TENANT_OWNER_UNAVAILABLE",
    });
    vi.spyOn(authApi, "invitations").mockResolvedValue({
      status: 503,
      body: null,
      error: "TENANT_OWNER_UNAVAILABLE",
    });

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);

    expect(await screen.findByText(/成员权限读取失败/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /发送邀请/ }).hasAttribute("disabled")).toBe(true);
    expect((screen.getByLabelText("受邀成员邮箱") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("combobox") as HTMLSelectElement).disabled).toBe(true);
  });

  it("disables member management for a non-manager membership", async () => {
    vi.spyOn(authApi, "tenants").mockResolvedValue(ok({ items: [nonManagerTeamA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers").mockResolvedValue(ok({ items: [teamA] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);

    expect(await screen.findByText("Team A · 成员与邀请")).toBeTruthy();
    expect(screen.getByRole("button", { name: /发送邀请/ }).hasAttribute("disabled")).toBe(true);
    expect((screen.getByLabelText("受邀成员邮箱") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("combobox") as HTMLSelectElement).disabled).toBe(true);
  });

  it("clears the previous tenant view on a cross-tab token change", async () => {
    vi.spyOn(authApi, "tenants")
      .mockResolvedValueOnce(ok({ items: [teamA], team_creation_enabled: true }))
      .mockResolvedValueOnce({ status: 503, body: null, error: "TENANT_OWNER_UNAVAILABLE" });
    vi.spyOn(authApi, "tenantMembers").mockResolvedValue(ok({ items: [memberA] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));

    const oldToken = tokenFor("user-a", "tenant-a");
    expect(setSessionToken(oldToken)).not.toBeNull();
    render(<GoogleTenantManagement />);
    expect(await screen.findByText("member-a@example.test")).toBeTruthy();

    const nextToken = tokenFor("user-b", "tenant-b");
    window.localStorage.setItem("star.access_token", nextToken);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", {
        key: "star.access_token",
        oldValue: oldToken,
        newValue: nextToken,
        storageArea: window.localStorage,
      }));
    });

    await waitFor(() => expect(screen.queryByText("member-a@example.test")).toBeNull());
    expect(await screen.findByText(/租户读取失败/)).toBeTruthy();
  });

  it("allows team owner to transfer ownership and refreshes the session token", async () => {
    const ownerTeamA: GoogleTenantMembership = { ...teamA, role: "owner" };
    const demotedTeamA: GoogleTenantMembership = { ...teamA, role: "admin", generation: 2 };
    const promotedMemberA: GoogleTenantMembership = { ...memberA, role: "owner", generation: 2 };
    const refreshedToken = tokenFor("user-a", "tenant-a");

    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(authApi, "tenants")
      .mockResolvedValueOnce(ok({ items: [ownerTeamA], team_creation_enabled: true }))
      .mockResolvedValueOnce(ok({ items: [demotedTeamA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers")
      .mockResolvedValueOnce(ok({ items: [ownerTeamA, memberA] }))
      .mockResolvedValueOnce(ok({ items: [demotedTeamA, promotedMemberA] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));
    const transferSpy = vi.spyOn(authApi, "transferOwnership").mockResolvedValue(
      ok({
        access_token: refreshedToken,
        token_type: "Bearer",
        expires_in: 3600,
        previous_owner: demotedTeamA,
        new_owner: promotedMemberA,
      }),
    );

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);

    const transferBtn = await screen.findByLabelText("转移所有权给 member-a@example.test");
    fireEvent.click(transferBtn);

    await waitFor(() => expect(transferSpy).toHaveBeenCalledWith(memberA.membership_id));
    await waitFor(() => expect(screen.queryByLabelText("停用当前团队")).toBeNull());
  });

  it("allows team owner to suspend team and falls back to personal session", async () => {
    const ownerTeamA: GoogleTenantMembership = { ...teamA, role: "owner" };
    const personalA = membership("personal-a", "Personal", "personal", "user-a", "owner-a@example.test");
    const personalToken = tokenFor("user-a", "personal-a");

    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(authApi, "tenants")
      .mockResolvedValueOnce(ok({ items: [ownerTeamA, personalA], team_creation_enabled: true }))
      .mockResolvedValueOnce(ok({ items: [personalA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers").mockResolvedValue(ok({ items: [ownerTeamA] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));
    const statusSpy = vi.spyOn(authApi, "updateTenantStatus").mockResolvedValue(
      ok({
        tenant_id: "tenant-a",
        tenant_name: "Team A",
        status: "suspended",
        version: 2,
        access_token: personalToken,
        token_type: "Bearer",
        expires_in: 3600,
        tenant: personalA,
      }),
    );

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);

    const suspendBtn = await screen.findByLabelText("停用当前团队");
    fireEvent.click(suspendBtn);

    await waitFor(() => expect(statusSpy).toHaveBeenCalledWith("suspended"));
    expect(await screen.findByText(/当前是个人租户/)).toBeTruthy();
  });

  it("allows team manager to update a member role", async () => {
    const updatedMember: GoogleTenantMembership = { ...memberA, role: "member", generation: 2 };
    vi.spyOn(authApi, "tenants").mockResolvedValue(ok({ items: [teamA], team_creation_enabled: true }));
    vi.spyOn(authApi, "tenantMembers")
      .mockResolvedValueOnce(ok({ items: [teamA, memberA] }))
      .mockResolvedValueOnce(ok({ items: [teamA, updatedMember] }));
    vi.spyOn(authApi, "invitations").mockResolvedValue(ok({ items: [] }));
    const roleSpy = vi.spyOn(authApi, "updateMembershipRole").mockResolvedValue(
      ok({ membership: updatedMember }),
    );

    expect(setSessionToken(tokenFor("user-a", "tenant-a"))).not.toBeNull();
    render(<GoogleTenantManagement />);

    const roleSelect = await screen.findByLabelText("调整 member-a@example.test 角色");
    fireEvent.change(roleSelect, { target: { value: "member" } });

    await waitFor(() => expect(roleSpy).toHaveBeenCalledWith(memberA.membership_id, "member"));
  });
});
