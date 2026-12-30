/*
@cypher schema=1 source_sha256=9bede779fdebeb37cb03eaca385061e82632648675f2775e4f9d0a443167ffaa
MERGE (self:File {path:"frontend/src/lib/auth.ts"})
MERGE (decodeJwt:Symbol {id:"frontend/src/lib/auth.ts::decodeJwtPayload",kind:"function"})
MERGE (getSession:Symbol {id:"frontend/src/lib/auth.ts::getSession",kind:"function"})
MERGE (setSessionToken:Symbol {id:"frontend/src/lib/auth.ts::setSessionToken",kind:"function"})
MERGE (clearSession:Symbol {id:"frontend/src/lib/auth.ts::clearSession",kind:"function"})
MERGE (dispatchSessionChanged:Symbol {id:"frontend/src/lib/auth.ts::dispatchSessionChanged",kind:"function"})
MERGE (subscribeSessionChanges:Symbol {id:"frontend/src/lib/auth.ts::subscribeToAuthSessionChanges",kind:"function"})
MERGE (api:Symbol {id:"frontend/src/lib/auth.ts::authApi",kind:"module"})
MERGE (self)-[:DEFINES]->(decodeJwt)
MERGE (self)-[:DEFINES]->(getSession)
MERGE (self)-[:DEFINES]->(setSessionToken)
MERGE (self)-[:DEFINES]->(clearSession)
MERGE (self)-[:DEFINES]->(dispatchSessionChanged)
MERGE (self)-[:DEFINES]->(subscribeSessionChanges)
MERGE (self)-[:DEFINES]->(api)
MERGE (getSession)-[:CALLS]->(clearSession)
MERGE (setSessionToken)-[:CALLS]->(dispatchSessionChanged)
MERGE (clearSession)-[:CALLS]->(dispatchSessionChanged)
@endcypher
*/
// Google 登录客户端 (per 2026-11-11 用户发令)
// 本地 JWT 存储 + claims 解码 (客户端只读解码, 验签由后端负责) + API 调用。

import { SESSION_EXP_COOKIE } from "@/lib/authCookie";
import { PRIMARY_SUPER_ADMIN_EMAIL } from "@/lib/auth/superAdmin";
import { resolveBackendUrl } from "@/lib/backendTarget";

const TOKEN_KEY = "star.access_token";
const AUTO_LOGIN_KEY = "star.auth.auto_login";
const TAB_SESSION_KEY = "star.auth.tab_session";
export { SESSION_EXP_COOKIE };
const SESSION_CHANGED_EVENT = "star.auth.session.changed";

export interface AutoLoginConfig {
  enabled: boolean;
  retentionDays: number;
  expiresAtMs: number;
}

export interface SetSessionOptions {
  autoLogin?: boolean;
  retentionDays?: number;
  nowMs?: number;
}

function dispatchSessionChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
  }
}

export function subscribeToAuthSessionChanges(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === window.localStorage && (event.key === TOKEN_KEY || event.key === null)) {
      listener();
    }
  };
  window.addEventListener(SESSION_CHANGED_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SESSION_CHANGED_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export interface StarJwtPayload {
  sub: string;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
  tenant_id: string;
  user_id: string;
  roles: string[];
  scope: string;
  email?: string;
  email_verified?: boolean;
  auth_provider?: string;
  tenant_membership_id?: string;
  tenant_membership_generation?: number;
  platform_operator?: boolean;
}

export interface StarSession {
  token: string;
  payload: StarJwtPayload;
  isAdmin: boolean;
}

export function decodeJwtPayload(token: string): StarJwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const body = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = body + "=".repeat((4 - (body.length % 4)) % 4);
    const json = decodeURIComponent(
      Array.from(atob(padded))
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
        .join(""),
    );
    const parsed = JSON.parse(json) as Partial<StarJwtPayload> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= 0
    ) {
      return null;
    }
    return parsed as StarJwtPayload;
  } catch {
    return null;
  }
}

export function getAutoLoginConfig(): AutoLoginConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTO_LOGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AutoLoginConfig>;
    if (
      typeof parsed.enabled === "boolean" &&
      typeof parsed.retentionDays === "number" &&
      typeof parsed.expiresAtMs === "number"
    ) {
      return {
        enabled: parsed.enabled,
        retentionDays: parsed.retentionDays,
        expiresAtMs: parsed.expiresAtMs,
      };
    }
  } catch {
    // Ignore malformed storage
  }
  return null;
}

