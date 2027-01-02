// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { CanvasView } from "@/components/CanvasView";
import { I18nProvider } from "@/lib/i18n";
import {
  CANVAS_VIEWBOX,
  clientToSvg,
  clientToWorld,
  letterboxTransform,
  worldToSvg,
  type RectLike,
  type ViewportLike,
} from "@/lib/canvas/coords";
import type { Canvas, CanvasConnector, CanvasElement } from "@/types/ids";
import { useStore } from "@/lib/store";

function renderWithI18n(ui: ReactNode) {
  return render(<I18nProvider initialLanguage="zh-CN">{ui}</I18nProvider>);
}

function mockSvgRect(rect: RectLike) {
  const svg = screen.getByTestId("canvas-svg");
  vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => rect,
  } as DOMRect);
  return svg;
}

const makeFlowNode = (
  id: string,
  flowKind: NonNullable<CanvasElement["content"]["flow_kind"]>,
  x: number,
  y: number,
  width = 220,
  height = 84,
): CanvasElement => ({
  id,
  canvas_id: "canvas-flow-1",
  kind: "automation_node",
  x,
  y,
  width,
  height,
  rotation: 0,
  z_index: 1,
  content: {
    text: `${flowKind} node`,
    subtitle: flowKind.toUpperCase(),
    flow_kind: flowKind,
  },
  locked: false,
  hidden: false,
  created_by: "usr-001",
  created_at: "2027-01-01T00:00:00Z",
  updated_at: "2027-01-01T00:00:00Z",
});

