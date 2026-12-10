"use client";

// 函数调用的工具目录 (FR-IP-022 / 023)。
// - 内置工具: 来自静态快照 (TOOL_CATALOG_SOURCE), 只读, 不可删除或覆盖; 未与运行时注册表对账。
// - 执行记录与用户添加的工具: 可编辑、可删除; 被函数调用配置选用时删除与改名被拒绝。
// - 自动采集工具调用未接入: 执行记录只能由用户导入 (JSON 或 JSON Lines), 导入只更新计数, 不改变版本。

import { useMemo, useState } from "react";
import { REGISTERED_TOOLS, TOOL_CATALOG_SOURCE } from "@/lib/instructions/toolCatalog";
import { TOOL_ENTRY_LIMITS, TOOL_ENTRY_SOURCE_LABEL, validateToolEntry } from "@/lib/instructions/toolEntries";
import type { FunctionToolEntry, ToolEntryInput, ToolEntryIssue, ToolImportOutcome } from "@/lib/instructions/toolEntries";
import { useInstructionStore } from "@/lib/instructions/store";
import {
  DANGER_BUTTON,
  describeMutationError,
  FIELD_CLASS,
  GHOST_BUTTON,
  LABEL_CLASS,
  PRIMARY_BUTTON,
  ToolIssueList,
} from "./shared";

function emptyToolInput(): ToolEntryInput {
  return { name: "", description: "", inputSchemaText: "" };
}

