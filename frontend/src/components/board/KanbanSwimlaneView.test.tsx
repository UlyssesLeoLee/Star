// SPDX-License-Identifier: MIT OR Apache-2.0
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Identity, WorkItem } from "@/types/ids";
import { KanbanSwimlaneView } from "./KanbanSwimlaneView";

const IDENTITIES: Identity[] = [
  {
    id: "usr-1",
    tenant_id: "ten-1",
    email: "alice@star.dev",
    display_name: "Alice",
    provider: "google",
    status: "active",
    mfa_enabled: false,
  },
];

const ITEMS: WorkItem[] = [
  {
    id: "wi-1",
    tenant_id: "ten-1",
    project_id: "prj-1",
    key: "STAR-1",
    title: "修复安全隔离边界",
    description: "",
    kind: "bug",
    status: "todo",
    priority: "p0",
    assignee_id: "usr-1",
    reporter_id: "usr-1",
    labels: [],
    branch_name: "feat/security-hardening",
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  },
  {
    id: "wi-2",
    tenant_id: "ten-1",
    project_id: "prj-1",
    key: "STAR-2",
    title: "完善泳道视图交互",
    description: "",
    kind: "story",
    status: "in_progress",
    priority: "p1",
    reporter_id: "usr-1",
    labels: [],
    created_at: "2026-12-26T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  },
];

describe("KanbanSwimlaneView", () => {
  it("groups cards by priority/assignee/branch/wtm, collapses lanes, and handles click & drag-drop", () => {
    const onTransition = vi.fn();
    const onWorkItemClick = vi.fn();
    render(
      <KanbanSwimlaneView
        workItems={ITEMS}
        identities={IDENTITIES}
        onTransition={onTransition}
        onWorkItemClick={onWorkItemClick}
      />,
    );

    // Default: priority swimlanes
    expect(screen.getByTestId("swimlane-row-prio-p0")).toBeInTheDocument();
    expect(screen.getByTestId("swimlane-card-wi-1")).toBeInTheDocument();

    // Click card opens detail
    fireEvent.click(screen.getByTestId("swimlane-card-wi-1"));
    expect(onWorkItemClick).toHaveBeenCalledWith(ITEMS[0]);

    // Collapse P0 lane hides card
    fireEvent.click(screen.getByTestId("swimlane-toggle-prio-p0"));
    expect(screen.queryByTestId("swimlane-card-wi-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("swimlane-toggle-prio-p0"));
    expect(screen.getByTestId("swimlane-card-wi-1")).toBeInTheDocument();

    // Drag & drop wi-1 into in_progress cell triggers transition
    const cell = screen.getByTestId("swimlane-cell-prio-p0-in_progress");
    fireEvent.drop(cell, {
      dataTransfer: { getData: () => "wi-1" },
    });
    expect(onTransition).toHaveBeenCalledWith("wi-1", "in_progress");

    // Switch grouping to assignee, branch, wtm
    fireEvent.click(screen.getByTestId("swimlane-group-assignee"));
    expect(screen.getByTestId("swimlane-row-assignee-usr-1")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("swimlane-group-branch"));
    expect(screen.getByTestId("swimlane-row-branch-feat/security-hardening")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("swimlane-group-wtm"));
    expect(screen.getByTestId("swimlane-row-wtm-W")).toBeInTheDocument();
    expect(screen.getByTestId("swimlane-row-wtm-T")).toBeInTheDocument();
  });
});
