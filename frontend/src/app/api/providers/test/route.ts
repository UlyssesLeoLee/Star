import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  isValidCustomProviderId,
  readCustomProviderVault,
} from "../_shared/customProviderVault";
import { validateOutboundHttpsUrl } from "../_shared/urlGuard";

export const dynamic = "force-dynamic";

interface TestProviderBody {
  providerId?: string;
  protocol?: "openai_compatible" | "anthropic" | "gemini";
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

function redactSecret(text: string, secret?: string): string {
  if (!secret) return text;
  return text.split(secret).join("[REDACTED]");
}

function resolveGeminiBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/openai\/?$/i, "").replace(/\/+$/, "");
}

export async function POST(req: NextRequest) {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse("请先登录后再测试供应商连通性");
  }
  let body: TestProviderBody;
  try {
    body = (await req.json()) as TestProviderBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "请求格式错误" },
      { status: 400 },
    );
  }

  // Prefer explicit one-shot API key from the request body; otherwise, if a saved
  // custom providerId is provided, look up the caller's own encrypted vault entry.
  // SECURITY (P0): when using a vaulted key, ALWAYS bind the request to entry.baseUrl
  // and entry.protocol — NEVER send a stored secret to a caller-supplied URL.
  let resolvedKey = body.apiKey?.trim();
  let effectiveBaseUrl = body.baseUrl;
  let protocol: "openai_compatible" | "anthropic" | "gemini" =
    body.protocol ?? "openai_compatible";

  if (!resolvedKey && isValidCustomProviderId(body.providerId)) {
    const vault = readCustomProviderVault(req, actorId);
    const entry = vault?.entries[body.providerId];
    if (entry?.apiKey) {
      resolvedKey = entry.apiKey.trim();
      effectiveBaseUrl = entry.baseUrl;
      if (
        entry.protocol === "openai_compatible" ||
        entry.protocol === "anthropic" ||
        entry.protocol === "gemini"
      ) {
        protocol = entry.protocol;
      }
    }
  }

  const validation = validateOutboundHttpsUrl(effectiveBaseUrl);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: validation.error, message: validation.message },
      { status: 400 },
    );
  }

  const normalizedBase = validation.url.toString().replace(/\/+$/, "");
  const targetUrl =
    protocol === "anthropic"
      ? `${normalizedBase.replace(/\/v1\/?$/i, "")}/v1/messages`
      : protocol === "gemini"
        ? `${resolveGeminiBaseUrl(normalizedBase)}/models`
        : `${normalizedBase}/models`;

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const headers: Record<string, string> = {};
    if (resolvedKey) {
      if (protocol === "anthropic") {
        headers["x-api-key"] = resolvedKey;
        headers["anthropic-version"] = "2023-06-01";
      } else if (protocol === "gemini") {
        headers["x-goog-api-key"] = resolvedKey;
      } else {
        headers.Authorization = `Bearer ${resolvedKey}`;
      }
    }

    const upstream = await fetch(targetUrl, {
      method: protocol === "anthropic" ? "POST" : "GET",
      redirect: "manual",
      headers:
        protocol === "anthropic"
          ? { ...headers, "Content-Type": "application/json" }
          : headers,
      body:
        protocol === "anthropic"
          ? JSON.stringify({
              model: body.model || "claude-sonnet-4-5",
              max_tokens: 1,
              messages: [{ role: "user", content: "ping" }],
            })
          : undefined,
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    if (upstream.ok) {
      return NextResponse.json({
        ok: true,
        status: upstream.status,
        latencyMs,
        message: `连接成功 (${upstream.status}, ${latencyMs}ms)`,
      });
    }

    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json({
        ok: false,
        status: upstream.status,
        latencyMs,
        message: `远端返回重定向 (${upstream.status})，出于安全策略未自动跟随`,
      });
    }

    const errJson = (await upstream.json().catch(() => null)) as
      | { error?: { message?: string } | string; message?: string }
      | null;
    const rawDetail =
      (typeof errJson?.error === "string"
        ? errJson.error
        : errJson?.error?.message) ||
      errJson?.message ||
      "";
    const safeDetail = redactSecret(rawDetail, resolvedKey).slice(0, 140);

    return NextResponse.json({
      ok: false,
      status: upstream.status,
      latencyMs,
      message: `远端返回状态 ${upstream.status} (${latencyMs}ms)${safeDetail ? `: ${safeDetail}` : ""}`,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg =
      err instanceof Error && err.name === "AbortError" ? "连接超时 (8s)" : "无法连接到目标地址";
    return NextResponse.json({
      ok: false,
      status: 0,
      latencyMs,
      message: msg,
    });
  } finally {
    clearTimeout(timer);
  }
}
