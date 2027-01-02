// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Tenant-scoped Optimistic Concurrency & Exclusive Edit Lease Manager.
 *
 * Algorithmic guarantees:
 *  - O(1) lazy target-key expiry check + O(log M) Min-Heap amortized eviction
 *    (eliminates O(M) full-map scans on every acquire/commit).
 *  - Bounded lease (`MAX_LEASES`) and version (`MAX_VERSIONS`) tables.
 *  - Monotonic fencing tokens + structured `LEASE_CONFLICT` / `VERSION_CONFLICT`.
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

interface HeapNode {
  key: string;
  expiresAtMs: number;
  fencingToken: number;
}

class ExpiryMinHeap {
  private readonly items: HeapNode[] = [];

  get size(): number {
    return this.items.length;
  }

  peek(): HeapNode | undefined {
    return this.items[0];
  }

  push(node: HeapNode): void {
    this.items.push(node);
    this.bubbleUp(this.items.length - 1);
  }

  pop(): HeapNode | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  clear(): void {
    this.items.length = 0;
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.items[parent].expiresAtMs <= this.items[idx].expiresAtMs) break;
      const tmp = this.items[parent];
      this.items[parent] = this.items[idx];
      this.items[idx] = tmp;
      idx = parent;
    }
  }

  private sinkDown(idx: number): void {
    const len = this.items.length;
    for (;;) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < len && this.items[left].expiresAtMs < this.items[smallest].expiresAtMs) {
        smallest = left;
      }
      if (right < len && this.items[right].expiresAtMs < this.items[smallest].expiresAtMs) {
        smallest = right;
      }
      if (smallest === idx) break;
      const tmp = this.items[idx];
      this.items[idx] = this.items[smallest];
      this.items[smallest] = tmp;
      idx = smallest;
    }
  }
}

export class TenantConcurrencyCoordinator {
  private readonly leases = new Map<string, ResourceLease>();
  private readonly versions = new Map<string, number>();
  private readonly expiryHeap = new ExpiryMinHeap();
  private fencingCounter = 0;

  private makeKey(tenantId: string, resourceType: string, resourceId: string): string {
    return `${tenantId.trim()}::${resourceType.trim()}::${resourceId.trim()}`;
  }

  /** O(1) lazy check on the target key + O(log M) amortized pop of expired heap tops. */
  private evictExpiredTops(nowMs: number, budget = 16): void {
    let popped = 0;
    while (popped < budget) {
      const top = this.expiryHeap.peek();
      if (!top || top.expiresAtMs > nowMs) break;
      this.expiryHeap.pop();
      popped += 1;
      const current = this.leases.get(top.key);
      if (
        current &&
        current.fencingToken === top.fencingToken &&
        current.expiresAtMs <= nowMs
      ) {
        this.leases.delete(top.key);
      }
    }
  }

  private getActiveLease(key: string, nowMs: number): ResourceLease | undefined {
    const existing = this.leases.get(key);
    if (!existing) return undefined;
    if (existing.expiresAtMs <= nowMs) {
      this.leases.delete(key);
      return undefined;
    }
    return existing;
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
    this.evictExpiredTops(nowMs);
    const key = this.makeKey(params.tenantId, params.resourceType, params.resourceId);
    const existing = this.getActiveLease(key, nowMs);
    const ttlMs = Math.max(1_000, Math.min(300_000, params.ttlMs ?? DEFAULT_LEASE_TTL_MS));

    if (existing && existing.holderActorId !== params.actorId) {
      return {
        ok: false,
        code: "LEASE_CONFLICT",
        holderActorId: existing.holderActorId,
        expiresAtMs: existing.expiresAtMs,
        message: `资源已被 ${existing.holderActorId} 独占锁定，请稍后再试`,
      };
    }

    if (!existing && this.leases.size >= MAX_LEASES) {
      this.evictExpiredTops(nowMs, 128);
      if (this.leases.size >= MAX_LEASES) {
        const oldest = this.leases.keys().next().value;
        if (oldest !== undefined) this.leases.delete(oldest);
      }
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
    this.expiryHeap.push({ key, expiresAtMs: lease.expiresAtMs, fencingToken });
    return { ok: true, lease };
  }

  releaseLease(params: {
    tenantId: string;
    resourceType: string;
    resourceId: string;
    actorId: string;
    nowMs?: number;
  }): boolean {
    const nowMs = params.nowMs ?? Date.now();
    this.evictExpiredTops(nowMs, 8);
    const key = this.makeKey(params.tenantId, params.resourceType, params.resourceId);
    const existing = this.getActiveLease(key, nowMs);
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
    this.evictExpiredTops(nowMs, 8);
    const key = this.makeKey(params.tenantId, params.resourceType, params.resourceId);
    const currentVersion = this.versions.get(key) ?? 1;
    const activeLease = this.getActiveLease(key, nowMs);

    if (activeLease && activeLease.holderActorId !== params.actorId) {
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
        message: `版本冲突：期望 v${params.expectedVersion}，当前已更新至 v${currentVersion}`,
      };
    }

    const nextVersion = currentVersion + 1;
    if (!this.versions.has(key) && this.versions.size >= MAX_VERSIONS) {
      const oldest = this.versions.keys().next().value;
      if (oldest !== undefined) this.versions.delete(oldest);
    }
    this.versions.set(key, nextVersion);
    const fencingToken = activeLease?.fencingToken ?? ++this.fencingCounter;
    if (activeLease) {
      this.leases.set(key, { ...activeLease, version: nextVersion });
    }
    return { ok: true, nextVersion, fencingToken };
  }

  /** Test-only helper */
  _resetForTests(): void {
    this.leases.clear();
    this.versions.clear();
    this.expiryHeap.clear();
    this.fencingCounter = 0;
  }
}

export const globalTenantConcurrency = new TenantConcurrencyCoordinator();
