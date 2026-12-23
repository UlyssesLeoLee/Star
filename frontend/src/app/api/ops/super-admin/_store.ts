// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/ops/super-admin/_store.ts
//
// Bounded persistent-friendly in-memory governance store for Super-Admin Operations Console.
// Enforces anti-lockout invariants for `lidian727@gmail.com` and active `platform_operator` accounts,
// bounded audit ledger, tenant quotas, atomic app canary/rollback state, and runtime controls.

import crypto from "node:crypto";
import type { VerifiedActorClaims } from "@/app/api/providers/_shared/accountSession";
import {
  getSuperAdminVerificationSource,
  PRIMARY_SUPER_ADMIN_EMAIL,
  type SuperAdminVerificationSource,
} from "@/lib/auth/superAdmin";

export const MAX_AUDIT_TRAIL_ENTRIES = 500;

export type SuperAdminUserRole = "platform_operator" | "tenant_admin" | "member" | "service_account";
export type EntityStatus = "active" | "suspended";
export type HotUpdateChannel = "stable" | "canary" | "pinned";
export type AppReleaseStatus = "healthy" | "canary" | "degraded" | "rolled_back";

export interface SuperAdminTenant {
  id: string;
  name: string;
  memberCount: number;
  projectCount: number;
  concurrentRunLimit: number;
  storageUsedGb: number;
  storageLimitGb: number;
  status: EntityStatus;
  updatedAt: string;
}

export interface SuperAdminUser {
  id: string;
  name: string;
  email: string;
  role: SuperAdminUserRole;
  baseRole: Exclude<SuperAdminUserRole, "platform_operator">;
  tenantName: string;
  tenantRole: string;
  isPrimarySuperAdmin: boolean;
  status: EntityStatus;
  updatedAt: string;
}

export interface AppCompatibilityCheck {
  ok: boolean;
  text: string;
}

export interface SuperAdminAppRelease {
  appName: string;
  kind: string;
  currentVersion: string;
  previousVersion: string | null;
  targetVersion: string | null;
  canaryWeight: number;
  status: AppReleaseStatus;
  contract: string;
  contractTone: "ok" | "warn";
  checks: AppCompatibilityCheck[];
  updatedAt: string;
}

export interface PlatformControls {
  maintenanceMode: boolean;
  teamCreationEnabled: boolean;
  hotUpdateChannel: HotUpdateChannel;
  regressionMinCoveragePct: number;
  maxConcurrentRunsPerTenant: number;
  updatedAt: string;
}

export interface SuperAdminAuditEntry {
  id: string;
  actorId: string;
  actorEmail: string | null;
  verificationSource: SuperAdminVerificationSource;
  action: SuperAdminMutationAction;
  target: string;
  summary: string;
  reason?: string;
  createdAt: string;
}

export type SuperAdminMutationAction =
  | "update_tenant_quota"
  | "toggle_tenant_status"
  | "grant_operator"
  | "revoke_operator"
  | "toggle_user_status"
  | "update_platform_controls"
  | "trigger_app_canary"
  | "rollback_app_release";

export interface SuperAdminSummary {
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  totalUsers: number;
  activeUsers: number;
  activeOperators: number;
  canaryApps: number;
  healthyApps: number;
  auditCount: number;
}

export interface SuperAdminOperatorInfo {
  actorId: string;
  email: string | null;
  roles: string[];
  platformOperator: boolean;
  verificationSource: SuperAdminVerificationSource;
  isPrimarySuperAdmin: boolean;
}

export interface SuperAdminSnapshot {
  operator: SuperAdminOperatorInfo;
  summary: SuperAdminSummary;
  tenants: SuperAdminTenant[];
  users: SuperAdminUser[];
  apps: SuperAdminAppRelease[];
  platformControls: PlatformControls;
  auditTrail: SuperAdminAuditEntry[];
}

export type SuperAdminMutationResult =
  | { ok: true; auditEntry: SuperAdminAuditEntry; snapshot: SuperAdminSnapshot }
  | { ok: false; status: 400 | 404 | 409; error: string; message: string };

interface SuperAdminStoreState {
  tenants: SuperAdminTenant[];
  users: SuperAdminUser[];
  apps: SuperAdminAppRelease[];
  platformControls: PlatformControls;
  auditTrail: SuperAdminAuditEntry[];
}

