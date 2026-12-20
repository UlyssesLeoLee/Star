import { NextRequest, NextResponse } from "next/server";
import { validateOutboundHttpsUrl } from "../_shared/urlGuard";

export const dynamic = "force-dynamic";

interface TestProviderBody {
  protocol?: "openai_compatible" | "anthropic" | "gemini";
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export async function POST(req: NextRequest) {
  let body: TestProviderBody;
  try {
    body = (await req.json()) as TestProviderBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "请求格式错误" },
      { status: 400 },
    );
  }

  const validation = validateOutboundHttpsUrl(body.baseUrl);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: validation.error, message: validation.message },
      { status: 400 },
    );
  }

  // Only accept an explicit one-shot API key from the request body.
  // Never read arbitrary server process.env values and forward them to caller-supplied URLs.
  const resolvedKey = body.apiKey?.trim();

  const normalizedBase = validation.url.toString().replace(/\/+$/, "");
  const protocol = body.protocol ?? "openai_compatible";
  const targetUrl =
    protocol === "anthropic" ? `${normalizedBase}/messages` : `${normalizedBase}/models`;

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const headers: Record<string, string> = {};
    if (resolvedKey) {
      if (protocol === "anthropic") {
        headers["x-api-key"] = resolvedKey;
        headers["anthropic-version"] = "2023-06-01";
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

    return NextResponse.json({
      ok: false,
      status: upstream.status,
      latencyMs,
      message: `远端返回状态 ${upstream.status} (${latencyMs}ms)`,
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
