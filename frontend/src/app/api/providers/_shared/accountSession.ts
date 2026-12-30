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
  /** Bound Star user_id when a Star session is active; enforces strict per-user isolation. */
  ownerUserId?: string;
  accessToken?: string;
  /** Per-user encrypted API key (e.g. Volcengine Ark / WorkBuddy personal key), never exposed to client. */
  apiKey?: string;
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
  region?: "cn" | "global";
  issuedAt: number | null;
  expiresAt: number | null;
  hasToken: boolean;
  hasApiKey?: boolean;
  apiKeyPreview?: string | null;
  ownerBound?: boolean;
  encryptedStorage?: "aes-256-gcm";
}

export interface AccountProviderSpec {
  providerId: "doubao-work" | "workbuddy" | "google-ai";
  displayName: string;
  region: "cn" | "global";
  defaultWorkspace: string;
  sessionCookieName: string;
  stateCookieName: string;
  idPrefix: string;
  defaultBaseUrl: string;
  callbackPath: string;
  connectedQueryParam: string;
  envPrefix: "DOUBAO_WORK" | "WORKBUDDY" | "GOOGLE_AI";
  defaultModels: AccountProviderModel[];
  /** When true, session creation/updates require an active Star user_id (strict identity binding). */
  requireStarUser?: boolean;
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
    id: "hy-4.1-flash",
    name: "Hunyuan 4.1 Flash (hy4.1 flash)",
    provider: "workbuddy",
    contextWindow: 256_000,
    capabilities: ["chat", "tools"],
    description: "腾讯混元 4.1 Flash 高速模型（WorkBuddy 桌面端 / 云端直连）",
  },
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

export const GOOGLE_AI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";

export const DEFAULT_GOOGLE_AI_MODELS: AccountProviderModel[] = [
  {
    id: "gemini-2.5-pro",
    name: "Gemini 2.5 Pro",
    provider: "google-ai",
    contextWindow: 1_000_000,
    capabilities: ["chat", "thinking", "vision", "tools"],
    description: "Google Gemini 旗舰多模态与深度推理模型（仅使用当前用户个人密钥）",
  },
  {
    id: "gemini-2.5-flash",
    name: "Gemini 2.5 Flash",
    provider: "google-ai",
    contextWindow: 1_000_000,
    capabilities: ["chat", "vision", "tools"],
    description: "Google Gemini 高速低延迟多模态模型",
  },
  {
    id: "gemini-2.0-flash",
    name: "Gemini 2.0 Flash",
    provider: "google-ai",
    contextWindow: 1_000_000,
    capabilities: ["chat", "vision", "tools"],
    description: "Google Gemini 通用高频工程协作模型",
  },
];

export const GOOGLE_AI_SPEC: AccountProviderSpec = {
  providerId: "google-ai",
  displayName: "Google Gemini",
  region: "global",
  defaultWorkspace: "Google 个人工作空间",
  sessionCookieName: "star_google_ai_session",
  stateCookieName: "star_google_ai_oauth_state",
  idPrefix: "gai_",
  defaultBaseUrl: GOOGLE_AI_DEFAULT_BASE_URL,
  callbackPath: "/api/providers/google/callback",
  connectedQueryParam: "google_ai=connected",
  envPrefix: "GOOGLE_AI",
  defaultModels: DEFAULT_GOOGLE_AI_MODELS,
  requireStarUser: true,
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

function deterministicUuidFromSeed(seed: string): string {
  const bytes = crypto.createHash("sha256").update(seed).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function deriveStarIdentityForProvider(providerId: string, accountId: string): {
  userId: string;
  tenantId: string;
} {
  const userId = deterministicUuidFromSeed(`star:provider-user:${providerId}:${accountId}`);
  const tenantId = deterministicUuidFromSeed(`star:provider-personal-tenant:${userId}`);
  return { userId, tenantId };
}

export function signStarWebSessionJwt(
  record: AccountSessionRecord,
  spec: AccountProviderSpec,
): string {
  const { userId, tenantId } = record.ownerUserId
    ? {
        userId: record.ownerUserId,
        tenantId: deterministicUuidFromSeed(`star:provider-personal-tenant:${record.ownerUserId}`),
      }
    : deriveStarIdentityForProvider(spec.providerId, record.accountId);
  const iat = Math.floor(Date.now() / 1000);
  const exp = Math.max(iat + 300, Math.floor(record.expiresAt / 1000));
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString(
    "base64url",
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: userId,
      iss: "star-web-oauth",
      aud: "star-web",
      iat,
      exp,
      tenant_id: tenantId,
      user_id: userId,
      roles: ["tenant_admin", "user"],
      scope: "worktree:read worktree:write",
      email: record.accountName,
      auth_provider: spec.providerId,
      platform_operator: false,
    }),
    "utf8",
  ).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret("STAR"))
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

