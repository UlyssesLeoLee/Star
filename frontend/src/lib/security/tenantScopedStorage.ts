// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { createJSONStorage, type StateStorage } from "zustand/middleware";
import { getSession, subscribeToAuthSessionChanges } from "@/lib/auth";

/**
 * Returns a deterministic storage namespace for the currently authenticated
 * `(tenant_id, user_id)` pair so that switching accounts or logging out in the
 * same browser NEVER leaks cached workspace state across users or tenants.
 */
export function resolveActiveStorageScope(): string {
  if (typeof window === "undefined") return "ssr";
  const session = getSession();
  if (!session?.payload) return "anonymous";
  const tenant = (session.payload.tenant_id || "personal").trim() || "personal";
  const user = (session.payload.user_id || session.payload.sub || "anonymous").trim() || "anonymous";
  return `${tenant}::${user}`;
}

function scopedStorageKey(baseName: string): string {
  return `${baseName}::${resolveActiveStorageScope()}`;
}

/**
 * Helper for non-Zustand modules that read/write `localStorage` directly:
 * - When authenticated, namespaces by `(tenant_id, user_id)` so accounts never leak data.
 * - When anonymous (unauthenticated), preserves `baseName` so legacy/anonymous callers keep working.
 */
export function resolveScopedStorageKey(baseName: string): string {
  const scope = resolveActiveStorageScope();
  if (scope === "ssr" || scope === "anonymous") return baseName;
  return `${baseName}::${scope}`;
}

let suppressStorageWrites = false;

/**
 * Returns true while stores are being reset during an account/tenant transition.
 * Custom storage wrappers MUST skip `setItem`/`removeItem` while true so that
 * resetting memory state never overwrites the incoming user's persisted data.
 */
export function isTenantStorageWriteSuppressed(): boolean {
  return suppressStorageWrites;
}

const rawTenantScopedStorage: StateStorage = {
  getItem: (name: string): string | null => {
    if (typeof window === "undefined") return null;
    try {
      const scoped = window.localStorage.getItem(scopedStorageKey(name));
      if (scoped !== null) return scoped;
      return null;
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === "undefined" || suppressStorageWrites) return;
    try {
      window.localStorage.setItem(scopedStorageKey(name), value);
    } catch {
      // Ignore quota or restricted storage errors
    }
  },
  removeItem: (name: string): void => {
    if (typeof window === "undefined" || suppressStorageWrites) return;
    try {
      window.localStorage.removeItem(scopedStorageKey(name));
    } catch {
      // Ignore restricted storage errors
    }
  },
};

export function createTenantScopedStorage() {
  return createJSONStorage(() => rawTenantScopedStorage);
}

type ResettablePersistStore = {
  resetToInitial: () => void;
  rehydrate: () => void | Promise<void>;
};

const registeredStores = new Set<ResettablePersistStore>();
let authListenerBound = false;
let lastObservedScope: string | null = null;

function syncRegisteredStoresOnScopeChange(): void {
  const nextScope = resolveActiveStorageScope();
  if (nextScope === lastObservedScope) return;
  lastObservedScope = nextScope;
  // CRITICAL: Suppress localStorage writes during resetToInitial() so Zustand's
  // persist middleware NEVER overwrites the incoming user's persisted namespace
  // with empty initial state before rehydrate() reads it back!
  suppressStorageWrites = true;
  try {
    for (const s of registeredStores) {
      s.resetToInitial();
    }
  } finally {
    suppressStorageWrites = false;
  }
  for (const s of registeredStores) {
    void s.rehydrate();
  }
}

/**
 * Registers a persisted Zustand store so that any login, logout, or account/tenant
 * switch (in this tab OR another tab via storage event) immediately resets
 * in-memory state and rehydrates from the new user's isolated storage namespace.
 */
export function registerTenantScopedStore(store: ResettablePersistStore): () => void {
  registeredStores.add(store);
  if (typeof window !== "undefined" && !authListenerBound) {
    authListenerBound = true;
    lastObservedScope = resolveActiveStorageScope();
    subscribeToAuthSessionChanges(syncRegisteredStoresOnScopeChange);
    window.addEventListener("storage", (ev: StorageEvent) => {
      if (
        ev.key === null ||
        ev.key === "star.access_token" ||
        ev.key === "star.auth.auto_login"
      ) {
        syncRegisteredStoresOnScopeChange();
      }
    });
  }
  return () => {
    registeredStores.delete(store);
  };
}
