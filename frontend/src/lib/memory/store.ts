// =====================================================================
// 记忆模块存储 (FR-MU-010 / 011 / 020 / 021 / 023)
// =====================================================================
// - 持久化到 localStorage, 键 star-memory:v1 (仅本浏览器; 未接入 Memory Owner)。
// - 写入携带 expectedRevision 做 CAS; 不一致返回 revision_conflict, 状态保持不变。
// - 压缩是一次原子写入: 在同一次 set 中替换计划中的全部条目正文, 并记入修订历史。
// - 要件锚点编号在同一 (作用域, 作用域标识) 内唯一 (含归档条目), 保存后不可修改 (FR-MU-023)。
// - 写入失败时 persistenceError 给出提示, 不静默假装保存成功。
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
import { planCompression } from "./compression";
import type { CompressionAction, CompressionPlan } from "./compression";
import { normalizeRequirementCode } from "./requirements";
import { validateMemoryEntry, validateMemoryPolicy } from "./validation";
import type { MemoryIssue } from "./validation";
import { DEFAULT_MEMORY_POLICY_INPUT, GLOBAL_MEMORY_CONTEXT, MEMORY_LIMITS } from "./types";
import type {
  MemoryContext,
  MemoryEntry,
  MemoryEntryInput,
  MemoryHistoryItem,
  MemoryPolicy,
  MemoryPolicyInput,
} from "./types";

export const MEMORY_STORAGE_KEY = "star-memory:v1";
const STORAGE_VERSION = 1;

export type MemoryMutationError =
  | { code: "validation"; issues: MemoryIssue[] }
  | { code: "revision_conflict"; currentRevision: number }
  | { code: "not_found" }
  | { code: "capacity_full"; max: number };

export type MemoryMutationResult<T> = { ok: true; value: T } | { ok: false; error: MemoryMutationError };

export interface MemoryStoreData {
  entries: MemoryEntry[];
  policy: MemoryPolicy;
}

export interface MemoryStoreActions {
  createEntry: (input: MemoryEntryInput) => MemoryMutationResult<MemoryEntry>;
  updateEntry: (id: string, expectedRevision: number, input: MemoryEntryInput) => MemoryMutationResult<MemoryEntry>;
  removeEntry: (id: string, expectedRevision: number) => MemoryMutationResult<null>;
  setPolicy: (expectedRevision: number, input: MemoryPolicyInput) => MemoryMutationResult<MemoryPolicy>;
  /** 按口径计算压缩计划 (缺省为全局口径), 原子应用其中的动作; 返回所计算的计划。 */
  runCompression: (context?: MemoryContext) => CompressionPlan;
}

export interface MemoryStoreState extends MemoryStoreData, MemoryStoreActions {
  /** 非空时表示最近一次本地写入失败, 界面须显示该提示。 */
  persistenceError: string | null;
}

function failure<T = never>(error: MemoryMutationError): MemoryMutationResult<T> {
  return { ok: false, error };
}

function success<T>(value: T): MemoryMutationResult<T> {
  return { ok: true, value };
}

function newMemoryId(): string {
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `mem_${uuid}`;
}

function initialPolicy(): MemoryPolicy {
  return { ...DEFAULT_MEMORY_POLICY_INPUT, revision: 1, updatedAt: "" };
}

/** 空白或缺省的编号视为普通条目; 否则规范化为大写。 */
function normalizedRequirementCode(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const code = normalizeRequirementCode(raw);
  return code === "" ? null : code;
}

/** 表单字段到条目字段: 标题与标识去除首尾空白; 未绑定流程时时间点为空。 */
function entityFields(input: MemoryEntryInput) {
  return {
    title: input.title.trim(),
    content: input.content,
    scope: input.scope,
    scopeRef: input.scopeRef.trim(),
    kind: input.kind,
    state: input.state,
    pinned: input.pinned,
    importance: input.importance,
    calendarDate: input.calendarDate,
    expiresOn: input.expiresOn,
    ipaSkillId: input.ipaSkillId,
    timing: input.ipaSkillId === null ? null : input.timing,
    requirementCode: normalizedRequirementCode(input.requirementCode),
  };
}

function pushHistory(history: MemoryHistoryItem[], item: MemoryHistoryItem): MemoryHistoryItem[] {
  return [...history, item].slice(-MEMORY_LIMITS.historyMax);
}

/** 写入结果回调: 成功清除提示; 失败记录提示 (延后到微任务)。 */
function reportWriteResult(ok: boolean): void {
  queueMicrotask(() => {
    const current = useMemoryStore.getState().persistenceError;
    if (ok) {
      if (current !== null) useMemoryStore.setState({ persistenceError: null });
    } else if (current !== LOCAL_PERSIST_FAILURE_TEXT) {
      useMemoryStore.setState({ persistenceError: LOCAL_PERSIST_FAILURE_TEXT });
    }
  });
}

/** 锚点编号在同一 (作用域, 作用域标识) 内唯一, 不论状态 (FR-MU-023)。 */
function duplicateAnchorIssues(
  entries: readonly MemoryEntry[],
  fields: Pick<MemoryEntry, "requirementCode" | "scope" | "scopeRef">,
  exceptId: string | null,
): MemoryIssue[] {
  if (fields.requirementCode === null) return [];
  const clash = entries.some(
    (entry) =>
      entry.id !== exceptId &&
      entry.requirementCode === fields.requirementCode &&
      entry.scope === fields.scope &&
      entry.scopeRef === fields.scopeRef,
  );
  return clash ? [{ code: "requirement_code_duplicate", field: "requirementCode" }] : [];
}

