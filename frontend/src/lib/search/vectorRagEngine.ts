"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import {
  fuseRankingsRrf,
  LruCache,
  scoreBm25Documents,
} from "./hybridRrfEngine";
import type { WorkItem } from "@/types/ids";

const embeddingLruCache = new LruCache<string, number[]>(1024);

export const SUPPORTED_VECTOR_DIMENSIONS = [64, 128, 256, 512, 1536] as const;
export type VectorDimension = (typeof SUPPORTED_VECTOR_DIMENSIONS)[number];
export const DEFAULT_VECTOR_DIMENSION: VectorDimension = 128;

export interface ReusableCodeAsset {
  id: string;
  title: string;
  language: string;
  filePath?: string;
  branchName?: string;
  workItemId?: string;
  workItemKey?: string;
  snippet: string;
  tags: string[];
  dimension: number;
  vector: number[];
  reuseCount: number;
  verified: boolean;
  createdAt: string;
}

export interface SimilarWorkItemMatch {
  item: WorkItem;
  similarity: number;
  dimension: number;
}

export interface ReusableCodeMatch {
  asset: ReusableCodeAsset;
  similarity: number;
}

export interface RagRetrievalResult {
  dimension: number;
  similarTasks: SimilarWorkItemMatch[];
  reusableAssets: ReusableCodeMatch[];
  summaryPromptBlock: string;
}

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Extracts normalized lexical, camelCase/snake_case subword, and CJK bigram
 * features so both English code identifiers and Chinese engineering terms
 * map stably into the vector space.
 */
export function extractVectorFeatures(rawText: string): Array<{ term: string; weight: number }> {
  const text = rawText.trim();
  if (!text) return [];

  const features: Array<{ term: string; weight: number }> = [];
  // Split camelCase boundaries before lowercasing
  const expanded = text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();

  const asciiTokens = expanded.match(/[a-z0-9_.-]{2,}/g) ?? [];
  for (const tok of asciiTokens) {
    features.push({ term: `w:${tok}`, weight: 1.0 });
    for (const part of tok.split(/[_.-]+/)) {
      if (part.length >= 2 && part !== tok) {
        features.push({ term: `s:${part}`, weight: 0.7 });
      }
    }
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i += 1) {
        features.push({ term: `g3:${tok.slice(i, i + 3)}`, weight: 0.35 });
      }
    }
  }

  // CJK unigrams + bigrams
  const cjkRuns = expanded.match(/[\u4e00-\u9fff]+/g) ?? [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length; i += 1) {
      features.push({ term: `c1:${run[i]}`, weight: 0.6 });
      if (i < run.length - 1) {
        features.push({ term: `c2:${run.slice(i, i + 2)}`, weight: 1.1 });
      }
    }
  }

  return features;
}

/**
 * Computes an L2-normalized embedding vector of arbitrary extensible dimension
 * using dual-hash signed random projection.
 */
export function computeTextEmbedding(
  text: string,
  dimension: number = DEFAULT_VECTOR_DIMENSION,
): number[] {
  const dim = Math.max(16, Math.min(4096, Math.floor(dimension)));
  const cacheKey = `${dim}::${text}`;
  const cached = embeddingLruCache.get(cacheKey);
  if (cached) return cached;

  const vec = new Float64Array(dim);
  const features = extractVectorFeatures(text);

  for (const { term, weight } of features) {
    const h1 = fnv1a32(term, 0x811c9dc5);
    const h2 = fnv1a32(term, 0x9e3779b1);
    const idx1 = h1 % dim;
    const sign1 = (h2 & 1) === 0 ? 1 : -1;
    const idx2 = h2 % dim;
    const sign2 = (h1 & 1) === 0 ? 1 : -1;
    vec[idx1] += sign1 * weight;
    vec[idx2] += sign2 * weight * 0.5;
  }

  let normSq = 0;
  for (let i = 0; i < dim; i += 1) {
    normSq += vec[i] * vec[i];
  }
  if (normSq === 0) {
    const zeros = Array.from(vec);
    embeddingLruCache.set(cacheKey, zeros);
    return zeros;
  }
  const invNorm = 1 / Math.sqrt(normSq);
  const out = new Array<number>(dim);
  for (let i = 0; i < dim; i += 1) {
    out[i] = Number((vec[i] * invNorm).toFixed(6));
  }
  embeddingLruCache.set(cacheKey, out);
  return out;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  const sim = dot / (Math.sqrt(na) * Math.sqrt(nb));
  return Math.max(-1, Math.min(1, Number(sim.toFixed(6))));
}

