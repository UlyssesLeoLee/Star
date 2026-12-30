// SPDX-License-Identifier: MIT OR Apache-2.0
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TaskStatusLamp, getTaskStatusLampMeta } from "./TaskStatusLamp";
import { useLangGraphRuntimeStore } from "@/lib/langgraph/starLangGraphOrchestrator";

describe("TaskStatusLamp (Agent-style LED status indicator)", () => {
  beforeEach(() => {
    useLangGraphRuntimeStore.setState({ threads: {} });
  });

  it("maps every work item status to a distinct semantic lamp color and pulse state", () => {
    const todo = getTaskStatusLampMeta("todo");
    const running = getTaskStatusLampMeta("in_progress");
    const review = getTaskStatusLampMeta("review");
    const blocked = getTaskStatusLampMeta("blocked");
    const done = getTaskStatusLampMeta("done");
    const wontfix = getTaskStatusLampMeta("wontfix");

    expect(todo.toneKey).toBe("idle");
    expect(todo.pulse).toBe(false);

    expect(running.toneKey).toBe("running");
    expect(running.pulse).toBe(true);

    expect(review.toneKey).toBe("review");
    expect(review.pulse).toBe(true);

    expect(blocked.toneKey).toBe("blocked");
    expect(blocked.pulse).toBe(true);

    expect(done.toneKey).toBe("done");
    expect(done.pulse).toBe(false);

    expect(wontfix.toneKey).toBe("archived");
    expect(wontfix.pulse).toBe(false);

    // Ensure all 6 states have distinct LED colors
    const colors = new Set([
      todo.color,
      running.color,
      review.color,
      blocked.color,
      done.color,
      wontfix.color,
    ]);
    expect(colors.size).toBe(6);
  });

  it("renders accessible status lamp and elevates to live LangGraph interrupted/running state", () => {
    const { rerender } = render(<TaskStatusLamp status="todo" workItemId="wi-lamp-1" />);
    const lamp = screen.getByTestId("task-status-lamp-wi-lamp-1");
    expect(lamp).toHaveAttribute("data-status-lamp", "idle");

    const now = new Date().toISOString();
    useLangGraphRuntimeStore.setState({
      threads: {
        "t-lamp-1": {
          threadId: "t-lamp-1",
          graphId: "g1",
          name: "Flow",
          source: "work_item",
          status: "interrupted",
          workItemId: "wi-lamp-1",
          executorActorId: "bot-1",
          governanceProfile: "professional",
          activeNodeId: "human_approval",
          graph: {
            id: "g1",
            name: "Flow",
            entryNodeId: "n1",
            nodes: [],
            edges: [],
            initialState: {},
          },
          state: {},
          checkpoints: [],
          revision: 1,
          createdAt: now,
          updatedAt: now,
        },
      },
    });

    rerender(<TaskStatusLamp status="todo" workItemId="wi-lamp-1" />);
    expect(screen.getByTestId("task-status-lamp-wi-lamp-1")).toHaveAttribute(
      "data-status-lamp",
      "review",
    );
  });
});
