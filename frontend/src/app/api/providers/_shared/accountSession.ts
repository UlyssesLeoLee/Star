import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { validateOutboundHttpsUrl } from "./urlGuard";

export type AccountAuthMode = "oauth" | "token" | "local_oauth";

export interface AccountProviderModel {
  id: string;
  name: string;
  provider: string;
  contextWindow: number;
  capabilities: ("chat" | "thinking" | "vision" | "tools")[];
  description?: string;
}

export interface AccountSessionRecord {
  accountId: string;
  accountName: string;
  workspaceName: string;
  authMode: AccountAuthMode;
  accessToken?: string;
  baseUrl: string;
  issuedAt: number;
  expiresAt: number;
}

export interface AccountPublicSession {
  connected: boolean;
  accountId: string | null;
  accountName: string | null;
  workspaceName: string | null;
  authMode: AccountAuthMode | null;
  baseUrl: string | null;
  region?: "cn";
  issuedAt: number | null;
  expiresAt: number | null;
  hasToken: boolean;
}

export interface AccountProviderSpec {
  providerId: "doubao-work" | "workbuddy";
  displayName: string;
  region: "cn";
  defaultWorkspace: string;
  sessionCookieName: string;
  stateCookieName: string;
  idPrefix: string;
  defaultBaseUrl: string;
  callbackPath: string;
  connectedQueryParam: string;
  envPrefix: "DOUBAO_WORK" | "WORKBUDDY";
  defaultModels: AccountProviderModel[];
}

export const DOUBAO_WORK_DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";

export const DEFAULT_DOUBAO_WORK_MODELS: AccountProviderModel[] = [
  {
    id: "doubao-seed-1.6",
    name: "Doubao Seed 1.6",
    provider: "doubao-work",
    contextWindow: 256_000,
    capabilities: ["chat", "vision", "tools"],
    description: "豆包工作主力多模态模型，支持工具调用与长上下文",
  },
  {
    id: "doubao-seed-1.6-thinking",
    name: "Doubao Seed 1.6 Thinking",
    provider: "doubao-work",
    contextWindow: 256_000,
    capabilities: ["chat", "thinking", "tools"],
    description: "豆包工作深度推理模型，适合复杂代码与架构分析",
  },
  {
    id: "doubao-1.5-pro-32k",
    name: "Doubao 1.5 Pro 32K",
    provider: "doubao-work",
    contextWindow: 32_768,
    capabilities: ["chat", "tools"],
    description: "高性价比通用对话与工程协作模型",
  },
  {
    id: "doubao-1.5-pro-256k",
    name: "Doubao 1.5 Pro 256K",
    provider: "doubao-work",
    contextWindow: 262_144,
    capabilities: ["chat", "tools"],
    description: "超长上下文版本，适合大仓库代码阅读",
  },
  {
    id: "doubao-1.5-thinking-pro",
    name: "Doubao 1.5 Thinking Pro",
    provider: "doubao-work",
    contextWindow: 128_000,
    capabilities: ["chat", "thinking"],
    description: "强推理模型，支持分步思考链",
  },
  {
    id: "doubao-1.5-vision-pro-32k",
    name: "Doubao 1.5 Vision Pro",
    provider: "doubao-work",
    contextWindow: 32_768,
    capabilities: ["chat", "vision"],
    description: "视觉理解与 UI 截图分析模型",
  },
];

export const DOUBAO_WORK_SPEC: AccountProviderSpec = {
  providerId: "doubao-work",
  displayName: "豆包（中国版）",
  region: "cn",
  defaultWorkspace: "豆包工作空间（中国版）",
  sessionCookieName: "star_doubao_session",
  stateCookieName: "star_doubao_oauth_state",
  idPrefix: "dbw_",
  defaultBaseUrl: DOUBAO_WORK_DEFAULT_BASE_URL,
  callbackPath: "/api/providers/doubao/callback",
  connectedQueryParam: "doubao=connected",
  envPrefix: "DOUBAO_WORK",
  defaultModels: DEFAULT_DOUBAO_WORK_MODELS,
};

export const WORKBUDDY_DEFAULT_BASE_URL = "https://api.workbuddy.cn/v1";

