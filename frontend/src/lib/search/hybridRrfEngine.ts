// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * High-Performance Hybrid Search Primitives for STAR RAG:
 *  1. O(1) Bounded LRU Cache (`LruCache<K, V>`) for avoiding redundant embeddings.
 *  2. BM25 Okapi Lexical Scorer (`scoreBm25`) tuned for code symbols + CJK bigrams.
 *  3. Reciprocal Rank Fusion (`fuseRankingsRrf`, k = 60) merging BM25 + dense vector rankings.
 */

export class LruCache<K, V> {
  private readonly maxEntries: number;
  private readonly map = new Map<K, V>();

  constructor(maxEntries = 512) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
  }

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    // Promote to MRU tail in O(1)
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const lruKey = this.map.keys().next().value;
      if (lruKey !== undefined) this.map.delete(lruKey);
    }
    this.map.set(key, value);
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }
}

export function tokenizeForBm25(raw: string): string[] {
  const expanded = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();
  if (!expanded) return [];

  const tokens: string[] = [];
  const ascii = expanded.match(/[a-z0-9_.-]{2,}/g) ?? [];
  for (const tok of ascii) {
    tokens.push(tok);
    for (const part of tok.split(/[_.-]+/)) {
      if (part.length >= 2 && part !== tok) tokens.push(part);
    }
  }
  const cjkRuns = expanded.match(/[\u4e00-\u9fff]+/g) ?? [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length; i += 1) {
      tokens.push(run[i]);
      if (i < run.length - 1) tokens.push(run.slice(i, i + 2));
    }
  }
  return tokens;
}

export interface Bm25ScoredDoc {
  id: string;
  score: number;
}

/**
 * Okapi BM25 lexical scoring over a corpus of `{ id, text }`.
 * Handles exact identifiers, filenames, error codes, and Chinese terms
 * that pure hashed random-projection vectors may blur.
 */
export function scoreBm25Documents(
  query: string,
  docs: ReadonlyArray<{ id: string; text: string }>,
  opts?: { k1?: number; b?: number },
): Bm25ScoredDoc[] {
  const queryTerms = Array.from(new Set(tokenizeForBm25(query)));
  if (queryTerms.length === 0 || docs.length === 0) return [];

  const k1 = opts?.k1 ?? 1.5;
  const b = opts?.b ?? 0.75;

  const docTermCounts: Array<{ id: string; len: number; tf: Map<string, number> }> = [];
  const df = new Map<string, number>();
  let totalLen = 0;

  for (const doc of docs) {
    const terms = tokenizeForBm25(doc.text);
    totalLen += terms.length;
    const tf = new Map<string, number>();
    for (const t of terms) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }
    for (const uniqueTerm of tf.keys()) {
      df.set(uniqueTerm, (df.get(uniqueTerm) ?? 0) + 1);
    }
    docTermCounts.push({ id: doc.id, len: terms.length, tf });
  }

  const N = docs.length;
  const avgdl = totalLen / N || 1;
  const scored: Bm25ScoredDoc[] = [];

  for (const doc of docTermCounts) {
    let score = 0;
    for (const qTerm of queryTerms) {
      const f = doc.tf.get(qTerm) ?? 0;
      if (f === 0) continue;
      const n = df.get(qTerm) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      const denom = f + k1 * (1 - b + (b * doc.len) / avgdl);
      score += idf * ((f * (k1 + 1)) / denom);
    }
    if (score > 0) {
      scored.push({ id: doc.id, score });
    }
  }

  return scored.sort((a, bDoc) => bDoc.score - a.score);
}

export interface RrfFusedItem {
  id: string;
  rrfScore: number;
}

/**
 * Reciprocal Rank Fusion (RRF): `score(d) = sum(weight_i / (k + rank_i(d)))`.
 * Scale-invariant fusion of BM25 lexical rankings and dense cosine vector rankings.
 */
export function fuseRankingsRrf(
  rankings: ReadonlyArray<{ ids: readonly string[]; weight?: number }>,
  k = 60,
): RrfFusedItem[] {
  const scores = new Map<string, number>();
  for (const list of rankings) {
    const w = list.weight ?? 1.0;
    for (let rank = 0; rank < list.ids.length; rank += 1) {
      const id = list.ids[rank];
      scores.set(id, (scores.get(id) ?? 0) + w / (k + rank + 1));
    }
  }
  return Array.from(scores.entries())
    .map(([id, rrfScore]) => ({ id, rrfScore }))
    .sort((a, b) => b.rrfScore - a.rrfScore);
}
