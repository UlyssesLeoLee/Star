// SPDX-License-Identifier: MIT OR Apache-2.0
import { getNeonSql, isPostgresConfigured } from "./neonPostgresClient";
import type {
  SecurityAuditCategory,
  SecurityAuditEvent,
  SecurityAuditOutcome,
} from "./securityAuditLog";
import type { A2aTaskRecord } from "@/lib/a2a/a2aProtocol";
import type { LangGraphPersistedRecord } from "@/lib/langgraph/langGraphSync";
import type { InboxFilter, InboxItem, InboxItemType } from "@/app/api/inbox/_store";

/**
 * Production Neon PostgreSQL Serverless domain persistence layer with FORCE ROW LEVEL SECURITY.
 *
 * Sets both `app.current_tenant_id` (canonical repo migration GUC) and `app.tenant_id`
 * (plus `app.current_actor_id` where actor-level RLS applies) inside every transaction.
 */

const SAFE_PG_IDENT_RE = /^[a-z_][a-z0-9_]{1,62}$/;
const bootstrappedTables = new Set<string>();
const bootstrapInFlight = new Map<string, Promise<boolean>>();

export { isPostgresConfigured };

async function runSchemaBootstrapOnce(
  key: string,
  fn: () => Promise<boolean>,
): Promise<boolean> {
  if (bootstrappedTables.has(key)) return true;
  const existing = bootstrapInFlight.get(key);
  if (existing) return existing;
  const promise = fn()
    .then((ok) => {
      if (ok) bootstrappedTables.add(key);
      return ok;
    })
    .finally(() => {
      bootstrapInFlight.delete(key);
    });
  bootstrapInFlight.set(key, promise);
  return promise;
}

async function ensureRlsPolicy(
  sql: NonNullable<ReturnType<typeof getNeonSql>>,
  tableName: string,
  policyName: string,
  actorColumn?: string,
): Promise<void> {
  if (!SAFE_PG_IDENT_RE.test(tableName) || !SAFE_PG_IDENT_RE.test(policyName)) {
    throw new Error("INVALID_RLS_IDENTIFIER");
  }
  if (actorColumn && !SAFE_PG_IDENT_RE.test(actorColumn)) {
    throw new Error("INVALID_RLS_ACTOR_COLUMN");
  }
  const predicate = actorColumn
    ? `tenant_id = current_setting('app.current_tenant_id', true) AND ${actorColumn} = current_setting('app.current_actor_id', true)`
    : `tenant_id = current_setting('app.current_tenant_id', true)`;

  await sql.query(`ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY`);
  await sql.query(`ALTER TABLE ${tableName} FORCE ROW LEVEL SECURITY`);
  await sql.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = '${tableName}'
          AND policyname = '${policyName}'
      ) THEN
        CREATE POLICY ${policyName}
          ON ${tableName}
          USING (${predicate})
          WITH CHECK (${predicate});
      END IF;
    END $$
  `);
}

// ---------------------------------------------------------------------------
// 1. EdgeStateStore collections (tenant-scoped when scopeTenantId supplied)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// 2. Security Audit Log (FORCE RLS, dedicated table avoiding legacy UUID/BIGSERIAL conflict)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// 3. Vector RAG Embeddings (FORCE RLS)
// ---------------------------------------------------------------------------
async function ensureVectorSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("vector_embeddings", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_vector_embeddings (
          tenant_id TEXT NOT NULL,
          work_item_id TEXT NOT NULL,
          project_id TEXT NOT NULL DEFAULT '',
          work_item_key TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL DEFAULT '',
          dimension INT NOT NULL,
          embedding_json JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (tenant_id, work_item_id)
        )
      `;
      await ensureRlsPolicy(
        sql,
        "star_vector_embeddings",
        "star_vector_embeddings_tenant_isolation",
      );
      return true;
    } catch {
      return false;
    }
  });
}

