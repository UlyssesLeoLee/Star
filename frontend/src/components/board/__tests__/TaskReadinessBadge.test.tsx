// SPDX-License-Identifier: MIT OR Apache-2.0
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  mapWorkItemStatusToOrdinary,
  TaskReadinessBadge,
} from "../TaskReadinessBadge";

describe("TaskReadinessBadge", () => {
  it("maps work item statuses to Level-0 plain-language ordinary statuses", () => {
    expect(mapWorkItemStatusToOrdinary("todo")).toBe("ready");
    expect(mapWorkItemStatusToOrdinary("in_progress")).toBe("ready");
    expect(mapWorkItemStatusToOrdinary("review")).toBe("needs_attention");
    expect(mapWorkItemStatusToOrdinary("blocked")).toBe("blocked");
    expect(mapWorkItemStatusToOrdinary("done")).toBe("completed");
  });

  it("renders non-color symbol and actionable tooltip without raw ISO codes", () => {
    render(
      <TaskReadinessBadge
        status="blocked"
        nextAction="请补充必要的验证证据后重试"
      />,
    );
    const badge = screen.getByTestId("task-readiness-badge");
    expect(badge.textContent).toContain("■");
    expect(badge.textContent).toContain("阻塞");
    expect(badge.getAttribute("title")).toBe("请补充必要的验证证据后重试");
  });
});
