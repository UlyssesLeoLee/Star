// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/kanban",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { ProjectSwitcher } from "./ProjectSwitcher";
import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";

describe("ProjectSwitcher (Global & Kanban Project Selector)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useStore.setState({
      projects: [],
      worktrees: [],
      workItems: [],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
    });
    useNavStore.setState({
      selectedProjectId: "",
      selectedLaneId: "lane-old",
      selectedWorktreeId: "wt-old",
      selectedBranch: "feat/old",
    });
  });

  it("lists projects, switches active selectedProjectId to A2A办公软件, and clears stale branch context", () => {
    const p1 = useStore.getState().addProject({ name: "核心研发", key: "CORE", visibility: "private" });
    const p2 = useStore.getState().addProject({ name: "A2A办公软件", key: "A2AO", visibility: "private" });
    useNavStore.getState().setSelectedProjectId(p1.id);
    useNavStore.getState().setLaneContext("lane-1", "wt-1", "feat/core");

    render(<ProjectSwitcher />);
    const trigger = screen.getByTestId("global-project-switcher-trigger");
    expect(trigger.textContent).toContain("核心研发");

    fireEvent.click(trigger);
    expect(screen.getByTestId("global-project-switcher-menu")).toBeTruthy();

    fireEvent.click(screen.getByTestId(`global-project-switcher-option-${p2.id}`));

    expect(useNavStore.getState().selectedProjectId).toBe(p2.id);
    // Switching project resets stale lane/worktree/branch from previous project
    expect(useNavStore.getState().selectedLaneId).toBe("");
    expect(useNavStore.getState().selectedWorktreeId).toBe("");
    expect(useNavStore.getState().selectedBranch).toBe("");
    // Switching also auto-syncs the project canvas
    expect(useStore.getState().canvases.some((c) => c.ref_id === p2.id)).toBe(true);
  });

  it("supports switching to cross-project '全部项目' view and quick-creating a project inline", () => {
    render(<ProjectSwitcher compact testId="kanban-project-switcher" />);

    fireEvent.click(screen.getByTestId("kanban-project-switcher-trigger"));
    fireEvent.click(screen.getByTestId("kanban-project-switcher-quick-create-btn"));

    fireEvent.change(screen.getByTestId("kanban-project-switcher-create-name"), {
      target: { value: "A2A办公软件" },
    });
    fireEvent.change(screen.getByTestId("kanban-project-switcher-create-key"), {
      target: { value: "A2AO" },
    });
    fireEvent.click(screen.getByTestId("kanban-project-switcher-create-submit"));

    const created = useStore.getState().projects.find((p) => p.name === "A2A办公软件");
    expect(created).toBeTruthy();
    expect(created?.key).toBe("A2AO");
    expect(useNavStore.getState().selectedProjectId).toBe(created?.id);

    // Switch back to All Projects ("")
    fireEvent.click(screen.getByTestId("kanban-project-switcher-trigger"));
    fireEvent.click(screen.getByTestId("kanban-project-switcher-option-all"));
    expect(useNavStore.getState().selectedProjectId).toBe("");
  });
});