function deriveEncryptionKey(envPrefix: string): Buffer {
  return crypto
    .createHash("sha256")
    .update(`${getSigningSecret(envPrefix)}:aes256gcm:v2`)
    .digest();
}

function maskApiKey(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 6) return "***";
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-3)}`;
}

export interface VerifiedActorClaims {
  actorId: string;
  tenantId?: string;
  roles: string[];
  platformOperator: boolean;
  email?: string;
  issuer?: string;
  authProvider?: string;
  emailVerified?: boolean;
}

export function verifyJwtAndExtractClaims(rawJwt: string): VerifiedActorClaims | null {
  if (!rawJwt || rawJwt.length > 8192) return null;
  const parts = rawJwt.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8")) as {
      alg?: string;
    };
    const signingInput = `${headerB64}.${payloadB64}`;

    if (header.alg === "HS256") {
      const expected = crypto
        .createHmac("sha256", getSigningSecret("STAR"))
        .update(signingInput)
        .digest("base64url");
      if (!safeEqualString(sigB64, expected)) {
        return null;
      }
    } else if (header.alg === "RS256") {
      const pubPem = process.env.JWT_PUBLIC_KEY_PEM?.trim();
      if (!pubPem) {
        return null;
      }
      const sigBuf = Buffer.from(sigB64, "base64url");
      const valid = crypto.verify(
        "RSA-SHA256",
        Buffer.from(signingInput, "utf8"),
        pubPem,
        sigBuf,
      );
      if (!valid) {
        return null;
      }
    } else {
      return null;
    }

    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      user_id?: string;
      tenant_id?: string;
      sub?: string;
      exp?: number;
      nbf?: number;
      iat?: number;
      roles?: unknown;
      platform_operator?: unknown;
      email?: unknown;
      iss?: unknown;
      auth_provider?: unknown;
      email_verified?: unknown;
    };
    const nowMs = Date.now();
    if (
      typeof payload.exp !== "number" ||
      !Number.isFinite(payload.exp) ||
      payload.exp * 1000 <= nowMs
    ) {
      return null;
    }
    if (
      typeof payload.nbf === "number" &&
      (!Number.isFinite(payload.nbf) || payload.nbf * 1000 > nowMs + 30_000)
    ) {
      return null;
    }
    if (
      typeof payload.iat === "number" &&
      (!Number.isFinite(payload.iat) || payload.iat * 1000 > nowMs + 300_000)
    ) {
      return null;
    }
    const actorId = (payload.user_id || payload.sub || "").trim();
    if (!actorId) return null;
    const roles = Array.isArray(payload.roles)
      ? payload.roles.filter((r): r is string => typeof r === "string")
      : [];
    const platformOperator = payload.platform_operator === true;
    const email =
      typeof payload.email === "string" && payload.email.trim().length > 0
        ? payload.email.trim()
        : undefined;
    const issuer =
      typeof payload.iss === "string" && payload.iss.trim().length > 0
        ? payload.iss.trim()
        : undefined;
    const authProvider =
      typeof payload.auth_provider === "string" && payload.auth_provider.trim().length > 0
        ? payload.auth_provider.trim()
        : undefined;
    const emailVerified =
      typeof payload.email_verified === "boolean" ? payload.email_verified : undefined;
    const tenantId =
      typeof payload.tenant_id === "string" && payload.tenant_id.trim().length > 0
        ? payload.tenant_id.trim()
        : undefined;
    return {
      actorId,
      ...(tenantId !== undefined ? { tenantId } : {}),
      roles,
      platformOperator,
      ...(email !== undefined ? { email } : {}),
      ...(issuer !== undefined ? { issuer } : {}),
      ...(authProvider !== undefined ? { authProvider } : {}),
      ...(emailVerified !== undefined ? { emailVerified } : {}),
    };
  } catch {
    return null;
  }
}

export function verifyJwtAndExtractActorId(rawJwt: string): string | null {
  return verifyJwtAndExtractClaims(rawJwt)?.actorId ?? null;
}

export function extractRequestActorClaims(req: NextRequest): VerifiedActorClaims | null {
  // Prefer HttpOnly star_session cookie over JS-accessible Authorization header
  let cookieToken = req.cookies?.get?.("star_session")?.value?.trim();
  if (!cookieToken) {
    const rawCookie = req.headers.get("cookie") ?? "";
    const match = rawCookie.match(/(?:^|;\s*)star_session=([^;]+)/);
    if (match?.[1]) {
      cookieToken = decodeURIComponent(match[1]).trim();
    }
  }
  if (cookieToken) {
    return verifyJwtAndExtractClaims(cookieToken);
  }
  const bearer = req.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();
  if (bearer) {
    return verifyJwtAndExtractClaims(bearer);
  }
  return null;
}

export function extractRequestActorId(req: NextRequest): string | null {
  return extractRequestActorClaims(req)?.actorId ?? null;
}

export function sealAesGcmCookie(payload: unknown, envPrefix = "STAR"): string {
  const key = deriveEncryptionKey(envPrefix);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(envPrefix, "utf8"));
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function unsealAesGcmCookie<T>(raw: string | undefined | null, envPrefix = "STAR"): T | null {
  if (!raw || !raw.startsWith("v2.")) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [, ivB64, tagB64, cipherB64] = parts;
  if (!ivB64 || !tagB64 || !cipherB64) return null;
  try {
    const key = deriveEncryptionKey(envPrefix);
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const ciphertext = Buffer.from(cipherB64, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: 16,
    });
    decipher.setAAD(Buffer.from(envPrefix, "utf8"));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    return JSON.parse(plaintext) as T;
  } catch {
    return null;
  }
}

export function encodeAccountSessionCookie(
  record: AccountSessionRecord,
  envPrefix = "STAR",
): string {
  return sealAesGcmCookie(record, envPrefix);
}

export function decodeAccountSessionCookie(
  raw: string | undefined | null,
  envPrefix = "STAR",
): AccountSessionRecord | null {
  const parsed = unsealAesGcmCookie<AccountSessionRecord>(raw, envPrefix);
  if (!parsed || typeof parsed.accountId !== "string" || typeof parsed.expiresAt !== "number") {
    return null;
  }
  if (Date.now() > parsed.expiresAt) {
    return null;
  }
  return parsed;
}

export function readAccountSessionFromRequest(
  req: NextRequest,
  spec: AccountProviderSpec,
): AccountSessionRecord | null {
  const raw = req.cookies.get(spec.sessionCookieName)?.value;
  const record = decodeAccountSessionCookie(raw, spec.envPrefix);
  if (!record) return null;
  // Strict per-user isolation: if session is bound to a Star user_id, reject any other user or unauthenticated mismatch
  if (record.ownerUserId) {
    const actorId = extractRequestActorId(req);
    if (!actorId || !safeEqualString(record.ownerUserId, actorId)) {
      return null;
    }
  }
  return record;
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
      hasApiKey: false,
      apiKeyPreview: null,
      ownerBound: false,
      encryptedStorage: "aes-256-gcm",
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
    hasApiKey: Boolean(record.apiKey && record.apiKey.trim().length > 0),
    apiKeyPreview: maskApiKey(record.apiKey),
    ownerBound: Boolean(record.ownerUserId),
    encryptedStorage: "aes-256-gcm",
  };
}

interface LoginBody {
  mode?: "oauth" | "token";
  accountName?: string;
  workspaceName?: string;
  accessToken?: string;
  baseUrl?: string;
}

function resolveOAuthRedirectUri(req: NextRequest, spec: AccountProviderSpec): string {
  const explicit = process.env[`${spec.envPrefix}_REDIRECT_URI`]?.trim();
  if (explicit) return explicit;
  const publicOrigin = process.env.STAR_PUBLIC_ORIGIN?.trim().replace(/\/+$/, "");
  const origin = publicOrigin || req.nextUrl.origin;
  return `${origin}${spec.callbackPath}`;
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
    const ownerUserId = extractRequestActorId(req) ?? undefined;
    const record: AccountSessionRecord = {
      accountId: `${spec.idPrefix}${crypto.createHash("sha256").update(accountName).digest("hex").slice(0, 12)}`,
      accountName,
      workspaceName,
      authMode: "token",
      ownerUserId,
      accessToken,
      apiKey: accessToken,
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
  const redirectUri = resolveOAuthRedirectUri(req, spec);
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
    const res = NextResponse.json(
      { error: "MISSING_CODE", message: "缺少授权码 code" },
      { status: 400 },
    );
    res.cookies.delete(spec.stateCookieName);
    return res;
  }
  if (!state || !expectedState || !safeEqualString(state, expectedState)) {
    const res = NextResponse.json(
      { error: "INVALID_STATE", message: "OAuth state 校验失败，请重新登录" },
      { status: 400 },
    );
    res.cookies.delete(spec.stateCookieName);
    return res;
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
          redirect_uri: resolveOAuthRedirectUri(req, spec),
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
      const finalAccountId =
        resolvedAccountId || `${spec.idPrefix}${crypto.randomBytes(6).toString("hex")}`;
      const existingActorId = extractRequestActorId(req);
      const derived = deriveStarIdentityForProvider(spec.providerId, finalAccountId);
      const ownerUserId = existingActorId || derived.userId;
      const existing = readAccountSessionFromRequest(req, spec);
      record = {
        accountId: finalAccountId,
        accountName: resolvedAccountName || `${spec.displayName}账号`,
        workspaceName: tokenData.workspace_name || spec.defaultWorkspace,
        authMode: "oauth",
        ownerUserId,
        accessToken: tokenData.access_token,
        apiKey: existing?.apiKey,
        baseUrl: existing?.baseUrl || process.env[`${spec.envPrefix}_BASE_URL`]?.trim() || spec.defaultBaseUrl,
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
    const ownerUserId = extractRequestActorId(req) ?? undefined;
    record = {
      accountId: `${spec.idPrefix}${crypto.createHash("sha256").update(accountName).digest("hex").slice(0, 12)}`,
      accountName,
      workspaceName,
      authMode: "local_oauth",
      ownerUserId,
      baseUrl: spec.defaultBaseUrl,
      issuedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
  }

  const providerSlug = spec.providerId === "doubao-work" ? "doubao" : spec.providerId === "workbuddy" ? "workbuddy" : "google";
  const targetUrl = new URL(`/login?oauth_complete=${providerSlug}&next=%2Finbox`, origin);
  const accept = req.headers.get("accept") || "";
  // Prefer unified Rust backend RS256 Star JWT when Feishu OAuth & STAR_GOOGLE_AUTH_API_ORIGIN are configured
  let starJwt: string | null = null;
  const rustAuthOrigin = process.env.STAR_GOOGLE_AUTH_API_ORIGIN?.trim().replace(/\/+$/, "");
  if (
    rustAuthOrigin &&
    record.authMode === "oauth" &&
    record.accessToken &&
    spec.providerId === "doubao-work"
  ) {
    try {
      const rustRes = await fetch(`${rustAuthOrigin}/api/v1/auth/feishu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feishu_access_token: record.accessToken }),
        signal:
          typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
            ? AbortSignal.timeout(4_000)
            : undefined,
      });
      if (rustRes.ok) {
        const rustData = (await rustRes.json()) as {
          access_token?: string;
          user?: { user_id?: string };
        };
        if (rustData.access_token) {
          starJwt = rustData.access_token;
          if (rustData.user?.user_id) {
            record.ownerUserId = rustData.user.user_id;
          }
        }
      }
    } catch {
      // Fallback to HS256 web session JWT when Rust auth backend is unreachable
    }
  }
  if (!starJwt) {
    starJwt = signStarWebSessionJwt(record, spec);
  }
  const maxAgeSec = Math.max(60, Math.floor((record.expiresAt - now) / 1000));
  const res = accept.includes("application/json")
    ? NextResponse.json({
        ok: true,
        redirectTo: targetUrl.toString(),
        star_access_token: starJwt,
      })
    : NextResponse.redirect(targetUrl);

  res.cookies.set(
    spec.sessionCookieName,
    encodeAccountSessionCookie(record, spec.envPrefix),
    sessionCookieOptions(maxAgeSec),
  );
  res.cookies.set("star_session", starJwt, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSec,
  });
  res.cookies.set("star_auth_exp", String(record.expiresAt), {
    httpOnly: false,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSec,
  });
  res.cookies.delete(spec.stateCookieName);
  return res;
}