export const DEFAULT_WORKBUDDY_MODELS: AccountProviderModel[] = [
  {
    id: "workbuddy-pro",
    name: "WorkBuddy Pro",
    provider: "workbuddy",
    contextWindow: 200_000,
    capabilities: ["chat", "thinking", "tools"],
    description: "WorkBuddy 主力工程协作与代码推理模型",
  },
  {
    id: "workbuddy-coder",
    name: "WorkBuddy Coder",
    provider: "workbuddy",
    contextWindow: 200_000,
    capabilities: ["chat", "tools"],
    description: "针对多文件代码编辑与工具调用优化的编程模型",
  },
  {
    id: "workbuddy-fast",
    name: "WorkBuddy Fast",
    provider: "workbuddy",
    contextWindow: 128_000,
    capabilities: ["chat", "tools"],
    description: "低延迟日常问答与轻量任务模型",
  },
  {
    id: "workbuddy-vision",
    name: "WorkBuddy Vision",
    provider: "workbuddy",
    contextWindow: 128_000,
    capabilities: ["chat", "vision"],
    description: "界面截图与设计稿理解模型",
  },
];

export const WORKBUDDY_SPEC: AccountProviderSpec = {
  providerId: "workbuddy",
  displayName: "WorkBuddy（中国版）",
  region: "cn",
  defaultWorkspace: "WorkBuddy 工作空间（中国版）",
  sessionCookieName: "star_workbuddy_session",
  stateCookieName: "star_workbuddy_oauth_state",
  idPrefix: "wb_",
  defaultBaseUrl: WORKBUDDY_DEFAULT_BASE_URL,
  callbackPath: "/api/providers/workbuddy/callback",
  connectedQueryParam: "workbuddy=connected",
  envPrefix: "WORKBUDDY",
  defaultModels: DEFAULT_WORKBUDDY_MODELS,
};

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function getSigningSecret(envPrefix: string): string {
  const configured =
    process.env[`${envPrefix}_SESSION_SECRET`]?.trim() ||
    process.env.STAR_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (isProduction()) {
    throw new Error(
      `MISSING_SESSION_SECRET: Configure ${envPrefix}_SESSION_SECRET or STAR_SESSION_SECRET in production.`,
    );
  }
  return crypto
    .createHash("sha256")
    .update(`${envPrefix}:star-local-dev-session-secret`)
    .digest("hex");
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}

function signPayload(encoded: string, envPrefix: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret(envPrefix))
    .update(encoded)
    .digest("base64url");
}

export function encodeAccountSessionCookie(
  record: AccountSessionRecord,
  envPrefix = "STAR",
): string {
  const encoded = Buffer.from(JSON.stringify(record), "utf8").toString("base64url");
  const sig = signPayload(encoded, envPrefix);
  return `${encoded}.${sig}`;
}

