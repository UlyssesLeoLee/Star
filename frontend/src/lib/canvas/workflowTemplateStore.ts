// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import type { CanvasConnector, CanvasElement } from "@/types/ids";

export interface SavedCanvasWorkflowTemplate {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  nodes: Array<{
    localId: string;
    kind: CanvasElement["kind"];
    dx: number;
    dy: number;
    width: number;
    height: number;
    content: CanvasElement["content"];
  }>;
  edges: Array<{
    fromLocalId: string;
    toLocalId: string;
    fromPort?: CanvasConnector["from_port"];
    toPort?: CanvasConnector["to_port"];
    color?: string;
  }>;
}

interface WorkflowTemplateStoreState {
  templates: SavedCanvasWorkflowTemplate[];
  saveFromCanvas: (params: {
    name: string;
    description?: string;
    elements: CanvasElement[];
    connectors: CanvasConnector[];
  }) => SavedCanvasWorkflowTemplate | null;
  deleteTemplate: (id: string) => void;
}

const MAX_TEMPLATES = 30;

/**
 * Atomic persisted workflow template store for the Unified Infinite Canvas (FR-BENCH-001).
 * Captures relative coordinates so templates can be instantiated cleanly on any canvas.
 */
export const useWorkflowTemplateStore = create<WorkflowTemplateStoreState>()(
  persist(
    (set) => ({
      templates: [],
      saveFromCanvas: ({ name, description, elements, connectors }) => {
        const trimmed = name.trim();
        const flowNodes = elements.filter(
          (e) =>
            !e.hidden &&
            (e.kind === "automation_node" ||
              e.kind === "agent_cursor" ||
              e.kind === "work_item_card" ||
              e.kind === "worktree_node"),
        );
        if (!trimmed || flowNodes.length === 0) return null;

        const minX = Math.min(...flowNodes.map((n) => n.x));
        const minY = Math.min(...flowNodes.map((n) => n.y));
        const idMap = new Map<string, string>();
        const nodes = flowNodes.map((n, idx) => {
          const localId = `n${idx + 1}`;
          idMap.set(n.id, localId);
          return {
            localId,
            kind: n.kind,
            dx: Math.round(n.x - minX),
            dy: Math.round(n.y - minY),
            width: n.width,
            height: n.height,
            content: { ...n.content },
          };
        });
        const edges = connectors
          .filter((c) => idMap.has(c.from_element_id) && idMap.has(c.to_element_id))
          .map((c) => ({
            fromLocalId: idMap.get(c.from_element_id)!,
            toLocalId: idMap.get(c.to_element_id)!,
            fromPort: c.from_port ?? undefined,
            toPort: c.to_port ?? undefined,
            color: c.color,
          }));

        const tpl: SavedCanvasWorkflowTemplate = {
          id: `wf-tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          name: trimmed.slice(0, 80),
          description: description?.trim().slice(0, 200),
          createdAt: new Date().toISOString(),
          nodes,
          edges,
        };

        set((s) => ({
          templates: [tpl, ...s.templates].slice(0, MAX_TEMPLATES),
        }));
        return tpl;
      },
      deleteTemplate: (id) =>
        set((s) => ({
          templates: s.templates.filter((t) => t.id !== id),
        })),
    }),
    {
      name: "star-canvas-workflow-templates-v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({ templates: s.templates }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useWorkflowTemplateStore.setState({ templates: [] });
  },
  rehydrate: () => useWorkflowTemplateStore.persist.rehydrate(),
});
