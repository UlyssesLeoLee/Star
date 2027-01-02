// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Canvas Quality & Anti-Regression Architecture Guards
 *
 * Codifies the 4 systemic engineering rules from the Infinite Canvas post-mortem:
 *   G1. Zero fake-green jsdom tests bypassing CSS `pointer-events: none`
 *   G2. Single-source-of-truth coordinate transforms (`@/lib/canvas/coords`) across all
 *       interactive `<svg viewBox=...>` canvas components (no raw `/ viewport.zoom` or
 *       SVG-user-coord HTML overlays)
 *   G3. Floating centered canvas toolbars must wrap inside narrow containers (no clipping)
 *   G4. 6-stage end-to-end flow node contract: every kind in `FLOW_NODE_REGISTRY` is
 *       present in `UNIFIED_NODE_TEMPLATES`, renders all ports visibly & interactively in
 *       `CanvasView`, and runs cleanly through `runUnifiedCanvasFlow`
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { FLOW_NODE_REGISTRY } from "@/lib/canvas/flowNodeRegistry";
import { UNIFIED_NODE_TEMPLATES } from "@/components/canvas/UnifiedCanvasStudioPanels";
import { runUnifiedCanvasFlow } from "@/lib/canvas/unifiedFlowRunner";
import { CanvasView } from "@/components/CanvasView";
import { I18nProvider } from "@/lib/i18n";
import type { CanvasElement } from "@/types/ids";

const FRONTEND_SRC = path.resolve(__dirname, "../..");

