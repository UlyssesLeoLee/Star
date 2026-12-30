import "server-only";
import { buildRlsScopeStatements, type ParameterizedSqlStatement } from "./pgSecurityBridge";

export type VectorStorageMode = "postgres_pgvector" | "memory";

export function getVectorStorageMode(): VectorStorageMode {
  return process.env.DATABASE_URL?.trim() ? "postgres_pgvector" : "memory";
}

export function formatPgVectorLiteral(vec: readonly number[]): string {
  const sanitized = vec.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0));
  return `[${sanitized.join(",")}]`;
}

export function buildUpsertWorkItemVectorStatements(params: {
  tenantId: string;
  actorId: string;
  workItemId: string;
  projectId: string;
  workItemKey: string;
  title: string;
  dimension: number;
  embedding: readonly number[];
}): ParameterizedSqlStatement[] {
  const rls = buildRlsScopeStatements({
    tenantId: params.tenantId,
    actorId: params.actorId,
  });
  const base128 = params.embedding.slice(0, 128);
  while (base128.length < 128) base128.push(0);

  return [
    ...rls,
    {
      text: `INSERT INTO work_item_embeddings
        (work_item_id, tenant_id, project_id, work_item_key, title, dimension, embedding, ext_embedding, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8::jsonb, NOW())
        ON CONFLICT (tenant_id, work_item_id) DO UPDATE SET
          project_id = EXCLUDED.project_id,
          work_item_key = EXCLUDED.work_item_key,
          title = EXCLUDED.title,
          dimension = EXCLUDED.dimension,
          embedding = EXCLUDED.embedding,
          ext_embedding = EXCLUDED.ext_embedding,
          updated_at = NOW()`,
      values: [
        params.workItemId,
        params.tenantId,
        params.projectId,
        params.workItemKey,
        params.title,
        params.dimension,
        formatPgVectorLiteral(base128),
        JSON.stringify(params.embedding),
      ],
    },
  ];
}

export function buildPgVectorSimilaritySearchStatements(params: {
  tenantId: string;
  actorId: string;
  queryEmbedding: readonly number[];
  topK?: number;
  projectId?: string;
}): ParameterizedSqlStatement[] {
  const rls = buildRlsScopeStatements({
    tenantId: params.tenantId,
    actorId: params.actorId,
  });
  const base128 = params.queryEmbedding.slice(0, 128);
  while (base128.length < 128) base128.push(0);
  const limit = Math.max(1, Math.min(50, Math.floor(params.topK ?? 5)));

  return [
    ...rls,
    {
      text: `SELECT work_item_id, work_item_key, title, project_id, dimension,
        1 - (embedding <=> $1::vector) AS cosine_similarity
        FROM work_item_embeddings
        WHERE tenant_id = $2
          AND ($3::text IS NULL OR project_id = $3)
        ORDER BY embedding <=> $1::vector ASC
        LIMIT $4`,
      values: [
        formatPgVectorLiteral(base128),
        params.tenantId,
        params.projectId?.trim() || null,
        limit,
      ],
    },
  ];
}
