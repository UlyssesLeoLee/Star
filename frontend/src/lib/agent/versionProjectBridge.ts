"use client";

import type { WorkItem } from "@/types/ids";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";

export interface ResolvedVersionContext {
  projectId: string;
  worktreeId?: string;
  branchName?: string;
}

/**
 * Resolves the authoritative Version Management context (Worktree + Branch)
 * for a WorkItem: item-level bindings always take precedence over UI selection.
 */
export function resolveWorkItemVersionContext(
  workItem: WorkItem,
  fallback?: { worktreeId?: string | null; branchName?: string | null },
): ResolvedVersionContext {
  const store = useStore.getState();
  const projectWorktrees = store.worktrees.filter((w) => w.project_id === workItem.project_id);

  const worktreeId =
    workItem.worktree_id?.trim() ||
    fallback?.worktreeId?.trim() ||
    projectWorktrees.find((w) => w.branch === workItem.branch_name)?.id ||
    undefined;

  const matchedWt = worktreeId
    ? store.worktrees.find((w) => w.id === worktreeId)
    : undefined;

  const branchName =
    workItem.branch_name?.trim() ||
    matchedWt?.branch?.trim() ||
    fallback?.branchName?.trim() ||
    undefined;

  return {
    projectId: workItem.project_id,
    worktreeId,
    branchName,
  };
}

export function deriveDefaultTaskBranch(workItem: Pick<WorkItem, "id" | "key">): string {
  const slug = (workItem.key || workItem.id)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `feat/${slug || "task"}`;
}

export interface BindWorkItemBranchResult {
  ok: boolean;
  branchName: string;
  worktreeId?: string;
  repoFullName?: string;
}

/**
 * Atomically binds a WorkItem to a Git branch (and matching Worktree/Repo),
 * registers the branch in GitModuleStore, and synchronizes the Unified Canvas.
 */
export function bindWorkItemToBranch(params: {
  workItemId: string;
  branchName?: string;
  worktreeId?: string;
}): BindWorkItemBranchResult {
  const store = useStore.getState();
  const item = store.workItems.find((w) => w.id === params.workItemId);
  if (!item) {
    return { ok: false, branchName: "" };
  }

  const branchName = (params.branchName?.trim() || deriveDefaultTaskBranch(item)).slice(0, 120);
  const resolvedWtId =
    params.worktreeId?.trim() ||
    item.worktree_id ||
    store.worktrees.find((w) => w.project_id === item.project_id && w.branch === branchName)?.id ||
    store.worktrees.find((w) => w.project_id === item.project_id)?.id;

  store.updateWorkItemField(item.id, "branch_name", branchName);
  if (resolvedWtId && resolvedWtId !== item.worktree_id) {
    store.updateWorkItemField(item.id, "worktree_id", resolvedWtId);
  }

  const gitStore = useGitModuleStore.getState();
  const boundRepo = gitStore.repos.find((r) => r.projectId === item.project_id);
  if (boundRepo) {
    gitStore.addBranchToRepo(boundRepo.fullName, branchName);
    gitStore.appendLog(
      "info",
      "branch_bind",
      `任务卡 ${item.key || item.id} 已绑定分支 ${branchName}`,
    );
  }

  syncProjectToCanvas(item.project_id);

  return {
    ok: true,
    branchName,
    worktreeId: resolvedWtId,
    repoFullName: boundRepo?.fullName,
  };
}
