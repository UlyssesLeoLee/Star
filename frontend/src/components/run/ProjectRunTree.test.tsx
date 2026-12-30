/*
@cypher schema=1 source_sha256=bfc2983d35a4c7fbffbfd66aab129673868f4732465146d8a0daee26e4f29b9d
MERGE (self:File {path:"frontend/src/components/run/ProjectRunTree.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::ProjectRunTree behavior and localization",kind:"suite"})
MERGE (selection:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::selecting a Project updates the Project context and clears Worktree focus",kind:"test"})
MERGE (selectionClearsDescendants:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::selecting a different Project clears stale Lane Worktree and Branch context",kind:"test"})
MERGE (sameProjectKeepsDescendants:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::selecting the active Project preserves its descendant context",kind:"test"})
MERGE (authenticatedKeepsProvenDescendants:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::retains authenticated descendants and clears focus only when its Worktree differs",kind:"test"})
MERGE (authenticatedKeepsParentChain:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::keeps only the authenticated descendants whose parent chain is present",kind:"test"})
MERGE (fallbackClearsDescendants:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::fallback Project selection clears stale descendant context",kind:"test"})
MERGE (fallbackKeepsProvenDescendants:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::fallback Project selection keeps only descendants proven by the demo directory",kind:"test"})
MERGE (expansion:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::expanding Project loads server Lanes and Lane Worktrees without selecting them",kind:"test"})
MERGE (laneSelect:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::selecting a Lane updates the Lane context and clears Worktree focus",kind:"test"})
MERGE (createLane:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::creating a Lane calls the server Lane API and refreshes the Project",kind:"test"})
MERGE (demoBadge:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::fallback tree marks demo directory data with a badge",kind:"test"})
MERGE (blocked:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::blocked session hides cached directory instead of showing it",kind:"test"})
MERGE (localized:Symbol {id:"frontend/src/components/run/ProjectRunTree.test.tsx::localizes hierarchy and fail-closed state",kind:"test"})
MERGE (component:Symbol {id:"frontend/src/components/run/ProjectRunTree.tsx::ProjectRunTree",kind:"component"})
MERGE (api:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient",kind:"type"})
MERGE (provider:Symbol {id:"frontend/src/lib/i18n/I18nProvider.tsx::I18nProvider",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:DEFINES]->(selection)
MERGE (suite)-[:DEFINES]->(selectionClearsDescendants)
MERGE (suite)-[:DEFINES]->(sameProjectKeepsDescendants)
MERGE (suite)-[:DEFINES]->(authenticatedKeepsProvenDescendants)
MERGE (suite)-[:DEFINES]->(authenticatedKeepsParentChain)
MERGE (suite)-[:DEFINES]->(fallbackClearsDescendants)
MERGE (suite)-[:DEFINES]->(fallbackKeepsProvenDescendants)
MERGE (suite)-[:DEFINES]->(expansion)
MERGE (suite)-[:DEFINES]->(laneSelect)
MERGE (suite)-[:DEFINES]->(createLane)
MERGE (suite)-[:DEFINES]->(demoBadge)
MERGE (suite)-[:DEFINES]->(blocked)
MERGE (suite)-[:DEFINES]->(localized)
MERGE (self)-[:IMPORTS]->(component)
MERGE (self)-[:IMPORTS]->(api)
MERGE (self)-[:IMPORTS]->(provider)
MERGE (blocked)-[:TESTS]->(component)
@endcypher
*/

import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import type { Language } from "@/lib/i18n/config";
import type { RunDirectoryApiClient } from "@/lib/run/runDirectoryApi";
import { useStore } from "@/lib/store";
import { ProjectRunTree } from "./ProjectRunTree";

const projectId = "11111111-1111-4111-8111-111111111111";
const laneId = "22222222-2222-4222-8222-222222222222";
const worktreeId = "33333333-3333-4333-8333-333333333333";

const mocks = vi.hoisted(() => ({
  message: "No authorized directory connection",
  session: null as unknown,
  nav: {
    selectedProjectId: "",
    selectedLaneId: "",
    selectedWorktreeId: "",
    selectedBranch: "",
    setSelectedProjectId: vi.fn(),
    setSidebarScope: vi.fn(),
    setLaneContext: vi.fn(),
  },
}));