const GLOBAL_STORE_KEY = "__starSuperAdminGovernanceStoreV1";

function createInitialState(): SuperAdminStoreState {
  const seededAt = "2026-12-23T00:00:00.000Z";
  return {
    tenants: [
      {
        id: "ten-physis",
        name: "Physis 研发",
        memberCount: 12,
        projectCount: 3,
        concurrentRunLimit: 20,
        storageUsedGb: 20,
        storageLimitGb: 200,
        status: "active",
        updatedAt: seededAt,
      },
      {
        id: "ten-stargate",
        name: "StarGate",
        memberCount: 4,
        projectCount: 1,
        concurrentRunLimit: 10,
        storageUsedGb: 5,
        storageLimitGb: 50,
        status: "active",
        updatedAt: seededAt,
      },
      {
        id: "ten-qa-sandbox",
        name: "QA Isolated Sandbox",
        memberCount: 6,
        projectCount: 2,
        concurrentRunLimit: 16,
        storageUsedGb: 8,
        storageLimitGb: 100,
        status: "active",
        updatedAt: seededAt,
      },
      {
        id: "ten-mobile-trial",
        name: "试用 · Mobile",
        memberCount: 2,
        projectCount: 1,
        concurrentRunLimit: 4,
        storageUsedGb: 2,
        storageLimitGb: 10,
        status: "active",
        updatedAt: seededAt,
      },
    ],
    users: [
      {
        id: "usr-superadmin-lidian727",
        name: "Lidian (Primary Super Admin)",
        email: PRIMARY_SUPER_ADMIN_EMAIL,
        role: "platform_operator",
        baseRole: "tenant_admin",
        tenantName: "全部租户",
        tenantRole: "主超级管理员 · 不可降级",
        isPrimarySuperAdmin: true,
        status: "active",
        updatedAt: seededAt,
      },
      {
        id: "usr-ulysses",
        name: "Ulysses",
        email: "ulysses@star.local",
        role: "tenant_admin",
        baseRole: "tenant_admin",
        tenantName: "Physis 研发",
        tenantRole: "Project 管理员",
        isPrimarySuperAdmin: false,
        status: "active",
        updatedAt: seededAt,
      },
      {
        id: "usr-lin",
        name: "林",
        email: "lin@star.local",
        role: "member",
        baseRole: "member",
        tenantName: "Physis 研发",
        tenantRole: "开发者",
        isPrimarySuperAdmin: false,
        status: "active",
        updatedAt: seededAt,
      },
      {
        id: "svc-agent-b",
        name: "Agent B",
        email: "agent-b@service.star.local",
        role: "service_account",
        baseRole: "service_account",
        tenantName: "Physis 研发",
        tenantRole: "Worker · 仅本 Worktree",
        isPrimarySuperAdmin: false,
        status: "active",
        updatedAt: seededAt,
      },
    ],
    apps: [
      {
        appName: "star-api-rest",
        kind: "服务 · REST API",
        currentVersion: "0.4.2",
        previousVersion: "0.4.1",
        targetVersion: "0.4.3",
        canaryWeight: 0,
        status: "healthy",
        contract: "v3 兼容",
        contractTone: "ok",
        checks: [
          { ok: true, text: "镜像已签名，SBOM 通过" },
          { ok: true, text: "API 契约与依赖方兼容" },
          { ok: true, text: "无破坏性数据库迁移" },
        ],
        updatedAt: seededAt,
      },
      {
        appName: "star-bff",
        kind: "服务 · 前端网关",
        currentVersion: "0.2.0",
        previousVersion: "0.1.9",
        targetVersion: null,
        canaryWeight: 0,
        status: "healthy",
        contract: "v3 兼容",
        contractTone: "ok",
        checks: [{ ok: true, text: "当前已是最新稳定版本" }],
        updatedAt: seededAt,
      },
      {
        appName: "canvas-engine",
        kind: "服务 · 画布平台",
        currentVersion: "0.3.1",
        previousVersion: "0.3.0",
        targetVersion: "0.3.2",
        canaryWeight: 0,
        status: "healthy",
        contract: "v2 兼容",
        contractTone: "ok",
        checks: [
          { ok: true, text: "镜像已签名，SBOM 通过" },
          { ok: true, text: "API 契约与依赖方兼容" },
        ],
        updatedAt: seededAt,
      },
      {
        appName: "domain-canvas",
        kind: "服务 · 画布业务域",
        currentVersion: "0.3.0",
        previousVersion: "0.2.9",
        targetVersion: "0.4.0",
        canaryWeight: 10,
        status: "canary",
        contract: "需迁移",
        contractTone: "warn",
        checks: [
          { ok: true, text: "镜像已签名，SBOM 无新增阻断许可证" },
          { ok: true, text: "对外 API v3 不变，新增字段向后兼容" },
          { ok: false, text: "数据库迁移含删列：需先发布扩展步骤" },
          { ok: true, text: "依赖方 canvas-engine 0.3.1 满足 requires >= 0.3.0" },
        ],
        updatedAt: seededAt,
      },
      {
        appName: "star-ops",
        kind: "服务 · 平台治理",
        currentVersion: "0.5.0",
        previousVersion: "0.4.9",
        targetVersion: "0.5.1",
        canaryWeight: 0,
        status: "healthy",
        contract: "v3 兼容",
        contractTone: "ok",
        checks: [
          { ok: true, text: "Super-Admin RBAC 策略与审计账本就绪" },
          { ok: true, text: "零未接入占位控制项" },
        ],
        updatedAt: seededAt,
      },
    ],
    platformControls: {
      maintenanceMode: false,
      teamCreationEnabled: true,
      hotUpdateChannel: "stable",
      regressionMinCoveragePct: 95,
      maxConcurrentRunsPerTenant: 20,
      updatedAt: seededAt,
    },
    auditTrail: [],
  };
}

