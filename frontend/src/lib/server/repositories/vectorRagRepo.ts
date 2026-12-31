// SPDX-License-Identifier: MIT OR Apache-2.0
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

let pgvectorHnswEnabled = false;

function toPgVector128Literal(vec: readonly number[]): string {
  const arr = new Array<number>(128);
  for (let i = 0; i < 128; i += 1) {
    const v = vec[i];
    arr[i] = typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(6)) : 0;
  }
  return `[${arr.join(",")}]`;
}

export function isPgVectorHnswActive(): boolean {
  return pgvectorHnswEnabled;
}

async function ensureVectorSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("vector_embeddings", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      // Attempt to enable native Neon pgvector + HNSW index; fall back cleanly to JSONB if unavailable
      try {
        await sql`CREATE EXTENSION IF NOT EXISTS vector`;
        pgvectorHnswEnabled = true;
      } catch {
        pgvectorHnswEnabled = false;
      }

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

      if (pgvectorHnswEnabled) {
        try {
          await sql`ALTER TABLE star_vector_embeddings ADD COLUMN IF NOT EXISTS embedding_vec vector(128)`;
          await sql`
            CREATE INDEX IF NOT EXISTS idx_star_vector_embeddings_hnsw
            ON star_vector_embeddings USING hnsw (embedding_vec vector_cosine_ops)
          `;
        } catch {
          pgvectorHnswEnabled = false;
        }
      }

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
    if (pgvectorHnswEnabled) {
      const vecLit = toPgVector128Literal(params.embedding);
      await sql.transaction([
        sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
        sql`
          INSERT INTO star_vector_embeddings (
            tenant_id, work_item_id, project_id, work_item_key, title,
            dimension, embedding_json, embedding_vec, updated_at
          ) VALUES (
            ${params.tenantId}, ${params.workItemId}, ${params.projectId},
            ${params.workItemKey}, ${params.title}, ${params.dimension},
            ${embJson}::jsonb, ${vecLit}::vector, now()
          )
          ON CONFLICT (tenant_id, work_item_id) DO UPDATE SET
            project_id = EXCLUDED.project_id,
            work_item_key = EXCLUDED.work_item_key,
            title = EXCLUDED.title,
            dimension = EXCLUDED.dimension,
            embedding_json = EXCLUDED.embedding_json,
            embedding_vec = EXCLUDED.embedding_vec,
            updated_at = now()
        `,
      ]);
      return true;
    }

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
    // O(log N) native HNSW approximate nearest neighbor query when pgvector is active
    if (pgvectorHnswEnabled && params.queryEmbedding.length === 128) {
      const vecLit = toPgVector128Literal(params.queryEmbedding);
      const tx = await sql.transaction([
        sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
        sql`
          SELECT work_item_id, work_item_key, title, dimension,
                 1 - (embedding_vec <=> ${vecLit}::vector) AS similarity
          FROM star_vector_embeddings
          WHERE tenant_id = ${params.tenantId}
            AND embedding_vec IS NOT NULL
            AND (${params.projectId ?? null}::text IS NULL OR project_id = ${params.projectId ?? null})
          ORDER BY embedding_vec <=> ${vecLit}::vector ASC
          LIMIT ${params.topK}
        `,
      ]);
      const rows = (tx[1] ?? []) as Array<{
        work_item_id: string;
        work_item_key: string;
        title: string;
        dimension: number;
        similarity: number | string;
      }>;
      return rows.map((r) => ({
        workItemId: r.work_item_id,
        workItemKey: r.work_item_key,
        title: r.title,
        dimension: Number(r.dimension),
        similarity: Number(Number(r.similarity ?? 0).toFixed(4)),
      }));
    }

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
