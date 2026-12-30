// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/inbox/_store.ts
//
// Bounded actor-scoped in-memory stores and verified JWT/RBAC helpers for
// /api/inbox, /api/analytics, and /api/ops (N9.1).

import crypto from "node:crypto";
import { NextRequest } from "next/server";
import {
  extractRequestActorClaims,
  type VerifiedActorClaims,
} from "@/app/api/providers/_shared/accountSession";
import {
  hasOpsAdminRole,
  unauthorizedResponse,
} from "@/app/api/providers/_shared/apiHelpers";

export { hasOpsAdminRole, unauthorizedResponse, type VerifiedActorClaims };

export const MAX_ACTORS = 512;
export const MAX_INBOX_ITEMS_PER_ACTOR = 200;
export const MAX_TELEMETRY_SAMPLES_PER_ACTOR = 200;
export const MAX_OPS_AUDIT_EVENTS_PER_ACTOR = 200;

export type InboxItemType = "mention" | "audit";
export type InboxFilter = "all" | "mentions" | "audit";

export interface InboxItem {
  id: string;
  actorId: string;
  type: InboxItemType;
  title: string;
  body: string;
  source?: string;
  read: boolean;
  createdAt: string;
  createdAtMs: number;
}

export interface TelemetrySample {
  id: string;
  actorId: string;
  sessionId: string;
  totalTokens: number;
  cachedTokens: number;
  estimatedUsd: number;
  compactionSavedTokens: number;
  blockedDestructiveOps: number;
  recordedAt: string;
  recordedAtMs: number;
}

export interface TelemetrySummary {
  actorId: string;
  totalTokens: number;
  cachedTokens: number;
  cacheHitRatePct: number;
  estimatedUsd: number;
  compactionSavedTokens: number;
  blockedDestructiveOps: number;
  activeSessions: number;
  sampleCount: number;
  updatedAt: string | null;
}

export const ALLOWED_OPS_ACTIONS = [
  "drain_worker",
  "restart_service",
  "rotate_session_cache",
] as const;

export type OpsAction = (typeof ALLOWED_OPS_ACTIONS)[number];

export interface OpsAuditEvent {
  id: string;
  actorId: string;
  action: OpsAction;
  target: string;
  reason?: string;
  status: "completed";
  roles: string[];
  platformOperator: boolean;
  createdAt: string;
  createdAtMs: number;
}

export interface OpsServiceHealth {
  name: string;
  status: "healthy" | "degraded";
  region: string;
  uptimeSec: number;
  activeWorkers: number;
}

export interface OpsHealthSummary {
  status: "healthy" | "degraded";
  checkedAt: string;
  services: OpsServiceHealth[];
}

const inboxByActor = new Map<string, InboxItem[]>();
const telemetryByActor = new Map<string, TelemetrySample[]>();
const opsAuditByActor = new Map<string, OpsAuditEvent[]>();

/** Test-only helper to clear all core API stores between test cases. */
export function _resetCoreApiStoresForTests(): void {
  inboxByActor.clear();
  telemetryByActor.clear();
  opsAuditByActor.clear();
}

/** Single-pass verified JWT claims extraction (delegated to accountSession). */
export function extractVerifiedActorClaims(req: NextRequest): VerifiedActorClaims | null {
  return extractRequestActorClaims(req);
}

