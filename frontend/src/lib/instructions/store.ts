// =====================================================================
// 指令配置存储 (FR-IP-040 / 011 / 022 / 060)
// =====================================================================
// - 持久化到 localStorage, 键 star-instructions:v1 (仅本浏览器; 服务端同步未接入)。
// - 所有配置写入携带 revision 做 CAS; 版本不一致返回 revision_conflict, 状态保持不变。
// - 用户添加与执行记录汇总的工具 (functionTools) 与配置同库保存, 内置工具不入库;
//   被函数调用配置引用的工具不可删除, 也不可改名 (tool_in_use)。
// - 其他标签页写入后, 通过 storage 事件重新载入 (不使用固定周期轮询)。
// - 写入失败时在 persistenceError 中给出提示, 不静默假装保存成功。
// =====================================================================

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { registerTenantScopedStore } from "@/lib/security/tenantScopedStorage";
import {
  createSafeLocalStorage,
  installCrossTabSync,
  LOCAL_PERSIST_FAILURE_TEXT,
  useStoreHydrated,
} from "@/lib/persistence/localPersist";
import {
  checkRevision,
  functionProfileIdsReferencingTool,
  isNameTaken,
  mutationFail,
  mutationOk,
  newProfileId,
  normalizeFunctionCallingInput,
  normalizeSystemPromptInput,
  normalizeTurnGuidanceInput,
  replaceById,
} from "./profiles";
import type { MutationResult } from "./profiles";
import { availableToolNames } from "./toolCatalog";
import {
  applyToolCallImport,
  normalizeSchemaText,
  parseToolCallLog,
  TOOL_ENTRY_LIMITS,
  validateToolEntry,
} from "./toolEntries";
import type { FunctionToolEntry, ToolEntryInput, ToolImportOutcome } from "./toolEntries";
import type {
  FunctionCallingInput,
  FunctionCallingProfile,
  InstructionModule,
  ProfileSelection,
  SystemPromptInput,
  SystemPromptProfile,
  TaskBindingRecord,
  TaskInstructionBinding,
  TurnGuidanceInput,
  TurnGuidanceProfile,
} from "./types";
import { validateFunctionCalling, validateSystemPrompt, validateTurnGuidance } from "./validation";

export const INSTRUCTION_STORAGE_KEY = "star-instructions:v1";
const STORAGE_VERSION = 1;

export interface InstructionStoreData {
  systemPrompts: SystemPromptProfile[];
  functionCallingProfiles: FunctionCallingProfile[];
  turnGuidanceProfiles: TurnGuidanceProfile[];
  /** 用户添加与执行记录汇总的函数工具 (内置工具不在此保存)。 */
  functionTools: FunctionToolEntry[];
  /** 按任务卡 (WorkItem) id 存放的绑定记录。缺省视为 revision 0 + 全部跟随默认。 */
  bindings: Record<string, TaskBindingRecord>;
}

export interface InstructionStoreActions {
  createSystemPrompt: (input: SystemPromptInput) => MutationResult<SystemPromptProfile>;
  updateSystemPrompt: (id: string, expectedRevision: number, input: SystemPromptInput) => MutationResult<SystemPromptProfile>;
  removeSystemPrompt: (id: string, expectedRevision: number) => MutationResult<null>;
  createFunctionCalling: (input: FunctionCallingInput) => MutationResult<FunctionCallingProfile>;
  updateFunctionCalling: (
    id: string,
    expectedRevision: number,
    input: FunctionCallingInput,
  ) => MutationResult<FunctionCallingProfile>;
  removeFunctionCalling: (id: string, expectedRevision: number) => MutationResult<null>;
  createFunctionTool: (input: ToolEntryInput) => MutationResult<FunctionToolEntry>;
  updateFunctionTool: (id: string, expectedRevision: number, input: ToolEntryInput) => MutationResult<FunctionToolEntry>;
  removeFunctionTool: (id: string, expectedRevision: number) => MutationResult<null>;
  /** 从用户导入的执行记录汇总工具调用; 不改变工具版本号 (计数不是用户编辑的内容)。 */
  importToolCallLog: (text: string) => ToolImportOutcome;
  createTurnGuidance: (input: TurnGuidanceInput) => MutationResult<TurnGuidanceProfile>;
  updateTurnGuidance: (id: string, expectedRevision: number, input: TurnGuidanceInput) => MutationResult<TurnGuidanceProfile>;
  removeTurnGuidance: (id: string, expectedRevision: number) => MutationResult<null>;
  setTaskBinding: (
    workItemId: string,
    expectedRevision: number,
    binding: TaskInstructionBinding,
  ) => MutationResult<TaskBindingRecord>;
  /** 删除任务卡时清除其绑定记录 (无修订检查: 卡片已不存在)。未清除的孤儿绑定会永久阻止所选配置被删除。 */
  forgetTaskBinding: (workItemId: string) => void;
}

