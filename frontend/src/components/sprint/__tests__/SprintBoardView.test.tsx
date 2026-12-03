import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SprintBoardView } from "../SprintBoardView";
import { useStore } from "@/lib/store";

vi.mock("@/lib/run/runDirectorySession", () => ({
  useRunDirectory: () => ({ status: "fallback", client: null, focus: null }),
}));

describe("SprintBoardView unified Backlog task creation", () => {
  beforeEach(() => {
    useStore.setState({
      projects: [
        {
          id: "prj-1",
          tenant_id: "tenant-1",
          key: "STR",
          name: "Star",
          visibility: "private",
          owner_id: "usr-1",
          member_count: 1,
          created_at: new Date().toISOString(),
        },
      ],
      sprints: [],
      workItems: [],
    });
  });

  it("opens unified WorkItemDetailDrawer when clicking 添加 Backlog without onRequestNewBacklog prop", () => {
    render(<SprintBoardView projectId="prj-1" />);
    const addBtn = screen.getByTestId("sprint-backlog-add-card");
    fireEvent.click(addBtn);

    expect(screen.getByTestId("work-item-drawer-panel")).toBeInTheDocument();
    expect(screen.getByText(/NEW · Backlog/)).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("work-item-drawer-title"), {
      target: { value: "统一任务卡测试" },
    });
    fireEvent.click(screen.getByTestId("work-item-drawer-create"));

    const created = useStore.getState().workItems.find((w) => w.title === "统一任务卡测试");
    expect(created).toBeDefined();
    expect(created?.status).toBe("todo");
    expect(created?.sprint_id).toBeUndefined();
  });

  it("delegates to onRequestNewBacklog when provided (e.g. KanbanPage)", () => {
    const onRequestNewBacklog = vi.fn();
    render(<SprintBoardView projectId="prj-1" onRequestNewBacklog={onRequestNewBacklog} />);
    fireEvent.click(screen.getByTestId("sprint-backlog-add-card"));
    expect(onRequestNewBacklog).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("work-item-drawer-panel")).not.toBeInTheDocument();
  });
});
