// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/memory/_store.ts
//
// Bounded actor-scoped canonical Memory store for /api/memory and /api/context.

import crypto from "node:crypto";
import { detectEdgeStoreMode, loadCollection } from "@/lib/server/edgeStateStore";

export type MemoryScope = "user_global" | "task_card";

export interface MemoryRecord {
  id: string;
  ownerActorId: string;
  scope: MemoryScope;
  taskCardId?: string;
  sourceOrigin: string;
  content: string;
  tags: string[];
  revision: number;
  createdAt: string;
}

export interface ContextBoundsV1 {
  maxInputBytes: number;
  maxInputTokens: number;
  maxSources: number;
}

export const MAX_MEMORY_STORE_ENTRIES = 1024;
export const MAX_MEMORY_CONTENT_BYTES = 16 * 1024; // 16KB
export const MAX_MEMORY_TAGS = 32;

export const CONTEXT_BOUNDS_V1_LIMITS: Readonly<ContextBoundsV1> = Object.freeze({
  maxInputBytes: 65_536,
  maxInputTokens: 16_384,
  maxSources: 16,
});

export const memoriesById = new Map<string, MemoryRecord>();

export const MEMORIES_NAMESPACE = "memory_records";
export const MAX_MEMORY_PER_ACTOR = 256;

let memoriesHydrated = false;
let memoriesHydrationPromise: Promise<void> | null = null;

export async function ensureMemoriesHydrated(): Promise<void> {
  if (memoriesHydrated || detectEdgeStoreMode() === "memory") {
    memoriesHydrated = true;
    return;
  }
  if (memoriesHydrationPromise) {
    return memoriesHydrationPromise;
  }
  memoriesHydrationPromise = (async () => {
    try {
      if (memoriesById.size === 0) {
        const savedMemories = await loadCollection<MemoryRecord>(MEMORIES_NAMESPACE);
        for (const record of savedMemories) {
          if (record && typeof record.id === "string" && !memoriesById.has(record.id)) {
            memoriesById.set(record.id, record);
          }
        }
      }
    } finally {
      memoriesHydrated = true;
      memoriesHydrationPromise = null;
    }
  })();
  return memoriesHydrationPromise;
}

/** Test-only helper to clear the in-memory canonical memory store between test cases. */
export function _resetMemoryStoreForTests(): void {
  memoriesById.clear();
  memoriesHydrated = false;
  memoriesHydrationPromise = null;
}

export function isMemoryScope(value: unknown): value is MemoryScope {
  return value === "user_global" || value === "task_card";
}

export function normalizeMemoryTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    normalized.push(trimmed);
    if (normalized.length >= MAX_MEMORY_TAGS) break;
  }
  return normalized;
}

export function pruneMemoriesIfNeeded(ownerActorId?: string): void {
  if (ownerActorId) {
    let actorCount = 0;
    const actorKeys: string[] = [];
    for (const [key, rec] of memoriesById.entries()) {
      if (rec.ownerActorId === ownerActorId) {
        actorCount++;
        actorKeys.push(key);
      }
    }
    let idx = 0;
    while (actorCount >= MAX_MEMORY_PER_ACTOR && idx < actorKeys.length) {
      memoriesById.delete(actorKeys[idx++]);
      actorCount--;
    }
  }
  while (memoriesById.size >= MAX_MEMORY_STORE_ENTRIES) {
    const oldestKey = memoriesById.keys().next().value;
    if (oldestKey === undefined) break;
    memoriesById.delete(oldestKey);
  }
}

export function generateMemoryId(): string {
  return `mem_${crypto.randomUUID()}`;
}

export interface ListMemoriesFilter {
  scope?: MemoryScope;
  taskCardId?: string;
  q?: string;
}

export function listActorMemories(
  actorId: string,
  filter: ListMemoriesFilter = {},
): MemoryRecord[] {
  const query = filter.q?.trim().toLowerCase() ?? "";
  const results: MemoryRecord[] = [];

  for (const record of memoriesById.values()) {
    if (record.ownerActorId !== actorId) continue;
    if (filter.scope && record.scope !== filter.scope) continue;
    if (filter.taskCardId && record.taskCardId !== filter.taskCardId) continue;
    if (query) {
      const inContent = record.content.toLowerCase().includes(query);
      const inOrigin = record.sourceOrigin.toLowerCase().includes(query);
      const inTags = record.tags.some((t) => t.toLowerCase().includes(query));
      if (!inContent && !inOrigin && !inTags) continue;
    }
    results.push(record);
  }

  results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return results;
}

export function getActorMemoriesByIds(
  actorId: string,
  ids: readonly string[],
): MemoryRecord[] {
  const seen = new Set<string>();
  const results: MemoryRecord[] = [];
  for (const rawId of ids) {
    if (typeof rawId !== "string") continue;
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const record = memoriesById.get(id);
    if (record && record.ownerActorId === actorId) {
      results.push(record);
    }
  }
  return results;
}
