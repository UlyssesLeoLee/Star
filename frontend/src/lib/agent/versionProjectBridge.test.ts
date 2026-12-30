import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import {
  bindWorkItemToBranch,
  deriveDefaultTaskBranch,
  resolveWorkItemVersionContext,
} from "./versionProjectBridge";
import type { WorkItem } from "@/types/ids";

function makeItem(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: "wi-vpb-1",
    tenant_id: "ten-1",
    project_id: "prj-vpb-1",
    key: "STAR-402",
    title: "Unify Git branch and WorkItem lifecycle",
    description: "",
    kind: "task",
    status: "todo",
    priority: "high",
    reporter_id: "usr-1",
    created_at: "2026-12-27T00:00:00Z",
    updated_at: "2026-12-27T00:00:00Z",
    labels: [],
    ...overrides,
  };
}

describe("versionProjectBridge (Version Management <-> Project Management)", () => {
  beforeEach(() => {
    useStore.setState({
      projects: [
        {
          id: "prj-vpb-1",
          tenant_id: "ten-1",
          name: "STAR Core",
          key: "STAR",
          owner_id: "usr-1",
          created_at: "2026-12-27T00:00:00Z",
        },
      ],
      worktrees: [
        {
          id: "wt-vpb-1",
          project_id: "prj-vpb-1",
          lane_id: "lane-1",
          title: "Auth Worktree",
          branch: "feat/star-402",
          base_branch: "main",
          status: "active",
          created_at: "2026-12-27T00:00:00Z",
        },
      ],
      workItems: [makeItem()],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
    });
    useGitModuleStore.setState({
      repos: [
        {
          id: "repo-1",
          fullName: "UlyssesLeoLee/Star",
          htmlUrl: "https://github.com/UlyssesLeoLee/Star",
          visibility: "private",
          defaultBranch: "main",
          branches: ["main"],
          projectId: "prj-vpb-1",
          projectName: "STAR Core",
          createdAt: "2026-12-27",
        },
      ],
      logs: [],
    });
  });

  it("prefers workItem-level branch and worktree over empty or different fallback", () => {
    const item = makeItem({
      worktree_id: "wt-vpb-1",
      branch_name: "feat/star-402",
    });
    const ctx = resolveWorkItemVersionContext(item, {
      worktreeId: "",
      branchName: "",
    });
    expect(ctx).toEqual({
      projectId: "prj-vpb-1",
      worktreeId: "wt-vpb-1",
      branchName: "feat/star-402",
    });
  });

  it("atomically binds WorkItem branch, updates GitModuleStore, and syncs Canvas", () => {
    expect(deriveDefaultTaskBranch(makeItem())).toBe("feat/star-402");

    const res = bindWorkItemToBranch({ workItemId: "wi-vpb-1" });
    expect(res).toEqual({
      ok: true,
      branchName: "feat/star-402",
      worktreeId: "wt-vpb-1",
      repoFullName: "UlyssesLeoLee/Star",
    });

    const updated = useStore.getState().workItems.find((w) => w.id === "wi-vpb-1");
    expect(updated?.branch_name).toBe("feat/star-402");
    expect(updated?.worktree_id).toBe("wt-vpb-1");

    const repo = useGitModuleStore.getState().repos[0];
    expect(repo?.branches).toContain("feat/star-402");

    const canvases = useStore.getState().canvases;
    expect(canvases.some((c) => c.ref_kind === "project" && c.ref_id === "prj-vpb-1")).toBe(true);
  });
});
