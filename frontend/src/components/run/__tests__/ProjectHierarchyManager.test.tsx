import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProjectRunTree } from "../ProjectRunTree";
import { I18nProvider } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";

const mockClient = {
  listProjects: vi.fn().mockResolvedValue({ rows: [], nextCursor: null }),
  createLane: vi.fn().mockResolvedValue({
    lane_id: "11111111-1111-4111-8111-111111111111",
    project_id: "22222222-2222-4222-8222-222222222222",
    name: "lane-api",
    lock_version: 1,
    repository_binding: null,
    branch_binding: null,
  }),
  createWorktreeBranch: vi.fn().mockResolvedValue({
    worktree_id: "33333333-3333-4333-8333-333333333333",
    branch: "feat/gitgit-branch",
    checked_out: true,
  }),
};

let mockSession: { status: string; client: typeof mockClient | null; message?: string } = {
  status: "fallback",
  client: null,
};

vi.mock("@/lib/run/runDirectorySession", () => ({
  useRunDirectory: () => mockSession,
}));

vi.mock("@/lib/run/useFallbackRunDirectory", () => ({
  useFallbackRunDirectory: () => {},
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/worktree",
}));

describe("ProjectRunTree & ProjectHierarchyManagerModal", () => {
  beforeEach(() => {
    mockSession = { status: "fallback", client: null };
    vi.clearAllMocks();
    useStore.setState({
      projects: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          tenant_id: "t-1",
          key: "STR",
          name: "Star Core",
          visibility: "private",
          owner_id: "u-1",
          member_count: 1,
          created_at: new Date().toISOString(),
        },
      ],
      lanes: [
        {
          id: "lane-1",
          tenant_id: "t-1",
          project_id: "22222222-2222-4222-8222-222222222222",
          name: "default-lane",
          created_at: new Date().toISOString(),
        },
      ],
      worktrees: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          tenant_id: "t-1",
          project_id: "22222222-2222-4222-8222-222222222222",
          lane_id: "lane-1",
          name: "wt-main",
          branch: "main",
          base_branch: "main",
          status: "active",
          lock_version: 1,
          last_event_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        },
      ],
    });
    useNavStore.setState({
      selectedProjectId: "22222222-2222-4222-8222-222222222222",
      selectedLaneId: "lane-1",
      selectedWorktreeId: "33333333-3333-4333-8333-333333333333",
      selectedBranch: "main",
    });
  });

  it("opens Project/Lane/Worktree/Branch manager when clicking header button and creates local items", () => {
    render(<I18nProvider><ProjectRunTree collapsed={false} /></I18nProvider>);
    fireEvent.click(screen.getByTestId("project-nav-manage-btn"));
    expect(screen.getByTestId("project-hierarchy-manager-modal")).toBeInTheDocument();

    // Create Project
    fireEvent.change(screen.getByTestId("hierarchy-project-name"), { target: { value: "GitGit Sync" } });
    fireEvent.click(screen.getByTestId("hierarchy-project-create-btn"));
    expect(useStore.getState().projects.some((p) => p.name === "GitGit Sync")).toBe(true);

    // Switch to Lane tab & create Lane
    fireEvent.click(screen.getByTestId("hierarchy-tab-lane"));
    fireEvent.change(screen.getByTestId("hierarchy-lane-name"), { target: { value: "release-lane" } });
    fireEvent.click(screen.getByTestId("hierarchy-lane-create-btn"));
    expect(useStore.getState().lanes.some((l) => l.name === "release-lane")).toBe(true);

    // Switch to Worktree tab & create Worktree
    fireEvent.click(screen.getByTestId("hierarchy-tab-worktree"));
    fireEvent.change(screen.getByTestId("hierarchy-worktree-name"), { target: { value: "wt-dev" } });
    fireEvent.change(screen.getByTestId("hierarchy-worktree-branch"), { target: { value: "feat/dev" } });
    fireEvent.click(screen.getByTestId("hierarchy-worktree-create-btn"));
    expect(useStore.getState().worktrees.some((w) => w.name === "wt-dev" && w.branch === "feat/dev")).toBe(true);
  });

  it("calls client.createWorktreeBranch in authenticated host mode", async () => {
    mockSession = { status: "ready", client: mockClient };
    render(<I18nProvider><ProjectRunTree collapsed={false} /></I18nProvider>);
    fireEvent.click(screen.getByTestId("project-nav-manage-btn"));
    fireEvent.click(screen.getByTestId("hierarchy-tab-branch"));
    fireEvent.change(screen.getByTestId("hierarchy-branch-name"), { target: { value: "feat/gitgit-branch" } });
    fireEvent.click(screen.getByTestId("hierarchy-branch-create-btn"));

    await waitFor(() => {
      expect(mockClient.createWorktreeBranch).toHaveBeenCalledWith(
        "33333333-3333-4333-8333-333333333333",
        "feat/gitgit-branch",
        "main",
        true,
      );
    });
    expect(useNavStore.getState().selectedBranch).toBe("feat/gitgit-branch");
  });
});
