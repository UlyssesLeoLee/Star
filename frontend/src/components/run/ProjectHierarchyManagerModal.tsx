/*
@cypher schema=1 source_sha256=794f07710fd3dbf20208c56bedec94c1e678b2bc5b9005b0e41d5ae826ff3c7d
MERGE (self:File {path:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx"})
MERGE (props:Type {id:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx::ProjectHierarchyManagerModalProps",kind:"interface"})
MERGE (tab:Type {id:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx::HierarchyTab",kind:"union"})
MERGE (modal:Symbol {id:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx::ProjectHierarchyManagerModal",kind:"component"})
MERGE (reactDom:ExternalService {name:"react-dom"})
MERGE (react:ExternalService {name:"react"})
MERGE (lucide:ExternalService {name:"lucide-react"})
MERGE (toast:ExternalService {name:"react-hot-toast"})
MERGE (store:File {path:"frontend/src/lib/store.ts"})
MERGE (navStore:File {path:"frontend/src/lib/nav/navStore.ts"})
MERGE (runApi:File {path:"frontend/src/lib/run/runDirectoryApi.ts"})
MERGE (ids:File {path:"frontend/src/types/ids.ts"})
MERGE (self)-[:DEFINES]->(props)
MERGE (self)-[:DEFINES]->(tab)
MERGE (self)-[:DEFINES]->(modal)
MERGE (modal)-[:USES_TYPE]->(props)
MERGE (self)-[:IMPORTS]->(reactDom)
MERGE (self)-[:IMPORTS]->(react)
MERGE (self)-[:IMPORTS]->(lucide)
MERGE (self)-[:IMPORTS]->(toast)
MERGE (self)-[:IMPORTS]->(store)
MERGE (self)-[:IMPORTS]->(navStore)
MERGE (self)-[:IMPORTS]->(runApi)
MERGE (self)-[:IMPORTS]->(ids)
@endcypher
*/

"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FolderKanban, GitBranch, Layers, Monitor, Settings2, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import type { RunDirectoryApiClient } from "@/lib/run/runDirectoryApi";
import type { Project } from "@/types/ids";

export type HierarchyTab = "project" | "lane" | "worktree" | "branch";

interface ProjectHierarchyManagerModalProps {
  open: boolean;
  onClose: () => void;
  client: RunDirectoryApiClient | null;
  realMode?: boolean;
  initialTab?: HierarchyTab;
  onMutated?: () => void;
}

const TABS: { id: HierarchyTab; label: string; icon: typeof FolderKanban }[] = [
  { id: "project", label: "Project", icon: FolderKanban },
  { id: "lane", label: "Lane", icon: Layers },
  { id: "worktree", label: "Worktree", icon: Monitor },
  { id: "branch", label: "Branch", icon: GitBranch },
];