export function decodeAccountSessionCookie(
  raw: string | undefined | null,
  envPrefix = "STAR",
): AccountSessionRecord | null {
  if (!raw || !raw.includes(".")) return null;
  const [encoded, sig] = raw.split(".", 2);
  if (!encoded || !sig) return null;
  const expected = signPayload(encoded, envPrefix);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as AccountSessionRecord;
    if (!parsed || typeof parsed.accountId !== "string" || typeof parsed.expiresAt !== "number") {
      return null;
    }
    if (Date.now() > parsed.expiresAt) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function readAccountSessionFromRequest(
  req: NextRequest,
  spec: AccountProviderSpec,
): AccountSessionRecord | null {
  const raw = req.cookies.get(spec.sessionCookieName)?.value;
  return decodeAccountSessionCookie(raw, spec.envPrefix);
}

export function toPublicAccountSession(
  record: AccountSessionRecord | null,
): AccountPublicSession {
  if (!record) {
    return {
      connected: false,
      accountId: null,
      accountName: null,
      workspaceName: null,
      authMode: null,
      baseUrl: null,
      issuedAt: null,
      expiresAt: null,
      hasToken: false,
    };
  }
  return {
    connected: true,
    accountId: record.accountId,
    accountName: record.accountName,
    workspaceName: record.workspaceName,
    authMode: record.authMode,
    baseUrl: record.baseUrl,
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    hasToken: Boolean(record.accessToken && record.accessToken.trim().length > 0),
  };
}

interface LoginBody {
  mode?: "oauth" | "token";
  accountName?: string;
  workspaceName?: string;
  accessToken?: string;
  baseUrl?: string;
}

export async function handleAccountLoginPost(
  req: NextRequest,
  spec: AccountProviderSpec,
): Promise<NextResponse> {
  let body: LoginBody = {};
  try {
    body = (await req.json()) as LoginBody;
  } catch {
    body = {};
  }

  const mode = body.mode ?? "oauth";

  if (mode === "token") {
    const accountName = body.accountName?.trim() || `${spec.displayName}账号`;
    const workspaceName = body.workspaceName?.trim() || spec.defaultWorkspace;
    const accessToken = body.accessToken?.trim();
    const baseUrl = body.baseUrl?.trim() || spec.defaultBaseUrl;

    if (!accessToken) {
      return NextResponse.json(
        {
          error: "MISSING_ACCESS_TOKEN",
          message: `请填写 ${spec.displayName} Access Token 或 API Key`,
        },
        { status: 400 },
      );
    }
    const urlCheck = validateOutboundHttpsUrl(baseUrl);
    if (!urlCheck.ok) {
      return NextResponse.json(
        { error: urlCheck.error, message: urlCheck.message },
        { status: 400 },
      );
    }

    const now = Date.now();
    const record: AccountSessionRecord = {
      accountId: `${spec.idPrefix}${crypto.createHash("sha256").update(accountName).digest("hex").slice(0, 12)}`,
      accountName,
      workspaceName,
      authMode: "token",
      accessToken,
      baseUrl: urlCheck.url.toString().replace(/\/+$/, ""),
      issuedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };

    const res = NextResponse.json({
      session: toPublicAccountSession(record),
      models: spec.defaultModels,
    });
    res.cookies.set(
      spec.sessionCookieName,
      encodeAccountSessionCookie(record, spec.envPrefix),
      sessionCookieOptions(Math.floor(SESSION_TTL_MS / 1000)),
    );
    return res;
  }

  const state = crypto.randomBytes(16).toString("hex");
  const origin = req.nextUrl.origin;
  const redirectUri = `${origin}${spec.callbackPath}`;
  const clientId = process.env[`${spec.envPrefix}_CLIENT_ID`]?.trim();
  const authEndpoint = process.env[`${spec.envPrefix}_AUTH_URL`]?.trim();

  let authorizeUrl: string;
  let oauthMode: "external" | "local_oauth";

  if (clientId && authEndpoint) {
    const url = new URL(authEndpoint);
    const isFeishuAuth = url.hostname.endsWith(".feishu.cn") || url.hostname === "feishu.cn";
    const configuredScope = process.env[`${spec.envPrefix}_SCOPE`]?.trim();
    const defaultScope = isFeishuAuth ? "" : "openid profile models.read";
    const scope = configuredScope !== undefined && configuredScope.length > 0 ? configuredScope : defaultScope;
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    if (scope) {
      url.searchParams.set("scope", scope);
    }
    url.searchParams.set("state", state);
    authorizeUrl = url.toString();
    oauthMode = "external";
  } else {
    if (isProduction() && process.env.STAR_ALLOW_LOCAL_OAUTH !== "true") {
      return NextResponse.json(
        {
          error: "OAUTH_NOT_CONFIGURED",
          message: `生产环境未配置 ${spec.displayName} OAuth，请使用 Access Token 登录`,
        },
        { status: 503 },
      );
    }
    const url = new URL(redirectUri);
    url.searchParams.set("code", `local_auth_${crypto.randomBytes(8).toString("hex")}`);
    url.searchParams.set("state", state);
    if (body.accountName?.trim()) {
      url.searchParams.set("account", body.accountName.trim());
    }
    if (body.workspaceName?.trim()) {
      url.searchParams.set("workspace", body.workspaceName.trim());
    }
    authorizeUrl = url.toString();
    oauthMode = "local_oauth";
  }

  const res = NextResponse.json({
    oauthMode,
    authorizeUrl,
    state,
  });
  // OAuth state cookie uses SameSite=Lax so cross-site GET callback redirects still deliver it.
  res.cookies.set(spec.stateCookieName, state, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: 300,
  });
  return res;
}

