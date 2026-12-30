// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import {
  Activity,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useStore } from "@/lib/store";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import {
  createGithubBranchViaBridge,
  createGithubRepoViaBridge,
  fetchLocalGitDiff,
  fetchLocalGitStatus,
  probeGithubStatus,
  type GithubBridgeStatus,
  type GithubRepoVisibility,
  type LocalGitDiffResult,
  type LocalGitStatusResult,
} from "@/lib/runtime/githubBridge";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";

type GitTab = "repos" | "branches" | "bindings";

const TABS: readonly { id: GitTab; label: string; icon: typeof FolderGit2 }[] = [
  { id: "repos", label: "仓库", icon: FolderGit2 },
  { id: "branches", label: "分支", icon: GitBranch },
  { id: "bindings", label: "关联与日志", icon: Activity },
];

export default function GitManagementPage() {
  const endpointUrl = useLocalRuntimeAgentStore((s) => s.config.endpointUrl);
  const projects = useStore((s) => s.projects);
  const worktrees = useStore((s) => s.worktrees);

  const repos = useGitModuleStore((s) => s.repos);
  const logs = useGitModuleStore((s) => s.logs);
  const upsertRepo = useGitModuleStore((s) => s.upsertRepo);
  const addBranchToRepo = useGitModuleStore((s) => s.addBranchToRepo);
  const bindRepoToProject = useGitModuleStore((s) => s.bindRepoToProject);
  const removeRepo = useGitModuleStore((s) => s.removeRepo);
  const appendLog = useGitModuleStore((s) => s.appendLog);
  const clearLogs = useGitModuleStore((s) => s.clearLogs);

  const [tab, setTab] = useState<GitTab>("repos");
  const [ghStatus, setGhStatus] = useState<GithubBridgeStatus | null>(null);
  const [checking, setChecking] = useState(false);

  const [repoForm, setRepoForm] = useState({
    name: "",
    description: "",
    visibility: "private" as GithubRepoVisibility,
    branch: "feat/a2a-docs",
    projectId: "",
  });
  const [creatingRepo, setCreatingRepo] = useState(false);
  const [repoNotice, setRepoNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [branchForm, setBranchForm] = useState({
    repo: "",
    branch: "",
    baseBranch: "main",
  });
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [branchNotice, setBranchNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [localCwd, setLocalCwd] = useState("");
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [localGitStatus, setLocalGitStatus] = useState<LocalGitStatusResult | null>(null);
  const [localGitDiff, setLocalGitDiff] = useState<LocalGitDiffResult | null>(null);

  const refreshLocalWorkspaceDiff = async () => {
    setLoadingDiff(true);
    try {
      const [st, df] = await Promise.all([
        fetchLocalGitStatus({ endpointUrl, cwd: localCwd || undefined }),
        fetchLocalGitDiff({ endpointUrl, cwd: localCwd || undefined }),
      ]);
      setLocalGitStatus(st);
      setLocalGitDiff(df);
      appendLog(
        st.ok ? "info" : "warn",
        "local-git",
        st.ok
          ? `本地工作区 ${st.branch ?? "HEAD"} · ${st.entries.length} 项变更`
          : st.error ?? "读取本地 Git 状态失败",
      );
    } finally {
      setLoadingDiff(false);
    }
  };

  const runProbe = async () => {
    setChecking(true);
    try {
      const res = await probeGithubStatus(endpointUrl);
      setGhStatus(res);
      appendLog(
        res.authenticated ? "info" : "warn",
        "status",
        res.authenticated ? `gh CLI 已登录：${res.login}` : res.error ?? "gh CLI 未认证",
      );
    } finally {
      setChecking(false);
    }
  };

  const handleCreateRepo = async () => {
    setCreatingRepo(true);
    setRepoNotice(null);
    try {
      const res = await createGithubRepoViaBridge({
        endpointUrl,
        name: repoForm.name,
        description: repoForm.description,
        visibility: repoForm.visibility,
        branch: repoForm.branch,
      });
      if (!res.ok || !res.fullName) {
        const msg = res.error ?? "创建 GitHub 仓库失败";
        setRepoNotice({ ok: false, text: msg });
        appendLog("error", "repo-create", msg);
        return;
      }
      const linkedProj = projects.find((p) => p.id === repoForm.projectId);
      upsertRepo({
        fullName: res.fullName,
        htmlUrl: res.htmlUrl ?? `https://github.com/${res.fullName}`,
        visibility: repoForm.visibility,
        defaultBranch: res.defaultBranch ?? "main",
        branches: res.createdBranch ? [res.createdBranch] : [],
        projectId: linkedProj?.id,
        projectName: linkedProj?.name,
      });
      if (linkedProj?.id) {
        syncProjectToCanvas(linkedProj.id);
      }
      const msg = `${res.alreadyExisted ? "仓库已存在" : "已创建仓库"}：${res.fullName}${res.createdBranch ? `（分支 ${res.createdBranch}）` : ""}`;
      setRepoNotice({ ok: true, text: msg });
      appendLog("info", "repo-create", msg);
      setRepoForm((f) => ({ ...f, name: "", description: "" }));
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleCreateBranch = async () => {
    setCreatingBranch(true);
    setBranchNotice(null);
    try {
      const res = await createGithubBranchViaBridge({
        endpointUrl,
        repo: branchForm.repo,
        branch: branchForm.branch,
        baseBranch: branchForm.baseBranch,
      });
      if (!res.ok || !res.branch) {
        const msg = res.error ?? "创建分支失败";
        setBranchNotice({ ok: false, text: msg });
        appendLog("error", "branch-create", msg);
        return;
      }
      addBranchToRepo(branchForm.repo, res.branch);
      const msg = `${res.alreadyExisted ? "分支已存在" : "已创建分支"}：${branchForm.repo}@${res.branch}`;
      setBranchNotice({ ok: true, text: msg });
      appendLog("info", "branch-create", msg);
      setBranchForm((f) => ({ ...f, branch: "" }));
    } finally {
      setCreatingBranch(false);
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5" data-testid="git-management-page">
      <PageHeader
        title="Git 管理"
        subtitle="集中管理 GitHub 仓库、远程分支、STAR 项目关联与本地 gh 桥接"
        track="SCM"
        actions={
          <div className="flex items-center gap-2">
            <Link
              href="/local-runtime"
              className="rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs hover:border-accent"
            >
              Runtime 设置
            </Link>
            <button
              type="button"
              onClick={() => void runProbe()}
              disabled={checking}
              data-testid="git-probe-gh-btn"
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs hover:border-accent disabled:opacity-50"
            >
              <RefreshCw size={12} className={checking ? "animate-spin" : ""} />
              {checking ? "检测中…" : "检测 gh 登录"}
            </button>
          </div>
        }
      />

      {ghStatus && (
        <div
          data-testid="git-gh-status"
          className={clsx(
            "rounded-lg border px-3 py-2 text-xs",
            ghStatus.authenticated
              ? "border-ok/30 bg-ok/10 text-ok"
              : "border-warn/30 bg-warn/10 text-warn",
          )}
        >
          {ghStatus.authenticated
            ? `GitHub CLI 已认证：${ghStatus.login}（通过本地 Runtime ${endpointUrl}）`
            : ghStatus.reachable
              ? `未认证：${ghStatus.error ?? "请在本机执行 gh auth login"}`
              : `无法连接本地 Runtime：${ghStatus.error ?? "请先启动本地后端"}`}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-line" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`git-tab-${id}`}
            onClick={() => setTab(id)}
            className={clsx(
              "cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors",
              tab === id
                ? "border-accent text-accent"
                : "border-transparent text-ink-dim hover:text-ink",
            )}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: 仓库 */}
      {tab === "repos" && (
        <div className="space-y-4" data-testid="git-panel-repos">
          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Plus size={14} className="text-accent" />
              创建 GitHub 仓库
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <input
                type="text"
                value={repoForm.name}
                onChange={(e) => setRepoForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="仓库名（如 a2a-office）"
                data-testid="git-repo-name-input"
                className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 focus:border-accent focus:outline-none"
              />
              <select
                value={repoForm.visibility}
                onChange={(e) =>
                  setRepoForm((f) => ({ ...f, visibility: e.target.value as GithubRepoVisibility }))
                }
                className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 focus:border-accent focus:outline-none"
              >
                <option value="private">Private</option>
                <option value="public">Public</option>
                <option value="internal">Internal</option>
              </select>
              <input
                type="text"
                value={repoForm.branch}
                onChange={(e) => setRepoForm((f) => ({ ...f, branch: e.target.value }))}
                placeholder="初始分支（如 feat/a2a-docs）"
                className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={repoForm.description}
                onChange={(e) => setRepoForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="仓库描述（可选）"
                className="md:col-span-2 rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 focus:border-accent focus:outline-none"
              />
              <select
                value={repoForm.projectId}
                onChange={(e) => setRepoForm((f) => ({ ...f, projectId: e.target.value }))}
                className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 focus:border-accent focus:outline-none"
              >
                <option value="">关联 STAR 项目（可选）</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.key})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-mute">
                通过本机已认证的 <span className="font-mono">gh</span> CLI 创建，令牌不会发送到云端。
              </span>
              <button
                type="button"
                onClick={() => void handleCreateRepo()}
                disabled={creatingRepo || !repoForm.name.trim()}
                data-testid="git-create-repo-btn"
                className="cursor-pointer rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
              >
                {creatingRepo ? "创建中…" : "创建仓库"}
              </button>
            </div>
            {repoNotice && (
              <p className={clsx("text-xs", repoNotice.ok ? "text-ok" : "text-err")}>
                {repoNotice.text}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
            <h2 className="text-sm font-bold">已纳管仓库 ({repos.length})</h2>
            {repos.length === 0 ? (
              <p className="text-xs text-ink-mute">
                暂无已纳管仓库记录。创建仓库后将自动显示在此处，并可绑定到 STAR 项目。
              </p>
            ) : (
              <ul className="divide-y divide-line/60 text-xs">
                {repos.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <a
                          href={r.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono font-bold text-accent hover:underline inline-flex items-center gap-1"
                        >
                          {r.fullName}
                          <ExternalLink size={11} />
                        </a>
                        <span className="rounded border border-line bg-bg-soft px-1.5 py-0.5 text-[10px] uppercase text-ink-mute">
                          {r.visibility}
                        </span>
                        {r.projectName && (
                          <span className="rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">
                            项目: {r.projectName}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-ink-dim">
                        默认分支: {r.defaultBranch} · 分支: {r.branches.join(", ") || r.defaultBranch}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`移除 ${r.fullName}`}
                      onClick={() => removeRepo(r.fullName)}
                      className="cursor-pointer rounded p-1 text-ink-mute hover:text-err"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: 分支 */}
      {tab === "branches" && (
        <div className="space-y-4" data-testid="git-panel-branches">
          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <GitBranch size={14} className="text-accent" />
              在 GitHub 仓库创建新分支
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
              <input
                type="text"
                value={branchForm.repo}
                onChange={(e) => setBranchForm((f) => ({ ...f, repo: e.target.value }))}
                placeholder="owner/repo（如 UlyssesLeoLee/a2a-office）"
                data-testid="git-branch-repo-input"
                className="md:col-span-2 rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={branchForm.branch}
                onChange={(e) => setBranchForm((f) => ({ ...f, branch: e.target.value }))}
                placeholder="新分支（如 feat/a2a-core）"
                data-testid="git-branch-name-input"
                className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={branchForm.baseBranch}
                onChange={(e) => setBranchForm((f) => ({ ...f, baseBranch: e.target.value }))}
                placeholder="基于分支（默认 main）"
                className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 font-mono focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCreateBranch()}
                disabled={creatingBranch || !branchForm.repo.trim() || !branchForm.branch.trim()}
                data-testid="git-create-branch-btn"
                className="cursor-pointer rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
              >
                {creatingBranch ? "创建中…" : "创建分支"}
              </button>
            </div>
            {branchNotice && (
              <p className={clsx("text-xs", branchNotice.ok ? "text-ok" : "text-err")}>
                {branchNotice.text}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
            <h2 className="text-sm font-bold">STAR 本地 Worktree 与分支 ({worktrees.length})</h2>
            {worktrees.length === 0 ? (
              <p className="text-xs text-ink-mute">暂无本地 Worktree 分支。</p>
            ) : (
              <ul className="divide-y divide-line/60 text-xs">
                {worktrees.map((wt) => {
                  const proj = projects.find((p) => p.id === wt.project_id);
                  return (
                    <li key={wt.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <GitBranch size={13} className="text-accent shrink-0" />
                        <span className="font-mono font-semibold truncate">{wt.branch}</span>
                        <span className="text-ink-mute truncate">({wt.name})</span>
                      </span>
                      <span className="text-[10px] font-mono text-ink-dim shrink-0">
                        {proj ? `${proj.name} (${proj.key})` : wt.project_id}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div
            className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
            data-testid="git-local-workspace-panel"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">本地工作区状态与 Diff</h2>
                <p className="text-[11px] text-ink-mute">
                  经本地 Runtime 只读查询 <span className="font-mono">git status / git diff</span>（单次预览上限 64 KiB）
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={localCwd}
                  onChange={(e) => setLocalCwd(e.target.value)}
                  placeholder="可选仓库目录（留空取默认）"
                  className="w-52 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs font-mono focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void refreshLocalWorkspaceDiff()}
                  disabled={loadingDiff}
                  data-testid="git-refresh-diff-btn"
                  className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs hover:border-accent disabled:opacity-50"
                >
                  <RefreshCw size={11} className={loadingDiff ? "animate-spin" : ""} />
                  {loadingDiff ? "刷新中…" : "拉取本地变更"}
                </button>
              </div>
            </div>

            {localGitStatus && (
              <div className="space-y-2 text-xs">
                {!localGitStatus.ok ? (
                  <p className="text-warn">{localGitStatus.error}</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-dim">
                      <span className="rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-accent">
                        {localGitStatus.branch}
                      </span>
                      <span>{localGitStatus.cwd}</span>
                      <span>
                        {localGitStatus.clean
                          ? "工作区干净"
                          : `${localGitStatus.entries.length} 个文件有变更`}
                      </span>
                    </div>
                    {localGitStatus.entries.length > 0 && (
                      <ul className="max-h-36 overflow-y-auto rounded-lg border border-line bg-bg-soft p-2 font-mono text-[11px] space-y-0.5">
                        {localGitStatus.entries.map((e, idx) => (
                          <li key={`${e.path}-${idx}`} className="flex items-center gap-2">
                            <span className="w-6 text-accent font-bold">{e.status}</span>
                            <span className="truncate">{e.path}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}

            {localGitDiff?.ok && (localGitDiff.diffStat || localGitDiff.diffPreview) && (
              <div className="space-y-1.5">
                {localGitDiff.diffStat && (
                  <pre className="rounded-lg border border-line bg-bg-soft p-2 text-[10px] font-mono text-ink-dim overflow-x-auto">
                    {localGitDiff.diffStat}
                  </pre>
                )}
                {localGitDiff.diffPreview && (
                  <pre className="max-h-60 overflow-auto rounded-lg border border-line bg-bg p-2.5 text-[10px] font-mono text-ink-dim">
                    {localGitDiff.diffPreview}
                    {localGitDiff.truncated ? "\n… [已截断至 64 KiB]" : ""}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: 关联与日志 */}
      {tab === "bindings" && (
        <div className="space-y-4" data-testid="git-panel-bindings">
          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Link2 size={14} className="text-accent" />
              项目 ↔ GitHub 仓库关联
            </h2>
            {repos.length === 0 ? (
              <p className="text-xs text-ink-mute">请先在「仓库」选项卡创建或纳管 GitHub 仓库。</p>
            ) : (
              <ul className="divide-y divide-line/60 text-xs">
                {repos.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="font-mono font-semibold">{r.fullName}</span>
                    <select
                      value={r.projectId ?? ""}
                      onChange={(e) => {
                        const proj = projects.find((p) => p.id === e.target.value);
                        if (proj) {
                          bindRepoToProject(r.fullName, proj.id, proj.name);
                          syncProjectToCanvas(proj.id);
                        }
                      }}
                      className="rounded-lg border border-line bg-bg-soft px-2 py-1 text-xs focus:border-accent focus:outline-none"
                    >
                      <option value="">未关联项目</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.key})
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Activity size={14} className="text-accent" />
                Git 桥接操作日志
              </h2>
              <button
                type="button"
                onClick={clearLogs}
                className="cursor-pointer text-[11px] text-ink-mute hover:text-ink"
              >
                清空日志
              </button>
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-ink-mute">暂无操作日志。</p>
            ) : (
              <ul className="max-h-64 overflow-y-auto space-y-1 font-mono text-[11px]">
                {logs.map((entry) => (
                  <li
                    key={entry.id}
                    className={clsx(
                      "rounded px-2 py-1",
                      entry.level === "error"
                        ? "bg-err/10 text-err"
                        : entry.level === "warn"
                          ? "bg-warn/10 text-warn"
                          : "bg-bg-soft text-ink-dim",
                    )}
                  >
                    <span className="text-ink-mute">[{entry.at}]</span>{" "}
                    <span className="font-semibold">[{entry.action}]</span> {entry.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
