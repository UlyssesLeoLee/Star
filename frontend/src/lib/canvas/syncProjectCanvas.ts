// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useStore } from "@/lib/store";
import { createCanvasLocal } from "@/lib/canvas-entry";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import type { Canvas, CanvasConnector, CanvasElement } from "@/types/ids";

export interface SyncProjectCanvasResult {
  canvas: Canvas | null;
  addedElements: number;
  updatedElements: number;
  addedConnectors: number;
}

function safeId(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 40);
  // Short deterministic hash suffix prevents collisions on non-ASCII or truncated identifiers
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = ((hash << 5) - hash + raw.charCodeAt(i)) | 0;
  }
  const suffix = Math.abs(hash).toString(36).slice(0, 6);
  return `${cleaned || "node"}-${suffix}`;
}

/**
 * Idempotently creates AND incrementally updates the Infinite Canvas for a STAR Project
 * so that the Project, bound GitHub repositories/branches, Worktrees, Task Cards, and
 * active Runtime Bots (+ Agent->Task links) are faithfully reflected without synthetic mocks.
 */
export function syncProjectToCanvas(projectId: string): SyncProjectCanvasResult {
  const initialStore = useStore.getState();
  const project = initialStore.projects.find((p) => p.id === projectId);
  if (!project) {
    return { canvas: null, addedElements: 0, updatedElements: 0, addedConnectors: 0 };
  }

  const existingCanvas = initialStore.canvases.find(
    (c) => c.ref_kind === "project" && c.ref_id === project.id,
  );
  const canvas =
    existingCanvas ??
    createCanvasLocal({
      id: `canvas-proj-${safeId(project.id)}`,
      title: `${project.name} · 协作画布`,
      ref_kind: "project",
      ref_id: project.id,
    });

  // Always read latest store snapshot after potential createCanvasLocal
  const store = useStore.getState();
  const now = new Date().toISOString();
  const creatorId = store.identities[0]?.id ?? "usr-001";

  const existingElMap = new Map(
    store.canvasElements.filter((e) => e.canvas_id === canvas.id).map((e) => [e.id, e]),
  );
  const existingConnMap = new Map(
    store.canvasConnectors.filter((c) => c.canvas_id === canvas.id).map((c) => [c.id, c]),
  );

  const addedElList: CanvasElement[] = [];
  const updatedElMap = new Map<string, CanvasElement>();
  const addedConnList: CanvasConnector[] = [];
  const obsoleteConnIds = new Set<string>();

function shallowContentEqual(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): boolean {
  const keysB = Object.keys(b);
  for (const k of keysB) {
    const va = a[k];
    const vb = b[k];
    if (Object.is(va, vb)) continue;
    if (Array.isArray(va) && Array.isArray(vb)) {
      if (va.length !== vb.length) return false;
      for (let i = 0; i < va.length; i += 1) {
        if (!Object.is(va[i], vb[i])) return false;
      }
      continue;
    }
    if (
      typeof va === "object" &&
      typeof vb === "object" &&
      va !== null &&
      vb !== null
    ) {
      if (JSON.stringify(va) !== JSON.stringify(vb)) return false;
      continue;
    }
    return false;
  }
  return true;
}

  const upsertElement = (el: CanvasElement) => {
    const existing = existingElMap.get(el.id);
    if (!existing) {
      addedElList.push(el);
      existingElMap.set(el.id, el);
      return;
    }
    if (
      !shallowContentEqual(
        existing.content as Record<string, unknown>,
        el.content as Record<string, unknown>,
      )
    ) {
      const merged: CanvasElement = {
        ...existing,
        content: { ...existing.content, ...el.content },
        updated_at: now,
      };
      updatedElMap.set(el.id, merged);
      existingElMap.set(el.id, merged);
    }
  };

  const ensureConnector = (conn: CanvasConnector) => {
    if (!existingConnMap.has(conn.id)) {
      addedConnList.push(conn);
      existingConnMap.set(conn.id, conn);
    }
  };

  // 1. Project root node
  const projectNodeId = `el-proj-${safeId(project.id)}`;
  upsertElement({
    id: projectNodeId,
    canvas_id: canvas.id,
    kind: "shape",
    x: 60,
    y: 120,
    width: 240,
    height: 92,
    rotation: 0,
    z_index: 1,
    content: {
      shape_kind: "rounded",
      text: `${project.name} (${project.key})`,
      color: "#f59e0b",
    },
    locked: false,
    hidden: false,
    created_by: creatorId,
    created_at: now,
    updated_at: now,
  });

  // 2. Bound GitHub repository nodes (live branch list kept up to date)
  const boundRepos = useGitModuleStore
    .getState()
    .repos.filter(
      (r) =>
        r.projectId === project.id ||
        (r.projectName && r.projectName.trim().toLowerCase() === project.name.trim().toLowerCase()),
    );
  boundRepos.forEach((repo, idx) => {
    const repoNodeId = `el-gh-${safeId(project.id)}-${safeId(repo.fullName)}`;
    const branchesText = repo.branches.length > 0 ? repo.branches.join(", ") : repo.defaultBranch;
    upsertElement({
      id: repoNodeId,
      canvas_id: canvas.id,
      kind: "embed",
      x: 380,
      y: 40 + idx * 120,
      width: 280,
      height: 92,
      rotation: 0,
      z_index: 2,
      content: {
        embed_url: repo.htmlUrl,
        repo_full_name: repo.fullName,
        text: `GitHub: ${repo.fullName}\n分支: ${branchesText}`,
        color: "#0ea5e9",
      },
      locked: false,
      hidden: false,
      created_by: creatorId,
      created_at: now,
      updated_at: now,
    });
    ensureConnector({
      id: `conn-${projectNodeId}-${repoNodeId}`,
      canvas_id: canvas.id,
      kind: "dependency",
      from_element_id: projectNodeId,
      to_element_id: repoNodeId,
      from_port: "output",
      to_port: "input",
      routing: "curved",
      arrow_start: false,
      arrow_end: true,
      color: "#0ea5e9",
      width: 2,
      label: "GitHub",
    });
  });

  // 3. Worktree / Branch nodes
  const projectWorktrees = store.worktrees.filter((w) => w.project_id === project.id);
  projectWorktrees.forEach((wt, idx) => {
    const wtNodeId = `el-wt-${safeId(wt.id)}`;
    upsertElement({
      id: wtNodeId,
      canvas_id: canvas.id,
      kind: "worktree_node",
      x: 380,
      y: 180 + boundRepos.length * 120 + idx * 116,
      width: 260,
      height: 88,
      rotation: 0,
      z_index: 2,
      content: {
        worktree_id: wt.id,
        branch_name: wt.branch,
        text: `${wt.name}\nbranch: ${wt.branch}`,
      },
      locked: false,
      hidden: false,
      created_by: creatorId,
      created_at: now,
      updated_at: now,
    });
    ensureConnector({
      id: `conn-${projectNodeId}-${wtNodeId}`,
      canvas_id: canvas.id,
      kind: "dependency",
      from_element_id: projectNodeId,
      to_element_id: wtNodeId,
      from_port: "output",
      to_port: "input",
      routing: "curved",
      arrow_start: false,
      arrow_end: true,
      color: "#64748b",
      width: 2,
      label: wt.branch,
    });
  });

  // 4. Active bridged Agent nodes (from Local Runtime Bots)
  const activeBots = useLocalRuntimeAgentStore
    .getState()
    .customBots.filter((b) => b.status === "active");
  const botNodeById = new Map<string, string>();
  activeBots.forEach((bot, idx) => {
    const botNodeId = `el-agent-${safeId(project.id)}-${safeId(bot.id)}`;
    botNodeById.set(bot.id, botNodeId);
    upsertElement({
      id: botNodeId,
      canvas_id: canvas.id,
      kind: "agent_cursor",
      x: 60 + idx * 210,
      y: 280,
      width: 200,
      height: 70,
      rotation: 0,
      z_index: 4,
      content: {
        text: `${bot.name} (${bot.agentId})`,
        subtitle: `${bot.agentId} · ${bot.status}`,
        bot_id: bot.id,
        color: "#f97316",
      },
      locked: false,
      hidden: false,
      created_by: creatorId,
      created_at: now,
      updated_at: now,
    });
    ensureConnector({
      id: `conn-${projectNodeId}-${botNodeId}`,
      canvas_id: canvas.id,
      kind: "agent_handoff",
      from_element_id: projectNodeId,
      to_element_id: botNodeId,
      from_port: "output",
      to_port: "input",
      routing: "curved",
      arrow_start: false,
      arrow_end: true,
      color: "#f97316",
      width: 2,
      label: "Agent",
    });
  });

  // 5. Task Card nodes (+ Worktree/Project & Agent->Task connectors, pruning stale duplicate edges)
  const projectTasks = store.workItems.filter((w) => w.project_id === project.id);
  projectTasks.forEach((wi, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const wiNodeId = `el-wi-${safeId(wi.id)}`;
    upsertElement({
      id: wiNodeId,
      canvas_id: canvas.id,
      kind: "work_item_card",
      x: 740 + col * 280,
      y: 60 + row * 130,
      width: 250,
      height: 102,
      rotation: 0,
      z_index: 3,
      content: {
        work_item_id: wi.id,
        text: `${wi.key} · ${wi.title}`,
      },
      locked: false,
      hidden: false,
      created_by: creatorId,
      created_at: now,
      updated_at: now,
    });

    const wtNodeId = wi.worktree_id ? `el-wt-${safeId(wi.worktree_id)}` : null;
    const hasWtNode = Boolean(wtNodeId && existingElMap.has(wtNodeId));
    const sourceId = hasWtNode && wtNodeId ? wtNodeId : projectNodeId;
    const expectedRelationConnId = `conn-${sourceId}-${wiNodeId}`;
    // Prune any stale parent->task relation edges when task re-binds between Project / Worktrees
    for (const [cid, conn] of existingConnMap.entries()) {
      if (
        conn.to_element_id === wiNodeId &&
        conn.kind === "work_item_relation" &&
        cid !== expectedRelationConnId
      ) {
        obsoleteConnIds.add(cid);
      }
    }
    ensureConnector({
      id: expectedRelationConnId,
      canvas_id: canvas.id,
      kind: "work_item_relation",
      from_element_id: sourceId,
      to_element_id: wiNodeId,
      from_port: "output",
      to_port: "input",
      routing: "curved",
      arrow_start: false,
      arrow_end: true,
      color: "#22c55e",
      width: 2,
      label: wi.key,
    });

    const expectedBotNodeId =
      wi.assignee_id && botNodeById.has(wi.assignee_id)
        ? botNodeById.get(wi.assignee_id)!
        : null;
    const expectedHandoffConnId = expectedBotNodeId
      ? `conn-${expectedBotNodeId}-${wiNodeId}`
      : null;
    // Prune any stale agent_handoff edges when task assignee changes or clears
    for (const [cid, conn] of existingConnMap.entries()) {
      if (
        conn.to_element_id === wiNodeId &&
        conn.kind === "agent_handoff" &&
        cid !== expectedHandoffConnId
      ) {
        obsoleteConnIds.add(cid);
      }
    }
    if (expectedBotNodeId && expectedHandoffConnId) {
      ensureConnector({
        id: expectedHandoffConnId,
        canvas_id: canvas.id,
        kind: "agent_handoff",
        from_element_id: expectedBotNodeId,
        to_element_id: wiNodeId,
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#f97316",
        width: 2,
        label: "负责",
      });
    }
  });

  if (
    addedElList.length > 0 ||
    updatedElMap.size > 0 ||
    addedConnList.length > 0 ||
    obsoleteConnIds.size > 0
  ) {
    useStore.setState((cur) => ({
      canvasElements: [
        ...cur.canvasElements.map((e) => updatedElMap.get(e.id) ?? e),
        ...addedElList,
      ],
      canvasConnectors: [
        ...cur.canvasConnectors.filter((c) => !obsoleteConnIds.has(c.id)),
        ...addedConnList,
      ],
    }));
  }

  return {
    canvas,
    addedElements: addedElList.length,
    updatedElements: updatedElMap.size,
    addedConnectors: addedConnList.length,
  };
}