export async function handleAccountCallbackGet(
  req: NextRequest,
  spec: AccountProviderSpec,
): Promise<NextResponse> {
  const { searchParams, origin } = req.nextUrl;
  const code = searchParams.get("code")?.trim();
  const state = searchParams.get("state")?.trim();
  const expectedState = req.cookies.get(spec.stateCookieName)?.value;

  if (!code) {
    return NextResponse.json(
      { error: "MISSING_CODE", message: "缺少授权码 code" },
      { status: 400 },
    );
  }
  if (!state || !expectedState || !safeEqualString(state, expectedState)) {
    return NextResponse.json(
      { error: "INVALID_STATE", message: "OAuth state 校验失败，请重新登录" },
      { status: 400 },
    );
  }

  const tokenUrl = process.env[`${spec.envPrefix}_TOKEN_URL`]?.trim();
  const clientId = process.env[`${spec.envPrefix}_CLIENT_ID`]?.trim();
  const clientSecret = process.env[`${spec.envPrefix}_CLIENT_SECRET`]?.trim();
  const now = Date.now();

  let record: AccountSessionRecord;

  if (tokenUrl && clientId && clientSecret) {
    const tokenUrlCheck = validateOutboundHttpsUrl(tokenUrl);
    if (!tokenUrlCheck.ok) {
      return NextResponse.json(
        { error: tokenUrlCheck.error, message: tokenUrlCheck.message },
        { status: 502 },
      );
    }
    try {
      const tokenRes = await fetch(tokenUrlCheck.url.toString(), {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: `${origin}${spec.callbackPath}`,
        }),
      });
      if (!tokenRes.ok) {
        return NextResponse.json(
          {
            error: "TOKEN_EXCHANGE_FAILED",
            message: `${spec.displayName}授权交换失败 (${tokenRes.status})`,
          },
          { status: 502 },
        );
      }
      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        expires_in?: number;
        account_name?: string;
        account_id?: string;
        workspace_name?: string;
      };
      if (!tokenData.access_token) {
        return NextResponse.json(
          { error: "TOKEN_MISSING", message: `${spec.displayName}未返回 access_token` },
          { status: 502 },
        );
      }
      let resolvedAccountId = tokenData.account_id;
      let resolvedAccountName = tokenData.account_name;
      // Fetch Feishu user profile when using Feishu OIDC v2 so real display name is shown
      const isFeishuToken =
        tokenUrlCheck.url.hostname.endsWith(".feishu.cn") ||
        tokenUrlCheck.url.hostname === "feishu.cn";
      if (isFeishuToken && (!resolvedAccountName || !resolvedAccountId)) {
        try {
          const userInfoRes = await fetch("https://open.feishu.cn/open-apis/authen/v1/user_info", {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
            signal:
              typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
                ? AbortSignal.timeout(4_000)
                : undefined,
          });
          if (userInfoRes.ok) {
            const profile = (await userInfoRes.json()) as {
              data?: { open_id?: string; union_id?: string; name?: string; en_name?: string };
            };
            resolvedAccountId = resolvedAccountId || profile.data?.open_id || profile.data?.union_id;
            resolvedAccountName = resolvedAccountName || profile.data?.name || profile.data?.en_name;
          }
        } catch {
          // Best-effort profile lookup; fallback to default display name
        }
      }
      const ttlMs = (tokenData.expires_in ?? 7 * 24 * 3600) * 1000;
      record = {
        accountId: resolvedAccountId || `${spec.idPrefix}${crypto.randomBytes(6).toString("hex")}`,
        accountName: resolvedAccountName || `${spec.displayName}账号`,
        workspaceName: tokenData.workspace_name || spec.defaultWorkspace,
        authMode: "oauth",
        accessToken: tokenData.access_token,
        baseUrl: process.env[`${spec.envPrefix}_BASE_URL`]?.trim() || spec.defaultBaseUrl,
        issuedAt: now,
        expiresAt: now + ttlMs,
      };
    } catch {
      return NextResponse.json(
        { error: "TOKEN_EXCHANGE_ERROR", message: `连接${spec.displayName}授权服务失败` },
        { status: 502 },
      );
    }
  } else {
    if (isProduction() && process.env.STAR_ALLOW_LOCAL_OAUTH !== "true") {
      return NextResponse.json(
        {
          error: "OAUTH_NOT_CONFIGURED",
          message: `生产环境未配置 ${spec.displayName} OAuth，请使用 Access Token 登录`,
        },
        { status: 503 },
      );
    }
    const accountName = searchParams.get("account")?.trim() || `${spec.displayName}账号`;
    const workspaceName = searchParams.get("workspace")?.trim() || spec.defaultWorkspace;
    record = {
      accountId: `${spec.idPrefix}${crypto.createHash("sha256").update(accountName).digest("hex").slice(0, 12)}`,
      accountName,
      workspaceName,
      authMode: "local_oauth",
      baseUrl: spec.defaultBaseUrl,
      issuedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
  }

  const targetUrl = new URL(`/settings?tab=providers&${spec.connectedQueryParam}`, origin);
  const accept = req.headers.get("accept") || "";
  const res = accept.includes("application/json")
    ? NextResponse.json({ ok: true, redirectTo: targetUrl.toString() })
    : NextResponse.redirect(targetUrl);

  res.cookies.set(
    spec.sessionCookieName,
    encodeAccountSessionCookie(record, spec.envPrefix),
    sessionCookieOptions(Math.floor((record.expiresAt - now) / 1000)),
  );
  res.cookies.delete(spec.stateCookieName);
  return res;
}

