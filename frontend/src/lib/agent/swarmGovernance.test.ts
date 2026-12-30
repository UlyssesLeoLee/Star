// =====================================================================
// swarmGovernance.test.ts — Swarm file lease, verifier & oscillation tests
// =====================================================================

import { describe, it, expect } from "vitest";
import {
  acquireWorkerLease,
  checkLeaseOverlap,
  detectOscillationStall,
  evaluateVerifierReport,
  planParallelSwarmWaves,
  reapExpiredLeases,
  releaseWorkerLease,
  type FileLease,
  type SwarmTaskSpec,
  type VerificationReport,
} from "./swarmGovernance";

const NOW_MS = 1_700_000_000_000;

const baseLease: FileLease = {
  leaseId: "lease-1",
  tenantId: "tenant-a",
  workerId: "worker-1",
  pathPrefixes: ["src/"],
  expiresAtMs: NOW_MS + 60_000,
};

describe("checkLeaseOverlap", () => {
  it("detects overlapping child and parent prefixes within the same tenant", () => {
    const childOverlap = checkLeaseOverlap(
      [baseLease],
      "tenant-a",
      "worker-2",
      ["src/auth.rs"],
      NOW_MS,
    );
    expect(childOverlap).toEqual({
      hasOverlap: true,
      conflictingWorker: "worker-1",
      conflictingPath: "src/auth.rs",
    });

    const parentOverlap = checkLeaseOverlap(
      [{ ...baseLease, pathPrefixes: ["src/auth/login.ts"] }],
      "tenant-a",
      "worker-2",
      ["src/auth/"],
      NOW_MS,
    );
    expect(parentOverlap.hasOverlap).toBe(true);
    expect(parentOverlap.conflictingWorker).toBe("worker-1");
  });

  it("allows disjoint siblings and avoids partial segment false positives", () => {
    const sibling = checkLeaseOverlap(
      [{ ...baseLease, pathPrefixes: ["src/auth"] }],
      "tenant-a",
      "worker-2",
      ["src/auth_v2/index.ts"],
      NOW_MS,
    );
    expect(sibling.hasOverlap).toBe(false);
  });

  it("isolates leases across different tenants", () => {
    const otherTenant = checkLeaseOverlap(
      [baseLease],
      "tenant-b",
      "worker-2",
      ["src/auth.rs"],
      NOW_MS,
    );
    expect(otherTenant.hasOverlap).toBe(false);
  });

  it("ignores leases owned by the same worker or already expired", () => {
    const sameWorker = checkLeaseOverlap(
      [baseLease],
      "tenant-a",
      "worker-1",
      ["src/auth.rs"],
      NOW_MS,
    );
    expect(sameWorker.hasOverlap).toBe(false);

    const expired = checkLeaseOverlap(
      [{ ...baseLease, expiresAtMs: NOW_MS - 1 }],
      "tenant-a",
      "worker-2",
      ["src/auth.rs"],
      NOW_MS,
    );
    expect(expired.hasOverlap).toBe(false);
  });
});

describe("evaluateVerifierReport", () => {
  it("approves merge-ready reports from an independent verifier", () => {
    const report: VerificationReport = {
      verifierAgentId: "verifier-1",
      workerId: "worker-1",
      checkedFiles: ["src/auth.ts"],
      testsPassed: true,
      verdict: { kind: "approved" },
    };

    const result = evaluateVerifierReport(report);
    expect(result).toEqual({
      mergeReady: true,
      independent: true,
      reasons: [],
    });
  });

  it("rejects self-verification even when tests pass and verdict is approved", () => {
    const result = evaluateVerifierReport({
      verifierAgentId: "worker-1",
      workerId: "worker-1",
      checkedFiles: ["src/auth.ts"],
      testsPassed: true,
      verdict: { kind: "approved" },
    });

    expect(result.independent).toBe(false);
    expect(result.mergeReady).toBe(false);
    expect(result.reasons).toContain("verifier must be independent from the worker");
  });

  it("reports issues for changes_requested and blocked verdicts", () => {
    const changes = evaluateVerifierReport({
      verifierAgentId: "verifier-1",
      workerId: "worker-1",
      checkedFiles: ["src/auth.ts"],
      testsPassed: false,
      verdict: {
        kind: "changes_requested",
        issues: ["missing edge case test"],
      },
    });
    expect(changes.mergeReady).toBe(false);
    expect(changes.reasons).toContain("verification tests did not pass");
    expect(changes.reasons).toContain("missing edge case test");

    const blocked = evaluateVerifierReport({
      verifierAgentId: "verifier-1",
      workerId: "worker-1",
      checkedFiles: [],
      testsPassed: false,
      verdict: { kind: "blocked", reason: "sandbox offline" },
    });
    expect(blocked.mergeReady).toBe(false);
    expect(blocked.reasons).toContain("verification blocked: sandbox offline");
  });
});