export const useMemoryStore = create<MemoryStoreState>()(
  persist(
    (set, get) => ({
      entries: [],
      policy: initialPolicy(),
      persistenceError: null,

      createEntry: (input) => {
        const state = get();
        if (state.entries.length >= MEMORY_LIMITS.entriesMax) {
          return failure({ code: "capacity_full", max: MEMORY_LIMITS.entriesMax });
        }
        const fields = entityFields(input);
        const issues = [...validateMemoryEntry(input), ...duplicateAnchorIssues(state.entries, fields, null)];
        if (issues.length > 0) return failure({ code: "validation", issues });
        const now = new Date().toISOString();
        const entity: MemoryEntry = {
          id: newMemoryId(),
          ...fields,
          compressed: false,
          history: [],
          revision: 1,
          createdAt: now,
          updatedAt: now,
        };
        set({ entries: [...state.entries, entity] });
        return success(entity);
      },

      updateEntry: (id, expectedRevision, input) => {
        const state = get();
        const current = state.entries.find((entry) => entry.id === id);
        if (!current) return failure({ code: "not_found" });
        if (current.revision !== expectedRevision) {
          return failure({ code: "revision_conflict", currentRevision: current.revision });
        }
        const fields = entityFields(input);
        const issues: MemoryIssue[] = [
          ...validateMemoryEntry(input),
          ...duplicateAnchorIssues(state.entries, fields, id),
        ];
        // 已保存的锚点编号不可改 (包括改为其他编号或清空); 更名须新建并归档旧条目。
        if (current.requirementCode !== null && fields.requirementCode !== current.requirementCode) {
          issues.push({ code: "requirement_code_immutable", field: "requirementCode" });
        }
        if (issues.length > 0) return failure({ code: "validation", issues });
        const contentChanged = fields.content !== current.content;
        const entity: MemoryEntry = {
          ...current,
          ...fields,
          // 人工改写正文后不再视为压缩摘要; 旧正文进入修订历史。
          compressed: contentChanged ? false : current.compressed,
          history: contentChanged
            ? pushHistory(current.history, {
                revision: current.revision,
                content: current.content,
                savedAt: current.updatedAt,
              })
            : current.history,
          revision: current.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        set({ entries: state.entries.map((item) => (item.id === id ? entity : item)) });
        return success(entity);
      },

      removeEntry: (id, expectedRevision) => {
        const state = get();
        const current = state.entries.find((entry) => entry.id === id);
        if (!current) return failure({ code: "not_found" });
        if (current.revision !== expectedRevision) {
          return failure({ code: "revision_conflict", currentRevision: current.revision });
        }
        set({ entries: state.entries.filter((entry) => entry.id !== id) });
        return success(null);
      },

      setPolicy: (expectedRevision, input) => {
        const state = get();
        if (state.policy.revision !== expectedRevision) {
          return failure({ code: "revision_conflict", currentRevision: state.policy.revision });
        }
        const issues = validateMemoryPolicy(input);
        if (issues.length > 0) return failure({ code: "validation", issues });
        const policy: MemoryPolicy = {
          contextWindowTokens: input.contextWindowTokens,
          compressionCapPercent: input.compressionCapPercent,
          summaryChars: input.summaryChars,
          revision: state.policy.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        set({ policy });
        return success(policy);
      },

      runCompression: (context = GLOBAL_MEMORY_CONTEXT) => {
        const state = get();
        const plan = planCompression(state.entries, state.policy, context);
        if (plan.actions.length === 0) return plan;
        const actionById = new Map<string, CompressionAction>();
        for (const action of plan.actions) actionById.set(action.entryId, action);
        const now = new Date().toISOString();
        const entries = state.entries.map((entry) => {
          const action = actionById.get(entry.id);
          if (!action) return entry;
          return {
            ...entry,
            content: action.summary,
            compressed: true,
            history: pushHistory(entry.history, {
              revision: entry.revision,
              content: entry.content,
              savedAt: entry.updatedAt,
            }),
            revision: entry.revision + 1,
            updatedAt: now,
          };
        });
        set({ entries });
        return plan;
      },
    }),
    {
      name: MEMORY_STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => createSafeLocalStorage({ onWriteResult: reportWriteResult })),
      partialize: (state): MemoryStoreData => ({ entries: state.entries, policy: state.policy }),
      // 读取时补齐缺失字段: 早期草稿没有 requirementCode, 视为普通条目 (FR-MU-023)。
      merge: (persisted, current) => {
        const data = (persisted ?? {}) as Partial<MemoryStoreData>;
        // 形状不符时回退, 不让界面读取不完整的结构 (与指令配置、存储位置一致)。
        const entries = (Array.isArray(data.entries) ? data.entries : []).map((entry) => ({
          ...entry,
          requirementCode: entry.requirementCode ?? null,
        }));
        const policy = typeof data.policy === "object" && data.policy !== null ? data.policy : current.policy;
        return { ...current, entries, policy };
      },
    },
  ),
);

// 其他标签页写入后重新载入 (不使用固定周期轮询)。
installCrossTabSync(MEMORY_STORAGE_KEY, () => useMemoryStore.persist.rehydrate());
registerTenantScopedStore({
  resetToInitial: () => useMemoryStore.setState({ entries: [] }),
  rehydrate: () => useMemoryStore.persist.rehydrate(),
});

/** 水合完成标记 (NFR-MU-02): 水合前不渲染本地记忆内容。 */
export function useMemoryStoreHydrated(): boolean {
  return useStoreHydrated(useMemoryStore);
}