function getStore(): SuperAdminStoreState {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = createInitialState();
  }
  return g[GLOBAL_STORE_KEY] as SuperAdminStoreState;
}

/** Test-only helper to restore the Super-Admin governance store to deterministic defaults. */
export function _resetSuperAdminStoreForTests(): void {
  const g = globalThis as Record<string, unknown>;
  g[GLOBAL_STORE_KEY] = createInitialState();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildOperatorInfo(claims: VerifiedActorClaims): SuperAdminOperatorInfo {
  return {
    actorId: claims.actorId,
    email: claims.email ?? null,
    roles: [...claims.roles],
    platformOperator: claims.platformOperator,
    verificationSource: getSuperAdminVerificationSource(claims),
    isPrimarySuperAdmin: claims.email?.trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL,
  };
}

export function getSuperAdminSnapshot(claims: VerifiedActorClaims): SuperAdminSnapshot {
  const store = getStore();
  const tenants = clone(store.tenants);
  const users = clone(store.users);
  const apps = clone(store.apps);
  const platformControls = clone(store.platformControls);
  const auditTrail = clone(store.auditTrail);

  const summary: SuperAdminSummary = {
    totalTenants: tenants.length,
    activeTenants: tenants.filter((t) => t.status === "active").length,
    suspendedTenants: tenants.filter((t) => t.status === "suspended").length,
    totalUsers: users.length,
    activeUsers: users.filter((u) => u.status === "active").length,
    activeOperators: users.filter((u) => u.role === "platform_operator" && u.status === "active").length,
    canaryApps: apps.filter((a) => a.status === "canary").length,
    healthyApps: apps.filter((a) => a.status === "healthy").length,
    auditCount: auditTrail.length,
  };

  return {
    operator: buildOperatorInfo(claims),
    summary,
    tenants,
    users,
    apps,
    platformControls,
    auditTrail,
  };
}

function appendAudit(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  input: {
    action: SuperAdminMutationAction;
    target: string;
    summary: string;
    reason?: string;
  },
): SuperAdminAuditEntry {
  const entry: SuperAdminAuditEntry = {
    id: `sa_aud_${crypto.randomUUID()}`,
    actorId: claims.actorId,
    actorEmail: claims.email ?? null,
    verificationSource: getSuperAdminVerificationSource(claims),
    action: input.action,
    target: input.target,
    summary: input.summary,
    ...(input.reason ? { reason: input.reason } : {}),
    createdAt: new Date().toISOString(),
  };
  store.auditTrail.unshift(entry);
  if (store.auditTrail.length > MAX_AUDIT_TRAIL_ENTRIES) {
    store.auditTrail.length = MAX_AUDIT_TRAIL_ENTRIES;
  }
  return entry;
}

function fail(
  status: 400 | 404 | 409,
  error: string,
  message: string,
): SuperAdminMutationResult {
  return { ok: false, status, error, message };
}

function isPrimaryProtectedUser(user: SuperAdminUser): boolean {
  return user.isPrimarySuperAdmin || user.email.trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL;
}

function countActiveOperators(users: readonly SuperAdminUser[]): number {
  return users.filter((u) => u.role === "platform_operator" && u.status === "active").length;
}

function sanitizeReason(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 500);
  return trimmed.length > 0 ? trimmed : undefined;
}

function handleTenantQuotaMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const tenantId = typeof body.tenantId === "string" ? body.tenantId.trim() : "";
  const concurrentRunLimit = body.concurrentRunLimit;
  const storageLimitGb = body.storageLimitGb;
  if (
    !tenantId ||
    typeof concurrentRunLimit !== "number" ||
    !Number.isInteger(concurrentRunLimit) ||
    concurrentRunLimit < 1 ||
    concurrentRunLimit > 1000 ||
    typeof storageLimitGb !== "number" ||
    !Number.isInteger(storageLimitGb) ||
    storageLimitGb < 1 ||
    storageLimitGb > 100_000
  ) {
    return fail(
      400,
      "INVALID_QUOTA",
      "tenantId, integer concurrentRunLimit (1..1000), and integer storageLimitGb (1..100000) are required.",
    );
  }
  const tenant = store.tenants.find((t) => t.id === tenantId);
  if (!tenant) {
    return fail(404, "TENANT_NOT_FOUND", `Tenant ${tenantId} not found.`);
  }
  tenant.concurrentRunLimit = concurrentRunLimit;
  tenant.storageLimitGb = storageLimitGb;
  tenant.updatedAt = new Date().toISOString();

  const auditEntry = appendAudit(store, claims, {
    action: "update_tenant_quota",
    target: tenant.id,
    summary: `Updated quota for ${tenant.name}: runs=${concurrentRunLimit}, storage=${storageLimitGb}GB`,
    reason: sanitizeReason(body.reason),
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

function handleTenantStatusMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const tenantId = typeof body.tenantId === "string" ? body.tenantId.trim() : "";
  const status = body.status;
  if (!tenantId || (status !== "active" && status !== "suspended")) {
    return fail(
      400,
      "INVALID_TENANT_STATUS",
      "tenantId and status ('active' | 'suspended') are required.",
    );
  }
  const tenant = store.tenants.find((t) => t.id === tenantId);
  if (!tenant) {
    return fail(404, "TENANT_NOT_FOUND", `Tenant ${tenantId} not found.`);
  }
  tenant.status = status;
  tenant.updatedAt = new Date().toISOString();

  const auditEntry = appendAudit(store, claims, {
    action: "toggle_tenant_status",
    target: tenant.id,
    summary: `Set tenant ${tenant.name} status to ${status}`,
    reason: sanitizeReason(body.reason),
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

function handleOperatorRoleMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
  action: "grant_operator" | "revoke_operator",
): SuperAdminMutationResult {
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!userId) {
    return fail(400, "INVALID_USER_ID", "userId is required.");
  }
  const user = store.users.find((u) => u.id === userId);
  if (!user) {
    return fail(404, "USER_NOT_FOUND", `User ${userId} not found.`);
  }

  if (action === "revoke_operator") {
    if (
      isPrimaryProtectedUser(user) ||
      (user.role === "platform_operator" && countActiveOperators(store.users) <= 1)
    ) {
      return fail(
        409,
        "LAST_OPERATOR_PROTECTED",
        `Primary super-admin ${PRIMARY_SUPER_ADMIN_EMAIL} and the last active platform_operator cannot be revoked.`,
      );
    }
    user.role = user.baseRole;
  } else {
    user.role = "platform_operator";
  }

  user.updatedAt = new Date().toISOString();
  const auditEntry = appendAudit(store, claims, {
    action,
    target: user.id,
    summary:
      action === "grant_operator"
        ? `Granted platform_operator to ${user.email}`
        : `Revoked platform_operator from ${user.email}`,
    reason: sanitizeReason(body.reason),
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

function handleUserStatusMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const status = body.status;
  if (!userId || (status !== "active" && status !== "suspended")) {
    return fail(
      400,
      "INVALID_USER_STATUS",
      "userId and status ('active' | 'suspended') are required.",
    );
  }
  const user = store.users.find((u) => u.id === userId);
  if (!user) {
    return fail(404, "USER_NOT_FOUND", `User ${userId} not found.`);
  }
  if (status === "suspended") {
    if (isPrimaryProtectedUser(user)) {
      return fail(
        409,
        "PRIMARY_SUPER_ADMIN_PROTECTED",
        `Primary super-admin ${PRIMARY_SUPER_ADMIN_EMAIL} cannot be suspended.`,
      );
    }
  }
  user.status = status;
  user.updatedAt = new Date().toISOString();

  const auditEntry = appendAudit(store, claims, {
    action: "toggle_user_status",
    target: user.id,
    summary: `Set user ${user.email} status to ${status}`,
    reason: sanitizeReason(body.reason),
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

function handlePlatformControlsMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const next = { ...store.platformControls };
  let updatedFields = 0;

  if (body.maintenanceMode !== undefined) {
    if (typeof body.maintenanceMode !== "boolean") {
      return fail(400, "INVALID_PLATFORM_CONTROLS", "maintenanceMode must be boolean.");
    }
    next.maintenanceMode = body.maintenanceMode;
    updatedFields += 1;
  }
  if (body.teamCreationEnabled !== undefined) {
    if (typeof body.teamCreationEnabled !== "boolean") {
      return fail(400, "INVALID_PLATFORM_CONTROLS", "teamCreationEnabled must be boolean.");
    }
    next.teamCreationEnabled = body.teamCreationEnabled;
    updatedFields += 1;
  }
  if (body.hotUpdateChannel !== undefined) {
    if (
      body.hotUpdateChannel !== "stable" &&
      body.hotUpdateChannel !== "canary" &&
      body.hotUpdateChannel !== "pinned"
    ) {
      return fail(
        400,
        "INVALID_PLATFORM_CONTROLS",
        "hotUpdateChannel must be 'stable' | 'canary' | 'pinned'.",
      );
    }
    next.hotUpdateChannel = body.hotUpdateChannel;
    updatedFields += 1;
  }
  if (body.regressionMinCoveragePct !== undefined) {
    if (
      typeof body.regressionMinCoveragePct !== "number" ||
      !Number.isFinite(body.regressionMinCoveragePct) ||
      body.regressionMinCoveragePct < 0 ||
      body.regressionMinCoveragePct > 100
    ) {
      return fail(
        400,
        "INVALID_PLATFORM_CONTROLS",
        "regressionMinCoveragePct must be a number between 0 and 100.",
      );
    }
    next.regressionMinCoveragePct = body.regressionMinCoveragePct;
    updatedFields += 1;
  }
  if (body.maxConcurrentRunsPerTenant !== undefined) {
    if (
      typeof body.maxConcurrentRunsPerTenant !== "number" ||
      !Number.isInteger(body.maxConcurrentRunsPerTenant) ||
      body.maxConcurrentRunsPerTenant < 1 ||
      body.maxConcurrentRunsPerTenant > 1000
    ) {
      return fail(
        400,
        "INVALID_PLATFORM_CONTROLS",
        "maxConcurrentRunsPerTenant must be an integer between 1 and 1000.",
      );
    }
    next.maxConcurrentRunsPerTenant = body.maxConcurrentRunsPerTenant;
    updatedFields += 1;
  }

  if (updatedFields === 0) {
    return fail(400, "INVALID_PLATFORM_CONTROLS", "At least one platform control field is required.");
  }

  next.updatedAt = new Date().toISOString();
  store.platformControls = next;

  const auditEntry = appendAudit(store, claims, {
    action: "update_platform_controls",
    target: "platform-controls",
    summary: `Updated platform controls: maintenance=${next.maintenanceMode}, teamCreation=${next.teamCreationEnabled}, channel=${next.hotUpdateChannel}, minCoverage=${next.regressionMinCoveragePct}%, maxRuns=${next.maxConcurrentRunsPerTenant}`,
    reason: sanitizeReason(body.reason),
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

function handleAppCanaryMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const appName = typeof body.appName === "string" ? body.appName.trim() : "";
  const canaryWeight = body.canaryWeight;
  if (!appName) {
    return fail(400, "INVALID_APP_NAME", "appName is required.");
  }
  if (
    typeof canaryWeight !== "number" ||
    !Number.isInteger(canaryWeight) ||
    canaryWeight < 0 ||
    canaryWeight > 100
  ) {
    return fail(400, "INVALID_CANARY_WEIGHT", "canaryWeight must be an integer between 0 and 100.");
  }
  if (body.targetVersion !== undefined) {
    if (
      typeof body.targetVersion !== "string" ||
      body.targetVersion.trim().length === 0 ||
      body.targetVersion.trim().length > 64
    ) {
      return fail(400, "INVALID_TARGET_VERSION", "targetVersion must be a non-empty string.");
    }
  }

  const app = store.apps.find((a) => a.appName === appName);
  if (!app) {
    return fail(404, "APP_NOT_FOUND", `App ${appName} not found.`);
  }

  const requestedTarget =
    typeof body.targetVersion === "string" ? body.targetVersion.trim() : undefined;
  const effectiveTarget = requestedTarget ?? app.targetVersion;
  if (canaryWeight > 0 && !effectiveTarget) {
    return fail(
      400,
      "MISSING_TARGET_VERSION",
      `App ${appName} has no pending upgrade version; specify targetVersion to start canary.`,
    );
  }

  if (canaryWeight === 0) {
    app.canaryWeight = 0;
    app.status = "healthy";
    if (requestedTarget) {
      app.targetVersion = requestedTarget;
    }
  } else if (canaryWeight === 100 && effectiveTarget) {
    app.previousVersion = app.currentVersion;
    app.currentVersion = effectiveTarget;
    app.targetVersion = null;
    app.canaryWeight = 100;
    app.status = "healthy";
  } else if (effectiveTarget) {
    if (app.status !== "canary") {
      app.previousVersion = app.currentVersion;
    }
    app.targetVersion = effectiveTarget;
    app.canaryWeight = canaryWeight;
    app.status = "canary";
  }
  app.updatedAt = new Date().toISOString();

  const auditEntry = appendAudit(store, claims, {
    action: "trigger_app_canary",
    target: app.appName,
    summary: `Canary ${app.appName} set to ${canaryWeight}% (current=${app.currentVersion}, target=${app.targetVersion ?? "promoted"})`,
    reason: sanitizeReason(body.reason),
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

function handleAppRollbackMutation(
  store: SuperAdminStoreState,
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const appName = typeof body.appName === "string" ? body.appName.trim() : "";
  if (!appName) {
    return fail(400, "INVALID_APP_NAME", "appName is required.");
  }
  const app = store.apps.find((a) => a.appName === appName);
  if (!app) {
    return fail(404, "APP_NOT_FOUND", `App ${appName} not found.`);
  }

  if (app.previousVersion && app.previousVersion !== app.currentVersion) {
    app.targetVersion = app.currentVersion;
    app.currentVersion = app.previousVersion;
  }
  app.canaryWeight = 0;
  app.status = "rolled_back";
  app.updatedAt = new Date().toISOString();

  const reason = sanitizeReason(body.reason);
  const auditEntry = appendAudit(store, claims, {
    action: "rollback_app_release",
    target: app.appName,
    summary: `Rolled back ${app.appName} to ${app.currentVersion} (canaryWeight=0%)`,
    reason,
  });
  return { ok: true, auditEntry, snapshot: getSuperAdminSnapshot(claims) };
}

export function applySuperAdminMutation(
  claims: VerifiedActorClaims,
  body: Record<string, unknown>,
): SuperAdminMutationResult {
  const store = getStore();
  const action = body.action;

  switch (action) {
    case "update_tenant_quota":
      return handleTenantQuotaMutation(store, claims, body);
    case "toggle_tenant_status":
      return handleTenantStatusMutation(store, claims, body);
    case "grant_operator":
    case "revoke_operator":
      return handleOperatorRoleMutation(store, claims, body, action);
    case "toggle_user_status":
      return handleUserStatusMutation(store, claims, body);
    case "update_platform_controls":
      return handlePlatformControlsMutation(store, claims, body);
    case "trigger_app_canary":
      return handleAppCanaryMutation(store, claims, body);
    case "rollback_app_release":
      return handleAppRollbackMutation(store, claims, body);
    default:
      return fail(
        400,
        "INVALID_ACTION",
        "Unsupported super-admin action.",
      );
  }
}
