"use client";

// 函数调用配置 (FR-IP-020 / 021): 从可选工具 (内置 + 用户添加 + 执行记录) 中选择, 并配置调用策略。
// 配置不可执行: 执行未接入, 不会调用任何工具。工具目录见 FunctionToolCatalog。

import { useMemo, useState } from "react";
import { availableToolNames, BUILTIN_TOOL_NAMES } from "@/lib/instructions/toolCatalog";
import { useInstructionStore, useInstructionStoreHydrated } from "@/lib/instructions/store";
import { INSTRUCTION_LIMITS, TOOL_CHOICES } from "@/lib/instructions/types";
import type { FunctionCallingInput, FunctionCallingProfile, ToolChoice } from "@/lib/instructions/types";
import { validateFunctionCalling } from "@/lib/instructions/validation";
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
import { FunctionToolCatalog } from "./FunctionToolCatalog";

const TOOL_CHOICE_LABEL: Record<ToolChoice, string> = {
  auto: "自动（模型决定是否调用）",
  none: "不提供工具",
  required: "要求调用工具",
};

function emptyInput(): FunctionCallingInput {
  return {
    name: "",
    description: "",
    enabled: true,
    defaultForKinds: [],
    toolNames: [],
    confirmBeforeCall: [],
    toolChoice: "auto",
    parallelToolCalls: false,
    maxCallsPerTurn: 3,
  };
}

function inputFrom(profile: FunctionCallingProfile): FunctionCallingInput {
  return {
    name: profile.name,
    description: profile.description,
    enabled: profile.enabled,
    defaultForKinds: profile.defaultForKinds,
    toolNames: profile.toolNames,
    confirmBeforeCall: profile.confirmBeforeCall,
    toolChoice: profile.toolChoice,
    parallelToolCalls: profile.parallelToolCalls,
    maxCallsPerTurn: profile.maxCallsPerTurn,
  };
}

