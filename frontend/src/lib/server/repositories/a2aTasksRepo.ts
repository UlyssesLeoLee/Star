// SPDX-License-Identifier: MIT OR Apache-2.0
import type { A2aTaskRecord } from "@/lib/a2a/a2aProtocol";
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

async function ensureA2aSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("a2a_tasks", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_a2a_tasks (
          tenant_id TEXT NOT NULL,
          task_id TEXT NOT NULL,
          record_json JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (tenant_id, task_id)
        )
      `;
      await ensureRlsPolicy(sql, "star_a2a_tasks", "star_a2a_tasks_tenant_isolation");
      return true;
    } catch {
      return false;
    }
  });
}

export async function upsertA2aTaskPg(record: A2aTaskRecord): Promise<boolean> {
  const sql = getNeonSql();
  if (!sql || !(await ensureA2aSchema())) return false;
  try {
    const json = JSON.stringify(record);
    await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${record.tenantId}, true), set_config('app.tenant_id', ${record.tenantId}, true)`,
      sql`
        INSERT INTO star_a2a_tasks (tenant_id, task_id, record_json, updated_at)
        VALUES (${record.tenantId}, ${record.id}, ${json}::jsonb, now())
        ON CONFLICT (tenant_id, task_id) DO UPDATE
        SET record_json = EXCLUDED.record_json, updated_at = now()
      `,
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function listA2aTasksPg(
  tenantId: string,
  taskId?: string,
): Promise<A2aTaskRecord[] | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureA2aSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        SELECT record_json
        FROM star_a2a_tasks
        WHERE tenant_id = ${tenantId}
          AND (${taskId ?? null}::text IS NULL OR task_id = ${taskId ?? null})
        ORDER BY updated_at DESC
        LIMIT 100
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ record_json: A2aTaskRecord }>;
    return rows.map((r) => r.record_json);
  } catch {
    return null;
  }
}
