/*
@cypher schema=1 source_sha256=b884a283ca160e5cd28cd4bfce98b4cdba6602603461bd4f77b700d99639317a
MERGE (self:File {path:"frontend/src/lib/nema/nemaStore.ts"})
MERGE (store:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::useNemaStore",kind:"hook"})
MERGE (register:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::registerSharedFile",kind:"function"})
MERGE (open:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::openNemaAsStarTask",kind:"function"})
MERGE (import:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::importNemaSource",kind:"function"})
MERGE (sync:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::syncNemaSource",kind:"function"})
MERGE (update_editors:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::updateNemaEditors",kind:"function"})
MERGE (desc_builder:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::workItemDescriptionFromView",kind:"function"})
MERGE (editor_change:Symbol {id:"frontend/src/lib/nema/nema.ts::nemaStrictDocumentWithEditorChange",kind:"function"})
MERGE (parse_smart:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::parseNemaSmart",kind:"function"})
MERGE (parse_entry:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::parseNemaEntryView",kind:"function"})
MERGE (parse_wasm:Symbol {id:"frontend/src/lib/nema/nema.ts::parseNemaWasm",kind:"function"})
MERGE (parse_legacy:Symbol {id:"frontend/src/lib/nema/nema.ts::parseNema",kind:"function"})
MERGE (parse_profile:Symbol {id:"frontend/src/lib/nema/nema.ts::parseNemaWithProfileWasm",kind:"function"})
MERGE (format_profile:Symbol {id:"frontend/src/lib/nema/nema.ts::serializeNemaWithProfileWasm",kind:"function"})
MERGE (task_view:Symbol {id:"frontend/src/lib/nema/nema.ts::taskViewFromStrictDocument",kind:"function"})
MERGE (operation_lock:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::withNemaOperationLock",kind:"function"})
MERGE (self)-[:DEFINES]->(store)
MERGE (self)-[:DEFINES]->(register)
MERGE (self)-[:DEFINES]->(open)
MERGE (self)-[:DEFINES]->(import)
MERGE (self)-[:DEFINES]->(sync)
MERGE (self)-[:DEFINES]->(update_editors)
MERGE (self)-[:DEFINES]->(desc_builder)
MERGE (self)-[:DEFINES]->(parse_smart)
MERGE (self)-[:DEFINES]->(parse_entry)
MERGE (self)-[:DEFINES]->(operation_lock)
MERGE (register)-[:CALLS]->(operation_lock)
MERGE (open)-[:CALLS]->(operation_lock)
MERGE (parse_smart)-[:CALLS]->(parse_wasm)
MERGE (parse_smart)-[:CALLS]->(parse_legacy)
MERGE (parse_entry)-[:CALLS]->(parse_smart)
MERGE (parse_entry)-[:CALLS]->(parse_profile)
MERGE (parse_entry)-[:CALLS]->(task_view)
MERGE (register)-[:CALLS]->(format_profile)
MERGE (open)-[:CALLS]->(parse_entry)
MERGE (import)-[:CALLS]->(parse_entry)
MERGE (sync)-[:CALLS]->(parse_entry)
MERGE (update_editors)-[:CALLS]->(operation_lock)
MERGE (update_editors)-[:CALLS]->(parse_profile)
MERGE (update_editors)-[:CALLS]->(editor_change)
MERGE (update_editors)-[:CALLS]->(format_profile)
MERGE (update_editors)-[:CALLS]->(task_view)
MERGE (update_editors)-[:CALLS]->(desc_builder)
MERGE (sync)-[:CALLS]->(desc_builder)
MERGE (desc_builder)-[:USES_TYPE]->(task_view)
@endcypher
*/
// =====================================================================
// .NEMA 文件即任务 store (per 2026-11-11 用户发令)
// 规则: 共同编辑的文件 (editors ≥ 2) 自动产生一个 .nema 文件;
//       .nema 文件可以作为 Star 任务 (WorkItem) 打开。
// =====================================================================

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import {
  nemaDocumentForSharedFile,
  taskViewFromDocument,
  taskViewFromStrictDocument,
  parseNema,
  parseNemaWasm,
  parseNemaWithProfileWasm,
  listNemaInterpreterProfilesWasm,
  loadNemaWasm,
  serializeNemaWithProfileWasm,
  formatNemaWithProfileWasm,
  nemaStrictDocumentWithEditorChange,
  NEMA_DEFAULT_NEW_DOCUMENT_REVISION,
  type NemaDocument,
  type NemaInterpreterProfile,
  type NemaTaskView,
} from "./nema";

