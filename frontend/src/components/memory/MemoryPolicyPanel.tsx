"use client";

// 策略页签 (FR-MU-020 / 021 / 022): 压缩上限百分比、压缩口径 (全局, 或 IPA 流程 + 生效时间点)、
// 压缩计划预览与执行 (原子写入)。要件锚点保留编号与标题, 正文最后压缩。

import { useMemo, useState } from "react";
import { IPA_PHASE_COLUMNS, IPA_SKILL_CATALOG } from "@/lib/ipa-skills/catalog";
import { useMemoryStore } from "@/lib/memory/store";
import { planCompression } from "@/lib/memory/compression";
import type { CompressionTier } from "@/lib/memory/compression";
import { validateMemoryPolicy } from "@/lib/memory/validation";
import { GLOBAL_MEMORY_CONTEXT, MEMORY_LIMITS, MEMORY_TIMINGS, MEMORY_TIMING_LABEL } from "@/lib/memory/types";
import type { MemoryContext, MemoryPolicyInput, MemoryTiming } from "@/lib/memory/types";
import { describeMemoryError, MemoryConflictBanner, MemoryIssueList, MemoryStorageNotice } from "./shared";

const MECHANISMS: Array<{ label: string; status: string; detail: string }> = [
  { label: "作用域隔离", status: "本地标签", detail: "六种作用域（任务卡、画布、工作树、Lane、项目、用户全局）独立保存，不互相继承。" },
  { label: "类型区分", status: "本地标签", detail: "语义、情景、用户、工作流、知识引用五种类型，与作用域独立。" },
  { label: "本地状态", status: "本地", detail: "草稿、生效、归档。只有生效条目计入占用与生效预览。" },
  { label: "固定与重要度", status: "本地", detail: "固定条目不被压缩；重要度 1–5 决定压缩先后。" },
  { label: "过期与修订历史", status: "本地", detail: "可设过期日期；每次改写保留最近 5 个版本。" },
  { label: "压缩上限百分比", status: "本地", detail: "本页设置。超过上限时压缩为截断摘要，不调用模型（LLM 摘要未接入）。" },
  { label: "要件锚点保护", status: "本地", detail: "FR-/NFR- 编号条目单独成条；压缩时保留编号与标题，正文最后压缩，摘要不会吞掉编号。" },
  { label: "流程口径压缩", status: "本地", detail: "可按 IPA 流程与生效时间点计算压缩计划；流程内条目先于全局条目压缩。" },
  { label: "注入 Agent / Run", status: "未接入", detail: "生效条目尚未注入任何 Agent 或 Run（见 SRS-MEMORY-MODULE-001 G-MU-2）。" },
  { label: "服务端持久化与审批", status: "未接入", detail: "未接入 Memory Owner，无 owner 回执，共享作用域的审批未接入。" },
];

const TIER_LABEL: Record<CompressionTier, string> = {
  process_non_anchor: "流程内",
  global_non_anchor: "全局",
  anchor: "要件锚点",
};

const SELECT_CLASS = "rounded border border-line bg-bg-soft px-2 py-1 text-[11px] text-ink";