function ensureActorBucket<T>(map: Map<string, T[]>, actorId: string): T[] {
  const existing = map.get(actorId);
  if (existing) {
    return existing;
  }
  while (map.size >= MAX_ACTORS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
  const bucket: T[] = [];
  map.set(actorId, bucket);
  return bucket;
}

export function inboxScopeKey(tenantId: string | undefined, actorId: string): string {
  const safeTenant = tenantId?.trim() || "default";
  return `${safeTenant}::${actorId.trim()}`;
}

export function listInboxItems(
  actorId: string,
  filter: InboxFilter,
  limit: number,
  tenantId?: string,
): {
  items: InboxItem[];
  total: number;
  unreadCount: number;
  filter: InboxFilter;
  limit: number;
} {
  const all = inboxByActor.get(inboxScopeKey(tenantId, actorId)) ?? [];
  const unreadCount = all.reduce((acc, item) => (item.read ? acc : acc + 1), 0);

  const filtered = all.filter((item) => {
    if (filter === "mentions") return item.type === "mention";
    if (filter === "audit") return item.type === "audit";
    return true;
  });

  const sorted = [...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
  return {
    items: sorted.slice(0, limit),
    total: filtered.length,
    unreadCount,
    filter,
    limit,
  };
}

export function createInboxItem(
  actorId: string,
  input: {
    type: InboxItemType;
    title: string;
    body: string;
    source?: string;
  },
  tenantId?: string,
): { item: InboxItem; unreadCount: number } {
  const nowMs = Date.now();
  const bucket = ensureActorBucket(inboxByActor, inboxScopeKey(tenantId, actorId));
  const item: InboxItem = {
    id: `inb_${crypto.randomUUID()}`,
    actorId,
    type: input.type,
    title: input.title,
    body: input.body,
    ...(input.source ? { source: input.source } : {}),
    read: false,
    createdAt: new Date(nowMs).toISOString(),
    createdAtMs: nowMs,
  };

  bucket.unshift(item);
  if (bucket.length > MAX_INBOX_ITEMS_PER_ACTOR) {
    bucket.length = MAX_INBOX_ITEMS_PER_ACTOR;
  }

  const unreadCount = bucket.reduce((acc, entry) => (entry.read ? acc : acc + 1), 0);
  return { item, unreadCount };
}

export function markInboxItemRead(
  actorId: string,
  itemId: string,
  tenantId?: string,
): { found: true; item: InboxItem; unreadCount: number } | { found: false } {
  return setInboxItemReadState(actorId, itemId, true, tenantId);
}

export function markInboxItemUnread(
  actorId: string,
  itemId: string,
  tenantId?: string,
): { found: true; item: InboxItem; unreadCount: number } | { found: false } {
  return setInboxItemReadState(actorId, itemId, false, tenantId);
}

function setInboxItemReadState(
  actorId: string,
  itemId: string,
  read: boolean,
  tenantId?: string,
): { found: true; item: InboxItem; unreadCount: number } | { found: false } {
  const bucket = inboxByActor.get(inboxScopeKey(tenantId, actorId));
  if (!bucket) {
    return { found: false };
  }
  const index = bucket.findIndex((item) => item.id === itemId);
  if (index === -1) {
    return { found: false };
  }
  const updated: InboxItem = { ...bucket[index], read };
  bucket[index] = updated;
  const unreadCount = bucket.reduce((acc, entry) => (entry.read ? acc : acc + 1), 0);
  return { found: true, item: updated, unreadCount };
}

export function deleteInboxItem(
  actorId: string,
  itemId: string,
  tenantId?: string,
): { found: true; unreadCount: number } | { found: false } {
  const bucket = inboxByActor.get(inboxScopeKey(tenantId, actorId));
  if (!bucket) {
    return { found: false };
  }
  const index = bucket.findIndex((item) => item.id === itemId);
  if (index === -1) {
    return { found: false };
  }
  bucket.splice(index, 1);
  const unreadCount = bucket.reduce((acc, entry) => (entry.read ? acc : acc + 1), 0);
  return { found: true, unreadCount };
}

export function markAllInboxItemsRead(
  actorId: string,
  tenantId?: string,
): {
  updatedCount: number;
  unreadCount: number;
} {
  const bucket = inboxByActor.get(inboxScopeKey(tenantId, actorId));
  if (!bucket) {
    return { updatedCount: 0, unreadCount: 0 };
  }
  let updatedCount = 0;
  for (let i = 0; i < bucket.length; i += 1) {
    if (!bucket[i].read) {
      bucket[i] = { ...bucket[i], read: true };
      updatedCount += 1;
    }
  }
  return { updatedCount, unreadCount: 0 };
}

export function getTelemetrySummary(actorId: string, tenantId?: string): TelemetrySummary {
  const samples = telemetryByActor.get(inboxScopeKey(tenantId, actorId)) ?? [];
  let totalTokens = 0;
  let cachedTokens = 0;
  let estimatedUsd = 0;
  let compactionSavedTokens = 0;
  let blockedDestructiveOps = 0;
  let latestMs = 0;
  const sessions = new Set<string>();

  for (const sample of samples) {
    totalTokens += sample.totalTokens;
    cachedTokens += sample.cachedTokens;
    estimatedUsd += sample.estimatedUsd;
    compactionSavedTokens += sample.compactionSavedTokens;
    blockedDestructiveOps += sample.blockedDestructiveOps;
    sessions.add(sample.sessionId);
    if (sample.recordedAtMs > latestMs) {
      latestMs = sample.recordedAtMs;
    }
  }

  const rawCacheHitPct = totalTokens > 0 ? (cachedTokens / totalTokens) * 100 : 0;
  const cacheHitRatePct = Number(Math.min(100, Math.max(0, rawCacheHitPct)).toFixed(2));

  return {
    actorId,
    totalTokens,
    cachedTokens,
    cacheHitRatePct,
    estimatedUsd: Number(estimatedUsd.toFixed(6)),
    compactionSavedTokens,
    blockedDestructiveOps,
    activeSessions: sessions.size,
    sampleCount: samples.length,
    updatedAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
  };
}

export function recordTelemetrySample(
  actorId: string,
  input: {
    sessionId: string;
    totalTokens: number;
    cachedTokens: number;
    estimatedUsd: number;
    compactionSavedTokens: number;
    blockedDestructiveOps: number;
  },
  tenantId?: string,
): { sample: TelemetrySample; summary: TelemetrySummary } {
  const nowMs = Date.now();
  const bucket = ensureActorBucket(telemetryByActor, inboxScopeKey(tenantId, actorId));
  const sample: TelemetrySample = {
    id: `tel_${crypto.randomUUID()}`,
    actorId,
    sessionId: input.sessionId,
    totalTokens: input.totalTokens,
    cachedTokens: input.cachedTokens,
    estimatedUsd: input.estimatedUsd,
    compactionSavedTokens: input.compactionSavedTokens,
    blockedDestructiveOps: input.blockedDestructiveOps,
    recordedAt: new Date(nowMs).toISOString(),
    recordedAtMs: nowMs,
  };

  bucket.unshift(sample);
  if (bucket.length > MAX_TELEMETRY_SAMPLES_PER_ACTOR) {
    bucket.length = MAX_TELEMETRY_SAMPLES_PER_ACTOR;
  }

  return {
    sample,
    summary: getTelemetrySummary(actorId, tenantId),
  };
}

export function isAllowedOpsAction(value: unknown): value is OpsAction {
  return typeof value === "string" && (ALLOWED_OPS_ACTIONS as readonly string[]).includes(value);
}

export function recordOpsAuditEvent(
  claims: VerifiedActorClaims,
  input: {
    action: OpsAction;
    target: string;
    reason?: string;
  },
): OpsAuditEvent {
  const nowMs = Date.now();
  const bucket = ensureActorBucket(opsAuditByActor, inboxScopeKey(claims.tenantId, claims.actorId));
  const event: OpsAuditEvent = {
    id: `ops_${crypto.randomUUID()}`,
    actorId: claims.actorId,
    action: input.action,
    target: input.target,
    ...(input.reason ? { reason: input.reason } : {}),
    status: "completed",
    roles: [...claims.roles],
    platformOperator: claims.platformOperator,
    createdAt: new Date(nowMs).toISOString(),
    createdAtMs: nowMs,
  };

  bucket.unshift(event);
  if (bucket.length > MAX_OPS_AUDIT_EVENTS_PER_ACTOR) {
    bucket.length = MAX_OPS_AUDIT_EVENTS_PER_ACTOR;
  }

  return event;
}

export function listOpsAuditEvents(
  actorId: string,
  limit = 50,
  tenantId?: string,
): OpsAuditEvent[] {
  const bucket = opsAuditByActor.get(inboxScopeKey(tenantId, actorId)) ?? [];
  return [...bucket].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, limit);
}

export function getOpsHealthSummary(): OpsHealthSummary {
  const uptimeSec = Math.floor(process.uptime());
  return {
    status: "healthy",
    checkedAt: new Date().toISOString(),
    services: [
      {
        name: "api-gateway",
        status: "healthy",
        region: "local",
        uptimeSec,
        activeWorkers: 4,
      },
      {
        name: "agent-harness",
        status: "healthy",
        region: "local",
        uptimeSec,
        activeWorkers: 2,
      },
      {
        name: "session-cache",
        status: "healthy",
        region: "local",
        uptimeSec,
        activeWorkers: 1,
      },
    ],
  };
}
