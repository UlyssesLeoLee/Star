import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WorkflowBuilder } from "./WorkflowBuilder";
import {
  CANVAS_VIEWBOX,
  clampViewportZoom,
  panViewportByClientDelta,
  viewportTransformAttr,
  zoomViewportAtClient,
} from "@/lib/canvas/coords";

describe("WorkflowBuilder shared infinite viewport (AC-W1.3-VIEWPORT-SHARED)", () => {
  it("renders with the canonical CANVAS_VIEWBOX and controlled viewport transform", () => {
    const onViewportChange = vi.fn();
    render(
      <WorkflowBuilder
        viewport={{ x: 120, y: -40, zoom: 1.5 }}
        onViewportChange={onViewportChange}
        scopeContext={{ canvasId: "cnv-shared-1", worktreeId: "wt-1" }}
      />,
    );

    const svg = screen.getByTestId("workflow-canvas");
    expect(svg.getAttribute("viewBox")).toBe(
      `${CANVAS_VIEWBOX.x} ${CANVAS_VIEWBOX.y} ${CANVAS_VIEWBOX.width} ${CANVAS_VIEWBOX.height}`,
    );

    const group = screen.getByTestId("workflow-viewport-group");
    expect(group.getAttribute("transform")).toBe(viewportTransformAttr({ x: 120, y: -40, zoom: 1.5 }));
    expect(screen.getByTestId("workflow-viewport-hud").textContent).toContain("150%");
    expect(screen.getByTestId("workflow-viewport-hud").textContent).toContain("(120, -40)");
  });

  it("propagates zoom and reset actions back through onViewportChange", () => {
    const onViewportChange = vi.fn();
    render(
      <WorkflowBuilder
        viewport={{ x: 50, y: 25, zoom: 1 }}
        onViewportChange={onViewportChange}
      />,
    );

    fireEvent.click(screen.getByLabelText("zoom in"));
    expect(onViewportChange).toHaveBeenCalledWith({ x: 50, y: 25, zoom: 1.1 });

    fireEvent.click(screen.getByTestId("workflow-zoom-reset"));
    expect(onViewportChange).toHaveBeenLastCalledWith({ x: 0, y: 0, zoom: 1 });
  });

  it("enforces readOnly authorization guard while keeping viewport pan/zoom active", () => {
    const onViewportChange = vi.fn();
    render(
      <WorkflowBuilder
        viewport={{ x: 0, y: 0, zoom: 1 }}
        onViewportChange={onViewportChange}
        readOnly
      />,
    );

    expect(screen.getByTestId("workflow-readonly-badge")).toBeTruthy();

    const initialNodes = screen.getAllByTestId(/^workflow-node-/).length;
    fireEvent.click(screen.getByTestId("workflow-add-trigger"));
    expect(screen.getAllByTestId(/^workflow-node-/).length).toBe(initialNodes);

    // Viewport controls still work in readOnly mode
    fireEvent.click(screen.getByLabelText("zoom out"));
    expect(onViewportChange).toHaveBeenCalledWith({ x: 0, y: 0, zoom: 0.9 });
  });

  it("keeps shared coordinate helpers consistent between pan and cursor-anchored zoom", () => {
    const rect = { left: 0, top: 0, width: 1200, height: 800 };
    const base = { x: 100, y: 50, zoom: 1 };

    const panned = panViewportByClientDelta(120, -60, rect, CANVAS_VIEWBOX, base);
    expect(panned).toEqual({ x: -20, y: 110, zoom: 1 });

    const zoomed = zoomViewportAtClient({ clientX: 600, clientY: 400 }, rect, CANVAS_VIEWBOX, base, 2);
    expect(zoomed.zoom).toBe(2);
    // World point at center (600/1 + 100 = 700, 400/1 + 50 = 450) stays pinned at (600, 400)
    expect(zoomed.x).toBeCloseTo(400, 5);
    expect(zoomed.y).toBeCloseTo(250, 5);
    expect(clampViewportZoom(99)).toBe(3);
    expect(clampViewportZoom(0.01)).toBe(0.25);
  });
});
