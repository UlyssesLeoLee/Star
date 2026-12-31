// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Tenant-scoped Optimistic Concurrency & Exclusive Edit Lease Manager.
 *
 * Enforces:
 * 1. Exclusive write leases per `(tenantId, resourceType, resourceId)` with TTL
 *    and monotonic fencing tokens (prevents User B from clobbering User A's active edit).
 * 2. Optimistic version checks (`expectedVersion === currentVersion`) returning
 *    structured `409` conflicts instead of silent last-write-wins overwrites.
 */

export interface ResourceLease {
  key: string;
  tenantId: string;
  resourceType: string;
  resourceId: string;
  holderActorId: string;
  fencingToken: number;
  version: number;
  acquiredAtMs: number;
  expiresAtMs: number;
}

export type LeaseAcquireResult =
  | { ok: true; lease: ResourceLease }
  | {
      ok: false;
      code: "LEASE_CONFLICT";
      holderActorId: string;
      expiresAtMs: number;
      message: string;
    };

export type OptimisticWriteResult =
  | { ok: true; nextVersion: number; fencingToken: number }
  | {
      ok: false;
      code: "LEASE_CONFLICT" | "VERSION_CONFLICT";
      currentVersion: number;
      holderActorId?: string;
      message: string;
    };

const MAX_LEASES = 2000;
const MAX_VERSIONS = 4000;
const DEFAULT_LEASE_TTL_MS = 60_000;

export class TenantConcurrencyCoordinator {
  private readonly leases = new Map<string, ResourceLease>();
  private readonly versions = new Map<string, number>();
  private fencingCounter = 0;

  private makeKey(tenantId: string, resourceType: string, resourceId: string): string {
    return `${tenantId.trim()}::${resourceType.trim()}::${resourceId.trim()}`;
  }

  private pruneExpired(nowMs: number): void {
    for (const [k, lease] of this.leases.entries()) {
      if (lease.expiresAtMs <= nowMs) {
        this.leases.delete(k);
      }
    }
  }

  getVersion(tenantId: string, resourceType: string, resourceId: string): number {
    return this.versions.get(this.makeKey(tenantId, resourceType, resourceId)) ?? 1;
  }

  acquireLease(params: {
    tenantId: string;
    resourceType: string;
    resourceId: string;
    actorId: string;
    ttlMs?: number;
    nowMs?: number;
  }): LeaseAcquireResult {
    const nowMs = params.nowMs ?? Date.now();
    this.pruneExpired(nowMs);
    const key = this.makeKey(params.tenantId, params.resourceType, params.resourceId);
    const existing = this.leases.get(key);
    const ttlMs = Math.max(1_000, Math.min(300_000, params.ttlMs ?? DEFAULT_LEASE_TTL_MS));

    if (existing && existing.expiresAtMs > nowMs && existing.holderActorId !== params.actorId) {
      return {
        ok: false,
        code: "LEASE_CONFLICT",
        holderActorId: existing.holderActorId,
        expiresAtMs: existing.expiresAtMs,
        message: `资源已被 ${existing.holderActorId} 独占锁定，请稍后再试`,
      };
    }

    if (!existing && this.leases.size >= MAX_LEASES) {
      const oldest = this.leases.keys().next().value;
      if (oldest !== undefined) this.leases.delete(oldest);
    }

    const version = this.versions.get(key) ?? 1;
    const fencingToken = existing ? existing.fencingToken : ++this.fencingCounter;
    const lease: ResourceLease = {
      key,
      tenantId: params.tenantId,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      holderActorId: params.actorId,
      fencingToken,
      version,
      acquiredAtMs: existing?.acquiredAtMs ?? nowMs,
      expiresAtMs: nowMs + ttlMs,
    };
    this.leases.set(key, lease);
    return { ok: true, lease };
  }

  releaseLease(params: {
    tenantId: string;
    resourceType: string;
    resourceId: string;
    actorId: string;
  }): boolean {
    const key = this.makeKey(params.tenantId, params.resourceType, params.resourceId);
    const existing = this.leases.get(key);
    if (!existing || existing.holderActorId !== params.actorId) return false;
    this.leases.delete(key);
    return true;
  }

  commitVersionedWrite(params: {
    tenantId: string;
    resourceType: string;
    resourceId: string;
    actorId: string;
    expectedVersion?: number;
    nowMs?: number;
  }): OptimisticWriteResult {
    const nowMs = params.nowMs ?? Date.now();
    this.pruneExpired(nowMs);
    const key = this.makeKey(params.tenantId, params.resourceType, params.resourceId);
    const currentVersion = this.versions.get(key) ?? 1;
    const activeLease = this.leases.get(key);

    if (activeLease && activeLease.expiresAtMs > nowMs && activeLease.holderActorId !== params.actorId) {
      return {
        ok: false,
        code: "LEASE_CONFLICT",
        currentVersion,
        holderActorId: activeLease.holderActorId,
        message: `写入被拒：资源正由 ${activeLease.holderActorId} 独占编辑`,
      };
    }

    if (
      typeof params.expectedVersion === "number" &&
      params.expectedVersion !== currentVersion
    ) {
      return {
        ok: false,
        code: "VERSION_CONFLICT",
        currentVersion,
        message: `版本冲突：期望 v${params.expectedVersion}，当前最新为 v${currentVersion}`,
      };
    }

    const nextVersion = currentVersion + 1;
    if (!this.versions.has(key) && this.versions.size >= MAX_VERSIONS) {
      const oldest = this.versions.keys().next().value;
      if (oldest !== undefined) this.versions.delete(oldest);
    }
    this.versions.set(key, nextVersion);
    const fencingToken = activeLease ? activeLease.fencingToken : ++this.fencingCounter;
    if (activeLease) {
      activeLease.version = nextVersion;
    }
    return { ok: true, nextVersion, fencingToken };
  }

  clear(): void {
    this.leases.clear();
    this.versions.clear();
    this.fencingCounter = 0;
  }
}

export const globalTenantConcurrency = new TenantConcurrencyCoordinator();
