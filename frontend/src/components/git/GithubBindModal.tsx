// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, FolderGit2, KeyRound, Loader2, Terminal, X } from "lucide-react";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import {
  createGithubRepoDirectWithPat,
  createGithubRepoViaBridge,
  fetchGithubAuthenticatedUser,
  getSavedGithubPat,
  probeGithubStatus,
  saveGithubPat,
  type GithubRepoVisibility,
} from "@/lib/runtime/githubBridge";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { useStore } from "@/lib/store";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { DEFAULT_LOCAL_RUNTIME_URL } from "@/lib/providers/workbuddyDesktopBridge";

export interface PendingGithubRepoSpec {
  name: string;
  description?: string;
  visibility?: GithubRepoVisibility;
  projectId?: string;
  projectName?: string;
}

export interface GithubBindModalProps {
  open: boolean;
  onClose: () => void;
  pendingRepo?: PendingGithubRepoSpec | null;
  onBoundAndCreated?: (result: { fullName?: string; htmlUrl?: string; login?: string }) => void;
}

export function GithubBindModal({
  open,
  onClose,
  pendingRepo,
  onBoundAndCreated,
}: GithubBindModalProps) {
  const githubAccount = useGitModuleStore((s) => s.githubAccount);
  const setGithubAccount = useGitModuleStore((s) => s.setGithubAccount);
  const upsertRepo = useGitModuleStore((s) => s.upsertRepo);
  const appendLog = useGitModuleStore((s) => s.appendLog);
  const runtimeEndpoint = useLocalRuntimeAgentStore((s) => s.config.endpointUrl);
  const projects = useStore((s) => s.projects);

  const [patInput, setPatInput] = useState(() => getSavedGithubPat() ?? "");
  const [manualRepo, setManualRepo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const targetProject =
    (pendingRepo?.projectId
      ? projects.find((p) => p.id === pendingRepo.projectId)
      : undefined) ?? projects[0];

  const handleProbeGhCli = async () => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const gh = await probeGithubStatus(runtimeEndpoint || DEFAULT_LOCAL_RUNTIME_URL);
      if (gh.authenticated) {
        setGithubAccount({
          connected: true,
          login: gh.login || "gh-cli-user",
          authMode: "gh_cli",
          connectedAt: new Date().toISOString(),
        });
        if (pendingRepo?.name) {
          const created = await createGithubRepoViaBridge({
            endpointUrl: runtimeEndpoint || DEFAULT_LOCAL_RUNTIME_URL,
            name: pendingRepo.name,
            description: pendingRepo.description,
            visibility: pendingRepo.visibility ?? "private",
          });
          if (created.ok && created.fullName) {
            upsertRepo({
              fullName: created.fullName,
              htmlUrl: created.htmlUrl ?? `https://github.com/${created.fullName}`,
              visibility: pendingRepo.visibility ?? "private",
              defaultBranch: created.defaultBranch ?? "main",
              branches: [created.defaultBranch ?? "main"],
              projectId: targetProject?.id,
              projectName: targetProject?.name,
            });
            if (targetProject) syncProjectToCanvas(targetProject.id);
            onBoundAndCreated?.({
              fullName: created.fullName,
              htmlUrl: created.htmlUrl,
              login: gh.login,
            });
            onClose();
            return;
          }
        }
        setStatusMsg(`已通过本机 gh CLI 绑定 GitHub 账号：${gh.login || "已认证"}`);
        onBoundAndCreated?.({ login: gh.login });
        onClose();
      } else {
        setError(
          gh.error ||
            "未检测到已登录的本地 gh CLI（或本地 8081 桥接未运行）。请改用下方 GitHub Token 绑定。",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePatSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const token = patInput.trim();
    if (!token && !manualRepo.trim()) {
      setError("请填写 GitHub Personal Access Token（需 repo 权限），或填写已有仓库 owner/repo。");
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      if (token) {
        const userRes = await fetchGithubAuthenticatedUser(token);
        if (!userRes.ok || !userRes.login) {
          setError(userRes.error ?? "GitHub Token 校验失败");
          return;
        }
        saveGithubPat(token);
        setGithubAccount({
          connected: true,
          login: userRes.login,
          authMode: "pat",
          connectedAt: new Date().toISOString(),
        });
        if (pendingRepo?.name) {
          const created = await createGithubRepoDirectWithPat({
            token,
            name: pendingRepo.name,
            description: pendingRepo.description,
            visibility: pendingRepo.visibility ?? "private",
          });
          if (!created.ok || !created.fullName) {
            setError(created.error ?? "自主建库失败");
            return;
          }
          upsertRepo({
            fullName: created.fullName,
            htmlUrl: created.htmlUrl ?? `https://github.com/${created.fullName}`,
            visibility: pendingRepo.visibility ?? "private",
            defaultBranch: created.defaultBranch ?? "main",
            branches: [created.defaultBranch ?? "main"],
            projectId: targetProject?.id,
            projectName: targetProject?.name,
          });
          appendLog("info", "create-repo", `Agent 自主创建 GitHub 仓库 ${created.fullName}`);
          if (targetProject) syncProjectToCanvas(targetProject.id);
          onBoundAndCreated?.({
            fullName: created.fullName,
            htmlUrl: created.htmlUrl,
            login: userRes.login,
          });
          onClose();
          return;
        }
        onBoundAndCreated?.({ login: userRes.login });
        onClose();
        return;
      }

      // Manual existing owner/repo fallback binding
      const slug = manualRepo.trim();
      if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(slug) || slug.includes("..")) {
        setError("仓库格式需为合法的 owner/repo（仅允许字母、数字、点、下划线和连字符）");
        return;
      }
      setGithubAccount({
        connected: true,
        login: slug.split("/")[0],
        authMode: "manual",
        connectedAt: new Date().toISOString(),
      });
      upsertRepo({
        fullName: slug,
        htmlUrl: `https://github.com/${slug}`,
        visibility: pendingRepo?.visibility ?? "private",
        defaultBranch: "main",
        branches: ["main"],
        projectId: targetProject?.id,
        projectName: targetProject?.name,
      });
      if (targetProject) syncProjectToCanvas(targetProject.id);
      onBoundAndCreated?.({ fullName: slug, htmlUrl: `https://github.com/${slug}` });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="绑定 GitHub 仓库与自主建库"
      data-testid="github-bind-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/15 text-violet-300">
              <FolderGit2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                绑定 GitHub · 启用 Agent 自主建库
              </h2>
              <p className="text-[11px] text-ink-mute">
                {pendingRepo?.name
                  ? `Agent 请求创建仓库「${pendingRepo.name}」，请先绑定 GitHub`
                  : "绑定后 Agent 可在开发任务中自主创建 GitHub 仓库与分支"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭 GitHub 绑定弹窗"
            className="rounded p-1 text-ink-mute hover:bg-bg hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg border border-line bg-bg/80 p-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-medium text-ink">
              {githubAccount.connected ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-ok" />
              ) : (
                <Terminal className="h-3.5 w-3.5 text-ink-mute" />
              )}
              {githubAccount.connected
                ? `已绑定 GitHub：${githubAccount.login || githubAccount.authMode}`
                : "尚未绑定 GitHub 账号"}
            </span>
            <button
              type="button"
              data-testid="github-modal-probe-gh-btn"
              disabled={busy}
              onClick={() => void handleProbeGhCli()}
              className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-1 text-[11px] text-violet-200 hover:bg-violet-500/25 disabled:opacity-60"
            >
              {busy ? "探测中…" : "探测本地 gh CLI"}
            </button>
          </div>
          {statusMsg && <p className="text-[11px] text-ok">{statusMsg}</p>}
          {error && <p className="text-[11px] text-err">{error}</p>}
        </div>

        <form onSubmit={(e) => void handlePatSubmit(e)} className="space-y-3">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-ink-dim">
              <KeyRound className="h-3 w-3 text-violet-400" />
              GitHub Personal Access Token（具备 repo 权限，支持线上直接建库）
            </label>
            <input
              type="password"
              data-testid="github-modal-pat-input"
              value={patInput}
              onChange={(e) => setPatInput(e.target.value)}
              placeholder="ghp_... 或 github_pat_..."
              className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-ink-dim">
              或直接关联已有仓库（owner/repo，可选）
            </label>
            <input
              type="text"
              value={manualRepo}
              onChange={(e) => setManualRepo(e.target.value)}
              placeholder="owner/repo（例如：my-org/a2a-office-desktop）"
              className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-dim hover:bg-bg"
            >
              取消
            </button>
            <button
              type="submit"
              data-testid="github-modal-submit-btn"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-3 w-3 animate-spin" />}
              {pendingRepo?.name ? `绑定并创建 ${pendingRepo.name}` : "绑定 GitHub"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