function writeSessionCookie(expiresAtMs: number | null, persistent: boolean): void {
  if (typeof document === "undefined") return;
  if (expiresAtMs === null) {
    document.cookie = `${SESSION_EXP_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    return;
  }
  if (persistent) {
    const maxAgeSec = Math.max(1, Math.floor((expiresAtMs - Date.now()) / 1000));
    document.cookie = `${SESSION_EXP_COOKIE}=${expiresAtMs}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax`;
  } else {
    document.cookie = `${SESSION_EXP_COOKIE}=${expiresAtMs}; Path=/; SameSite=Lax`;
  }
}

export function getSession(nowMs = Date.now()): StarSession | null {
  if (typeof window === "undefined") return null;
  const token = window.localStorage.getItem(TOKEN_KEY);
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  if (payload.exp * 1000 <= nowMs) {
    clearSession();
    return null;
  }

  const autoCfg = getAutoLoginConfig();
  if (autoCfg?.enabled) {
    if (autoCfg.expiresAtMs <= nowMs) {
      clearSession();
      return null;
    }
  } else {
    // Without auto-login, require active browser tab session
    try {
      const hasTabSession = window.sessionStorage.getItem(TAB_SESSION_KEY) === "1";
      if (!hasTabSession) {
        clearSession();
        return null;
      }
    } catch {
      clearSession();
      return null;
    }
  }

  return {
    token,
    payload,
    isAdmin: payload.platform_operator === true,
  };
}

export function getSessionExpiryMs(session: StarSession): number {
  const jwtExpMs = session.payload.exp * 1000;
  const autoCfg = getAutoLoginConfig();
  if (autoCfg?.enabled) {
    return Math.min(jwtExpMs, autoCfg.expiresAtMs);
  }
  return jwtExpMs;
}

export function setSessionToken(token: string, options: SetSessionOptions = {}): StarSession | null {
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  const nowMs = options.nowMs ?? Date.now();
  const autoLogin = options.autoLogin === true;
  const retentionDays = Math.max(1, Math.min(30, options.retentionDays ?? 7));
  const jwtExpMs = payload.exp * 1000;
  const expiresAtMs = autoLogin
    ? Math.min(jwtExpMs, nowMs + retentionDays * 86_400_000)
    : jwtExpMs;

  window.localStorage.setItem(TOKEN_KEY, token);
  if (autoLogin) {
    window.localStorage.setItem(
      AUTO_LOGIN_KEY,
      JSON.stringify({ enabled: true, retentionDays, expiresAtMs } satisfies AutoLoginConfig),
    );
    try {
      window.sessionStorage.setItem(TAB_SESSION_KEY, "1");
    } catch {
      // Ignore
    }
    writeSessionCookie(expiresAtMs, true);
  } else {
    window.localStorage.removeItem(AUTO_LOGIN_KEY);
    try {
      window.sessionStorage.setItem(TAB_SESSION_KEY, "1");
    } catch {
      // Ignore
    }
    writeSessionCookie(expiresAtMs, false);
  }

  dispatchSessionChanged();
  return { token, payload, isAdmin: payload.platform_operator === true };
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(AUTO_LOGIN_KEY);
  try {
    window.sessionStorage.removeItem(TAB_SESSION_KEY);
  } catch {
    // Ignore
  }
  writeSessionCookie(null, false);
  // Best-effort expire any client-visible star_session cookie on logout
  if (typeof document !== "undefined") {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `star_session=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  }
  dispatchSessionChanged();
}

/** 后端同源调用 (next.config.js rewrites /api/v1/* → 本地 8081; Vercel 上后端不可达时 502, UI 优雅降级)。 */
async function apiGet<T>(path: string): Promise<{ status: number; body: T | null; error?: string }> {
  const session = getSession();
  const requestToken = session?.token ?? null;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (session) headers.Authorization = `Bearer ${session.token}`;
  try {
    const res = await fetch(resolveBackendUrl(path), {
      headers,
      credentials: "include",
    });
    if (!res.ok) {
      if (res.status === 401 && (!requestToken || getSession()?.token === requestToken)) {
        clearSession();
      }
      const text = await res.text();
      let code = `HTTP_${res.status}`;
      try {
        code = (JSON.parse(text) as { error?: string }).error ?? code;
      } catch {
        /* not json */
      }
      return { status: res.status, body: null, error: code };
    }
    return { status: res.status, body: (await res.json()) as T };
  } catch {
    return { status: 0, body: null, error: "NETWORK_UNREACHABLE" };
  }
}

export interface GoogleLoginResult {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: {
    user_id: string;
    tenant_id: string;
    membership_id: string;
    membership_generation: number;
    email: string;
    name?: string | null;
    is_admin: boolean;
    roles: string[];
  };
}

