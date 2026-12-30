// SPDX-License-Identifier: MIT OR Apache-2.0
// Dual-Mode PostgreSQL / Neon RLS Persistence Port for Security Audit & Inbox
//
// - Honestly detects whether `DATABASE_URL` is configured (`"postgres" | "memory"`).
// - Builds parameterized, transaction-scoped RLS SQL statements matching:
//     * `db/migrations/2026-12-26-inbox-and-vault.sql`
//     * `db/migrations/2026-12-27-security-audit-chain.sql`
// - Never fabricates database persistence when `DATABASE_URL` is absent.

import type { SecurityAuditEvent } from "@/lib/security/securityAuditLog";

export type SecurityStorageMode = "postgres" | "memory";

export interface ParameterizedSqlStatement {
  text: string;
  values: unknown[];
}

export interface RlsSessionContext {
  tenantId: string;
  actorId: string;
}

const SAFE_SCOPE_RE = /^[a-zA-Z0-9._:@-]{1,128}$/;

export function getSecurityStorageMode(
  env: Record<string, string | undefined> = process.env,
): SecurityStorageMode {
  const raw = env.DATABASE_URL?.trim();
  if (raw && /^postgres(ql)?:\/\//i.test(raw)) {
    return "postgres";
  }
  return "memory";
}

export function assertValidRlsContext(ctx: RlsSessionContext): RlsSessionContext {
  const tenantId = ctx.tenantId.trim();
  const actorId = ctx.actorId.trim();
  if (!SAFE_SCOPE_RE.test(tenantId)) {
    throw new Error("INVALID_RLS_TENANT_ID");
  }
  if (!SAFE_SCOPE_RE.test(actorId)) {
    throw new Error("INVALID_RLS_ACTOR_ID");
  }
  return { tenantId, actorId };
}

/**
 * Generates transaction-local `set_config` statements so Neon/PgBouncer pooled
 * connections enforce strict tenant & actor Row Level Security without leaking state.
 */
export function buildRlsScopeStatements(
  ctx: RlsSessionContext,
): ParameterizedSqlStatement[] {
  const safe = assertValidRlsContext(ctx);
  return [
    {
      text: "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.current_actor_id', $2, true)",
      values: [safe.tenantId, safe.actorId],
    },
  ];
}

/**
 * Generates an append-only INSERT statement for `star_security_audit_log`.
 * Matches the columns & constraints in `db/migrations/2026-12-27-security-audit-chain.sql`.
 */
export function buildInsertSecurityAuditStatement(
  event: SecurityAuditEvent,
): ParameterizedSqlStatement {
  assertValidRlsContext({ tenantId: event.tenantId, actorId: event.actorId });
  return {
    text: `INSERT INTO star_security_audit_log (
  event_id, tenant_id, actor_id, category, action, outcome,
  resource_type, resource_id, ip_hash, metadata_json,
  occurred_at, prev_hash, event_hash
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::timestamptz, $12, $13)
ON CONFLICT (event_id) DO NOTHING`,
    values: [
      event.eventId,
      event.tenantId,
      event.actorId,
      event.category,
      event.action,
      event.outcome,
      event.resourceType,
      event.resourceId,
      event.ipHash ?? null,
      JSON.stringify(event.metadata ?? {}),
      event.occurredAt,
      event.prevHash,
      event.hash,
    ],
  };
}

/**
 * Generates a tenant-scoped SELECT statement for reading audit chain entries.
 */
export function buildQuerySecurityAuditStatement(params: {
  tenantId: string;
  actorIdFilter?: string;
  limit?: number;
}): ParameterizedSqlStatement {
  const safeTenant = params.tenantId.trim();
  if (!SAFE_SCOPE_RE.test(safeTenant)) {
    throw new Error("INVALID_RLS_TENANT_ID");
  }
  const limit = Math.max(1, Math.min(200, Math.floor(params.limit ?? 50)));
  if (params.actorIdFilter) {
    const safeActor = params.actorIdFilter.trim();
    if (!SAFE_SCOPE_RE.test(safeActor)) {
      throw new Error("INVALID_RLS_ACTOR_ID");
    }
    return {
      text: `SELECT event_id, tenant_id, actor_id, category, action, outcome,
       resource_type, resource_id, ip_hash, metadata_json,
       occurred_at, prev_hash, event_hash
FROM star_security_audit_log
WHERE tenant_id = $1 AND actor_id = $2
ORDER BY seq DESC
LIMIT $3`,
      values: [safeTenant, safeActor, limit],
    };
  }
  return {
    text: `SELECT event_id, tenant_id, actor_id, category, action, outcome,
       resource_type, resource_id, ip_hash, metadata_json,
       occurred_at, prev_hash, event_hash
FROM star_security_audit_log
WHERE tenant_id = $1
ORDER BY seq DESC
LIMIT $2`,
    values: [safeTenant, limit],
  };
}