export async function countVectorsPg(tenantId: string): Promise<number | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureVectorSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`SELECT COUNT(*)::int AS cnt FROM star_vector_embeddings WHERE tenant_id = ${tenantId}`,
    ]);
    const rows = tx[1] as Array<{ cnt?: number }>;
    return Number(rows?.[0]?.cnt ?? 0);
  } catch {
    return null;
  }
}

export async function upsertVectorPg(params: {
  tenantId: string;
  workItemId: string;
  projectId: string;
  workItemKey: string;
  title: string;
  dimension: number;
  embedding: readonly number[];
}): Promise<boolean> {
  const sql = getNeonSql();
  if (!sql || !(await ensureVectorSchema())) return false;
  try {
    const embJson = JSON.stringify(params.embedding);
    await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        INSERT INTO star_vector_embeddings (
          tenant_id, work_item_id, project_id, work_item_key, title,
          dimension, embedding_json, updated_at
        ) VALUES (
          ${params.tenantId}, ${params.workItemId}, ${params.projectId},
          ${params.workItemKey}, ${params.title}, ${params.dimension},
          ${embJson}::jsonb, now()
        )
        ON CONFLICT (tenant_id, work_item_id) DO UPDATE SET
          project_id = EXCLUDED.project_id,
          work_item_key = EXCLUDED.work_item_key,
          title = EXCLUDED.title,
          dimension = EXCLUDED.dimension,
          embedding_json = EXCLUDED.embedding_json,
          updated_at = now()
      `,
    ]);
    return true;
  } catch {
    return false;
  }
}

export function cosineSimilarityVector(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export async function searchVectorsPg(params: {
  tenantId: string;
  queryEmbedding: readonly number[];
  topK: number;
  projectId?: string;
}): Promise<
  Array<{
    workItemId: string;
    workItemKey: string;
    title: string;
    dimension: number;
    similarity: number;
  }> | null
> {
  const sql = getNeonSql();
  if (!sql || !(await ensureVectorSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        SELECT work_item_id, work_item_key, title, dimension, embedding_json
        FROM star_vector_embeddings
        WHERE tenant_id = ${params.tenantId}
          AND dimension = ${params.queryEmbedding.length}
          AND (${params.projectId ?? null}::text IS NULL OR project_id = ${params.projectId ?? null})
        ORDER BY updated_at DESC
        LIMIT 500
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{
      work_item_id: string;
      work_item_key: string;
      title: string;
      dimension: number;
      embedding_json: unknown;
    }>;
    return rows
      .map((r) => {
        const emb = Array.isArray(r.embedding_json)
          ? (r.embedding_json as number[])
          : [];
        return {
          workItemId: r.work_item_id,
          workItemKey: r.work_item_key,
          title: r.title,
          dimension: Number(r.dimension),
          similarity: Number(cosineSimilarityVector(params.queryEmbedding, emb).toFixed(4)),
        };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, params.topK);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 4. A2A Tasks (FORCE RLS)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// 5. LangGraph CAS Records (FORCE RLS, Single-Transaction Atomic CAS)
// ---------------------------------------------------------------------------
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
    // Atomic single-transaction SQL CAS: avoids TOCTOU race across concurrent Serverless instances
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

// ---------------------------------------------------------------------------
// 6. Actor Inbox (FORCE RLS on BOTH tenant_id AND actor_id)
// ---------------------------------------------------------------------------
async function ensureInboxSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("inbox_items", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_app_inbox_items (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          actor_id TEXT NOT NULL,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL DEFAULT '',
          source TEXT,
          read BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          created_at_ms BIGINT NOT NULL
        )
      `;
      await ensureRlsPolicy(
        sql,
        "star_app_inbox_items",
        "star_app_inbox_tenant_actor_isolation",
        "actor_id",
      );
      return true;
    } catch {
      return false;
    }
  });
}

function mapInboxRow(r: Record<string, unknown>): InboxItem {
  return {
    id: String(r.id),
    actorId: String(r.actor_id),
    type: String(r.type) as InboxItemType,
    title: String(r.title),
    body: String(r.body),
    ...(r.source ? { source: String(r.source) } : {}),
    read: Boolean(r.read),
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    createdAtMs: Number(r.created_at_ms),
  };
}

