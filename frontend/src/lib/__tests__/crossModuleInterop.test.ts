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
import { useStore } from "@/lib/store";
import { useNemaStore } from "@/lib/nema/nemaStore";
import { searchAll } from "@/lib/search/globalSearch";
import { useCollaborationCoordinator } from "@/lib/exclusion/collaborationCoordinator";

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

  it("projects Kanban workItems onto Canvas elements and promotes .nema tasks into Backlog", async () => {
    const main = useStore.getState();
    const wid = main.addWorkItem({
      tenant_id: "ten-test",
      project_id: "prj-test",
      title: "跨模块看板任务卡片",
      kind: "task",
      status: "todo",
      priority: "p1",
      reporter_id: "usr-001",
      labels: ["cross-module"],
    });
    const canvasId = main.canvases[0]?.id ?? "cvs-test";
    const cardId = `el-wi-${wid}`;
    main.addCanvasElement({
      id: cardId,
      canvas_id: canvasId,
      kind: "work_item_card",
      x: 160,
      y: 120,
      width: 220,
      height: 100,
      rotation: 0,
      z_index: 1,
      content: { work_item_id: wid },
      locked: false,
      hidden: false,
      created_by: "usr-001",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const storedCard = useStore
      .getState()
      .canvasElements.find((el) => el.id === cardId);
    expect(storedCard?.kind).toBe("work_item_card");
    expect(storedCard?.content.work_item_id).toBe(wid);

    // .nema task -> Backlog (status: "todo", sprint_id: undefined)
    useNemaStore.setState({
      nemaTasks: [
        {
          id: "nema-cross-1",
          filePath: "src/core/scheduler.rs",
          nemaPath: "src/core/scheduler.rs.nema",
          title: "调度器死锁修复 (.nema)",
          editors: ["Alice", "Bob"],
          source: [
            "@what 调度器死锁修复 (.nema)",
            "@why 避免多代理并发阻塞",
            "@how 加锁顺序统一",
            "@where src/core/scheduler.rs",
            "@who Alice, Bob",
          ].join("\n"),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    });
    const promotedId = await useNemaStore
      .getState()
      .openNemaAsStarTask("nema-cross-1", { status: "todo" });
    expect(promotedId).toBeTruthy();
    const promotedWi = useStore
      .getState()
      .workItems.find((w) => w.id === promotedId);
    expect(promotedWi?.status).toBe("todo");
    expect(promotedWi?.sprint_id).toBeUndefined();
    expect(promotedWi?.title).toContain("调度器死锁修复");
  });

  it("deduplicates addWorkItem by id and recovers orphaned .nema links after deletion", async () => {
    const main = useStore.getState();
    const fixedId = "wi-dedup-001";
    main.addWorkItem({
      id: fixedId,
      tenant_id: "ten-test",
      project_id: "prj-test",
      title: "初始缺陷标题",
      kind: "bug",
      status: "todo",
      priority: "p1",
      reporter_id: "usr-001",
      labels: ["defect"],
    });
    main.addWorkItem({
      id: fixedId,
      tenant_id: "ten-test",
      project_id: "prj-test",
      title: "更新后的缺陷标题",
      kind: "bug",
      status: "in_progress",
      priority: "p0",
      reporter_id: "usr-001",
      labels: ["defect"],
    });
    const matches = useStore.getState().workItems.filter((w) => w.id === fixedId);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.title).toBe("更新后的缺陷标题");
    expect(matches[0]?.status).toBe("in_progress");

    // Orphan .nema link recovery: delete linked WorkItem, then re-promote cleanly
    useNemaStore.setState({
      nemaTasks: [
        {
          id: "nema-orphan-1",
          filePath: "src/app/router.ts",
          nemaPath: "src/app/router.ts.nema",
          title: "路由守卫重构",
          editors: ["Alice"],
          workItemId: fixedId,
          source: "@what 路由守卫重构\n@where src/app/router.ts",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    });
    useStore.getState().removeWorkItem(fixedId);
    const recreatedId = await useNemaStore.getState().openNemaAsStarTask("nema-orphan-1");
    expect(recreatedId).toBeTruthy();
    expect(recreatedId).not.toBe(fixedId);
    expect(useStore.getState().workItems.some((w) => w.id === recreatedId)).toBe(true);
  });

  it("routes global search worktree hits to /worktree/<id>/group and tracks Exclusion conflicts for Inbox/Header", () => {
    const res = searchAll("wt-001");
    const wtHit = res.groups.flatMap((g) => g.hits).find((h) => h.type === "worktree");
    expect(wtHit?.href).toMatch(/^\/worktree\/.+\/group$/);

    useCollaborationCoordinator.setState({
      humanLeases: [],
      conflicts: [],
      revisions: {},
    });
    const coord = useCollaborationCoordinator.getState();
    coord.submitHumanDraftProposal({
      resourceKey: "canvas:cvs-001",
      actorId: "u-1",
      actorName: "Alice",
      expectedRevision: 0,
      summary: "移动节点 A",
      contentDigest: "digest-1",
      nowMs: 1000,
    });
    const sealed = coord.submitHumanDraftProposal({
      resourceKey: "canvas:cvs-001",
      actorId: "u-2",
      actorName: "Bob",
      expectedRevision: 0,
      summary: "并发修改节点 A",
      contentDigest: "digest-2",
      nowMs: 1500,
    });
    expect(sealed.ok).toBe(false);
    expect(
      useCollaborationCoordinator
        .getState()
        .conflicts.filter((c) => c.status === "unread"),
    ).toHaveLength(1);
    if (!sealed.ok) {
      useCollaborationCoordinator
        .getState()
        .resolveConflict(sealed.conflict.conflictId, "keep_server");
    }
    expect(
      useCollaborationCoordinator
        .getState()
        .conflicts.filter((c) => c.status === "unread"),
    ).toHaveLength(0);
  });
});
