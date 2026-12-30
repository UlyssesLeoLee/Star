import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  buildWorkItemLangGraph,
  executeStarLangGraph,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import { filterWorkItemsByStarQl } from "./starQl";
import {
  computeTextEmbedding,
  cosineSimilarity,
  retrieveRagContextForWorkItem,
  searchSimilarWorkItems,
  useVectorRagStore,
} from "./vectorRagEngine";
import { POST as vectorPost, GET as vectorGet } from "@/app/api/rag/vector/route";
import { useStore } from "@/lib/store";
import type { WorkItem } from "@/types/ids";

function makeWorkItem(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: "wi-rag-1",
    tenant_id: "ten-1",
    project_id: "prj-1",
    key: "STAR-501",
    title: "Implement OAuth JWT signature verification middleware",
    description: "Verify HMAC-SHA256 tokens and enforce tenant isolation",
    kind: "task",
    status: "in_progress",
    priority: "high",
    reporter_id: "usr-1",
    branch_name: "feat/oauth-jwt",
    created_at: "2026-12-27T00:00:00Z",
    updated_at: "2026-12-27T00:00:00Z",
    labels: ["security", "auth"],
    ...overrides,
  };
}

describe("Extensible Vector Search & RAG Code Reuse + LangGraph Integration", () => {
  beforeEach(() => {
    useVectorRagStore.setState({ dimension: 128, assets: [] });
  });

  it("produces L2-normalized unit vectors across extensible dimensions (64, 128, 256, 512)", () => {
    for (const dim of [64, 128, 256, 512] as const) {
      const vec = computeTextEmbedding("OAuth JWT HMAC verification", dim);
      expect(vec).toHaveLength(dim);
      const norm = Math.sqrt(vec.reduce((acc, x) => acc + x * x, 0));
      expect(norm).toBeCloseTo(1, 3);
    }

    const vAuth1 = computeTextEmbedding("OAuth JWT signature verification", 256);
    const vAuth2 = computeTextEmbedding("OAuth token JWT verify", 256);
    const vCss = computeTextEmbedding("Tailwind button border radius css", 256);
    expect(cosineSimilarity(vAuth1, vAuth2)).toBeGreaterThan(cosineSimilarity(vAuth1, vCss));
  });

  it("supports semantic vector search (~query) in STAR-QL and code asset reuse tracking", () => {
    const wiAuth = makeWorkItem();
    const wiUi = makeWorkItem({
      id: "wi-rag-2",
      key: "STAR-502",
      title: "Adjust kanban card CSS padding and dark theme colors",
      description: "Improve contrast on mobile viewport",
      branch_name: "feat/ui-theme",
      labels: ["ui"],
    });

    const matches = searchSimilarWorkItems("OAuth JWT token verify", [wiUi, wiAuth], { topK: 2 });
    expect(matches[0]?.item.id).toBe("wi-rag-1");

    const starQlSemantic = filterWorkItemsByStarQl([wiUi, wiAuth], "~OAuth JWT token verify");
    expect(starQlSemantic[0]?.id).toBe("wi-rag-1");

    const asset = useVectorRagStore.getState().addCodeAsset({
      title: "HMAC JWT Verifier Helper",
      language: "typescript",
      filePath: "src/lib/security/requestAuth.ts",
      snippet: "export function verifyJwtHmac(token: string, secret: string) { ... }",
      tags: ["security", "auth", "jwt"],
      verified: true,
    });
    expect(asset.dimension).toBe(128);
    expect(asset.reuseCount).toBe(0);

    useVectorRagStore.getState().recordCodeReuse(asset.id);
    expect(useVectorRagStore.getState().assets[0]?.reuseCount).toBe(1);

    const rag = retrieveRagContextForWorkItem(wiAuth, [wiUi, wiAuth], { topK: 3 });
    expect(rag.reusableAssets.length).toBeGreaterThan(0);
    expect(rag.reusableAssets[0]?.asset.title).toBe("HMAC JWT Verifier Helper");
    expect(rag.summaryPromptBlock).toContain("HMAC JWT Verifier Helper");
  });

  it("runs rag_retrieve_similar stage inside WorkItem LangGraph pipeline", async () => {
    const wi = makeWorkItem();
    useStore.setState({ workItems: [wi] });
    useVectorRagStore.getState().addCodeAsset({
      title: "Tenant Isolation RLS Policy",
      language: "sql",
      snippet: "CREATE POLICY tenant_iso ON work_item_embeddings ...",
      tags: ["security", "auth", "rls"],
      verified: true,
    });

    const graph = buildWorkItemLangGraph(wi);
    expect(graph.nodes.some((n) => n.id === "rag_retrieve_similar")).toBe(true);

    const thread = await executeStarLangGraph({
      graph,
      source: "work_item",
      workItemId: wi.id,
      workItemKey: wi.key,
    });

    expect(thread.checkpoints.some((c) => c.activeNodeId === "rag_retrieve_similar")).toBe(true);
    expect(thread.state.rag_dimension).toBe(128);
    expect(Number(thread.state.rag_hit_count)).toBeGreaterThanOrEqual(1);
    expect(String(thread.state.rag_context_summary)).toContain("Tenant Isolation RLS Policy");
  });

  it("enforces fail-closed auth and executes pgvector statement generation on /api/rag/vector", async () => {
    const secret = "test-pgvector-secret";
    vi.stubEnv("STAR_SESSION_SECRET", secret);

    const unauth = await vectorGet(new NextRequest("http://localhost:3000/api/rag/vector"));
    expect(unauth.status).toBe(401);

    const now = Math.floor(Date.now() / 1000);
    const b64u = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const h = b64u({ alg: "HS256", typ: "JWT" });
    const p = b64u({ sub: "usr-1", user_id: "usr-1", tenant_id: "ten-1", iat: now, exp: now + 3600 });
    const sig = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
    const jwt = `${h}.${p}.${sig}`;

    const vec = computeTextEmbedding("OAuth JWT verification", 128);
    const upsertRes = await vectorPost(
      new NextRequest("http://localhost:3000/api/rag/vector", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: `star_session=${jwt}` },
        body: JSON.stringify({
          action: "upsert_work_item",
          workItemId: "wi-pg-1",
          projectId: "prj-1",
          workItemKey: "STAR-501",
          title: "OAuth JWT verification",
          dimension: 128,
          embedding: vec,
        }),
      }),
    );
    expect(upsertRes.status).toBe(200);
    const upsertBody = (await upsertRes.json()) as { pgvectorSqlStatements: number };
    expect(upsertBody.pgvectorSqlStatements).toBeGreaterThanOrEqual(2);

    const searchRes = await vectorPost(
      new NextRequest("http://localhost:3000/api/rag/vector", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: `star_session=${jwt}` },
        body: JSON.stringify({
          action: "search_similar",
          queryEmbedding: vec,
          topK: 3,
        }),
      }),
    );
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as { matches: Array<{ workItemId: string; similarity: number }> };
    expect(searchBody.matches[0]?.workItemId).toBe("wi-pg-1");
    expect(searchBody.matches[0]?.similarity).toBeCloseTo(1, 2);

    vi.unstubAllEnvs();
  });
});
