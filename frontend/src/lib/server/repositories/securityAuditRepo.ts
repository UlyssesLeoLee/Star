// SPDX-License-Identifier: MIT OR Apache-2.0
import type {
  SecurityAuditCategory,
  SecurityAuditEvent,
  SecurityAuditOutcome,
} from "@/lib/security/securityAuditLog";
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

async function ensureSecurityAuditSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("security_audit", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_app_security_audit_log (
          event_id TEXT PRIMARY KEY,
          seq INT NOT NULL DEFAULT 1,
          tenant_id TEXT NOT NULL,
          actor_id TEXT NOT NULL,
          category TEXT NOT NULL,
          action TEXT NOT NULL,
          outcome TEXT NOT NULL,
          resource_type TEXT NOT NULL,
          resource_id TEXT NOT NULL,
          ip_hash TEXT,
          metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          occurred_at TIMESTAMPTZ NOT NULL,
          prev_hash TEXT NOT NULL,
          event_hash TEXT NOT NULL
        )
      `;
      await ensureRlsPolicy(
        sql,
        "star_app_security_audit_log",
        "star_app_security_audit_tenant_isolation",
      );
      return true;
    } catch {
      return false;
    }
  });
}

export async function getSecurityAuditHeadPg(
  tenantId: string,
): Promise<{ seq: number; hash: string } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureSecurityAuditSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        SELECT seq, event_hash
        FROM star_app_security_audit_log
        WHERE tenant_id = ${tenantId}
        ORDER BY seq DESC, occurred_at DESC
        LIMIT 1
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ seq?: number | string; event_hash?: string }>;
    if (!rows[0] || !rows[0].event_hash) return null;
    return { seq: Number(rows[0].seq ?? 0), hash: String(rows[0].event_hash) };
  } catch {
    return null;
  }
}

export async function insertSecurityAuditPg(event: SecurityAuditEvent): Promise<boolean> {
  const sql = getNeonSql();
  if (!sql || !(await ensureSecurityAuditSchema())) return false;
  try {
    const metadataJson = JSON.stringify(event.metadata ?? {});
    await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${event.tenantId}, true), set_config('app.tenant_id', ${event.tenantId}, true)`,
      sql`
        INSERT INTO star_app_security_audit_log (
          event_id, seq, tenant_id, actor_id, category, action, outcome,
          resource_type, resource_id, ip_hash, metadata_json,
          occurred_at, prev_hash, event_hash
        ) VALUES (
          ${event.eventId}, ${event.seq}, ${event.tenantId}, ${event.actorId}, ${event.category},
          ${event.action}, ${event.outcome}, ${event.resourceType}, ${event.resourceId},
          ${event.ipHash ?? null}, ${metadataJson}::jsonb,
          ${event.occurredAt}::timestamptz, ${event.prevHash}, ${event.hash}
        )
        ON CONFLICT (event_id) DO NOTHING
      `,
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function listSecurityAuditPg(params: {
  tenantId: string;
  actorIdFilter?: string;
  category?: SecurityAuditCategory;
  outcome?: SecurityAuditOutcome;
  limit: number;
}): Promise<SecurityAuditEvent[] | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureSecurityAuditSchema())) return null;
  const lim = Math.max(1, Math.min(200, Math.floor(params.limit)));
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        SELECT event_id, seq, tenant_id, actor_id, category, action, outcome,
               resource_type, resource_id, ip_hash, metadata_json,
               occurred_at, prev_hash, event_hash
        FROM star_app_security_audit_log
        WHERE tenant_id = ${params.tenantId}
          AND (${params.actorIdFilter ?? null}::text IS NULL OR actor_id = ${params.actorIdFilter ?? null})
          AND (${params.category ?? null}::text IS NULL OR category = ${params.category ?? null})
          AND (${params.outcome ?? null}::text IS NULL OR outcome = ${params.outcome ?? null})
        ORDER BY seq DESC, occurred_at DESC
        LIMIT ${lim}
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<Record<string, unknown>>;
    return rows.map((r, idx) => ({
      seq: typeof r.seq === "number" ? r.seq : Number(r.seq ?? idx + 1),
      eventId: String(r.event_id),
      tenantId: String(r.tenant_id),
      actorId: String(r.actor_id),
      category: String(r.category) as SecurityAuditCategory,
      action: String(r.action),
      outcome: String(r.outcome) as SecurityAuditOutcome,
      resourceType: String(r.resource_type),
      resourceId: String(r.resource_id),
      ...(r.ip_hash ? { ipHash: String(r.ip_hash) } : {}),
      metadata:
        r.metadata_json && typeof r.metadata_json === "object"
          ? (r.metadata_json as Record<string, unknown>)
          : {},
      occurredAt:
        r.occurred_at instanceof Date
          ? r.occurred_at.toISOString()
          : String(r.occurred_at),
      prevHash: String(r.prev_hash),
      hash: String(r.event_hash),
    }));
  } catch {
    return null;
  }
}