vi.mock("@/lib/run/runDirectorySession", () => ({
  useRunDirectory: () => mocks.session ?? {
    status: "unavailable",
    message: mocks.message,
    focus: null,
    clearFocus: vi.fn(),
  },
}));
vi.mock("@/lib/nav/navStore", () => ({
  useNavStore: Object.assign(
    (selector: (state: typeof mocks.nav) => unknown) => selector(mocks.nav),
    { getState: () => mocks.nav },
  ),
}));
vi.mock("@/lib/run/useFallbackRunDirectory", () => ({
  useFallbackRunDirectory: () => undefined,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/navigation/GuardedLink", () => ({
  GuardedLink: ({
    href,
    children,
    onNavigate,
    prefetch: _prefetch,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: ReactNode;
    onNavigate?: () => void;
    prefetch?: boolean;
  }) => (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        event.preventDefault();
        onNavigate?.();
      }}
    >
      {children}
    </a>
  ),
}));

function laneFixture(overrides: Record<string, unknown> = {}) {
  return {
    lane_id: laneId,
    project_id: projectId,
    name: "core-runtime",
    description: null,
    created_by: "44444444-4444-4444-8444-444444444444",
    lock_version: 1,
    created_at: "2026-11-20T00:00:00Z",
    updated_at: "2026-11-20T00:00:00Z",
    repository_binding: null,
    branch_binding: null,
    ...overrides,
  };
}

function laneWorktreeFixture(overrides: Record<string, unknown> = {}) {
  return {
    worktree_id: worktreeId,
    lane_id: laneId,
    project_id: projectId,
    repository_id: "55555555-5555-4555-8555-555555555555",
    name: "wt-core-checkout",
    branch: "feat/core",
    human_state: "active",
    machine_state: "ready",
    runtime_id: null,
    agent_id: null,
    agent_session_id: null,
    archived: false,
    version: 1,
    binding_id: "66666666-6666-4666-8666-666666666666",
    binding_version: 1,
    engineering_run_id: null,
    ...overrides,
  };
}

function installSession(focusedWorktreeId?: string) {
  const client = {
    listProjects: vi.fn().mockResolvedValue({
      rows: [{ project_id: projectId, role: "owner" }], limit: 50, next_cursor: null,
    }),
    listLanes: vi.fn().mockResolvedValue({
      rows: [laneFixture()], limit: 50, next_cursor: null,
    }),
    listLaneWorktrees: vi.fn().mockResolvedValue({
      rows: [laneWorktreeFixture()], limit: 50, next_cursor: null,
    }),
    listWorktreeBranches: vi.fn().mockResolvedValue(["feat/core"]),
    createLane: vi.fn().mockResolvedValue(laneFixture({ name: "new-lane" })),
  } as unknown as RunDirectoryApiClient;
  const clearFocus = vi.fn();
  mocks.session = {
    status: "ready",
    client,
    message: "",
    focus: focusedWorktreeId ? { focus: { worktree_id: focusedWorktreeId } } : null,
    clearFocus,
  };
  mocks.nav.selectedProjectId = "";
  mocks.nav.selectedLaneId = "";
  mocks.nav.selectedWorktreeId = "";
  mocks.nav.selectedBranch = "";
  mocks.nav.setSelectedProjectId.mockClear();
  mocks.nav.setSidebarScope.mockClear();
  mocks.nav.setLaneContext.mockClear();
  return { client, clearFocus };
}

function renderTree(language: Language = "en") {
  return render(
    <I18nProvider initialLanguage={language}>
      <ProjectRunTree collapsed={false} />
    </I18nProvider>,
  );
}

