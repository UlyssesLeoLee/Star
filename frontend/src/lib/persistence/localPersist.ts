// =====================================================================
// 本地持久化公共件 (指令配置 / 记忆模块共用)
// - SSR 安全的 StateStorage: 无 window 时读取返回 null、写入忽略。
// - 写入结果回调: 失败时由调用方把 persistenceError 置为提示 (不静默假装保存成功)。
// - 跨标签页同步: storage 事件 → persist.rehydrate() (不使用固定周期轮询)。
// - 水合标记: 水合完成前界面不渲染本地内容, 避免 hydration mismatch (NFR-IP-05 / NFR-MU-02)。
// =====================================================================

import { useEffect, useState } from "react";
import {
  isTenantStorageWriteSuppressed,
  resolveScopedStorageKey,
} from "@/lib/security/tenantScopedStorage";

export const LOCAL_PERSIST_FAILURE_TEXT =
  "本地保存失败（存储空间不足或浏览器禁用了本地存储）：当前修改只保留在本页面内，刷新后会丢失。";

export interface SafeStorageOptions {
  /** 每次写入后回调: ok=true 表示写入成功。 */
  onWriteResult: (ok: boolean) => void;
}

/** 供 zustand createJSONStorage 使用的 StateStorage。 */
export function createSafeLocalStorage(options: SafeStorageOptions) {
  return {
    getItem: (name: string): string | null => {
      if (typeof window === "undefined") return null;
      try {
        return window.localStorage.getItem(resolveScopedStorageKey(name));
      } catch {
        return null;
      }
    },
    setItem: (name: string, value: string): void => {
      if (typeof window === "undefined" || isTenantStorageWriteSuppressed()) return;
      try {
        window.localStorage.setItem(resolveScopedStorageKey(name), value);
        options.onWriteResult(true);
      } catch {
        options.onWriteResult(false);
      }
    },
    removeItem: (name: string): void => {
      if (typeof window === "undefined" || isTenantStorageWriteSuppressed()) return;
      try {
        window.localStorage.removeItem(resolveScopedStorageKey(name));
      } catch {
        options.onWriteResult(false);
      }
    },
  };
}

const installedCrossTabKeys = new Set<string>();

/** 其他标签页写入同一键后重新载入; 每个键只安装一次监听。 */
export function installCrossTabSync(storageKey: string, rehydrate: () => unknown): void {
  if (typeof window === "undefined" || installedCrossTabKeys.has(storageKey)) return;
  installedCrossTabKeys.add(storageKey);
  window.addEventListener("storage", (event) => {
    const activeKey = resolveScopedStorageKey(storageKey);
    if (event.key === null || event.key === storageKey || event.key === activeKey) {
      void rehydrate();
    }
  });
}

/** zustand persist 中间件暴露的水合接口 (最小结构类型)。 */
export interface HydratingStore {
  persist: {
    hasHydrated: () => boolean;
    onFinishHydration: (fn: () => void) => () => void;
  };
}

/**
 * 水合完成标记。服务端渲染与客户端首帧一致 (都为 false), 水合后再显示本地内容。
 */
export function useStoreHydrated(store: HydratingStore): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (store.persist.hasHydrated()) setHydrated(true);
    return store.persist.onFinishHydration(() => setHydrated(true));
  }, [store]);
  return hydrated;
}
