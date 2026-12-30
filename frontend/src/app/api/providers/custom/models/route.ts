import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  isValidCustomProviderId,
  readCustomProviderVault,
  type CustomVaultProtocol,
} from "@/app/api/providers/_shared/customProviderVault";
import { validateOutboundHttpsUrl } from "@/app/api/providers/_shared/urlGuard";

export const dynamic = "force-dynamic";

interface FetchModelsBody {
  providerId?: string;
  protocol?: CustomVaultProtocol;
  baseUrl?: string;
  apiKey?: string;
}

export interface DiscoveredModelItem {
  id: string;
  name: string;
}

function redactSecret(text: string, secret?: string): string {
  if (!secret) return text;
  return text.split(secret).join("[REDACTED]");
}

function resolveGeminiBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/openai\/?$/i, "").replace(/\/+$/, "");
}

function parseModelsPayload(payload: unknown): DiscoveredModelItem[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const rawList = Array.isArray(obj.data)
    ? obj.data
    : Array.isArray(obj.models)
      ? obj.models
      : [];
  const seen = new Set<string>();
  const out: DiscoveredModelItem[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawId =
      typeof rec.id === "string"
        ? rec.id
        : typeof rec.name === "string"
          ? rec.name.replace(/^models\//, "")
          : "";
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const displayName =
      typeof rec.displayName === "string" && rec.displayName.trim()
        ? rec.displayName.trim()
        : typeof rec.name === "string" && rec.name.trim() && rec.name !== `models/${id}`
          ? rec.name.trim()
          : id;
    out.push({ id, name: displayName });
    if (out.length >= 100) break;
  }
  return out;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse("请先登录后再拉取模型列表");
  }

  let body: FetchModelsBody;
  try {
    body = (await req.json()) as FetchModelsBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "请求格式错误" },
      { status: 400 },
    );
  }

  let resolvedKey = body.apiKey?.trim();
  let effectiveBaseUrl = body.baseUrl;
  let protocol: CustomVaultProtocol = body.protocol ?? "openai_compatible";

  if (!resolvedKey && isValidCustomProviderId(body.providerId)) {
    const vault = readCustomProviderVault(req, actorId);
    const entry = vault?.entries[body.providerId];
    if (entry?.apiKey) {
      resolvedKey = entry.apiKey.trim();
      effectiveBaseUrl = entry.baseUrl;
      protocol = entry.protocol;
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
      ? `${normalizedBase.replace(/\/v1\/?$/i, "")}/v1/models`
      : protocol === "gemini"
        ? `${resolveGeminiBaseUrl(normalizedBase)}/models`
        : `${normalizedBase}/models`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (resolvedKey) {
      if (protocol === "anthropic") {
        headers["x-api-key"] = resolvedKey;
        headers["anthropic-version"] = "2023-06-01";
      } else if (protocol === "gemini") {
        headers["x-goog-api-key"] = resolvedKey;
      } else {
        headers["Authorization"] = `Bearer ${resolvedKey}`;
      }
    }

    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: controller.signal,
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json(
        {
          ok: false,
          error: "UPSTREAM_REDIRECT_BLOCKED",
          message: "上游模型列表接口返回重定向，出于防 SSRF 策略已阻断",
        },
        { status: 502 },
      );
    }

    const rawText = await upstream.text().catch(() => "");
    if (!upstream.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "UPSTREAM_ERROR",
          message: `上游模型列表接口返回 HTTP ${upstream.status}${rawText ? `: ${redactSecret(rawText.slice(0, 160), resolvedKey)}` : ""}`,
        },
        { status: 502 },
      );
    }

    let parsed: unknown = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    const models = parseModelsPayload(parsed);
    return NextResponse.json({
      ok: true,
      models,
      count: models.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "网络请求失败";
    return NextResponse.json(
      { ok: false, error: "NETWORK_ERROR", message: redactSecret(message, resolvedKey) },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