function ToolRow({ tool }: { tool: FunctionToolEntry }) {
  const functionTools = useInstructionStore((s) => s.functionTools);
  const taken = useMemo(() => functionTools.filter((item) => item.id !== tool.id).map((item) => item.name), [functionTools, tool.id]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ToolEntryInput>(() => ({
    name: tool.name,
    description: tool.description,
    inputSchemaText: tool.inputSchemaText,
  }));
  const [loadedRevision, setLoadedRevision] = useState(tool.revision);
  const [notice, setNotice] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<ToolEntryIssue[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const issues = validateToolEntry(draft, taken);

  const startEdit = () => {
    setDraft({ name: tool.name, description: tool.description, inputSchemaText: tool.inputSchemaText });
    setLoadedRevision(tool.revision);
    setServerIssues([]);
    setNotice(null);
    setEditing(true);
  };

  const save = () => {
    if (issues.length > 0) {
      setNotice("请先修正上方的问题，工具未保存。");
      return;
    }
    const result = useInstructionStore.getState().updateFunctionTool(tool.id, loadedRevision, draft);
    if (result.ok) {
      setLoadedRevision(result.value.revision);
      setServerIssues([]);
      setNotice(null);
      setEditing(false);
      return;
    }
    setServerIssues(result.error.code === "tool_validation" ? result.error.issues : []);
    setNotice(describeMutationError(result.error));
  };

  const remove = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const result = useInstructionStore.getState().removeFunctionTool(tool.id, loadedRevision);
    if (!result.ok) {
      setConfirmDelete(false);
      setNotice(describeMutationError(result.error));
    }
  };

  if (editing) {
    return (
      <li data-testid={`fc-tool-row-${tool.id}`} className="space-y-2 rounded-lg border border-accent/40 bg-bg-soft/40 p-3">
        <div className="grid gap-2 md:grid-cols-2">
          <label className={LABEL_CLASS}>
            工具名（小写字母与下划线）
            <input className={`${FIELD_CLASS} font-mono`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label className={LABEL_CLASS}>
            说明
            <input className={FIELD_CLASS} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </label>
          <label className={`${LABEL_CLASS} md:col-span-2`}>
            参数结构（JSON 对象，留空即 {"{}"}；仅保存，不执行）
            <textarea rows={3} className={`${FIELD_CLASS} font-mono`} value={draft.inputSchemaText} onChange={(e) => setDraft({ ...draft, inputSchemaText: e.target.value })} />
          </label>
        </div>
        <ToolIssueList issues={[...issues, ...serverIssues]} />
        {notice !== null && <p className="text-[11px] text-ink-dim">{notice}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" data-testid={`fc-tool-save-${tool.id}`} onClick={save} disabled={issues.length > 0} className={PRIMARY_BUTTON}>
            保存工具
          </button>
          <button type="button" onClick={() => setEditing(false)} className={GHOST_BUTTON}>
            取消
          </button>
        </div>
      </li>
    );
  }

  return (
    <li data-testid={`fc-tool-row-${tool.id}`} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line/60 bg-bg-soft/40 px-3 py-2">
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs text-ink">
          <span className="font-mono font-semibold">{tool.name}</span>
          <span className="ml-2 rounded bg-bg-card px-1.5 py-0.5 text-[10px] text-ink-mute">{TOOL_ENTRY_SOURCE_LABEL[tool.source]}</span>
          <span className="ml-1 text-[10px] text-ink-mute">版本 {tool.revision}</span>
        </p>
        {tool.description !== "" && <p className="text-[11px] text-ink-dim">{tool.description}</p>}
        {tool.source === "observed" && (
          <p className="text-[10px] text-ink-mute">
            导入的执行记录中出现 {tool.observedCount} 次
            {tool.lastObservedAt !== null ? ` · 最近 ${tool.lastObservedAt.slice(0, 16).replace("T", " ")}` : ""}
          </p>
        )}
        {notice !== null && <p className="text-[11px] text-warn">{notice}</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" data-testid={`fc-tool-edit-${tool.id}`} onClick={startEdit} className={GHOST_BUTTON}>
          编辑
        </button>
        <button type="button" data-testid={`fc-tool-delete-${tool.id}`} onClick={remove} className={DANGER_BUTTON}>
          {confirmDelete ? "再次点击以确认删除" : "删除"}
        </button>
      </div>
    </li>
  );
}

export function FunctionToolCatalog() {
  const functionTools = useInstructionStore((s) => s.functionTools);
  const [addDraft, setAddDraft] = useState<ToolEntryInput>(emptyToolInput);
  const [addNotice, setAddNotice] = useState<string | null>(null);
  const [addServerIssues, setAddServerIssues] = useState<ToolEntryIssue[]>([]);
  const [logText, setLogText] = useState("");
  const [outcome, setOutcome] = useState<ToolImportOutcome | null>(null);
  const takenNames = useMemo(() => functionTools.map((tool) => tool.name), [functionTools]);
  const addIssues = validateToolEntry(addDraft, takenNames);
  const atCapacity = functionTools.length >= TOOL_ENTRY_LIMITS.entriesMax;

  const addTool = () => {
    if (addIssues.length > 0) {
      setAddNotice("请先修正上方的问题，工具未添加。");
      return;
    }
    const result = useInstructionStore.getState().createFunctionTool(addDraft);
    if (result.ok) {
      setAddDraft(emptyToolInput());
      setAddServerIssues([]);
      setAddNotice(`已添加工具 ${result.value.name}`);
      return;
    }
    setAddServerIssues(result.error.code === "tool_validation" ? result.error.issues : []);
    setAddNotice(describeMutationError(result.error));
  };

  const runImport = () => {
    const result = useInstructionStore.getState().importToolCallLog(logText);
    setOutcome(result);
    if (result.ok) setLogText("");
  };

  return (
    <section data-testid="fc-catalog" className="space-y-4 rounded-xl border border-line bg-bg-card p-4">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-ink">工具目录</h3>
        <p className="text-[11px] text-ink-dim">
          自动采集模型执行任务时产生的工具调用未接入。目前只能导入执行记录（JSON 或 JSON Lines），或手动添加工具；
          导入只更新计数，不改变工具的版本。已有 {functionTools.length} / {TOOL_ENTRY_LIMITS.entriesMax} 个用户与执行记录工具。
        </p>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-ink">内置工具（只读）</h4>
        <p className="text-[10px] text-ink-mute">来源：{TOOL_CATALOG_SOURCE}；尚未与运行时注册表对账。</p>
        <ul className="grid gap-1.5 md:grid-cols-2">
          {REGISTERED_TOOLS.map((tool) => (
            <li key={tool.name} data-testid={`fc-builtin-${tool.name}`} className="rounded-lg border border-line/60 bg-bg-soft/40 px-3 py-1.5">
              <span className="font-mono text-xs text-ink">{tool.name}</span>
              <span className="ml-2 rounded bg-bg-card px-1.5 py-0.5 text-[10px] text-ink-mute">内置 · 只读</span>
              <p className="text-[10px] text-ink-dim">{tool.description}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-ink">用户添加与执行记录工具</h4>
        {functionTools.length === 0 && <p className="text-[11px] text-ink-mute">暂无。可在下方手动添加，或导入执行记录。</p>}
        <ul className="space-y-2">
          {functionTools.map((tool) => (
            <ToolRow key={tool.id} tool={tool} />
          ))}
        </ul>
      </div>

      <div className="space-y-2 rounded-lg border border-line/60 p-3">
        <h4 className="text-xs font-semibold text-ink">手动添加工具</h4>
        <div className="grid gap-2 md:grid-cols-2">
          <label className={LABEL_CLASS}>
            工具名（小写字母开头，仅含小写字母、数字与下划线）
            <input data-testid="fc-add-name" className={`${FIELD_CLASS} font-mono`} value={addDraft.name} onChange={(e) => setAddDraft({ ...addDraft, name: e.target.value })} />
          </label>
          <label className={LABEL_CLASS}>
            说明（可选）
            <input className={FIELD_CLASS} value={addDraft.description} onChange={(e) => setAddDraft({ ...addDraft, description: e.target.value })} />
          </label>
          <label className={`${LABEL_CLASS} md:col-span-2`}>
            参数结构（JSON 对象，留空即 {"{}"}；仅保存，不执行）
            <textarea rows={3} className={`${FIELD_CLASS} font-mono`} value={addDraft.inputSchemaText} onChange={(e) => setAddDraft({ ...addDraft, inputSchemaText: e.target.value })} />
          </label>
        </div>
        <ToolIssueList issues={[...addIssues, ...addServerIssues]} />
        {addNotice !== null && (
          <p data-testid="fc-add-notice" className="text-[11px] text-ink-dim">
            {addNotice}
          </p>
        )}
        <button type="button" data-testid="fc-add-submit" onClick={addTool} disabled={atCapacity || addIssues.length > 0} className={PRIMARY_BUTTON}>
          添加工具
        </button>
      </div>

      <div className="space-y-2 rounded-lg border border-line/60 p-3">
        <h4 className="text-xs font-semibold text-ink">导入执行记录</h4>
        <p className="text-[11px] text-ink-dim">
          粘贴 JSON（工具调用块数组、带 tool_calls 字段的对象或含 name 的对象）或 JSON Lines（每行一个 JSON）。内置工具只计入调用次数，不入库；超过 {TOOL_ENTRY_LIMITS.logMax} 字符的内容会被拒绝。
        </p>
        <textarea
          data-testid="fc-import-text"
          rows={5}
          className={`${FIELD_CLASS} font-mono`}
          value={logText}
          onChange={(e) => setLogText(e.target.value)}
          placeholder={'[{"type":"tool_use","name":"lookup_doc","input":{}}]'}
        />
        <button type="button" data-testid="fc-import-run" onClick={runImport} disabled={logText.trim() === ""} className={GHOST_BUTTON}>
          汇总导入
        </button>
        {outcome !== null &&
          (outcome.ok ? (
            <div data-testid="fc-import-summary" className="space-y-1 rounded-lg border border-line bg-bg-soft/60 p-3 text-[11px] text-ink-dim">
              <p>
                格式：{outcome.summary.format === "jsonl" ? "JSON Lines" : "JSON"}；共 {outcome.summary.totalCalls} 次工具调用；
                新增工具 {outcome.summary.createdTools} 个，更新 {outcome.summary.updatedTools} 个；
                内置工具调用 {outcome.summary.builtinCalls} 次（不入库）；超出上限跳过 {outcome.summary.skippedForCapacity} 个。
              </p>
              {outcome.summary.invalidNames.length > 0 && (
                <p className="text-warn">名称不合法，已忽略：{outcome.summary.invalidNames.join("、")}</p>
              )}
              {outcome.summary.errors.length > 0 && (
                <ul className="text-warn">
                  {outcome.summary.errors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p data-testid="fc-import-error" className="text-[11px] text-err">
              {outcome.reason === "empty" ? "请先粘贴执行记录。" : "无法识别为 JSON 或 JSON Lines，未导入。"}
              {outcome.errors.length > 0 ? ` ${outcome.errors.join("；")}` : ""}
            </p>
          ))}
      </div>
    </section>
  );
}
