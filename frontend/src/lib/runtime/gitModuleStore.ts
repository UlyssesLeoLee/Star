// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { GithubRepoVisibility } from "./githubBridge";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";

export interface ManagedGitRepo {
  id: string;
  fullName: string;
  htmlUrl: string;
  visibility: GithubRepoVisibility;
  defaultBranch: string;
  branches: string[];
  projectId?: string;
  projectName?: string;
  createdAt: string;
}

export interface GitBridgeLogEntry {
  id: string;
  at: string;
  level: "info" | "warn" | "error";
  action: string;
  message: string;
}

export interface GithubAccountBinding {
  connected: boolean;
  login?: string;
  authMode?: "gh_cli" | "pat" | "manual";
  connectedAt?: string;
}

interface GitModuleStoreState {
  repos: ManagedGitRepo[];
  logs: GitBridgeLogEntry[];
  githubAccount: GithubAccountBinding;
  setGithubAccount: (binding: GithubAccountBinding) => void;
  disconnectGithubAccount: () => void;
  upsertRepo: (repo: Omit<ManagedGitRepo, "id" | "createdAt">) => void;
  addBranchToRepo: (fullName: string, branch: string) => void;
  bindRepoToProject: (fullName: string, projectId: string, projectName: string) => void;
  removeRepo: (fullName: string) => void;
  appendLog: (level: GitBridgeLogEntry["level"], action: string, message: string) => void;
  clearLogs: () => void;
}

export const useGitModuleStore = create<GitModuleStoreState>()(
  persist(
    (set, get) => ({
      repos: [],
      logs: [],
      githubAccount: { connected: false },

      setGithubAccount: (binding) => {
        set({ githubAccount: binding });
        get().appendLog(
          "info",
          "github-auth",
          binding.connected
            ? `已绑定 GitHub 账号 (${binding.login || binding.authMode || "已授权"})`
            : "已断开 GitHub 账号绑定",
        );
      },

      disconnectGithubAccount: () => {
        set({ githubAccount: { connected: false } });
      },

      upsertRepo: (input) => {
        const key = input.fullName.trim().toLowerCase();
        set((s) => {
          const existing = s.repos.find((r) => r.fullName.toLowerCase() === key);
          if (existing) {
            const mergedBranches = Array.from(
              new Set([...existing.branches, ...input.branches]),
            );
            return {
              repos: s.repos.map((r) =>
                r.fullName.toLowerCase() === key
                  ? {
                      ...r,
                      htmlUrl: input.htmlUrl || r.htmlUrl,
                      visibility: input.visibility || r.visibility,
                      defaultBranch: input.defaultBranch || r.defaultBranch,
                      branches: mergedBranches,
                      projectId: input.projectId ?? r.projectId,
                      projectName: input.projectName ?? r.projectName,
                    }
                  : r,
              ),
            };
          }
          const created: ManagedGitRepo = {
            id: `git-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            ...input,
            branches: Array.from(new Set([input.defaultBranch, ...input.branches].filter(Boolean))),
            createdAt: new Date().toISOString().slice(0, 10),
          };
          return { repos: [created, ...s.repos] };
        });
      },

      addBranchToRepo: (fullName, branch) => {
        const key = fullName.trim().toLowerCase();
        const b = branch.trim();
        if (!b) return;
        set((s) => ({
          repos: s.repos.map((r) =>
            r.fullName.toLowerCase() === key && !r.branches.includes(b)
              ? { ...r, branches: [...r.branches, b] }
              : r,
          ),
        }));
      },

      bindRepoToProject: (fullName, projectId, projectName) => {
        const key = fullName.trim().toLowerCase();
        set((s) => ({
          repos: s.repos.map((r) =>
            r.fullName.toLowerCase() === key ? { ...r, projectId, projectName } : r,
          ),
        }));
        get().appendLog("info", "bind", `已将 ${fullName} 关联到项目「${projectName}」`);
      },

      removeRepo: (fullName) => {
        const key = fullName.trim().toLowerCase();
        set((s) => ({ repos: s.repos.filter((r) => r.fullName.toLowerCase() !== key) }));
        get().appendLog("info", "remove", `已移除仓库记录 ${fullName}`);
      },

      appendLog: (level, action, message) => {
        const entry: GitBridgeLogEntry = {
          id: `glog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          at: new Date().toLocaleTimeString(),
          level,
          action,
          message,
        };
        set((s) => ({ logs: [entry, ...s.logs].slice(0, 100) }));
      },

      clearLogs: () => set({ logs: [] }),
    }),
    {
      name: "star-git-module-v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({ repos: s.repos, githubAccount: s.githubAccount }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () =>
    useGitModuleStore.setState({
      repos: [],
      logs: [],
      githubAccount: { connected: false },
    }),
  rehydrate: () => useGitModuleStore.persist.rehydrate(),
});
