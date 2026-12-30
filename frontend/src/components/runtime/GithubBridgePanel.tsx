// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState } from "react";
import { clsx } from "clsx";
import { Link2, RefreshCw } from "lucide-react";
import {
  createGithubRepoViaBridge,
  probeGithubStatus,
  type CreateGithubRepoResult,
  type GithubBridgeStatus,
  type GithubRepoVisibility,
} from "@/lib/runtime/githubBridge";

export interface GithubBridgePanelProps {
  endpointUrl: string;
  onLog: (level: "info" | "warn" | "error", source: string, message: string) => void;
}

/**
 * Atomic GitHub CLI (`gh`) repository & branch bridge panel for `/local-runtime`.
 */
export function GithubBridgePanel({ endpointUrl, onLog }: GithubBridgePanelProps) {
  const [ghStatus, setGhStatus] = useState<GithubBridgeStatus | null>(null);
  const [ghChecking, setGhChecking] = useState(false);
  const [ghForm, setGhForm] = useState({
    name: "",
    description: "",
    visibility: "private" as GithubRepoVisibility,
    branch: "feat/a2a-docs",
  });
  const [ghCreating, setGhCreating] = useState(false);
  const [ghResult, setGhResult] = useState<CreateGithubRepoResult | null>(null);

  const runGhProbe = async () => {
    setGhChecking(true);
    try {
      const res = await probeGithubStatus(endpointUrl);
      setGhStatus(res);
      onLog(
        res.authenticated ? "info" : "warn",
        "github",
        res.authenticated
          ? `GitHub CLI 已登录：${res.login}`
          : res.error ?? "GitHub CLI 未认证",
      );
    } finally {
      setGhChecking(false);
    }
  };

  const handleCreateGithubRepo = async () => {
    setGhCreating(true);
    setGhResult(null);
    try {
      const res = await createGithubRepoViaBridge({
        endpointUrl,
        name: ghForm.name,
        description: ghForm.description,
        visibility: ghForm.visibility,
        branch: ghForm.branch,
      });
      setGhResult(res);
      onLog(
        res.ok ? "info" : "error",
        "github",
        res.ok
          ? `GitHub 仓库已就绪：${res.fullName}${res.createdBranch ? ` (分支 ${res.createdBranch})` : ""}`
          : res.error ?? "创建 GitHub 仓库失败",
      );
    } finally {
      setGhCreating(false);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-bg-card p-4 space-y-3" data-testid="runtime-github-bridge">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Link2 size={14} className="text-accent" />
            GitHub 仓库与分支桥接（经本机 gh CLI）
          </h2>
          <p className="mt-0.5 text-[11px] text-ink-mute">
            直接使用本机已登录的 GitHub CLI 创建仓库与分支，密钥不会经过云端或前端。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runGhProbe()}
          disabled={ghChecking}
          data-testid="github-bridge-probe-btn"
          className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs hover:border-accent disabled:opacity-50"
        >
          <RefreshCw size={12} className={ghChecking ? "animate-spin" : ""} />
          {ghChecking ? "检查中…" : "检查 gh 登录"}
        </button>
      </div>

      {ghStatus && (
        <div
          className={clsx(
            "rounded-lg border px-3 py-2 text-xs",
            ghStatus.authenticated
              ? "border-ok/30 bg-ok/10 text-ok"
              : "border-warn/30 bg-warn/10 text-warn",
          )}
        >
          {ghStatus.authenticated
            ? `已登录 GitHub 账号：${ghStatus.login}`
            : ghStatus.reachable
              ? `未认证：${ghStatus.error ?? "请在本机执行 gh auth login"}`
              : `无法连接本地 Runtime：${ghStatus.error ?? "请先启动本地后端"}`}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
        <input
          type="text"
          value={ghForm.name}
          onChange={(e) => setGhForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="仓库名（如 a2a-office）"
          data-testid="github-repo-name-input"
          className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs focus:border-accent focus:outline-none"
        />
        <select
          value={ghForm.visibility}
          onChange={(e) =>
            setGhForm((f) => ({ ...f, visibility: e.target.value as GithubRepoVisibility }))
          }
          className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs focus:border-accent focus:outline-none"
        >
          <option value="private">Private</option>
          <option value="public">Public</option>
          <option value="internal">Internal</option>
        </select>
        <input
          type="text"
          value={ghForm.branch}
          onChange={(e) => setGhForm((f) => ({ ...f, branch: e.target.value }))}
          placeholder="可选初始分支（如 feat/a2a-docs）"
          className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs font-mono focus:border-accent focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void handleCreateGithubRepo()}
          disabled={ghCreating || !ghForm.name.trim()}
          data-testid="github-create-repo-btn"
          className="cursor-pointer rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
        >
          {ghCreating ? "创建中…" : "创建仓库与分支"}
        </button>
      </div>

      {ghResult && (
        <div
          className={clsx(
            "rounded-lg border px-3 py-2 text-xs",
            ghResult.ok
              ? "border-ok/30 bg-ok/10 text-ok"
              : "border-err/30 bg-err/10 text-err",
          )}
        >
          {ghResult.ok ? (
            <span>
              {ghResult.alreadyExisted ? "仓库已存在：" : "已创建仓库："}
              <a
                href={ghResult.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="underline font-mono"
              >
                {ghResult.fullName}
              </a>
              {ghResult.createdBranch ? ` · 分支 ${ghResult.createdBranch}` : ""}
            </span>
          ) : (
            ghResult.error
          )}
        </div>
      )}
    </div>
  );
}
