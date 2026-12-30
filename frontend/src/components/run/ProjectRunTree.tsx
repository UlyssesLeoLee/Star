/*
@cypher schema=1 source_sha256=83c7919a8f056fd9f69c598875d5ed450e1e990e4dff8d98cadae6b3b570b601
MERGE (self:File {path:"frontend/src/components/run/ProjectRunTree.tsx"})
MERGE (tree:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::ProjectRunTree",kind:"component"})
MERGE (live:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::AuthenticatedProjectRunTree",kind:"component"})
MERGE (row:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::DirectoryRow",kind:"component"})
MERGE (label:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::nodeScopeLabel",kind:"function"})
MERGE (worktreeStatus:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::worktreeStatusLabel",kind:"function"})
MERGE (stateLabel:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::stateLabel",kind:"function"})
MERGE (i18n:File {path:"frontend/src/lib/i18n/index.ts"})
MERGE (dictionary:Type {id:"frontend/src/lib/i18n/dictionary.ts::Dictionary",kind:"interface"})
MERGE (worktreeType:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::RunWorktree",kind:"interface"})
MERGE (runHref:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::canonicalRunHref",kind:"function"})
MERGE (navStore:Symbol {id:"frontend/src/lib/nav/navStore.ts::useNavStore",kind:"hook"})
MERGE (pathHook:ExternalService {name:"next/navigation usePathname"})
MERGE (portal:ExternalService {name:"react-dom createPortal"})
MERGE (foldState:Type {id:"frontend/src/lib/nav/navStore.ts::SidebarFoldState",kind:"type"})
MERGE (guardedLink:Symbol {id:"frontend/src/components/navigation/GuardedLink.tsx::GuardedLink",kind:"component"})
MERGE (selectProject:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::selectProject",kind:"function"})
MERGE (setSelectedProject:Symbol {id:"frontend/src/lib/nav/navStore.ts::setSelectedProjectId",kind:"action"})
MERGE (setSidebarScope:Symbol {id:"frontend/src/lib/nav/navStore.ts::setSidebarScope",kind:"action"})
MERGE (setLaneContext:Symbol {id:"frontend/src/lib/nav/navStore.ts::setLaneContext",kind:"action"})
MERGE (directoryRows:Type {id:"frontend/src/lib/run/runDirectoryTree.ts::DirectoryTreeRow",kind:"type"})
MERGE (resolveProjectContext:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::resolveAuthenticatedProjectContext",kind:"function"})
MERGE (runDirectorySession:File {path:"frontend/src/lib/run/runDirectorySession.tsx"})
MERGE (clearRunFocus:Symbol {id:"frontend/src/lib/run/runDirectorySession.tsx::clearRunFocus",kind:"function"})
MERGE (self)-[:IMPORTS]->(guardedLink)
MERGE (self)-[:DEFINES]->(tree)
MERGE (self)-[:DEFINES]->(live)
MERGE (self)-[:DEFINES]->(row)
MERGE (row)-[:USES]->(guardedLink)
MERGE (self)-[:DEFINES]->(label)
MERGE (self)-[:DEFINES]->(worktreeStatus)
MERGE (self)-[:DEFINES]->(stateLabel)
MERGE (self)-[:IMPORTS]->(i18n)
MERGE (tree)-[:USES_TYPE]->(dictionary)
MERGE (live)-[:USES_TYPE]->(dictionary)
MERGE (self)-[:IMPORTS]->(navStore)
MERGE (self)-[:IMPORTS]->(directoryRows)
MERGE (self)-[:IMPORTS]->(runDirectorySession)
MERGE (self)-[:IMPORTS]->(pathHook)
MERGE (self)-[:IMPORTS]->(portal)
MERGE (live)-[:CALLS]->(portal)
MERGE (live)-[:USES_TYPE]->(foldState)
MERGE (worktreeStatus)-[:USES_TYPE]->(worktreeType)
MERGE (worktreeStatus)-[:USES_TYPE]->(dictionary)
MERGE (row)-[:USES_TYPE]->(dictionary)
MERGE (live)-[:CALLS]->(row)
MERGE (live)-[:CALLS]->(selectProject)
MERGE (live)-[:CALLS]->(resolveProjectContext)
MERGE (live)-[:CALLS]->(runDirectorySession)
MERGE (live)-[:CALLS]->(navStore)
MERGE (live)-[:CALLS]->(pathHook)
MERGE (row)-[:CALLS]->(label)
MERGE (row)-[:CALLS]->(worktreeStatus)
MERGE (label)-[:CALLS]->(worktreeStatus)
MERGE (worktreeStatus)-[:CALLS]->(stateLabel)
MERGE (row)-[:CALLS]->(runHref)
MERGE (row)-[:CALLS]->(selectProject)
MERGE (selectProject)-[:CALLS]->(setSelectedProject)
MERGE (selectProject)-[:CALLS]->(setSidebarScope)
MERGE (selectProject)-[:CALLS]->(setLaneContext)
MERGE (resolveProjectContext)-[:USES_TYPE]->(directoryRows)
MERGE (row)-[:CALLS]->(clearRunFocus)
// P0-lane: 服务端 Lane 层级 + 演示 badge
MERGE (laneHref:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::canonicalLaneHref",kind:"function"})
MERGE (laneWtHref:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::canonicalLaneWorktreeHref",kind:"function"})
MERGE (copy:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::LANE_DIRECTORY_COPY",kind:"constant"})
MERGE (self)-[:DEFINES]->(copy)
MERGE (row)-[:CALLS]->(laneHref)
MERGE (row)-[:CALLS]->(laneWtHref)
MERGE (measure:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::observeTreeViewport",kind:"function"})
MERGE (self)-[:DEFINES]->(measure)
MERGE (unavailable:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::DirectoryUnavailable",kind:"component"})
MERGE (realMode:File {path:"frontend/src/mocks/real-mode.ts"})
MERGE (self)-[:DEFINES]->(unavailable)
MERGE (self)-[:IMPORTS]->(realMode)
MERGE (tree)-[:CALLS]->(unavailable)
@endcypher
*/

/* CYPHER STRUCTURE MANIFEST
CREATE (f:File {name:"frontend/src/components/run/ProjectRunTree.tsx",type:"file",language:"tsx"}),
 (tree:Function {name:"ProjectRunTree",type:"function"}),(live:Function {name:"AuthenticatedProjectRunTree",type:"function"}),
 (row:Function {name:"DirectoryRow",type:"function"}),(label:Function {name:"nodeScopeLabel",type:"function"}),
 (worktreeStatus:Function {name:"worktreeStatusLabel",type:"function"}),(stateLabel:Function {name:"stateLabel",type:"function"}),
 (key:Function {name:"moveTreeFocus",type:"function"}),(start:Function {name:"mountDirectoryTree",type:"function"}),(clamp:Function {name:"clampTreeViewport",type:"function"}),
 (model:Class {name:"RunDirectoryTree",type:"class"}),(session:Function {name:"useRunDirectory",type:"function"}),
 (href:Function {name:"canonicalRunWorktreeHref",type:"function"}),(runHref:Function {name:"canonicalRunHref",type:"function"}),
(project:Function {name:"selectProject",type:"function"}),(resolve:Function {name:"resolveAuthenticatedProjectContext",type:"function"}),
(navStore:Function {name:"useNavStore",type:"function"}),(pathname:Function {name:"usePathname",type:"function"}),
(setProject:Function {name:"setSelectedProjectId",type:"function"}),(setScope:Function {name:"setSidebarScope",type:"function"}),
 (height:Variable {name:"ROW_HEIGHT",type:"variable"}),(viewport:Variable {name:"VIEWPORT_HEIGHT",type:"variable"}),(overscan:Variable {name:"OVERSCAN",type:"variable"}),
 (store:Function {name:"useSyncExternalStore",type:"function"}),(memo:Function {name:"useMemo",type:"function"}),
 (effect:Function {name:"useEffect",type:"function"}),(state:Function {name:"useState",type:"function"}),(ref:Function {name:"useRef",type:"function"}),
 (f)-[:CONTAINS]->(tree),(f)-[:CONTAINS]->(live),(f)-[:CONTAINS]->(row),(f)-[:CONTAINS]->(resolve),(f)-[:CONTAINS]->(label),(f)-[:CONTAINS]->(height),(f)-[:CONTAINS]->(viewport),
 (live)-[:CONTAINS]->(key),(live)-[:CONTAINS]->(start),(live)-[:CONTAINS]->(clamp),(f)-[:CONTAINS]->(overscan),(tree)-[:CALLS]->(session),(tree)-[:CALLS]->(live),
 (live)-[:CALLS]->(session),(live)-[:CALLS]->(model),(live)-[:CALLS]->(store),(live)-[:CALLS]->(memo),(live)-[:CALLS]->(effect),
 (live)-[:CALLS]->(state),(live)-[:CALLS]->(ref),(live)-[:CALLS]->(row),(row)-[:CALLS]->(label),(row)-[:CALLS]->(worktreeStatus),(row)-[:CALLS]->(href),
 (live)-[:CALLS]->(project),(live)-[:CALLS]->(resolve),(live)-[:CALLS]->(navStore),(live)-[:CALLS]->(pathname),(row)-[:CALLS]->(project),
 (project)-[:CALLS]->(setProject),(project)-[:CALLS]->(setScope),
 (label)-[:CALLS]->(worktreeStatus),(worktreeStatus)-[:CALLS]->(stateLabel),
 (live)-[:USES]->(overscan),(live)-[:USES]->(height),(live)-[:USES]->(viewport),(row)-[:USES]->(height),(key)-[:USES]->(height),(key)-[:USES]->(viewport),(clamp)-[:USES]->(height),(clamp)-[:USES]->(viewport);
*/