describe("detectOscillationStall", () => {
  it("continues when steps make progress without hitting thresholds", () => {
    const decision = detectOscillationStall(
      [
        { fingerprint: "s1", succeeded: false },
        { fingerprint: "s2", succeeded: true },
        { fingerprint: "s3", succeeded: false },
        { fingerprint: "s4", succeeded: true },
      ],
      { maxConsecutiveFailures: 3, maxRepeatedFingerprints: 3 },
    );

    expect(decision).toEqual({
      action: "continue",
      consecutiveFailures: 0,
      maxFingerprintCount: 1,
    });
  });

  it("escalates when consecutive failures reach the threshold", () => {
    const decision = detectOscillationStall(
      [
        { fingerprint: "s1", succeeded: false },
        { fingerprint: "s2", succeeded: true },
        { fingerprint: "s3", succeeded: false },
        { fingerprint: "s4", succeeded: false },
        { fingerprint: "s5", succeeded: false },
      ],
      { maxConsecutiveFailures: 3, maxRepeatedFingerprints: 5 },
    );

    expect(decision.action).toBe("escalate_to_coordinator");
    if (decision.action === "escalate_to_coordinator") {
      expect(decision.reason).toContain("consecutive failures");
      expect(decision.consecutiveFailures).toBe(3);
    }
  });

  it("escalates when the same fingerprint oscillates past the limit", () => {
    const decision = detectOscillationStall(
      [
        { fingerprint: "state-a", succeeded: true },
        { fingerprint: "state-b", succeeded: true },
        { fingerprint: "state-a", succeeded: true },
        { fingerprint: "state-b", succeeded: true },
        { fingerprint: "state-a", succeeded: true },
      ],
      { maxConsecutiveFailures: 5, maxRepeatedFingerprints: 3 },
    );

    expect(decision.action).toBe("escalate_to_coordinator");
    if (decision.action === "escalate_to_coordinator") {
      expect(decision.reason).toContain("oscillation detected");
      expect(decision.reason).toContain("state-a");
      expect(decision.maxFingerprintCount).toBe(3);
    }
  });
});

