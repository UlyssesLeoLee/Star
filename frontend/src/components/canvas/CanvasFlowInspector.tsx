// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState } from "react";
import { clsx } from "clsx";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Play,
  Plus,
  Trash2,
  Workflow,
} from "lucide-react";
import type { CanvasConnector, CanvasElement } from "@/types/ids";
import { FLOW_NODE_REGISTRY } from "@/lib/canvas/flowNodeRegistry";
import type { UnifiedFlowRunResult } from "@/lib/canvas/unifiedFlowRunner";
import {
  useWorkflowTemplateStore,
  type SavedCanvasWorkflowTemplate,
} from "@/lib/canvas/workflowTemplateStore";

export interface SelectedFlowNodeEditorProps {
  selectedElement: CanvasElement;
  canEditContent: boolean;
  onUpdateElementContent?: (
    elementId: string,
    patch: Partial<CanvasElement["content"]>,
  ) => void;
  onRunFlow: (startFromElementId?: string) => void;
}

/**
 * Atomic inspector section for editing a selected `automation_node` and its `flow_config`.
 */
export function SelectedFlowNodeEditor({
  selectedElement,
  canEditContent,
  onUpdateElementContent,
  onRunFlow,
}: SelectedFlowNodeEditorProps) {
  const fk = selectedElement.content.flow_kind ?? "agent";
  const cfg = selectedElement.content.flow_config ?? {};
  const patchCfg = (patch: Record<string, unknown>) =>
    onUpdateElementContent?.(selectedElement.id, {
      flow_config: { ...cfg, ...patch },
    });

  return (
    <div className="space-y-2 rounded-lg border border-purple-500/30 bg-purple-500/5 p-2.5">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-purple-300 inline-flex items-center gap-1">
          <Workflow size={12} /> 低代码节点配置
        </span>
      </div>
      <div className="space-y-1">
        <label className="text-[10px] text-ink-mute">节点类型</label>
        <select
          disabled={!canEditContent}
          value={fk}
          onChange={(e) => {
            const nextKind = e.target.value as NonNullable<
              CanvasElement["content"]["flow_kind"]
            >;
            const meta = FLOW_NODE_REGISTRY[nextKind];
            onUpdateElementContent?.(selectedElement.id, {
              flow_kind: nextKind,
              subtitle: meta?.badge ?? nextKind.toUpperCase(),
              color: meta?.color ?? selectedElement.content.color,
            });
          }}
          className="w-full rounded border border-line bg-bg-card px-2 py-1 text-[11px] disabled:opacity-50"
        >
          {Object.values(FLOW_NODE_REGISTRY).map((meta) => (
            <option key={meta.kind} value={meta.kind}>
              {meta.kind} ({meta.label})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-[10px] text-ink-mute">副标题 / 契约摘要</label>
        <input
          type="text"
          disabled={!canEditContent}
          value={selectedElement.content.subtitle ?? ""}
          onChange={(e) =>
            onUpdateElementContent?.(selectedElement.id, {
              subtitle: e.target.value,
            })
          }
          className="w-full rounded border border-line bg-bg-card px-2 py-1 font-mono text-[11px] disabled:opacity-50"
        />
      </div>

      {fk === "if-else" && (
        <div className="space-y-1.5 rounded border border-line bg-bg-card p-2">
          <div className="text-[10px] font-semibold text-amber-300">
            条件表达式配置
          </div>
          <input
            type="text"
            disabled={!canEditContent}
            value={String(cfg.field ?? "status")}
            onChange={(e) => patchCfg({ field: e.target.value })}
            placeholder="字段名 (如 status)"
            className="w-full rounded border border-line bg-bg-soft px-2 py-1 font-mono text-[10px]"
          />
          <select
            disabled={!canEditContent}
            value={String(cfg.operator ?? "equals")}
            onChange={(e) => patchCfg({ operator: e.target.value })}
            className="w-full rounded border border-line bg-bg-soft px-2 py-1 text-[10px]"
          >
            <option value="equals">equals (等于)</option>
            <option value="not_equals">not_equals (不等于)</option>
            <option value="contains">contains (包含)</option>
          </select>
          <input
            type="text"
            disabled={!canEditContent}
            value={String(cfg.value ?? "ok")}
            onChange={(e) => patchCfg({ value: e.target.value })}
            placeholder="期望值 (如 ok)"
            className="w-full rounded border border-line bg-bg-soft px-2 py-1 font-mono text-[10px]"
          />
        </div>
      )}

      {fk === "agent" && (
        <div className="space-y-1.5 rounded border border-line bg-bg-card p-2">
          <div className="text-[10px] font-semibold text-purple-300">
            AI 执行配置
          </div>
          <textarea
            rows={2}
            disabled={!canEditContent}
            value={String(cfg.prompt ?? "")}
            onChange={(e) => patchCfg({ prompt: e.target.value })}
            placeholder="输入此步骤的提示词指令…"
            className="w-full rounded border border-line bg-bg-soft p-1.5 text-[10px]"
          />
          <label className="flex items-center gap-1.5 text-[10px] text-ink-dim">
            <input
              type="checkbox"
              disabled={!canEditContent}
              checked={Boolean(cfg.liveExecute)}
              onChange={(e) => patchCfg({ liveExecute: e.target.checked })}
            />
            运行时真实调用本地 Runtime CLI Agent
          </label>
        </div>
      )}

      {fk === "http" && (
        <div className="space-y-1.5 rounded border border-line bg-bg-card p-2">
          <div className="text-[10px] font-semibold text-blue-300">
            HTTP 请求配置（受控 HTTPS + SSRF 防护）
          </div>
          <input
            type="text"
            disabled={!canEditContent}
            value={String(cfg.url ?? "")}
            onChange={(e) => patchCfg({ url: e.target.value })}
            placeholder="https://api.example.com/hook"
            className="w-full rounded border border-line bg-bg-soft px-2 py-1 font-mono text-[10px]"
          />
          <label className="flex items-center gap-1.5 text-[10px] text-ink-dim">
            <input
              type="checkbox"
              disabled={!canEditContent}
              checked={Boolean(cfg.liveExecute)}
              onChange={(e) => patchCfg({ liveExecute: e.target.checked })}
            />
            启用 SSRF 实时地址校验
          </label>
        </div>
      )}

      {fk === "wait" && (
        <div className="space-y-1 rounded border border-line bg-bg-card p-2">
          <label className="text-[10px] text-ink-mute">
            等待秒数 (0-2s 演练上限)
          </label>
          <input
            type="number"
            min={0}
            max={60}
            disabled={!canEditContent}
            value={Number(cfg.seconds ?? 1)}
            onChange={(e) => patchCfg({ seconds: Number(e.target.value) })}
            className="w-full rounded border border-line bg-bg-soft px-2 py-1 font-mono text-[10px]"
          />
        </div>
      )}

      {(fk === "code" || fk === "verify") && (
        <div className="space-y-1 rounded border border-line bg-bg-card p-2">
          <label className="text-[10px] text-ink-mute">
            {fk === "verify" ? "验证命令" : "脚本代码"}
          </label>
          <textarea
            rows={2}
            disabled={!canEditContent}
            value={String(
              fk === "verify" ? (cfg.command ?? "npm test") : (cfg.code ?? ""),
            )}
            onChange={(e) =>
              patchCfg(
                fk === "verify"
                  ? { command: e.target.value }
                  : { code: e.target.value },
              )
            }
            className="w-full rounded border border-line bg-bg-soft p-1.5 font-mono text-[10px]"
          />
        </div>
      )}

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => onRunFlow()}
          className="cursor-pointer flex flex-1 items-center justify-center gap-1 rounded-md bg-accent py-1.5 text-[11px] font-semibold text-[#111827] hover:bg-accent-soft"
        >
          <Play size={11} /> 运行流程
        </button>
        <button
          type="button"
          onClick={() => onRunFlow(selectedElement.id)}
          title="从此节点断点续跑"
          className="cursor-pointer rounded-md border border-line bg-bg-card px-2 py-1.5 text-[10px] text-ink-dim hover:border-accent hover:text-ink"
        >
          从此处续跑
        </button>
      </div>
    </div>
  );
}

export interface CanvasFlowOverviewPanelProps {
  readOnly?: boolean;
  flowResult: UnifiedFlowRunResult | null;
  elements?: CanvasElement[];
  connectors?: CanvasConnector[];
  onRunFlow: (startFromElementId?: string) => void;
  onFocusElement: (elementId: string) => void;
  onApplyWorkflowTemplate?: (tpl: SavedCanvasWorkflowTemplate) => void;
}

/**
 * Atomic Flow Runner + Reusable Workflow Template manager tab inside UnifiedCanvasInspector.
 */
export function CanvasFlowOverviewPanel({
  readOnly = false,
  flowResult,
  elements = [],
  connectors = [],
  onRunFlow,
  onFocusElement,
  onApplyWorkflowTemplate,
}: CanvasFlowOverviewPanelProps) {
  const templates = useWorkflowTemplateStore((s) => s.templates);
  const saveFromCanvas = useWorkflowTemplateStore((s) => s.saveFromCanvas);
  const deleteTemplate = useWorkflowTemplateStore((s) => s.deleteTemplate);
  const [tplName, setTplName] = useState("");
  const [tplNotice, setTplNotice] = useState<string | null>(null);

  const handleSaveTemplate = () => {
    const saved = saveFromCanvas({
      name: tplName,
      elements,
      connectors,
    });
    if (!saved) {
      setTplNotice("请先在画布上放置流程/Agent/任务节点并填写模板名称。");
      return;
    }
    setTplName("");
    setTplNotice(`已保存模板「${saved.name}」（${saved.nodes.length} 节点）`);
  };

  return (
    <div className="space-y-2.5" data-testid="inspector-flow-panel">
      <p className="text-[11px] text-ink-dim">
        在同一画布上连接节点右端输出口与目标左端输入口，即可直接执行 ComfyUI
        级低代码编排。
      </p>
      <button
        type="button"
        data-testid="inspector-run-flow-btn"
        onClick={() => onRunFlow()}
        className="cursor-pointer flex w-full items-center justify-center gap-1.5 rounded-md bg-accent py-1.5 text-[11px] font-semibold text-[#111827] hover:bg-accent-soft"
      >
        <Play size={12} /> 校验并运行画布流程
      </button>

      {flowResult && (
        <div className="space-y-2">
          <div
            className={clsx(
              "rounded-md border px-2.5 py-1.5 text-[11px]",
              flowResult.ok
                ? "border-ok/40 bg-ok/10 text-ok"
                : "border-err/40 bg-err/10 text-err",
            )}
          >
            {flowResult.ok
              ? `运行通过 · 共执行 ${flowResult.steps.length} 个节点`
              : "流程校验发现阻断项"}
          </div>
          {flowResult.issues.map((issue, idx) => (
            <div
              key={idx}
              className="rounded border border-warn/40 bg-warn/10 px-2 py-1.5 text-[10px] text-warn"
            >
              {issue.message}
            </div>
          ))}
          <div className="space-y-1">
            {flowResult.steps.map((step) => (
              <button
                key={step.elementId}
                type="button"
                onClick={() => onFocusElement(step.elementId)}
                className="cursor-pointer flex w-full items-start gap-2 rounded-md border border-line bg-bg-soft/70 p-2 text-left hover:border-accent"
              >
                {step.status === "failed" ? (
                  <AlertTriangle
                    size={12}
                    className="mt-0.5 shrink-0 text-err"
                  />
                ) : (
                  <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-ok" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">
                    {step.order}. {step.title}
                  </span>
                  <span className="block text-[10px] text-ink-mute">
                    {step.summary} · {step.durationMs}ms
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reusable Workflow Templates (FR-BENCH-001) */}
      <div
        data-testid="inspector-workflow-templates"
        className="space-y-2 rounded-lg border border-line bg-bg-soft/50 p-2.5"
      >
        <div className="flex items-center justify-between text-[10px] font-semibold text-ink">
          <span className="inline-flex items-center gap-1">
            <Bookmark size={11} className="text-accent" /> 可复用流程模板 (
            {templates.length})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            disabled={readOnly}
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder="将当前画布保存为模板…"
            className="h-7 flex-1 rounded border border-line bg-bg-card px-2 text-[10px] text-ink disabled:opacity-50"
          />
          <button
            type="button"
            disabled={readOnly || !tplName.trim() || elements.length === 0}
            data-testid="inspector-save-template-btn"
            onClick={handleSaveTemplate}
            className="cursor-pointer h-7 rounded border border-accent/40 bg-accent/15 px-2 text-[10px] font-semibold text-accent hover:bg-accent/25 disabled:opacity-40"
          >
            保存
          </button>
        </div>
        {tplNotice && (
          <div className="text-[10px] text-ok">{tplNotice}</div>
        )}
        {templates.length > 0 && (
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center justify-between gap-1.5 rounded border border-line bg-bg-card px-2 py-1 text-[10px]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">{tpl.name}</div>
                  <div className="font-mono text-[9px] text-ink-mute">
                    {tpl.nodes.length} 节点 · {tpl.edges.length} 连线
                  </div>
                </div>
                {onApplyWorkflowTemplate && !readOnly && (
                  <button
                    type="button"
                    onClick={() => onApplyWorkflowTemplate(tpl)}
                    className="cursor-pointer inline-flex items-center gap-0.5 rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent hover:bg-accent/20"
                  >
                    <Plus size={10} /> 插入
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`删除模板 ${tpl.name}`}
                  onClick={() => deleteTemplate(tpl.id)}
                  className="cursor-pointer rounded p-0.5 text-ink-mute hover:text-err"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
