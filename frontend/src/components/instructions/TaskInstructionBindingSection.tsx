"use client";

// 任务卡的指令绑定 (FR-IP-040 / 041 / 050)。显示在任务卡详情抽屉的"详情"页签中, 仅用于已有任务卡。
// 每个模块可选: 跟随类型默认 / 不使用 / 指定配置。指定的配置停用或已删除时, 该任务卡被阻止, 不会回退到默认。
// 快照预览只组装配置: 不发送给模型, 不执行工具; 执行适配器未接入, 状态诚实标注为未接入。

import { useMemo, useState } from "react";
import { resolveBinding } from "@/lib/instructions/resolve";
import type { BindingResolution, ResolutionBlocker, ResolutionStatus, ResolutionWarning } from "@/lib/instructions/resolve";
import { buildInstructionSnapshot } from "@/lib/instructions/snapshot";
import type { InstructionSnapshot, SnapshotLayerKey, SnapshotLayerStatus } from "@/lib/instructions/snapshot";
import { useInstructionStore, useInstructionStoreHydrated } from "@/lib/instructions/store";
import type {
  InstructionLibrary,
  ProfileBase,
  ProfileSelection,
  TaskInstructionBinding,
  TaskKind,
} from "@/lib/instructions/types";
import { inheritAllBinding } from "@/lib/instructions/types";
import {
  describeMutationError,
  FIELD_CLASS,
  GHOST_BUTTON,
  LABEL_CLASS,
  LoadingCard,
  PersistenceBanner,
  PRIMARY_BUTTON,
} from "./shared";

type ModuleKey = "systemPrompt" | "functionCalling" | "turnGuidance";

const MODULE_ROWS: ReadonlyArray<{ key: ModuleKey; testId: string; label: string }> = [
  { key: "systemPrompt", testId: "system-prompt", label: "系统提示词" },
  { key: "functionCalling", testId: "function-calling", label: "函数调用" },
  { key: "turnGuidance", testId: "turn-guidance", label: "每轮引导" },
];

const VALUE_INHERIT = "inherit";
const VALUE_NONE = "none";
const VALUE_PROFILE_PREFIX = "profile:";

function encodeSelection(selection: ProfileSelection): string {
  if (selection.mode === "profile") return `${VALUE_PROFILE_PREFIX}${selection.profileId}`;
  return selection.mode === "none" ? VALUE_NONE : VALUE_INHERIT;
}

function decodeSelection(value: string): ProfileSelection {
  if (value === VALUE_NONE) return { mode: "none" };
  if (value.startsWith(VALUE_PROFILE_PREFIX)) {
    return { mode: "profile", profileId: value.slice(VALUE_PROFILE_PREFIX.length) };
  }
  return { mode: "inherit" };
}

function withSelection(binding: TaskInstructionBinding, key: ModuleKey, selection: ProfileSelection): TaskInstructionBinding {
  switch (key) {
    case "systemPrompt":
      return { ...binding, systemPrompt: selection };
    case "functionCalling":
      return { ...binding, functionCalling: selection };
    case "turnGuidance":
      return { ...binding, turnGuidance: selection };
  }
}

const RESOLUTION_STATUS_TEXT: Record<ResolutionStatus, string> = {
  none: "不使用",
  explicit: "指定",
  default: "跟随默认",
  no_default: "没有默认配置",
  blocked: "已阻止",
};

const BLOCKER_TEXT: Record<ResolutionBlocker, string> = {
  missing_profile: "指定的配置已不存在。本任务卡会被阻止，不会回退到默认，请重新选择。",
  disabled_profile: "指定的配置已停用。本任务卡会被阻止，不会回退到默认，请重新选择或重新启用。",
};

const WARNING_TEXT: Record<ResolutionWarning, string> = {
  multiple_defaults: "存在多个默认配置，按最近更新的一个选取。",
};

const LAYER_LABEL: Record<SnapshotLayerKey, string> = {
  platform_guard: "平台守卫",
  repo_policy: "仓库策略",
  agent_base: "Agent 基础提示词",
  task_system_prompt: "任务层系统提示词",
  tool_policy: "工具策略",
  turn_guidance: "每轮引导",
};

const LAYER_STATUS_TEXT: Record<SnapshotLayerStatus, string> = {
  fixed_outside_scope: "固定，不在本配置范围内",
  referenced: "仅引用",
  included: "已包含",
  per_turn: "逐轮注入",
  not_selected: "未选择",
};

