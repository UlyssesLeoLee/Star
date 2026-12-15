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
import { GitBranch, Layers, ShieldCheck, Sparkles } from "lucide-react";

import { authApi, clearSession, getSession, setSessionToken } from "@/lib/auth";
import { getBackendTarget } from "@/lib/backendTarget";
import { BackendTargetCard } from "@/components/settings/BackendTargetCard";

type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityApi = {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (
    target: HTMLElement,
    options: { theme: "outline"; size: "large"; text: "continue_with"; width: number },
  ) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

const RETENTION_OPTIONS = [
  { days: 7, label: "7 天" },
  { days: 14, label: "14 天" },
  { days: 30, label: "30 天" },
] as const;

export function resolveSafeNextPath(rawNext: string | null): string {
  if (!rawNext) return "/inbox";
  if (!rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.startsWith("/login")) {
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

    // If user already has a valid session on the active backend within retention, enter workspace directly
    const existing = getSession();
    if (existing) {
      let cancelled = false;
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
    target.replaceChildren();
    google.renderButton(target, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      width: 320,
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

      <div className="relative z-10 w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-2xl border border-line bg-bg-card shadow-2xl overflow-hidden">
        {/* 左侧产品价值与安全边界说明 */}
        <section className="md:col-span-6 p-7 sm:p-9 bg-bg-soft/70 border-b md:border-b-0 md:border-r border-line flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[11px] font-mono text-accent">
              <Sparkles size={12} /> STAR WORKSPACE
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Star · 工程工作区控制面
            </h1>
            <p className="text-sm text-ink-dim leading-relaxed">
              面向多 Agent 协作与工程交付的统一工作台。所有业务路由均受租户身份与会话有效期保护。
            </p>
          </div>

          <ul className="space-y-3 text-xs text-ink-dim">
            <li className="flex items-start gap-2.5">
              <GitBranch size={15} className="text-accent shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink">Project → Lane → Worktree → Branch</div>
                <div className="text-ink-mute mt-0.5">隔离工作区、IPA 工程流程与任务卡全链路追踪</div>
              </div>
            </li>
            <li className="flex items-start gap-2.5">
              <Layers size={15} className="text-accent shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink">无限画布 & LangGraph 编排</div>
                <div className="text-ink-mute mt-0.5">可视化 StateGraph 拓扑、检查点时间旅行与并发冲突保护</div>
              </div>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck size={15} className="text-accent shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink">严格会话边界与过期锁屏</div>
                <div className="text-ink-mute mt-0.5">未登录禁止访问内部页面；自动登录到期后自动回退登录页</div>
              </div>
            </li>
          </ul>
        </section>

        {/* 右侧登录卡片 */}
        <section className="md:col-span-6 p-7 sm:p-9 flex flex-col justify-center space-y-5">
          <div>
            <h2 className="text-xl font-bold text-ink">登录账户</h2>
            <p className="mt-1 text-xs text-ink-dim">
              使用 Google 账号安全登录，首次登录将自动为你创建个人租户。
            </p>
          </div>

          {expiredNotice && (
            <div
              role="status"
              data-testid="login-expired-notice"
              className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn"
            >
              登录会话已过期，请重新登录以继续访问工作区。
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
                自动登录（保存当前登录状态）
              </span>
              <span className="text-[10px] font-mono text-ink-mute">
                {autoLogin ? `有效 ${retentionDays} 天` : "仅本次会话"}
              </span>
            </label>

            {autoLogin ? (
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
            ) : (
              <p className="text-[11px] text-ink-mute">
                未勾选时仅在当前浏览器会话有效，关闭后需重新登录。
              </p>
            )}
          </div>

          {/* 后端接入模式（云端 / 本地） */}
          <BackendTargetCard compact />

          {clientId ? (
            <div className="min-h-11 flex justify-center py-1" ref={buttonRef} />
          ) : (
            <p
              data-testid="login-missing-client-id"
              className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs text-warn"
            >
              Google 登录尚未配置；当前环境没有 NEXT_PUBLIC_GOOGLE_CLIENT_ID。
            </p>
          )}

          {busy && (
            <p role="status" className="text-xs text-center text-ink-dim">
              正在建立并复核 Star 会话…
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-center text-err">
              {error}
            </p>
          )}

          <p className="text-[11px] text-ink-mute leading-relaxed border-t border-line/60 pt-3">
            Google 凭据仅在本次登录请求中用于换取 Star 会话；Star 不会保存 Google ID Token，到达保存期限或令牌过期后将强制退出并要求重新验证。
          </p>
        </section>
      </div>
    </main>
  );
}