"use client";

import { GuardedLink as Link } from "@/components/navigation/GuardedLink";
import { usePathname } from "next/navigation";
import { CheckSquare, ChevronDown, ChevronRight, FolderKanban, GitBranch, Layers, Monitor, Plus, RefreshCw } from "lucide-react";
import { TaskStatusLamp } from "@/components/board/TaskStatusLamp";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { canonicalRunHref, canonicalRunWorktreeHref, canonicalLaneHref, canonicalLaneWorktreeHref, type RunDirectoryApiClient } from "@/lib/run/runDirectoryApi";
import { useNavStore } from "@/lib/nav/navStore";
import { useRunDirectory } from "@/lib/run/runDirectorySession";
import { useFallbackRunDirectory } from "@/lib/run/useFallbackRunDirectory";
import { directoryErrorMessage, RunDirectoryTree, type DirectoryNode, type DirectoryTreeRow } from "@/lib/run/runDirectoryTree";
import { useTranslation, type Dictionary, type Language } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { isRealMode } from "@/mocks/real-mode";
import type { WorkItem, WorkItemStatus, Worktree } from "@/types/ids";
import { ProjectHierarchyManagerModal } from "./ProjectHierarchyManagerModal";

const ROW_HEIGHT = 36;
const VIEWPORT_HEIGHT = 288;
const OVERSCAN = 3;

// =====================================================================
// P0-lane 局部三语文案 (共享 dictionary 不碰; 新增 i18n key 清单见报告父代理待办)
// =====================================================================
const LANE_DIRECTORY_COPY = {
  en: {
    demoBadge: "Demo directory",
    demoBadgeTitle: "Demo data injected for the web fallback; real mode never mixes this data",
    newLane: "New Lane",
    newLaneTitle: "Create Lane",
    laneName: "Lane name",
    laneNamePlaceholder: "e.g. core-runtime",
    laneHostIndependentHint: "No remote repository or branch is required to create a Lane.",
    invalidLaneName: "Lane name must be 1-128 characters.",
    creatingLane: "Creating…",
    createLaneButton: "Create",
    laneChildren: "Worktrees in this Lane",
    selectLane: "Select Lane",
    laneUnboundRemote: "no remote bound",
    laneRunUnbound: "no Run bound (honest)",
    laneBindingVersion: "Lane binding v{version}",
    checkoutStatusUnavailable: "local checkout status not provided by server",
    demoCheckoutStatus: "demo checkout",
  },
  "zh-CN": {
    demoBadge: "演示目录",
    demoBadgeTitle: "网页版降级注入的演示数据; 真实模式绝不混入",
    newLane: "新建 Lane",
    newLaneTitle: "创建 Lane",
    laneName: "Lane 名称",
    laneNamePlaceholder: "如 core-runtime",
    laneHostIndependentHint: "无需远端仓库或分支关联即可创建 Lane。",
    invalidLaneName: "Lane 名称为 1-128 字符。",
    creatingLane: "创建中…",
    createLaneButton: "创建",
    laneChildren: "该 Lane 下的 Worktree",
    selectLane: "选择 Lane",
    laneUnboundRemote: "未绑定远端",
    laneRunUnbound: "未挂 Run (诚实标注)",
    laneBindingVersion: "Lane 绑定 v{version}",
    checkoutStatusUnavailable: "本地 checkout 状态: 服务端未提供",
    demoCheckoutStatus: "演示 checkout",
  },
  ja: {
    demoBadge: "デモディレクトリ",
    demoBadgeTitle: "Web 版フォールバック注入のデモデータ; リアルモードでは混入しない",
    newLane: "新規 Lane",
    newLaneTitle: "Lane を作成",
    laneName: "Lane 名",
    laneNamePlaceholder: "例: core-runtime",
    laneHostIndependentHint: "リモートリポジトリやブランチなしで Lane を作成できます。",
    invalidLaneName: "Lane 名は 1-128 文字です。",
    creatingLane: "作成中…",
    createLaneButton: "作成",
    laneChildren: "この Lane の Worktree",
    selectLane: "Lane を選択",
    laneUnboundRemote: "リモート未バインド",
    laneRunUnbound: "Run 未バインド (正直な表記)",
    laneBindingVersion: "Lane バインド v{version}",
    checkoutStatusUnavailable: "ローカル checkout 状態: サーバー未提供",
    demoCheckoutStatus: "デモ checkout",
  },
} as const;
type LaneCopy = (typeof LANE_DIRECTORY_COPY)[Language];

function resolveAuthenticatedProjectContext(
  rows: readonly DirectoryTreeRow[],
  projectId: string,
  selectedLaneId: string,
  selectedWorktreeId: string,
  selectedBranch: string,
) {
  const nodes = rows.flatMap((row) => row.kind === "node" ? [row.node] : []);
  const project = nodes.find((node) => node.kind === "project" && node.entity.project_id === projectId);
  const lane = project && nodes.find((node) => node.kind === "lane" && node.parentKey === project.key &&
    node.entity.project_id === projectId && node.entity.lane_id === selectedLaneId);
  if (!lane || lane.kind !== "lane") return { laneId: "", worktreeId: "", branch: "" };

  const worktree = selectedWorktreeId && nodes.find((node) => node.kind === "laneWorktree" &&
    node.parentKey === lane.key && node.entity.project_id === projectId && node.entity.lane_id === lane.entity.lane_id &&
    node.entity.worktree_id === selectedWorktreeId);
  if (!worktree || worktree.kind !== "laneWorktree") {
    return { laneId: lane.entity.lane_id, worktreeId: "", branch: "" };
  }

  const branch = selectedBranch && nodes.some((node) => node.kind === "branch" &&
    node.parentKey === worktree.key && node.entity.name === selectedBranch)
    ? selectedBranch
    : "";
  return { laneId: lane.entity.lane_id, worktreeId: worktree.entity.worktree_id, branch };
}

export function ProjectRunTree({ collapsed }: { collapsed: boolean }) {
  const session = useRunDirectory();
  const { t } = useTranslation();
  const [managerOpen, setManagerOpen] = useState(false);
  if (collapsed) return <div className="flex justify-center py-2" title={t.sidebar.openProjectDirectory}><FolderKanban size={20} aria-label={t.sidebar.projectNavigation} /></div>;
  return <section aria-label={t.sidebar.projectDirectory} data-testid="project-run-directory" className="flex min-h-0 flex-1 flex-col">
    <button
      type="button"
      data-testid="project-nav-header-btn"
      onClick={() => setManagerOpen(true)}
      title="新建 / 设置 Project · Lane · Worktree · Branch"
      aria-label={`${t.sidebar.projectNavigation} · 新建 / 设置 Project · Lane · Worktree · Branch`}
      className="divinity-3d-frame cel-btn-3d group mx-1.5 mt-0.5 mb-2 block w-[calc(100%-0.75rem)] cursor-pointer p-2 text-left transition-all hover:!border-[var(--cel-gold,#ffc400)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-left text-xs font-black tracking-wide text-ink transition-colors group-hover:text-[var(--cel-gold,#ffc400)]">
          {t.sidebar.projectNavigation}
        </span>
        <span
          data-testid="project-nav-manage-btn"
          className="ui-3d-tree-tag shrink-0 text-[var(--cel-gold,#ffc400)] transition-all group-hover:brightness-110"
        >
          P▸L▸W▸B
        </span>
      </div>
      <p className="mt-1 text-[10px] text-ink-mute">{t.runDirectory.hierarchyHint}</p>
    </button>
    <ProjectHierarchyManagerModal
      open={managerOpen}
      onClose={() => setManagerOpen(false)}
      client={session.status === "ready" ? session.client : null}
      realMode={isRealMode()}
    />
    {session.status === "ready" && session.client ? <AuthenticatedProjectRunTree client={session.client} /> :
      session.status === "blocked" || isRealMode() ? (
        <DirectoryUnavailable
          testId={session.status === "blocked" ? "project-run-directory-blocked" : "project-run-directory-unavailable"}
          title={t.runDirectory.directoryUnavailableTitle}
          description={t.runDirectory.directoryUnavailableDescription}
          detail={session.message}
        />
      ) : <FallbackProjectRunTree />}
  </section>;
}