export interface InstructionStoreState extends InstructionStoreData, InstructionStoreActions {
  /** 非空时表示最近一次本地写入失败, 界面须显示该提示。 */
  persistenceError: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function selectionFor(binding: TaskInstructionBinding, module: InstructionModule): ProfileSelection {
  if (module === "system_prompt") return binding.systemPrompt;
  if (module === "function_calling") return binding.functionCalling;
  return binding.turnGuidance;
}

/** 引用某配置的任务卡 id 列表 (用于删除保护)。 */
export function workItemIdsReferencing(
  bindings: Record<string, TaskBindingRecord>,
  module: InstructionModule,
  profileId: string,
): string[] {
  return Object.keys(bindings).filter((workItemId) => {
    const record = bindings[workItemId];
    if (!record) return false;
    const selection = selectionFor(record.selection, module);
    return selection.mode === "profile" && selection.profileId === profileId;
  });
}

function findUnknownReference(
  binding: TaskInstructionBinding,
  data: InstructionStoreData,
): { profileId: string } | null {
  const checks: Array<{ selection: ProfileSelection; exists: (id: string) => boolean }> = [
    { selection: binding.systemPrompt, exists: (id) => data.systemPrompts.some((p) => p.id === id) },
    { selection: binding.functionCalling, exists: (id) => data.functionCallingProfiles.some((p) => p.id === id) },
    { selection: binding.turnGuidance, exists: (id) => data.turnGuidanceProfiles.some((p) => p.id === id) },
  ];
  for (const check of checks) {
    const selection = check.selection;
    if (selection.mode === "profile" && !check.exists(selection.profileId)) {
      return { profileId: selection.profileId };
    }
  }
  return null;
}

/** 函数工具的可选名称: 内置工具 + 用户与执行记录工具。 */
function availableFor(tools: readonly FunctionToolEntry[]): string[] {
  return availableToolNames(tools.map((tool) => tool.name));
}

/** 其他工具已占用的名称 (排除自身)。 */
function takenToolNames(tools: readonly FunctionToolEntry[], excludeId?: string): string[] {
  return tools.filter((tool) => tool.id !== excludeId).map((tool) => tool.name);
}

/** 写入结果回调: 成功清除提示; 失败记录提示 (延后到微任务, 避免在 set 过程中再次 set)。 */
function reportWriteResult(ok: boolean): void {
  queueMicrotask(() => {
    const current = useInstructionStore.getState().persistenceError;
    if (ok) {
      if (current !== null) useInstructionStore.setState({ persistenceError: null });
    } else if (current !== LOCAL_PERSIST_FAILURE_TEXT) {
      useInstructionStore.setState({ persistenceError: LOCAL_PERSIST_FAILURE_TEXT });
    }
  });
}

/** 读取本地数据时用于校验列表项的最小结构 (id / name / revision 为所有配置共有的字段)。 */
interface StoredItem {
  id: string;
  name: string;
  revision: number;
}

function isStoredItem(value: unknown): value is StoredItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.name === "string" && typeof item.revision === "number";
}

