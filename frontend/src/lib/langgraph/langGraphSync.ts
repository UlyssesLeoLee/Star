/*
@cypher schema=1 source_sha256=e66b723ec55a4acc0bb1cbd6839d14a5cc70562b4e9a82d2f4851b265c66ce1c
MERGE (self:File {path:"frontend/src/lib/langgraph/langGraphSync.ts"})
MERGE (commit:Symbol {id:"frontend/src/lib/langgraph/langGraphSync.ts::commitLangGraphRevision",kind:"function"})
MERGE (lease:Symbol {id:"frontend/src/lib/langgraph/langGraphSync.ts::acquireLangGraphLease",kind:"function"})
MERGE (release:Symbol {id:"frontend/src/lib/langgraph/langGraphSync.ts::releaseLangGraphLease",kind:"function"})
MERGE (model:File {path:"frontend/src/lib/langgraph/langGraphModel.ts"})
MERGE (self)-[:DEFINES]->(commit)
MERGE (self)-[:DEFINES]->(lease)
MERGE (self)-[:DEFINES]->(release)
MERGE (self)-[:IMPORTS]->(model)
@endcypher
*/

import type { LangGraphDefinition, LangGraphState } from "./langGraphModel";

export interface LangGraphPersistedRecord {
  version: number;
  actorId: string;
  updatedAt: string;
  graph: LangGraphDefinition;
  stateOverrides: LangGraphState;
}

export interface LangGraphLease {
  holderId: string;
  expiresAtMs: number;
}

export type CommitRevisionResult =
  | { ok: true; record: LangGraphPersistedRecord }
  | { ok: false; conflict: LangGraphPersistedRecord };

export type AcquireLeaseResult =
  | { acquired: true; lease: LangGraphLease }
  | { acquired: false; holderId: string; expiresAtMs: number };

export function langGraphStorageKey(worktreeId?: string | null): string {
  return `star.langgraph.v1.${worktreeId || "default"}`;
}

export function langGraphLeaseKey(worktreeId?: string | null): string {
  return `star.langgraph.lease.v1.${worktreeId || "default"}`;
}

export function readLangGraphRevision(
  storageKey: string,
): LangGraphPersistedRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LangGraphPersistedRecord>;
    if (
      parsed &&
      typeof parsed.version === "number" &&
      parsed.graph &&
      Array.isArray(parsed.graph.nodes) &&
      Array.isArray(parsed.graph.edges)
    ) {
      return {
        version: parsed.version,
        actorId: String(parsed.actorId || "unknown"),
        updatedAt: String(parsed.updatedAt || ""),
        graph: parsed.graph,
        stateOverrides: parsed.stateOverrides ?? {},
      };
    }
  } catch {
    // Ignore malformed or restricted storage
  }
  return null;
}

export function commitLangGraphRevision(
  storageKey: string,
  baseVersion: number,
  actorId: string,
  graph: LangGraphDefinition,
  stateOverrides: LangGraphState,
  forceOverwrite = false,
): CommitRevisionResult {
  const current = readLangGraphRevision(storageKey);
  if (
    !forceOverwrite &&
    current &&
    current.version > baseVersion &&
    current.actorId !== actorId
  ) {
    return { ok: false, conflict: current };
  }

  const nextRecord: LangGraphPersistedRecord = {
    version: (current?.version ?? baseVersion) + 1,
    actorId,
    updatedAt: new Date().toISOString(),
    graph,
    stateOverrides,
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(nextRecord));
    } catch {
      // Ignore quota / private mode failures
    }
  }
  return { ok: true, record: nextRecord };
}

export function acquireLangGraphLease(
  leaseKey: string,
  holderId: string,
  ttlMs = 15_000,
  nowMs = Date.now(),
): AcquireLeaseResult {
  if (typeof window === "undefined") {
    return { acquired: true, lease: { holderId, expiresAtMs: nowMs + ttlMs } };
  }
  try {
    const raw = window.localStorage.getItem(leaseKey);
    if (raw) {
      const existing = JSON.parse(raw) as Partial<LangGraphLease>;
      if (
        existing.holderId &&
        existing.holderId !== holderId &&
        typeof existing.expiresAtMs === "number" &&
        existing.expiresAtMs > nowMs
      ) {
        return {
          acquired: false,
          holderId: existing.holderId,
          expiresAtMs: existing.expiresAtMs,
        };
      }
    }
    const lease: LangGraphLease = { holderId, expiresAtMs: nowMs + ttlMs };
    window.localStorage.setItem(leaseKey, JSON.stringify(lease));
    return { acquired: true, lease };
  } catch {
    return { acquired: true, lease: { holderId, expiresAtMs: nowMs + ttlMs } };
  }
}

export function releaseLangGraphLease(leaseKey: string, holderId: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(leaseKey);
    if (!raw) return;
    const existing = JSON.parse(raw) as Partial<LangGraphLease>;
    if (existing.holderId === holderId) {
      window.localStorage.removeItem(leaseKey);
    }
  } catch {
    // Ignore storage failures
  }
}
