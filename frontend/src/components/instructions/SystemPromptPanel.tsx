"use client";

// 系统提示词配置 (FR-IP-010 / 011): 列表 + 编辑器。保存携带 revision (CAS)。
// 正文作为任务层系统提示词参与快照预览; 执行未接入, 不会发送给模型。

import { useState } from "react";
import { useInstructionStore, useInstructionStoreHydrated } from "@/lib/instructions/store";
import { INSTRUCTION_LIMITS } from "@/lib/instructions/types";
import type { SystemPromptInput, SystemPromptProfile } from "@/lib/instructions/types";
import { validateSystemPrompt } from "@/lib/instructions/validation";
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

function emptyInput(): SystemPromptInput {
  return { name: "", description: "", content: "", enabled: true, defaultForKinds: [] };
}

function inputFrom(profile: SystemPromptProfile): SystemPromptInput {
  return {
    name: profile.name,
    description: profile.description,
    content: profile.content,
    enabled: profile.enabled,
    defaultForKinds: profile.defaultForKinds,
  };
}

function SystemPromptEditor({
  profile,
  onFinished,
}: {
  profile: SystemPromptProfile | null;
  onFinished: (message: string, selectId: string | null) => void;
}) {
  const [form, setForm] = useState<SystemPromptInput>(() => (profile ? inputFrom(profile) : emptyInput()));
  const [loadedRevision, setLoadedRevision] = useState(profile ? profile.revision : 0);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const live = useInstructionStore((s) => (profile ? (s.systemPrompts.find((item) => item.id === profile.id) ?? null) : null));
  const referenceCount = useInstructionStore(
    (s) =>
      Object.values(s.bindings).filter(
        (record) => record.selection.systemPrompt.mode === "profile" && record.selection.systemPrompt.profileId === profile?.id,
      ).length,
  );
  const validation = validateSystemPrompt(form);
  const externallyChanged = live !== null && live.revision !== loadedRevision;

  const update = (patch: Partial<SystemPromptInput>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };

  const save = () => {
    setTouched(true);
    if (validation.errors.length > 0) {
      setNotice("请先修正上方的问题，配置未保存。");
      return;
    }
    const store = useInstructionStore.getState();
    if (profile === null) {
      const created = store.createSystemPrompt(form);
      if (created.ok) {
        onFinished(`已新建（版本 ${created.value.revision}）`, created.value.id);
        return;
      }
      setNotice(describeMutationError(created.error));
      return;
    }
    const updated = store.updateSystemPrompt(profile.id, loadedRevision, form);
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
    const removed = useInstructionStore.getState().removeSystemPrompt(profile.id, loadedRevision);
    if (removed.ok) {
      onFinished("已删除", null);
      return;
    }
    setConfirmDelete(false);
    setNotice(describeMutationError(removed.error));
  };

  return (
    <div data-testid="system-prompt-editor" className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{profile === null ? "新建系统提示词" : "编辑系统提示词"}</h3>
        {profile !== null && (
          <span data-testid="system-prompt-reference-count" className="text-[11px] text-ink-mute">
            被 {referenceCount} 个任务卡选用 · 版本 {loadedRevision}
          </span>
        )}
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
          <input data-testid="system-prompt-name" className={FIELD_CLASS} maxLength={INSTRUCTION_LIMITS.nameMax} value={form.name} onChange={(e) => update({ name: e.target.value })} />
        </label>
        <label className={LABEL_CLASS}>
          说明（可选）
          <input data-testid="system-prompt-description" className={FIELD_CLASS} maxLength={INSTRUCTION_LIMITS.descriptionMax} value={form.description} onChange={(e) => update({ description: e.target.value })} />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-ink-dim md:col-span-2">
          <input data-testid="system-prompt-enabled" type="checkbox" checked={form.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          启用（停用后不会作为默认，也不能被新的任务卡选择）
        </label>
        <div className="md:col-span-2">
          <KindPicker value={form.defaultForKinds} onChange={(next) => update({ defaultForKinds: next })} testId="system-prompt-kinds" />
        </div>
        <label className={`${LABEL_CLASS} md:col-span-2`}>
          正文（任务层系统提示词；不要写入密钥、令牌或凭据）
          <textarea
            data-testid="system-prompt-content"
            rows={12}
            className={`${FIELD_CLASS} font-mono`}
            value={form.content}
            onChange={(e) => update({ content: e.target.value })}
          />
          <span data-testid="system-prompt-content-count" className="block text-right text-[10px] text-ink-mute">
            {form.content.length} / {INSTRUCTION_LIMITS.systemPromptMax}
          </span>
        </label>
      </div>

      <IssueList errors={touched ? validation.errors : []} warnings={validation.warnings} />
      <ExecutionNotice />

      {notice !== null && (
        <p data-testid="system-prompt-editor-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="system-prompt-save" onClick={save} disabled={touched && validation.errors.length > 0} className={PRIMARY_BUTTON}>
          保存
        </button>
        {profile !== null && (
          <button type="button" data-testid="system-prompt-delete" onClick={remove} className={DANGER_BUTTON}>
            {confirmDelete ? "再次点击以确认删除" : "删除"}
          </button>
        )}
      </div>
    </div>
  );
}

export function SystemPromptPanel() {
  const hydrated = useInstructionStoreHydrated();
  const items = useInstructionStore((s) => s.systemPrompts);
  const persistenceError = useInstructionStore((s) => s.persistenceError);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!hydrated) return <LoadingCard testId="system-prompt-loading" />;

  const current = selected !== null && selected !== "new" ? (items.find((item) => item.id === selected) ?? null) : null;
  const finish = (message: string, selectId: string | null) => {
    setNotice(message);
    setSelected(selectId);
  };

  return (
    <div data-testid="system-prompt-panel" className="space-y-4">
      <ExecutionNotice />
      <PersistenceBanner message={persistenceError} />
      {notice !== null && (
        <p data-testid="system-prompt-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-2">
          <button
            type="button"
            data-testid="system-prompt-new"
            onClick={() => {
              setNotice(null);
              setSelected("new");
            }}
            className={`${GHOST_BUTTON} w-full`}
          >
            ＋ 新建系统提示词
          </button>
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={`system-prompt-item-${item.id}`}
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
                    {item.enabled ? "已启用" : "已停用"} · 版本 {item.revision}
                  </span>
                </button>
              </li>
            ))}
            {items.length === 0 && <li className="text-[11px] text-ink-mute">暂无系统提示词。</li>}
          </ul>
        </aside>

        <section className="min-w-0">
          {selected === null && (
            <div className="rounded-xl border border-dashed border-line p-4 text-[11px] text-ink-mute">
              选择一条系统提示词进行编辑，或新建一条。任务卡可以在其详情中选择它。
            </div>
          )}
          {selected === "new" && <SystemPromptEditor key="new" profile={null} onFinished={finish} />}
          {current !== null && <SystemPromptEditor key={current.id} profile={current} onFinished={finish} />}
          {selected !== null && selected !== "new" && current === null && (
            <div className="rounded-xl border border-line p-4 text-[11px] text-warn">该配置已不存在。</div>
          )}
        </section>
      </div>
    </div>
  );
}
