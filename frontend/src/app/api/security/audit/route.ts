// SPDX-License-Identifier: MIT OR Apache-2.0
// Commercial-grade Tenant-Isolated Security Audit API
// - Fail-closed verified JWT authentication
// - Strict tenant isolation (cross-tenant query denied 403 + audited)
// - RBAC scoping: tenant admins/platform operators view tenant chain; standard users view own actor trail
// - Returns real cryptographic SHA-256 hash chain verification status

import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  hasOpsAdminRole,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import {
  listSecurityAuditEvents,
  recordSecurityAuditEvent,
  verifySecurityAuditChain,
  verifySecurityAuditEvents,
  type SecurityAuditCategory,
  type SecurityAuditOutcome,
} from "@/lib/security/securityAuditLog";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import {
  getSecurityAuditHeadPg,
  insertSecurityAuditPg,
  isPostgresConfigured,
  listSecurityAuditPg,
} from "@/lib/security/neonDomainStores";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set<SecurityAuditCategory>([
  "auth",
  "authz",
  "tenant_isolation",
  "secret_access",
  "langgraph",
  "computer_use",
  "admin_ops",
  "data_access",
]);

const ALLOWED_OUTCOMES = new Set<SecurityAuditOutcome>(["allow", "deny", "error"]);

function resolveTenantScope(claims: { tenantId?: string; actorId: string }): string {
  return resolveCanonicalTenantId(claims);
}

async function appendAuditDurable(
  input: Parameters<typeof recordSecurityAuditEvent>[0],
) {
  let seqOverride: number | undefined;
  let prevHashOverride: string | undefined;
  if (isPostgresConfigured()) {
    const head = await getSecurityAuditHeadPg(input.tenantId);
    if (head) {
      seqOverride = head.seq + 1;
      prevHashOverride = head.hash;
    }
  }
  const event = recordSecurityAuditEvent({
    ...input,
    seqOverride,
    prevHashOverride,
  });
  const persistedPg = isPostgresConfigured() ? await insertSecurityAuditPg(event) : false;
  return { event, persistedPg };
}

function extractClientIp(req: NextRequest): string | null {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    null
  );
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const tenantId = resolveTenantScope(claims);
  const requestedTenant = req.nextUrl.searchParams.get("tenantId")?.trim();
  const isAdmin = hasOpsAdminRole(claims);

  // Strict cross-tenant denial (unless platform_operator explicitly inspecting)
  if (requestedTenant && requestedTenant !== tenantId && !claims.platformOperator) {
    await appendAuditDurable({
      tenantId,
      actorId: claims.actorId,
      category: "tenant_isolation",
      action: "audit.cross_tenant_read_denied",
      outcome: "deny",
      resourceType: "security_audit",
      resourceId: requestedTenant,
      clientIp: extractClientIp(req),
      metadata: { requestedTenant, actorTenant: tenantId },
    });
    return NextResponse.json(
      {
        error: "CROSS_TENANT_FORBIDDEN",
        message: "Cross-tenant security audit access is forbidden.",
      },
      { status: 403 },
    );
  }

  const targetTenant =
    requestedTenant && claims.platformOperator ? requestedTenant : tenantId;
  const rawCategory = req.nextUrl.searchParams.get("category")?.trim();
  const rawOutcome = req.nextUrl.searchParams.get("outcome")?.trim();
  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? "50");

  const category =
    rawCategory && ALLOWED_CATEGORIES.has(rawCategory as SecurityAuditCategory)
      ? (rawCategory as SecurityAuditCategory)
      : undefined;
  const outcome =
    rawOutcome && ALLOWED_OUTCOMES.has(rawOutcome as SecurityAuditOutcome)
      ? (rawOutcome as SecurityAuditOutcome)
      : undefined;

  const pgEvents = isPostgresConfigured()
    ? await listSecurityAuditPg({
        tenantId: targetTenant,
        actorIdFilter: isAdmin ? undefined : claims.actorId,
        category,
        outcome,
        limit: Number.isFinite(rawLimit) ? rawLimit : 50,
      })
    : null;

  const events =
    pgEvents ??
    listSecurityAuditEvents({
      tenantId: targetTenant,
      actorIdFilter: isAdmin ? undefined : claims.actorId,
      category,
      outcome,
      limit: Number.isFinite(rawLimit) ? rawLimit : 50,
    });

  const chainVerification =
    pgEvents !== null
      ? verifySecurityAuditEvents(pgEvents)
      : verifySecurityAuditChain(targetTenant);
  const storageMode = pgEvents !== null ? "postgres-rls" : "memory";

  return NextResponse.json(
    {
      tenantId: targetTenant,
      scope: isAdmin ? "tenant" : "self",
      storageMode,
      events,
      chainVerification,
    },
    { status: 200 },
  );
}