interface ResolutionLike {
  status: ResolutionStatus;
  profile: { name: string } | null;
  blocker: ResolutionBlocker | null;
  warnings: ResolutionWarning[];
}

function ResolutionLine({ label, resolution, testId }: { label: string; resolution: ResolutionLike; testId: string }) {
  const head =
    resolution.profile !== null
      ? `${RESOLUTION_STATUS_TEXT[resolution.status]}：${resolution.profile.name}`
      : RESOLUTION_STATUS_TEXT[resolution.status];
  return (
    <li data-testid={`task-binding-resolution-${testId}`} data-status={resolution.status} className="space-y-0.5">
      <p className="text-[11px] text-ink-dim">
        <span className="font-semibold text-ink">{label}</span> · {head}
      </p>
      {resolution.blocker !== null && <p className="text-[11px] text-err">{BLOCKER_TEXT[resolution.blocker]}</p>}
      {resolution.warnings.map((warning) => (
        <p key={warning} className="text-[11px] text-warn">
          {WARNING_TEXT[warning]}
        </p>
      ))}
    </li>
  );
}

function SnapshotPreview({ snapshot }: { snapshot: InstructionSnapshot }) {
  return (
    <div data-testid="task-binding-preview" className="space-y-2 rounded-lg border border-line bg-bg-soft/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="text-[11px] font-semibold text-ink">快照预览（仅组装，未执行）</h5>
        <span
          data-testid="task-binding-validity"
          className={snapshot.validity === "valid" ? "text-[10px] text-ink-dim" : "text-[10px] text-err"}
        >
          {snapshot.validity === "valid" ? "校验通过" : "已阻止，请先修正上方的绑定"}
        </span>
      </div>
      <ul className="space-y-0.5">
        {snapshot.layers.map((layer) => (
          <li key={layer.layer} data-testid={`task-binding-layer-${layer.layer}`} className="text-[11px] text-ink-dim">
            <span className="font-semibold text-ink">{LAYER_LABEL[layer.layer]}</span> · {LAYER_STATUS_TEXT[layer.status]}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-ink-dim">
        系统提示词：{snapshot.system === null ? "未选择" : `${snapshot.system.length} 字符`}
      </p>
      {snapshot.system !== null && <p className="truncate text-[10px] text-ink-mute">{snapshot.system.slice(0, 160)}</p>}
      <p className="text-[11px] text-ink-dim">
        工具：{snapshot.tools.length === 0 ? "未选择" : snapshot.tools.join("、")}
      </p>
      <p className="text-[11px] text-ink-dim">
        每轮引导：
        {snapshot.turnGuidance === null
          ? "未选择"
          : `${snapshot.turnGuidance.rules.length} 条规则，预算 ${snapshot.turnGuidance.budgetChars} 字`}
      </p>
      <p data-testid="task-binding-execution" className="text-[11px] text-warn">
        执行状态：{snapshot.execution.reason}
      </p>
    </div>
  );
}

function TaskInstructionBindingEditor({ workItemId, kind }: { workItemId: string; kind: TaskKind }) {
  const record = useInstructionStore((s) => s.bindings[workItemId] ?? null);
  const systemPrompts = useInstructionStore((s) => s.systemPrompts);
  const functionCallingProfiles = useInstructionStore((s) => s.functionCallingProfiles);
  const turnGuidanceProfiles = useInstructionStore((s) => s.turnGuidanceProfiles);
  const functionTools = useInstructionStore((s) => s.functionTools);
  const persistenceError = useInstructionStore((s) => s.persistenceError);

  const liveRevision = record ? record.revision : 0;
  const savedSelection: TaskInstructionBinding = record ? record.selection : inheritAllBinding();
  const [loadedRevision, setLoadedRevision] = useState(liveRevision);
  const [draft, setDraft] = useState<TaskInstructionBinding>(savedSelection);
  const [notice, setNotice] = useState<string | null>(null);

  const library: InstructionLibrary = useMemo(
    () => ({ systemPrompts, functionCallingProfiles, turnGuidanceProfiles, functionTools }),
    [systemPrompts, functionCallingProfiles, turnGuidanceProfiles, functionTools],
  );
  const resolution: BindingResolution = useMemo(() => resolveBinding(draft, kind, library), [draft, kind, library]);
  const snapshot = useMemo(
    () => buildInstructionSnapshot({ taskKind: kind, binding: draft, library }),
    [draft, kind, library],
  );

  const externallyChanged = liveRevision !== loadedRevision;
  const dirty = MODULE_ROWS.some((row) => encodeSelection(draft[row.key]) !== encodeSelection(savedSelection[row.key]));
  const optionSources: Record<ModuleKey, ReadonlyArray<Pick<ProfileBase, "id" | "name" | "enabled">>> = {
    systemPrompt: systemPrompts,
    functionCalling: functionCallingProfiles,
    turnGuidance: turnGuidanceProfiles,
  };

  const save = () => {
    const result = useInstructionStore.getState().setTaskBinding(workItemId, loadedRevision, draft);
    if (result.ok) {
      setLoadedRevision(result.value.revision);
      setNotice(`已保存绑定（版本 ${result.value.revision}）`);
      return;
    }
    setNotice(describeMutationError(result.error));
  };

  const reload = () => {
    const latest = useInstructionStore.getState().bindings[workItemId] ?? null;
    setDraft(latest ? latest.selection : inheritAllBinding());
    setLoadedRevision(latest ? latest.revision : 0);
    setNotice("已重新载入最新绑定；草稿已被替换。");
  };

  return (
    <section data-testid="task-binding-section" className="space-y-3 rounded-lg border border-line/60 p-3">
      <div className="space-y-0.5">
        <h4 className="text-xs font-semibold text-ink">指令绑定</h4>
        <p className="text-[11px] text-ink-dim">为本任务卡选择系统提示词、函数调用与每轮引导。绑定只保存在本浏览器中。</p>
      </div>

      <PersistenceBanner message={persistenceError} />

      {externallyChanged && (
        <div
          data-testid="task-binding-conflict"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[11px] text-warn"
        >
          <span>该任务卡的绑定已被其他窗口修改（当前版本 {liveRevision}，你打开时为 {loadedRevision}）。</span>
          <button type="button" onClick={reload} className="font-semibold underline">
            重新载入
          </button>
        </div>
      )}

      <div className="grid gap-2 md:grid-cols-3">
        {MODULE_ROWS.map((row) => {
          const selection = draft[row.key];
          const list = optionSources[row.key];
          const missing = selection.mode === "profile" && !list.some((item) => item.id === selection.profileId);
          return (
            <label key={row.key} className={LABEL_CLASS}>
              {row.label}
              <select
                data-testid={`task-binding-select-${row.testId}`}
                className={FIELD_CLASS}
                value={encodeSelection(selection)}
                onChange={(e) => {
                  const next = decodeSelection(e.target.value);
                  setDraft((current) => withSelection(current, row.key, next));
                }}
              >
                <option value={VALUE_INHERIT}>跟随类型默认</option>
                <option value={VALUE_NONE}>不使用</option>
                {list.map((item) => (
                  <option key={item.id} value={`${VALUE_PROFILE_PREFIX}${item.id}`}>
                    {item.enabled ? item.name : `${item.name}（已停用）`}
                  </option>
                ))}
                {missing && <option value={encodeSelection(selection)}>已不存在的配置</option>}
              </select>
            </label>
          );
        })}
      </div>

      <ul className="space-y-1.5" data-testid="task-binding-resolution">
        <ResolutionLine label="系统提示词" resolution={resolution.systemPrompt} testId="system-prompt" />
        <ResolutionLine label="函数调用" resolution={resolution.functionCalling} testId="function-calling" />
        <ResolutionLine label="每轮引导" resolution={resolution.turnGuidance} testId="turn-guidance" />
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="task-binding-save"
          onClick={save}
          disabled={!dirty || externallyChanged}
          className={PRIMARY_BUTTON}
        >
          保存绑定
        </button>
        <button
          type="button"
          data-testid="task-binding-reset"
          onClick={() => setDraft(savedSelection)}
          disabled={!dirty}
          className={GHOST_BUTTON}
        >
          撤销未保存的更改
        </button>
        {dirty && <span className="text-[11px] text-warn">有未保存的更改</span>}
      </div>

      {notice !== null && (
        <p data-testid="task-binding-notice" className="text-[11px] text-ink-dim">
          {notice}
        </p>
      )}

      <SnapshotPreview snapshot={snapshot} />
    </section>
  );
}

/** 任务卡绑定区。等待本地配置水合后再挂载编辑器, 避免把未水合的初始值误判为"已被其他窗口修改"。 */
export function TaskInstructionBindingSection({ workItemId, kind }: { workItemId: string; kind: TaskKind }) {
  const hydrated = useInstructionStoreHydrated();
  if (!hydrated) return <LoadingCard testId="task-binding-loading" />;
  return <TaskInstructionBindingEditor workItemId={workItemId} kind={kind} />;
}