/// 授权失效 (401/blocked) 或真实模式下无宿主会话: 只显示"不可用"，
/// 不回读本地 store / seed —— 旧目录不能冒充当前授权事实。
function DirectoryUnavailable({ testId, title, description, detail }: {
  testId: string; title: string; description: string; detail?: string;
}) {
  return (
    <div data-testid={testId} role="status" className="mt-2 px-2 py-2">
      <p className="text-xs font-bold text-ink">{title}</p>
      <p className="mt-1 text-[10px] text-ink-mute">{description}</p>
      {detail ? <p className="mt-1 text-[10px] text-ink-mute">{detail}</p> : null}
    </div>
  );
}

function tasksForBranch(
  workItems: readonly WorkItem[],
  projectId: string,
  worktreeId: string,
  branchName: string,
  includeUnassignedProjectTasks: boolean,
): WorkItem[] {
  return workItems.filter((wi) => {
    if (projectId && wi.project_id !== projectId) return false;
    if (worktreeId && wi.worktree_id === worktreeId) return true;
    if (branchName && wi.branch_name === branchName) return true;
    if (includeUnassignedProjectTasks && !wi.worktree_id && !wi.branch_name) return true;
    return false;
  });
}

function BranchTaskList({
  tasks,
  branchKey,
  pathname,
  onSelectTask,
}: {
  tasks: readonly WorkItem[];
  branchKey: string;
  pathname: string;
  onSelectTask: () => void;
}) {
  return (
    <ul
      className="ui-3d-tree-spine mt-1 space-y-0.5"
      data-testid={`project-run-branch-tasks-${branchKey}`}
    >
      {tasks.length === 0 ? (
        <li
          className="ui-3d-tree-branch-tick px-2 py-0.5 text-[10px] text-ink-mute"
          data-testid={`project-run-branch-tasks-empty-${branchKey}`}
        >
          暂无任务卡
        </li>
      ) : (
        tasks.map((wi) => {
          const href = `/work-item/${encodeURIComponent(wi.id)}`;
          const active = pathname === href;
          return (
            <li key={wi.id} className="ui-3d-tree-branch-tick">
              <Link
                role="treeitem"
                aria-level={5}
                aria-selected={active}
                href={href}
                prefetch={false}
                data-testid={`project-run-task-${wi.id}`}
                onNavigate={onSelectTask}
                title={`${wi.key} · ${wi.title} (${wi.status})`}
                className={`ui-3d-nav-tree-row flex min-w-0 items-center gap-1.5 px-1.5 py-1 text-left ${
                  active ? "font-bold text-accent" : "text-ink-dim hover:text-ink"
                }`}
              >
                <TaskStatusLamp status={wi.status} workItemId={wi.id} size="xs" />
                <CheckSquare size={10} className="shrink-0 text-ink-mute" />
                <span className="shrink-0 font-mono text-[9px] text-accent">{wi.key}</span>
                <span className="min-w-0 flex-1 truncate text-[10px]">{wi.title}</span>
              </Link>
            </li>
          );
        })
      )}
    </ul>
  );
}

