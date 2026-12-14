/*
@cypher schema=1 source_sha256=6527f4981a4f05bdf7dd69c1b27f6d15d0a7ff28360d24f60bfe3f42460a7910
MERGE (self:File {path:"frontend/src/components/canvas/LangGraphCanvas.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/canvas/LangGraphCanvas.test.tsx::LangGraphCanvas",kind:"suite"})
MERGE (comp:File {path:"frontend/src/components/canvas/LangGraphCanvas.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(comp)
MERGE (suite)-[:TESTS]->(comp)
@endcypher
*/

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { LangGraphCanvas } from "./LangGraphCanvas";
import {
  acquireLangGraphLease,
  commitLangGraphRevision,
  langGraphLeaseKey,
  langGraphStorageKey,
} from "@/lib/langgraph/langGraphSync";
import { buildStarBranchLangGraph } from "@/lib/langgraph/langGraphModel";

describe("LangGraphCanvas", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it("renders infinite SVG world, minimap, cyclic nodes/edges, and honest runtime badge", () => {
    render(<LangGraphCanvas context={{ worktreeId: "wt-bfs", branch: "feat/bfs" }} />);
    expect(screen.getByTestId("langgraph-svg-world")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-world-group")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-minimap")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-node-__start__")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-node-route_verify")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-node-agent_fix")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-edge-e-route-fix")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-runtime-badge").textContent).toContain(
      "未连接远端 Runtime",
    );
  });

  it("supports zooming, adding nodes, stepping through checkpoints, and approving human_gate", () => {
    render(<LangGraphCanvas />);
    fireEvent.click(screen.getByTestId("langgraph-zoom-in"));
    expect(screen.getByTestId("langgraph-zoom-reset").textContent).toBe("88%");

    fireEvent.click(screen.getByTestId("langgraph-add-agent"));
    expect(screen.getByTestId("langgraph-node-agent_9")).toBeInTheDocument();

    // Step forward until human_approval interrupt
    for (let i = 0; i < 8; i += 1) {
      const btn = screen.getByTestId("langgraph-step-forward");
      if ((btn as HTMLButtonElement).disabled) break;
      fireEvent.click(btn);
    }
    const resumeBtn = screen.getByTestId("langgraph-approve-resume");
    expect(resumeBtn).toBeInTheDocument();
    fireEvent.click(resumeBtn);
    expect(screen.getByTestId("langgraph-exec-bar").textContent).toContain("到达 __end__");
  });

  it("imports Python StateGraph code onto the infinite canvas", () => {
    render(<LangGraphCanvas />);
    fireEvent.click(screen.getByTestId("langgraph-inspector-tab-code"));
    const textarea = screen.getByTestId("langgraph-code-textarea");
    fireEvent.change(textarea, {
      target: {
        value: `
builder = StateGraph(AgentState)
builder.add_node("planner", planner_fn)
builder.add_node("executor", executor_fn)
builder.add_edge(START, "planner")
builder.add_edge("planner", "executor")
builder.add_edge("executor", END)
`,
      },
    });
    fireEvent.click(screen.getByTestId("langgraph-apply-code"));
    expect(screen.getByTestId("langgraph-node-planner")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-node-executor")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("langgraph-restore-default"));
    expect(screen.getByTestId("langgraph-node-route_verify")).toBeInTheDocument();
  });

  it("surfaces lease contention, CAS conflict banner, and cross-module links", () => {
    acquireLangGraphLease(langGraphLeaseKey("wt-mx"), "other-tab", 30_000);
    render(
      <LangGraphCanvas
        context={{ worktreeId: "wt-mx", branch: "feat/mx" }}
        workItems={[{ id: "wi-101", title: "BFS 环检测", status: "doing" }]}
        agentSessions={[{ id: "ag-1", name: "Agent A", status: "running" }]}
      />,
    );
    expect(screen.getByTestId("langgraph-lease-locked").textContent).toContain("other-tab");
    expect(screen.getByTestId("langgraph-cross-module").textContent).toContain("BFS 环检测");
    expect(screen.getByTestId("langgraph-cross-module").textContent).toContain("Agent A");

    // Simulate another tab committing a newer revision concurrently
    const remoteGraph = buildStarBranchLangGraph({ worktreeId: "wt-mx" });
    commitLangGraphRevision(langGraphStorageKey("wt-mx"), 0, "other-tab", remoteGraph, {
      test_passed: true,
    });
    fireEvent.click(screen.getByTestId("langgraph-add-agent"));
    expect(screen.getByTestId("langgraph-conflict-banner")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("langgraph-conflict-keep-remote"));
    expect(screen.queryByTestId("langgraph-conflict-banner")).toBeNull();

    // Cross-module links preserve worktree context
    const nemaLink = screen.getByRole("link", { name: "协同文档 (.nema)" });
    expect(nemaLink).toHaveAttribute("href", "/nema?worktree=wt-mx");
  });

  it("supports bounded Undo and Redo on graph mutations", () => {
    render(<LangGraphCanvas context={{ worktreeId: "wt-undo" }} />);
    expect(screen.getByTestId("langgraph-undo")).toBeDisabled();
    fireEvent.click(screen.getByTestId("langgraph-add-agent"));
    expect(screen.getByTestId("langgraph-node-agent_9")).toBeInTheDocument();
    expect(screen.getByTestId("langgraph-undo")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("langgraph-undo"));
    expect(screen.queryByTestId("langgraph-node-agent_9")).toBeNull();
    expect(screen.getByTestId("langgraph-redo")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("langgraph-redo"));
    expect(screen.getByTestId("langgraph-node-agent_9")).toBeInTheDocument();
  });
});
