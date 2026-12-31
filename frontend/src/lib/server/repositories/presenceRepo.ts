// SPDX-License-Identifier: MIT OR Apache-2.0
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

export interface PresenceEntry {
  tenantId: string;
  actorId: string;
  actorLabel: string;
  surface: string;
  resourceId: string;
  status: "viewing" | "editing" | "running_agent";
  updatedAtMs: number;
}

async function ensurePresenceSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("presence", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_presence_heartbeats (
          tenant_id TEXT NOT NULL,
          actor_id TEXT NOT NULL,
          actor_label TEXT NOT NULL,
          surface TEXT NOT NULL,
          resource_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'viewing',
          updated_at_ms BIGINT NOT NULL,
          PRIMARY KEY (tenant_id, actor_id, surface, resource_id)
        )
      `;
      await ensureRlsPolicy(
        sql,
        "star_presence_heartbeats",
        "star_presence_heartbeats_tenant_isolation",
      );
      return true;
    } catch {
      return false;
    }
  });
}

export async function upsertPresencePg(entry: PresenceEntry): Promise<boolean> {
  const sql = getNeonSql();
  if (!sql || !(await ensurePresenceSchema())) return false;
  try {
    await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${entry.tenantId}, true), set_config('app.tenant_id', ${entry.tenantId}, true)`,
      sql`
        INSERT INTO star_presence_heartbeats (
          tenant_id, actor_id, actor_label, surface, resource_id, status, updated_at_ms
        ) VALUES (
          ${entry.tenantId}, ${entry.actorId}, ${entry.actorLabel},
          ${entry.surface}, ${entry.resourceId}, ${entry.status}, ${entry.updatedAtMs}
        )
        ON CONFLICT (tenant_id, actor_id, surface, resource_id) DO UPDATE SET
          actor_label = EXCLUDED.actor_label,
          status = EXCLUDED.status,
          updated_at_ms = EXCLUDED.updated_at_ms
      `,
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function listActivePresencePg(
  tenantId: string,
  surface?: string,
  resourceId?: string,
  ttlMs = 60_000,
): Promise<PresenceEntry[] | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensurePresenceSchema())) return null;
  const cutoff = Date.now() - ttlMs;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        DELETE FROM star_presence_heartbeats
        WHERE tenant_id = ${tenantId} AND updated_at_ms < ${cutoff}
      `,
      sql`
        SELECT tenant_id, actor_id, actor_label, surface, resource_id, status, updated_at_ms
        FROM star_presence_heartbeats
        WHERE tenant_id = ${tenantId}
          AND updated_at_ms >= ${cutoff}
          AND (${surface ?? null}::text IS NULL OR surface = ${surface ?? null})
          AND (${resourceId ?? null}::text IS NULL OR resource_id = ${resourceId ?? null})
        ORDER BY updated_at_ms DESC
        LIMIT 50
      `,
    ]);
    const rows = (tx[2] ?? []) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      tenantId: String(r.tenant_id),
      actorId: String(r.actor_id),
      actorLabel: String(r.actor_label),
      surface: String(r.surface),
      resourceId: String(r.resource_id),
      status: String(r.status) as PresenceEntry["status"],
      updatedAtMs: Number(r.updated_at_ms),
    }));
  } catch {
    return null;
  }
}
