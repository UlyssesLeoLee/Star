// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

export type GithubRepoVisibility = "private" | "public" | "internal";

export interface GithubBridgeStatus {
  reachable: boolean;
  available: boolean;
  authenticated: boolean;
  login?: string;
  error?: string;
}

export interface CreateGithubRepoResult {
  ok: boolean;
  owner?: string;
  name?: string;
  fullName?: string;
  htmlUrl?: string;
  cloneUrl?: string;
  defaultBranch?: string;
  createdBranch?: string;
  alreadyExisted?: boolean;
  error?: string;
}

export interface CreateGithubBranchResult {
  ok: boolean;
  repo?: string;
  branch?: string;
  baseBranch?: string;
  sha?: string;
  alreadyExisted?: boolean;
  error?: string;
}

const REPO_NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
const REPO_FULL_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const BRANCH_NAME_RE = /^[A-Za-z0-9._/-]{1,120}$/;

export function isValidGithubRepoName(name: string): boolean {
  const trimmed = name.trim();
  return REPO_NAME_RE.test(trimmed) && !trimmed.includes("..");
}

export function isValidGithubBranchName(branch: string): boolean {
  const trimmed = branch.trim();
  return (
    BRANCH_NAME_RE.test(trimmed) &&
    !trimmed.startsWith("-") &&
    !trimmed.startsWith("/") &&
    !trimmed.endsWith("/") &&
    !trimmed.includes("..") &&
    !trimmed.includes("//")
  );
}

/**
 * Probes local `gh` CLI availability and authentication status via `star-api-rest`.
 */
export async function probeGithubStatus(
  endpointUrl = "http://127.0.0.1:8081",
): Promise<GithubBridgeStatus> {
  const baseUrl = endpointUrl.trim().replace(/\/+$/, "");
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/github/status`, {
      method: "GET",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        reachable: true,
        available: false,
        authenticated: false,
        error: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as {
      available?: boolean;
      authenticated?: boolean;
      login?: string | null;
      error?: string | null;
    };
    return {
      reachable: true,
      available: Boolean(data.available),
      authenticated: Boolean(data.authenticated),
      login: data.login ?? undefined,
      error: data.error ?? undefined,
    };
  } catch (err) {
    return {
      reachable: false,
      available: false,
      authenticated: false,
      error: err instanceof Error ? err.message : "连接本地 Runtime 失败",
    };
  }
}

/**
 * Creates a GitHub repository (and optional initial feature branch) through the STAR local bridge.
 */
export async function createGithubRepoViaBridge(params: {
  endpointUrl?: string;
  name: string;
  description?: string;
  visibility?: GithubRepoVisibility;
  branch?: string;
}): Promise<CreateGithubRepoResult> {
  const name = params.name.trim();
  if (!isValidGithubRepoName(name)) {
    return { ok: false, error: "仓库名仅允许字母、数字、点、下划线和连字符（1-100 字符）" };
  }
  const branch = params.branch?.trim();
  if (branch && !isValidGithubBranchName(branch)) {
    return { ok: false, error: "分支名格式无效" };
  }

  const baseUrl = (params.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/github/repos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        description: params.description?.trim() || undefined,
        visibility: params.visibility ?? "private",
        branch: branch || undefined,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const payload = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          owner?: string;
          name?: string;
          full_name?: string;
          html_url?: string;
          clone_url?: string;
          default_branch?: string;
          created_branch?: string | null;
          already_existed?: boolean;
          error?: { message?: string };
          message?: string;
        }
      | null;
    if (!res.ok) {
      return {
        ok: false,
        error:
          payload?.error?.message ||
          payload?.message ||
          `创建 GitHub 仓库失败 (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      owner: payload?.owner,
      name: payload?.name,
      fullName: payload?.full_name,
      htmlUrl: payload?.html_url,
      cloneUrl: payload?.clone_url,
      defaultBranch: payload?.default_branch,
      createdBranch: payload?.created_branch ?? undefined,
      alreadyExisted: payload?.already_existed,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "请求本地 GitHub 桥接失败",
    };
  }
}

/**
 * Creates a branch on an existing GitHub repository through the STAR local bridge.
 */
