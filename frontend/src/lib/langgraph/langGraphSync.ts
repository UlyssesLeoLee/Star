/*
@cypher schema=1 source_sha256=3a002d06a2d5a7b2f9e8eea018cce12de203d558223baa51b52b3e9bbd4ec56c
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
  if (!forceOverwrite && current && current.version > baseVersion) {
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
    return { acquired: false, holderId: "storage-unavailable", expiresAtMs: 0 };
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
    return { acquired: false, holderId: "storage-unavailable", expiresAtMs: 0 };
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

export async function fetchRemoteLangGraphRevision(
  worktreeId: string,
): Promise<LangGraphPersistedRecord | null> {
  try {
    const res = await fetch(`/api/langgraph/${encodeURIComponent(worktreeId || "default")}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { record?: LangGraphPersistedRecord | null };
    return data.record ?? null;
  } catch {
    return null;
  }
}

export async function commitRemoteLangGraphRevision(
  worktreeId: string,
  baseVersion: number,
  actorId: string,
  graph: LangGraphDefinition,
  stateOverrides: LangGraphState,
  forceOverwrite = false,
): Promise<CommitRevisionResult | null> {
  try {
    const res = await fetch(`/api/langgraph/${encodeURIComponent(worktreeId || "default")}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ baseVersion, actorId, graph, stateOverrides, forceOverwrite }),
    });
    if (res.status === 409) {
      const body = (await res.json()) as { conflict?: LangGraphPersistedRecord };
      if (body.conflict) return { ok: false, conflict: body.conflict };
    }
    if (!res.ok) return null;
    const body = (await res.json()) as { record?: LangGraphPersistedRecord };
    return body.record ? { ok: true, record: body.record } : null;
  } catch {
    return null;
  }
}

export function subscribeLangGraphEvents(
  worktreeId: string,
  onRevision: (record: LangGraphPersistedRecord) => void,
): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return () => undefined;
  }
  const source = new EventSource(
    `/api/langgraph/${encodeURIComponent(worktreeId || "default")}/events`,
  );
  const handler = (event: MessageEvent) => {
    try {
      const record = JSON.parse(event.data) as LangGraphPersistedRecord;
      if (record && typeof record.version === "number" && record.graph) {
        onRevision(record);
      }
    } catch {
      // Ignore malformed SSE payload
    }
  };
  source.addEventListener("revision", handler as EventListener);
  return () => {
    source.removeEventListener("revision", handler as EventListener);
    source.close();
  };
}
