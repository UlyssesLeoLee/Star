import { useEffect, useMemo } from "react";
import {
  selectAvailableModels,
  useProviderStore,
  type AvailableModelOption,
} from "./providerStore";

export const MODEL_SOURCE_LABELS: Record<AvailableModelOption["source"], string> = {
  doubao_work: "豆包工作",
  workbuddy: "WorkBuddy",
  builtin: "内置",
  custom: "自定义",
};

export function useAvailableModels(enabled = true): AvailableModelOption[] {
  const doubaoSession = useProviderStore((s) => s.doubaoSession);
  const doubaoModels = useProviderStore((s) => s.doubaoModels);
  const workbuddySession = useProviderStore((s) => s.workbuddySession);
  const workbuddyModels = useProviderStore((s) => s.workbuddyModels);
  const providers = useProviderStore((s) => s.providers);
  const ensureAccountSessionsHydrated = useProviderStore((s) => s.ensureAccountSessionsHydrated);

  useEffect(() => {
    if (enabled) {
      void ensureAccountSessionsHydrated();
    }
  }, [enabled, ensureAccountSessionsHydrated]);

  return useMemo(
    () =>
      selectAvailableModels({
        doubaoSession,
        doubaoModels,
        workbuddySession,
        workbuddyModels,
        providers,
      }),
    [doubaoSession, doubaoModels, workbuddySession, workbuddyModels, providers],
  );
}