export function handleAccountSessionGet(
  req: NextRequest,
  spec: AccountProviderSpec,
): NextResponse {
  const record = readAccountSessionFromRequest(req, spec);
  return NextResponse.json({ session: toPublicAccountSession(record) });
}

export function handleAccountSessionDelete(spec: AccountProviderSpec): NextResponse {
  const res = NextResponse.json({
    session: toPublicAccountSession(null),
  });
  res.cookies.delete(spec.sessionCookieName);
  return res;
}

function computeCatalogHash(models: AccountProviderModel[]): string {
  const ids = models.map((m) => m.id).sort().join("|");
  return crypto.createHash("sha256").update(ids).digest("hex").slice(0, 12);
}

function mergeCatalogModels(
  discovered: AccountProviderModel[],
  defaults: AccountProviderModel[],
): AccountProviderModel[] {
  const byId = new Map<string, AccountProviderModel>();
  for (const m of discovered) byId.set(m.id, m);
  for (const m of defaults) {
    if (!byId.has(m.id)) byId.set(m.id, m);
  }
  return Array.from(byId.values());
}

async function discoverUpstreamModels(
  record: AccountSessionRecord,
  spec: AccountProviderSpec,
): Promise<{ models: AccountProviderModel[]; source: "remote" | "account_catalog" }> {
  const envModelsUrl = process.env[`${spec.envPrefix}_MODELS_URL`]?.trim();
  const envApiKey = process.env[`${spec.envPrefix}_API_KEY`]?.trim();
  const authToken = envApiKey || record.accessToken;
  const candidateUrl =
    envModelsUrl ||
    (authToken && record.baseUrl ? `${record.baseUrl.replace(/\/+$/, "")}/models` : "");

  if (candidateUrl && authToken) {
    const remoteCheck = validateOutboundHttpsUrl(candidateUrl);
    if (remoteCheck.ok) {
      try {
        const upstream = await fetch(remoteCheck.url.toString(), {
          redirect: "manual",
          headers: { Authorization: `Bearer ${authToken}` },
          signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(4_000) : undefined,
        });
        if (upstream.ok) {
          const json = (await upstream.json()) as {
            data?: Array<{ id: string; name?: string; context_window?: number }>;
            models?: AccountProviderModel[];
          };
          if (Array.isArray(json.models) && json.models.length > 0) {
            return {
              models: mergeCatalogModels(json.models, spec.defaultModels),
              source: "remote",
            };
          }
          if (Array.isArray(json.data) && json.data.length > 0) {
            const mapped: AccountProviderModel[] = json.data.map((m) => ({
              id: m.id,
              name: m.name || m.id,
              provider: spec.providerId,
              contextWindow: m.context_window ?? 128_000,
              capabilities: m.id.includes("thinking")
                ? ["chat", "thinking"]
                : m.id.includes("vision")
                  ? ["chat", "vision"]
                  : ["chat", "tools"],
            }));
            return {
              models: mergeCatalogModels(mapped, spec.defaultModels),
              source: "remote",
            };
          }
        }
      } catch {
        // Fallback to default China-edition account catalog
      }
    }
  }

  return { models: spec.defaultModels, source: "account_catalog" };
}

export async function handleAccountModelsGet(
  req: NextRequest,
  spec: AccountProviderSpec,
): Promise<NextResponse> {
  const record = readAccountSessionFromRequest(req, spec);
  if (!record) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: `请先登录${spec.displayName}账号` },
      { status: 401 },
    );
  }

  const { models, source } = await discoverUpstreamModels(record, spec);
  return NextResponse.json({
    session: { ...toPublicAccountSession(record), region: spec.region },
    models,
    source,
    region: spec.region,
    syncedAt: Date.now(),
    catalogHash: computeCatalogHash(models),
  });
}