export function buildWorkItemVectorText(item: WorkItem): string {
  return [
    item.key,
    item.title,
    item.title, // boost title weight
    item.description ?? "",
    item.kind,
    item.branch_name ?? "",
    item.labels.join(" "),
  ]
    .filter(Boolean)
    .join(" ");
}

export function searchSimilarWorkItems(
  queryOrItem: string | WorkItem,
  workItems: readonly WorkItem[],
  opts?: {
    topK?: number;
    minSimilarity?: number;
    excludeId?: string;
    dimension?: number;
  },
): SimilarWorkItemMatch[] {
  const dim = opts?.dimension ?? useVectorRagStore.getState().dimension;
  const topK = opts?.topK ?? 5;
  const minSim = opts?.minSimilarity ?? 0.1;
  const queryText =
    typeof queryOrItem === "string" ? queryOrItem : buildWorkItemVectorText(queryOrItem);
  const queryVec = computeTextEmbedding(queryText, dim);

  const candidates = workItems.filter((wi) => !opts?.excludeId || wi.id !== opts.excludeId);
  const docTexts: Array<{ id: string; text: string }> = [];
  const vectorScored: SimilarWorkItemMatch[] = [];
  const byId = new Map<string, SimilarWorkItemMatch>();

  for (const wi of candidates) {
    const text = buildWorkItemVectorText(wi);
    docTexts.push({ id: wi.id, text });
    const itemVec = computeTextEmbedding(text, dim);
    const sim = cosineSimilarity(queryVec, itemVec);
    const match: SimilarWorkItemMatch = { item: wi, similarity: sim, dimension: dim };
    byId.set(wi.id, match);
    if (sim >= minSim) {
      vectorScored.push(match);
    }
  }

  vectorScored.sort((a, b) => b.similarity - a.similarity);
  const bm25Ranked = scoreBm25Documents(queryText, docTexts);
  const fused = fuseRankingsRrf([
    { ids: vectorScored.map((m) => m.item.id), weight: 1.0 },
    { ids: bm25Ranked.map((b) => b.id), weight: 0.85 },
  ]);

  const results: SimilarWorkItemMatch[] = [];
  for (const entry of fused) {
    const match = byId.get(entry.id);
    if (match && (match.similarity >= minSim || bm25Ranked.some((b) => b.id === entry.id))) {
      results.push(match);
    }
    if (results.length >= topK) break;
  }
  return results;
}

export interface AddCodeAssetInput {
  title: string;
  language: string;
  filePath?: string;
  branchName?: string;
  workItemId?: string;
  workItemKey?: string;
  snippet: string;
  tags?: string[];
  verified?: boolean;
}

export interface VectorRagStoreState {
  dimension: VectorDimension;
  assets: ReusableCodeAsset[];
  setDimension: (dim: VectorDimension) => void;
  addCodeAsset: (input: AddCodeAssetInput) => ReusableCodeAsset;
  recordCodeReuse: (assetId: string) => void;
  removeCodeAsset: (assetId: string) => void;
}