const CLIENT_INGESTIBLE_CATEGORIES = new Set<SecurityAuditCategory>([
  "langgraph",
  "computer_use",
  "data_access",
]);

const CLIENT_RATE_WINDOW_MS = 60_000;
const CLIENT_RATE_MAX = 60;
const clientIngestWindow = new Map<string, { windowStart: number; count: number }>();

function allowClientAuditIngest(key: string): boolean {
  const now = Date.now();
  const entry = clientIngestWindow.get(key);
  if (!entry || now - entry.windowStart >= CLIENT_RATE_WINDOW_MS) {
    clientIngestWindow.set(key, { windowStart: now, count: 1 });
    return true;
  }
  if (entry.count >= CLIENT_RATE_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const body = (await req.json().catch(() => null)) as {
    category?: string;
    action?: string;
    outcome?: string;
    resourceType?: string;
    resourceId?: string;
    metadata?: Record<string, unknown>;
  } | null;

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const category = body.category as SecurityAuditCategory;
  const outcome = (body.outcome ?? "allow") as SecurityAuditOutcome;
  const action = typeof body.action === "string" ? body.action.trim() : "";
  const resourceType = typeof body.resourceType === "string" ? body.resourceType.trim() : "unknown";
  const resourceId = typeof body.resourceId === "string" ? body.resourceId.trim() : "unknown";

  if (!ALLOWED_CATEGORIES.has(category) || !ALLOWED_OUTCOMES.has(outcome) || !action) {
    return NextResponse.json(
      {
        error: "INVALID_AUDIT_EVENT",
        message: "Valid category, outcome, and non-empty action are required.",
      },
      { status: 400 },
    );
  }

  // Always bind strictly to verified JWT tenantId & actorId (never trust client body)
  const tenantId = resolveTenantScope(claims);
  const isAdmin = hasOpsAdminRole(claims);

  // Prevent non-admin users from forging server-authoritative categories (auth/authz/tenant_isolation/admin_ops)
  if (!isAdmin && !CLIENT_INGESTIBLE_CATEGORIES.has(category)) {
    await appendAuditDurable({
      tenantId,
      actorId: claims.actorId,
      category: "authz",
      action: "audit.forged_category_denied",
      outcome: "deny",
      resourceType: "security_audit",
      resourceId: category,
      clientIp: extractClientIp(req),
      metadata: { attemptedCategory: category, attemptedAction: action },
    });
    return NextResponse.json(
      {
        error: "FORBIDDEN_AUDIT_CATEGORY",
        message: `Standard users may not ingest server-authoritative audit category '${category}'.`,
      },
      { status: 403 },
    );
  }

  // Rate limit client-ingested audit writes to prevent log flooding / ring eviction attacks
  if (!allowClientAuditIngest(`${tenantId}::${claims.actorId}`)) {
    return NextResponse.json(
      { error: "RATE_LIMITED", message: "Too many client audit events; retry later." },
      { status: 429 },
    );
  }

  const { event, persistedPg } = await appendAuditDurable({
    tenantId,
    actorId: claims.actorId,
    category,
    action,
    outcome,
    resourceType,
    resourceId,
    clientIp: extractClientIp(req),
    metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
  });

  return NextResponse.json(
    { ok: true, event, storageMode: persistedPg ? "postgres-rls" : "memory" },
    { status: 201 },
  );
}
