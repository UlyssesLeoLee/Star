// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { clsx } from "clsx";
import {
  Bot,
  GitBranch,
  KanbanSquare,
  Layers,
  PanelLeft,
  PanelRight,
  Play,
  RefreshCw,
  StickyNote,
  Workflow,
} from "lucide-react";
import type { CanvasElement, CanvasElementKind } from "@/types/ids";

export type UnifiedCanvasLayerKey = "tasks" | "git" | "agent" | "flow";

export const DEFAULT_UNIFIED_LAYERS: Record<UnifiedCanvasLayerKey, boolean> = {
  tasks: true,
  git: true,
  agent: true,
  flow: true,
};

const LAYER_META: ReadonlyArray<{
  key: UnifiedCanvasLayerKey;
  label: string;
  icon: typeof Layers;
}> = [
  { key: "tasks", label: "任务/Miro", icon: KanbanSquare },
  { key: "git", label: "Git/分支", icon: GitBranch },
  { key: "agent", label: "Agent", icon: Bot },
  { key: "flow", label: "低代码流程", icon: Workflow },
];

export function elementMatchesUnifiedLayers(
  el: Pick<CanvasElement, "kind">,
  layers: Record<UnifiedCanvasLayerKey, boolean>,
): boolean {
  switch (el.kind) {
    case "work_item_card":
    case "sticky_note":
    case "text":
    case "shape":
    case "comment_pin":
    case "path":
    case "image":
      return layers.tasks;
    case "worktree_node":
    case "embed":
      return layers.git;
    case "agent_cursor":
      return layers.agent;
    case "automation_node":
      return layers.flow;
    default:
      return true;
  }
}

export interface UnifiedCanvasBarProps {
  layers: Record<UnifiedCanvasLayerKey, boolean>;
  onToggleLayer: (key: UnifiedCanvasLayerKey) => void;
  onQuickAddNode: (kind: CanvasElementKind, label: string, color?: string) => void;
  onSyncAll?: () => void;
  onRunFlow?: () => void;
  paletteOpen?: boolean;
  onTogglePalette?: () => void;
  inspectorOpen?: boolean;
  onToggleInspector?: () => void;
  readOnly?: boolean;
  elementCount: number;
  connectorCount: number;
  collaborators?: Array<{
    actorId: string;
    actorLabel: string;
    status: "viewing" | "editing" | "running_agent";
  }>;
  lockedByOther?: string | null;
}

/**
 * Single unified control strip for the consolidated Infinite Canvas.
 * Replaces multi-tab canvas fragmentation with simultaneous semantic layers,
 * one-click Miro + ComfyUI/Low-Code node insertion, live flow execution,
 * and collapsible Palette / Inspector docks.
 */