export const useVectorRagStore = create<VectorRagStoreState>()(
  persist(
    (set, get) => ({
      dimension: DEFAULT_VECTOR_DIMENSION,
      assets: [],

      setDimension: (dim) => {
        set((s) => ({
          dimension: dim,
          assets: s.assets.map((a) => {
            const text = `${a.title} ${a.language} ${a.filePath ?? ""} ${a.tags.join(" ")} ${a.snippet}`;
            return {
              ...a,
              dimension: dim,
              vector: computeTextEmbedding(text, dim),
            };
          }),
        }));
      },

      addCodeAsset: (input) => {
        const dim = get().dimension;
        const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);
        const text = `${input.title} ${input.language} ${input.filePath ?? ""} ${tags.join(" ")} ${input.snippet}`;
        const created: ReusableCodeAsset = {
          id: `rag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title: input.title.trim(),
          language: input.language.trim() || "typescript",
          filePath: input.filePath?.trim() || undefined,
          branchName: input.branchName?.trim() || undefined,
          workItemId: input.workItemId,
          workItemKey: input.workItemKey,
          snippet: input.snippet.trim(),
          tags,
          dimension: dim,
          vector: computeTextEmbedding(text, dim),
          reuseCount: 0,
          verified: Boolean(input.verified),
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ assets: [created, ...s.assets].slice(0, 200) }));
        return created;
      },

      recordCodeReuse: (assetId) => {
        set((s) => ({
          assets: s.assets.map((a) =>
            a.id === assetId ? { ...a, reuseCount: a.reuseCount + 1 } : a,
          ),
        }));
      },

      removeCodeAsset: (assetId) => {
        set((s) => ({
          assets: s.assets.filter((a) => a.id !== assetId),
        }));
      },
    }),
    {
      name: "star.vector_rag.v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({
        dimension: s.dimension,
        // Omit dense vector arrays from localStorage to prevent QuotaExceededError; recomputed lazily on search
        assets: s.assets.map((a) => ({ ...a, vector: [] })),
      }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () =>
    useVectorRagStore.setState({
      dimension: 128,
      assets: [],
    }),
  rehydrate: () => useVectorRagStore.persist.rehydrate(),
});

export function searchReusableCodeAssets(
  query: string,
  opts?: { topK?: number; minSimilarity?: number; dimension?: number },
): ReusableCodeMatch[] {
  const state = useVectorRagStore.getState();
  const dim = opts?.dimension ?? state.dimension;
  const topK = opts?.topK ?? 5;
  const minSim = opts?.minSimilarity ?? 0.1;
  const qVec = computeTextEmbedding(query, dim);

  const docTexts: Array<{ id: string; text: string }> = [];
  const vectorScored: ReusableCodeMatch[] = [];
  const byId = new Map<string, ReusableCodeMatch>();

  for (const asset of state.assets) {
    const assetText = `${asset.title} ${asset.language} ${asset.filePath ?? ""} ${asset.tags.join(" ")} ${asset.snippet}`;
    docTexts.push({ id: asset.id, text: assetText });
    const assetVec =
      asset.dimension === dim && asset.vector.length === dim
        ? asset.vector
        : computeTextEmbedding(assetText, dim);
    const sim = cosineSimilarity(qVec, assetVec);
    const match: ReusableCodeMatch = { asset, similarity: sim };
    byId.set(asset.id, match);
    if (sim >= minSim) {
      vectorScored.push(match);
    }
  }

  vectorScored.sort((a, b) => b.similarity - a.similarity);
  const bm25Ranked = scoreBm25Documents(query, docTexts);
  const fused = fuseRankingsRrf([
    { ids: vectorScored.map((m) => m.asset.id), weight: 1.0 },
    { ids: bm25Ranked.map((b) => b.id), weight: 0.9 },
  ]);

  const out: ReusableCodeMatch[] = [];
  for (const entry of fused) {
    const m = byId.get(entry.id);
    if (m && (m.similarity >= minSim || bm25Ranked.some((b) => b.id === entry.id))) {
      out.push(m);
    }
    if (out.length >= topK) break;
  }
  return out;
}

/**
 * Retrieves combined RAG context (similar historical WorkItems + reusable code assets)
 * for a given WorkItem to assist AI decision-making and LangGraph execution.
 */
export function retrieveRagContextForWorkItem(
  workItem: WorkItem,
  allWorkItems: readonly WorkItem[],
  opts?: { topK?: number; minSimilarity?: number; dimension?: number },
): RagRetrievalResult {
  const dim = opts?.dimension ?? useVectorRagStore.getState().dimension;
  const topK = opts?.topK ?? 4;
  const minSimilarity = opts?.minSimilarity ?? 0.12;

  const queryText = buildWorkItemVectorText(workItem);
  const similarTasks = searchSimilarWorkItems(workItem, allWorkItems, {
    topK,
    minSimilarity,
    excludeId: workItem.id,
    dimension: dim,
  });
  const reusableAssets = searchReusableCodeAssets(queryText, {
    topK,
    minSimilarity,
    dimension: dim,
  });

  const lines: string[] = [];
  if (similarTasks.length > 0) {
    lines.push("相似历史任务:");
    for (const m of similarTasks) {
      lines.push(
        `- [${m.item.key}] ${m.item.title} (${m.item.status}, 相似度 ${Math.round(m.similarity * 100)}%${m.item.branch_name ? `, 分支 ${m.item.branch_name}` : ""})`,
      );
    }
  }
  if (reusableAssets.length > 0) {
    lines.push("可复用代码资源:");
    for (const r of reusableAssets) {
      lines.push(
        `- ${r.asset.title} (${r.asset.language}${r.asset.filePath ? `, ${r.asset.filePath}` : ""}, 相似度 ${Math.round(r.similarity * 100)}%, 已复用 ${r.asset.reuseCount} 次)`,
      );
    }
  }

  return {
    dimension: dim,
    similarTasks,
    reusableAssets,
    summaryPromptBlock: lines.join("\n"),
  };
}
