"use client";

// 记忆条目编辑器 (FR-MU-010 / 011 / 023 / 041): 新建或修改一条本地草稿。
// 保存携带 revision (CAS); 冲突时保留草稿并提示 "重新载入"。
// 要件锚点 (FR-MU-023): 编号保存后不可修改; 压缩时保留编号与标题。

import { useMemo, useState } from "react";
import { IPA_PHASE_COLUMNS, IPA_SKILL_CATALOG } from "@/lib/ipa-skills/catalog";
import { useMemoryStore } from "@/lib/memory/store";
import { validateMemoryEntry } from "@/lib/memory/validation";
import { localIsoDate } from "@/lib/memory/calendar";
import { isValidRequirementCode, normalizeRequirementCode, requirementKindOf, requirementSkillIdFor } from "@/lib/memory/requirements";
import {
  DEFAULT_IMPORTANCE,
  MEMORY_KINDS,
  MEMORY_KIND_LABEL,
  MEMORY_LIMITS,
  MEMORY_REQUIREMENT_KIND_LABEL,
  MEMORY_SCOPE_LABEL,
  MEMORY_SCOPES,
  MEMORY_STATE_LABEL,
  MEMORY_STATES,
  MEMORY_TIMINGS,
  MEMORY_TIMING_HINT,
  MEMORY_TIMING_LABEL,
} from "@/lib/memory/types";
import type { MemoryEntry, MemoryEntryInput, MemoryTiming } from "@/lib/memory/types";
import { describeMemoryError, MemoryConflictBanner, MemoryIssueList } from "./shared";

export interface MemoryEntryEditorProps {
  /** null 表示新建。 */
  entry: MemoryEntry | null;
  /** 新建时的默认值 (例如备忘日历的所选日期、手账的所选流程与时间点)。 */
  initial?: Partial<MemoryEntryInput>;
  /** 保存或遗忘完成后调用 (父级据此关闭编辑器并显示消息)。 */
  onFinished: (message: string) => void;
  onCancel: () => void;
}

function defaultInput(initial?: Partial<MemoryEntryInput>): MemoryEntryInput {
  return {
    title: "",
    content: "",
    scope: "user_global",
    scopeRef: "",
    kind: "user",
    state: "draft",
    pinned: false,
    importance: DEFAULT_IMPORTANCE,
    calendarDate: localIsoDate(),
    expiresOn: null,
    ipaSkillId: null,
    timing: null,
    requirementCode: null,
    ...initial,
  };
}

function fromEntry(entry: MemoryEntry): MemoryEntryInput {
  return {
    title: entry.title,
    content: entry.content,
    scope: entry.scope,
    scopeRef: entry.scopeRef,
    kind: entry.kind,
    state: entry.state,
    pinned: entry.pinned,
    importance: entry.importance,
    calendarDate: entry.calendarDate,
    expiresOn: entry.expiresOn,
    ipaSkillId: entry.ipaSkillId,
    timing: entry.timing,
    requirementCode: entry.requirementCode,
  };
}

const FIELD_CLASS =
  "w-full rounded border border-line bg-bg-soft px-2 py-1.5 text-xs text-ink outline-none focus:border-accent";
const LABEL_CLASS = "block space-y-1 text-[11px] text-ink-dim";

