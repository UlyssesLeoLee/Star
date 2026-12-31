// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Shadow Checkpoint Real Git Worktree Rollback Plan Builder.
 *
 * Translates an approved/rolled-back `ShadowCheckpoint` into safe, injection-free
 * Git snapshot & restore argument vectors for the Local Host Broker or Vercel Sandbox.
 */

import type { ShadowCheckpoint } from "./approvalCheckpoint";

const SAFE_GIT_REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;

export interface ShadowGitRollbackPlan {
  checkpointId: string;
  gitRef: string;
  worktreePath: string;
  snapshotArgv: string[];
  restoreArgv: string[];
  safe: boolean;
  reason?: string;
}

export function isSafeGitRef(ref: string): boolean {
  if (!SAFE_GIT_REF_RE.test(ref)) return false;
  if (
    ref === "." ||
    ref === "/" ||
    ref.includes("..") ||
    ref.includes("//") ||
    ref.endsWith("/") ||
    ref.endsWith(".") ||
    ref.endsWith(".lock") ||
    ref.includes("@{")
  ) {
    return false;
  }
  return true;
}

export function isSafeWorktreePath(p: string): boolean {
  if (!p || p.length > 260) return false;
  if (
    p.includes("\0") ||
    p.includes("%") ||
    p.startsWith("/") ||
    p.startsWith("\\") ||
    p.startsWith("-") ||
    /^[a-zA-Z]:/.test(p)
  ) {
    return false;
  }
  if (/[\r\n;|&$`<>]/.test(p)) return false;
  const segments = p.replace(/\\/g, "/").split("/");
  if (segments.some((seg) => seg === ".." || seg === ".")) return false;
  return true;
}

export function buildShadowGitRollbackPlan(
  checkpoint: ShadowCheckpoint,
): ShadowGitRollbackPlan {
  const ref = checkpoint.gitRef.trim();
  const worktreePath = checkpoint.worktreePath.trim();
  if (!isSafeGitRef(ref)) {
    return {
      checkpointId: checkpoint.checkpointId,
      gitRef: ref,
      worktreePath,
      snapshotArgv: [],
      restoreArgv: [],
      safe: false,
      reason: "INVALID_GIT_REF",
    };
  }

  if (!isSafeWorktreePath(worktreePath)) {
    return {
      checkpointId: checkpoint.checkpointId,
      gitRef: ref,
      worktreePath,
      snapshotArgv: [],
      restoreArgv: [],
      safe: false,
      reason: "UNSAFE_WORKTREE_PATH",
    };
  }

  return {
    checkpointId: checkpoint.checkpointId,
    gitRef: ref,
    worktreePath,
    snapshotArgv: [
      "git",
      "-C",
      worktreePath,
      "stash",
      "push",
      "-u",
      "-m",
      `star-shadow-${checkpoint.checkpointId}`,
    ],
    restoreArgv: ["git", "-C", worktreePath, "reset", "--hard", ref],
    safe: true,
  };
}
