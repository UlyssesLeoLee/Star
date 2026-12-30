import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  CUSTOM_PROVIDER_VAULT_COOKIE,
  CUSTOM_PROVIDER_VAULT_MAX_AGE_SEC,
  isValidCustomProviderId,
  isValidVaultProtocol,
  readCustomProviderVault,
  sealCustomProviderVault,
  type CustomProviderVaultEntry,
} from "@/app/api/providers/_shared/customProviderVault";
import { validateOutboundHttpsUrl } from "@/app/api/providers/_shared/urlGuard";

function cookieOptions(maxAge = CUSTOM_PROVIDER_VAULT_MAX_AGE_SEC) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

function maskPreview(secret: string): string {
  const t = secret.trim();
  if (t.length <= 6) return "***";
  return `${t.slice(0, 3)}***${t.slice(-3)}`;
}

/**
 * GET /api/providers/custom/key
 * Returns which custom provider IDs currently have an encrypted server-side key
 * bound to the signed-in user. Never exposes raw API keys.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse("请先登录后再读取已保存的自定义供应商密钥状态");
  }
  const vault = readCustomProviderVault(req, actorId);
  const providers: Record<string, { hasKey: boolean; preview: string; baseUrl: string; protocol: string }> = {};
  if (vault) {
    for (const [id, entry] of Object.entries(vault.entries)) {
      providers[id] = {
        hasKey: Boolean(entry.apiKey),
        preview: maskPreview(entry.apiKey),
        baseUrl: entry.baseUrl,
        protocol: entry.protocol,
      };
    }
  }
  return NextResponse.json({ providers });
}

/**
 * POST /api/providers/custom/key
 * Stores a custom LLM provider's API key, base URL, and protocol inside the user's
 * owner-bound AES-256-GCM HttpOnly cookie vault.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse("请先登录后再保存自定义供应商 API Key");
  }

  let body: {
    providerId?: unknown;
    baseUrl?: unknown;
    protocol?: unknown;
    apiKey?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "请求体必须是合法 JSON" },
      { status: 400 },
    );
  }

  if (!isValidCustomProviderId(body.providerId)) {
    return NextResponse.json(
      { error: "INVALID_PROVIDER_ID", message: "providerId 格式无效" },
      { status: 400 },
    );
  }

  const protocol = isValidVaultProtocol(body.protocol) ? body.protocol : "openai_compatible";
  const urlCheck = validateOutboundHttpsUrl(typeof body.baseUrl === "string" ? body.baseUrl : "");
  if (!urlCheck.ok) {
    return NextResponse.json(
      { error: urlCheck.error, message: urlCheck.message },
      { status: 400 },
    );
  }

  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!apiKey) {
    return NextResponse.json(
      { error: "MISSING_API_KEY", message: "API Key 不能为空" },
      { status: 400 },
    );
  }

  const existing = readCustomProviderVault(req, actorId);
  const nextEntries: Record<string, CustomProviderVaultEntry> = {
    ...(existing?.entries ?? {}),
    [body.providerId]: {
      baseUrl: urlCheck.url.toString().replace(/\/+$/, ""),
      protocol,
      apiKey,
      updatedAt: Date.now(),
    },
  };

  const sealed = sealCustomProviderVault({ ownerUserId: actorId, entries: nextEntries });
  if (!sealed.ok) {
    return NextResponse.json(
      { error: "VAULT_FULL", message: sealed.message },
      { status: 400 },
    );
  }

  const res = NextResponse.json({
    ok: true,
    providerId: body.providerId,
    preview: maskPreview(apiKey),
  });
  res.cookies.set(CUSTOM_PROVIDER_VAULT_COOKIE, sealed.value, cookieOptions());
  return res;
}

/**
 * DELETE /api/providers/custom/key?providerId=...
 * Removes a custom provider's encrypted API key from the user's vault cookie.
 */
export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse("请先登录后再删除自定义供应商 API Key");
  }

  const providerId = req.nextUrl.searchParams.get("providerId");
  if (!isValidCustomProviderId(providerId)) {
    return NextResponse.json(
      { error: "INVALID_PROVIDER_ID", message: "providerId 格式无效" },
      { status: 400 },
    );
  }

  const existing = readCustomProviderVault(req, actorId);
  if (!existing || !(providerId in existing.entries)) {
    return NextResponse.json({ ok: true, providerId });
  }

  const nextEntries = { ...existing.entries };
  delete nextEntries[providerId];

  const res = NextResponse.json({ ok: true, providerId });
  if (Object.keys(nextEntries).length === 0) {
    res.cookies.set(CUSTOM_PROVIDER_VAULT_COOKIE, "", cookieOptions(0));
  } else {
    const sealed = sealCustomProviderVault({ ownerUserId: actorId, entries: nextEntries });
    if (sealed.ok) {
      res.cookies.set(CUSTOM_PROVIDER_VAULT_COOKIE, sealed.value, cookieOptions());
    }
  }
  return res;
}
