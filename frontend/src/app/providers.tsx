// =====================================================================
// Providers — Toaster + QueryClient 顶层 client wrapper
// =====================================================================
// - 1 个 QueryClient instance 共享 (per §8.3)
// - Toaster 全局 toast 通知 (per §8.3 react-hot-toast)
// - onError 全局 handler 接 dev console 调试用
// =====================================================================
/*
@cypher schema=1 source_sha256=796c0d71fdff32fa97048307bed37e5d97412fb7055463c828dae33867fa73b8
MERGE (self:File {path:"frontend/src/app/providers.tsx"})
MERGE (providers:Symbol {id:"frontend/src/app/providers.tsx::Providers",kind:"function"})
MERGE (trustedBaseUrl:Symbol {id:"frontend/src/app/providers.tsx::resolveTrustedGroupBaseUrl",kind:"function"})
MERGE (runProvider:Symbol {id:"frontend/src/lib/run/runDirectorySession.tsx::RunDirectoryProvider",kind:"function"})
MERGE (groupProvider:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::WorktreeGroupApiProvider",kind:"function"})
MERGE (navigationGuard:Symbol {id:"frontend/src/lib/navigation/UnsavedNavigationGuard.tsx::UnsavedNavigationGuardProvider",kind:"component"})
MERGE (themeProvider:Symbol {id:"frontend/src/components/theme/ThemeProvider.tsx::ThemeProvider",kind:"function"})
MERGE (self)-[:DEFINES]->(providers)
MERGE (self)-[:DEFINES]->(trustedBaseUrl)
MERGE (providers)-[:CALLS]->(trustedBaseUrl)
MERGE (providers)-[:CALLS]->(runProvider)
MERGE (providers)-[:CALLS]->(groupProvider)
MERGE (providers)-[:CALLS]->(navigationGuard)
MERGE (providers)-[:CALLS]->(themeProvider)
@endcypher
*/
"use client";

import { useCallback, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import {
  RunDirectoryProvider,
  type RunDirectoryExternalInvalidation,
  type RunDirectoryHostSession,
} from "@/lib/run/runDirectorySession";
import { WorktreeGroupApiProvider } from "@/lib/group/groupProjection";
import { UnsavedNavigationGuardProvider } from "@/lib/navigation/UnsavedNavigationGuard";

const MAX_TRACKED_HOST_INVALIDATIONS = 16;

function resolveTrustedGroupBaseUrl(session: RunDirectoryHostSession): string | undefined {
  const raw = session.baseUrl?.trim();
  if (!raw) return undefined;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const targetOrigin = new URL(raw).origin;
    const trusted = session.trustedOrigins ?? [];
    if (trusted.some((origin) => {
      try {
        return new URL(origin).origin === targetOrigin;
      } catch {
        return false;
      }
    })) {
      return raw;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function Providers({ children, runDirectorySession = null }: { children: React.ReactNode; runDirectorySession?: RunDirectoryHostSession | null }) {
  // useState 保证 QueryClient 在 React 生命周期内只创建 1 次
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // 多人协同 2s 轮询 — staleTime 不宜过长
            staleTime: 1_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );
  const [invalidations, setInvalidations] = useState<RunDirectoryExternalInvalidation[]>([]);
  const invalidateHostGeneration = useCallback((generation: string, message?: string) => {
    setInvalidations((prev) => {
      if (prev.some((entry) => entry.generation === generation)) return prev;
      const next = [...prev, { generation, message }];
      return next.length > MAX_TRACKED_HOST_INVALIDATIONS
        ? next.slice(next.length - MAX_TRACKED_HOST_INVALIDATIONS)
        : next;
    });
  }, []);
  const currentInvalidation = runDirectorySession
    ? invalidations.find((entry) => entry.generation === runDirectorySession.generation) ?? null
    : null;

  return (
    <UnsavedNavigationGuardProvider>
      <ThemeProvider defaultTheme="light">
        <QueryClientProvider client={client}>
          <RunDirectoryProvider
            session={runDirectorySession}
            externalInvalidation={currentInvalidation}
            onAuthorizationError={invalidateHostGeneration}
          >
            {runDirectorySession ? (
              <WorktreeGroupApiProvider
                getAccessToken={runDirectorySession.getAccessToken}
                sessionKey={runDirectorySession.generation}
                baseUrl={resolveTrustedGroupBaseUrl(runDirectorySession)}
                fetcher={runDirectorySession.fetcher}
                externalInvalidated={Boolean(currentInvalidation || runDirectorySession.invalidated)}
                externalInvalidationMessage={currentInvalidation?.message}
                onAuthorizationInvalidated={invalidateHostGeneration}
              >
                {children}
              </WorktreeGroupApiProvider>
            ) : children}
          </RunDirectoryProvider>
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 3_500,
              style: {
                background: "var(--color-surface-2, #161b22)",
                color: "var(--color-text, #e6edf3)",
                border: "1px solid var(--color-border, #30363d)",
                fontSize: "13px",
              },
              success: { iconTheme: { primary: "#10b981", secondary: "#fff" } },
              error: { iconTheme: { primary: "#ff3366", secondary: "#fff" } },
            }}
          />
        </QueryClientProvider>
      </ThemeProvider>
    </UnsavedNavigationGuardProvider>
  );
}