export const useInstructionStore = create<InstructionStoreState>()(
  persist(
    (set, get) => ({
      systemPrompts: [],
      functionCallingProfiles: [],
      turnGuidanceProfiles: [],
      functionTools: [],
      bindings: {},
      persistenceError: null,

      createSystemPrompt: (input) => {
        const issues = validateSystemPrompt(input);
        if (issues.errors.length > 0) return mutationFail({ code: "validation", issues: issues.errors });
        const normalized = normalizeSystemPromptInput(input);
        const state = get();
        if (isNameTaken(state.systemPrompts, normalized.name)) return mutationFail({ code: "name_duplicate" });
        const now = nowIso();
        const entity: SystemPromptProfile = {
          ...normalized,
          id: newProfileId("sp"),
          revision: 1,
          createdAt: now,
          updatedAt: now,
        };
        set({ systemPrompts: [...state.systemPrompts, entity] });
        return mutationOk(entity);
      },

      updateSystemPrompt: (id, expectedRevision, input) => {
        const state = get();
        const conflict = checkRevision(state.systemPrompts, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const issues = validateSystemPrompt(input);
        if (issues.errors.length > 0) return mutationFail({ code: "validation", issues: issues.errors });
        const normalized = normalizeSystemPromptInput(input);
        if (isNameTaken(state.systemPrompts, normalized.name, id)) return mutationFail({ code: "name_duplicate" });
        const current = state.systemPrompts.find((item) => item.id === id);
        if (!current) return mutationFail({ code: "not_found" });
        const entity: SystemPromptProfile = {
          ...current,
          ...normalized,
          revision: current.revision + 1,
          updatedAt: nowIso(),
        };
        set({ systemPrompts: replaceById(state.systemPrompts, entity) });
        return mutationOk(entity);
      },

      removeSystemPrompt: (id, expectedRevision) => {
        const state = get();
        const conflict = checkRevision(state.systemPrompts, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const refs = workItemIdsReferencing(state.bindings, "system_prompt", id);
        if (refs.length > 0) return mutationFail({ code: "in_use", workItemIds: refs });
        set({ systemPrompts: state.systemPrompts.filter((item) => item.id !== id) });
        return mutationOk(null);
      },

      createFunctionCalling: (input) => {
        const state = get();
        const available = availableFor(state.functionTools);
        const issues = validateFunctionCalling(input, available);
        if (issues.errors.length > 0) return mutationFail({ code: "validation", issues: issues.errors });
        const normalized = normalizeFunctionCallingInput(input, available);
        if (isNameTaken(state.functionCallingProfiles, normalized.name)) {
          return mutationFail({ code: "name_duplicate" });
        }
        const now = nowIso();
        const entity: FunctionCallingProfile = {
          ...normalized,
          id: newProfileId("fc"),
          revision: 1,
          createdAt: now,
          updatedAt: now,
        };
        set({ functionCallingProfiles: [...state.functionCallingProfiles, entity] });
        return mutationOk(entity);
      },

      updateFunctionCalling: (id, expectedRevision, input) => {
        const state = get();
        const conflict = checkRevision(state.functionCallingProfiles, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const available = availableFor(state.functionTools);
        const issues = validateFunctionCalling(input, available);
        if (issues.errors.length > 0) return mutationFail({ code: "validation", issues: issues.errors });
        const normalized = normalizeFunctionCallingInput(input, available);
        if (isNameTaken(state.functionCallingProfiles, normalized.name, id)) {
          return mutationFail({ code: "name_duplicate" });
        }
        const current = state.functionCallingProfiles.find((item) => item.id === id);
        if (!current) return mutationFail({ code: "not_found" });
        const entity: FunctionCallingProfile = {
          ...current,
          ...normalized,
          revision: current.revision + 1,
          updatedAt: nowIso(),
        };
        set({ functionCallingProfiles: replaceById(state.functionCallingProfiles, entity) });
        return mutationOk(entity);
      },

      removeFunctionCalling: (id, expectedRevision) => {
        const state = get();
        const conflict = checkRevision(state.functionCallingProfiles, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const refs = workItemIdsReferencing(state.bindings, "function_calling", id);
        if (refs.length > 0) return mutationFail({ code: "in_use", workItemIds: refs });
        set({ functionCallingProfiles: state.functionCallingProfiles.filter((item) => item.id !== id) });
        return mutationOk(null);
      },

      createFunctionTool: (input) => {
        const state = get();
        if (state.functionTools.length >= TOOL_ENTRY_LIMITS.entriesMax) return mutationFail({ code: "capacity_full" });
        const issues = validateToolEntry(input, takenToolNames(state.functionTools));
        if (issues.length > 0) return mutationFail({ code: "tool_validation", issues });
        const now = nowIso();
        const entity: FunctionToolEntry = {
          id: newProfileId("ft"),
          name: input.name.trim(),
          description: input.description.trim(),
          source: "user",
          inputSchemaText: normalizeSchemaText(input.inputSchemaText),
          observedCount: 0,
          lastObservedAt: null,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        };
        set({ functionTools: [...state.functionTools, entity] });
        return mutationOk(entity);
      },

      updateFunctionTool: (id, expectedRevision, input) => {
        const state = get();
        const conflict = checkRevision(state.functionTools, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const current = state.functionTools.find((tool) => tool.id === id);
        if (!current) return mutationFail({ code: "not_found" });
        const issues = validateToolEntry(input, takenToolNames(state.functionTools, id));
        if (issues.length > 0) return mutationFail({ code: "tool_validation", issues });
        const nextName = input.name.trim();
        if (nextName !== current.name) {
          const refs = functionProfileIdsReferencingTool(state.functionCallingProfiles, current.name);
          if (refs.length > 0) return mutationFail({ code: "tool_in_use", profileIds: refs });
        }
        const entity: FunctionToolEntry = {
          ...current,
          name: nextName,
          description: input.description.trim(),
          inputSchemaText: normalizeSchemaText(input.inputSchemaText),
          revision: current.revision + 1,
          updatedAt: nowIso(),
        };
        set({ functionTools: replaceById(state.functionTools, entity) });
        return mutationOk(entity);
      },

      removeFunctionTool: (id, expectedRevision) => {
        const state = get();
        const conflict = checkRevision(state.functionTools, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const current = state.functionTools.find((tool) => tool.id === id);
        if (!current) return mutationFail({ code: "not_found" });
        const refs = functionProfileIdsReferencingTool(state.functionCallingProfiles, current.name);
        if (refs.length > 0) return mutationFail({ code: "tool_in_use", profileIds: refs });
        set({ functionTools: state.functionTools.filter((tool) => tool.id !== id) });
        return mutationOk(null);
      },

      importToolCallLog: (text) => {
        const log = parseToolCallLog(text);
        if (log.format === "empty") return { ok: false, reason: "empty", errors: [] };
        if (log.format === "invalid") return { ok: false, reason: "invalid", errors: log.errors };
        const state = get();
        const applied = applyToolCallImport({
          tools: state.functionTools,
          log,
          nowIso: nowIso(),
          newId: () => newProfileId("ft"),
        });
        if (applied.summary.createdTools > 0 || applied.summary.updatedTools > 0) {
          set({ functionTools: applied.tools });
        }
        return { ok: true, summary: applied.summary };
      },

      createTurnGuidance: (input) => {
        const issues = validateTurnGuidance(input);
        if (issues.errors.length > 0) return mutationFail({ code: "validation", issues: issues.errors });
        const normalized = normalizeTurnGuidanceInput(input);
        const state = get();
        if (isNameTaken(state.turnGuidanceProfiles, normalized.name)) return mutationFail({ code: "name_duplicate" });
        const now = nowIso();
        const entity: TurnGuidanceProfile = {
          ...normalized,
          id: newProfileId("tg"),
          revision: 1,
          createdAt: now,
          updatedAt: now,
        };
        set({ turnGuidanceProfiles: [...state.turnGuidanceProfiles, entity] });
        return mutationOk(entity);
      },

      updateTurnGuidance: (id, expectedRevision, input) => {
        const state = get();
        const conflict = checkRevision(state.turnGuidanceProfiles, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const issues = validateTurnGuidance(input);
        if (issues.errors.length > 0) return mutationFail({ code: "validation", issues: issues.errors });
        const normalized = normalizeTurnGuidanceInput(input);
        if (isNameTaken(state.turnGuidanceProfiles, normalized.name, id)) {
          return mutationFail({ code: "name_duplicate" });
        }
        const current = state.turnGuidanceProfiles.find((item) => item.id === id);
        if (!current) return mutationFail({ code: "not_found" });
        const entity: TurnGuidanceProfile = {
          ...current,
          ...normalized,
          revision: current.revision + 1,
          updatedAt: nowIso(),
        };
        set({ turnGuidanceProfiles: replaceById(state.turnGuidanceProfiles, entity) });
        return mutationOk(entity);
      },

      removeTurnGuidance: (id, expectedRevision) => {
        const state = get();
        const conflict = checkRevision(state.turnGuidanceProfiles, id, expectedRevision);
        if (conflict) return mutationFail(conflict);
        const refs = workItemIdsReferencing(state.bindings, "turn_guidance", id);
        if (refs.length > 0) return mutationFail({ code: "in_use", workItemIds: refs });
        set({ turnGuidanceProfiles: state.turnGuidanceProfiles.filter((item) => item.id !== id) });
        return mutationOk(null);
      },

      setTaskBinding: (workItemId, expectedRevision, binding) => {
        if (workItemId.trim().length === 0) return mutationFail({ code: "not_found" });
        const state = get();
        const current = state.bindings[workItemId];
        const currentRevision = current ? current.revision : 0;
        if (currentRevision !== expectedRevision) {
          return mutationFail({ code: "revision_conflict", currentRevision });
        }
        const unknown = findUnknownReference(binding, state);
        if (unknown) return mutationFail({ code: "unknown_profile", profileId: unknown.profileId });
        const record: TaskBindingRecord = {
          revision: currentRevision + 1,
          selection: binding,
          updatedAt: nowIso(),
        };
        set({ bindings: { ...state.bindings, [workItemId]: record } });
        return mutationOk(record);
      },

      forgetTaskBinding: (workItemId) => {
        const state = get();
        if (!Object.prototype.hasOwnProperty.call(state.bindings, workItemId)) return;
        const remaining = { ...state.bindings };
        delete remaining[workItemId];
        set({ bindings: remaining });
      },
    }),
    {
      name: INSTRUCTION_STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => createSafeLocalStorage({ onWriteResult: reportWriteResult })),
      partialize: (state): InstructionStoreData => ({
        systemPrompts: state.systemPrompts,
        functionCallingProfiles: state.functionCallingProfiles,
        turnGuidanceProfiles: state.turnGuidanceProfiles,
        functionTools: state.functionTools,
        bindings: state.bindings,
      }),
      // 读取时校验形状: 本地数据被外部改坏时保留默认值, 不让界面读取不完整的结构 (与存储位置设置一致)。
      merge: (persisted, current) => {
        const data = (persisted ?? {}) as Record<string, unknown>;
        const keepItems = <T extends StoredItem>(value: unknown, fallback: T[]): T[] =>
          Array.isArray(value) ? (value.filter(isStoredItem) as T[]) : fallback;
        const bindings = data.bindings;
        return {
          ...current,
          systemPrompts: keepItems(data.systemPrompts, current.systemPrompts),
          functionCallingProfiles: keepItems(data.functionCallingProfiles, current.functionCallingProfiles),
          turnGuidanceProfiles: keepItems(data.turnGuidanceProfiles, current.turnGuidanceProfiles),
          functionTools: keepItems(data.functionTools, current.functionTools),
          bindings:
            typeof bindings === "object" && bindings !== null && !Array.isArray(bindings)
              ? (bindings as Record<string, TaskBindingRecord>)
              : current.bindings,
        };
      },
    },
  ),
);

// 其他标签页写入后重新载入 (FR-IP-060)。
installCrossTabSync(INSTRUCTION_STORAGE_KEY, () => useInstructionStore.persist.rehydrate());
registerTenantScopedStore({
  resetToInitial: () =>
    useInstructionStore.setState({
      systemPrompts: [],
      functionCallingProfiles: [],
      turnGuidanceProfiles: [],
      functionTools: [],
      bindings: {},
    }),
  rehydrate: () => useInstructionStore.persist.rehydrate(),
});

/**
 * 水合完成标记。服务端渲染与客户端首帧一致 (都为 false), 水合后再显示本地配置,
 * 避免 hydration mismatch (NFR-IP-05)。
 */
export function useInstructionStoreHydrated(): boolean {
  return useStoreHydrated(useInstructionStore);
}
