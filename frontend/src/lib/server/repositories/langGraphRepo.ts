// SPDX-License-Identifier: MIT OR Apache-2.0
import type { LangGraphPersistedRecord } from "@/lib/langgraph/langGraphSync";
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

async function ensureLangGraphSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("langgraph_records", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_langgraph_records (
          tenant_id TEXT NOT NULL,
          worktree_id TEXT NOT NULL,
          version INT NOT NULL DEFAULT 1,
          record_json JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (tenant_id, worktree_id)
        )
      `;
      await ensureRlsPolicy(
        sql,
        "star_langgraph_records",
        "star_langgraph_records_tenant_isolation",
      );
      return true;
    } catch {
      return false;
    }
  });
}

export async function getLangGraphRecordPg(
  tenantId: string,
  worktreeId: string,
): Promise<LangGraphPersistedRecord | null | undefined> {
  const sql = getNeonSql();
  if (!sql || !(await ensureLangGraphSchema())) return undefined;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        SELECT record_json
        FROM star_langgraph_records
        WHERE tenant_id = ${tenantId} AND worktree_id = ${worktreeId}
        LIMIT 1
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ record_json?: LangGraphPersistedRecord }>;
    return rows[0]?.record_json ?? null;
  } catch {
    return undefined;
  }
}

export async function putLangGraphRecordPg(params: {
  tenantId: string;
  worktreeId: string;
  baseVersion: number;
  forceOverwrite: boolean;
  record: Omit<LangGraphPersistedRecord, "version" | "updatedAt">;
}): Promise<
  | { ok: true; record: LangGraphPersistedRecord }
  | { ok: false; conflict: LangGraphPersistedRecord }
  | null
> {
  const sql = getNeonSql();
  if (!sql || !(await ensureLangGraphSchema())) return null;
  const nowIso = new Date().toISOString();
  const initialVersion = params.baseVersion + 1;
  const basePayloadJson = JSON.stringify({
    ...params.record,
    version: initialVersion,
    updatedAt: nowIso,
  });

  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        INSERT INTO star_langgraph_records (tenant_id, worktree_id, version, record_json, updated_at)
        VALUES (${params.tenantId}, ${params.worktreeId}, ${initialVersion}, ${basePayloadJson}::jsonb, now())
        ON CONFLICT (tenant_id, worktree_id) DO UPDATE
        SET
          version = star_langgraph_records.version + 1,
          record_json = jsonb_set(
            jsonb_set(${basePayloadJson}::jsonb, '{version}', to_jsonb(star_langgraph_records.version + 1)),
            '{updatedAt}',
            to_jsonb(${nowIso}::text)
          ),
          updated_at = now()
        WHERE ${params.forceOverwrite} OR star_langgraph_records.version <= ${params.baseVersion}
        RETURNING record_json
      `,
      sql`
        SELECT record_json
        FROM star_langgraph_records
        WHERE tenant_id = ${params.tenantId} AND worktree_id = ${params.worktreeId}
        LIMIT 1
      `,
    ]);

    const updatedRows = (tx[1] ?? []) as Array<{ record_json?: LangGraphPersistedRecord }>;
    if (updatedRows[0]?.record_json) {
      return { ok: true, record: updatedRows[0].record_json };
    }
    const existingRows = (tx[2] ?? []) as Array<{ record_json?: LangGraphPersistedRecord }>;
    if (existingRows[0]?.record_json) {
      return { ok: false, conflict: existingRows[0].record_json };
    }
    return null;
  } catch {
    return null;
  }
}