export function ProjectHierarchyManagerModal({
  open,
  onClose,
  client,
  realMode = false,
  initialTab = "project",
  onMutated,
}: ProjectHierarchyManagerModalProps) {
  const [tab, setTab] = useState<HierarchyTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);

  const projects = useStore((s) => s.projects);
  const lanes = useStore((s) => s.lanes);
  const worktrees = useStore((s) => s.worktrees);
  const addProject = useStore((s) => s.addProject);
  const updateProject = useStore((s) => s.updateProject);
  const addLane = useStore((s) => s.addLane);
  const updateLane = useStore((s) => s.updateLane);
  const createWorktree = useStore((s) => s.createWorktree);
  const updateWorktreeBranch = useStore((s) => s.updateWorktreeBranch);

  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const selectedLaneId = useNavStore((s) => s.selectedLaneId);
  const selectedWorktreeId = useNavStore((s) => s.selectedWorktreeId);
  const selectedBranch = useNavStore((s) => s.selectedBranch);
  const setSelectedProjectId = useNavStore((s) => s.setSelectedProjectId);
  const setLaneContext = useNavStore((s) => s.setLaneContext);

  const activeProjectId = selectedProjectId || projects[0]?.id || "";
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const projectLanes = lanes.filter((l) => l.project_id === activeProjectId);
  const activeLaneId = selectedLaneId || projectLanes[0]?.id || "";
  const activeLane = lanes.find((l) => l.id === activeLaneId);
  const projectWorktrees = worktrees.filter((w) => w.project_id === activeProjectId);
  const activeWorktreeId = selectedWorktreeId || projectWorktrees[0]?.id || "";
  const activeWorktree = worktrees.find((w) => w.id === activeWorktreeId);

  // Project form
  const [projName, setProjName] = useState("");
  const [projKey, setProjKey] = useState("");
  const [projVis, setProjVis] = useState<Project["visibility"]>("private");
  const [editProjName, setEditProjName] = useState("");
  const [editProjKey, setEditProjKey] = useState("");
  const [editProjVis, setEditProjVis] = useState<Project["visibility"]>("private");

  // Lane form
  const [laneName, setLaneName] = useState("");
  const [laneDefaultBranch, setLaneDefaultBranch] = useState("main");
  const [laneRemoteUrl, setLaneRemoteUrl] = useState("");
  const [editLaneName, setEditLaneName] = useState("");
  const [editLaneRemote, setEditLaneRemote] = useState("");

  // Worktree form
  const [wtName, setWtName] = useState("");
  const [wtBranch, setWtBranch] = useState("");
  const [wtBaseBranch, setWtBaseBranch] = useState("main");
  const [wtHostPath, setWtHostPath] = useState("");

  // Branch form (GitGit / star-git-core)
  const [branchName, setBranchName] = useState("");
  const [branchBase, setBranchBase] = useState(activeWorktree?.branch || "main");
  const [branchCheckout, setBranchCheckout] = useState(true);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError(null);
  }, [open, initialTab]);

  useEffect(() => {
    if (activeProject) {
      setEditProjName(activeProject.name);
      setEditProjKey(activeProject.key);
      setEditProjVis(activeProject.visibility);
    }
  }, [activeProject]);

  useEffect(() => {
    if (activeLane) {
      setEditLaneName(activeLane.name);
      setEditLaneRemote(activeLane.git_remote_url ?? "");
    }
  }, [activeLane]);

  useEffect(() => {
    if (activeWorktree?.branch) {
      setBranchBase(activeWorktree.branch);
    }
  }, [activeWorktree?.branch]);

  if (!open || !portalRoot) return null;

  const newKey = (prefix: string) =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    const name = projName.trim();
    if (!name) return setError("Project 名称不能为空");
    setError(null);
    if (client) {
      setError("服务端模式暂不支持从前端直接新建 Project（需由组织管理员/宿主服务创建）。");
      return;
    }
    const created = addProject({ name, key: projKey.trim() || undefined, visibility: projVis });
    setSelectedProjectId(created.id);
    setProjName("");
    setProjKey("");
    toast.success(`已创建 Project: ${created.name}`);
    onMutated?.();
  }

  function handleSaveProjectSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    if (client) {
      setError("服务端模式请在组织设置中修改 Project 配置。");
      return;
    }
    if (!editProjName.trim()) return setError("Project 名称不能为空");
    updateProject(activeProject.id, {
      name: editProjName,
      key: editProjKey,
      visibility: editProjVis,
    });
    setError(null);
    toast.success("Project 设置已更新");
    onMutated?.();
  }

  async function handleCreateLane(e: React.FormEvent) {
    e.preventDefault();
    const name = laneName.trim();
    if (!activeProjectId) return setError("请先选择或创建 Project");
    if (!name) return setError("Lane 名称不能为空");
    setError(null);
    setBusy(true);
    try {
      if (client) {
        const correlationId = globalThis.crypto.randomUUID();
        const created = await client.createLane(
          activeProjectId,
          name,
          newKey("lane"),
          correlationId,
        );
        setLaneContext(created.lane_id, "", "");
        toast.success(`已创建服务端 Lane: ${created.name}`);
      } else {
        const created = addLane({
          project_id: activeProjectId,
          name,
          default_branch: laneDefaultBranch.trim() || undefined,
          git_remote_url: laneRemoteUrl.trim() || undefined,
        });
        setLaneContext(created.id, "", "");
        toast.success(`已创建 Lane: ${created.name}`);
      }
      setLaneName("");
      setLaneRemoteUrl("");
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function handleSaveLaneSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLane) return;
    if (client) {
      setError("服务端模式请使用 Lane 详情页编辑服务端元数据。");
      return;
    }
    if (!editLaneName.trim()) return setError("Lane 名称不能为空");
    updateLane(activeLane.id, {
      name: editLaneName,
      git_remote_url: editLaneRemote,
    });
    setError(null);
    toast.success("Lane 设置已更新");
    onMutated?.();
  }

  function handleCreateWorktree(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProjectId) return setError("请先选择 Project");
    const name = wtName.trim();
    const branch = wtBranch.trim();
    if (!name || !branch) return setError("Worktree 名称和 Branch 均为必填");
    setError(null);
    if (client) {
      setError("服务端模式下请通过 Run 生命周期或 Worktree 详情页挂载本地 Worktree。");
      return;
    }
    const id = createWorktree({
      project_id: activeProjectId,
      lane_id: activeLaneId || undefined,
      name,
      branch,
      base_branch: wtBaseBranch.trim() || "main",
      host_path: wtHostPath.trim() || undefined,
    });
    setLaneContext(activeLaneId, id, branch);
    setWtName("");
    setWtBranch("");
    setWtHostPath("");
    toast.success(`已创建 Worktree: ${name}`);
    onMutated?.();
  }

  async function handleCreateBranch(e: React.FormEvent) {
    e.preventDefault();
    const targetWtId = activeWorktreeId;
    const branch = branchName.trim();
    if (!targetWtId) return setError("请先选择 Worktree");
    if (!branch) return setError("Branch 名称不能为空");
    setError(null);
    setBusy(true);
    try {
      if (client) {
        const res = await client.createWorktreeBranch(
          targetWtId,
          branch,
          branchBase.trim() || undefined,
          branchCheckout,
        );
        if (res.checked_out) {
          updateWorktreeBranch(targetWtId, res.branch, branchBase.trim() || undefined);
          setLaneContext(activeLaneId, targetWtId, res.branch);
        }
        toast.success(`已创建分支: ${res.branch}`);
      } else {
        updateWorktreeBranch(targetWtId, branch, branchBase.trim() || undefined);
        if (branchCheckout) {
          setLaneContext(activeLaneId, targetWtId, branch);
        }
        toast.success(`已切换/新建本地分支记录: ${branch}`);
      }
      setBranchName("");
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Project · Lane · Worktree · Branch 管理与设置"
      data-testid="project-hierarchy-manager-modal"
      className={`${portalRoot.inAppMain ? "absolute" : "fixed"} inset-0 z-50 overflow-hidden bg-black/50 backdrop-blur-sm`}
      onClick={onClose}
    >
      <div
        className="divinity-3d-frame h-full min-h-0 w-full max-w-none flex flex-col bg-bg-card border-2 border-[var(--cel-ink)] rounded-xl shadow-soft overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line bg-bg-soft/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings2 size={15} className="text-[var(--cel-gold,#ffc400)]" />
            <h2 className="text-sm font-black text-ink">
              Project 导航 · 新建与设置
            </h2>
            <span className="ui-3d-tree-tag text-[var(--cel-gold,#ffc400)]">
              {client ? "服务端已连接" : realMode ? "未连接宿主" : "本地工作区"}
            </span>
          </div>
          <button
            type="button"
            data-testid="hierarchy-manager-close"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1 text-ink-mute hover:bg-bg-soft hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex border-b border-line bg-bg-soft/30 px-3 pt-2 gap-1">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`hierarchy-tab-${id}`}
                onClick={() => { setTab(id); setError(null); }}
                className={`flex items-center gap-1.5 rounded-t px-3 py-1.5 text-xs font-bold border-b-2 transition-colors ${
                  active
                    ? "border-[var(--cel-gold,#ffc400)] text-ink bg-bg-card"
                    : "border-transparent text-ink-mute hover:text-ink"
                }`}
              >
                <Icon size={12} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="min-h-0 p-6 space-y-4 flex-1 overflow-y-auto">
          {realMode && !client ? (
            <div data-testid="hierarchy-manager-unavailable" role="status" className="rounded border border-warn/40 bg-warn/10 p-3 text-xs text-warn">
              当前处于真实模式且宿主目录会话未连接，无法新建或修改本地演示目录。请先完成宿主授权连接。
            </div>
          ) : (
            <>
          {error && (
            <div data-testid="hierarchy-manager-error" role="alert" className="rounded border border-err/40 bg-err/10 px-3 py-2 text-xs text-err">
              {error}
            </div>
          )}

          {tab === "project" && (
            <div className="space-y-4">
              <form onSubmit={handleCreateProject} className="space-y-2.5 rounded border border-line bg-bg-soft/40 p-3">
                <h3 className="text-xs font-bold text-ink">新建 Project</h3>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    data-testid="hierarchy-project-name"
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                    placeholder="Project 名称"
                    className="col-span-2 rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                  />
                  <input
                    data-testid="hierarchy-project-key"
                    value={projKey}
                    onChange={(e) => setProjKey(e.target.value)}
                    placeholder="KEY (可选)"
                    className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent uppercase"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={projVis}
                    onChange={(e) => setProjVis(e.target.value as Project["visibility"])}
                    className="rounded border border-line bg-bg-card px-2 py-1 text-xs text-ink"
                  >
                    <option value="private">Private</option>
                    <option value="team">Team</option>
                    <option value="public">Public</option>
                  </select>
                  <button type="submit" data-testid="hierarchy-project-create-btn" className="btn-primary cel-btn-3d px-3 py-1 text-xs font-bold">
                    创建 Project
                  </button>
                </div>
              </form>

              {activeProject && (
                <form onSubmit={handleSaveProjectSettings} className="space-y-2.5 rounded border border-line p-3">
                  <h3 className="text-xs font-bold text-ink">设置当前 Project ({activeProject.key})</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={editProjName}
                      onChange={(e) => setEditProjName(e.target.value)}
                      className="col-span-2 rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      value={editProjKey}
                      onChange={(e) => setEditProjKey(e.target.value)}
                      className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink uppercase"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <select
                      value={editProjVis}
                      onChange={(e) => setEditProjVis(e.target.value as Project["visibility"])}
                      className="rounded border border-line bg-bg-card px-2 py-1 text-xs text-ink"
                    >
                      <option value="private">Private</option>
                      <option value="team">Team</option>
                      <option value="public">Public</option>
                    </select>
                    <button type="submit" className="rounded border border-line px-3 py-1 text-xs font-semibold hover:bg-bg-soft">
                      保存设置
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === "lane" && (
            <div className="space-y-4">
              <form onSubmit={handleCreateLane} className="space-y-2.5 rounded border border-line bg-bg-soft/40 p-3">
                <h3 className="text-xs font-bold text-ink">
                  新建 Lane {activeProject ? `(${activeProject.name})` : ""}
                </h3>
                <input
                  data-testid="hierarchy-lane-name"
                  value={laneName}
                  onChange={(e) => setLaneName(e.target.value)}
                  placeholder="Lane 名称 (如: release-v2)"
                  className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                {!client && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={laneDefaultBranch}
                      onChange={(e) => setLaneDefaultBranch(e.target.value)}
                      placeholder="默认分支 (main)"
                      className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      value={laneRemoteUrl}
                      onChange={(e) => setLaneRemoteUrl(e.target.value)}
                      placeholder="远端仓库 URL (可选)"
                      className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                    />
                  </div>
                )}
                <div className="flex justify-end">
                  <button type="submit" disabled={busy} data-testid="hierarchy-lane-create-btn" className="btn-primary cel-btn-3d px-3 py-1 text-xs font-bold">
                    {busy ? "创建中..." : "创建 Lane"}
                  </button>
                </div>
              </form>

              {activeLane && (
                <form onSubmit={handleSaveLaneSettings} className="space-y-2.5 rounded border border-line p-3">
                  <h3 className="text-xs font-bold text-ink">设置当前 Lane</h3>
                  <input
                    value={editLaneName}
                    onChange={(e) => setEditLaneName(e.target.value)}
                    className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    value={editLaneRemote}
                    onChange={(e) => setEditLaneRemote(e.target.value)}
                    placeholder="远端仓库 URL (可选)"
                    className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                  />
                  <div className="flex justify-end">
                    <button type="submit" className="rounded border border-line px-3 py-1 text-xs font-semibold hover:bg-bg-soft">
                      保存 Lane 设置
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === "worktree" && (
            <form onSubmit={handleCreateWorktree} className="space-y-2.5 rounded border border-line bg-bg-soft/40 p-3">
              <h3 className="text-xs font-bold text-ink">新建 Worktree</h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  data-testid="hierarchy-worktree-name"
                  value={wtName}
                  onChange={(e) => setWtName(e.target.value)}
                  placeholder="Worktree 名称 (如: wt-feat)"
                  className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                />
                <input
                  data-testid="hierarchy-worktree-branch"
                  value={wtBranch}
                  onChange={(e) => setWtBranch(e.target.value)}
                  placeholder="初始 Branch (如: feat/nav)"
                  className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={wtBaseBranch}
                  onChange={(e) => setWtBaseBranch(e.target.value)}
                  placeholder="基准分支 (main)"
                  className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                />
                <input
                  value={wtHostPath}
                  onChange={(e) => setWtHostPath(e.target.value)}
                  placeholder="本地目录路径 (可选)"
                  className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" data-testid="hierarchy-worktree-create-btn" className="btn-primary cel-btn-3d px-3 py-1 text-xs font-bold">
                  创建 Worktree
                </button>
              </div>
            </form>
          )}

          {tab === "branch" && (
            <form onSubmit={handleCreateBranch} className="space-y-2.5 rounded border border-line bg-bg-soft/40 p-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-ink">新建 / 切换 Branch</h3>
                <span className="text-[10px] text-ink-mute font-mono">
                  Worktree: {activeWorktree?.name ?? (activeWorktreeId || "未选择")}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  data-testid="hierarchy-branch-name"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="新分支名 (如: feat/gitgit-sync)"
                  className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                />
                <input
                  data-testid="hierarchy-branch-base"
                  value={branchBase}
                  onChange={(e) => setBranchBase(e.target.value)}
                  placeholder="基于分支 (默认当前分支)"
                  className="rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={branchCheckout}
                    onChange={(e) => setBranchCheckout(e.target.checked)}
                  />
                  <span>创建后立即检出并设为当前 Branch</span>
                </label>
                <button type="submit" disabled={busy} data-testid="hierarchy-branch-create-btn" className="btn-primary cel-btn-3d px-3 py-1 text-xs font-bold">
                  {busy ? "执行中..." : "创建 Branch"}
                </button>
              </div>
              {selectedBranch && (
                <p className="text-[10px] text-ink-mute">
                  当前激活分支: <span className="font-mono text-ink">{selectedBranch}</span>
                </p>
              )}
            </form>
          )}
            </>
          )}
        </div>
      </div>
    </div>,
    portalRoot.target,
  );
}
