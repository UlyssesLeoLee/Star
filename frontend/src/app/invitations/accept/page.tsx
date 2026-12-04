/*
@cypher schema=1 source_sha256=94f221012dea3e1546038e46f7caab651ab12fa84294d54f8617beb528c04879
MERGE (self:File {path:"frontend/src/app/invitations/accept/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/invitations/accept/page.tsx::AcceptInvitationPage",kind:"page"})
MERGE (self)-[:DEFINES]->(page)
@endcypher
*/
"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { authApi, clearSession, setSessionToken, type GoogleTenantInvitationPreview } from "@/lib/auth";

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

export default function AcceptInvitationPage() {
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const accepted = useRef(false);
  const [token, setToken] = useState("");
  const [identityToken, setIdentityToken] = useState("");
  const [preview, setPreview] = useState<GoogleTenantInvitationPreview | null>(null);
  const [reauthenticate, setReauthenticate] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

  const accept = useCallback(async (inviteToken: string, googleIdToken: string) => {
    if (!inviteToken || accepted.current) return;
    accepted.current = true;
    setBusy(true);
    const result = await authApi.acceptInvitation(inviteToken, googleIdToken);
    if (!result.body) {
      accepted.current = false;
      setBusy(false);
      setError(`无法接受邀请：${result.error ?? `HTTP_${result.status}`}`);
      return;
    }
    if (!setSessionToken(result.body.access_token)) {
      clearSession();
      accepted.current = false;
      setBusy(false);
      setError("团队会话无法解码，请重新登录后再试。");
      return;
    }
    router.replace("/inbox");
  }, [router]);

  const loginAndPreview = useCallback(async (response: GoogleCredentialResponse) => {
    if (!response.credential) {
      setError("Google 未返回有效的登录凭据。");
      return;
    }
    setBusy(true);
    const login = await authApi.loginWithGoogleIdToken(response.credential);
    if (!login.body || !setSessionToken(login.body.access_token)) {
      clearSession();
      accepted.current = false;
      setBusy(false);
      setError(`Google 登录失败：${login.error ?? "STAR_SESSION_INVALID"}`);
      return;
    }
    const invitation = await authApi.previewInvitation(token);
    setBusy(false);
    if (!invitation.body) {
      setError(`此 Google 账号无法查看该邀请：${invitation.error ?? `HTTP_${invitation.status}`}`);
      return;
    }
    setIdentityToken(response.credential);
    setPreview(invitation.body);
    setReauthenticate(false);
  }, [token]);

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    const params = new URLSearchParams(fragment);
    const inviteToken = params.get("invite") ?? "";
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    setToken(inviteToken);
  }, []);

  useEffect(() => {
    const google = window.google?.accounts.id;
    const target = buttonRef.current;
    if (!scriptReady || !clientId || !google || !target) return;
    google.initialize({ client_id: clientId, callback: (response) => void loginAndPreview(response) });
    target.replaceChildren();
    google.renderButton(target, { theme: "outline", size: "large", text: "continue_with", width: 320 });
  }, [clientId, loginAndPreview, reauthenticate, scriptReady]);

  return (
    <main className="min-h-screen grid place-items-center bg-bg p-6">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() => setError("Google 登录服务暂时不可用。")}
      />
      <section className="card w-full max-w-md space-y-5 p-7 text-center">
        <div>
          <h1 className="text-xl font-bold text-ink">加入团队</h1>
          <p className="mt-2 text-sm text-ink-dim">使用邀请指定的 Google 账号确认成员资格。</p>
        </div>
        {!token ? (
          <p role="alert" className="text-sm text-err">邀请链接缺少一次性凭据，或链接已被清理。请从邀请者处重新获取。</p>
        ) : preview ? (
          <div className="space-y-3 rounded-lg border border-line bg-bg-soft p-4 text-left text-sm">
            <p className="font-semibold text-ink">确认加入 {preview.tenant_name}</p>
            <dl className="space-y-1 text-xs text-ink-dim">
              <div className="flex justify-between gap-4"><dt>受邀账号</dt><dd>{preview.email}</dd></div>
              <div className="flex justify-between gap-4"><dt>团队角色</dt><dd>{preview.role}</dd></div>
              <div className="flex justify-between gap-4"><dt>有效期至</dt><dd>{new Date(preview.expires_at).toLocaleString()}</dd></div>
            </dl>
            <button type="button" className="btn-primary w-full" disabled={busy || !identityToken} onClick={() => void accept(token, identityToken)}>
              接受团队邀请
            </button>
            <button type="button" className="w-full text-xs text-accent" disabled={busy} onClick={() => setReauthenticate(true)}>
              重新验证 Google 账号
            </button>
            {reauthenticate && <div className="min-h-11 flex justify-center" ref={buttonRef} />}
          </div>
        ) : clientId ? (
          <div className="min-h-11 flex justify-center" ref={buttonRef} />
        ) : (
          <p className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm text-warn">Google 登录尚未配置。</p>
        )}
        {busy && <p role="status" className="text-sm text-ink-dim">正在核验 Google 邮箱并读取邀请信息…</p>}
        {error && <p role="alert" className="text-sm text-err">{error}</p>}
        <p className="text-xs text-ink-mute">邀请凭据仅保留在当前页面内存中；地址栏片段已立即移除。</p>
      </section>
    </main>
  );
}
