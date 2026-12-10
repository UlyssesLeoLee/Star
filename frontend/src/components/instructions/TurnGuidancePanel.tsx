"use client";

// 每轮引导配置 (FR-IP-030 / 031): 有序规则 + 字数预算。
// 下方的"模拟预览"只按轮次计算会注入哪些规则, 不执行, 不注入任何真实轮次 (执行未接入)。

import { useMemo, useState } from "react";
import { planTurnGuidance } from "@/lib/instructions/guidance";
import { newProfileId } from "@/lib/instructions/profiles";
import { useInstructionStore, useInstructionStoreHydrated } from "@/lib/instructions/store";
import { GUIDANCE_PLACEMENTS, GUIDANCE_TRIGGERS, INSTRUCTION_LIMITS } from "@/lib/instructions/types";
import type {
  GuidancePlacement,
  GuidanceTrigger,
  TurnGuidanceInput,
  TurnGuidanceProfile,
  TurnGuidanceRule,
} from "@/lib/instructions/types";
import { validateTurnGuidance } from "@/lib/instructions/validation";
import {
  DANGER_BUTTON,
  describeMutationError,
  ExecutionNotice,
  FIELD_CLASS,
  GHOST_BUTTON,
  IssueList,
  KindPicker,
  LABEL_CLASS,
  LoadingCard,
  PersistenceBanner,
  PRIMARY_BUTTON,
} from "./shared";

const TRIGGER_LABEL: Record<GuidanceTrigger, string> = {
  every_turn: "每轮",
  first_turn: "仅第一轮",
  every_n_turns: "每 N 轮",
  after_tool_error: "上一轮工具调用失败后",
};

const PLACEMENT_LABEL: Record<GuidancePlacement, string> = {
  system: "系统消息",
  user_prefix: "用户消息前缀",
};

function emptyInput(): TurnGuidanceInput {
  return {
    name: "",
    description: "",
    enabled: true,
    defaultForKinds: [],
    rules: [],
    budgetChars: INSTRUCTION_LIMITS.budgetDefault,
  };
}

function inputFrom(profile: TurnGuidanceProfile): TurnGuidanceInput {
  return {
    name: profile.name,
    description: profile.description,
    enabled: profile.enabled,
    defaultForKinds: profile.defaultForKinds,
    rules: profile.rules,
    budgetChars: profile.budgetChars,
  };
}

function newRule(): TurnGuidanceRule {
  return { id: newProfileId("gr"), trigger: "every_turn", everyN: null, placement: "system", text: "", enabled: true };
}

