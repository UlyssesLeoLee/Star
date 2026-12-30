// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { insertStarterPipelineTemplate, syncProjectToCanvas } from "./syncProjectCanvas";

describe("syncProjectToCanvas", () => {
  beforeEach(() => {
    useStore.setState({
      projects: [],
      worktrees: [],
      workItems: [],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
    });
    useGitModuleStore.setState({ repos: [], logs: [] });
  });

  it("creates and incrementally updates a project canvas without synthetic placeholder flows", () => {
    const project = useStore.getState().addProject({
      name: "A2A办公软件开发项目",
      key: "A2A",
      visibility: "private",
    });
    useGitModuleStore.getState().upsertRepo({
      fullName: "UlyssesLeoLee/a2a-office",
      htmlUrl: "https://github.com/UlyssesLeoLee/a2a-office",
      visibility: "private",
      defaultBranch: "main",
      branches: ["feat/a2a-docs"],
      projectId: project.id,
      projectName: project.name,
    });
    const wtId = useStore.getState().createWorktree({
      project_id: project.id,
      name: "wt-a2a",
      branch: "feat/a2a-docs",
    });
    useStore.getState().addWorkItem({
      tenant_id: project.tenant_id,
      project_id: project.id,
      worktree_id: wtId,
      title: "要件定义书（A2A办公软件）",
      kind: "task",
      status: "todo",
      priority: "p2",
      reporter_id: "usr-001",
      labels: ["ipa", "doc"],
    });

    const first = syncProjectToCanvas(project.id);
    expect(first.canvas).not.toBeNull();
    // Strictly reflects real entities only (project + github + worktree + task)
    expect(first.addedElements).toBe(4);
    expect(first.addedConnectors).toBe(3);

    // Second call with no changes is strictly idempotent
    const second = syncProjectToCanvas(project.id);
    expect(second.canvas?.id).toBe(first.canvas?.id);
    expect(second.addedElements).toBe(0);
    expect(second.updatedElements).toBe(0);
    expect(second.addedConnectors).toBe(0);

    // Adding a new branch updates the existing GitHub node in place
    useGitModuleStore.getState().addBranchToRepo("UlyssesLeoLee/a2a-office", "feat/a2a-api");
    const third = syncProjectToCanvas(project.id);
    expect(third.addedElements).toBe(0);
    expect(third.updatedElements).toBe(1);
    const ghNode = useStore.getState().canvasElements.find((e) => e.kind === "embed");
    expect(ghNode?.content.text).toContain("feat/a2a-api");

    // Explicit starter pipeline template inserts 4 automation nodes on demand
    const addedTpl = insertStarterPipelineTemplate(first.canvas!.id);
    expect(addedTpl).toBe(4);
  });
});
