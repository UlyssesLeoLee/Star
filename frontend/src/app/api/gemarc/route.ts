/*
@cypher schema=1 source_sha256=2fe8d7863d4b7e1b3413eb9b51be5963afaa8f9f15d359998d79bcf9c99ee132
MERGE (self:File {path:"frontend/src/app/api/gemarc/route.ts"})
MERGE (handler:Symbol {id:"frontend/src/app/api/gemarc/route.ts::POST",kind:"function"})
MERGE (self)-[:DEFINES]->(handler)
@endcypher
*/
// =====================================================================
// /api/gemarc — GemArc MCP Streamable HTTP 代理
// 后端 = 本地 GemArc (E:\GemArc, uvicorn 127.0.0.1:8760, POST /mcp)
// per INTEGRATION-MAP-GITHUB-REPOS-001 §2.1 (2026-11-14 用户授权集成)
// 前端 /prototype 通过本代理调用 gemarc_brief/validate/simulate/build/verify
// =====================================================================

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 双通道: 本地 GemArc (full toolset, 当前 Branch 的接口) / 远端 Vercel (stateless, 示例数据)
// 远端 = https://gem-arc.vercel.app/mcp (用户 2026-11-14 提供)
const GEMARC_LOCAL = process.env.GEMARC_MCP_URL ?? "http://127.0.0.1:8760/mcp";
const GEMARC_REMOTE = process.env.GEMARC_REMOTE_URL ?? "https://gem-arc.vercel.app/mcp";

/** 只代理 MCP 工具调用 (tools/call), 白名单工具防滥用 */
const ALLOWED_TOOLS = new Set([
  "gemarc_brief",
  "gemarc_contracts",
  "gemarc_assets",
  "gemarc_new_model",
  "gemarc_validate",
  "gemarc_simulate",
  "gemarc_diff",
  "gemarc_render",
  "gemarc_build",
  "gemarc_verify",
  "gemarc_inspect",
  "gemarc_media_doc_guide",
]);

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  // 白名单校验: 只放行 tools/call + 白名单工具
  const b = body as {
    method?: string;
    params?: { name?: string; _meta?: { source?: string; [k: string]: unknown } };
  };
  if (b?.method === "tools/call" && b?.params?.name) {
    if (!ALLOWED_TOOLS.has(b.params.name)) {
      return Response.json({ error: `tool not allowed via proxy: ${b.params.name}` }, { status: 403 });
    }
  } else if (b?.method !== "initialize" && b?.method !== "tools/list") {
    return Response.json({ error: `method not allowed via proxy: ${b?.method}` }, { status: 403 });
  }

  // 数据来源: body.params._meta.source === "remote" → 远端 stateless; 默认本地 full
  const meta = b?.params?._meta ?? {};
  const useRemote = meta.source === "remote";
  const target = useRemote ? GEMARC_REMOTE : GEMARC_LOCAL;

  // 凭证严格 env-only（per FR-06-54）：不接受请求体 token，转发前剥离冗余 _meta.token 字段
  const envToken = process.env.GEMARC_MCP_PAT ?? process.env.GEMARC_REMOTE_TOKEN ?? "";
  let forwardBody: unknown = body;
  if (b?.params?._meta && "token" in b.params._meta) {
    const { token: _dropped, ...cleanMeta } = b.params._meta;
    forwardBody = { ...b, params: { ...b.params, _meta: cleanMeta } };
  }

  const upstream = await fetch(target, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(useRemote && envToken ? { Authorization: `Bearer ${envToken}` } : {}),
    },
    body: JSON.stringify(forwardBody),
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
      "MCP-Session-Id": upstream.headers.get("MCP-Session-Id") ?? "",
    },
  });
}

export async function GET() {
  const [local, remote] = await Promise.all([
    fetch(GEMARC_LOCAL.replace("/mcp", "/healthz"), { signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(GEMARC_REMOTE.replace("/mcp", "/healthz"), { signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  // 仅返回健康状态，不回显内部代理 URL（per FR-06-55）
  return Response.json({
    local: local ? { status: "ok" } : { status: "down" },
    remote: remote ? { status: "ok" } : { status: "down" },
  });
}
