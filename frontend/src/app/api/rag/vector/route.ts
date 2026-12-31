import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import {
  buildPgVectorSimilaritySearchStatements,
  buildUpsertWorkItemVectorStatements,
} from "@/lib/server/pgVectorBridge";
import {
  cosineSimilarityVector,
  countVectorsPg,
  isPgVectorHnswActive,
  isPostgresConfigured,
  searchVectorsPg,
  upsertVectorPg,
} from "@/lib/security/neonDomainStores";

export const dynamic = "force-dynamic";

interface InMemoryVectorItem {
  workItemId: string;
  tenantId: string;
  projectId: string;
  workItemKey: string;
  title: string;
  dimension: number;
  embedding: number[];
  updatedAt: string;
}

const memoryVectorIndex = new Map<string, InMemoryVectorItem>();
const MAX_MEMORY_VECTORS = 2000;
const MAX_VECTOR_DIMENSION = 4096;

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);
  const pgCount = isPostgresConfigured() ? await countVectorsPg(tenantId) : null;
  const items = Array.from(memoryVectorIndex.values()).filter(
    (v) => v.tenantId === tenantId,
  );
  return NextResponse.json({
    storageMode: pgCount !== null ? "postgres-rls" : "memory",
    engine:
      pgCount !== null
        ? isPgVectorHnswActive()
          ? "pgvector_hnsw"
          : "postgres_jsonb_cosine"
        : "memory_cosine",
    indexedCount: pgCount !== null ? pgCount : items.length,
    supportedDimensions: [64, 128, 256, 512, 1536],
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "INVALID_VECTOR_REQUEST" }, { status: 400 });
  }

  if (body.action === "upsert_work_item") {
    const workItemId = typeof body.workItemId === "string" ? body.workItemId.trim() : "";
    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
    const workItemKey = typeof body.workItemKey === "string" ? body.workItemKey.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const embedding = Array.isArray(body.embedding)
      ? body.embedding.filter((x): x is number => typeof x === "number" && Number.isFinite(x))
      : [];
    const dimension = typeof body.dimension === "number" ? body.dimension : embedding.length;

    if (!workItemId || embedding.length < 16 || embedding.length > MAX_VECTOR_DIMENSION) {
      return NextResponse.json({ error: "INVALID_EMBEDDING" }, { status: 400 });
    }

    const statements = buildUpsertWorkItemVectorStatements({
      tenantId,
      actorId: claims.actorId,
      workItemId,
      projectId,
      workItemKey,
      title,
      dimension,
      embedding,
    });

    const key = `${tenantId}::${workItemId}`;
    if (!memoryVectorIndex.has(key) && memoryVectorIndex.size >= MAX_MEMORY_VECTORS) {
      const oldest = memoryVectorIndex.keys().next().value;
      if (oldest !== undefined) memoryVectorIndex.delete(oldest);
    }
    memoryVectorIndex.set(key, {
      workItemId,
      tenantId,
      projectId,
      workItemKey,
      title,
      dimension,
      embedding,
      updatedAt: new Date().toISOString(),
    });

    const pgSaved = isPostgresConfigured()
      ? await upsertVectorPg({
          tenantId,
          workItemId,
          projectId,
          workItemKey,
          title,
          dimension,
          embedding,
        })
      : false;

    return NextResponse.json({
      ok: true,
      storageMode: pgSaved ? "postgres-rls" : "memory",
      engine: pgSaved
        ? isPgVectorHnswActive()
          ? "pgvector_hnsw"
          : "postgres_jsonb_cosine"
        : "memory_cosine",
      pgvectorSqlStatements: statements.length,
    });
  }

  if (body.action === "search_similar") {
    const queryEmbedding = Array.isArray(body.queryEmbedding)
      ? body.queryEmbedding.filter((x): x is number => typeof x === "number" && Number.isFinite(x))
      : [];
    const topK = typeof body.topK === "number" ? Math.max(1, Math.min(50, body.topK)) : 5;
    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : undefined;

    if (queryEmbedding.length < 16 || queryEmbedding.length > MAX_VECTOR_DIMENSION) {
      return NextResponse.json({ error: "INVALID_QUERY_EMBEDDING" }, { status: 400 });
    }

    const statements = buildPgVectorSimilaritySearchStatements({
      tenantId,
      actorId: claims.actorId,
      queryEmbedding,
      topK,
      projectId,
    });

    const pgMatches = isPostgresConfigured()
      ? await searchVectorsPg({
          tenantId,
          queryEmbedding,
          topK,
          projectId,
        })
      : null;

    const matches =
      pgMatches ??
      Array.from(memoryVectorIndex.values())
        .filter(
          (v) =>
            v.tenantId === tenantId &&
            v.embedding.length === queryEmbedding.length &&
            (!projectId || v.projectId === projectId),
        )
        .map((v) => ({
          workItemId: v.workItemId,
          workItemKey: v.workItemKey,
          title: v.title,
          dimension: v.dimension,
          similarity: Number(cosineSimilarityVector(queryEmbedding, v.embedding).toFixed(4)),
        }))
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, topK);

    return NextResponse.json({
      ok: true,
      storageMode: pgMatches !== null ? "postgres-rls" : "memory",
      engine:
        pgMatches !== null
          ? isPgVectorHnswActive()
            ? "pgvector_hnsw"
            : "postgres_jsonb_cosine"
          : "memory_cosine",
      pgvectorSqlStatements: statements.length,
      matches,
    });
  }

  return NextResponse.json({ error: "UNKNOWN_VECTOR_ACTION" }, { status: 400 });
}