describe("planParallelSwarmWaves", () => {
  it("packs disjoint tasks into the same wave and defers overlapping writes", () => {
    const tasks: SwarmTaskSpec[] = [
      {
        taskId: "t-auth",
        tenantId: "tenant-a",
        pathPrefixes: ["src/auth"],
        dependsOn: [],
        estimatedTokens: 4_000,
        priority: 10,
      },
      {
        taskId: "t-billing",
        tenantId: "tenant-a",
        pathPrefixes: ["src/billing"],
        dependsOn: [],
        estimatedTokens: 4_000,
        priority: 9,
      },
      {
        taskId: "t-auth-refactor",
        tenantId: "tenant-a",
        pathPrefixes: ["src/auth/login.ts"],
        dependsOn: [],
        estimatedTokens: 3_000,
        priority: 8,
      },
      {
        taskId: "t-test",
        tenantId: "tenant-a",
        pathPrefixes: ["tests/"],
        dependsOn: ["t-auth", "t-billing"],
        estimatedTokens: 2_000,
        priority: 5,
      },
    ];

    const plan = planParallelSwarmWaves(tasks, {
      maxParallelWorkers: 4,
      maxTokensPerWave: 12_000,
    });

    expect(plan.hasCycle).toBe(false);
    expect(plan.waves[0].map((t) => t.taskId)).toEqual(["t-auth", "t-billing"]);
    // t-test depends only on t-auth & t-billing and touches tests/, so it runs
    // in parallel with t-auth-refactor (src/auth/login.ts) in wave 1!
    expect(plan.waves[1].map((t) => t.taskId)).toEqual(["t-auth-refactor", "t-test"]);
    expect(plan.metrics.conflictDeferrals).toBe(1);
    expect(plan.metrics.maxWaveWidth).toBe(2);
    expect(plan.metrics.estimatedSpeedupFactor).toBe(2);
  });

  it("allows overlapping read-only tasks in parallel and enforces token caps", () => {
    const tasks: SwarmTaskSpec[] = [
      {
        taskId: "r1",
        tenantId: "tenant-a",
        pathPrefixes: ["src/core"],
        dependsOn: [],
        estimatedTokens: 3_000,
        readOnly: true,
      },
      {
        taskId: "r2",
        tenantId: "tenant-a",
        pathPrefixes: ["src/core/mod.ts"],
        dependsOn: [],
        estimatedTokens: 3_000,
        readOnly: true,
      },
      {
        taskId: "r3",
        tenantId: "tenant-a",
        pathPrefixes: ["src/core/util.ts"],
        dependsOn: [],
        estimatedTokens: 3_000,
        readOnly: true,
      },
    ];

    const plan = planParallelSwarmWaves(tasks, {
      maxParallelWorkers: 4,
      maxTokensPerWave: 6_000,
    });

    expect(plan.hasCycle).toBe(false);
    expect(plan.waves).toHaveLength(2);
    expect(plan.waves[0]).toHaveLength(2);
    expect(plan.waves[1]).toHaveLength(1);
  });

  it("detects dependency cycles explicitly instead of deadlocking", () => {
    const tasks: SwarmTaskSpec[] = [
      { taskId: "a", tenantId: "t", pathPrefixes: ["src/a"], dependsOn: ["b"], estimatedTokens: 100 },
      { taskId: "b", tenantId: "t", pathPrefixes: ["src/b"], dependsOn: ["a"], estimatedTokens: 100 },
    ];
    const plan = planParallelSwarmWaves(tasks, { maxParallelWorkers: 2 });
    expect(plan.hasCycle).toBe(true);
    expect(plan.cycleTaskIds).toEqual(["a", "b"]);
  });
});

describe("lease lifecycle helpers", () => {
  it("reaps expired leases, grants disjoint leases atomically, and enforces owner on release", () => {
    const expired: FileLease = {
      ...baseLease,
      leaseId: "lease-old",
      expiresAtMs: NOW_MS - 10,
    };
    expect(reapExpiredLeases([expired], NOW_MS)).toHaveLength(0);

    const granted = acquireWorkerLease(
      [expired],
      {
        leaseId: "lease-new",
        tenantId: "tenant-a",
        workerId: "worker-2",
        pathPrefixes: ["src/auth"],
        expiresAtMs: NOW_MS + 60_000,
      },
      NOW_MS,
    );
    expect(granted.granted).toBe(true);
    expect(granted.leases).toHaveLength(1);

    const denied = acquireWorkerLease(
      granted.leases,
      {
        leaseId: "lease-clash",
        tenantId: "tenant-a",
        workerId: "worker-3",
        pathPrefixes: ["src/auth/token.ts"],
        expiresAtMs: NOW_MS + 60_000,
      },
      NOW_MS,
    );
    expect(denied.granted).toBe(false);
    expect(denied.conflict?.conflictingWorker).toBe("worker-2");

    const stillHeld = releaseWorkerLease(
      granted.leases,
      "tenant-a",
      "worker-3",
      "lease-new",
    );
    expect(stillHeld).toHaveLength(1);

    const released = releaseWorkerLease(
      granted.leases,
      "tenant-a",
      "worker-2",
      "lease-new",
    );
    expect(released).toHaveLength(0);
  });
});
