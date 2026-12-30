// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { Bot, FolderGit2, GitBranch, RefreshCw } from "lucide-react";
import type { AgentSession, WorkItem, Worktree } from "@/types/ids";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import {
  createGithubBranchViaBridge,
  probeGithubStatus,
  type GithubBridgeStatus,
} from "@/lib/runtime/githubBridge";
import { StatusPill } from "@/components/StatusPill";

export interface CanvasGitOverviewPanelProps {
  readOnly?: boolean;
  worktrees: Worktree[];
  onDropBranchNode?: (branch: string, repoFullName: string) => void;
}

/**
 * Atomic Git Topology & Quick GitHub Branch creation panel inside UnifiedCanvasInspector.
 */
export function CanvasGitOverviewPanel({
  readOnly = false,
  worktrees,
  onDropBranchNode,
}: CanvasGitOverviewPanelProps) {
  const endpointUrl = useLocalRuntimeAgentStore((s) => s.config.endpointUrl);
  const managedRepos = useGitModuleStore((s) => s.repos);
  const addBranchToRepo = useGitModuleStore((s) => s.addBranchToRepo);

  const [ghStatus, setGhStatus] = useState<GithubBridgeStatus | null>(null);
  const [checkingGh, setCheckingGh] = useState(false);
  const [newBranchRepo, setNewBranchRepo] = useState("");
  const [newBranchName, setNewBranchName] = useState("");
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [branchMsg, setBranchMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleProbeGh = async () => {
    setCheckingGh(true);
    try {
      setGhStatus(await probeGithubStatus(endpointUrl));
    } finally {
      setCheckingGh(false);
    }
  };

  const handleCreateBranch = async () => {
    if (readOnly) return;
    const repo = (newBranchRepo || managedRepos[0]?.fullName || "").trim();
    const branch = newBranchName.trim();
    if (!repo || !branch) return;
    setCreatingBranch(true);
    setBranchMsg(null);
    try {
      const res = await createGithubBranchViaBridge({
        endpointUrl,
        repo,
        branch,
        baseBranch: "main",
      });
      if (!res.ok) {
        setBranchMsg({ ok: false, text: res.error ?? "创建分支失败" });
        return;
      }
      addBranchToRepo(repo, branch);
      onDropBranchNode?.(branch, repo);
      setBranchMsg({ ok: true, text: `已同步分支 ${repo}@${branch}` });
      setNewBranchName("");
    } finally {
      setCreatingBranch(false);
    }
  };

  return (
    <div className="space-y-2.5" data-testid="inspector-git-panel">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => void handleProbeGh()}
          disabled={checkingGh}
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-soft px-2 py-1 text-[10px] hover:border-accent"
        >
          <RefreshCw size={10} className={checkingGh ? "animate-spin" : ""} />
          {checkingGh ? "检测中…" : "检测 gh 登录态"}
        </button>
        <Link href="/git" className="text-[10px] text-accent hover:underline">
          完整 Git 模块 →
        </Link>
      </div>
      {ghStatus && (
        <div
          className={clsx(
            "rounded border px-2 py-1 font-mono text-[10px]",
            ghStatus.authenticated
              ? "border-ok/30 bg-ok/10 text-ok"
              : "border-warn/30 bg-warn/10 text-warn",
          )}
        >
          {ghStatus.authenticated ? `gh: ${ghStatus.login}` : ghStatus.error ?? "gh 未登录"}
        </div>
      )}

      <div className="space-y-1.5 rounded-lg border border-line bg-bg-soft/60 p-2">
        <div className="text-[10px] font-semibold text-ink">
          快捷新建 GitHub 分支并上画布
        </div>
        <input
          type="text"
          disabled={readOnly}
          value={newBranchRepo}
          onChange={(e) => setNewBranchRepo(e.target.value)}
          placeholder={managedRepos[0]?.fullName || "owner/repo"}
          className="w-full rounded border border-line bg-bg-card px-2 py-1 font-mono text-[10px] disabled:opacity-50"
        />
        <input
          type="text"
          disabled={readOnly}
          value={newBranchName}
          onChange={(e) => setNewBranchName(e.target.value)}
          placeholder="新分支名（如 feat/a2a-api）"
          className="w-full rounded border border-line bg-bg-card px-2 py-1 font-mono text-[10px] disabled:opacity-50"
        />
        <button
          type="button"
          data-testid="inspector-create-branch-btn"
          disabled={
            readOnly ||
            creatingBranch ||
            !newBranchName.trim() ||
            !(newBranchRepo.trim() || managedRepos[0]?.fullName)
          }
          onClick={() => void handleCreateBranch()}
          className="cursor-pointer w-full rounded bg-accent py-1 text-[10px] font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
        >
          {creatingBranch ? "创建中…" : "新建分支并添加到画布"}
        </button>
        {branchMsg && (
          <div className={branchMsg.ok ? "text-[10px] text-ok" : "text-[10px] text-err"}>
            {branchMsg.text}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <div className="text-[10px] font-mono uppercase text-ink-mute">
          本地 Worktree ({worktrees.length}) & GitHub 仓库 ({managedRepos.length})
        </div>
        {managedRepos.map((r) => (
          <div
            key={r.id}
            className="rounded border border-line bg-bg-soft/50 px-2 py-1.5 text-[10px]"
          >
            <a
              href={r.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono font-semibold text-accent hover:underline inline-flex items-center gap-1"
            >
              <FolderGit2 size={10} /> {r.fullName}
            </a>
            <div className="mt-0.5 text-ink-mute font-mono">
              分支: {(r.branches.length > 0 ? r.branches : [r.defaultBranch]).join(", ")}
            </div>
          </div>
        ))}
        {worktrees.map((wt) => (
          <div
            key={wt.id}
            className="flex items-center justify-between rounded border border-line bg-bg-soft/50 px-2 py-1.5 text-[10px]"
          >
            <span className="font-mono text-ink truncate">
              <GitBranch size={10} className="inline mr-1 text-ok" />
              {wt.branch}
            </span>
            <StatusPill value={wt.status} size="xs" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface CanvasAgentOverviewPanelProps {
  agentSessions: AgentSession[];
  workItems: WorkItem[];
  onOpenWorkItem: (workItemId: string) => void;
}

/**
 * Atomic Runtime Agent & Project Task overview panel inside UnifiedCanvasInspector.
 */
export function CanvasAgentOverviewPanel({
  agentSessions,
  workItems,
  onOpenWorkItem,
}: CanvasAgentOverviewPanelProps) {
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);

  return (
    <div className="space-y-2.5" data-testid="inspector-agent-panel">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono uppercase text-ink-mute">
          Runtime Bot ({customBots.length}) · Session ({agentSessions.length})
        </span>
        <Link href="/local-runtime" className="text-[10px] text-accent hover:underline">
          Runtime 配置 →
        </Link>
      </div>
      {customBots.length === 0 && agentSessions.length === 0 ? (
        <p className="text-[11px] text-ink-mute">
          暂未配置本地 Runtime Bot，前往 Runtime 模块桥接后将自动同步到画布。
        </p>
      ) : (
        <div className="space-y-1.5">
          {customBots.map((bot) => (
            <div
              key={bot.id}
              className="rounded-md border border-orange-500/30 bg-orange-500/5 p-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink inline-flex items-center gap-1">
                  <Bot size={11} className="text-orange-400" /> {bot.name}
                </span>
                <span className="font-mono text-[9px] text-ok">{bot.status}</span>
              </div>
              <div className="text-[10px] text-ink-mute font-mono">{bot.agentId}</div>
            </div>
          ))}
        </div>
      )}

      <div className="pt-1 space-y-1.5">
        <div className="text-[10px] font-mono uppercase text-ink-mute">
          项目任务卡 ({workItems.length})
        </div>
        {workItems.slice(0, 12).map((wi) => (
          <div
            key={wi.id}
            className="flex items-center justify-between gap-2 rounded border border-line bg-bg-soft/60 px-2 py-1.5"
          >
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[10px] text-accent">{wi.key}</div>
              <div className="truncate text-[11px] text-ink">{wi.title}</div>
            </div>
            <button
              type="button"
              onClick={() => onOpenWorkItem(wi.id)}
              className="cursor-pointer shrink-0 rounded border border-line bg-bg-card px-1.5 py-0.5 text-[10px] text-ink hover:border-accent hover:text-accent"
            >
              打开
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
