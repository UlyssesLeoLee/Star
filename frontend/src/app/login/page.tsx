/*
@cypher schema=1 source_sha256=5686890545f717eb28c3bdfb78fbd9294418f71a27093fc1ca7adc9330929bd7
MERGE (self:File {path:"frontend/src/app/login/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/login/page.tsx::LoginPage",kind:"page"})
MERGE (self)-[:DEFINES]->(page)
@endcypher
*/
"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { authApi, clearSession, setSessionToken } from "@/lib/auth";

type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityApi = {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (target: HTMLElement, options: { theme: "outline"; size: "large"; text: "continue_with"; width: number }) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

export default function LoginPage() {
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

  const finishLogin = useCallback(async (response: GoogleCredentialResponse) => {
    if (!response.credential) {
      setError("Google 未返回有效的登录凭据。");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await authApi.loginWithGoogleIdToken(response.credential);
    if (!result.body) {
      setBusy(false);
      setError(`登录失败：${result.error ?? `HTTP_${result.status}`}`);
      return;
    }
    const session = setSessionToken(result.body.access_token);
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
    router.replace("/inbox");
  }, [router]);

  useEffect(() => {
    const google = window.google?.accounts.id;
    const target = buttonRef.current;
    if (!scriptReady || !clientId || !google || !target) return;
    google.initialize({ client_id: clientId, callback: (response) => void finishLogin(response) });
    target.replaceChildren();
    google.renderButton(target, { theme: "outline", size: "large", text: "continue_with", width: 320 });
  }, [clientId, finishLogin, scriptReady]);

  return (
    <main className="min-h-screen grid place-items-center bg-bg p-6">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() => setError("Google 登录服务暂时不可用。")}
      />
      <section className="card w-full max-w-md space-y-6 p-7 text-center">
        <div>
          <h1 className="text-2xl font-bold text-ink">登录 Star</h1>
          <p className="mt-2 text-sm text-ink-dim">首次登录会为你创建个人租户。</p>
        </div>
        {clientId ? (
          <div className="min-h-11 flex justify-center" ref={buttonRef} />
        ) : (
          <p className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm text-warn">
            Google 登录尚未配置；当前环境没有 NEXT_PUBLIC_GOOGLE_CLIENT_ID。
          </p>
        )}
        {busy && <p role="status" className="text-sm text-ink-dim">正在建立并复核 Star 会话…</p>}
        {error && <p role="alert" className="text-sm text-err">{error}</p>}
        <p className="text-xs text-ink-mute">
          Google 凭据只在本次登录请求中使用；Star 会话建立后不会保存 Google ID token。
        </p>
      </section>
    </main>
  );
}
