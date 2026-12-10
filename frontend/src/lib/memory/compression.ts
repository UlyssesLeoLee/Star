// =====================================================================
// 压缩上限与压缩计划 (FR-MU-020 / FR-MU-021 / FR-MU-022 / FR-MU-023) — 纯函数
// =====================================================================
// - 压缩口径 (MemoryContext): 某个 IPA 流程的某个生效时间点, 或全局 (未绑定流程的条目)。
//   占用与计划只针对该口径下的生效集合, 与生效预览 (FR-MU-042) 一致。
// - 占用 = 生效集合中条目正文的估算 token 之和 (ceil(字数 ÷ 4))。上限 = floor(窗口 × 百分比 ÷ 100)。
// - 候选层级 (FR-MU-022), 层级内按重要度升序、再按更新时间升序 (旧者先), 最后按 id:
//     0 本流程的普通条目
//     1 全局普通条目 (压缩它会影响所有流程, 故排在本流程之后)
//     2 要件锚点的正文 (最后压缩; 编号与标题始终保留在摘要最前面)
// - 候选为生效、未固定、未压缩的条目。摘要不短于原文则跳过 (不增长)。
// - 无法达到上限时状态为 cap_unreachable, 界面须明示。不调用模型。
// =====================================================================

import { entriesTakingEffect } from "./selection";
import { GLOBAL_MEMORY_CONTEXT, MEMORY_SUMMARY_MARK } from "./types";
import type { MemoryContext, MemoryEntry, MemoryPolicy } from "./types";

/** 粗略估算 token: ceil(字符数 ÷ 4)。不是模型分词结果。 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** 截断摘要: 超过 summaryChars 时取前 N 个字符并追加标记; 否则原样返回。 */
export function summarizeContent(content: string, summaryChars: number): string {
  if (content.length <= summaryChars) return content;
  return `${content.slice(0, summaryChars).trimEnd()}${MEMORY_SUMMARY_MARK}`;
}

/**
 * 条目的压缩摘要。要件锚点的编号与标题始终在最前面, 只截短正文 (FR-MU-023);
 * 普通条目与 summarizeContent 相同。
 */
export function summarizeEntry(
  entry: Pick<MemoryEntry, "title" | "content" | "requirementCode">,
  summaryChars: number,
): string {
  if (entry.requirementCode === null) return summarizeContent(entry.content, summaryChars);
  return `${entry.requirementCode} ${entry.title}｜${summarizeContent(entry.content, summaryChars)}`;
}

export function capTokensOf(policy: Pick<MemoryPolicy, "contextWindowTokens" | "compressionCapPercent">): number {
  return Math.floor((policy.contextWindowTokens * policy.compressionCapPercent) / 100);
}

/** 全部生效条目的估算占用 (与压缩口径无关; 保留给只读统计)。 */
export function activeFootprintTokens(entries: readonly MemoryEntry[]): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.state === "active") total += estimateTokens(entry.content);
  }
  return total;
}

/** 压缩口径下的生效集合: 全局 = 未绑定流程的生效条目; 流程 = 生效预览集合 (含全局条目)。 */
export function contextEffectSet(entries: readonly MemoryEntry[], context: MemoryContext): MemoryEntry[] {
  if (context.kind === "global") {
    return entries.filter((entry) => entry.state === "active" && entry.ipaSkillId === null);
  }
  return entriesTakingEffect(entries, context.ipaSkillId, context.timing).map((item) => item.entry);
}

export type CompressionStatus = "within_cap" | "compressed" | "cap_unreachable";
export type CompressionTier = "process_non_anchor" | "global_non_anchor" | "anchor";

export interface CompressionAction {
  entryId: string;
  title: string;
  requirementCode: string | null;
  tier: CompressionTier;
  beforeTokens: number;
  afterTokens: number;
  summary: string;
}

export interface CompressionPlan {
  status: CompressionStatus;
  context: MemoryContext;
  capTokens: number;
  footprintBefore: number;
  footprintAfter: number;
  actions: CompressionAction[];
}

type PolicyForPlan = Pick<MemoryPolicy, "contextWindowTokens" | "compressionCapPercent" | "summaryChars">;

const TIER_RANK: Record<CompressionTier, number> = {
  process_non_anchor: 0,
  global_non_anchor: 1,
  anchor: 2,
};

/** 条目所属层级: 要件锚点单列; 其余按是否绑定流程区分。 */
export function compressionTierOf(entry: Pick<MemoryEntry, "requirementCode" | "ipaSkillId">): CompressionTier {
  if (entry.requirementCode !== null) return "anchor";
  return entry.ipaSkillId === null ? "global_non_anchor" : "process_non_anchor";
}

function candidateOrder(a: MemoryEntry, b: MemoryEntry): number {
  const tier = TIER_RANK[compressionTierOf(a)] - TIER_RANK[compressionTierOf(b)];
  if (tier !== 0) return tier;
  if (a.importance !== b.importance) return a.importance - b.importance;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** 计算压缩计划 (只针对给定口径); 不修改输入。未指定口径时使用全局口径。 */
export function planCompression(
  entries: readonly MemoryEntry[],
  policy: PolicyForPlan,
  context: MemoryContext = GLOBAL_MEMORY_CONTEXT,
): CompressionPlan {
  const effect = contextEffectSet(entries, context);
  const capTokens = capTokensOf(policy);
  const footprintBefore = effect.reduce((total, entry) => total + estimateTokens(entry.content), 0);
  if (footprintBefore <= capTokens) {
    return { status: "within_cap", context, capTokens, footprintBefore, footprintAfter: footprintBefore, actions: [] };
  }

  const candidates = effect
    .filter((entry) => !entry.pinned && !entry.compressed)
    .slice()
    .sort(candidateOrder);

  const actions: CompressionAction[] = [];
  let footprint = footprintBefore;
  for (const entry of candidates) {
    if (footprint <= capTokens) break;
    const summary = summarizeEntry(entry, policy.summaryChars);
    // 摘要不短于原文则无收益, 跳过 (不增长)。
    if (summary.length >= entry.content.length) continue;
    const beforeTokens = estimateTokens(entry.content);
    const afterTokens = estimateTokens(summary);
    footprint -= beforeTokens - afterTokens;
    actions.push({
      entryId: entry.id,
      title: entry.title,
      requirementCode: entry.requirementCode,
      tier: compressionTierOf(entry),
      beforeTokens,
      afterTokens,
      summary,
    });
  }

  return {
    status: footprint <= capTokens ? "compressed" : "cap_unreachable",
    context,
    capTokens,
    footprintBefore,
    footprintAfter: footprint,
    actions,
  };
}