describe("Infinite Canvas Flow Linking & Text Alignment Regression Suite", () => {
  beforeEach(() => {
    useStore.setState({
      canvasElements: [],
      canvasConnectors: [],
      workItems: [],
      worktrees: [],
    });
  });

  it("Repro 1A: unconnected flow nodes have visible interactive ports, and dragging reveals target ports for real browser hit-testing", () => {
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-flow-1",
      viewport: { x: 0, y: 0, zoom: 1 },
      frames: [],
    };
    const elements = [
      makeFlowNode("flow-a", "trigger", 80, 120),
      makeFlowNode("flow-b", "agent", 420, 120),
    ];

    renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={elements}
        connectors={[]}
        localStoreMode
        onCreateElement={async () => ({ id: "el-new" })}
      />,
    );
    mockSvgRect({ left: 0, top: 0, width: 1200, height: 800 });

    // Flow nodes must expose visible interactive ports even before being selected or connected
    const portsA = screen.getByTestId("canvas-ports-flow-a");
    const portsB = screen.getByTestId("canvas-ports-flow-b");
    expect(portsA.style.opacity).toBe("1");
    expect(portsA.style.pointerEvents).toBe("auto");
    expect(portsB.style.opacity).toBe("1");
    expect(portsB.style.pointerEvents).toBe("auto");

    // Hovering a regular non-flow node wrapper must also reveal its ports
    const sticky: CanvasElement = {
      id: "sticky-1",
      canvas_id: "canvas-flow-1",
      kind: "sticky_note",
      x: 80,
      y: 300,
      width: 180,
      height: 100,
      rotation: 0,
      z_index: 1,
      content: { text: "note" },
      locked: false,
      hidden: false,
      created_by: "usr-001",
      created_at: "2027-01-01T00:00:00Z",
      updated_at: "2027-01-01T00:00:00Z",
    };
    renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={[...elements, sticky]}
        connectors={[]}
        localStoreMode
        onCreateElement={async () => ({ id: "el-new" })}
      />,
    );
    const stickyWrapper = screen.getByTestId("canvas-element-sticky-1");
    fireEvent.mouseEnter(stickyWrapper);
    expect(screen.getByTestId("canvas-ports-sticky-1").style.opacity).toBe("1");
    expect(screen.getByTestId("canvas-ports-sticky-1").style.pointerEvents).toBe("auto");
  });

  it("Repro 1B: port-drag preview path stays in SVG viewBox coordinates under zoom, pan, and letterbox", () => {
    const viewport: ViewportLike = { x: 100, y: 50, zoom: 1.5 };
    const rect: RectLike = { left: 40, top: 20, width: 1440, height: 700 };
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-flow-1",
      viewport,
      frames: [],
    };
    const elements = [
      makeFlowNode("if-1", "if-else", 120, 100, 220, 90),
      makeFlowNode("merge-1", "merge", 480, 100, 220, 90),
    ];

    renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={elements}
        connectors={[]}
        localStoreMode
        onCreateElement={async () => ({ id: "el-new" })}
      />,
    );
    const svg = mockSvgRect(rect);

    // Drag from if-else's second output port ("false", located at y + 2/3 * height)
    const falsePort = screen.getByTestId("canvas-port-if-1-false");
    fireEvent.mouseDown(falsePort, { clientX: 500, clientY: 220 });

    const moveClient = { clientX: 820, clientY: 360 };
    fireEvent.mouseMove(svg, moveClient);

    const preview = screen.getByTestId("canvas-port-drag-preview");
    const d = preview.getAttribute("d") ?? "";
    const match = /^M\s+([-\d.]+)\s+([-\d.]+)\s+C\s+[-\d.]+\s+[-\d.]+,\s+[-\d.]+\s+[-\d.]+,\s+([-\d.]+)\s+([-\d.]+)$/.exec(d);
    expect(match).not.toBeNull();
    const startX = Number(match![1]);
    const startY = Number(match![2]);
    const endX = Number(match![3]);
    const endY = Number(match![4]);

    // Expected start in SVG coordinates: if-1 right edge, false port at 2/3 height
    const expectedStart = worldToSvg(120 + 220, 100 + (90 * 2) / 3, viewport);
    const expectedEnd = clientToSvg(moveClient, rect, CANVAS_VIEWBOX);

    expect(startX).toBeCloseTo(expectedStart.x, 1);
    expect(startY).toBeCloseTo(expectedStart.y, 1);
    expect(endX).toBeCloseTo(expectedEnd.x, 1);
    expect(endY).toBeCloseTo(expectedEnd.y, 1);
  });

  it("Repro 1C: multi-port drag preserves exact from_port / to_port and renders connector anchored at true port coordinates; body drop also connects", () => {
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-flow-1",
      viewport: { x: 0, y: 0, zoom: 1 },
      frames: [],
    };
    const elements = [
      makeFlowNode("if-1", "if-else", 100, 100, 220, 90),
      makeFlowNode("merge-1", "merge", 460, 100, 220, 90),
      makeFlowNode("agent-1", "agent", 460, 260, 220, 90),
    ];

    const { rerender } = renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={elements}
        connectors={[]}
        localStoreMode
        onCreateElement={async () => ({ id: "el-new" })}
      />,
    );
    mockSvgRect({ left: 0, top: 0, width: 1200, height: 800 });

    // 1. Drag if-1:false -> merge-1:in-2
    fireEvent.mouseDown(screen.getByTestId("canvas-port-if-1-false"), { clientX: 320, clientY: 160 });
    fireEvent.mouseUp(screen.getByTestId("canvas-port-merge-1-in-2"), { clientX: 460, clientY: 160 });

    const createdMulti = useStore
      .getState()
      .canvasConnectors.find((c) => c.from_element_id === "if-1" && c.to_element_id === "merge-1");
    expect(createdMulti).toBeTruthy();
    expect(createdMulti?.from_port).toBe("false");
    expect(createdMulti?.to_port).toBe("in-2");

    // Verify rendered bezier endpoints use exact port Y = 100 + 90 * 2/3 = 160 (NOT node center 145)
    rerender(
      <I18nProvider initialLanguage="zh-CN">
        <CanvasView
          canvas={canvas}
          elements={elements}
          connectors={useStore.getState().canvasConnectors}
          localStoreMode
          onCreateElement={async () => ({ id: "el-new" })}
        />
      </I18nProvider>,
    );
    const connGroup = screen.getByTestId(`canvas-connector-${createdMulti!.id}`);
    const visiblePath = connGroup.querySelectorAll("path")[1];
    const d = visiblePath?.getAttribute("d") ?? "";
    expect(d.startsWith("M 320 160")).toBe(true);
    expect(d.endsWith("460 160")).toBe(true);

    // 2. Drag if-1:output and drop anywhere on agent-1 body -> snaps to agent-1 input port
    fireEvent.mouseDown(screen.getByTestId("canvas-port-if-1-output"), { clientX: 320, clientY: 130 });
    fireEvent.mouseUp(screen.getByTestId("canvas-element-agent-1"), { clientX: 520, clientY: 300 });

    const bodyDropped = useStore
      .getState()
      .canvasConnectors.find((c) => c.from_element_id === "if-1" && c.to_element_id === "agent-1");
    expect(bodyDropped).toBeTruthy();
    expect(bodyDropped?.from_port).toBe("output");
    expect(bodyDropped?.to_port).toBe("input");
  });

  it("Repro 2A: placing text anchors horizontally at clicked world X (no -width/2 jump) and opens inline editor immediately", async () => {
    const viewport: ViewportLike = { x: 50, y: 30, zoom: 1.25 };
    const rect: RectLike = { left: 100, top: 60, width: 1440, height: 700 };
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-text-1",
      viewport,
      frames: [],
    };
    const created: Array<{
      kind: CanvasElement["kind"];
      x: number;
      y: number;
      width: number;
      height: number;
      content: CanvasElement["content"];
    }> = [];
    let elements: CanvasElement[] = [];

    const { rerender } = renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={elements}
        connectors={[]}
        localStoreMode
        onCreateElement={async (body) => {
          created.push(body);
          const id = "el-text-created";
          elements = [
            {
              id,
              canvas_id: canvas.id,
              kind: body.kind,
              x: body.x,
              y: body.y,
              width: body.width,
              height: body.height,
              rotation: 0,
              z_index: body.z_index,
              content: body.content,
              locked: false,
              hidden: false,
              created_by: "usr-001",
              created_at: "2027-01-01T00:00:00Z",
              updated_at: "2027-01-01T00:00:00Z",
            },
          ];
          return { id };
        }}
      />,
    );
    const svg = mockSvgRect(rect);

    fireEvent.click(screen.getByTestId("canvas-tool-text"));
    const clickClient = { clientX: 700, clientY: 360 };
    fireEvent.click(svg, clickClient);

    await waitFor(() => expect(created.length).toBe(1));
    const expectedWorld = clientToWorld(clickClient, rect, CANVAS_VIEWBOX, viewport);

    // Text starts right at cursor X (NOT shifted left by width/2 = 100px!)
    expect(Math.abs(created[0].x - Math.round(expectedWorld.x))).toBeLessThanOrEqual(1);

    // Re-render with the created element in props -> inline edit overlay should open immediately
    rerender(
      <I18nProvider initialLanguage="zh-CN">
        <CanvasView
          canvas={canvas}
          elements={elements}
          connectors={[]}
          localStoreMode
          onCreateElement={async () => ({ id: "unused" })}
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId("canvas-edit-overlay")).toBeTruthy();
  });

  it("Repro 2B: inline text edit overlay matches exact container CSS pixel projection under letterbox + zoom and commits on blur", () => {
    const viewport: ViewportLike = { x: 50, y: 30, zoom: 1.25 };
    const rect: RectLike = { left: 100, top: 60, width: 1440, height: 700 };
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-text-1",
      viewport,
      frames: [],
    };
    const textEl: CanvasElement = {
      id: "el-text-1",
      canvas_id: "canvas-text-1",
      kind: "text",
      x: 300,
      y: 200,
      width: 200,
      height: 60,
      rotation: 0,
      z_index: 1,
      content: { text: "初始文字" },
      locked: false,
      hidden: false,
      created_by: "usr-001",
      created_at: "2027-01-01T00:00:00Z",
      updated_at: "2027-01-01T00:00:00Z",
    };
    const onUpdate = vi.fn();

    renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={[textEl]}
        connectors={[]}
        localStoreMode
        onUpdateElementContent={onUpdate}
        onCreateElement={async () => ({ id: "el-new" })}
      />,
    );
    mockSvgRect(rect);

    fireEvent.doubleClick(screen.getByTestId("canvas-element-el-text-1"));
    const overlay = screen.getByTestId("canvas-edit-overlay");

    // Compute exact SVG -> container CSS pixel projection
    const { s, ox, oy } = letterboxTransform(rect, CANVAS_VIEWBOX);
    const svgTopLeft = worldToSvg(textEl.x, textEl.y, viewport);
    const expectedLeft = (svgTopLeft.x - CANVAS_VIEWBOX.x) / s + ox;
    const expectedTop = (svgTopLeft.y - CANVAS_VIEWBOX.y) / s + oy;
    const expectedWidth = (textEl.width * viewport.zoom) / s;
    const expectedHeight = (textEl.height * viewport.zoom) / s;

    expect(parseFloat(overlay.style.left)).toBeCloseTo(expectedLeft, 1);
    expect(parseFloat(overlay.style.top)).toBeCloseTo(expectedTop, 1);
    expect(parseFloat(overlay.style.width)).toBeCloseTo(expectedWidth, 1);
    expect(parseFloat(overlay.style.height)).toBeCloseTo(expectedHeight, 1);

    // Editing and blurring commits the updated text
    const textarea = screen.getByTestId("canvas-edit-textarea");
    fireEvent.change(textarea, { target: { value: "更新后的文字" } });
    fireEvent.blur(textarea);
    expect(onUpdate).toHaveBeenCalledWith("el-text-1", { text: "更新后的文字" });
    expect(screen.queryByTestId("canvas-edit-overlay")).toBeNull();
  });

  it("Repro 1D: reverse port drag (input -> output) normalizes edge direction, highlights non-flow drop targets, and prevents duplicates", () => {
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-flow-1",
      viewport: { x: 0, y: 0, zoom: 1 },
      frames: [],
    };
    const elements: CanvasElement[] = [
      makeFlowNode("trig-1", "trigger", 60, 100),
      makeFlowNode("ag-1", "agent", 420, 100),
      {
        id: "card-1",
        canvas_id: "canvas-flow-1",
        kind: "work_item_card",
        x: 780,
        y: 100,
        width: 220,
        height: 100,
        rotation: 0,
        z_index: 1,
        content: { text: "Task Card" },
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
    ];

    const { rerender } = renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={elements}
        connectors={[]}
        localStoreMode
        onCreateElement={async () => ({ id: "el-new" })}
      />,
    );
    mockSvgRect({ left: 0, top: 0, width: 1200, height: 800 });

    // Start dragging from ag-1 input port -> non-flow card-1 ports become interactive too
    fireEvent.mouseDown(screen.getByTestId("canvas-port-ag-1-input"), { clientX: 420, clientY: 142 });
    expect(screen.getByTestId("canvas-ports-card-1").style.opacity).toBe("1");
    expect(screen.getByTestId("canvas-ports-card-1").style.pointerEvents).toBe("auto");

    // Release on trig-1 output port -> normalized as trig-1:output -> ag-1:input
    fireEvent.mouseUp(screen.getByTestId("canvas-port-trig-1-output"), { clientX: 280, clientY: 142 });
    const conns = useStore.getState().canvasConnectors;
    expect(conns).toHaveLength(1);
    expect(conns[0].from_element_id).toBe("trig-1");
    expect(conns[0].from_port).toBe("output");
    expect(conns[0].to_element_id).toBe("ag-1");
    expect(conns[0].to_port).toBe("input");

    // Dragging the exact same port pair again must NOT create a duplicate edge
    rerender(
      <I18nProvider initialLanguage="zh-CN">
        <CanvasView
          canvas={canvas}
          elements={elements}
          connectors={useStore.getState().canvasConnectors}
          localStoreMode
          onCreateElement={async () => ({ id: "el-new" })}
        />
      </I18nProvider>,
    );
    fireEvent.mouseDown(screen.getByTestId("canvas-port-trig-1-output"), { clientX: 280, clientY: 142 });
    fireEvent.mouseUp(screen.getByTestId("canvas-port-ag-1-input"), { clientX: 420, clientY: 142 });
    expect(useStore.getState().canvasConnectors).toHaveLength(1);
  });

  it("Repro 2C: Escape cancels inline text edit without committing on blur, and text can be placed over shapes/frames", async () => {
    const canvas: Pick<Canvas, "id" | "viewport" | "frames"> = {
      id: "canvas-text-2",
      viewport: { x: 0, y: 0, zoom: 1 },
      frames: [{ id: "fr-1", title: "Section", x: 0, y: 0, width: 600, height: 400, is_slide: false }],
    };
    const shapeEl: CanvasElement = {
      id: "el-shape-1",
      canvas_id: "canvas-text-2",
      kind: "shape",
      x: 100,
      y: 100,
      width: 240,
      height: 120,
      rotation: 0,
      z_index: 1,
      content: { shape_kind: "rounded", text: "核心模块" },
      locked: false,
      hidden: false,
      created_by: "usr-001",
      created_at: "2027-01-01T00:00:00Z",
      updated_at: "2027-01-01T00:00:00Z",
    };
    const onUpdate = vi.fn();
    const onCreate = vi.fn(async () => ({ id: "el-text-over-shape" }));

    renderWithI18n(
      <CanvasView
        canvas={canvas}
        elements={[shapeEl]}
        connectors={[]}
        localStoreMode
        onUpdateElementContent={onUpdate}
        onCreateElement={onCreate}
      />,
    );
    mockSvgRect({ left: 0, top: 0, width: 1200, height: 800 });

    // Double-click shape -> change -> Escape + blur must NOT commit
    fireEvent.doubleClick(screen.getByTestId("canvas-element-el-shape-1"));
    const textarea = screen.getByTestId("canvas-edit-textarea");
    fireEvent.change(textarea, { target: { value: "不应保存的草稿" } });
    fireEvent.keyDown(textarea, { key: "Escape" });
    fireEvent.blur(textarea);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.queryByTestId("canvas-edit-overlay")).toBeNull();

    // Select text tool and click directly on top of the shape -> creates text at clicked point
    fireEvent.click(screen.getByTestId("canvas-tool-text"));
    fireEvent.click(screen.getByTestId("canvas-element-el-shape-1"), { clientX: 220, clientY: 160 });
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].kind).toBe("text");
    expect(onCreate.mock.calls[0][0].x).toBe(220);
  });
});