export interface GoogleTenantMembership {
  membership_id: string;
  tenant_id: string;
  tenant_kind: "personal" | "team";
  tenant_name: string;
  user_id: string;
  role: "owner" | "admin" | "member";
  generation: number;
  email: string;
  display_name?: string | null;
}

export interface GoogleTenantInvitation {
  invitation_id: string;
  tenant_id: string;
  email: string;
  role: "admin" | "member";
  expires_at: string;
}

export interface GoogleTenantInvitationPreview {
  email: string;
  tenant_name: string;
  role: "admin" | "member";
  expires_at: string;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  tenant: GoogleTenantMembership;
}

export interface OwnerTransferResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  previous_owner: GoogleTenantMembership;
  new_owner: GoogleTenantMembership;
}

export interface TenantStatusResponse {
  tenant_id: string;
  tenant_name: string;
  status: "active" | "suspended";
  version: number;
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  tenant?: GoogleTenantMembership;
}

export interface AccountProfileResponse {
  account: {
    user_id: string;
    email: string;
    display_name?: string | null;
    version: number;
  };
}

export interface AccountDeactivateResponse {
  status: "deactivated";
  revoked_memberships: number;
}

export interface AdminStatusBody {
  server_time: string;
  version: string;
  admin: { is_platform_operator: boolean; google_client_configured: boolean };
  auth: { provider: string; issuer: string; audience: string; token_ttl_seconds: number };
}

export interface MeBody {
  user_id: string;
  tenant_id: string;
  email?: string | null;
  roles: string[];
  is_admin: boolean;
  membership_id?: string;
  membership_generation?: number;
}