function FunctionCallingEditor({
  profile,
  onFinished,
}: {
  profile: FunctionCallingProfile | null;
  onFinished: (message: string, selectId: string | null) => void;
}) {
  const [form, setForm] = useState<FunctionCallingInput>(() => (profile ? inputFrom(profile) : emptyInput()));
  const [loadedRevision, setLoadedRevision] = useState(profile ? profile.revision : 0);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const live = useInstructionStore((s) => (profile ? (s.functionCallingProfiles.find((item) => item.id === profile.id) ?? null) : null));
  const functionTools = useInstructionStore((s) => s.functionTools);
  const available = useMemo(() => availableToolNames(functionTools.map((tool) => tool.name)), [functionTools]);
  const sourceOf = useMemo(() => new Map(functionTools.map((tool) => [tool.name, tool.source] as const)), [functionTools]);
  const validation = validateFunctionCalling(form, available);
  const externallyChanged = live !== null && live.revision !== loadedRevision;

  const update = (patch: Partial<FunctionCallingInput>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };

  // 取消选择工具时, 同时从确认名单中移除, 保证确认名单是已选工具的子集。
  const toggleTool = (name: string) => {
    const selected = form.toolNames.includes(name);
    update({
      toolNames: selected ? form.toolNames.filter((item) => item !== name) : [...form.toolNames, name],
      confirmBeforeCall: selected ? form.confirmBeforeCall.filter((item) => item !== name) : form.confirmBeforeCall,
    });
  };

  const toggleConfirm = (name: string) =>
    update({
      confirmBeforeCall: form.confirmBeforeCall.includes(name)
        ? form.confirmBeforeCall.filter((item) => item !== name)
        : [...form.confirmBeforeCall, name],
    });

  const sourceLabel = (name: string): string => {
    if (BUILTIN_TOOL_NAMES.includes(name)) return "内置";
    return sourceOf.get(name) === "observed" ? "执行记录" : "用户添加";
  };

  const save = () => {
    setTouched(true);
    if (validation.errors.length > 0) {
      setNotice("请先修正上方的问题，配置未保存。");
      return;
    }
    const store = useInstructionStore.getState();
    if (profile === null) {
      const created = store.createFunctionCalling(form);
      if (created.ok) {
        onFinished(`已新建（版本 ${created.value.revision}）`, created.value.id);
        return;
      }
      setNotice(describeMutationError(created.error));
      return;
    }
    const updated = store.updateFunctionCalling(profile.id, loadedRevision, form);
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
    const removed = useInstructionStore.getState().removeFunctionCalling(profile.id, loadedRevision);
    if (removed.ok) {
      onFinished("已删除", null);
      return;
    }
    setConfirmDelete(false);
    setNotice(describeMutationError(removed.error));
  };

  return (
    <div data-testid="function-calling-editor" className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{profile === null ? "新建函数调用配置" : "编辑函数调用配置"}</h3>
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
          <input data-testid="function-calling-name" className={FIELD_CLASS} maxLength={INSTRUCTION_LIMITS.nameMax} value={form.name} onChange={(e) => update({ name: e.target.value })} />
        </label>
        <label className={LABEL_CLASS}>
          说明（可选）
          <input className={FIELD_CLASS} maxLength={INSTRUCTION_LIMITS.descriptionMax} value={form.description} onChange={(e) => update({ description: e.target.value })} />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-ink-dim">
          <input type="checkbox" checked={form.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          启用
        </label>
        <div className="md:col-span-2">
          <KindPicker value={form.defaultForKinds} onChange={(next) => update({ defaultForKinds: next })} testId="function-calling-kinds" />
        </div>

        <fieldset data-testid="function-calling-tools" className="space-y-1.5 md:col-span-2">
          <legend className="text-[11px] text-ink-dim">可用工具（点击选择；内置工具只读，其余见下方工具目录）</legend>
          <div className="flex flex-wrap gap-1.5">
            {available.map((name) => {
              const selected = form.toolNames.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  data-testid={`fc-tool-${name}`}
                  aria-pressed={selected}
                  onClick={() => toggleTool(name)}
                  className={`rounded border px-2 py-1 text-[11px] ${
                    selected ? "border-accent bg-accent/10 text-accent" : "border-line text-ink-dim hover:bg-bg-soft"
                  }`}
                >
                  <span className="font-mono">{name}</span>
                  <span className="ml-1 text-[10px] text-ink-mute">{sourceLabel(name)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {form.toolNames.length > 0 && (
          <fieldset data-testid="function-calling-confirm" className="space-y-1.5 md:col-span-2">
            <legend className="text-[11px] text-ink-dim">调用前需要确认的工具（只能从已选工具中选择，只会增加确认）</legend>
            <div className="flex flex-wrap gap-3">
              {form.toolNames.map((name) => (
                <label key={name} className="flex items-center gap-1.5 font-mono text-[11px] text-ink-dim">
                  <input type="checkbox" data-testid={`fc-confirm-${name}`} checked={form.confirmBeforeCall.includes(name)} onChange={() => toggleConfirm(name)} />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <label className={LABEL_CLASS}>
          工具选择策略
          <select data-testid="function-calling-tool-choice" className={FIELD_CLASS} value={form.toolChoice} onChange={(e) => update({ toolChoice: e.target.value as ToolChoice })}>
            {TOOL_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {TOOL_CHOICE_LABEL[choice]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          单轮最多调用次数（{INSTRUCTION_LIMITS.maxCallsMin}–{INSTRUCTION_LIMITS.maxCallsMax}）
          <input
            data-testid="function-calling-max-calls"
            type="number"
            min={INSTRUCTION_LIMITS.maxCallsMin}
            max={INSTRUCTION_LIMITS.maxCallsMax}
            value={form.maxCallsPerTurn}
            onChange={(e) => update({ maxCallsPerTurn: Number(e.target.value) })}
            className={FIELD_CLASS}
          />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-ink-dim md:col-span-2">
          <input type="checkbox" checked={form.parallelToolCalls} onChange={(e) => update({ parallelToolCalls: e.target.checked })} />
          允许同一轮并行调用多个工具
        </label>
      </div>

      <IssueList errors={touched ? validation.errors : []} warnings={validation.warnings} />
      <ExecutionNotice />

      {notice !== null && (
        <p data-testid="function-calling-editor-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="function-calling-save" onClick={save} disabled={touched && validation.errors.length > 0} className={PRIMARY_BUTTON}>
          保存
        </button>
        {profile !== null && (
          <button type="button" data-testid="function-calling-delete" onClick={remove} className={DANGER_BUTTON}>
            {confirmDelete ? "再次点击以确认删除" : "删除"}
          </button>
        )}
        <button type="button" onClick={() => setForm(emptyInput())} className={GHOST_BUTTON}>
          清空表单
        </button>
      </div>
    </div>
  );
}

export function FunctionCallingPanel() {
  const hydrated = useInstructionStoreHydrated();
  const items = useInstructionStore((s) => s.functionCallingProfiles);
  const persistenceError = useInstructionStore((s) => s.persistenceError);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!hydrated) return <LoadingCard testId="function-calling-loading" />;

  const current = selected !== null && selected !== "new" ? (items.find((item) => item.id === selected) ?? null) : null;
  const finish = (message: string, selectId: string | null) => {
    setNotice(message);
    setSelected(selectId);
  };

  return (
    <div data-testid="function-calling-panel" className="space-y-4">
      <ExecutionNotice />
      <PersistenceBanner message={persistenceError} />
      {notice !== null && (
        <p data-testid="function-calling-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-2">
          <button
            type="button"
            data-testid="function-calling-new"
            onClick={() => {
              setNotice(null);
              setSelected("new");
            }}
            className={`${GHOST_BUTTON} w-full`}
          >
            ＋ 新建函数调用配置
          </button>
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={`function-calling-item-${item.id}`}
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
                    {item.enabled ? "已启用" : "已停用"} · {item.toolNames.length} 个工具 · 版本 {item.revision}
                  </span>
                </button>
              </li>
            ))}
            {items.length === 0 && <li className="text-[11px] text-ink-mute">暂无函数调用配置。</li>}
          </ul>
        </aside>

        <section className="min-w-0">
          {selected === null && (
            <div className="rounded-xl border border-dashed border-line p-4 text-[11px] text-ink-mute">
              选择一条函数调用配置进行编辑，或新建一条。工具目录在下方。
            </div>
          )}
          {selected === "new" && <FunctionCallingEditor key="new" profile={null} onFinished={finish} />}
          {current !== null && <FunctionCallingEditor key={current.id} profile={current} onFinished={finish} />}
          {selected !== null && selected !== "new" && current === null && (
            <div className="rounded-xl border border-line p-4 text-[11px] text-warn">该配置已不存在。</div>
          )}
        </section>
      </div>

      <FunctionToolCatalog />
    </div>
  );
}
