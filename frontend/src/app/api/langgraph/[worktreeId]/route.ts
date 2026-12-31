import { NextRequest, NextResponse } from "next/server";
import { getLangGraphServerRecord, putLangGraphServerRecord } from "../_store";
import type { LangGraphDefinition, LangGraphState } from "@/lib/langgraph/langGraphModel";
import {
  extractVerifiedActorClaims,
  hasOpsAdminRole,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { recordSecurityAuditEvent } from "@/lib/security/securityAuditLog";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import {
  getLangGraphRecordPg,
  insertSecurityAuditPg,
  isPostgresConfigured,
  putLangGraphRecordPg,
} from "@/lib/security/neonDomainStores";

export const dynamic = "force-dynamic";

const MAX_LANGGRAPH_PAYLOAD_BYTES = 512 * 1024;

export function isSafeWorktreeId(id: string): boolean {
  return (
    id.length > 0 &&
    id.length <= 128 &&
    !id.includes("..") &&
    !/[\0\r\n]/.test(id) &&
    /^[A-Za-z0-9._:@/-]+$/.test(id)
  );
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ worktreeId: string }> },
) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  const { worktreeId } = await context.params;
  if (!isSafeWorktreeId(worktreeId)) {
    return NextResponse.json({ error: "INVALID_WORKTREE_ID" }, { status: 400 });
  }
  const tenantId = resolveCanonicalTenantId(claims);
  const pgRecord = isPostgresConfigured()
    ? await getLangGraphRecordPg(tenantId, worktreeId)
    : undefined;
  const record =
    pgRecord !== undefined ? pgRecord : getLangGraphServerRecord(worktreeId, tenantId);
  const storageMode = pgRecord !== undefined ? "postgres-rls" : "memory";
  if (!record) {
    return NextResponse.json(
      { record: null },
      { status: 200, headers: { "X-Star-Storage-Mode": storageMode } },
    );
  }
  return NextResponse.json(
    { record },
    { status: 200, headers: { "X-Star-Storage-Mode": storageMode } },
  );
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ worktreeId: string }> },
) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  const { worktreeId } = await context.params;
  if (!isSafeWorktreeId(worktreeId)) {
    return NextResponse.json({ error: "INVALID_WORKTREE_ID" }, { status: 400 });
  }

  const rawText = await req.text().catch(() => "");
  if (!rawText || Buffer.byteLength(rawText, "utf8") > MAX_LANGGRAPH_PAYLOAD_BYTES) {
    return NextResponse.json({ error: "INVALID_LANGGRAPH_PAYLOAD" }, { status: 400 });
  }

  let body: {
    baseVersion?: number;
    actorId?: string;
    graph?: LangGraphDefinition;
    stateOverrides?: LangGraphState;
    forceOverwrite?: boolean;
  } | null = null;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "INVALID_LANGGRAPH_PAYLOAD" }, { status: 400 });
  }

  if (
    !body ||
    typeof body.baseVersion !== "number" ||
    !body.graph ||
    typeof body.graph !== "object" ||
    !Array.isArray(body.graph.nodes) ||
    !Array.isArray(body.graph.edges)
  ) {
    return NextResponse.json({ error: "INVALID_LANGGRAPH_PAYLOAD" }, { status: 400 });
  }

  const tenantId = resolveCanonicalTenantId(claims);
  const pgExisting = isPostgresConfigured()
    ? await getLangGraphRecordPg(tenantId, worktreeId)
    : undefined;
  const existing =
    pgExisting !== undefined ? pgExisting : getLangGraphServerRecord(worktreeId, tenantId);
  const wantsForce = Boolean(body.forceOverwrite);
  if (
    wantsForce &&
    existing &&
    existing.actorId !== claims.actorId &&
    !hasOpsAdminRole(claims)
  ) {
    const deniedEv = recordSecurityAuditEvent({
      tenantId,
      actorId: claims.actorId,
      category: "authz",
      action: "langgraph.force_overwrite_denied",
      outcome: "deny",
      resourceType: "langgraph_worktree",
      resourceId: worktreeId,
      metadata: { existingOwner: existing.actorId },
    });
    if (isPostgresConfigured()) await insertSecurityAuditPg(deniedEv);
    return NextResponse.json(
      { error: "FORBIDDEN_FORCE_OVERWRITE", message: "Only the revision owner or a tenant admin may force overwrite." },
      { status: 403 },
    );
  }

  // Always bind actorId to verified JWT identity (prevent actor impersonation)
  const pgRes = isPostgresConfigured()
    ? await putLangGraphRecordPg({
        tenantId,
        worktreeId,
        baseVersion: body.baseVersion,
        forceOverwrite: wantsForce,
        record: {
          actorId: claims.actorId,
          graph: body.graph,
          stateOverrides: body.stateOverrides ?? {},
        },
      })
    : null;
  const storageMode = pgRes !== null ? "postgres-rls" : "memory";
  const res =
    pgRes ??
    putLangGraphServerRecord(
      worktreeId,
      body.baseVersion,
      {
        actorId: claims.actorId,
        graph: body.graph,
        stateOverrides: body.stateOverrides ?? {},
      },
      wantsForce,
      tenantId,
    );

  recordSecurityAuditEvent({
    tenantId,
    actorId: claims.actorId,
    category: "langgraph",
    action: res.ok ? "langgraph.revision_committed" : "langgraph.revision_conflict",
    outcome: res.ok ? "allow" : "deny",
    resourceType: "langgraph_worktree",
    resourceId: worktreeId,
    metadata: {
      baseVersion: body.baseVersion,
      forceOverwrite: Boolean(body.forceOverwrite),
      nextVersion: res.ok ? res.record.version : res.conflict.version,
    },
  });

  if (!res.ok) {
    return NextResponse.json(
      { conflict: res.conflict },
      { status: 409, headers: { "X-Star-Storage-Mode": storageMode } },
    );
  }
  return NextResponse.json(
    { record: res.record },
    { status: 200, headers: { "X-Star-Storage-Mode": storageMode } },
  );
}