// wasm codec 预加载 (legacy codec validation; profile-aware APIs are explicit).
void loadNemaWasm();

/** Legacy task projection: validate with the Rust AST when available, then build the UI view model. */
async function parseNemaSmart(source: string): Promise<NemaDocument> {
  if (await loadNemaWasm()) {
    try {
      await parseNemaWasm(source);
    } catch {
      /* Preserve the legacy TypeScript projection for files outside the old codec subset. */
    }
  }
  return parseNema(source);
}

/** True when the source parses cleanly under the pinned strict profile. */
async function isStrictProfileSource(
  source: string,
  profile: NemaInterpreterProfile,
): Promise<boolean> {
  try {
    await parseNemaWithProfileWasm(source, profile);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the installed interpreter profile for NEW documents.
 *
 * Per 2026-11-16: .nema 是自创文件格式, 新文档的语法版本由
 * NEMA_DEFAULT_NEW_DOCUMENT_REVISION 唯一确定 — 不允许"latest"这种浮动别名。
 * 调用方可以显式 pin 一个 profile; 不 pin 时用这个默认 revision。
 */
async function resolveDefaultNemaProfile(): Promise<NemaInterpreterProfile> {
  if (!(await loadNemaWasm())) throw new Error("Rust NEMA interpreter is unavailable");
  const installed = await listNemaInterpreterProfilesWasm();
  const profile = installed.find(
    (candidate) => candidate.grammar_revision === NEMA_DEFAULT_NEW_DOCUMENT_REVISION,
  );
  if (!profile) {
    throw new Error(`NEMA interpreter profile is not installed: ${NEMA_DEFAULT_NEW_DOCUMENT_REVISION}`);
  }
  return profile;
}

/**
 * Pinned entries always use their exact Rust interpreter; no profile fallback is allowed.
 *
 * `allowLegacyFallback` 只给"首次导入磁盘文件"用:
 *   .nema 是自创格式, 早期版本用 legacy transport 头 ("\!NEMAT1") + "\?1 REV 1" 域头,
 *   strict v2 语法里没有那个 transport 头。磁盘上的旧文件必须仍能打开,
 *   所以导入路径先试 strict profile, 失败再落到 legacy 投影 (并在 entry 上标记)。
 *   已 pin 的条目 (更新/回写路径) 不允许 fallback — 那会悄悄换解释器。
 */
async function parseNemaEntryView(
  source: string,
  profile?: NemaInterpreterProfile,
  allowLegacyFallback = false,
): Promise<NemaTaskView> {
  if (!profile) return taskViewFromDocument(await parseNemaSmart(source));
  if (!(await loadNemaWasm())) throw new Error("Rust NEMA interpreter is unavailable");
  try {
    const strict = await parseNemaWithProfileWasm(source, profile);
    return taskViewFromStrictDocument(strict);
  } catch (error) {
    if (!allowLegacyFallback) throw error;
    return taskViewFromDocument(await parseNemaSmart(source));
  }
}
import { useStore as useMainStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import type { WorkItemDocument, WorkItemStatus } from "@/types/ids";

export interface NemaTaskEntry {
  id: string;
  /** 共同编辑的文件路径 */
  filePath: string;
  /** 侧车文件路径 (.nema) */
  nemaPath: string;
  title: string;
  editors: string[];
  /** .nema 源码 (序列化全文) */
  source: string;
  /** Grammar and interpreter identity pinned at import/create time; absent only on legacy entries. */
  interpreterProfile?: NemaInterpreterProfile;
  /**
   * true = 该文件用的是 legacy transport 头格式 ("\!NEMAT1" + "\?N REV N"),
   * strict v2 语法解析不了 (它是早期版本的 .nema 侧车)。
   * 这种条目永远留在 legacy 投影上 — 不被静默升级成 strict 文档。
   */
  legacyFormat?: boolean;
  /** 打开为 Star 任务后绑定的 work item id */
  workItemId?: string;
  created_at: string;
  updated_at: string;
}

export type NemaEditorUpdateResult =
  | { action: "updated"; entry: NemaTaskEntry }
  | { action: "unchanged"; entry: NemaTaskEntry }
  | { action: "refused"; reason: string };

/** 已绑定 WorkItem 的描述回写: 标题同 what; 描述 = what/why/how + 共同编辑者。 */
function workItemDescriptionFromView(view: NemaTaskView): string {
  const parts = [view.what, view.why, view.how].filter(Boolean);
  if (view.who.length > 0) parts.push(`共同编辑: ${view.who.join(", ")}`);
  return parts.join("\n\n");
}

interface NemaState {
  nemaTasks: NemaTaskEntry[];
  /** 注册一个共享文件: editors ≥ 2 时自动生成 .nema (幂等, 同 path 复用)。 */
  registerSharedFile: (input: {
    filePath: string;
    title: string;
    editors: string[];
    purpose?: string;
    method?: string;
    environment?: string;
  }, profile?: NemaInterpreterProfile) => Promise<NemaTaskEntry | null>;
  /** 打开 .nema 为 Star 任务: 创建 WorkItem (默认入 Backlog) 并回填绑定。 */
  openNemaAsStarTask: (
    nemaId: string,
    options?: {
      status?: WorkItemStatus;
      projectId?: string;
      worktreeId?: string;
      tenantId?: string;
    },
  ) => Promise<string | null>;
  /** 批量将未绑定 WorkItem 的 .nema 任务转入 Backlog。 */
  promoteAllNemaToBacklog: (options?: {
    projectId?: string;
    worktreeId?: string;
    tenantId?: string;
  }) => Promise<string[]>;
  /** 移除 .nema 任务记录。 */
  removeNemaTask: (nemaId: string) => void;
  /** 由 .nema 源码导入任务。 */
  importNemaSource: (nemaPath: string, source: string, profile: NemaInterpreterProfile) => Promise<NemaTaskEntry>;
  /** 文件系统监听同步 (per WBS 8.4.4): 磁盘 .nema 内容变化 → 更新记录 + 回写已绑定任务。 */
  syncNemaSource: (nemaPath: string, source: string, importProfile?: NemaInterpreterProfile) => Promise<{ action: "imported" | "updated" | "unchanged"; entry: NemaTaskEntry }>;
  /**
   * 追加/移除共同编辑者并重写 .nema 源 (per 2026-11-17 用户发令):
   *   - 严格 AST 上改写 who / editors / editor_count / updated_at, 并追加
   *     editor / edited_at / change 编辑痕迹 (Field/Value 表域 id=3);
   *   - 走 Rust format 的 canonical round-trip 校验 + 显式 parse 验证;
   *   - 保持条目 pin 的 interpreterProfile 不漂移;
   *   - legacy 格式条目拒绝变更 (不静默升级);
   *   - 已绑定 WorkItem 回写标题/描述。
   */
  updateNemaEditors: (nemaId: string, input: {
    editors: string[];
    /** 执行本次变更的编辑者 (来自既有身份机制解析的显示名)。 */
    actor: string;
    /** 变更摘要; 缺省按加入/移除 diff 自动生成。 */
    change?: string;
  }) => Promise<NemaEditorUpdateResult>;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const nemaOperationTails = new Map<string, Promise<void>>();

/** Serialize asynchronous mutations for the same NEMA path or task identity. */
async function withNemaOperationLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const predecessor = nemaOperationTails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  nemaOperationTails.set(key, current);
  await predecessor;
  try {
    return await operation();
  } finally {
    release();
    if (nemaOperationTails.get(key) === current) nemaOperationTails.delete(key);
  }
}

export const useNemaStore = create<NemaState>()(
  persist(
    (set, get) => ({
      nemaTasks: [],

      registerSharedFile: async (input, profile) => withNemaOperationLock(`path:${input.filePath}`, async () => {
        if (input.editors.length < 2) {
          // 单人编辑不产生 .nema (共同编辑才触发, per 用户发令)
          return null;
        }
        const existing = get().nemaTasks.find((t) => t.filePath === input.filePath);
        // 已存在的条目保持它 pin 的 profile (不漂移); 新条目用调用方 pin 的,
        // 未 pin 时用 NEMA_DEFAULT_NEW_DOCUMENT_REVISION 唯一确定。
        const pinnedProfile = existing?.interpreterProfile ?? profile ?? await resolveDefaultNemaProfile();
        const now = new Date().toISOString();
        const doc = nemaDocumentForSharedFile({ ...input }, new Date(now));
        const source = await serializeNemaWithProfileWasm(doc, pinnedProfile);
        if (existing) {
          const updated: NemaTaskEntry = {
            ...existing,
            title: input.title,
            editors: [...input.editors],
            source,
            interpreterProfile: pinnedProfile,
            updated_at: now,
          };
          set((s) => ({
            nemaTasks: s.nemaTasks.map((t) => (t.id === existing.id ? updated : t)),
          }));
          return updated;
        }
        const id = makeId("nema");
        const entry: NemaTaskEntry = {
          id,
          filePath: input.filePath,
          nemaPath: `${input.filePath}.nema`,
          title: input.title,
          editors: [...input.editors],
          source,
          interpreterProfile: pinnedProfile,
          created_at: now,
          updated_at: now,
        };
        set((s) => ({ nemaTasks: [...s.nemaTasks, entry] }));
        return entry;
      }),

      openNemaAsStarTask: async (nemaId, options) => withNemaOperationLock(`task:${nemaId}`, async () => {
        const entry = get().nemaTasks.find((t) => t.id === nemaId);
        if (!entry) return null;
        const main = useMainStore.getState();
        if (entry.workItemId && main.workItems.some((w) => w.id === entry.workItemId)) {
          return entry.workItemId;
        }

        const view = await parseNemaEntryView(
          entry.source,
          entry.interpreterProfile,
          entry.legacyFormat === true,
        );
        // 跨 store 创建 WorkItem (main store, sprint_id 缺省即入 Backlog), 文档关联 .nema 侧车 + 源文件
        const nav = useNavStore.getState();
        const activeProject =
          (nav.selectedProjectId
            ? main.projects.find((p) => p.id === nav.selectedProjectId)
            : undefined) ?? main.projects[0];
        const documents: WorkItemDocument[] = [
          {
            id: makeId("doc"),
            title: `${view.title} (.nema)`,
            path: entry.nemaPath,
            kind: "document",
            added_at: new Date().toISOString(),
          },
        ];
        if (view.filePath) {
          documents.push({
            id: makeId("doc"),
            title: `源文件 ${view.filePath.split("/").pop()}`,
            path: view.filePath,
            kind: "document",
            added_at: new Date().toISOString(),
          });
        }
        const resolvedTitle =
          view.title && view.title !== "NEMA Task"
            ? view.title
            : entry.title || view.title;
        const workItemId = main.addWorkItem({
          tenant_id:
            options?.tenantId ??
            activeProject?.tenant_id ??
            "00000000-0000-0000-0000-000000000001",
          project_id:
            options?.projectId ??
            activeProject?.id ??
            "00000000-0000-0000-0000-000000000001",
          worktree_id: options?.worktreeId ?? (nav.selectedWorktreeId || undefined),
          branch_name: nav.selectedBranch || null,
          file_path: view.filePath || entry.filePath,
          title: resolvedTitle,
          description: workItemDescriptionFromView(view),
          kind: "task",
          status: options?.status ?? "todo",
          priority: "p2",
          reporter_id: activeProject?.owner_id ?? "usr-001",
          labels: ["nema", "file-as-task"],
          documents,
        });
        set((s) => ({
          nemaTasks: s.nemaTasks.map((t) => (t.id === nemaId ? { ...t, workItemId } : t)),
        }));
        return workItemId;
      }),

      promoteAllNemaToBacklog: async (options) => {
        const unlinked = get().nemaTasks.filter((t) => !t.workItemId);
        const created: string[] = [];
        for (const t of unlinked) {
          const wid = await get().openNemaAsStarTask(t.id, {
            status: "todo",
            projectId: options?.projectId,
            worktreeId: options?.worktreeId,
            tenantId: options?.tenantId,
          });
          if (wid) created.push(wid);
        }
        return created;
      },

      removeNemaTask: (nemaId) => {
        set((s) => ({ nemaTasks: s.nemaTasks.filter((t) => t.id !== nemaId) }));
      },

      importNemaSource: async (nemaPath, source, profile) => {
        // 首次导入磁盘文件: 允许 legacy transport 头格式 (旧版 .nema 侧车)
        const view = await parseNemaEntryView(source, profile, true);
        // 判定这个文件到底是 strict 还是 legacy — 决定后续更新路径能否 fallback
        const legacyFormat = !profile ? true : !(await isStrictProfileSource(source, profile));
        const id = makeId("nema");
        const entry: NemaTaskEntry = {
          id,
          filePath: view.filePath || nemaPath.replace(/\.nema$/, ""),
          nemaPath,
          title: view.title,
          editors: view.who,
          source,
          interpreterProfile: profile,
          legacyFormat,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        set((s) => ({ nemaTasks: [...s.nemaTasks, entry] }));
        return entry;
      },

      syncNemaSource: async (nemaPath, source, importProfile) => {
        const existing = get().nemaTasks.find((t) => t.nemaPath === nemaPath);
        if (!existing) {
          if (!importProfile) throw new Error("Select an exact NEMA interpreter profile before importing an unpinned file");
          const entry = await get().importNemaSource(nemaPath, source, importProfile);
          return { action: "imported" as const, entry };
        }
        if (existing.source === source) {
          return { action: "unchanged" as const, entry: existing };
        }
        const view = await parseNemaEntryView(
          source,
          existing.interpreterProfile,
          existing.legacyFormat === true,
        );
        const now = new Date().toISOString();
        const updated: NemaTaskEntry = {
          ...existing,
          title: view.title,
          editors: view.who,
          source,
          updated_at: now,
        };
        set((s) => ({
          nemaTasks: s.nemaTasks.map((t) => (t.id === existing.id ? updated : t)),
        }));
        // 任务状态回写 (per WBS 8.4.4): 已绑定 WorkItem 的 .nema 变化 → 同步标题/描述
        if (existing.workItemId) {
          const main = useMainStore.getState();
          const target = main.workItems.find((w) => w.id === existing.workItemId);
          if (target) {
            main.updateWorkItemField(existing.workItemId, "title", view.title);
            main.updateWorkItemField(
              existing.workItemId,
              "description",
              workItemDescriptionFromView(view),
            );
          }
        }
        return { action: "updated" as const, entry: updated };
      },

      updateNemaEditors: async (nemaId, input) => withNemaOperationLock(`task:${nemaId}`, async () => {
        const entry = get().nemaTasks.find((t) => t.id === nemaId);
        if (!entry) return { action: "refused" as const, reason: "nema task not found" };
        // legacy 条目永不静默升级 (契约: existing documents keep their pinned interpreter)
        if (entry.legacyFormat === true || !entry.interpreterProfile) {
          return {
            action: "refused" as const,
            reason: "legacy 格式条目不自动升级; 编辑者变更被拒绝",
          };
        }
        const editors = [...new Set(input.editors.map((name) => name.trim()).filter(Boolean))];
        const same =
          editors.length === entry.editors.length &&
          editors.every((name, index) => name === entry.editors[index]);
        if (same) return { action: "unchanged" as const, entry };

        const profile = entry.interpreterProfile;
        const document = await parseNemaWithProfileWasm(entry.source, profile);
        const added = editors.filter((name) => !entry.editors.includes(name));
        const removed = entry.editors.filter((name) => !editors.includes(name));
        const change =
          input.change?.trim() ||
          (added.length > 0 && removed.length > 0
            ? `调整共同编辑者 (加入 ${added.join(",")}; 移除 ${removed.join(",")})`
            : added.length > 0
              ? `加入共同编辑者: ${added.join(",")}`
              : `移除共同编辑者: ${removed.join(",")}`);
        const at = new Date().toISOString();
        const updatedDocument = nemaStrictDocumentWithEditorChange(document, {
          editors,
          trace: { editor: input.actor, edited_at: at, change },
          at,
        });
        const source = await formatNemaWithProfileWasm(updatedDocument, profile);
        // 显式往返验证: 新痕迹必须能被同一 strict profile 解析 (不合法直接抛错)
        await parseNemaWithProfileWasm(source, profile);

        const updated: NemaTaskEntry = { ...entry, editors, source, updated_at: at };
        set((s) => ({
          nemaTasks: s.nemaTasks.map((t) => (t.id === nemaId ? updated : t)),
        }));
        // 已绑定 WorkItem 回写 (同 syncNemaSource 路径)
        if (entry.workItemId) {
          const main = useMainStore.getState();
          const target = main.workItems.find((w) => w.id === entry.workItemId);
          if (target) {
            const view = taskViewFromStrictDocument(updatedDocument);
            main.updateWorkItemField(entry.workItemId, "title", view.title);
            main.updateWorkItemField(
              entry.workItemId,
              "description",
              workItemDescriptionFromView(view),
            );
          }
        }
        return { action: "updated" as const, entry: updated };
      }),
    }),
    {
      name: "star-nema-files",
      storage: createTenantScopedStorage(),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useNemaStore.setState({ nemaTasks: [] });
  },
  rehydrate: () => useNemaStore.persist.rehydrate(),
});
