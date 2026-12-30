// SPDX-License-Identifier: MIT OR Apache-2.0
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CanvasElement } from "@/types/ids";
import {
  DEFAULT_UNIFIED_LAYERS,
  UnifiedCanvasBar,
  elementMatchesUnifiedLayers,
} from "./UnifiedCanvasBar";

function makeEl(kind: CanvasElement["kind"]): CanvasElement {
  return {
    id: `el-${kind}`,
    canvas_id: "c-1",
    kind,
    x: 0,
    y: 0,
    width: 100,
    height: 60,
    rotation: 0,
    z_index: 1,
    content: {},
    locked: false,
    hidden: false,
    created_by: "u-1",
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  };
}

describe("UnifiedCanvasBar", () => {
  it("filters elements accurately by semantic layer", () => {
    expect(elementMatchesUnifiedLayers(makeEl("work_item_card"), DEFAULT_UNIFIED_LAYERS)).toBe(true);
    expect(elementMatchesUnifiedLayers(makeEl("sticky_note"), { ...DEFAULT_UNIFIED_LAYERS, tasks: false })).toBe(false);
    expect(elementMatchesUnifiedLayers(makeEl("worktree_node"), { ...DEFAULT_UNIFIED_LAYERS, git: false })).toBe(false);
    expect(elementMatchesUnifiedLayers(makeEl("embed"), { ...DEFAULT_UNIFIED_LAYERS, git: false })).toBe(false);
    expect(elementMatchesUnifiedLayers(makeEl("agent_cursor"), { ...DEFAULT_UNIFIED_LAYERS, agent: false })).toBe(false);
    expect(elementMatchesUnifiedLayers(makeEl("automation_node"), { ...DEFAULT_UNIFIED_LAYERS, flow: false })).toBe(false);
  });

  it("toggles layers, quick-adds nodes, and triggers sync callback", () => {
    const onToggleLayer = vi.fn();
    const onQuickAddNode = vi.fn();
    const onSyncAll = vi.fn();

    render(
      <UnifiedCanvasBar
        layers={DEFAULT_UNIFIED_LAYERS}
        onToggleLayer={onToggleLayer}
        onQuickAddNode={onQuickAddNode}
        onSyncAll={onSyncAll}
        elementCount={8}
        connectorCount={6}
      />,
    );

    expect(screen.getByText("节点 8 · 连线 6")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("unified-layer-git"));
    expect(onToggleLayer).toHaveBeenCalledWith("git");

    fireEvent.click(screen.getByTestId("unified-add-sticky"));
    expect(onQuickAddNode).toHaveBeenCalledWith("sticky_note", "新便签 / 想法", "#fef08a");

    fireEvent.click(screen.getByTestId("unified-add-flow"));
    expect(onQuickAddNode).toHaveBeenCalledWith("automation_node", "低代码节点 · AI/验证", "#a855f7");

    fireEvent.click(screen.getByTestId("unified-sync-btn"));
    expect(onSyncAll).toHaveBeenCalledTimes(1);
  });
});
