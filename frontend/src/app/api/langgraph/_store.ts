import type { LangGraphPersistedRecord } from "@/lib/langgraph/langGraphSync";

const MAX_REVISIONS = 100;
const MAX_LISTENERS_PER_KEY = 32;

type Listener = (record: LangGraphPersistedRecord) => void;

const store = new Map<string, LangGraphPersistedRecord>();
const listeners = new Map<string, Set<Listener>>();

export function getLangGraphServerRecord(worktreeId: string): LangGraphPersistedRecord | null {
  return store.get(worktreeId) ?? null;
}

export function putLangGraphServerRecord(
  worktreeId: string,
  baseVersion: number,
  record: Omit<LangGraphPersistedRecord, "version" | "updatedAt">,
  forceOverwrite = false,
): { ok: true; record: LangGraphPersistedRecord } | { ok: false; conflict: LangGraphPersistedRecord } {
  const existing = store.get(worktreeId);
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
  store.set(worktreeId, next);
  const subs = listeners.get(worktreeId);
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
): () => void {
  let set = listeners.get(worktreeId);
  if (!set) {
    set = new Set();
    listeners.set(worktreeId, set);
  }
  if (set.size >= MAX_LISTENERS_PER_KEY) {
    const oldest = set.values().next().value;
    if (oldest) set.delete(oldest);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
    if (set && set.size === 0) {
      listeners.delete(worktreeId);
    }
  };
}