export function handleAccountSessionGet(
  req: NextRequest,
  spec: AccountProviderSpec,
): NextResponse {
  const record = readAccountSessionFromRequest(req, spec);
  const exchangeStar = req.nextUrl.searchParams.get("exchange") === "star";
  if (exchangeStar && record && (record.authMode === "oauth" || Boolean(record.ownerUserId))) {
    return NextResponse.json({
      session: { ...toPublicAccountSession(record), region: spec.region },
      star_access_token: signStarWebSessionJwt(record, spec),
    });
  }
  return NextResponse.json({ session: toPublicAccountSession(record) });
}

export function handleAccountSessionDelete(spec: AccountProviderSpec): NextResponse {
  const res = NextResponse.json({
    session: toPublicAccountSession(null),
  });
  res.cookies.delete(spec.sessionCookieName);
  res.cookies.delete("star_session");
  res.cookies.delete("star_auth_exp");
  return res;
}

interface ApiKeyPatchBody {
  apiKey?: string;
  clearApiKey?: boolean;
  baseUrl?: string;
}

/**
 * Per-user encrypted API Key update (stored exclusively inside the user's AES-256-GCM HttpOnly cookie).
 * Strictly isolated to the signed-in owner; never shared across users or persisted in global env/localStorage.
 */
export async function handleAccountApiKeyPatch(
  req: NextRequest,
  spec: AccountProviderSpec,
): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (spec.requireStarUser && !actorId) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "请先完成 Google / Star 身份登录后再配置个人 API Key" },
      { status: 401 },
    );
  }

  let record = readAccountSessionFromRequest(req, spec);
  if (!record && spec.requireStarUser && actorId) {
    // Allow signed-in Star user to initialize their owner-bound Google AI encrypted key vault directly
    const now = Date.now();
    record = {
      accountId: `${spec.idPrefix}${crypto.createHash("sha256").update(actorId).digest("hex").slice(0, 12)}`,
      accountName: `${spec.displayName} 个人密钥`,
      workspaceName: spec.defaultWorkspace,
      authMode: "token",
      ownerUserId: actorId,
      baseUrl: spec.defaultBaseUrl,
      issuedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
  }
  if (!record) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: `请先登录${spec.displayName}账号后再配置个人 API Key` },
      { status: 401 },
    );
  }

  let body: ApiKeyPatchBody = {};
  try {
    body = (await req.json()) as ApiKeyPatchBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "请求体必须为合法 JSON" },
      { status: 400 },
    );
  }

  let nextBaseUrl = record.baseUrl;
  if (typeof body.baseUrl === "string" && body.baseUrl.trim().length > 0) {
    const urlCheck = validateOutboundHttpsUrl(body.baseUrl.trim());
    if (!urlCheck.ok) {
      return NextResponse.json(
        { error: urlCheck.error, message: urlCheck.message },
        { status: 400 },
      );
    }
    nextBaseUrl = urlCheck.url.toString().replace(/\/+$/, "");
  }

  let nextApiKey = record.apiKey;
  if (body.clearApiKey === true) {
    nextApiKey = undefined;
  } else if (typeof body.apiKey === "string") {
    const trimmed = body.apiKey.trim();
    if (!trimmed) {
      return NextResponse.json(
        { error: "MISSING_API_KEY", message: "请输入有效的个人 API Key" },
        { status: 400 },
      );
    }
    nextApiKey = trimmed;
  }

  const now = Date.now();
  const updated: AccountSessionRecord = {
    ...record,
    ownerUserId: record.ownerUserId ?? actorId ?? undefined,
    apiKey: nextApiKey,
    baseUrl: nextBaseUrl,
  };

  const { models, source } = await discoverUpstreamModels(updated, spec);
  const res = NextResponse.json({
    session: { ...toPublicAccountSession(updated), region: spec.region },
    models,
    source,
    syncedAt: now,
    catalogHash: computeCatalogHash(models),
  });
  const remainingSec = Math.max(60, Math.floor((updated.expiresAt - now) / 1000));
  res.cookies.set(
    spec.sessionCookieName,
    encodeAccountSessionCookie(updated, spec.envPrefix),
    sessionCookieOptions(remainingSec),
  );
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
  // Strict per-user isolation: ONLY use the signed-in user's own encrypted apiKey or OAuth accessToken
  const authToken = record.apiKey?.trim() || record.accessToken?.trim();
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