describe("ProjectRunTree behavior and localization", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.session = null;
    mocks.message = "No authorized directory connection";
    Object.assign(mocks.nav, {
      selectedProjectId: "",
      selectedLaneId: "",
      selectedWorktreeId: "",
      selectedBranch: "",
    });
    mocks.nav.setSelectedProjectId.mockClear();
    mocks.nav.setSidebarScope.mockClear();
    mocks.nav.setLaneContext.mockClear();
    mocks.nav.setSelectedProjectId.mockImplementation((projectId: string) => {
      if (mocks.nav.selectedProjectId !== projectId) {
        mocks.nav.selectedLaneId = "";
        mocks.nav.selectedWorktreeId = "";
        mocks.nav.selectedBranch = "";
      }
      mocks.nav.selectedProjectId = projectId;
    });
    mocks.nav.setLaneContext.mockImplementation((laneId: string, worktreeId: string, branch: string) => {
      mocks.nav.selectedLaneId = laneId;
      mocks.nav.selectedWorktreeId = worktreeId;
      mocks.nav.selectedBranch = branch;
    });
    useStore.setState({ projects: [], lanes: [], worktrees: [] });
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("selecting a Project updates the Project context and clears Worktree focus", async () => {
    const { clearFocus } = installSession("old-worktree");
    renderTree();

    const project = await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    expect(project).toHaveAttribute("href", `/worktree?project_id=${projectId}`);
    expect(project).toHaveAttribute("aria-selected", "false");
    fireEvent.click(project);

    expect(mocks.nav.setSelectedProjectId).toHaveBeenCalledWith(projectId);
    expect(mocks.nav.setSidebarScope).toHaveBeenCalledWith("project");
    expect(clearFocus).toHaveBeenCalledTimes(1);
  });

  it("selecting a different Project clears stale Lane Worktree and Branch context", async () => {
    const { clearFocus } = installSession("old-worktree");
    Object.assign(mocks.nav, {
      selectedProjectId: "old-project",
      selectedLaneId: "old-lane",
      selectedWorktreeId: "old-worktree",
      selectedBranch: "feat/old",
    });
    renderTree();

    const project = await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(project);

    expect(mocks.nav.setSelectedProjectId).toHaveBeenCalledWith(projectId);
    expect(mocks.nav.setLaneContext).not.toHaveBeenCalled();
    expect(mocks.nav.selectedProjectId).toBe(projectId);
    expect(mocks.nav.selectedLaneId).toBe("");
    expect(mocks.nav.selectedWorktreeId).toBe("");
    expect(mocks.nav.selectedBranch).toBe("");
    expect(clearFocus).toHaveBeenCalledTimes(1);
  });

  it.each([
    { focusedWorktreeId: worktreeId, shouldClearFocus: false },
    { focusedWorktreeId: "other-worktree", shouldClearFocus: true },
  ])("retains authenticated descendants and clears focus only when its Worktree differs ($focusedWorktreeId)", async ({ focusedWorktreeId, shouldClearFocus }) => {
    const { client, clearFocus } = installSession(focusedWorktreeId);
    Object.assign(mocks.nav, {
      selectedProjectId: "old-project",
      selectedLaneId: laneId,
      selectedWorktreeId: worktreeId,
      selectedBranch: "feat/core",
    });
    renderTree();

    await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(screen.getByRole("button", { name: `Expand Project ${projectId}` }));
    await screen.findByRole("treeitem", { name: "Select Lane core-runtime" });
    fireEvent.click(screen.getByRole("button", { name: "Expand core-runtime" }));
    await screen.findByRole("treeitem", { name: /wt-core-checkout/ });
    fireEvent.click(screen.getByRole("button", { name: /Expand.*wt-core-checkout/ }));
    await waitFor(() => expect(client.listWorktreeBranches).toHaveBeenCalledWith(worktreeId, expect.any(AbortSignal)));

    fireEvent.click(screen.getByRole("treeitem", { name: `Select Project ${projectId}` }));

    expect(mocks.nav.selectedProjectId).toBe(projectId);
    expect(mocks.nav.selectedLaneId).toBe(laneId);
    expect(mocks.nav.selectedWorktreeId).toBe(worktreeId);
    expect(mocks.nav.selectedBranch).toBe("feat/core");
    expect(mocks.nav.setSelectedProjectId.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.nav.setLaneContext.mock.invocationCallOrder[0],
    );
    expect(mocks.nav.setLaneContext).toHaveBeenCalledWith(laneId, worktreeId, "feat/core");
    if (shouldClearFocus) expect(clearFocus).toHaveBeenCalledTimes(1);
    else expect(clearFocus).not.toHaveBeenCalled();
  });

  it("keeps only the authenticated descendants whose parent chain is present", async () => {
    const { client, clearFocus } = installSession(worktreeId);
    vi.mocked(client.listWorktreeBranches).mockResolvedValue([]);
    Object.assign(mocks.nav, {
      selectedProjectId: "old-project",
      selectedLaneId: laneId,
      selectedWorktreeId: worktreeId,
      selectedBranch: "feat/stale",
    });
    renderTree();

    await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(screen.getByRole("button", { name: `Expand Project ${projectId}` }));
    await screen.findByRole("treeitem", { name: "Select Lane core-runtime" });
    fireEvent.click(screen.getByRole("button", { name: "Expand core-runtime" }));
    await screen.findByRole("treeitem", { name: /wt-core-checkout/ });
    fireEvent.click(screen.getByRole("button", { name: /Expand.*wt-core-checkout/ }));
    await waitFor(() => expect(client.listWorktreeBranches).toHaveBeenCalledWith(worktreeId, expect.any(AbortSignal)));

    fireEvent.click(screen.getByRole("treeitem", { name: `Select Project ${projectId}` }));

    expect(mocks.nav.selectedProjectId).toBe(projectId);
    expect(mocks.nav.selectedLaneId).toBe(laneId);
    expect(mocks.nav.selectedWorktreeId).toBe(worktreeId);
    expect(mocks.nav.selectedBranch).toBe("");
    expect(mocks.nav.setLaneContext).toHaveBeenCalledWith(laneId, worktreeId, "");
    expect(clearFocus).not.toHaveBeenCalled();
  });

  it("selecting the active Project preserves its descendant context", async () => {
    installSession();
    Object.assign(mocks.nav, {
      selectedProjectId: projectId,
      selectedLaneId: laneId,
      selectedWorktreeId: worktreeId,
      selectedBranch: "feat/core",
    });
    renderTree();

    const project = await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(project);

    expect(mocks.nav.setLaneContext).not.toHaveBeenCalled();
    expect(mocks.nav.selectedProjectId).toBe(projectId);
    expect(mocks.nav.selectedLaneId).toBe(laneId);
    expect(mocks.nav.selectedWorktreeId).toBe(worktreeId);
    expect(mocks.nav.selectedBranch).toBe("feat/core");
  });

  it("expanding Project loads server Lanes and Lane Worktrees without selecting them", async () => {
    const { client } = installSession();
    renderTree();

    await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(screen.getByRole("button", { name: `Expand Project ${projectId}` }));
    // Project 的子层 = 服务端 Lane 实体 (listLanes), 不再是前端 EngineeringRun 分组
    const lane = await screen.findByRole("treeitem", { name: "Select Lane core-runtime" });
    expect(lane).toHaveAttribute("href", `/lane/${laneId}?project_id=${projectId}`);
    expect(lane).toHaveAttribute("aria-selected", "false");
    await waitFor(() => expect(client.listLanes).toHaveBeenCalledWith(projectId, undefined, expect.any(AbortSignal)));
    expect(mocks.nav.setSelectedProjectId).not.toHaveBeenCalled();
    expect(mocks.nav.setLaneContext).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Expand core-runtime" }));
    const worktree = await screen.findByRole("treeitem", { name: /wt-core-checkout/ });
    expect(worktree).toHaveAttribute(
      "href",
      `/lane/${laneId}?project_id=${projectId}&worktree_id=${worktreeId}`,
    );
    await waitFor(() => expect(client.listLaneWorktrees).toHaveBeenCalled());
    expect(mocks.nav.setSelectedProjectId).not.toHaveBeenCalled();
  });

  it("selecting a Lane updates the Lane context and clears Worktree focus", async () => {
    const { clearFocus } = installSession();
    renderTree();

    await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(screen.getByRole("button", { name: `Expand Project ${projectId}` }));
    const lane = await screen.findByRole("treeitem", { name: "Select Lane core-runtime" });
    fireEvent.click(lane);

    expect(mocks.nav.setSelectedProjectId).toHaveBeenCalledWith(projectId);
    expect(mocks.nav.setLaneContext).toHaveBeenCalledWith(laneId, "", "");
    expect(clearFocus).toHaveBeenCalledTimes(1);
  });

  it("creating a Lane calls the server Lane API and refreshes the Project", async () => {
    const { client } = installSession();
    renderTree();

    await screen.findByRole("treeitem", { name: `Select Project ${projectId}` });
    fireEvent.click(screen.getByRole("button", { name: `Project ${projectId}: New Lane` }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Lane name"), { target: { value: "new-lane" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(client.createLane).toHaveBeenCalled());
    const args = (client.createLane as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(args[0]).toBe(projectId);
    expect(args[1]).toBe("new-lane");
  });

  it("fallback tree marks demo directory data with a badge", () => {
    useStore.setState({
      projects: [{ id: projectId, tenant_id: "10000000-0000-4000-8000-000000000001", key: "DEMO", name: "Demo Project", visibility: "private", owner_id: "x", member_count: 1, created_at: "2026-11-01T00:00:00.000Z" }],
      lanes: [{ id: laneId, tenant_id: "10000000-0000-4000-8000-000000000001", project_id: projectId, name: "demo-lane", created_at: "2026-11-01T00:00:00.000Z" }],
      worktrees: [],
    });
    renderTree();
    expect(screen.getByTestId("project-run-directory-fallback")).toBeInTheDocument();
    expect(screen.getByTestId("demo-directory-badge")).toBeInTheDocument();
  });

  it("fallback Project selection clears stale descendant context", async () => {
    useStore.setState({
      projects: [{ id: projectId, tenant_id: "10000000-0000-4000-8000-000000000001", key: "DEMO", name: "Demo Project", visibility: "private", owner_id: "x", member_count: 1, created_at: "2026-11-01T00:00:00.000Z" }],
      lanes: [{ id: laneId, tenant_id: "10000000-0000-4000-8000-000000000001", project_id: projectId, name: "demo-lane", created_at: "2026-11-01T00:00:00.000Z" }],
      worktrees: [],
    });
    Object.assign(mocks.nav, {
      selectedProjectId: "old-project",
      selectedLaneId: "old-lane",
      selectedWorktreeId: "old-worktree",
      selectedBranch: "feat/old",
    });
    renderTree();

    const project = screen.getByRole("treeitem", { name: /Demo Project/ });
    fireEvent.click(project);

    expect(mocks.nav.setSelectedProjectId).toHaveBeenCalledWith(projectId);
    expect(mocks.nav.setLaneContext).not.toHaveBeenCalled();
    expect(mocks.nav.selectedProjectId).toBe(projectId);
    expect(mocks.nav.selectedLaneId).toBe("");
    expect(mocks.nav.selectedWorktreeId).toBe("");
    expect(mocks.nav.selectedBranch).toBe("");
    expect(screen.getByTestId("demo-directory-badge")).toBeInTheDocument();
  });

  it("fallback Project selection keeps only descendants proven by the demo directory", async () => {
    useStore.setState({
      projects: [{ id: projectId, tenant_id: "10000000-0000-4000-8000-000000000001", key: "DEMO", name: "Demo Project", visibility: "private", owner_id: "x", member_count: 1, created_at: "2026-11-01T00:00:00.000Z" }],
      lanes: [{ id: laneId, tenant_id: "10000000-0000-4000-8000-000000000001", project_id: projectId, name: "demo-lane", created_at: "2026-11-01T00:00:00.000Z" }],
      worktrees: [],
    });
    Object.assign(mocks.nav, {
      selectedProjectId: "old-project",
      selectedLaneId: laneId,
      selectedWorktreeId: "old-worktree",
      selectedBranch: "feat/old",
    });
    renderTree();

    fireEvent.click(screen.getByRole("treeitem", { name: /Demo Project/ }));

    expect(mocks.nav.selectedProjectId).toBe(projectId);
    expect(mocks.nav.selectedLaneId).toBe(laneId);
    expect(mocks.nav.selectedWorktreeId).toBe("");
    expect(mocks.nav.selectedBranch).toBe("");
    expect(mocks.nav.setLaneContext).toHaveBeenCalledWith(laneId, "", "");
    expect(screen.getByTestId("demo-directory-badge")).toBeInTheDocument();
  });

  it("blocked session hides cached directory instead of showing it", () => {
    useStore.setState({
      projects: [{ id: projectId, tenant_id: "10000000-0000-4000-8000-000000000001", key: "DEMO", name: "Demo Project", visibility: "private", owner_id: "x", member_count: 1, created_at: "2026-11-01T00:00:00.000Z" }],
      lanes: [{ id: laneId, tenant_id: "10000000-0000-4000-8000-000000000001", project_id: projectId, name: "demo-lane", created_at: "2026-11-01T00:00:00.000Z" }],
      worktrees: [],
    });
    mocks.session = { status: "blocked", client: null, message: "会话或授权已失效", focus: null, clearFocus: vi.fn() };
    renderTree();

    expect(screen.getByTestId("project-run-directory-blocked")).toBeInTheDocument();
    expect(screen.queryByTestId("project-run-directory-fallback")).not.toBeInTheDocument();
    expect(screen.queryByText("Demo Project")).not.toBeInTheDocument();
    expect(screen.queryByRole("tree")).not.toBeInTheDocument();
  });

  it.each([
    ["en", "Project navigation", "Project → LANE → Worktree → Branch directory", "LANE → Local Worktree → Branch"],
    ["zh-CN", "Project 导航", "Project → LANE → Worktree → Branch 目录", "LANE → 本地 Worktree → Branch"],
    ["ja", "Project ナビゲーション", "Project → LANE → Worktree → Branch ディレクトリ", "LANE → ローカル Worktree → Branch"],
  ] as const)(`localizes hierarchy and fail-closed state for %s`, (language, navigation, directoryLabel, hierarchy) => {
    renderTree(language as Language);

    expect(screen.getByText(navigation)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: directoryLabel })).toBeInTheDocument();
    expect(screen.getByText(hierarchy)).toBeInTheDocument();
    // per 2026-11-14 用户发令 "确保导航可达": missing 状态渲染可达降级目录 (演示目录 badge 标注)
    expect(screen.getByTestId("project-run-directory-fallback")).toBeInTheDocument();
    expect(screen.getByRole("tree")).toBeInTheDocument();
  });

  it("renders task cards under a Branch and supports collapsing/expanding them in fallback tree", () => {
    useStore.setState({
      projects: [
        {
          id: projectId,
          tenant_id: "10000000-0000-4000-8000-000000000001",
          key: "A2A",
          name: "A2A办公软件",
          visibility: "private",
          owner_id: "usr-1",
          member_count: 1,
          created_at: "2026-12-26T00:00:00.000Z",
        },
      ],
      lanes: [
        {
          id: laneId,
          tenant_id: "10000000-0000-4000-8000-000000000001",
          project_id: projectId,
          name: "lane-main",
          created_at: "2026-12-26T00:00:00.000Z",
        },
      ],
      worktrees: [
        {
          id: worktreeId,
          tenant_id: "10000000-0000-4000-8000-000000000001",
          project_id: projectId,
          lane_id: laneId,
          name: "wt-a2a",
          branch: "feat/a2a-docs",
          base_branch: "main",
          status: "active",
          local_runtime_id: "lr-1",
          lock_version: 1,
          last_event_at: "2026-12-26T00:00:00.000Z",
          created_at: "2026-12-26T00:00:00.000Z",
        },
      ],
      workItems: [
        {
          id: "wi-a2a-1",
          tenant_id: "10000000-0000-4000-8000-000000000001",
          project_id: projectId,
          worktree_id: worktreeId,
          branch_name: "feat/a2a-docs",
          key: "A2A-1",
          title: "要件定义书",
          kind: "task",
          status: "in_progress",
          priority: "p1",
          reporter_id: "usr-1",
          labels: [],
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:00:00.000Z",
        },
      ],
    });

    renderTree("zh-CN");

    // Branch tasks are visible by default when tasks exist
    const taskLink = screen.getByTestId("project-run-task-wi-a2a-1");
    expect(taskLink).toHaveAttribute("href", "/work-item/wi-a2a-1");
    expect(taskLink).toHaveTextContent("A2A-1");
    expect(taskLink).toHaveTextContent("要件定义书");

    // Clicking branch toggle collapses tasks
    const toggleBtn = screen.getByTestId(`project-run-branch-toggle-${worktreeId}`);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("project-run-task-wi-a2a-1")).toBeNull();

    // Clicking again re-expands tasks
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("project-run-task-wi-a2a-1")).toBeInTheDocument();
  });

  it("expands and collapses task cards under a Branch in authenticated tree", async () => {
    installSession();
    useStore.setState({
      workItems: [
        {
          id: "wi-auth-1",
          tenant_id: "10000000-0000-4000-8000-000000000001",
          project_id: projectId,
          worktree_id: worktreeId,
          branch_name: "feat/core",
          key: "CORE-1",
          title: "核心接口契约",
          kind: "task",
          status: "review",
          priority: "p1",
          reporter_id: "usr-1",
          labels: [],
          created_at: "2026-12-26T00:00:00.000Z",
          updated_at: "2026-12-26T00:00:00.000Z",
        },
      ],
    });
    renderTree("en");

    fireEvent.click(await screen.findByRole("button", { name: `Expand Project ${projectId}` }));
    fireEvent.click(await screen.findByRole("button", { name: "Expand core-runtime" }));
    fireEvent.click(await screen.findByRole("button", { name: "Expand wt-core-checkout" }));

    const branchToggle = await screen.findByTestId(`project-run-branch-toggle-${worktreeId}`);
    expect(branchToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("project-run-task-wi-auth-1")).toBeNull();

    fireEvent.click(branchToggle);
    expect(branchToggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByTestId("project-run-task-wi-auth-1")).toHaveAttribute(
      "href",
      "/work-item/wi-auth-1",
    );

    fireEvent.click(branchToggle);
    expect(branchToggle).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(screen.queryByTestId("project-run-task-wi-auth-1")).toBeNull());
  });
});
