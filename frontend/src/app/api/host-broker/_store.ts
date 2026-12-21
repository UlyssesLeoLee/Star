// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/host-broker/_store.ts
//
// Bounded server-side in-memory store and helpers for Star Host Broker pairing
// and single-use RuntimeOperationGrantV1 anti-replay verification (N9.3 / N10.1).

import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const MAX_HOSTS = 256;
export const MAX_GRANTS = 4096;
export const DEFAULT_GRANT_TTL_MS = 60_000;
export const MAX_GRANT_TTL_MS = 24 * 60 * 60 * 1000;

export const ALLOWED_RUNTIME_KINDS = [
  "windows_sandbox",
  "multipass",
  "docker",
  "local_paired",
] as const;

export type HostRuntimeKind = (typeof ALLOWED_RUNTIME_KINDS)[number];

export const ALLOWED_HOST_OPERATIONS = [
  "probe_capabilities",
  "start_sandbox",
  "stop_sandbox",
  "sync_prototype",
  "sync_nema_presence",
] as const;

export type AllowedHostOperation = (typeof ALLOWED_HOST_OPERATIONS)[number];

export interface PairedHostIdentity {
  hostId: string;
  tenantId: string;
  label: string;
  runtimeKind: HostRuntimeKind;
  generation: number;
  revoked: boolean;
  pairedAtMs: number;
}

export interface RuntimeOperationGrantV1 {
  grantId: string;
  tenantId: string;
  hostId: string;
  hostGeneration: number;
  operation: AllowedHostOperation;
  nonce: string;
  expiresAtMs: number;
  consumed: boolean;
}

export interface RedactedRuntimeOperationGrantV1
  extends Omit<RuntimeOperationGrantV1, "nonce"> {
  nonce: null;
}

export const hostsById = new Map<string, PairedHostIdentity>();
export const grantsById = new Map<string, RuntimeOperationGrantV1>();

/** Test-only helper to clear the in-memory host broker store between test cases. */
export function _resetHostBrokerStoreForTests(): void {
  hostsById.clear();
  grantsById.clear();
}

export function isAllowedRuntimeKind(value: string): value is HostRuntimeKind {
  return (ALLOWED_RUNTIME_KINDS as readonly string[]).includes(value);
}

export function isAllowedHostOperation(
  value: string,
): value is AllowedHostOperation {
  return (ALLOWED_HOST_OPERATIONS as readonly string[]).includes(value);
}

export function generateHostId(): string {
  return randomUUID();
}

export function generateGrantId(): string {
  return randomUUID();
}

export function generateGrantNonce(): string {
  return `hbn_${randomBytes(32).toString("hex")}`;
}

export function constantTimeNonceEqual(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function redactGrant(
  grant: RuntimeOperationGrantV1,
): RedactedRuntimeOperationGrantV1 {
  return {
    ...grant,
    nonce: null,
  };
}

export function pruneHostsIfNeeded(tenantId?: string): void {
  if (hostsById.size < MAX_HOSTS) return;
  for (const [id, host] of hostsById) {
    if (host.revoked) {
      hostsById.delete(id);
    }
    if (hostsById.size < MAX_HOSTS) return;
  }
  if (tenantId) {
    for (const [id, host] of hostsById) {
      if (host.tenantId !== tenantId) continue;
      hostsById.delete(id);
      if (hostsById.size < MAX_HOSTS) return;
    }
  }
  while (hostsById.size >= MAX_HOSTS) {
    let targetKey: string | undefined;
    const counts = new Map<string, number>();
    for (const host of hostsById.values()) {
      counts.set(host.tenantId, (counts.get(host.tenantId) ?? 0) + 1);
    }
    let heaviestTenant: string | null = null;
    let heaviestCount = 0;
    for (const [tid, count] of counts) {
      if (count > heaviestCount) {
        heaviestTenant = tid;
        heaviestCount = count;
      }
    }
    if (heaviestTenant !== null) {
      for (const [id, host] of hostsById) {
        if (host.tenantId === heaviestTenant) {
          targetKey = id;
          break;
        }
      }
    }
    if (targetKey === undefined) {
      targetKey = hostsById.keys().next().value;
    }
    if (targetKey === undefined) break;
    hostsById.delete(targetKey);
  }
}

export function pruneGrantsIfNeeded(nowMs: number, tenantId?: string): void {
  if (grantsById.size < MAX_GRANTS) return;
  for (const [id, grant] of grantsById) {
    if (grant.consumed || nowMs >= grant.expiresAtMs) {
      grantsById.delete(id);
    }
    if (grantsById.size < MAX_GRANTS) return;
  }
  if (tenantId) {
    for (const [id, grant] of grantsById) {
      if (grant.tenantId !== tenantId) continue;
      grantsById.delete(id);
      if (grantsById.size < MAX_GRANTS) return;
    }
  }
  while (grantsById.size >= MAX_GRANTS) {
    let targetKey: string | undefined;
    const counts = new Map<string, number>();
    for (const grant of grantsById.values()) {
      counts.set(grant.tenantId, (counts.get(grant.tenantId) ?? 0) + 1);
    }
    let heaviestTenant: string | null = null;
    let heaviestCount = 0;
    for (const [tid, count] of counts) {
      if (count > heaviestCount) {
        heaviestTenant = tid;
        heaviestCount = count;
      }
    }
    if (heaviestTenant !== null) {
      for (const [id, grant] of grantsById) {
        if (grant.tenantId === heaviestTenant) {
          targetKey = id;
          break;
        }
      }
    }
    if (targetKey === undefined) {
      targetKey = grantsById.keys().next().value;
    }
    if (targetKey === undefined) break;
    grantsById.delete(targetKey);
  }
}