/**
 * Explicitly inserts a 4-step ComfyUI-style starter workflow template onto a canvas
 * on user action (never injected automatically as synthetic data).
 */
export function insertStarterPipelineTemplate(canvasId: string): number {
  const store = useStore.getState();
  const now = new Date().toISOString();
  const creatorId = store.identities[0]?.id ?? "usr-001";
  const prefix = `el-tpl-${Date.now().toString(36)}`;
  const steps: Array<{
    key: string;
    flowKind: "trigger" | "agent" | "verify" | "ship";
    subtitle: string;
    label: string;
    color: string;
    x: number;
  }> = [
    { key: "trigger", flowKind: "trigger", subtitle: "TRIGGER", label: "① 触发器 · 新任务/PR", color: "#84cc16", x: 60 },
    { key: "agent", flowKind: "agent", subtitle: "AGENT STEP", label: "② AI 执行 · Runtime Bot", color: "#a855f7", x: 320 },
    { key: "verify", flowKind: "verify", subtitle: "VERIFY GATE", label: "③ 验证门禁 · 单测/审查", color: "#06b6d4", x: 580 },
    { key: "ship", flowKind: "ship", subtitle: "SHIP · PR", label: "④ 交付 · GitHub PR", color: "#22c55e", x: 840 },
  ];

  const newEls: CanvasElement[] = [];
  const newConns: CanvasConnector[] = [];
  let prevId: string | null = null;
  for (const step of steps) {
    const id = `${prefix}-${step.key}`;
    newEls.push({
      id,
      canvas_id: canvasId,
      kind: "automation_node",
      x: step.x,
      y: 410,
      width: 220,
      height: 82,
      rotation: 0,
      z_index: 2,
      content: {
        text: step.label,
        subtitle: step.subtitle,
        flow_kind: step.flowKind,
        color: step.color,
      },
      locked: false,
      hidden: false,
      created_by: creatorId,
      created_at: now,
      updated_at: now,
    });
    if (prevId) {
      newConns.push({
        id: `conn-${prevId}-${id}`,
        canvas_id: canvasId,
        kind: "dependency",
        from_element_id: prevId,
        to_element_id: id,
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#a855f7",
        width: 2,
      });
    }
    prevId = id;
  }

  useStore.setState((cur) => ({
    canvasElements: [...cur.canvasElements, ...newEls],
    canvasConnectors: [...cur.canvasConnectors, ...newConns],
  }));
  return newEls.length;
}