export function UnifiedCanvasBar({
  layers,
  onToggleLayer,
  onQuickAddNode,
  onSyncAll,
  onRunFlow,
  paletteOpen = false,
  onTogglePalette,
  inspectorOpen = false,
  onToggleInspector,
  readOnly = false,
  elementCount,
  connectorCount,
  collaborators = [],
  lockedByOther = null,
}: UnifiedCanvasBarProps) {
  return (
    <div
      data-testid="unified-canvas-bar"
      className="flex flex-wrap items-center gap-2 border-b border-line bg-bg-card/95 px-3 py-1.5 text-[11px]"
    >
      {/* Left dock toggle: Node Palette */}
      {onTogglePalette && (
        <button
          type="button"
          onClick={onTogglePalette}
          aria-pressed={paletteOpen}
          data-testid="unified-toggle-palette"
          className={clsx(
            "cursor-pointer inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
            paletteOpen
              ? "border-accent/60 bg-accent/15 text-accent"
              : "border-line bg-bg-soft text-ink hover:border-accent/50",
          )}
        >
          <PanelLeft size={11} />
          节点库
        </button>
      )}

      {/* Semantic layer toggles */}
      <div className="flex items-center gap-1">
        <Layers size={12} className="text-ink-mute mr-0.5" />
        {LAYER_META.map(({ key, label, icon: Icon }) => {
          const active = layers[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => onToggleLayer(key)}
              aria-pressed={active}
              data-testid={`unified-layer-${key}`}
              className={clsx(
                "cursor-pointer inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
                active
                  ? "border-accent/50 bg-accent/15 text-accent"
                  : "border-line bg-bg-soft text-ink-mute hover:text-ink",
              )}
            >
              <Icon size={10} />
              {label}
            </button>
          );
        })}
      </div>

      <span className="h-4 w-px bg-line hidden sm:inline-block" />

      {/* Quick-insert Miro + Low-Code nodes onto the SAME canvas */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={readOnly}
          onClick={() => onQuickAddNode("sticky_note", "新便签 / 想法", "#fef08a")}
          data-testid="unified-add-sticky"
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-soft px-2 py-0.5 text-[10px] hover:border-accent disabled:opacity-40"
        >
          <StickyNote size={10} /> 便签
        </button>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => onQuickAddNode("work_item_card", "新任务卡", "#22c55e")}
          data-testid="unified-add-task"
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-soft px-2 py-0.5 text-[10px] hover:border-accent disabled:opacity-40"
        >
          <KanbanSquare size={10} /> 任务
        </button>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => onQuickAddNode("automation_node", "低代码节点 · AI/验证", "#a855f7")}
          data-testid="unified-add-flow"
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-soft px-2 py-0.5 text-[10px] hover:border-accent disabled:opacity-40"
        >
          <Workflow size={10} /> 流程
        </button>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => onQuickAddNode("worktree_node", "branch: feat/new", "#0ea5e9")}
          data-testid="unified-add-git"
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-soft px-2 py-0.5 text-[10px] hover:border-accent disabled:opacity-40"
        >
          <GitBranch size={10} /> Git
        </button>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => onQuickAddNode("agent_cursor", "Agent 节点", "#f97316")}
          data-testid="unified-add-agent"
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-soft px-2 py-0.5 text-[10px] hover:border-accent disabled:opacity-40"
        >
          <Bot size={10} /> Agent
        </button>
      </div>

      <span className="flex-1" />

      {lockedByOther && (
        <span
          data-testid="unified-canvas-lock-warning"
          className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300"
        >
          🔒 {lockedByOther} 正在编辑
        </span>
      )}

      {collaborators.length > 0 && (
        <span
          data-testid="unified-canvas-presence"
          title={collaborators.map((c) => `${c.actorLabel} (${c.status})`).join(" · ")}
          className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          在线 {collaborators.length}
        </span>
      )}

      <span className="font-mono text-[10px] text-ink-mute hidden lg:inline">
        节点 {elementCount} · 连线 {connectorCount}
      </span>

      {onRunFlow && (
        <button
          type="button"
          onClick={onRunFlow}
          data-testid="unified-run-flow-btn"
          className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-ok/40 bg-ok/15 px-2 py-0.5 text-[10px] font-semibold text-ok hover:bg-ok/25"
        >
          <Play size={10} />
          运行流程
        </button>
      )}

      {onSyncAll && (
        <button
          type="button"
          disabled={readOnly}
          onClick={onSyncAll}
          data-testid="unified-sync-btn"
          className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/20 disabled:opacity-40"
        >
          <RefreshCw size={10} />
          同步全景
        </button>
      )}

      {onToggleInspector && (
        <button
          type="button"
          onClick={onToggleInspector}
          aria-pressed={inspectorOpen}
          data-testid="unified-toggle-inspector"
          className={clsx(
            "cursor-pointer inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
            inspectorOpen
              ? "border-accent/60 bg-accent/15 text-accent"
              : "border-line bg-bg-soft text-ink hover:border-accent/50",
          )}
        >
          <PanelRight size={11} />
          检查器
        </button>
      )}
    </div>
  );
}
