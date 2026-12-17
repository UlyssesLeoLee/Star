import { beforeEach, describe, expect, it } from "vitest";
import {
  useCollaborationCoordinator,
  rangesOverlap,
  agentsConflict,
} from "../collaborationCoordinator";

describe("Multi-human exclusivity & Multi-agent exclusivity/parallelism", () => {
  beforeEach(() => {
    useCollaborationCoordinator.getState().resetCoordinator();
  });

  it("enforces multi-human exclusive leases on overlapping ranges while allowing disjoint sections", () => {
    const coord = useCollaborationCoordinator.getState();

    const a1 = coord.acquireHumanLease({
      resourceKey: "canvas:cvs-001",
      actorId: "usr-alice",
      actorName: "Alice",
      range: { section: "el-1" },
    });
    expect(a1.ok).toBe(true);

    // Bob targeting the same overlapping section fails closed with RESOURCE_LOCKED
    const b1 = coord.acquireHumanLease({
      resourceKey: "canvas:cvs-001",
      actorId: "usr-bob",
      actorName: "Bob",
      range: { section: "el-1" },
    });
    expect(b1.ok).toBe(false);
    if (!b1.ok) {
      expect(b1.reason).toBe("RESOURCE_LOCKED");
      expect(b1.holder.actorId).toBe("usr-alice");
    }

    // Bob targeting a disjoint section on the same canvas succeeds
    const b2 = coord.acquireHumanLease({
      resourceKey: "canvas:cvs-001",
      actorId: "usr-bob",
      actorName: "Bob",
      range: { section: "el-2" },
    });
    expect(b2.ok).toBe(true);

    // Alice releasing her lease unblocks Bob for el-1
    if (a1.ok) {
      expect(coord.releaseHumanLease(a1.lease.leaseId, "usr-alice")).toBe(true);
    }
    const b3 = coord.acquireHumanLease({
      resourceKey: "canvas:cvs-001",
      actorId: "usr-bob",
      actorName: "Bob",
      range: { section: "el-1" },
    });
    expect(b3.ok).toBe(true);
  });

  it("seals overlapping concurrent human proposals without silent last-write-wins and resolves explicitly", () => {
    const coord = useCollaborationCoordinator.getState();

    const p1 = coord.submitHumanDraftProposal({
      resourceKey: "nema:sync.ts.nema",
      actorId: "usr-alice",
      actorName: "Alice",
      expectedRevision: 0,
      range: { section: "what", startOffset: 0, endOffset: 20 },
      summary: "Alice 更新目标",
      contentDigest: "sha256-alice",
    });
    expect(p1).toEqual({ ok: true, newRevision: 1 });

    // Bob submits stale expectedRevision=0 with overlapping offset => sealed conflict
    const p2 = coord.submitHumanDraftProposal({
      resourceKey: "nema:sync.ts.nema",
      actorId: "usr-bob",
      actorName: "Bob",
      expectedRevision: 0,
      range: { section: "what", startOffset: 10, endOffset: 30 },
      summary: "Bob 并发修改目标",
      contentDigest: "sha256-bob",
    });
    expect(p2.ok).toBe(false);
    if (!p2.ok) {
      expect(p2.reason).toBe("CONFLICT_SEALED");
      expect(p2.conflict.status).toBe("unread");
      expect(p2.conflict.serverRevision.summary).toBe("Alice 更新目标");
      expect(p2.conflict.incomingProposal.summary).toBe("Bob 并发修改目标");

      const resolved = coord.resolveConflict(p2.conflict.conflictId, "merged");
      expect(resolved).toBe(true);
      expect(
        useCollaborationCoordinator.getState().revisions["nema:sync.ts.nema"]?.revision,
      ).toBe(2);
    }
  });

  it("enforces multi-agent write exclusivity per worktree/path, runs disjoint agents in parallel, and auto-drains queue", () => {
    const coord = useCollaborationCoordinator.getState();
    coord.setMaxConcurrentAgents(3);

    // Agent 1: write wt-core src/a.ts -> running
    const r1 = coord.dispatchAgentExecution({
      agentId: "ag-1",
      agentName: "Agent-A",
      worktreeId: "wt-core",
      targetPaths: ["src/a.ts"],
      mode: "write",
    });
    expect(r1.decision).toBe("running");

    // Agent 2: write wt-core src/b.ts (disjoint path!) -> runs in parallel
    const r2 = coord.dispatchAgentExecution({
      agentId: "ag-2",
      agentName: "Agent-B",
      worktreeId: "wt-core",
      targetPaths: ["src/b.ts"],
      mode: "write",
    });
    expect(r2.decision).toBe("running");

    // Agent 3: write wt-core src/a.ts (same path!) -> queued due to EXCLUSIVE_WORKTREE_WRITE_CONFLICT
    const r3 = coord.dispatchAgentExecution({
      agentId: "ag-3",
      agentName: "Agent-C",
      worktreeId: "wt-core",
      targetPaths: ["src/a.ts"],
      mode: "write",
    });
    expect(r3.decision).toBe("queued");
    if (r3.decision === "queued") {
      expect(r3.reason).toBe("EXCLUSIVE_WORKTREE_WRITE_CONFLICT");
    }

    // Agent 4: write wt-ui (disjoint worktree!) -> runs in parallel (3rd slot)
    const r4 = coord.dispatchAgentExecution({
      agentId: "ag-4",
      agentName: "Agent-D",
      worktreeId: "wt-ui",
      targetPaths: ["src/ui.tsx"],
      mode: "write",
    });
    expect(r4.decision).toBe("running");

    // Completing Agent 1 auto-drains Agent 3 from queued -> running
    if (r1.decision === "running") {
      const promoted = coord.completeAgentExecution(r1.slot.slotId);
      expect(promoted.map((s) => s.agentId)).toEqual(["ag-3"]);
    }
  });

  it("handles range overlap and read/read parallelism helpers accurately", () => {
    expect(rangesOverlap({ section: "a", startOffset: 0, endOffset: 5 }, { section: "a", startOffset: 5, endOffset: 10 })).toBe(false);
    expect(rangesOverlap({ section: "a", startOffset: 0, endOffset: 6 }, { section: "a", startOffset: 5, endOffset: 10 })).toBe(true);
    expect(
      agentsConflict(
        { worktreeId: "wt-1", targetPaths: ["a.ts"], mode: "read" },
        { worktreeId: "wt-1", targetPaths: ["a.ts"], mode: "read" },
      ),
    ).toBe(false);
  });
});
