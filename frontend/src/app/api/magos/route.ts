/*
@cypher schema=1 source_sha256=46c36d43405ba3f207abb217b68e98b9ca5f3e7f5cb7d1de02b4caee35c21612
MERGE (self:File {path:"frontend/src/app/api/magos/route.ts"})
MERGE (handler:Symbol {id:"frontend/src/app/api/magos/route.ts::GET",kind:"function"})
MERGE (self)-[:DEFINES]->(handler)
@endcypher
*/
// =====================================================================
// /api/magos — MAGOS lane/worktree 管理只读代理 (Commercial Security Hardened)
// - 严格限制仅本地开发环境 (loopback) + 已验证 JWT 会话
// - 白名单只读子命令 + 严格仓库路径/参数校验，阻断命令与参数注入
// - 全量写入防篡改 SHA-256 安全审计链
// =====================================================================

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest } from "next/server";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { recordSecurityAuditEvent } from "@/lib/security/securityAuditLog";

const execFileAsync = promisify(execFile);

const MAGOS_SCRIPT = process.env.MAGOS_GUARD_SCRIPT?.trim() || "magos_guard.py";
const DEFAULT_WORKSPACE_ROOT = path.resolve(process.cwd(), "..");
const READ_ONLY_COMMANDS = new Set(["list", "plan", "doctor", "version", "protect-show"]);
const SAFE_ARG_RE = /^--?(?:all|verbose|strict|json|branch)$|^[A-Za-z0-9._/-]{1,80}$/;

function isLoopbackHost(req: Request): boolean {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
    return false;
  }
  try {
    const headerHost = req.headers.get("host")?.split(":")[0]?.toLowerCase();
    const urlHost = new URL(req.url).hostname.toLowerCase();
    const host = headerHost || urlHost;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function isSafeRepoPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 260 ||
    trimmed.includes("..") ||
    /[\0\r\n;|&$`<>]/.test(trimmed)
  ) {
    return false;
  }
  const resolved = path.resolve(trimmed).toLowerCase();
  const root = DEFAULT_WORKSPACE_ROOT.toLowerCase();
  const extraRoots = (process.env.STAR_FILE_ROOTS ?? "")
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => path.resolve(s).toLowerCase());
  const allowedRoots = [root, ...extraRoots];
  return allowedRoots.some(
    (allowed) => resolved === allowed || resolved.startsWith(`${allowed}${path.sep}`),
  );
}

function isSafeBranchToken(raw: string): boolean {
  const trimmed = raw.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 120 &&
    !trimmed.startsWith("-") &&
    !trimmed.includes("..") &&
    /^[A-Za-z0-9._/-]+$/.test(trimmed)
  );
}

function resolveClaims(request: Request) {
  const nextReq =
    request instanceof NextRequest ? request : new NextRequest(request.url, { headers: request.headers });
  return extractVerifiedActorClaims(nextReq);
}

async function runMagos(cmd: string, repo: string, extra: string[] = []) {
  try {
    const { stdout } = await execFileAsync("python", [MAGOS_SCRIPT, cmd, "--repo", repo, "--json", ...extra], {
      timeout: 30_000,
      windowsHide: true,
    });
    return { ok: true, data: stdout ? JSON.parse(stdout) : null };
  } catch (err) {
    const e = err as { stderr?: string; code?: number };
    return { ok: false, error: (e.stderr ?? String(err)).slice(0, 500) };
  }
}

export async function POST(request: Request) {
  if (!isLoopbackHost(request)) {
    return Response.json({ ok: false, error: "LOCAL_ONLY" }, { status: 403 });
  }
  const claims = resolveClaims(request);
  if (!claims) {
    return unauthorizedResponse();
  }

  let body: { repo?: string; lane?: string; branch?: string } = {};
  try {
    body = (await request.json()) as { repo?: string; lane?: string };
  } catch {
    /* body 缺省 → 默认 repo */
  }
  const repo = body.repo ?? DEFAULT_WORKSPACE_ROOT;
  const branch = body.branch ?? body.lane ?? "dev";
  if (!isSafeRepoPath(repo) || !isSafeBranchToken(branch)) {
    return Response.json({ ok: false, error: "INVALID_MAGOS_INPUT" }, { status: 400 });
  }

  const [plan, protect] = await Promise.all([
    runMagos("plan", repo, ["--branch", branch]),
    runMagos("protect-show", repo),
  ]);
  recordSecurityAuditEvent({
    tenantId: claims.tenantId || `personal:${claims.actorId}`,
    actorId: claims.actorId,
    category: "admin_ops",
    action: "magos.plan_review",
    outcome: plan.ok ? "allow" : "error",
    resourceType: "git_repo",
    resourceId: `${repo}@${branch}`,
  });

  return Response.json({
    ok: plan.ok,
    review: {
      plan: plan.data ?? null,
      plan_error: plan.ok ? null : (plan.error || `plan 无输出 (分支 ${branch} 无待审计划或未注册车道)`),
      protect: protect.data ?? null,
      protect_error: protect.ok ? null : protect.error,
    },
    approve_hint: "审批通过后由外部流程执行 (本代理只读, 不代理 release/override/arm/install)",
  }, { status: plan.ok ? 200 : 502 });
}

export async function GET(request: Request) {
  if (!isLoopbackHost(request)) {
    return Response.json({ ok: false, error: "LOCAL_ONLY" }, { status: 403 });
  }
  const claims = resolveClaims(request);
  if (!claims) {
    return unauthorizedResponse();
  }

  const url = new URL(request.url);
  const cmd = url.searchParams.get("cmd") ?? "list";
  if (!READ_ONLY_COMMANDS.has(cmd)) {
    recordSecurityAuditEvent({
      tenantId: claims.tenantId || `personal:${claims.actorId}`,
      actorId: claims.actorId,
      category: "authz",
      action: "magos.write_command_blocked",
      outcome: "deny",
      resourceType: "magos_cli",
      resourceId: cmd,
    });
    return Response.json({ ok: false, error: `read-only commands only: ${[...READ_ONLY_COMMANDS].join("/")}` }, { status: 403 });
  }
  const repo = url.searchParams.get("repo") ?? DEFAULT_WORKSPACE_ROOT;
  const extra = url.searchParams.getAll("arg");
  if (!isSafeRepoPath(repo) || extra.some((a) => !SAFE_ARG_RE.test(a))) {
    return Response.json({ ok: false, error: "INVALID_MAGOS_ARGS" }, { status: 400 });
  }

  const result = await runMagos(cmd, repo, extra);
  return Response.json(result, { status: result.ok ? 200 : 502 });
}
