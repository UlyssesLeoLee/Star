import { beforeEach, describe, expect, it } from "vitest";
import {
  buildInstallPathFromDrive,
  getBackendTarget,
  resolveBackendUrl,
  setBackendTarget,
} from "@/lib/backendTarget";
import {
  buildStarBranchLangGraph,
  runLangGraphTrace,
} from "@/lib/langgraph/langGraphModel";
import {
  acquireLangGraphLease,
  commitLangGraphRevision,
  langGraphLeaseKey,
  langGraphStorageKey,
  readLangGraphRevision,
  releaseLangGraphLease,
} from "@/lib/langgraph/langGraphSync";
import { buildStarSpatialGraph } from "@/lib/graph3d/graphTheory";
import { useNavStore } from "@/lib/nav/navStore";

describe("Cross-module data interoperability", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("flows Project -> Lane -> Worktree context into SpatialGraph, LangGraph Subgraph, and CAS Sync", () => {
    const nav = useNavStore.getState();
    nav.setSelectedProjectId("prj-physis");
    nav.setLaneContext("lane-002", "wt-001", "feat/cross-module");

    const updatedNav = useNavStore.getState();
    expect(updatedNav.selectedProjectId).toBe("prj-physis");
    expect(updatedNav.selectedWorktreeId).toBe("wt-001");

    // 1. Spatial 3D graph consumes Project/Lane/Worktree entities
    const spatial = buildStarSpatialGraph({
      projects: [{ id: "prj-physis", key: "PHY", name: "Physis" } as never],
      lanes: [{ id: "lane-002", project_id: "prj-physis", title: "Main Lane", name: "Main Lane", status: "active" } as never],
      worktrees: [{ id: "wt-001", project_id: "prj-physis", lane_id: "lane-002", name: "wt-001", branch: "feat/cross-module", status: "active" } as never],
      workItems: [],
      agentSessions: [],
      relations: [],
      includeModules: true,
    });
    expect(spatial.nodes.some((n) => n.id.includes("prj-physis"))).toBe(true);
    expect(spatial.nodes.some((n) => n.id.includes("wt-001"))).toBe(true);

    // 2. LangGraph builds from the same worktree context & executes nested subgraph
    const baseGraph = buildStarBranchLangGraph({
      worktreeId: updatedNav.selectedWorktreeId,
      branch: updatedNav.selectedBranch,
    });
    const childGraph = buildStarBranchLangGraph({
      worktreeId: "wt-child",
      branch: "feat/child",
    });
    const withSubgraph = {
      ...baseGraph,
      nodes: [
        baseGraph.nodes[0],
        {
          id: "sub_exec",
          label: "Nested Verification",
          kind: "subgraph" as const,
          x: 240,
          y: 160,
          width: 200,
          height: 80,
          config: { subgraph: childGraph },
        },
        baseGraph.nodes[baseGraph.nodes.length - 1],
      ],
      edges: [
        { id: "e-1", source: baseGraph.nodes[0].id, target: "sub_exec", kind: "normal" as const },
        { id: "e-2", source: "sub_exec", target: baseGraph.nodes[baseGraph.nodes.length - 1].id, kind: "normal" as const },
      ],
    };

    const ckpts = runLangGraphTrace(withSubgraph, { human_approved: true });
    expect(ckpts.length).toBeGreaterThanOrEqual(2);
    expect(ckpts.some((c) => c.activeNodeId === "sub_exec")).toBe(true);

    // 3. Lease + CAS revision sync detects stale writes without silent overwrite
    const sk = langGraphStorageKey(updatedNav.selectedWorktreeId);
    const lk = langGraphLeaseKey(updatedNav.selectedWorktreeId);
    const leaseA = acquireLangGraphLease(lk, "actor-a", 10_000, 1000);
    expect(leaseA.acquired).toBe(true);
    const leaseB = acquireLangGraphLease(lk, "actor-b", 10_000, 2000);
    expect(leaseB.acquired).toBe(false);

    const c1 = commitLangGraphRevision(sk, 0, "actor-a", withSubgraph, { human_approved: true });
    expect(c1.ok).toBe(true);
    const stale = commitLangGraphRevision(sk, 0, "actor-b", withSubgraph, { human_approved: false });
    expect(stale.ok).toBe(false);
    expect(readLangGraphRevision(sk)?.version).toBe(1);

    releaseLangGraphLease(lk, "actor-a");
  });

  it("preserves managed installPath across cloud/local backend switches", () => {
    const installPath = buildInstallPathFromDrive("d");
    setBackendTarget({
      mode: "local",
      localOrigin: "http://127.0.0.1:8081",
      installPath,
    });
    expect(resolveBackendUrl("/api/v1/auth/google")).toBe(
      "http://127.0.0.1:8081/api/v1/auth/google",
    );

    setBackendTarget({ mode: "cloud", localOrigin: "http://127.0.0.1:8081" });
    expect(resolveBackendUrl("/api/v1/auth/google")).toBe("/api/v1/auth/google");
    expect(getBackendTarget().installPath).toBe("D:\\StarBackend");
  });
});
