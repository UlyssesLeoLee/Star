// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { UnifiedCanvasInspector } from "./UnifiedCanvasStudioPanels";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import type { CanvasElement } from "@/types/ids";

describe("UnifiedCanvasInspector security and scoping invariants", () => {
  beforeEach(() => {
    useStore.setState({
      workItems: [
        {
          id: "wi-1",
          tenant_id: "ten-1",
          project_id: "prj-a",
          key: "A2A-1",
          title: "Project A Task",
          kind: "task",
          status: "todo",
          priority: "p2",
          reporter_id: "usr-1",
          labels: [],
          created_at: "2026-12-26T00:00:00Z",
          updated_at: "2026-12-26T00:00:00Z",
        },
        {
          id: "wi-2",
          tenant_id: "ten-1",
          project_id: "prj-b",
          key: "OTH-1",
          title: "Other Project Task",
          kind: "task",
          status: "todo",
          priority: "p2",
          reporter_id: "usr-1",
          labels: [],
          created_at: "2026-12-26T00:00:00Z",
          updated_at: "2026-12-26T00:00:00Z",
        },
      ],
      worktrees: [],
      agentSessions: [],
    });
    useGitModuleStore.setState({
      repos: [
        {
          id: "r-1",
          fullName: "UlyssesLeoLee/a2a-office",
          htmlUrl: "https://github.com/UlyssesLeoLee/a2a-office",
          visibility: "private",
          defaultBranch: "main",
          branches: ["main"],
          createdAt: "2026-12-26T00:00:00Z",
        },
      ],
      logs: [],
    });
  });

  it("disables GitHub branch creation form when readOnly=true", () => {
    render(
      <UnifiedCanvasInspector
        selectedElement={null}
        activeSection="git"
        onChangeSection={vi.fn()}
        readOnly
        flowResult={null}
        onRunFlow={vi.fn()}
        onFocusElement={vi.fn()}
        onOpenWorkItem={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("inspector-create-branch-btn")).toBeDisabled();
  });

  it("does not fabricate unrelated tasks when an Agent node has zero assigned tasks", () => {
    const agentEl: CanvasElement = {
      id: "el-agent-1",
      canvas_id: "c-1",
      kind: "agent_cursor",
      x: 0,
      y: 0,
      width: 200,
      height: 70,
      rotation: 0,
      z_index: 1,
      content: { text: "Claude Code Bot", bot_id: "bot-claude" },
      locked: false,
      hidden: false,
      created_by: "usr-1",
      created_at: "2026-12-26T00:00:00Z",
      updated_at: "2026-12-26T00:00:00Z",
    };

    render(
      <UnifiedCanvasInspector
        selectedElement={agentEl}
        activeSection="agent"
        onChangeSection={vi.fn()}
        activeProjectId="prj-a"
        readOnly={false}
        flowResult={null}
        onRunFlow={vi.fn()}
        onFocusElement={vi.fn()}
        onUpdateElementContent={vi.fn()}
        onOpenWorkItem={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("当前 Agent 暂无已指派任务。")).toBeInTheDocument();
    expect(screen.queryByText("Other Project Task")).toBeNull();

    // Assigning a task from activeProjectId immediately links it to the Agent
    fireEvent.change(screen.getByLabelText("指派项目任务给该 Agent"), {
      target: { value: "wi-1" },
    });
    expect(useStore.getState().workItems.find((w) => w.id === "wi-1")?.assignee_id).toBe(
      "bot-claude",
    );
  });
});
