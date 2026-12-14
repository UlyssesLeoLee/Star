/*
@cypher schema=1 source_sha256=c86c4785927ee849dcefcb15b1f349379f324ba704052735bde73da6a65ca23b
MERGE (self:File {path:"frontend/src/components/auth/AuthGate.tsx"})
MERGE (gate:Symbol {id:"frontend/src/components/auth/AuthGate.tsx::AuthGate",kind:"component"})
MERGE (auth:File {path:"frontend/src/lib/auth.ts"})
MERGE (self)-[:DEFINES]->(gate)
MERGE (self)-[:IMPORTS]->(auth)
@endcypher
*/
"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import {
  clearSession,
  getSession,
  getSessionExpiryMs,
  subscribeToAuthSessionChanges,
  type StarSession,
} from "@/lib/auth";

const PUBLIC_PREFIXES = ["/login", "/invitations", "/offline"];

export function isPublicClientPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

interface AuthGateProps {
  children: ReactNode;
  publicFallback?: ReactNode;
}

export function AuthGate({ children, publicFallback }: AuthGateProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = isPublicClientPath(pathname);

  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<StarSession | null>(null);

  useEffect(() => {
    setMounted(true);
    const sync = () => setSession(getSession());
    sync();
    return subscribeToAuthSessionChanges(sync);
  }, [pathname]);

  useEffect(() => {
    if (!mounted || isPublic) return;
    if (!session) {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const nextTarget = `${pathname ?? "/inbox"}${search}`;
      router.replace(`/login?next=${encodeURIComponent(nextTarget)}`);
    }
  }, [mounted, isPublic, session, pathname, router]);

  useEffect(() => {
    if (!mounted || isPublic || !session) return;
    let timerId: number | null = null;
    const MAX_TIMEOUT_MS = 2_147_483_647;

    const scheduleCheck = () => {
      const remainingMs = getSessionExpiryMs(session) - Date.now();
      if (remainingMs <= 0) {
        clearSession();
        const search = typeof window !== "undefined" ? window.location.search : "";
        const nextTarget = `${pathname ?? "/inbox"}${search}`;
        router.replace(`/login?reason=expired&next=${encodeURIComponent(nextTarget)}`);
        return;
      }
      timerId = window.setTimeout(scheduleCheck, Math.min(remainingMs, MAX_TIMEOUT_MS));
    };

    scheduleCheck();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [mounted, isPublic, session, pathname, router]);

  if (isPublic) {
    return <>{publicFallback ?? children}</>;
  }

  if (!mounted || !session) {
    return (
      <div
        data-testid="auth-gate-checking"
        className="min-h-screen flex flex-col items-center justify-center gap-3 bg-bg text-ink-dim"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-bg-card text-accent shadow-sm">
          <Lock size={18} />
        </div>
        <p className="text-sm font-medium text-ink">正在验证登录状态…</p>
        <p className="text-xs text-ink-mute">
          未登录或会话已过期时将自动跳转至登录界面
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
