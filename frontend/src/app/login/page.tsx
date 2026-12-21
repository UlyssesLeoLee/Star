/*
@cypher schema=1 source_sha256=03760c1793ffd8a3ccb49fd5b017f9ed130d648389a2668ce795ed64a7b4f371
MERGE (self:File {path:"frontend/src/app/login/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/login/page.tsx::LoginPage",kind:"page"})
MERGE (self)-[:DEFINES]->(page)
@endcypher
*/
"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { authApi, clearSession, getSession, setSessionToken } from "@/lib/auth";
import { getBackendTarget } from "@/lib/backendTarget";
import { BackendTargetCard } from "@/components/settings/BackendTargetCard";
import { ChinaProviderLoginSection } from "@/components/auth/ChinaProviderLoginSection";
import type { GoogleCredentialResponse } from "@/types/google-gsi";

const RETENTION_OPTIONS = [
  { days: 7, label: "7 天" },
  { days: 14, label: "14 天" },
  { days: 30, label: "30 天" },
] as const;

export function resolveSafeNextPath(rawNext: string | null): string {
  if (!rawNext) return "/inbox";
  if (
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.startsWith("/login") ||
    rawNext.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(rawNext)
  ) {
    return "/inbox";
  }
  return rawNext;
}

export default function LoginPage() {
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoLogin, setAutoLogin] = useState(false);
  const [retentionDays, setRetentionDays] = useState<number>(7);
  const [nextPath, setNextPath] = useState("/inbox");
  const [expiredNotice, setExpiredNotice] = useState(false);

  const autoLoginRef = useRef(autoLogin);
  const retentionDaysRef = useRef(retentionDays);
  const nextPathRef = useRef(nextPath);
  autoLoginRef.current = autoLogin;
  retentionDaysRef.current = retentionDays;
  nextPathRef.current = nextPath;

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const resolvedNext = resolveSafeNextPath(params.get("next"));
    setNextPath(resolvedNext);
    nextPathRef.current = resolvedNext;
    if (params.get("reason") === "expired") {
      setExpiredNotice(true);
    }

    // Handle completed OAuth redirect from Doubao (Feishu) / WorkBuddy -> bind Star user session and enter workspace
    const oauthComplete = params.get("oauth_complete");
    if (oauthComplete === "doubao" || oauthComplete === "workbuddy") {
      let cancelled = false;
      setBusy(true);
      setError(null);
      void fetch(`/api/providers/${oauthComplete}/session?exchange=star`, {
        cache: "no-store",
        credentials: "include",
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP_${res.status}`);
          return (await res.json()) as {
            session?: { connected?: boolean };
            star_access_token?: string;
          };
        })
        .then((data) => {
          if (cancelled) return;
          if (!data.session?.connected || !data.star_access_token) {
            setBusy(false);
            setError("第三方 OAuth 回调未建立有效会话，请重试。");
            return;
          }
          const bound = setSessionToken(data.star_access_token, {
            autoLogin: autoLoginRef.current,
            retentionDays: retentionDaysRef.current,
          });
          if (!bound) {
            clearSession();
            setBusy(false);
            setError("Star 会话绑定失败，请重试。");
            return;
          }
          router.replace(resolvedNext);
        })
        .catch(() => {
          if (!cancelled) {
            setBusy(false);
            setError("完成第三方 OAuth 登录时发生网络错误，请重试。");
          }
        });
      return () => {
        cancelled = true;
      };
    }

    // If user already has a valid session on the active backend within retention, enter workspace directly
    const existing = getSession();
    if (existing) {
      let cancelled = false;
      if (
        existing.payload.auth_provider === "doubao-work" ||
        existing.payload.auth_provider === "workbuddy"
      ) {
        router.replace(resolvedNext);
        return;
      }
      void authApi.me().then((current) => {
        if (!cancelled && current.body) {
          router.replace(resolvedNext);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [router]);

  const finishLogin = useCallback(
    async (response: GoogleCredentialResponse) => {
      if (!response.credential) {
        setError("Google 未返回有效的登录凭据。");
        return;
      }
      setBusy(true);
      setError(null);
      const target = getBackendTarget();
      const result = await authApi.loginWithGoogleIdToken(response.credential);
      if (!result.body) {
        setBusy(false);
        if (result.error === "NETWORK_UNREACHABLE" && target.mode === "local") {
          setError(`无法连接本地后端 (${target.localOrigin})，请确认本地后端已启动或切换回云端后端。`);
        } else if (result.error === "GOOGLE_AUTH_NOT_CONFIGURED") {
          setError("目标后端未配置 GOOGLE_CLIENT_ID，请更新配置并重启本地后端。");
        } else {
          setError(`登录失败：${result.error ?? `HTTP_${result.status}`}`);
        }
        return;
      }
      const session = setSessionToken(result.body.access_token, {
        autoLogin: autoLoginRef.current,
        retentionDays: retentionDaysRef.current,
      });
      if (!session) {
        clearSession();
        setBusy(false);
        setError("Star 会话无法解码，请重试。");
        return;
      }
      const current = await authApi.me();
      if (!current.body) {
        clearSession();
        setBusy(false);
        setError(`会话复核失败：${current.error ?? `HTTP_${current.status}`}`);
        return;
      }
      router.replace(nextPathRef.current);
    },
    [router],
  );

  useEffect(() => {
    const google = window.google?.accounts.id;
    const target = buttonRef.current;
    if (!scriptReady || !clientId || !google || !target) return;
    google.initialize({
      client_id: clientId,
      callback: (response) => void finishLogin(response),
    });
    const containerWidth = target.parentElement?.clientWidth ?? 320;
    const buttonWidth = Math.max(240, Math.min(320, Math.floor(containerWidth)));
    target.replaceChildren();
    google.renderButton(target, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      width: buttonWidth,
      locale: "zh_CN",
    });
  }, [clientId, finishLogin, scriptReady]);

  return (
    <main
      data-testid="login-page"
      className="min-h-screen bg-bg text-ink flex items-center justify-center p-4 sm:p-8 relative overflow-hidden"
    >
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() => setError("Google 登录服务暂时不可用。")}
      />

      {/* 背景光晕 */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-36 -left-36 h-96 w-96 rounded-full bg-accent/15 blur-[140px]" />
        <div className="absolute -bottom-36 -right-36 h-96 w-96 rounded-full bg-accent/10 blur-[140px]" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-line bg-bg-card shadow-2xl overflow-hidden">
        <section className="p-5 sm:p-8 flex flex-col justify-center space-y-5">
          <h1 className="text-xl font-bold text-ink">登录账户</h1>

          {expiredNotice && (
            <div
              role="status"
              data-testid="login-expired-notice"
              className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn"
            >
              登录会话已过期，请重新登录。
            </div>
          )}

          {/* 自动登录与保存期限 */}
          <div className="rounded-xl border border-line bg-bg p-3.5 space-y-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  data-testid="login-auto-login-checkbox"
                  checked={autoLogin}
                  onChange={(e) => setAutoLogin(e.target.checked)}
                  className="h-4 w-4 rounded border-line accent-accent"
                />
                自动登录
              </span>
              <span className="text-[10px] font-mono text-ink-mute">
                {autoLogin ? `${retentionDays} 天` : "仅本次会话"}
              </span>
            </label>

            {autoLogin && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/60 text-[11px]">
                <span className="text-ink-dim">保存期限</span>
                <select
                  aria-label="自动登录保存期限"
                  data-testid="login-retention-select"
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="rounded border border-line bg-bg-card px-2 py-1 text-xs text-ink"
                >
                  {RETENTION_OPTIONS.map((opt) => (
                    <option key={opt.days} value={opt.days}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 后端接入模式（云端 / 本地） */}
          <BackendTargetCard compact />

          <div className="flex flex-col items-center gap-2.5 py-1">
            {clientId ? (
              <div
                data-testid="login-google-slot"
                className="w-full max-w-[320px] min-h-10 overflow-hidden flex justify-center"
              >
                <div className="w-full min-h-10 flex justify-center" ref={buttonRef} />
              </div>
            ) : (
              <p
                data-testid="login-missing-client-id"
                className="w-full max-w-[320px] rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs text-warn"
              >
                未配置 NEXT_PUBLIC_GOOGLE_CLIENT_ID
              </p>
            )}

            {/* 豆包（中国版）与 WorkBuddy（中国版）登录按钮（与 Google 登录按钮样式一致） */}
            <div className="w-full">
              <ChinaProviderLoginSection />
            </div>
          </div>

          {busy && (
            <p role="status" className="text-xs text-center text-ink-dim">
              正在登录…
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-center text-err">
              {error}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
