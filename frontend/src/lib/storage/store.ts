// =====================================================================
// 存储位置设置存储 (localStorage, 键 star-storage:v1; 仅本浏览器)
// =====================================================================
// - 保存携带 revision (CAS); 版本不一致返回 revision_conflict, 状态保持不变。
// - 校验失败时状态不变。只保存位置配置, 不保存凭据。
// - 其他标签页写入后通过 storage 事件重新载入 (不使用固定周期轮询)。
// - 写入失败在 persistenceError 中提示, 不静默假装保存成功。
// =====================================================================

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { registerTenantScopedStore } from "@/lib/security/tenantScopedStorage";
import {
  createSafeLocalStorage,
  installCrossTabSync,
  LOCAL_PERSIST_FAILURE_TEXT,
  useStoreHydrated,
} from "@/lib/persistence/localPersist";
import { defaultStorageInput } from "./types";
import type { StorageSettings, StorageSettingsInput } from "./types";
import { normalizeStorageInput, validateStorageSettings } from "./validation";
import type { StorageIssue } from "./validation";

export const STORAGE_SETTINGS_KEY = "star-storage:v1";
const STORAGE_VERSION = 1;

export type StorageMutationError =
  | { code: "validation"; issues: StorageIssue[] }
  | { code: "revision_conflict"; currentRevision: number };

export type StorageMutationResult<T> = { ok: true; value: T } | { ok: false; error: StorageMutationError };

export interface StorageStoreData {
  settings: StorageSettings;
}

export interface StorageStoreState extends StorageStoreData {
  saveSettings: (expectedRevision: number, input: StorageSettingsInput) => StorageMutationResult<StorageSettings>;
  /** 非空时表示最近一次本地写入失败, 界面须显示该提示。 */
  persistenceError: string | null;
}

function emptySettings(): StorageSettings {
  return { revision: 0, ...defaultStorageInput(), updatedAt: "" };
}

function reportWriteResult(ok: boolean): void {
  queueMicrotask(() => {
    const current = useStorageStore.getState().persistenceError;
    if (ok) {
      if (current !== null) useStorageStore.setState({ persistenceError: null });
    } else if (current !== LOCAL_PERSIST_FAILURE_TEXT) {
      useStorageStore.setState({ persistenceError: LOCAL_PERSIST_FAILURE_TEXT });
    }
  });
}

export const useStorageStore = create<StorageStoreState>()(
  persist(
    (set, get) => ({
      settings: emptySettings(),
      persistenceError: null,

      saveSettings: (expectedRevision, input) => {
        const state = get();
        if (state.settings.revision !== expectedRevision) {
          return { ok: false, error: { code: "revision_conflict", currentRevision: state.settings.revision } };
        }
        const issues = validateStorageSettings(input);
        if (issues.length > 0) return { ok: false, error: { code: "validation", issues } };
        const normalized = normalizeStorageInput(input);
        const settings: StorageSettings = {
          revision: state.settings.revision + 1,
          ...normalized,
          updatedAt: new Date().toISOString(),
        };
        set({ settings });
        return { ok: true, value: settings };
      },
    }),
    {
      name: STORAGE_SETTINGS_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => createSafeLocalStorage({ onWriteResult: reportWriteResult })),
      partialize: (state): StorageStoreData => ({ settings: state.settings }),
      // 存储内容被外部改坏时保留默认值, 不让界面读取不完整的结构。
      merge: (persisted, current) => {
        const candidate = (persisted as Partial<StorageStoreData> | undefined)?.settings;
        if (candidate && candidate.routes && candidate.worktreeRoot && typeof candidate.revision === "number") {
          return { ...current, settings: candidate };
        }
        return current;
      },
    },
  ),
);

installCrossTabSync(STORAGE_SETTINGS_KEY, () => useStorageStore.persist.rehydrate());
registerTenantScopedStore({
  resetToInitial: () => useStorageStore.setState({ settings: emptySettings() }),
  rehydrate: () => useStorageStore.persist.rehydrate(),
});

/** 水合完成标记 (NFR-IP-05 同一模式): 水合前不显示本地配置, 避免 hydration mismatch。 */
export function useStorageStoreHydrated(): boolean {
  return useStoreHydrated(useStorageStore);
}
