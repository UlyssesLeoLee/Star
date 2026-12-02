/*
@cypher schema=1 source_sha256=522ed9b9bc53cc8a140ab006d88d14bff2ef021961afade6cebb852f8002fe32
MERGE (self:File {path:"frontend/src/lib/graph3d/__tests__/graphTheory.test.ts"})
MERGE (target:File {path:"frontend/src/lib/graph3d/graphTheory.ts"})
MERGE (self)-[:IMPORTS]->(target)
MERGE (self)-[:TESTS]->(target)
@endcypher
*/
import { describe, expect, it } from "vitest";
import {
  buildStarSpatialGraph,
  compute3DLayout,
  computeBfsDistances,
  computeKCore,
  computeTarjanAnalysis,
  findMatchingSpatialNode,
  parseSpatialGraphCommand,
} from "../graphTheory";

describe("graphTheory engine", () => {
  it("keeps liveEntityCount=0 and honest empty status when store has no entities", () => {
    const graph = buildStarSpatialGraph({
      projects: [],
      lanes: [],
      worktrees: [],
      workItems: [],
      agentSessions: [],
      relations: [],
      includeModules: true,
    });

    expect(graph.metrics.hasLiveEntities).toBe(false);
    expect(graph.metrics.liveEntityCount).toBe(0);
    expect(graph.metrics.moduleNodeCount).toBeGreaterThan(20);
    expect(graph.nodes.some((n) => n.kind === "project" || n.kind === "worktree" || n.kind === "task")).toBe(false);
  });

  it("connects live Project -> Lane -> Worktree -> WorkItem & Agent hierarchy with valid VectorAddresses", () => {
    const graph = buildStarSpatialGraph({
      projects: [{ id: "p1", name: "StarCore", key: "STR" }],
      lanes: [{ id: "l1", name: "Runtime", project_id: "p1" }],
      worktrees: [{ id: "w1", name: "wt-main", project_id: "p1", lane_id: "l1", branch: "feat/3d", status: "active" }],
      workItems: [{ id: "t1", key: "STR-1", title: "3D Graph", project_id: "p1", worktree_id: "w1", status: "in_progress", priority: "p1" }],
      agentSessions: [{ id: "a1", name: "Claude-1", worktree_id: "w1", agent_kind: "claude-sonnet", status: "executing" }],
      includeModules: true,
    });

    expect(graph.metrics.hasLiveEntities).toBe(true);
    expect(graph.metrics.liveEntityCount).toBe(5);

    const prj = graph.nodes.find((n) => n.id === "project:p1");
    const lane = graph.nodes.find((n) => n.id === "lane:l1");
    const wt = graph.nodes.find((n) => n.id === "worktree:w1");
    const task = graph.nodes.find((n) => n.id === "task:t1");
    const ag = graph.nodes.find((n) => n.id === "agent:a1");

    expect(prj?.vectorAddress).toBe("1.0.0.0");
    expect(lane?.vectorAddress).toBe("1.1.0.0");
    expect(wt?.vectorAddress).toBe("1.1.1.0");
    expect(task?.vectorAddress).toBe("1.0.1.1");
    expect(ag?.kind).toBe("agent");
  });

  it("computes exact k-core coreness shells for a triangle plus pendant vertex", () => {
    // 0-1-2 triangle + pendant 3 connected only to 2
    const adj = [
      [1, 2],
      [0, 2],
      [0, 1, 3],
      [2],
    ];
    const { coreness, maxCore } = computeKCore(4, adj);
    expect(coreness).toEqual([2, 2, 2, 1]);
    expect(maxCore).toBe(2);
  });

  it("computes exact Tarjan articulation points and bridges on a dumbbell graph", () => {
    // Triangle (0,1,2) connected by single bridge edge (2-3) to triangle (3,4,5), plus isolated pair (6,7)
    const edges = [
      { index: 0, source: 0, target: 1 },
      { index: 1, source: 1, target: 2 },
      { index: 2, source: 2, target: 0 },
      { index: 3, source: 2, target: 3 }, // bridge
      { index: 4, source: 3, target: 4 },
      { index: 5, source: 4, target: 5 },
      { index: 6, source: 5, target: 3 },
      { index: 7, source: 6, target: 7 }, // bridge in comp 1
    ];
    const res = computeTarjanAnalysis(8, edges);
    expect(res.componentCount).toBe(2);
    expect(res.articulations.has(2)).toBe(true);
    expect(res.articulations.has(3)).toBe(true);
    expect(res.articulations.has(0)).toBe(false);
    expect(res.bridges.has(3)).toBe(true);
    expect(res.bridges.has(7)).toBe(true);
    expect(res.bridges.has(0)).toBe(false);
  });

  it("computes exact BFS hop distances from focus node", () => {
    const edges = [
      { source: 0, target: 1 },
      { source: 1, target: 2 },
    ];
    expect(computeBfsDistances(4, edges, 0)).toEqual([0, 1, 2, -1]);
  });

  it("produces deterministic bounded 3D coordinates across all 4 topological constructions", () => {
    const graph = buildStarSpatialGraph({
      projects: [{ id: "p1", name: "Star", key: "STR" }],
      lanes: [{ id: "l1", name: "LaneA", project_id: "p1" }],
      worktrees: [{ id: "w1", name: "wt-1", project_id: "p1", lane_id: "l1", branch: "dev", status: "active" }],
      workItems: [{ id: "t1", key: "STR-1", title: "Task", project_id: "p1", worktree_id: "w1", status: "todo", priority: "p2" }],
      agentSessions: [],
      includeModules: false,
    });

    for (const mode of ["strata", "kcore", "tarjan", "bipartite"] as const) {
      const coords = compute3DLayout(graph, mode);
      expect(coords).toHaveLength(graph.nodes.length);
      for (const [x, y, z] of coords) {
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      }
    }

    const strataCoords = compute3DLayout(graph, "strata");
    const prjIdx = graph.nodes.find((n) => n.kind === "project")!.index;
    const wtIdx = graph.nodes.find((n) => n.kind === "worktree")!.index;
    const taskIdx = graph.nodes.find((n) => n.kind === "task")!.index;
    expect(strataCoords[prjIdx][1]).toBeGreaterThan(strataCoords[wtIdx][1]);
    expect(strataCoords[wtIdx][1]).toBeGreaterThan(strataCoords[taskIdx][1]);

    const bipartiteCoords = compute3DLayout(graph, "bipartite");
    expect(bipartiteCoords[prjIdx][0]).toBeLessThan(0);
    expect(bipartiteCoords[wtIdx][0]).toBeGreaterThan(0);
  });

  it("parses GOS-style graph commands and resolves nodes by vectorAddress or shortCode", () => {
    expect(parseSpatialGraphCommand("kcore")).toEqual({ type: "topology", mode: "kcore" });
    expect(parseSpatialGraphCommand("tarjan")).toEqual({ type: "topology", mode: "tarjan" });
    expect(parseSpatialGraphCommand("bipartite")).toEqual({ type: "topology", mode: "bipartite" });
    expect(parseSpatialGraphCommand("split")).toEqual({ type: "view", mode: "split" });
    expect(parseSpatialGraphCommand("open kanban")).toEqual({ type: "open", query: "kanban" });
    expect(parseSpatialGraphCommand("node 1.1.1.0")).toEqual({ type: "focus", query: "1.1.1.0" });

    const graph = buildStarSpatialGraph({
      projects: [{ id: "p1", name: "Star", key: "STR" }],
      lanes: [{ id: "l1", name: "L1", project_id: "p1" }],
      worktrees: [{ id: "w1", name: "wt-alpha", project_id: "p1", lane_id: "l1", branch: "main", status: "active" }],
      workItems: [],
      agentSessions: [],
      includeModules: true,
    });

    expect(findMatchingSpatialNode(graph, "1.1.1.0")?.id).toBe("worktree:w1");
    expect(findMatchingSpatialNode(graph, "KB")?.href).toBe("/kanban");
  });
});