export function MemoryPolicyPanel() {
  const policy = useMemoryStore((s) => s.policy);
  const entries = useMemoryStore((s) => s.entries);
  const [draft, setDraft] = useState<MemoryPolicyInput>(() => ({
    contextWindowTokens: policy.contextWindowTokens,
    compressionCapPercent: policy.compressionCapPercent,
    summaryChars: policy.summaryChars,
  }));
  const [loadedRevision, setLoadedRevision] = useState(policy.revision);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const [skillId, setSkillId] = useState<string>("");
  const [timing, setTiming] = useState<MemoryTiming>("main");

  // 压缩口径: 空 = 全局 (只统计未绑定流程的生效条目); 否则 = 流程 + 生效时间点。
  const context = useMemo<MemoryContext>(
    () => (skillId === "" ? GLOBAL_MEMORY_CONTEXT : { kind: "process", ipaSkillId: skillId, timing }),
    [skillId, timing],
  );
  const issues = useMemo(() => validateMemoryPolicy(draft), [draft]);
  const plan = useMemo(() => planCompression(entries, policy, context), [entries, policy, context]);
  const externallyChanged = policy.revision !== loadedRevision;
  const draftCap = issues.length === 0 ? Math.floor((draft.contextWindowTokens * draft.compressionCapPercent) / 100) : null;
  const usagePercent = plan.capTokens > 0 ? Math.min(100, Math.round((plan.footprintBefore / plan.capTokens) * 100)) : 0;

  const handleSave = () => {
    if (issues.length > 0) {
      setNotice("请先修正策略参数。");
      return;
    }
    const result = useMemoryStore.getState().setPolicy(loadedRevision, draft);
    if (result.ok) {
      setLoadedRevision(result.value.revision);
      setConflictRevision(null);
      setNotice(`策略已保存（revision ${result.value.revision}）`);
      return;
    }
    if (result.error.code === "revision_conflict") setConflictRevision(result.error.currentRevision);
    setNotice(describeMemoryError(result.error));
  };

  const handleReload = () => {
    const latest = useMemoryStore.getState().policy;
    setDraft({
      contextWindowTokens: latest.contextWindowTokens,
      compressionCapPercent: latest.compressionCapPercent,
      summaryChars: latest.summaryChars,
    });
    setLoadedRevision(latest.revision);
    setConflictRevision(null);
    setNotice("已重新载入最新策略；草稿已被替换。");
  };

  const handleCompress = () => {
    const applied = useMemoryStore.getState().runCompression(context);
    if (applied.actions.length === 0) {
      setNotice("当前口径下没有可压缩的条目。");
      return;
    }
    setNotice(
      `已压缩 ${applied.actions.length} 条（截断摘要，未调用模型）；占用 ${applied.footprintBefore} → ${applied.footprintAfter} tokens，上限 ${applied.capTokens}。`,
    );
  };

  const numberField = (
    label: string,
    testId: string,
    value: number,
    key: keyof MemoryPolicyInput,
    min: number,
    max: number,
  ) => (
    <label className="block space-y-1 text-[11px] text-ink-dim">
      {label}（{min}–{max}）
      <input
        data-testid={testId}
        type="number"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => setDraft((current) => ({ ...current, [key]: Number(e.target.value) }))}
        className="w-full rounded border border-line bg-bg-soft px-2 py-1.5 text-xs text-ink outline-none focus:border-accent"
      />
    </label>
  );

  return (
    <div data-testid="memory-policy-panel" className="space-y-4">
      <MemoryStorageNotice />

      {externallyChanged && (
        <MemoryConflictBanner onReload={handleReload}>
          策略已被其他窗口修改（当前 revision {policy.revision}，你打开时为 {loadedRevision}）。
        </MemoryConflictBanner>
      )}
      {conflictRevision !== null && !externallyChanged && (
        <MemoryConflictBanner onReload={handleReload}>
          保存被拒绝：策略已被其他窗口修改（当前 revision {conflictRevision}）。草稿已保留。
        </MemoryConflictBanner>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
          <h3 className="text-sm font-semibold text-ink">压缩上限</h3>
          <p className="text-[11px] text-ink-dim">
            生效条目的估算占用（每 4 个字符约 1 token）超过 <strong>上下文窗口 × 压缩上限百分比</strong> 时，按重要度与时间压缩未固定条目。
          </p>
          {numberField("上下文窗口（估算 token）", "memory-window", draft.contextWindowTokens, "contextWindowTokens", MEMORY_LIMITS.contextWindowMin, MEMORY_LIMITS.contextWindowMax)}
          {numberField("压缩上限百分比", "memory-cap-percent", draft.compressionCapPercent, "compressionCapPercent", MEMORY_LIMITS.capPercentMin, MEMORY_LIMITS.capPercentMax)}
          {numberField("截断摘要字数", "memory-summary-chars", draft.summaryChars, "summaryChars", MEMORY_LIMITS.summaryCharsMin, MEMORY_LIMITS.summaryCharsMax)}
          <p data-testid="memory-draft-cap" className="text-[11px] text-ink-dim">
            草稿上限：{draftCap === null ? "参数无效" : `${draftCap} tokens（未保存）`}
          </p>
          <MemoryIssueList issues={issues} />
          <button
            type="button"
            data-testid="memory-policy-save"
            onClick={handleSave}
            disabled={issues.length > 0}
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            保存策略
          </button>
          {notice !== null && (
            <p data-testid="memory-policy-notice" className="text-[11px] text-ink-dim">
              {notice}
            </p>
          )}
        </div>

        <div data-testid="memory-compression-plan" className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
          <h3 className="text-sm font-semibold text-ink">压缩计划（基于已保存的策略）</h3>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-ink-dim">压缩口径</span>
            <select
              data-testid="memory-context-skill"
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
              className={`max-w-xs ${SELECT_CLASS}`}
            >
              <option value="">全局（未绑定流程）</option>
              {IPA_PHASE_COLUMNS.map((column) => (
                <optgroup key={column.phase} label={`${column.zh} · ${column.ja}`}>
                  {IPA_SKILL_CATALOG.filter((skill) => skill.phase === column.phase).map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.id} {skill.titleJa}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select
              data-testid="memory-context-timing"
              value={timing}
              disabled={skillId === ""}
              onChange={(e) => setTiming(e.target.value as MemoryTiming)}
              className={`${SELECT_CLASS} disabled:opacity-50`}
            >
              {MEMORY_TIMINGS.map((item) => (
                <option key={item} value={item}>
                  {MEMORY_TIMING_LABEL[item]}
                </option>
              ))}
            </select>
          </div>
          <p data-testid="memory-context-hint" className="text-[10px] text-ink-mute">
            {skillId === ""
              ? "全局口径：只统计未绑定流程的生效条目。"
              : "流程口径：统计在该流程与时间点生效的条目，并计入未绑定流程的生效条目。"}
          </p>

          <p className="text-[11px] text-ink-dim">
            占用 {plan.footprintBefore} tokens · 上限 {plan.capTokens} tokens · 状态{" "}
            <span data-testid="memory-plan-status" className="font-semibold text-ink">
              {plan.status === "within_cap" ? "未超过上限" : plan.status === "compressed" ? "可压缩至上限内" : "无法达到上限"}
            </span>
          </p>
          <div className="h-2 overflow-hidden rounded bg-bg-soft">
            <div data-testid="memory-footprint-bar" className="h-full bg-accent" style={{ width: `${usagePercent}%` }} />
          </div>
          {plan.status === "cap_unreachable" && (
            <p data-testid="memory-cap-unreachable" className="text-[11px] text-warn">
              即使压缩全部未固定的生效条目，占用仍为 {plan.footprintAfter} tokens，超过上限。请调高上限、取消部分固定或归档条目。
            </p>
          )}
          {plan.actions.length > 0 ? (
            <ul data-testid="memory-plan-actions" className="space-y-1">
              {plan.actions.map((action) => (
                <li key={action.entryId} data-testid={`memory-plan-action-${action.entryId}`} className="text-[11px] text-ink-dim">
                  <span className="mr-1 rounded bg-bg-soft px-1 py-0.5 text-[10px] text-ink-mute">{TIER_LABEL[action.tier]}</span>
                  {action.requirementCode !== null && <span className="mr-1 font-mono text-ink">{action.requirementCode}</span>}
                  {action.title}：{action.beforeTokens} → {action.afterTokens} tokens
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-ink-mute">没有需要压缩的条目。</p>
          )}
          <button
            type="button"
            data-testid="memory-compress-run"
            onClick={handleCompress}
            disabled={plan.actions.length === 0}
            className="rounded-lg border border-accent/50 px-3 py-1.5 text-xs text-accent hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            执行压缩（一次原子写入，压缩前正文进入修订历史）
          </button>
        </div>
      </section>

      <section data-testid="memory-mechanisms" className="rounded-xl border border-line bg-bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold text-ink">记忆管理机制与接入状态</h3>
        <ul className="grid gap-2 md:grid-cols-2">
          {MECHANISMS.map((item) => (
            <li key={item.label} className="rounded-lg border border-line/60 bg-bg-soft/50 px-3 py-2">
              <p className="text-[11px] font-semibold text-ink">
                {item.label}
                <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${item.status === "未接入" ? "bg-warn/15 text-warn" : "bg-ok/15 text-ok"}`}>
                  {item.status}
                </span>
              </p>
              <p className="mt-0.5 text-[10px] text-ink-dim">{item.detail}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