function collectFiles(dir: string, predicate: (filePath: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

describe("Canvas Quality & Anti-Regression Architecture Guards", () => {
  it("G1: no component test justifies bypassing pointerEvents=none in jsdom", () => {
    const testFiles = collectFiles(
      FRONTEND_SRC,
      (p) => p.endsWith(".test.tsx") || p.endsWith(".test.ts"),
    );
    const offenders: string[] = [];
    const bypassPattern = /pointerEvents\s*=\s*none.*fireEvent|jsdom.*bypass.*pointer-events/i;
    for (const file of testFiles) {
      if (file.endsWith("canvasQualityGuards.test.ts")) continue;
      const src = fs.readFileSync(file, "utf8");
      if (bypassPattern.test(src)) {
        offenders.push(path.relative(FRONTEND_SRC, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("G2: all interactive SVG viewBox canvases use @/lib/canvas/coords and avoid raw SVG-as-CSS overlay offsets", () => {
    const interactiveCanvasFiles = [
      "components/CanvasView.tsx",
      "components/agent-view/AgentCanvasView.tsx",
      "components/agent-workflow/WorkflowBuilder.tsx",
      "app/(app)/agent-relationships/editor/RelationshipEditor.tsx",
    ];
    for (const rel of interactiveCanvasFiles) {
      const full = path.join(FRONTEND_SRC, rel);
      const src = fs.readFileSync(full, "utf8");
      expect(src, `${rel} must import @/lib/canvas/coords`).toContain("@/lib/canvas/coords");
      // Guard against legacy raw SVG-to-DOM overlay placement (ignored letterbox s/ox/oy)
      expect(src, `${rel} must not position HTML overlay directly with worldToScreen`).not.toMatch(
        /left:\s*screen\.x\b/,
      );
      // Guard against unscaled raw background rect swallowing svg onClick
      if (src.includes('fill="url(#canvas-grid-pattern)"')) {
        expect(src, `${rel} background grid rect must set pointerEvents="none"`).toMatch(
          /fill="url\(#canvas-grid-pattern\)"[\s\S]{0,80}pointerEvents="none"/,
        );
      }
    }
  });

  it("G3: floating centered canvas toolbars use full-width inset centering with max-w and flex-wrap (no 50%-width squeeze or side-panel clipping)", () => {
    const toolbarFiles = [
      { rel: "components/CanvasView.tsx", testId: "canvas-toolbar" },
      { rel: "components/agent-view/AgentCanvasView.tsx", testId: "agent-canvas-toolbar" },
    ];
    for (const { rel, testId } of toolbarFiles) {
      const src = fs.readFileSync(path.join(FRONTEND_SRC, rel), "utf8");
      const idx = src.indexOf(`data-testid="${testId}"`);
      expect(idx, `${rel} missing ${testId}`).toBeGreaterThan(-1);
      const snippet = src.slice(idx, idx + 320);
      expect(snippet, `${testId} must constrain max-w inside canvas container`).toContain("max-w-");
      expect(snippet, `${testId} must wrap buttons on narrow viewports`).toContain("flex-wrap");
      expect(snippet, `${testId} must avoid left-1/2 -translate-x-1/2 50%-width shrink trap`).not.toContain(
        "left-1/2 -translate-x-1/2",
      );
    }
  });

  it("G4: 6-stage flow node contract — every FLOW_NODE_REGISTRY kind is in Palette, renders all interactive ports in CanvasView, and passes flow runner", () => {
    const allKinds = Object.values(FLOW_NODE_REGISTRY);
    expect(allKinds.length).toBeGreaterThanOrEqual(10);

    const elements: CanvasElement[] = allKinds.map((meta, idx) => {
      // Stage 1: unique port IDs within inputs and within outputs
      const inIds = meta.inputs.map((p) => p.id);
      const outIds = meta.outputs.map((p) => p.id);
      expect(new Set(inIds).size, `${meta.kind} duplicate input port IDs`).toBe(inIds.length);
      expect(new Set(outIds).size, `${meta.kind} duplicate output port IDs`).toBe(outIds.length);

      // Stage 2: palette template exists
      const paletteEntry = UNIFIED_NODE_TEMPLATES.find(
        (t) => t.kind === "automation_node" && t.content.flow_kind === meta.kind,
      );
      expect(paletteEntry, `${meta.kind} missing from UNIFIED_NODE_TEMPLATES`).toBeTruthy();

      return {
        id: `guard-node-${meta.kind}`,
        canvas_id: "guard-canvas",
        kind: "automation_node",
        x: (idx % 4) * 260,
        y: Math.floor(idx / 4) * 120,
        width: 220,
        height: 84,
        rotation: 0,
        z_index: idx + 1,
        content: {
          text: meta.label,
          subtitle: meta.badge,
          flow_kind: meta.kind,
          flow_config: { ...meta.defaultConfig },
          color: meta.color,
        },
        locked: false,
        hidden: false,
        created_by: "guard",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      };
    });

    // Stage 3: CanvasView renders every declared port visibly & interactively (opacity=1, pointerEvents=auto)
    render(
      createElement(
        I18nProvider,
        { initialLanguage: "zh-CN" },
        createElement(CanvasView, {
          canvas: { id: "guard-canvas", viewport: { x: 0, y: 0, zoom: 1 }, frames: [] },
          elements,
          connectors: [],
          localStoreMode: true,
        }),
      ),
    );

    for (const meta of allKinds) {
      const nodeId = `guard-node-${meta.kind}`;
      const portGroup = screen.getByTestId(`canvas-ports-${nodeId}`);
      expect(portGroup.style.opacity, `${meta.kind} port group must be visible`).toBe("1");
      expect(portGroup.style.pointerEvents, `${meta.kind} port group must be interactive`).toBe("auto");

      meta.inputs.forEach((port, idx) => {
        const testId = idx === 0 ? `canvas-port-${nodeId}-input` : `canvas-port-${nodeId}-${port.id}`;
        expect(screen.getByTestId(testId), `${meta.kind} missing input port ${port.id}`).toBeTruthy();
      });
      meta.outputs.forEach((port, idx) => {
        const testId = idx === 0 ? `canvas-port-${nodeId}-output` : `canvas-port-${nodeId}-${port.id}`;
        expect(screen.getByTestId(testId), `${meta.kind} missing output port ${port.id}`).toBeTruthy();
      });
    }

    // Stage 4: Flow runner handles every registered node kind cleanly
    const dryRun = runUnifiedCanvasFlow(elements, []);
    expect(dryRun.ok).toBe(true);
    expect(dryRun.steps).toHaveLength(elements.length);
  });
});
