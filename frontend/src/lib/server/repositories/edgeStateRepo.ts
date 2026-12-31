// SPDX-License-Identifier: MIT OR Apache-2.0
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

async function ensureEdgeStateSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("edge_state", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_edge_state_rls (
          tenant_id TEXT NOT NULL,
          namespace TEXT NOT NULL,
          payload_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (tenant_id, namespace)
        )
      `;
      await ensureRlsPolicy(sql, "star_edge_state_rls", "star_edge_state_rls_tenant_isolation");
      return true;
    } catch {
      return false;
    }
  });
}

export async function loadEdgeStatePg<T>(
  namespace: string,
  tenantId = "__global__",
): Promise<T[] | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureEdgeStateSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        SELECT payload_json
        FROM star_edge_state_rls
        WHERE tenant_id = ${tenantId} AND namespace = ${namespace}
        LIMIT 1
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ payload_json?: unknown }>;
    if (!rows[0]) return [];
    const payload = rows[0].payload_json;
    return Array.isArray(payload) ? (payload as T[]) : [];
  } catch {
    return null;
  }
}

export async function saveEdgeStatePg<T>(
  namespace: string,
  items: readonly T[],
  tenantId = "__global__",
): Promise<boolean> {
  const sql = getNeonSql();
  if (!sql || !(await ensureEdgeStateSchema())) return false;
  try {
    const json = JSON.stringify(items);
    await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        INSERT INTO star_edge_state_rls (tenant_id, namespace, payload_json, updated_at)
        VALUES (${tenantId}, ${namespace}, ${json}::jsonb, now())
        ON CONFLICT (tenant_id, namespace) DO UPDATE
        SET payload_json = EXCLUDED.payload_json, updated_at = now()
      `,
    ]);
    return true;
  } catch {
    return false;
  }
}
