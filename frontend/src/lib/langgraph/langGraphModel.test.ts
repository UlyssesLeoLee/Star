/*
@cypher schema=1 source_sha256=60dbe4582b9731128bf0e9a1e00103dec2383a8670472237db013e699dd12222
MERGE (self:File {path:"frontend/src/lib/langgraph/langGraphModel.test.ts"})
MERGE (suite:Symbol {id:"frontend/src/lib/langgraph/langGraphModel.test.ts::langGraphModel",kind:"suite"})
MERGE (model:File {path:"frontend/src/lib/langgraph/langGraphModel.ts"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(model)
MERGE (suite)-[:TESTS]->(model)
@endcypher
*/

import { describe, expect, it } from "vitest";
import {
  buildStarBranchLangGraph,
  exportLangGraphToJson,
  exportLangGraphToPython,
  importLangGraphFromJson,
  importLangGraphFromPython,
  runLangGraphTrace,
} from "./langGraphModel";

describe("langGraphModel", () => {
  it("builds a cyclic StateGraph with START, END, conditional edges, and human gate", () => {
    const graph = buildStarBranchLangGraph({
      worktreeId: "wt-alpha",
      branch: "feat/alpha",
    });
    expect(graph.nodes.some((n) => n.kind === "start")).toBe(true);
    expect(graph.nodes.some((n) => n.kind === "end")).toBe(true);
    expect(graph.nodes.some((n) => n.kind === "human_gate")).toBe(true);
    expect(graph.edges.filter((e) => e.kind === "conditional")).toHaveLength(2);
    expect(
      graph.edges.some((e) => e.source === "agent_fix" && e.target === "run_tests"),
    ).toBe(true);
  });

  it("traces cyclic retry loop and interrupts at human_gate until approved", () => {
    const graph = buildStarBranchLangGraph();
    const interruptedTrace = runLangGraphTrace(graph, {
      test_passed: false,
      human_approved: false,
    });
    expect(interruptedTrace.some((c) => c.activeNodeId === "agent_fix")).toBe(true);
    const lastInterrupted = interruptedTrace[interruptedTrace.length - 1];
    expect(lastInterrupted.activeNodeId).toBe("human_approval");
    expect(lastInterrupted.status).toBe("interrupted");

    const completedTrace = runLangGraphTrace(graph, {
      test_passed: true,
      human_approved: true,
    });
    expect(completedTrace.some((c) => c.activeNodeId === "agent_fix")).toBe(false);
    const lastCompleted = completedTrace[completedTrace.length - 1];
    expect(lastCompleted.activeNodeId).toBe("__end__");
    expect(lastCompleted.status).toBe("completed");
  });

  it("exports to Python StateGraph and imports back with conditional edges", () => {
    const graph = buildStarBranchLangGraph();
    const py = exportLangGraphToPython(graph);
    expect(py).toContain("StateGraph(AgentState)");
    expect(py).toContain("builder.add_conditional_edges");
    expect(py).toContain('interrupt_before=["human_approval"]');

    const parsed = importLangGraphFromPython(py);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.graph.nodes.some((n) => n.id === "agent_coder")).toBe(true);
      expect(parsed.graph.edges.some((e) => e.kind === "conditional")).toBe(true);
    }
  });

  it("validates and auto-layouts imported JSON", () => {
    const graph = buildStarBranchLangGraph();
    const raw = exportLangGraphToJson({
      ...graph,
      nodes: graph.nodes.map(({ x: _x, y: _y, ...rest }) => rest as typeof graph.nodes[number]),
    });
    const parsed = importLangGraphFromJson(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.graph.nodes[0].x).toBe(60);
    }
    const invalid = importLangGraphFromJson("{bad json");
    expect(invalid.ok).toBe(false);
  });

  it("executes nested subgraph nodes and propagates child state & interrupts", () => {
    const base = buildStarBranchLangGraph();
    const childGraph = {
      ...base,
      id: "child-sub",
      nodes: [
        base.nodes[0],
        {
          id: "sub_gate",
          label: "Child Gate",
          kind: "human_gate" as const,
          x: 200,
          y: 120,
          width: 200,
          height: 80,
          config: { conditionKey: "human_approved" },
        },
        base.nodes[base.nodes.length - 1],
      ],
      edges: [
        { id: "e1", source: base.nodes[0].id, target: "sub_gate", kind: "normal" as const },
        { id: "e2", source: "sub_gate", target: base.nodes[base.nodes.length - 1].id, kind: "normal" as const },
      ],
    };

    const parentGraph = {
      ...base,
      nodes: [
        base.nodes[0],
        {
          id: "sub_node",
          label: "Subgraph Step",
          kind: "subgraph" as const,
          x: 220,
          y: 120,
          width: 200,
          height: 80,
          config: { subgraph: childGraph },
        },
        base.nodes[base.nodes.length - 1],
      ],
      edges: [
        { id: "p1", source: base.nodes[0].id, target: "sub_node", kind: "normal" as const },
        { id: "p2", source: "sub_node", target: base.nodes[base.nodes.length - 1].id, kind: "normal" as const },
      ],
    };

    const interrupted = runLangGraphTrace(parentGraph, { human_approved: false });
    expect(interrupted[interrupted.length - 1].status).toBe("interrupted");

    const completed = runLangGraphTrace(parentGraph, { human_approved: true });
    expect(completed[completed.length - 1].status).toBe("completed");
  });
});