export async function listInboxItemsPg(
  tenantId: string,
  actorId: string,
  filter: InboxFilter,
  limit: number,
): Promise<{
  items: InboxItem[];
  total: number;
  unreadCount: number;
  filter: InboxFilter;
  limit: number;
} | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const typeFilter = filter === "mentions" ? "mention" : filter === "audit" ? "audit" : null;
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        SELECT id, actor_id, type, title, body, source, read, created_at, created_at_ms
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId}
          AND actor_id = ${actorId}
          AND (${typeFilter}::text IS NULL OR type = ${typeFilter})
        ORDER BY created_at_ms DESC
        LIMIT ${limit}
      `,
      sql`
        SELECT
          COUNT(*) FILTER (WHERE ${typeFilter}::text IS NULL OR type = ${typeFilter})::int AS total,
          COUNT(*) FILTER (WHERE read = false)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId}
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<Record<string, unknown>>;
    const counts = (tx[2] as Array<{ total?: number; unread?: number }>)?.[0];
    const items = rows.map(mapInboxRow);
    return {
      items,
      total: Number(counts?.total ?? items.length),
      unreadCount: Number(counts?.unread ?? 0),
      filter,
      limit,
    };
  } catch {
    return null;
  }
}

export async function createInboxItemPg(
  tenantId: string,
  item: InboxItem,
): Promise<{ item: InboxItem; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${item.actorId}, true)`,
      sql`
        INSERT INTO star_app_inbox_items (
          id, tenant_id, actor_id, type, title, body, source, read, created_at, created_at_ms
        ) VALUES (
          ${item.id}, ${tenantId}, ${item.actorId}, ${item.type}, ${item.title},
          ${item.body}, ${item.source ?? null}, ${item.read},
          ${item.createdAt}::timestamptz, ${item.createdAtMs}
        )
      `,
      sql`
        SELECT COUNT(*)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${item.actorId} AND read = false
      `,
    ]);
    const unread = Number((tx[2] as Array<{ unread?: number }>)?.[0]?.unread ?? 1);
    return { item, unreadCount: unread };
  } catch {
    return null;
  }
}

export async function updateInboxItemReadPg(
  tenantId: string,
  actorId: string,
  itemId: string,
  read: boolean,
): Promise<{ found: boolean; item?: InboxItem; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        UPDATE star_app_inbox_items
        SET read = ${read}
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND id = ${itemId}
        RETURNING id, actor_id, type, title, body, source, read, created_at, created_at_ms
      `,
      sql`
        SELECT COUNT(*)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND read = false
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<Record<string, unknown>>;
    const unread = Number((tx[2] as Array<{ unread?: number }>)?.[0]?.unread ?? 0);
    if (!rows[0]) return { found: false, unreadCount: unread };
    return {
      found: true,
      item: mapInboxRow(rows[0]),
      unreadCount: unread,
    };
  } catch {
    return null;
  }
}

export async function markAllInboxReadPg(
  tenantId: string,
  actorId: string,
): Promise<{ updatedCount: number; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        UPDATE star_app_inbox_items
        SET read = true
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND read = false
        RETURNING id
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ id: string }>;
    return { updatedCount: rows.length, unreadCount: 0 };
  } catch {
    return null;
  }
}

export async function deleteInboxItemPg(
  tenantId: string,
  actorId: string,
  itemId: string,
): Promise<{ found: boolean; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        DELETE FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND id = ${itemId}
        RETURNING id
      `,
      sql`
        SELECT COUNT(*)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND read = false
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ id: string }>;
    const unread = Number((tx[2] as Array<{ unread?: number }>)?.[0]?.unread ?? 0);
    return { found: rows.length > 0, unreadCount: unread };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 7. Live Presence Heartbeats (FORCE RLS)
// ---------------------------------------------------------------------------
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