export async function createGithubBranchViaBridge(params: {
  endpointUrl?: string;
  repo: string;
  branch: string;
  baseBranch?: string;
}): Promise<CreateGithubBranchResult> {
  const repo = params.repo.trim();
  if (!REPO_FULL_RE.test(repo) || repo.includes("..")) {
    return { ok: false, error: "仓库格式须为 owner/repo" };
  }
  const branch = params.branch.trim();
  if (!isValidGithubBranchName(branch)) {
    return { ok: false, error: "分支名格式无效" };
  }
  const baseBranch = params.baseBranch?.trim() || "main";
  if (!isValidGithubBranchName(baseBranch)) {
    return { ok: false, error: "基础分支名格式无效" };
  }

  const baseUrl = (params.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/github/branches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        repo,
        branch,
        base_branch: baseBranch,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const payload = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          repo?: string;
          branch?: string;
          base_branch?: string;
          sha?: string;
          already_existed?: boolean;
          error?: { message?: string };
          message?: string;
        }
      | null;
    if (!res.ok) {
      return {
        ok: false,
        error:
          payload?.error?.message ||
          payload?.message ||
          `创建 GitHub 分支失败 (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      repo: payload?.repo,
      branch: payload?.branch,
      baseBranch: payload?.base_branch,
      sha: payload?.sha,
      alreadyExisted: payload?.already_existed,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "请求本地 GitHub 桥接失败",
    };
  }
}

export interface LocalGitStatusEntry {
  status: string;
  path: string;
}

export interface LocalGitStatusResult {
  ok: boolean;
  cwd?: string;
  branch?: string;
  clean?: boolean;
  entries: LocalGitStatusEntry[];
  error?: string;
}

export interface LocalGitDiffResult {
  ok: boolean;
  cwd?: string;
  diffStat: string;
  diffPreview: string;
  truncated: boolean;
  error?: string;
}

/**
 * Fetches live local git status (`git status --porcelain=v1 -b`) from local runtime.
 */
export async function fetchLocalGitStatus(params?: {
  endpointUrl?: string;
  cwd?: string;
}): Promise<LocalGitStatusResult> {
  const baseUrl = (params?.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");
  const query = params?.cwd?.trim()
    ? `?cwd=${encodeURIComponent(params.cwd.trim())}`
    : "";
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/git/status${query}`, {
      method: "GET",
      signal: AbortSignal.timeout(10_000),
    });
    const payload = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          cwd?: string;
          branch?: string;
          clean?: boolean;
          entries?: LocalGitStatusEntry[];
          error?: { message?: string };
          message?: string;
        }
      | null;
    if (!res.ok) {
      return {
        ok: false,
        entries: [],
        error:
          payload?.error?.message ||
          payload?.message ||
          `获取本地 Git 状态失败 (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      cwd: payload?.cwd,
      branch: payload?.branch,
      clean: payload?.clean,
      entries: Array.isArray(payload?.entries) ? payload.entries : [],
    };
  } catch (err) {
    return {
      ok: false,
      entries: [],
      error: err instanceof Error ? err.message : "连接本地 Runtime 获取 Git 状态失败",
    };
  }
}

/**
 * Fetches live local git diff (`git diff --stat` + bounded unified diff) from local runtime.
 */
export async function fetchLocalGitDiff(params?: {
  endpointUrl?: string;
  cwd?: string;
}): Promise<LocalGitDiffResult> {
  const baseUrl = (params?.endpointUrl ?? "http://127.0.0.1:8081")
    .trim()
    .replace(/\/+$/, "");
  const query = params?.cwd?.trim()
    ? `?cwd=${encodeURIComponent(params.cwd.trim())}`
    : "";
  try {
    const res = await fetch(`${baseUrl}/api/v1/runtime/git/diff${query}`, {
      method: "GET",
      signal: AbortSignal.timeout(12_000),
    });
    const payload = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          cwd?: string;
          diff_stat?: string;
          diff_preview?: string;
          truncated?: boolean;
          error?: { message?: string };
          message?: string;
        }
      | null;
    if (!res.ok) {
      return {
        ok: false,
        diffStat: "",
        diffPreview: "",
        truncated: false,
        error:
          payload?.error?.message ||
          payload?.message ||
          `获取本地 Git Diff 失败 (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      cwd: payload?.cwd,
      diffStat: payload?.diff_stat ?? "",
      diffPreview: payload?.diff_preview ?? "",
      truncated: Boolean(payload?.truncated),
    };
  } catch (err) {
    return {
      ok: false,
      diffStat: "",
      diffPreview: "",
      truncated: false,
      error: err instanceof Error ? err.message : "连接本地 Runtime 获取 Git Diff 失败",
    };
  }
}

export const GITHUB_PAT_STORAGE_KEY = "star.github.pat.session.v1";

export function getSavedGithubPat(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(GITHUB_PAT_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveGithubPat(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!token || !token.trim()) {
      window.sessionStorage.removeItem(GITHUB_PAT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(GITHUB_PAT_STORAGE_KEY, token.trim());
    }
  } catch {
    // Ignore storage failures
  }
}

export async function fetchGithubAuthenticatedUser(
  token: string,
): Promise<{ ok: boolean; login?: string; name?: string; error?: string }> {
  const clean = token.trim();
  if (!clean) return { ok: false, error: "请输入 GitHub Personal Access Token" };
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${clean}`,
      },
    });
    if (!res.ok) {
      return { ok: false, error: `GitHub 鉴权失败 (HTTP ${res.status})` };
    }
    const data = (await res.json().catch(() => null)) as { login?: string; name?: string } | null;
    if (!data?.login) {
      return { ok: false, error: "未能读取 GitHub 用户名" };
    }
    return { ok: true, login: data.login, name: data.name };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "连接 GitHub API 失败" };
  }
}

export async function createGithubRepoDirectWithPat(params: {
  token: string;
  name: string;
  description?: string;
  visibility?: GithubRepoVisibility;
}): Promise<CreateGithubRepoResult> {
  const name = params.name.trim();
  if (!isValidGithubRepoName(name)) {
    return { ok: false, error: "仓库名仅允许字母、数字、点、下划线和连字符（1-100 字符）" };
  }
  try {
    const res = await fetch("https://api.github.com/user/repos", {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.token.trim()}`,
      },
      body: JSON.stringify({
        name,
        description: params.description?.trim() || undefined,
        private: (params.visibility ?? "private") === "private",
        auto_init: true,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      full_name?: string;
      name?: string;
      html_url?: string;
      clone_url?: string;
      default_branch?: string;
      owner?: { login?: string };
      message?: string;
    } | null;
    if (!res.ok || !data?.full_name) {
      return {
        ok: false,
        error: data?.message || `GitHub 建库失败 (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      owner: data.owner?.login,
      name: data.name ?? name,
      fullName: data.full_name,
      htmlUrl: data.html_url,
      cloneUrl: data.clone_url,
      defaultBranch: data.default_branch ?? "main",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "调用 GitHub 建库接口失败",
    };
  }
}