export function MemoryEntryEditor({ entry, initial, onFinished, onCancel }: MemoryEntryEditorProps) {
  const [draft, setDraft] = useState<MemoryEntryInput>(() => (entry ? fromEntry(entry) : defaultInput(initial)));
  const [loadedRevision, setLoadedRevision] = useState(entry ? entry.revision : 0);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 实时读取条目, 以便感知其他标签页的修改 (不以快照代替当前事实)。
  const live = useMemoryStore((s) => (entry ? (s.entries.find((item) => item.id === entry.id) ?? null) : null));
  const issues = useMemo(() => validateMemoryEntry(draft), [draft]);
  const externallyChanged = live !== null && live.revision !== loadedRevision;

  // 已保存的锚点编号不可修改 (FR-MU-023)。
  const requirementLocked = entry !== null && entry.requirementCode !== null;
  const code = draft.requirementCode ?? null;
  const codeFilled = code !== null;
  const codeValid = code !== null && isValidRequirementCode(code);

  const update = (patch: Partial<MemoryEntryInput>) => {
    setTouched(true);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const handleSave = () => {
    setTouched(true);
    if (issues.length > 0) {
      setNotice("请先修正上方的校验问题。");
      return;
    }
    const store = useMemoryStore.getState();
    if (entry === null) {
      const created = store.createEntry(draft);
      if (created.ok) {
        onFinished(`已新增（revision ${created.value.revision}）`);
        return;
      }
      if (created.error.code === "revision_conflict") setConflictRevision(created.error.currentRevision);
      setNotice(describeMemoryError(created.error));
      return;
    }
    const updated = store.updateEntry(entry.id, loadedRevision, draft);
    if (updated.ok) {
      setLoadedRevision(updated.value.revision);
      setConflictRevision(null);
      setNotice(`已保存（revision ${updated.value.revision}）`);
      return;
    }
    if (updated.error.code === "revision_conflict") setConflictRevision(updated.error.currentRevision);
    setNotice(describeMemoryError(updated.error));
  };

  const handleReload = () => {
    if (entry === null) return;
    const latest = useMemoryStore.getState().entries.find((item) => item.id === entry.id);
    if (!latest) {
      setNotice("该条目已不存在，请关闭编辑器。");
      return;
    }
    setDraft(fromEntry(latest));
    setLoadedRevision(latest.revision);
    setConflictRevision(null);
    setTouched(false);
    setNotice("已重新载入最新版本；未保存的草稿已被替换。");
  };

  const handleDelete = () => {
    if (entry === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const removed = useMemoryStore.getState().removeEntry(entry.id, loadedRevision);
    if (removed.ok) {
      onFinished("已遗忘（仅本地删除，不返回任何 owner 回执）");
      return;
    }
    if (removed.error.code === "revision_conflict") setConflictRevision(removed.error.currentRevision);
    setConfirmDelete(false);
    setNotice(describeMemoryError(removed.error));
  };

  const handleBindRequirementSkill = () => {
    if (code === null || !codeValid) return;
    const skillId = requirementSkillIdFor(requirementKindOf(code));
    if (skillId === null) {
      setNotice("未找到对应的要件定义流程，请手动选择。");
      return;
    }
    update({ ipaSkillId: skillId, timing: draft.timing ?? "main" });
  };

  const requirementHint = !codeFilled
    ? "未设置编号：这是普通记忆条目，压缩时按重要度与时间处理。"
    : !codeValid
      ? "编号格式须为 FR-XX-000 或 NFR-XX-00（2–4 位大写字母）。"
      : `${MEMORY_REQUIREMENT_KIND_LABEL[requirementKindOf(draft.requirementCode ?? "")]}锚点：压缩时保留编号与标题，正文最后压缩。${requirementLocked ? "编号已保存，不可修改。" : "保存后编号不可修改。"}`;

  return (
    <div data-testid="memory-entry-editor" className="space-y-3 rounded-xl border border-line bg-bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{entry === null ? "新增记忆草稿" : "编辑记忆草稿"}</h3>
        <button type="button" data-testid="memory-editor-close" onClick={onCancel} className="text-[11px] text-ink-mute hover:text-ink">
          关闭
        </button>
      </div>

      {externallyChanged && (
        <MemoryConflictBanner onReload={handleReload}>
          该条目已被其他窗口修改（当前 revision {live?.revision}，你打开时为 {loadedRevision}）。草稿已保留，可选择重新载入。
        </MemoryConflictBanner>
      )}
      {conflictRevision !== null && !externallyChanged && entry !== null && (
        <MemoryConflictBanner onReload={handleReload}>
          保存被拒绝：已被其他窗口修改（当前 revision {conflictRevision}）。草稿已保留。
        </MemoryConflictBanner>
      )}

      {touched && <MemoryIssueList issues={issues} />}

      <div className="grid gap-3 md:grid-cols-2">
        <label className={`${LABEL_CLASS} md:col-span-2`}>
          标题
          <input data-testid="memory-title" className={FIELD_CLASS} value={draft.title} maxLength={200} onChange={(e) => update({ title: e.target.value })} />
        </label>
        <label className={`${LABEL_CLASS} md:col-span-2`}>
          正文（不要写入密钥、令牌或凭据）
          <textarea
            data-testid="memory-content"
            rows={5}
            className={`${FIELD_CLASS} font-mono`}
            value={draft.content}
            onChange={(e) => update({ content: e.target.value })}
          />
          <span data-testid="memory-content-count" className="block text-right text-[10px] text-ink-mute">
            {draft.content.length} / {MEMORY_LIMITS.contentMax}
          </span>
        </label>
        <label className={LABEL_CLASS}>
          作用域
          <select data-testid="memory-scope" className={FIELD_CLASS} value={draft.scope} onChange={(e) => update({ scope: e.target.value as MemoryEntryInput["scope"] })}>
            {MEMORY_SCOPES.map((scope) => (
              <option key={scope} value={scope}>
                {MEMORY_SCOPE_LABEL[scope]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          作用域标识（文本，暂不校验）
          <input data-testid="memory-scope-ref" className={FIELD_CLASS} value={draft.scopeRef} onChange={(e) => update({ scopeRef: e.target.value })} />
        </label>
        <label className={LABEL_CLASS}>
          类型
          <select data-testid="memory-kind" className={FIELD_CLASS} value={draft.kind} onChange={(e) => update({ kind: e.target.value as MemoryEntryInput["kind"] })}>
            {MEMORY_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {MEMORY_KIND_LABEL[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          本地状态
          <select data-testid="memory-state" className={FIELD_CLASS} value={draft.state} onChange={(e) => update({ state: e.target.value as MemoryEntryInput["state"] })}>
            {MEMORY_STATES.map((state) => (
              <option key={state} value={state}>
                {MEMORY_STATE_LABEL[state]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          重要度（1–5，数值越小越先被压缩）
          <select
            data-testid="memory-importance"
            className={FIELD_CLASS}
            value={draft.importance}
            onChange={(e) => update({ importance: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5].map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          日历日期
          <input data-testid="memory-calendar-date" type="date" className={FIELD_CLASS} value={draft.calendarDate} onChange={(e) => update({ calendarDate: e.target.value })} />
        </label>
        <label className={LABEL_CLASS}>
          过期日期（可选）
          <input
            data-testid="memory-expires-on"
            type="date"
            className={FIELD_CLASS}
            value={draft.expiresOn ?? ""}
            onChange={(e) => update({ expiresOn: e.target.value === "" ? null : e.target.value })}
          />
        </label>
        <label className={`${LABEL_CLASS} md:col-span-2`}>
          生效的 IPA 流程（未选择即为全局）
          <select
            data-testid="memory-ipa-skill"
            className={FIELD_CLASS}
            value={draft.ipaSkillId ?? ""}
            onChange={(e) => {
              const value = e.target.value === "" ? null : e.target.value;
              update({ ipaSkillId: value, timing: value === null ? null : (draft.timing ?? "main") });
            }}
          >
            <option value="">未绑定（全局）</option>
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
        </label>
        <fieldset className="md:col-span-2 space-y-1.5">
          <legend className="text-[11px] text-ink-dim">流程内的生效时间点（仅绑定流程时可选）</legend>
          <div role="radiogroup" aria-label="生效时间点" className="flex flex-wrap gap-2">
            {MEMORY_TIMINGS.map((timing: MemoryTiming) => (
              <label
                key={timing}
                className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] ${
                  draft.ipaSkillId === null ? "border-line/50 text-ink-mute" : "border-line text-ink"
                }`}
              >
                <input
                  type="radio"
                  name="memory-timing"
                  data-testid={`memory-timing-${timing}`}
                  value={timing}
                  checked={draft.timing === timing}
                  disabled={draft.ipaSkillId === null}
                  onChange={() => update({ timing })}
                />
                {MEMORY_TIMING_LABEL[timing]}
                <span className="text-[10px] text-ink-mute">{MEMORY_TIMING_HINT[timing]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset data-testid="memory-requirement-block" className="md:col-span-2 space-y-1.5 rounded-lg border border-line/60 p-2">
          <legend className="px-1 text-[11px] text-ink-dim">要件锚点（可选；编号形如 FR-MU-020 / NFR-MU-01）</legend>
          <div className="flex flex-wrap items-end gap-2">
            <label className={`${LABEL_CLASS} min-w-[12rem] flex-1`}>
              要件编号
              <input
                data-testid="memory-requirement-code"
                className={`${FIELD_CLASS} font-mono`}
                value={draft.requirementCode ?? ""}
                disabled={requirementLocked}
                placeholder="FR-XX-000 / NFR-XX-00"
                onChange={(e) => update({ requirementCode: e.target.value.trim() === "" ? null : normalizeRequirementCode(e.target.value) })}
              />
            </label>
            <button
              type="button"
              data-testid="memory-bind-requirement-skill"
              disabled={!codeValid}
              onClick={handleBindRequirementSkill}
              className="rounded border border-line px-2 py-1.5 text-[11px] text-ink hover:bg-bg-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              绑定到对应的要件定义流程
            </button>
          </div>
          <p data-testid="memory-requirement-hint" className="text-[10px] text-ink-mute">
            {requirementHint}
          </p>
        </fieldset>
        <div className="md:col-span-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-dim">
          <label className="flex items-center gap-1.5">
            <input data-testid="memory-pinned" type="checkbox" checked={draft.pinned} onChange={(e) => update({ pinned: e.target.checked })} />
            固定（压缩时跳过）
          </label>
        </div>
      </div>

      {entry !== null && entry.history.length > 0 && (
        <div data-testid="memory-history" className="rounded-lg border border-line bg-bg-soft/60 p-2">
          <p className="mb-1 text-[11px] font-semibold text-ink">修订历史（最近 {entry.history.length} 条）</p>
          <ul className="space-y-1">
            {[...entry.history].reverse().map((item) => (
              <li key={item.revision} data-testid={`memory-history-item-${item.revision}`} className="text-[10px] text-ink-dim">
                revision {item.revision} · {item.savedAt.slice(0, 16).replace("T", " ")} · {item.content.slice(0, 60)}
                {item.content.length > 60 ? "…" : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      {notice !== null && (
        <p data-testid="memory-editor-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="memory-save"
          onClick={handleSave}
          disabled={touched && issues.length > 0}
          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
        >
          保存草稿
        </button>
        {entry !== null && (
          <button
            type="button"
            data-testid="memory-delete"
            onClick={handleDelete}
            className="rounded-lg border border-err/50 px-3 py-1.5 text-xs text-err hover:bg-err/10"
          >
            {confirmDelete ? "再次点击以确认遗忘" : "遗忘（本地删除）"}
          </button>
        )}
      </div>
    </div>
  );
}
