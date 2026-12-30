import type { LangGraphPersistedRecord } from "@/lib/langgraph/langGraphSync";

const MAX_REVISIONS = 100;
const MAX_LISTENERS_PER_KEY = 32;

type Listener = (record: LangGraphPersistedRecord) => void;

const store = new Map<string, LangGraphPersistedRecord>();
const listeners = new Map<string, Set<Listener>>();

/** Builds a strict tenant-isolated key so tenants can never read or collide on worktree IDs. */
export function langGraphTenantScopeKey(tenantId: string, worktreeId: string): string {
  const safeTenant = tenantId.trim() || "default";
  const safeWt = worktreeId.trim() || "default";
  return `${safeTenant}::${safeWt}`;
}

export function getLangGraphServerRecord(
  worktreeId: string,
  tenantId = "default",
): LangGraphPersistedRecord | null {
  return store.get(langGraphTenantScopeKey(tenantId, worktreeId)) ?? null;
}

export function putLangGraphServerRecord(
  worktreeId: string,
  baseVersion: number,
  record: Omit<LangGraphPersistedRecord, "version" | "updatedAt">,
  forceOverwrite = false,
  tenantId = "default",
): { ok: true; record: LangGraphPersistedRecord } | { ok: false; conflict: LangGraphPersistedRecord } {
  const key = langGraphTenantScopeKey(tenantId, worktreeId);
  const existing = store.get(key);
  if (!forceOverwrite && existing && existing.version > baseVersion) {
    return { ok: false, conflict: existing };
  }
  if (!existing && store.size >= MAX_REVISIONS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  const next: LangGraphPersistedRecord = {
    ...record,
    version: (existing?.version ?? baseVersion) + 1,
    updatedAt: new Date().toISOString(),
  };
  store.set(key, next);
  const subs = listeners.get(key);
  if (subs) {
    for (const cb of subs) {
      try {
        cb(next);
      } catch {
        // Ignore closed listener
      }
    }
  }
  return { ok: true, record: next };
}

export function subscribeLangGraphServerEvents(
  worktreeId: string,
  cb: Listener,
  tenantId = "default",
): () => void {
  const key = langGraphTenantScopeKey(tenantId, worktreeId);
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  if (set.size >= MAX_LISTENERS_PER_KEY) {
    const oldest = set.values().next().value;
    if (oldest) set.delete(oldest);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
    if (set && set.size === 0) {
      listeners.delete(key);
    }
  };
}

/** Test-only helper to clear tenant-isolated LangGraph state between test runs. */
export function _resetLangGraphServerStoreForTests(): void {
  store.clear();
  listeners.clear();
}