async function apiPost<T>(path: string, body: unknown): Promise<{ status: number; body: T | null; error?: string }> {
  const session = getSession();
  const requestToken = session?.token ?? null;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (session) headers.Authorization = `Bearer ${session.token}`;
  try {
    const response = await fetch(resolveBackendUrl(path), {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      if (response.status === 401 && (!requestToken || getSession()?.token === requestToken)) {
        clearSession();
      }
      let code = `HTTP_${response.status}`;
      try {
        code = (JSON.parse(await response.text()) as { error?: string }).error ?? code;
      } catch {
        /* response body is not JSON */
      }
      return { status: response.status, body: null, error: code };
    }
    return { status: response.status, body: (await response.json()) as T };
  } catch {
    return { status: 0, body: null, error: "NETWORK_UNREACHABLE" };
  }
}

async function apiPatch<T>(path: string, body: unknown): Promise<{ status: number; body: T | null; error?: string }> {
  const session = getSession();
  const requestToken = session?.token ?? null;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (session) headers.Authorization = `Bearer ${session.token}`;
  try {
    const response = await fetch(resolveBackendUrl(path), {
      method: "PATCH",
      headers,
      credentials: "include",
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      if (response.status === 401 && (!requestToken || getSession()?.token === requestToken)) {
        clearSession();
      }
      let code = `HTTP_${response.status}`;
      try {
        code = (JSON.parse(await response.text()) as { error?: string }).error ?? code;
      } catch {
        /* response body is not JSON */
      }
      return { status: response.status, body: null, error: code };
    }
    return { status: response.status, body: (await response.json()) as T };
  } catch {
    return { status: 0, body: null, error: "NETWORK_UNREACHABLE" };
  }
}

async function apiDelete(path: string): Promise<{ status: number; error?: string }> {
  const session = getSession();
  const requestToken = session?.token ?? null;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (session) headers.Authorization = `Bearer ${session.token}`;
  try {
    const response = await fetch(resolveBackendUrl(path), {
      method: "DELETE",
      headers,
      credentials: "include",
    });
    if (response.ok) return { status: response.status };
    if (response.status === 401 && (!requestToken || getSession()?.token === requestToken)) {
      clearSession();
    }
    let code = `HTTP_${response.status}`;
    try {
      code = (JSON.parse(await response.text()) as { error?: string }).error ?? code;
    } catch {
      /* response body is not JSON */
    }
    return { status: response.status, error: code };
  } catch {
    return { status: 0, error: "NETWORK_UNREACHABLE" };
  }
}

export function hasAdminSessionRole(session: StarSession | null): boolean {
  if (!session) return false;
  if (session.payload.platform_operator === true) return true;
  const roles = (session.payload.roles ?? []).map((r) => r.toLowerCase());
  return roles.some((r) => r === "admin" || r === "tenant_admin" || r === "owner");
}

/**
 * Client-side UX gate for Super-Admin Operations Console (`/ops`).
 * NOTE: Client JWT decoding is strictly for UI gating; server cryptographic verification
 * in `/api/ops/super-admin` via `hasSuperAdminAccess` is authoritative.
 */
export function isSuperAdminSession(session: StarSession | null): boolean {
  if (!session) return false;
  const { payload } = session;
  if (payload.platform_operator === true) return true;
  const roles = Array.isArray(payload.roles)
    ? payload.roles.map((r) => r.trim().toLowerCase())
    : [];
  if (roles.includes("platform_operator")) return true;
  const email = payload.email?.trim().toLowerCase();
  if (!email || payload.email_verified === false) return false;
  const verifiedSource =
    payload.email_verified === true ||
    payload.auth_provider === "google" ||
    payload.iss === "https://api.star.local";
  return email === PRIMARY_SUPER_ADMIN_EMAIL && verifiedSource;
}

export const authApi = {
  async loginWithGoogleIdToken(idToken: string): Promise<{ status: number; body: GoogleLoginResult | null; error?: string }> {
    try {
      const res = await fetch(resolveBackendUrl("/api/v1/auth/google"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id_token: idToken }),
      });
      if (!res.ok) {
        let code = `HTTP_${res.status}`;
        try {
          code = (JSON.parse(await res.text()) as { error?: string }).error ?? code;
        } catch {
          /* not json */
        }
        return { status: res.status, body: null, error: code };
      }
      return { status: res.status, body: (await res.json()) as GoogleLoginResult };
    } catch {
      return { status: 0, body: null, error: "NETWORK_UNREACHABLE" };
    }
  },
  me: () => apiGet<MeBody>("/api/v1/auth/me"),
  adminStatus: () => apiGet<AdminStatusBody>("/api/v1/admin/status"),
  tenants: () => apiGet<{ items: GoogleTenantMembership[]; team_creation_enabled: boolean }>("/api/v1/auth/tenants"),
  tenantMembers: () => apiGet<{ items: GoogleTenantMembership[] }>("/api/v1/auth/memberships"),
  createTeamTenant: (name: string, idempotencyKey: string) =>
    apiPost<TokenResponse>("/api/v1/auth/tenants", { name, idempotency_key: idempotencyKey }),
  selectTenant: (tenant_id: string) => apiPost<TokenResponse>("/api/v1/auth/tenant", { tenant_id }),
  renameTenant: (name: string) => apiPatch<{ tenant: GoogleTenantMembership }>("/api/v1/auth/tenant", { name }),
  transferOwnership: (targetMembershipId: string) =>
    apiPost<OwnerTransferResponse>("/api/v1/auth/tenant/owner-transfer", {
      target_membership_id: targetMembershipId,
    }),
  updateTenantStatus: (status: "active" | "suspended") =>
    apiPatch<TenantStatusResponse>("/api/v1/auth/tenant/status", { status }),
  updateAccountProfile: (displayName: string) =>
    apiPatch<AccountProfileResponse>("/api/v1/auth/account", { display_name: displayName }),
  deactivateAccount: () =>
    apiPost<AccountDeactivateResponse>("/api/v1/auth/account/deactivate", { confirm: true }),
  updateMembershipRole: (membershipId: string, role: "owner" | "admin" | "member") =>
    apiPatch<{ membership: GoogleTenantMembership }>(
      `/api/v1/auth/memberships/${encodeURIComponent(membershipId)}`,
      { role },
    ),
  logout: async () => {
    const res = await apiPost<void>("/api/v1/auth/logout", {});
    // Also clear all per-user encrypted provider cookies so the next user on this browser starts clean
    if (typeof window !== "undefined") {
      await Promise.allSettled([
        fetch("/api/providers/doubao/session", { method: "DELETE", credentials: "include" }),
        fetch("/api/providers/workbuddy/session", { method: "DELETE", credentials: "include" }),
        fetch("/api/providers/google/session", { method: "DELETE", credentials: "include" }),
      ]);
    }
    return res;
  },
  invitations: () => apiGet<{ items: GoogleTenantInvitation[] }>("/api/v1/auth/invitations"),
  createInvitation: (email: string, role: "member" | "admin") =>
    apiPost<{ invitation: GoogleTenantInvitation; token: string }>("/api/v1/auth/invitations", { email, role }),
  previewInvitation: (token: string) =>
    apiPost<GoogleTenantInvitationPreview>("/api/v1/auth/invitations/preview", { token }),
  acceptInvitation: (token: string, idToken: string) =>
    apiPost<TokenResponse>("/api/v1/auth/invitations/accept", { token, id_token: idToken }),
  revokeInvitation: (id: string) => apiDelete(`/api/v1/auth/invitations/${encodeURIComponent(id)}`),
  revokeMembership: (id: string) => apiDelete(`/api/v1/auth/memberships/${encodeURIComponent(id)}`),
};