function TurnGuidanceEditor({
  profile,
  onFinished,
}: {
  profile: TurnGuidanceProfile | null;
  onFinished: (message: string, selectId: string | null) => void;
}) {
  const [form, setForm] = useState<TurnGuidanceInput>(() => (profile ? inputFrom(profile) : emptyInput()));
  const [loadedRevision, setLoadedRevision] = useState(profile ? profile.revision : 0);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [turnIndex, setTurnIndex] = useState(1);
  const [previousToolFailed, setPreviousToolFailed] = useState(false);
  const live = useInstructionStore((s) => (profile ? (s.turnGuidanceProfiles.find((item) => item.id === profile.id) ?? null) : null));
  const validation = validateTurnGuidance(form);
  const externallyChanged = live !== null && live.revision !== loadedRevision;

  // 模拟预览: 轮次至少为 1 (planTurnGuidance 对小于 1 的轮次抛错)。
  const previewTurn = Number.isInteger(turnIndex) && turnIndex >= 1 ? turnIndex : 1;
  const preview = useMemo(
    () =>
      planTurnGuidance(
        { rules: form.rules, budgetChars: form.budgetChars },
        { turnIndex: previewTurn, previousToolFailed },
      ),
    [form.rules, form.budgetChars, previewTurn, previousToolFailed],
  );

  const update = (patch: Partial<TurnGuidanceInput>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const updateRule = (id: string, patch: Partial<TurnGuidanceRule>) =>
    update({ rules: form.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) });
  const setTrigger = (rule: TurnGuidanceRule, trigger: GuidanceTrigger) =>
    updateRule(rule.id, { trigger, everyN: trigger === "every_n_turns" ? (rule.everyN ?? 2) : null });

  const save = () => {
    setTouched(true);
    if (validation.errors.length > 0) {
      setNotice("请先修正上方的问题，配置未保存。");
      return;
    }
    const store = useInstructionStore.getState();
    if (profile === null) {
      const created = store.createTurnGuidance(form);
      if (created.ok) {
        onFinished(`已新建（版本 ${created.value.revision}）`, created.value.id);
        return;
      }
      setNotice(describeMutationError(created.error));
      return;
    }
    const updated = store.updateTurnGuidance(profile.id, loadedRevision, form);
    if (updated.ok) {
      setLoadedRevision(updated.value.revision);
      setNotice(`已保存（版本 ${updated.value.revision}）`);
      return;
    }
    setNotice(describeMutationError(updated.error));
  };

  const reload = () => {
    if (live === null) return;
    setForm(inputFrom(live));
    setLoadedRevision(live.revision);
    setTouched(false);
    setNotice("已重新载入最新版本；草稿已被替换。");
  };

  const remove = () => {
    if (profile === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const removed = useInstructionStore.getState().removeTurnGuidance(profile.id, loadedRevision);
    if (removed.ok) {
      onFinished("已删除", null);
      return;
    }
    setConfirmDelete(false);
    setNotice(describeMutationError(removed.error));
  };

  return (
    <div data-testid="turn-guidance-editor" className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{profile === null ? "新建每轮引导" : "编辑每轮引导"}</h3>
        {profile !== null && <span className="text-[11px] text-ink-mute">版本 {loadedRevision}</span>}
      </div>

      {externallyChanged && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn">
          <span>该配置已被其他窗口修改（当前版本 {live?.revision}，你打开时为 {loadedRevision}）。草稿已保留。</span>
          <button type="button" onClick={reload} className="font-semibold underline">
            重新载入
          </button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <label className={LABEL_CLASS}>
          名称（同类内不可重复）
          <input data-testid="turn-guidance-name" className={FIELD_CLASS} maxLength={INSTRUCTION_LIMITS.nameMax} value={form.name} onChange={(e) => update({ name: e.target.value })} />
        </label>
        <label className={LABEL_CLASS}>
          说明（可选）
          <input className={FIELD_CLASS} maxLength={INSTRUCTION_LIMITS.descriptionMax} value={form.description} onChange={(e) => update({ description: e.target.value })} />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-ink-dim">
          <input type="checkbox" checked={form.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          启用
        </label>
        <label className={LABEL_CLASS}>
          每轮注入字数预算（{INSTRUCTION_LIMITS.budgetMin}–{INSTRUCTION_LIMITS.budgetMax}）
          <input
            data-testid="turn-guidance-budget"
            type="number"
            min={INSTRUCTION_LIMITS.budgetMin}
            max={INSTRUCTION_LIMITS.budgetMax}
            value={form.budgetChars}
            onChange={(e) => update({ budgetChars: Number(e.target.value) })}
            className={FIELD_CLASS}
          />
        </label>
        <div className="md:col-span-2">
          <KindPicker value={form.defaultForKinds} onChange={(next) => update({ defaultForKinds: next })} testId="turn-guidance-kinds" />
        </div>
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-ink">引导规则（按顺序注入）</h4>
          <button
            type="button"
            data-testid="turn-guidance-add-rule"
            onClick={() => update({ rules: [...form.rules, newRule()] })}
            disabled={form.rules.length >= INSTRUCTION_LIMITS.guidanceRulesMax}
            className={GHOST_BUTTON}
          >
            ＋ 添加规则（{form.rules.length} / {INSTRUCTION_LIMITS.guidanceRulesMax}）
          </button>
        </div>
        {form.rules.length === 0 && <p className="text-[11px] text-ink-mute">暂无规则。</p>}
        {form.rules.map((rule, index) => (
          <div key={rule.id} data-testid={`turn-guidance-rule-${index}`} className="space-y-2 rounded-lg border border-line/60 bg-bg-soft/40 p-3">
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-ink-dim">
                <input type="checkbox" checked={rule.enabled} onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })} />
                启用
              </label>
              <label className={`${LABEL_CLASS} min-w-[10rem]`}>
                触发
                <select className={FIELD_CLASS} value={rule.trigger} onChange={(e) => setTrigger(rule, e.target.value as GuidanceTrigger)}>
                  {GUIDANCE_TRIGGERS.map((trigger) => (
                    <option key={trigger} value={trigger}>
                      {TRIGGER_LABEL[trigger]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${LABEL_CLASS} w-24`}>
                N（每 N 轮）
                <input
                  type="number"
                  min={INSTRUCTION_LIMITS.everyNMin}
                  max={INSTRUCTION_LIMITS.everyNMax}
                  disabled={rule.trigger !== "every_n_turns"}
                  value={rule.everyN ?? ""}
                  onChange={(e) => updateRule(rule.id, { everyN: e.target.value === "" ? null : Number(e.target.value) })}
                  className={`${FIELD_CLASS} disabled:opacity-50`}
                />
              </label>
              <label className={`${LABEL_CLASS} min-w-[10rem]`}>
                注入位置
                <select className={FIELD_CLASS} value={rule.placement} onChange={(e) => updateRule(rule.id, { placement: e.target.value as GuidancePlacement })}>
                  {GUIDANCE_PLACEMENTS.map((placement) => (
                    <option key={placement} value={placement}>
                      {PLACEMENT_LABEL[placement]}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => update({ rules: form.rules.filter((item) => item.id !== rule.id) })} className={`${DANGER_BUTTON} ml-auto`}>
                移除
              </button>
            </div>
            <label className={LABEL_CLASS}>
              规则文本（不要写入密钥、令牌或凭据）
              <textarea rows={2} maxLength={INSTRUCTION_LIMITS.guidanceTextMax} className={FIELD_CLASS} value={rule.text} onChange={(e) => updateRule(rule.id, { text: e.target.value })} />
            </label>
          </div>
        ))}
      </section>

      <section data-testid="turn-guidance-preview" className="space-y-2 rounded-lg border border-line bg-bg-soft/40 p-3">
        <h4 className="text-xs font-semibold text-ink">模拟预览（未执行，未注入任何真实轮次）</h4>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-dim">
          <label className="flex items-center gap-1.5">
            轮次
            <input
              data-testid="turn-guidance-preview-turn"
              type="number"
              min={1}
              value={turnIndex}
              onChange={(e) => setTurnIndex(Number(e.target.value))}
              className="w-20 rounded border border-line bg-bg-soft px-2 py-1 text-xs text-ink"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={previousToolFailed} onChange={(e) => setPreviousToolFailed(e.target.checked)} />
            上一轮工具调用失败
          </label>
          <span data-testid="turn-guidance-preview-budget">
            已用 {preview.usedChars} / {preview.budgetChars} 字
          </span>
        </div>
        {preview.injections.length === 0 ? (
          <p className="text-[11px] text-ink-mute">该轮次没有规则会被注入。</p>
        ) : (
          <ul className="space-y-1">
            {preview.injections.map((item) => (
              <li key={item.ruleId} className="text-[11px] text-ink-dim">
                <span className="mr-1 rounded bg-bg-card px-1 py-0.5 text-[10px] text-ink-mute">{PLACEMENT_LABEL[item.placement]}</span>
                {item.text}
              </li>
            ))}
          </ul>
        )}
        {preview.budgetSkipped.length > 0 && (
          <p className="text-[11px] text-warn">因超出字数预算被跳过 {preview.budgetSkipped.length} 条规则。</p>
        )}
      </section>

      <IssueList errors={touched ? validation.errors : []} warnings={[]} />
      <ExecutionNotice />

      {notice !== null && (
        <p data-testid="turn-guidance-editor-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="turn-guidance-save" onClick={save} disabled={touched && validation.errors.length > 0} className={PRIMARY_BUTTON}>
          保存
        </button>
        {profile !== null && (
          <button type="button" data-testid="turn-guidance-delete" onClick={remove} className={DANGER_BUTTON}>
            {confirmDelete ? "再次点击以确认删除" : "删除"}
          </button>
        )}
      </div>
    </div>
  );
}

export function TurnGuidancePanel() {
  const hydrated = useInstructionStoreHydrated();
  const items = useInstructionStore((s) => s.turnGuidanceProfiles);
  const persistenceError = useInstructionStore((s) => s.persistenceError);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!hydrated) return <LoadingCard testId="turn-guidance-loading" />;

  const current = selected !== null && selected !== "new" ? (items.find((item) => item.id === selected) ?? null) : null;
  const finish = (message: string, selectId: string | null) => {
    setNotice(message);
    setSelected(selectId);
  };

  return (
    <div data-testid="turn-guidance-panel" className="space-y-4">
      <ExecutionNotice />
      <PersistenceBanner message={persistenceError} />
      {notice !== null && (
        <p data-testid="turn-guidance-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-2">
          <button
            type="button"
            data-testid="turn-guidance-new"
            onClick={() => {
              setNotice(null);
              setSelected("new");
            }}
            className={`${GHOST_BUTTON} w-full`}
          >
            ＋ 新建每轮引导
          </button>
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={`turn-guidance-item-${item.id}`}
                  onClick={() => {
                    setNotice(null);
                    setSelected(item.id);
                  }}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs ${
                    selected === item.id ? "border-accent bg-accent/10 text-accent" : "border-line text-ink hover:bg-bg-soft"
                  }`}
                >
                  <span className="block truncate font-semibold">{item.name}</span>
                  <span className="block text-[10px] text-ink-mute">
                    {item.enabled ? "已启用" : "已停用"} · {item.rules.length} 条规则 · 版本 {item.revision}
                  </span>
                </button>
              </li>
            ))}
            {items.length === 0 && <li className="text-[11px] text-ink-mute">暂无每轮引导配置。</li>}
          </ul>
        </aside>

        <section className="min-w-0">
          {selected === null && (
            <div className="rounded-xl border border-dashed border-line p-4 text-[11px] text-ink-mute">
              选择一条每轮引导进行编辑，或新建一条。
            </div>
          )}
          {selected === "new" && <TurnGuidanceEditor key="new" profile={null} onFinished={finish} />}
          {current !== null && <TurnGuidanceEditor key={current.id} profile={current} onFinished={finish} />}
          {selected !== null && selected !== "new" && current === null && (
            <div className="rounded-xl border border-line p-4 text-[11px] text-warn">该配置已不存在。</div>
          )}
        </section>
      </div>
    </div>
  );
}
