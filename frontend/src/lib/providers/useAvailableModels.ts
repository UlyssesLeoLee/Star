import { useEffect, useMemo, useRef } from "react";
import { getSession, subscribeToAuthSessionChanges } from "@/lib/auth";
import {
  selectAvailableModels,
  useProviderStore,
  type AvailableModelOption,
} from "./providerStore";

export const MODEL_SOURCE_LABELS: Record<AvailableModelOption["source"], string> = {
  doubao_work: "豆包（中国版）",
  workbuddy: "WorkBuddy（中国版）",
  google_ai: "Google Gemini",
  builtin: "内置",
  custom: "自定义",
};

const AUTO_REFRESH_INTERVAL_MS = 60_000;
const FOCUS_REFRESH_COOLDOWN_MS = 15_000;

export function useAvailableModels(enabled = true): AvailableModelOption[] {
  const doubaoSession = useProviderStore((s) => s.doubaoSession);
  const doubaoModels = useProviderStore((s) => s.doubaoModels);
  const doubaoAutoRefresh = useProviderStore((s) => s.doubaoAutoRefresh);
  const workbuddySession = useProviderStore((s) => s.workbuddySession);
  const workbuddyModels = useProviderStore((s) => s.workbuddyModels);
  const workbuddyAutoRefresh = useProviderStore((s) => s.workbuddyAutoRefresh);
  const googleSession = useProviderStore((s) => s.googleSession);
  const googleModels = useProviderStore((s) => s.googleModels);
  const googleAutoRefresh = useProviderStore((s) => s.googleAutoRefresh);
  const providers = useProviderStore((s) => s.providers);
  const ensureAccountSessionsHydrated = useProviderStore((s) => s.ensureAccountSessionsHydrated);
  const refreshConnectedProviders = useProviderStore((s) => s.refreshConnectedProviders);
  const resetForUserSwitch = useProviderStore((s) => s.resetForUserSwitch);
  const lastAutoRefreshRef = useRef(0);

  useEffect(() => {
    if (enabled) {
      void ensureAccountSessionsHydrated();
    }
  }, [enabled, ensureAccountSessionsHydrated]);

  // Strict per-user isolation on Star account login/logout/switch
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    return subscribeToAuthSessionChanges(() => {
      const nextUid = getSession()?.payload.user_id ?? null;
      resetForUserSwitch(nextUid);
      void useProviderStore.persist.rehydrate();
      void ensureAccountSessionsHydrated();
    });
  }, [enabled, ensureAccountSessionsHydrated, resetForUserSwitch]);

  const shouldAutoRefresh =
    enabled &&
    ((doubaoSession.connected && doubaoAutoRefresh) ||
      (workbuddySession.connected && workbuddyAutoRefresh) ||
      (googleSession.connected && googleAutoRefresh));

  useEffect(() => {
    if (!shouldAutoRefresh || typeof window === "undefined") return;

    const triggerRefresh = () => {
      const now = Date.now();
      if (now - lastAutoRefreshRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      lastAutoRefreshRef.current = now;
      void refreshConnectedProviders({ silent: true });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerRefresh();
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key && event.key.startsWith("star.providers.v1")) {
        void useProviderStore.persist.rehydrate();
      }
    };

    window.addEventListener("focus", triggerRefresh);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("storage", onStorage);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        lastAutoRefreshRef.current = Date.now();
        void refreshConnectedProviders({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", triggerRefresh);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("storage", onStorage);
      window.clearInterval(timer);
    };
  }, [shouldAutoRefresh, refreshConnectedProviders]);

  return useMemo(
    () =>
      selectAvailableModels({
        doubaoSession,
        doubaoModels,
        workbuddySession,
        workbuddyModels,
        googleSession,
        googleModels,
        providers,
      }),
    [
      doubaoSession,
      doubaoModels,
      workbuddySession,
      workbuddyModels,
      googleSession,
      googleModels,
      providers,
    ],
  );
}