// =====================================================================
// FallbackProjectRunTree — 宿主会话未装配时的可达降级目录
// (per 2026-11-14 用户发令 "确保导航可达": web 版无宿主时不再显示
//  "暂不可用"死块, 而是用 seed 数据渲染可点击的
//  Project → LANE → Worktree → Branch 层级, 全部可达 /worktree)
// =====================================================================
function FallbackProjectRunTree() {
  const { t, language } = useTranslation();
  const copy = LANE_DIRECTORY_COPY[language];
  // 网页版降级目录引导: store 为空时从独立演示模块注入层级
  // (per 2026-11-19: Project 导航必须渲染树形结构, 不能只剩提示文字;
  //  per P0-lane 2026-11-20: 演示数据独立存放并明确「演示目录」badge 标注)
  useFallbackRunDirectory();
  const projects = useStore((s) => s.projects);
  const worktrees = useStore((s) => s.worktrees);
  const workItems = useStore((s) => s.workItems);
  const pathname = usePathname() ?? "/";
  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const setSelectedProjectId = useNavStore((s) => s.setSelectedProjectId);
  const setSidebarScope = useNavStore((s) => s.setSidebarScope);
  const selectedLaneId = useNavStore((s) => s.selectedLaneId);
  const selectedWorktreeId = useNavStore((s) => s.selectedWorktreeId);
  const selectedBranch = useNavStore((s) => s.selectedBranch);
  const setLaneContext = useNavStore((s) => s.setLaneContext);
  const lanes = useStore((s) => s.lanes);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [expandedWorktrees, setExpandedWorktrees] = useState<Record<string, boolean>>({});
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});

  const byProject = useMemo(() => {
    const map = new Map<string, Worktree[]>();
    for (const w of worktrees) {
      const list = map.get(w.project_id) ?? [];
      list.push(w);
      map.set(w.project_id, list);
    }
    return map;
  }, [worktrees]);

  function selectProject(projectId: string) {
    const projectChanged = selectedProjectId !== projectId;
    const nextContext = projectChanged && (selectedLaneId || selectedWorktreeId || selectedBranch)
      ? (() => {
        const lane = lanes.find((entry) => entry.id === selectedLaneId && entry.project_id === projectId);
        const worktree = worktrees.find((entry) => entry.id === selectedWorktreeId && entry.project_id === projectId &&
          (lane ? entry.lane_id === lane.id : !entry.lane_id));
        return {
          laneId: lane?.id ?? "",
          worktreeId: worktree?.id ?? "",
          branch: worktree?.branch === selectedBranch ? worktree.branch : "",
        };
      })()
      : null;
    setSelectedProjectId(projectId);
    setSidebarScope("project");
    if (nextContext && (nextContext.laneId || nextContext.worktreeId || nextContext.branch)) {
      setLaneContext(nextContext.laneId, nextContext.worktreeId, nextContext.branch);
    }
  }

  /** Lane 点选 (per 2026-11-15: Lane 是管理层级, 可单独选中; Worktree/Branch 随 Lane 清空) */
  function selectLane(laneId: string) {
    setLaneContext(laneId, "", "");
  }
  /** Worktree 点选: Lane + Worktree + Branch 一键进入统一授权上下文 */
  function selectWorktree(laneId: string, worktreeId: string, branch: string) {
    setLaneContext(laneId, worktreeId, branch);
  }
  const toggleProject = (id: string, defaultExpanded: boolean) =>
    setExpandedProjects((prev) => ({ ...prev, [id]: !(prev[id] ?? defaultExpanded) }));
  const toggleWorktree = (id: string, defaultExpanded: boolean) =>
    setExpandedWorktrees((prev) => ({ ...prev, [id]: !(prev[id] ?? defaultExpanded) }));
  const toggleBranch = (key: string, defaultExpanded: boolean) =>
    setExpandedBranches((prev) => ({ ...prev, [key]: !(prev[key] ?? defaultExpanded) }));

  return <div data-testid="project-run-directory-fallback">
    <p role="status" className="px-2 pb-1 text-[10px] text-ink-mute">
      <span data-testid="demo-directory-badge" title={copy.demoBadgeTitle}
        className="mr-1 rounded border border-warn/40 bg-warn/10 px-1 text-[9px] text-warn">{copy.demoBadge}</span>
      {t.runDirectory.fallbackHint}
    </p>
    {projects.length === 0 && (
      <p data-testid="project-run-directory-empty" className="px-2 pb-1 text-[10px] text-warn">
        {t.runDirectory.emptyHint}
      </p>
    )}
    <ul role="tree" aria-label={t.sidebar.projectDirectory} className="min-w-0 space-y-2 px-1 [perspective:800px]">
      {projects.map((project, projectIdx) => {
        const laneWorktrees = byProject.get(project.id) ?? [];
        const selected = selectedProjectId === project.id;
        const expanded = expandedProjects[project.id] ?? (selected || projectIdx === 0);
        return (
          <li key={project.id}>
            <div className="flex items-center gap-1.5 px-0.5">
              <button type="button" aria-expanded={expanded} tabIndex={-1} className="ui-3d-nav-tree-toggle flex h-6 w-6 shrink-0 items-center justify-center"
                onClick={() => toggleProject(project.id, selected || projectIdx === 0)}>
                {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              <Link role="treeitem" aria-level={1} aria-expanded={expanded} aria-selected={selected}
                href={`/worktree?project_id=${encodeURIComponent(project.id)}`} prefetch={false}
                onNavigate={() => selectProject(project.id)}
                className={`ui-3d-nav-tree-row ui-3d-tree-level-project flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left ${selected ? "font-bold" : ""}`}>
                <span className="ui-3d-nav-icon-tile grid size-5 shrink-0 place-items-center"><FolderKanban size={12} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs">{project.name}</span>
                  <span className="block truncate text-[9px] text-ink-mute">Project · {project.key}</span>
                </span>
                <span aria-hidden="true" className="ui-3d-tree-tag shrink-0 bg-[var(--cel-gold,#ffc400)] text-[#05070c]">PRJ</span>
              </Link>
            </div>
            {expanded && (
              <ul className="ui-3d-tree-spine mt-1.5 space-y-1.5">
                {lanes.filter((l) => l.project_id === project.id).map((lane) => {
                  const laneSel = selectedLaneId === lane.id;
                  const laneWts = laneWorktrees.filter((wt) => wt.lane_id === lane.id);
                  return (
                    <li key={lane.id} aria-level={2} className="ui-3d-tree-branch-tick space-y-1">
                      <button
                        type="button"
                        role="treeitem"
                        aria-selected={laneSel}
                        onClick={() => selectLane(lane.id)}
                        data-testid={`project-run-lane-${lane.id}`}
                        className={`ui-3d-nav-tree-row ui-3d-tree-level-lane flex w-full items-center gap-1.5 py-1 pl-1.5 pr-1.5 text-left ${laneSel ? "font-bold" : ""}`}
                      >
                        <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><Layers size={10} /></span>
                        <span className="min-w-0 flex-1 truncate text-[10px]">{lane.name}</span>
                        {!lane.git_remote_url && (
                          <span title="未绑定远端" className="shrink-0 border border-warn/50 bg-warn/15 px-1 text-[8px] text-warn">未绑定</span>
                        )}
                        <span aria-hidden="true" className="ui-3d-tree-tag shrink-0 text-[var(--cel-gold,#ffc400)]">LANE</span>
                      </button>
                      {laneWts.length > 0 && (
                        <ul className="ui-3d-tree-spine mt-1 space-y-1">
                          {laneWts.map((wt, wtIdx) => {
                            const wtDefault = selectedWorktreeId === wt.id || wtIdx === 0;
                            const wtExpanded = expandedWorktrees[wt.id] ?? wtDefault;
                            const wtSelected = selectedWorktreeId === wt.id;
                            const branchSelected = selectedBranch === wt.branch && wtSelected;
                            return (
                              <li key={wt.id} className="ui-3d-tree-branch-tick space-y-1">
                                <div className="flex items-center gap-1">
                                  <button type="button" aria-expanded={wtExpanded} tabIndex={-1} className="ui-3d-nav-tree-toggle flex h-6 w-6 shrink-0 items-center justify-center"
                                    onClick={() => toggleWorktree(wt.id, wtDefault)}>
                                    {wtExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                  </button>
                                  <Link role="treeitem" aria-level={3} aria-expanded={wtExpanded} aria-selected={wtSelected}
                                    href={`/worktree?project_id=${encodeURIComponent(project.id)}&lane_id=${encodeURIComponent(lane.id)}&worktree_id=${encodeURIComponent(wt.id)}&branch=${encodeURIComponent(wt.branch)}`}
                                    prefetch={false}
                                    onNavigate={() => selectWorktree(lane.id, wt.id, wt.branch)}
                                    className={`ui-3d-nav-tree-row ui-3d-tree-level-worktree flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left ${wtSelected ? "font-bold" : ""}`}>
                                    <span className="ui-3d-nav-icon-tile grid size-5 shrink-0 place-items-center"><Monitor size={11} /></span>
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate text-[11px]">{wt.name}</span>
                                      <span className="block truncate text-[9px] text-ink-mute">{copy.demoCheckoutStatus}: {wt.status}</span>
                                    </span>
                                    <span aria-hidden="true" className="ui-3d-tree-tag shrink-0 text-[#ffe066]">WT</span>
                                  </Link>
                                </div>
                                {wtExpanded && wt.branch && (() => {
                                  const branchKey = `${wt.id}:${wt.branch}`;
                                  const isPrimaryWt = laneWorktrees[0]?.id === wt.id;
                                  const branchTasks = tasksForBranch(
                                    workItems,
                                    project.id,
                                    wt.id,
                                    wt.branch,
                                    isPrimaryWt,
                                  );
                                  const branchDefault = branchTasks.length > 0 || branchSelected;
                                  const branchExpanded = expandedBranches[branchKey] ?? branchDefault;
                                  return (
                                    <ul className="ui-3d-tree-spine mt-1 space-y-1">
                                      <li className="ui-3d-tree-branch-tick space-y-1">
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            aria-expanded={branchExpanded}
                                            aria-label={`${branchExpanded ? "折叠" : "展开"} ${wt.branch} 任务卡`}
                                            data-testid={`project-run-branch-toggle-${wt.id}`}
                                            tabIndex={-1}
                                            className="ui-3d-nav-tree-toggle flex h-5 w-5 shrink-0 items-center justify-center"
                                            onClick={() => toggleBranch(branchKey, branchDefault)}
                                          >
                                            {branchExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                                          </button>
                                          <Link
                                            role="treeitem"
                                            aria-level={4}
                                            aria-expanded={branchExpanded}
                                            aria-selected={branchSelected}
                                            href={`/kanban?lane_id=${encodeURIComponent(lane.id)}&worktree_id=${encodeURIComponent(wt.id)}&branch=${encodeURIComponent(wt.branch)}`}
                                            prefetch={false}
                                            onNavigate={() => selectWorktree(lane.id, wt.id, wt.branch)}
                                            className={`ui-3d-nav-tree-row ui-3d-tree-level-branch flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left ${branchSelected ? "font-bold" : ""}`}
                                          >
                                            <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><GitBranch size={10} /></span>
                                            <span className="min-w-0 flex-1 truncate font-mono text-[10px]">{wt.branch}</span>
                                            {branchTasks.length > 0 && (
                                              <span className="rounded bg-bg-soft px-1 font-mono text-[9px] text-ink-mute">
                                                {branchTasks.length}
                                              </span>
                                            )}
                                            <span aria-hidden="true" className="ui-3d-tree-tag shrink-0 text-[var(--cel-gold,#ffc400)]">REF</span>
                                          </Link>
                                        </div>
                                        {branchExpanded && (
                                          <BranchTaskList
                                            tasks={branchTasks}
                                            branchKey={wt.id}
                                            pathname={pathname}
                                            onSelectTask={() => selectWorktree(lane.id, wt.id, wt.branch)}
                                          />
                                        )}
                                      </li>
                                    </ul>
                                  );
                                })()}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
                {(() => {
                  const uncat = laneWorktrees.filter((wt) => wt.lane_id === undefined);
                  if (uncat.length === 0) return null;
                  return (
                    <li key="uncat" aria-level={2} className="ui-3d-tree-branch-tick space-y-1">
                      <span className="ui-3d-nav-tree-row ui-3d-tree-level-lane flex w-full items-center gap-1.5 py-1 pl-1.5 pr-1.5 text-left text-[10px] text-ink-mute">
                        <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><Layers size={10} /></span>
                        <span className="truncate">{t.runDirectory.fallbackLane}</span>
                        <span className="ml-auto font-mono">{uncat.length}</span>
                      </span>
                      <ul className="ui-3d-tree-spine mt-1 space-y-1">
                        {uncat.map((wt, wtIdx) => {
                          const wtDefault = selectedWorktreeId === wt.id || wtIdx === 0;
                          const wtExpanded = expandedWorktrees[wt.id] ?? wtDefault;
                          const wtSelected = selectedWorktreeId === wt.id;
                          const branchSelected = selectedBranch === wt.branch && wtSelected;
                          return (
                            <li key={wt.id} className="ui-3d-tree-branch-tick space-y-1">
                              <div className="flex items-center gap-1">
                                <button type="button" aria-expanded={wtExpanded} tabIndex={-1} className="ui-3d-nav-tree-toggle flex h-6 w-6 shrink-0 items-center justify-center"
                                  onClick={() => toggleWorktree(wt.id, wtDefault)}>
                                  {wtExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                </button>
                                <Link role="treeitem" aria-level={3} aria-expanded={wtExpanded} aria-selected={wtSelected}
                                  href={`/worktree?project_id=${encodeURIComponent(project.id)}&worktree_id=${encodeURIComponent(wt.id)}&branch=${encodeURIComponent(wt.branch)}`}
                                  prefetch={false}
                                  onNavigate={() => selectWorktree("", wt.id, wt.branch)}
                                  className={`ui-3d-nav-tree-row ui-3d-tree-level-worktree flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left ${wtSelected ? "font-bold" : ""}`}>
                                  <span className="ui-3d-nav-icon-tile grid size-5 shrink-0 place-items-center"><Monitor size={11} /></span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[11px]">{wt.name}</span>
                                    <span className="block truncate text-[9px] text-ink-mute">{copy.demoCheckoutStatus}: {wt.status}</span>
                                  </span>
                                  <span aria-hidden="true" className="ui-3d-tree-tag shrink-0 text-emerald-400">WT</span>
                                </Link>
                              </div>
                              {wtExpanded && wt.branch && (() => {
                                const branchKey = `${wt.id}:${wt.branch}`;
                                const isPrimaryWt = laneWorktrees[0]?.id === wt.id;
                                const branchTasks = tasksForBranch(
                                  workItems,
                                  project.id,
                                  wt.id,
                                  wt.branch,
                                  isPrimaryWt,
                                );
                                const branchDefault = branchTasks.length > 0 || branchSelected;
                                const branchExpanded = expandedBranches[branchKey] ?? branchDefault;
                                return (
                                  <ul className="ui-3d-tree-spine mt-1 space-y-1">
                                    <li className="ui-3d-tree-branch-tick space-y-1">
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          aria-expanded={branchExpanded}
                                          aria-label={`${branchExpanded ? "折叠" : "展开"} ${wt.branch} 任务卡`}
                                          data-testid={`project-run-branch-toggle-${wt.id}`}
                                          tabIndex={-1}
                                          className="ui-3d-nav-tree-toggle flex h-5 w-5 shrink-0 items-center justify-center"
                                          onClick={() => toggleBranch(branchKey, branchDefault)}
                                        >
                                          {branchExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                                        </button>
                                        <Link
                                          role="treeitem"
                                          aria-level={4}
                                          aria-expanded={branchExpanded}
                                          aria-selected={branchSelected}
                                          href={`/kanban?worktree_id=${encodeURIComponent(wt.id)}&branch=${encodeURIComponent(wt.branch)}`}
                                          prefetch={false}
                                          onNavigate={() => selectWorktree("", wt.id, wt.branch)}
                                          className={`ui-3d-nav-tree-row ui-3d-tree-level-branch flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left ${branchSelected ? "font-bold" : ""}`}
                                        >
                                          <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><GitBranch size={10} /></span>
                                          <span className="min-w-0 flex-1 truncate font-mono text-[10px]">{wt.branch}</span>
                                          {branchTasks.length > 0 && (
                                            <span className="rounded bg-bg-soft px-1 font-mono text-[9px] text-ink-mute">
                                              {branchTasks.length}
                                            </span>
                                          )}
                                          <span aria-hidden="true" className="ui-3d-tree-tag shrink-0 text-[var(--cel-gold,#ffc400)]">REF</span>
                                        </Link>
                                      </div>
                                      {branchExpanded && (
                                        <BranchTaskList
                                          tasks={branchTasks}
                                          branchKey={wt.id}
                                          pathname={pathname}
                                          onSelectTask={() => selectWorktree("", wt.id, wt.branch)}
                                        />
                                      )}
                                    </li>
                                  </ul>
                                );
                              })()}
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })()}
                {lanes.filter((l) => l.project_id === project.id).length === 0 && laneWorktrees.filter((wt) => wt.lane_id === undefined).length === 0 && (
                  <li className="flex items-center gap-1 py-0.5 pl-3 text-[10px] text-ink-mute" aria-level={2}>
                    <Layers size={11} className="shrink-0" />
                    <span className="truncate">{t.runDirectory.fallbackLane}</span>
                  </li>
                )}
</ul>
            )}
          </li>
        );
      })}
    </ul>
    <p className="px-2 pt-1 text-[10px] text-ink-mute">{t.sidebar.projectDirectoryHint}</p>
  </div>;
}

function AuthenticatedProjectRunTree({ client }: { client: RunDirectoryApiClient }) {
  const { focus, clearFocus } = useRunDirectory();
  const { t, language } = useTranslation();
  const copy = LANE_DIRECTORY_COPY[language];
  const pathname = usePathname() ?? "/";
  const selectedProjectId = useNavStore((state) => state.selectedProjectId);
  const setSelectedProjectId = useNavStore((state) => state.setSelectedProjectId);
  const setSidebarScope = useNavStore((state) => state.setSidebarScope);
  const selectedLaneId = useNavStore((state) => state.selectedLaneId);
  const selectedWorktreeId = useNavStore((state) => state.selectedWorktreeId);
  const selectedBranch = useNavStore((state) => state.selectedBranch);
  const setLaneContext = useNavStore((state) => state.setLaneContext);
  const sidebarFold = useNavStore((state) => state.sidebarFold);
  const workItems = useStore((s) => s.workItems);
  const model = useMemo(() => new RunDirectoryTree(client), [client]);
  const rows = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  const toggleAuthBranch = (branchRowKey: string) =>
    setExpandedBranches((prev) => ({ ...prev, [branchRowKey]: !prev[branchRowKey] }));

  type DisplayTreeRow =
    | DirectoryTreeRow
    | {
        kind: "branchTask";
        key: string;
        parentKey: string;
        depth: number;
        laneId: string;
        worktreeId: string;
        branchName: string;
        workItem: WorkItem | null;
      };

  const displayRows: readonly DisplayTreeRow[] = useMemo(() => {
    const out: DisplayTreeRow[] = [];
    for (const row of rows) {
      out.push(row);
      if (row.kind === "node" && row.node.kind === "branch" && expandedBranches[row.key]) {
        const branchName = row.node.entity.name;
        const projMatch = /(?:^|\/)project:([^/]+)/.exec(row.node.parentKey);
        const laneMatch = /\/lane:([^/]+)/.exec(row.node.parentKey);
        const wtMatch = /\/(?:laneWorktree|worktree):([^/]+)/.exec(row.node.parentKey);
        const pid = projMatch?.[1] ?? "";
        const lid = laneMatch?.[1] ?? "";
        const wid = wtMatch?.[1] ?? "";
        const branchTasks = tasksForBranch(workItems, pid, wid, branchName, false);
        if (branchTasks.length === 0) {
          out.push({
            kind: "branchTask",
            key: `${row.key}/task:empty`,
            parentKey: row.key,
            depth: row.node.depth + 1,
            laneId: lid,
            worktreeId: wid,
            branchName,
            workItem: null,
          });
        } else {
          for (const wi of branchTasks) {
            out.push({
              kind: "branchTask",
              key: `${row.key}/task:${wi.id}`,
              parentKey: row.key,
              depth: row.node.depth + 1,
              laneId: lid,
              worktreeId: wid,
              branchName,
              workItem: wi,
            });
          }
        }
      }
    }
    return out;
  }, [expandedBranches, rows, workItems]);

  const viewport = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(VIEWPORT_HEIGHT);
  const [createTarget, setCreateTarget] = useState<{ project: ProjectNode; wasExpanded: boolean } | null>(null);
  const [createTitle, setCreateTitle] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const pendingCreate = useRef<{ projectId: string; title: string; idempotencyKey: string; correlationId: string } | null>(null);
  useEffect(function mountDirectoryTree() { setScrollTop(0); model.start(); return () => model.dispose(); }, [model]);
  useEffect(function observeTreeViewport() {
    const element = viewport.current;
    if (!element) return;
    function measure() {
      // Keep the last visible size when the Directory tab is hidden.
      if (element && element.clientHeight > 0) setViewportHeight(element.clientHeight);
    }
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(function clampTreeViewport() {
    const element = viewport.current;
    if (!element) return;
    const maximum = Math.max(0, displayRows.length * ROW_HEIGHT - viewportHeight);
    if (element.scrollTop > maximum) { element.scrollTop = maximum; setScrollTop(maximum); }
  }, [displayRows.length, viewportHeight]);
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visible = displayRows.slice(start, start + Math.ceil(viewportHeight / ROW_HEIGHT) + 2 * OVERSCAN);
  function selectProject(projectId: string): string {
    const projectChanged = selectedProjectId !== projectId;
    const nextContext = projectChanged && (selectedLaneId || selectedWorktreeId || selectedBranch)
      ? resolveAuthenticatedProjectContext(
        rows,
        projectId,
        selectedLaneId,
        selectedWorktreeId,
        selectedBranch,
      )
      : { laneId: selectedLaneId, worktreeId: selectedWorktreeId, branch: selectedBranch };
    setSelectedProjectId(projectId);
    setSidebarScope("project");
    if (projectChanged && (nextContext.laneId || nextContext.worktreeId || nextContext.branch)) {
      setLaneContext(nextContext.laneId, nextContext.worktreeId, nextContext.branch);
    }
    return nextContext.worktreeId;
  }

  /** Lane 点选 (per 2026-11-15: Lane 是管理层级, 可单独选中; Worktree/Branch 随 Lane 清空) */
  function selectLane(laneId: string) {
    setLaneContext(laneId, "", "");
  }
  /** Worktree 点选: Lane + Worktree + Branch 一键进入统一授权上下文 */
  function selectWorktree(laneId: string, worktreeId: string, branch: string) {
    setLaneContext(laneId, worktreeId, branch);
  }
  /** Branch 点选 (per 2026-11-21): 进入该 branch 的隔离视图 — 横向导航按树形路径过滤 */
  function selectBranch(laneId: string, worktreeId: string, branch: string) {
    setLaneContext(laneId, worktreeId, branch);
    setSidebarScope("project");
  }
  function moveTreeFocus(event: KeyboardEvent<HTMLDivElement>) {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-directory-index]");
    if (!target || !["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    const current = Number(target.dataset.directoryIndex);
    const row = displayRows[current];
    if (!row) return;
    event.preventDefault();
    let next = current;
    if (event.key === "ArrowDown") next += 1;
    else if (event.key === "ArrowUp") next -= 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = displayRows.length - 1;
    else if (event.key === "ArrowRight" && row.kind === "node") {
      if (row.node.kind === "branch") {
        if (!expandedBranches[row.key]) { toggleAuthBranch(row.key); return; }
        next += 1;
      } else {
        if (!row.expanded) { model.toggle(row.node); return; }
        next += 1;
      }
    } else if (event.key === "ArrowLeft") {
      if (row.kind === "node" && row.node.kind === "branch" && expandedBranches[row.key]) {
        toggleAuthBranch(row.key);
        return;
      }
      if (row.kind === "node" && row.expanded && row.node.kind !== "branch") { model.toggle(row.node); return; }
      const parentKey = row.kind === "node" ? row.node.parentKey : row.kind === "branchTask" ? row.parentKey : null;
      const parentIndex = parentKey ? displayRows.findIndex((candidate) => candidate.key === parentKey) : -1;
      if (parentIndex >= 0) next = parentIndex;
    }
    next = Math.max(0, Math.min(displayRows.length - 1, next));
    const element = viewport.current;
    if (!element) return;
    if (next * ROW_HEIGHT < element.scrollTop) element.scrollTop = next * ROW_HEIGHT;
    else if ((next + 1) * ROW_HEIGHT > element.scrollTop + viewportHeight) element.scrollTop = (next + 1) * ROW_HEIGHT - viewportHeight;
    setScrollTop(element.scrollTop);
    requestAnimationFrame(() => element.querySelector<HTMLElement>(`[data-directory-index="${next}"]`)?.focus());
  }
  function openCreateLane(project: ProjectNode, wasExpanded: boolean) {
    const prior = pendingCreate.current;
    const retry = prior?.projectId === project.entity.project_id ? prior : null;
    setCreateTarget({ project, wasExpanded });
    setCreateTitle(retry?.title ?? "");
    setCreateError(retry ? t.runDirectory.unknownCreateResult : null);
  }
  async function submitCreateLane(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!createTarget || createBusy) return;
    const title = createTitle.trim();
    if (!title || [...title].length > 128) {
      setCreateError(copy.invalidLaneName);
      return;
    }
    setCreateBusy(true);
    setCreateError(null);
    try {
      const projectId = createTarget.project.entity.project_id;
      const previous = pendingCreate.current;
      const command = previous?.projectId === projectId && previous.title === title
        ? previous
        : { projectId, title, idempotencyKey: globalThis.crypto.randomUUID(), correlationId: globalThis.crypto.randomUUID() };
      pendingCreate.current = command;
      // P0-lane: 创建服务端 Lane 实体 (无远端仓库/分支要求)
      await client.createLane(projectId, title, command.idempotencyKey, command.correlationId);
      pendingCreate.current = null;
      if (createTarget.wasExpanded) model.refresh(createTarget.project);
      else model.toggle(createTarget.project);
      setCreateTarget(null);
    } catch (error: unknown) {
      setCreateError(directoryErrorMessage(error));
    } finally {
      setCreateBusy(false);
    }
  }
  return <>
    <button type="button" onClick={() => { model.refresh(); if (viewport.current) viewport.current.scrollTop = 0; setScrollTop(0); }} className="ui-3d-chip cel-btn-3d mx-2 mb-1.5 flex items-center gap-1 px-2 py-1 text-[10px] text-ink-mute hover:text-ink"><RefreshCw size={11} />{t.runDirectory.refreshDirectory}</button>
    <div ref={viewport} role="tree" aria-label={t.sidebar.projectDirectory} onKeyDown={moveTreeFocus}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden [perspective:800px]">
      <div role="presentation" style={{ height: displayRows.length * ROW_HEIGHT }}>
        {visible.map((row, offset) => {
          const rowIndex = start + offset;
          if (row.kind === "branchTask") {
            const taskStyle = {
              position: "absolute" as const,
              top: rowIndex * ROW_HEIGHT,
              height: ROW_HEIGHT,
              left: 0,
              right: 0,
              paddingLeft: 4 + row.depth * 12,
            };
            if (!row.workItem) {
              return (
                <div
                  key={row.key}
                  role="treeitem"
                  aria-level={row.depth + 1}
                  data-directory-index={rowIndex}
                  style={taskStyle}
                  className="flex items-center px-2 text-[10px] text-ink-mute"
                >
                  暂无任务卡
                </div>
              );
            }
            const wi = row.workItem;
            const href = `/work-item/${encodeURIComponent(wi.id)}`;
            const active = pathname === href;
            return (
              <div key={row.key} role="presentation" style={taskStyle} className="flex items-center">
                <Link
                  role="treeitem"
                  aria-level={row.depth + 1}
                  aria-selected={active}
                  data-directory-index={rowIndex}
                  data-testid={`project-run-task-${wi.id}`}
                  href={href}
                  prefetch={false}
                  title={`${wi.key} · ${wi.title} (${wi.status})`}
                  onNavigate={() => selectBranch(row.laneId, row.worktreeId, row.branchName)}
                  className={`ui-3d-nav-tree-row flex w-full min-w-0 items-center gap-1.5 px-1.5 py-0.5 text-left ${
                    active ? "font-bold text-accent" : "text-ink-dim hover:text-ink"
                  }`}
                >
                  <TaskStatusLamp status={wi.status} workItemId={wi.id} size="xs" />
                  <CheckSquare size={10} className="shrink-0 text-ink-mute" />
                  <span className="shrink-0 font-mono text-[9px] text-accent">{wi.key}</span>
                  <span className="min-w-0 flex-1 truncate text-[10px]">{wi.title}</span>
                </Link>
              </div>
            );
          }
          return (
            <DirectoryRow
              key={row.key}
              row={row}
              index={rowIndex}
              model={model}
              selectedWorktreeId={focus?.focus?.worktree_id}
              clearFocus={clearFocus}
              onCreateLane={openCreateLane}
              selectedProjectId={selectedProjectId}
              selectedLaneId={selectedLaneId}
              selectedBranch={selectedBranch}
              pathname={pathname}
              onSelectProject={selectProject}
              onSelectLane={selectLane}
              onSelectBranch={selectBranch}
              branchExpanded={Boolean(expandedBranches[row.key])}
              onToggleBranch={() => toggleAuthBranch(row.key)}
              workItems={workItems}
              newLaneLabel={copy.newLane}
              laneCopy={copy}
              statusLabels={t.runDirectory}
            />
          );
        })}
      </div>
    </div>
    <p className="px-2 pt-1 text-[10px] text-ink-mute">{t.sidebar.projectDirectoryHint}</p>
    {createTarget && typeof document !== "undefined" && createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-lane-title"
        className={"fixed z-[10001] flex items-center justify-center bg-black/40 top-[76px] left-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] right-[var(--chat-rail-w,56px)] p-2 md:bottom-0 md:p-6 " + (sidebarFold === "collapsed" ? "md:left-16" : "md:left-64")}
      >
        <form onSubmit={submitCreateLane} className="h-full min-h-0 w-full max-w-none overflow-y-auto rounded-lg border border-line bg-bg p-5 shadow-xl">
          <h2 id="create-lane-title" className="text-base font-semibold">{copy.newLaneTitle}</h2>
          <p className="mt-1 break-all text-xs text-ink-mute">{t.runDirectory.projectIdLabel} {createTarget.project.entity.project_id} · {copy.laneHostIndependentHint}</p>
          <label className="mt-4 grid gap-1 text-sm">{copy.laneName}
            <input value={createTitle} onChange={(event) => setCreateTitle(event.target.value)} autoFocus required maxLength={128}
              placeholder={copy.laneNamePlaceholder} className="rounded border border-line bg-bg-soft px-3 py-2" />
          </label>
          {createError && <p role="alert" className="mt-3 text-sm text-danger">{createError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" disabled={createBusy} onClick={() => setCreateTarget(null)} className="btn cel-btn-3d !min-h-[34px] px-3 py-1.5 text-sm disabled:opacity-50">{t.runDirectory.cancel}</button>
            <button type="submit" disabled={createBusy || !createTitle.trim()} className="btn-primary cel-btn-3d !min-h-[34px] px-3 py-1.5 text-sm disabled:opacity-50">{createBusy ? copy.creatingLane : copy.createLaneButton}</button>
          </div>
        </form>
      </div>,
      document.body,
    )}
  </>;
}

type ProjectNode = Extract<DirectoryNode, { kind: "project" }>;

type RunDirectoryLabels = Dictionary["runDirectory"];

function stateLabel(value: string, labels: object, unknownStateLabel: string): string {
  const normalized = value.trim().toLowerCase();
  const known = (labels as Record<string, string>)[normalized];
  if (known) return known;
  const safe = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 32);
  return safe ? `${unknownStateLabel}: ${safe}` : unknownStateLabel;
}

function worktreeStatusLabel(worktree: Extract<DirectoryNode, { kind: "worktree" }>['entity'], labels: RunDirectoryLabels) {
  const humanState = stateLabel(worktree.human_state, labels.humanStates, labels.unknownState);
  const machineState = stateLabel(worktree.machine_state, labels.machineStates, labels.unknownState);
  const summary = [
    `${labels.humanState}: ${humanState}`,
    `${labels.machineState}: ${machineState}`,
    worktree.agent_id !== null ? labels.agentAssigned : labels.agentUnassigned,
    worktree.agent_session_id !== null ? labels.sessionBound : labels.sessionUnbound,
    worktree.archived ? labels.archived : labels.notArchived,
  ].join(" · ");
  const details = [
    worktree.runtime_id !== null ? labels.runtimeBound : labels.runtimeUnbound,
    labels.runBindingVersion.replace("{version}", String(worktree.binding_version)),
    labels.projectBindingVersion.replace("{version}", String(worktree.project_binding_version)),
    labels.lockUnknown,
    labels.dirtyDetailsUnknown,
    labels.observedAtUnknown,
    labels.branchFreshnessUnknown,
  ].join(" · ");
  return { summary, details };
}

/** Lane 维度 Worktree 状态标签 (P0-lane): 无 run 绑定时诚实标注「未挂 Run」 */
function laneWorktreeStatusLabel(worktree: Extract<DirectoryNode, { kind: "laneWorktree" }>['entity'], labels: RunDirectoryLabels, copy: LaneCopy) {
  const humanState = stateLabel(worktree.human_state, labels.humanStates, labels.unknownState);
  const machineState = stateLabel(worktree.machine_state, labels.machineStates, labels.unknownState);
  const summary = [
    `${labels.humanState}: ${humanState}`,
    `${labels.machineState}: ${machineState}`,
    worktree.agent_id !== null ? labels.agentAssigned : labels.agentUnassigned,
    worktree.agent_session_id !== null ? labels.sessionBound : labels.sessionUnbound,
    worktree.archived ? labels.archived : labels.notArchived,
  ].join(" · ");
  const details = [
    worktree.runtime_id !== null ? labels.runtimeBound : labels.runtimeUnbound,
    copy.laneBindingVersion.replace("{version}", String(worktree.binding_version)),
    worktree.engineering_run_id === null ? copy.laneRunUnbound : `Run ${worktree.engineering_run_id}`,
    labels.lockUnknown,
    labels.dirtyDetailsUnknown,
    labels.observedAtUnknown,
    labels.branchFreshnessUnknown,
  ].join(" · ");
  return { summary, details };
}

function nodeScopeLabel(node: DirectoryNode, labels: RunDirectoryLabels, copy: LaneCopy): string {
  switch (node.kind) {
    case "project": return `Project · ${node.entity.role}`;
    // P0-lane: 服务端 Lane 实体 (对外统一称 Lane; 版本 + 远端绑定诚实标注)
    case "lane": return `LANE · v${node.entity.lock_version}${node.entity.repository_binding === null ? ` · ${copy.laneUnboundRemote}` : ""}`;
    case "laneWorktree": return `${labels.localWorktree} · ${laneWorktreeStatusLabel(node.entity, labels, copy).summary}`;
    case "run": return `LANE · ${node.entity.state}`;
    case "worktree": return `${labels.localWorktree} · ${worktreeStatusLabel(node.entity, labels).summary}`;
    case "branch": return node.entity.name
      ? `${labels.branchRecord} · ${node.entity.checkoutStatus ?? copy.checkoutStatusUnavailable}`
      : labels.branchUnavailable;
  }
}
function DirectoryRow({ row, index, model, selectedWorktreeId, clearFocus, selectedProjectId, selectedLaneId, selectedBranch, pathname, onSelectProject, onSelectLane, onSelectBranch, onCreateLane, branchExpanded, onToggleBranch, workItems, newLaneLabel, laneCopy, statusLabels }: {
  row: DirectoryTreeRow; index: number; model: RunDirectoryTree; selectedWorktreeId?: string; clearFocus: () => void;
  selectedProjectId: string; selectedLaneId: string; selectedBranch: string; pathname: string;
  onSelectLane: (laneId: string) => void; onSelectBranch: (laneId: string, worktreeId: string, branch: string) => void;
  onSelectProject: (projectId: string) => string;
  onCreateLane: (project: ProjectNode, expanded: boolean) => void;
  branchExpanded: boolean;
  onToggleBranch: () => void;
  workItems: readonly WorkItem[];
  newLaneLabel: string; laneCopy: LaneCopy; statusLabels: RunDirectoryLabels;
}) {
  const depth = row.kind === "node" ? row.node.depth : row.depth;
  const style = { position: "absolute" as const, top: index * ROW_HEIGHT, height: ROW_HEIGHT, left: 0, right: 0, paddingLeft: 4 + depth * 12 };
  if (row.kind === "hint") {
    const actionable = row.state !== "loading";
    return <button role="treeitem" aria-level={depth + 1} type="button" data-directory-index={index} style={style}
      aria-disabled={!actionable} onClick={() => {
        if (row.state === "budget") model.nextWindow(row.parent);
        else if (["empty", "refresh"].includes(row.state)) model.refresh(row.parent);
        else if (actionable) model.loadMore(row.parent);
      }}
      title={row.message} className="w-full truncate pr-1 text-left text-[10px] text-ink-mute focus:outline focus:outline-1 focus:outline-accent">
      {row.message}{row.state === "error" && ` ${statusLabels.retryAction}`}
    </button>;
  }
  const { node, expanded } = row;
  const Icon = { project: FolderKanban, branch: GitBranch, lane: Layers, laneWorktree: Monitor, run: Layers, worktree: Monitor }[node.kind];
  const levelClass = {
    project: "ui-3d-tree-level-project",
    lane: "ui-3d-tree-level-lane",
    run: "ui-3d-tree-level-lane",
    laneWorktree: "ui-3d-tree-level-worktree",
    worktree: "ui-3d-tree-level-worktree",
    branch: "ui-3d-tree-level-branch",
  }[node.kind];
  const levelTag = {
    project: "PRJ",
    lane: "LANE",
    run: "LANE",
    laneWorktree: "WT",
    worktree: "WT",
    branch: "REF",
  }[node.kind];
  const levelTagTone = {
    project: "bg-[var(--cel-gold,#ffc400)] text-[#05070c]",
    lane: "text-[var(--cel-gold,#ffc400)]",
    run: "text-[var(--cel-gold,#ffc400)]",
    laneWorktree: "text-[#ffe066]",
    worktree: "text-[#ffe066]",
    branch: "text-[var(--cel-gold,#ffc400)]",
  }[node.kind];
  const scopeLabel = nodeScopeLabel(node, statusLabels, laneCopy);
  const contents = <><span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><Icon size={12} /></span>
    <span className="min-w-0 flex-1"><span className="block truncate text-xs">{node.label}</span><span className="block truncate text-[9px] text-ink-mute">{scopeLabel}</span></span>
    <span aria-hidden="true" className={`ui-3d-tree-tag shrink-0 ${levelTagTone}`}>{levelTag}</span></>;
  const className = `ui-3d-nav-tree-row ${levelClass} flex w-full min-w-0 items-center gap-1.5 px-1.5 py-0.5 text-left focus:outline focus:outline-1 focus:outline-accent`;
  if (node.kind === "project") {
    const selected = selectedProjectId === node.entity.project_id;
    const projectHref = `/worktree?project_id=${encodeURIComponent(node.entity.project_id)}`;
    return <div role="presentation" style={style} className="flex items-center gap-1">
      <button type="button" tabIndex={-1} aria-label={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${node.label}`}
        aria-expanded={expanded} title={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${statusLabels.projectChildren}`}
        className="ui-3d-nav-tree-toggle flex h-6 w-5 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={() => model.toggle(node)}>{expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</button>
      <Link role="treeitem" aria-level={depth + 1} aria-expanded={expanded} aria-selected={selected}
        aria-current={selected && pathname === "/worktree" ? "page" : undefined} data-directory-index={index} href={projectHref} prefetch={false}
        aria-label={`${statusLabels.selectNode} ${node.label}`} title={node.label} className={`${className} min-w-0 flex-1 ${selected ? "font-bold" : ""}`}
        onNavigate={() => {
          const retainedWorktreeId = onSelectProject(node.entity.project_id);
          if (selectedWorktreeId && selectedWorktreeId !== retainedWorktreeId) clearFocus();
        }}>{contents}</Link>
      <button type="button" aria-label={`${node.label}: ${newLaneLabel}`} title={newLaneLabel}
        className="btn-primary cel-btn-3d !min-h-0 !p-0 flex h-6 w-6 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={() => onCreateLane(node, expanded)}><Plus size={13} /></button>
    </div>;
  }
  // P0-lane: Lane 节点 — 服务端实体, 点选即选中 Lane (Worktree/Branch 随 Lane 清空)
  if (node.kind === "lane") {
    const href = canonicalLaneHref(node.entity.project_id, node.entity.lane_id);
    const selected = selectedLaneId === node.entity.lane_id;
    return <div role="presentation" style={style} className="flex items-center gap-1">
      <button type="button" tabIndex={-1} aria-label={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${node.label}`}
        aria-expanded={expanded} title={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${laneCopy.laneChildren}`}
        className="ui-3d-nav-tree-toggle flex h-6 w-5 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={() => model.toggle(node)}>{expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</button>
      <Link role="treeitem" aria-level={depth + 1} aria-expanded={expanded} aria-selected={selected}
        aria-current={selected ? "page" : undefined} data-directory-index={index} href={href} prefetch={false}
        aria-label={`${laneCopy.selectLane} ${node.label}`} title={scopeLabel}
        className={`${className} min-w-0 flex-1 ${selected ? "font-bold" : ""}`}
        onNavigate={() => { onSelectProject(node.entity.project_id); onSelectLane(node.entity.lane_id); clearFocus(); }}>{contents}</Link>
    </div>;
  }
  // P0-lane: Lane Worktree 节点 — 选择 Worktree 后打开该 Lane 的 App 页签 (深链恢复复用 canonicalLaneWorktreeHref)
  if (node.kind === "laneWorktree") {
    const selected = selectedWorktreeId === node.entity.worktree_id;
    const status = laneWorktreeStatusLabel(node.entity, statusLabels, laneCopy);
    const statusDescription = `${node.label}. ${status.summary}. ${status.details}`;
    return <div role="presentation" style={style} className="flex items-center gap-1">
      <button type="button" tabIndex={-1} aria-label={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${node.label}`}
        aria-expanded={expanded} title={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${statusLabels.worktreeBranches}`}
        className="ui-3d-nav-tree-toggle flex h-6 w-5 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={() => model.toggle(node)}>
        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
      </button>
      <Link role="treeitem" aria-level={depth + 1} aria-expanded={expanded} aria-selected={selected} aria-current={selected ? "page" : undefined}
        aria-label={statusDescription} data-directory-index={index} title={statusDescription}
        className={`${className} w-auto flex-1 ${selected ? "font-bold" : ""}`} prefetch={false}
        onNavigate={() => {
          if (!selected) clearFocus();
        }}
        href={canonicalLaneWorktreeHref(node.entity.project_id, node.entity.lane_id, node.entity.worktree_id)}>
        <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><Monitor size={12} /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-xs">{node.label}</span><span className="block truncate text-[9px] text-ink-mute">{scopeLabel}</span></span>
        <span aria-hidden="true" title={status.details} className="shrink-0 border border-line px-1 text-[9px] leading-4 text-ink-mute">?</span>
        <span aria-hidden="true" className={`ui-3d-tree-tag shrink-0 ${levelTagTone}`}>{levelTag}</span>
      </Link>
    </div>;
  }
  if (node.kind === "worktree") {
    const selected = selectedWorktreeId === node.entity.worktree_id;
    const status = worktreeStatusLabel(node.entity, statusLabels);
    const statusDescription = `${node.label}. ${status.summary}. ${status.details}`;
    return <div role="presentation" style={style} className="flex items-center gap-1">
      <button type="button" tabIndex={-1} aria-label={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${node.label}`}
        aria-expanded={expanded} title={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${statusLabels.worktreeBranches}`}
        className="ui-3d-nav-tree-toggle flex h-6 w-5 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={() => model.toggle(node)}>
        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
      </button>
      <Link role="treeitem" aria-level={depth + 1} aria-expanded={expanded} aria-selected={selected} aria-current={selected ? "page" : undefined}
        aria-label={statusDescription} data-directory-index={index} title={statusDescription}
        className={`${className} w-auto flex-1 ${selected ? "font-bold" : ""}`} prefetch={false}
        onNavigate={() => {
          if (!selected) clearFocus();
        }}
        href={canonicalRunWorktreeHref(node.entity.project_id, node.entity.engineering_run_id, node.entity.worktree_id)}>
        <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><Monitor size={12} /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-xs">{node.label}</span><span className="block truncate text-[9px] text-ink-mute">{scopeLabel}</span></span>
        <span aria-hidden="true" title={status.details} className="shrink-0 border border-line px-1 text-[9px] leading-4 text-ink-mute">?</span>
        <span aria-hidden="true" className={`ui-3d-tree-tag shrink-0 ${levelTagTone}`}>{levelTag}</span>
      </Link>
    </div>;
  }
  if (node.kind === "run") {
    const href = canonicalRunHref(node.entity.project_id, node.entity.engineering_run_id);
    const selected = pathname === href;
    return <div role="presentation" style={style} className="flex items-center gap-1">
      <button type="button" tabIndex={-1} aria-label={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${node.label}`}
        aria-expanded={expanded} title={`${expanded ? statusLabels.collapseNode : statusLabels.expandNode} ${statusLabels.runChildren}`}
        className="ui-3d-nav-tree-toggle flex h-6 w-5 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={() => model.toggle(node)}>{expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</button>
      <Link role="treeitem" aria-level={depth + 1} aria-expanded={expanded} aria-selected={selected}
        aria-current={selected ? "page" : undefined} data-directory-index={index} href={href} prefetch={false}
        aria-label={`${statusLabels.openRunOverview} ${node.label}`} title={statusLabels.runOverviewFocusHint}
        className={`${className} min-w-0 flex-1 ${selected ? "font-bold" : ""}`}
        onNavigate={() => { onSelectProject(node.entity.project_id); clearFocus(); }}>{contents}</Link>
    </div>;
  }
  if (node.kind === "branch") {
    // per 2026-11-21 用户发令: branch 从 worktree 的 git 枚举, 点选进入该 branch
    // 的隔离视图 (navStore.setLaneContext 统一授权上下文, 横向导航随之过滤)。
    // 祖先 lane/worktree 从 parentKey 路径解析 (key 形如 …/lane:<id>/laneWorktree:<id>/branch:<name>)。
    const branchName = node.entity.name;
    const projMatch = /(?:^|\/)project:([^/]+)/.exec(node.parentKey);
    const laneMatch = /\/lane:([^/]+)/.exec(node.parentKey);
    const wtMatch = /\/(?:laneWorktree|worktree):([^/]+)/.exec(node.parentKey);
    const pid = projMatch?.[1] ?? "";
    const laneId = laneMatch?.[1] ?? "";
    const worktreeId = wtMatch?.[1] ?? "";
    const branchTaskCount = tasksForBranch(workItems, pid, worktreeId, branchName, false).length;
    const selected = selectedBranch === branchName && useNavStore.getState().selectedWorktreeId === worktreeId;
    const href = `/kanban?lane_id=${encodeURIComponent(laneId)}&worktree_id=${encodeURIComponent(worktreeId)}&branch=${encodeURIComponent(branchName)}`;
    return <div role="presentation" style={style} className="flex items-center gap-1">
      <button
        type="button"
        tabIndex={-1}
        aria-expanded={branchExpanded}
        aria-label={`${branchExpanded ? statusLabels.collapseNode : statusLabels.expandNode} ${branchName}`}
        data-testid={`project-run-branch-toggle-${worktreeId}`}
        className="ui-3d-nav-tree-toggle flex h-5 w-5 shrink-0 items-center justify-center focus:outline focus:outline-1 focus:outline-accent"
        onClick={onToggleBranch}
      >
        {branchExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
      </button>
      <Link role="treeitem" aria-level={depth + 1} aria-expanded={branchExpanded} aria-selected={selected}
        data-directory-index={index} href={href} prefetch={false}
        aria-label={`${statusLabels.selectNode} ${branchName}`}
        title={branchName ? `${statusLabels.branchRecord} · ${node.entity.checkoutStatus ?? laneCopy.checkoutStatusUnavailable}: ${branchName}` : statusLabels.branchUnavailable}
        className={`${className} min-w-0 flex-1 ${selected ? "font-bold" : ""}`}
        onNavigate={() => { if (branchName) onSelectBranch(laneId, worktreeId, branchName); }}>
        <span className="ui-3d-nav-icon-tile grid size-4 shrink-0 place-items-center"><GitBranch size={12} /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-xs">{node.label}</span>
          <span className="block truncate text-[10px] text-ink-mute" title={node.entity.checkoutStatus ?? laneCopy.checkoutStatusUnavailable}>本地 Branch</span></span>
        {branchTaskCount > 0 && (
          <span className="rounded bg-bg-soft px-1 font-mono text-[9px] text-ink-mute">{branchTaskCount}</span>
        )}
        <span aria-hidden="true" className={`ui-3d-tree-tag shrink-0 ${levelTagTone}`}>{levelTag}</span>
      </Link>
    </div>;
  }
  return null;
}
