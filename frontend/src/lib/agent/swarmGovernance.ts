// =====================================================================
// swarmGovernance.ts — Swarm file-ownership lease lock, independent
// verifier evaluation, and oscillation/stall circuit breaker.
// Mirrors `crates/domain-agent/src/swarm_governance.rs`.
// =====================================================================

export interface FileLease {
  leaseId: string;
  tenantId: string;
  workerId: string;
  pathPrefixes: string[];
  expiresAtMs: number;
}

export interface LeaseOverlapResult {
  hasOverlap: boolean;
  conflictingWorker?: string;
  conflictingPath?: string;
}

export type VerifierVerdict =
  | { kind: "approved" }
  | { kind: "changes_requested"; issues: string[] }
  | { kind: "blocked"; reason: string };

export interface VerificationReport {
  verifierAgentId: string;
  workerId: string;
  checkedFiles: string[];
  testsPassed: boolean;
  verdict: VerifierVerdict;
}

export interface VerifierEvaluation {
  mergeReady: boolean;
  independent: boolean;
  reasons: string[];
}

export interface StepRecord {
  fingerprint: string;
  succeeded: boolean;
}

export interface OscillationConfig {
  maxConsecutiveFailures: number;
  maxRepeatedFingerprints: number;
}

export type OscillationDecision =
  | {
      action: "continue";
      consecutiveFailures: number;
      maxFingerprintCount: number;
    }
  | {
      action: "escalate_to_coordinator";
      reason: string;
      consecutiveFailures: number;
      maxFingerprintCount: number;
    };

function normalizePath(path: string): string | null {
  const segments: string[] = [];
  for (const seg of path.trim().replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") return null;
    segments.push(seg);
  }
  return segments.length > 0 ? segments.join("/") : null;
}

function prefixCovers(prefix: string, target: string): boolean {
  if (prefix.length === 0 || target.length === 0) {
    return false;
  }
  if (target === prefix) {
    return true;
  }
  return target.startsWith(`${prefix}/`);
}

function prefixesOverlap(a: string, b: string): boolean {
  return prefixCovers(a, b) || prefixCovers(b, a);
}

/**
 * Checks whether any requested path prefix overlaps an active lease held by a
 * different worker within the same tenant. Rejects `..` traversal and root wildcards.
 */
export function checkLeaseOverlap(
  existingLeases: readonly FileLease[],
  tenantId: string,
  workerId: string,
  requestedPrefixes: readonly string[],
  nowMs: number = Date.now(),
): LeaseOverlapResult {
  const normalizedRequests: { raw: string; norm: string }[] = [];
  for (const raw of requestedPrefixes) {
    if (raw.trim().length === 0) continue;
    const norm = normalizePath(raw);
    if (norm === null) {
      return {
        hasOverlap: true,
        conflictingWorker: "invalid_path",
        conflictingPath: raw,
      };
    }
    normalizedRequests.push({ raw, norm });
  }

  for (const lease of existingLeases) {
    if (lease.tenantId !== tenantId) continue;
    if (lease.workerId === workerId) continue;
    if (lease.expiresAtMs <= nowMs) continue;

    const ownedPrefixes = lease.pathPrefixes
      .map(normalizePath)
      .filter((p): p is string => p !== null);
    for (const req of normalizedRequests) {
      if (ownedPrefixes.some((owned) => prefixesOverlap(owned, req.norm))) {
        return {
          hasOverlap: true,
          conflictingWorker: lease.workerId,
          conflictingPath: req.raw,
        };
      }
    }
  }

  return { hasOverlap: false };
}

/**
 * Evaluates a verifier agent's report to determine whether the worker's output
 * is independently verified and ready to merge.
 */
export function evaluateVerifierReport(
  report: VerificationReport,
): VerifierEvaluation {
  const reasons: string[] = [];
  const independent =
    report.verifierAgentId.trim().length > 0 &&
    report.verifierAgentId !== report.workerId;

  if (!independent) {
    reasons.push("verifier must be independent from the worker");
  }
  if (!report.testsPassed) {
    reasons.push("verification tests did not pass");
  }

  switch (report.verdict.kind) {
    case "approved":
      break;
    case "changes_requested":
      if (report.verdict.issues.length > 0) {
        reasons.push(...report.verdict.issues);
      } else {
        reasons.push("verifier requested changes");
      }
      break;
    case "blocked":
      reasons.push(`verification blocked: ${report.verdict.reason}`);
      break;
  }

  return {
    mergeReady:
      independent && report.testsPassed && report.verdict.kind === "approved",
    independent,
    reasons,
  };
}

/**
 * Replays a sequence of agent steps to detect consecutive-failure stalls or
 * repeated-fingerprint oscillation.
 */
export function detectOscillationStall(
  steps: readonly StepRecord[],
  config: OscillationConfig,
): OscillationDecision {
  let consecutiveFailures = 0;
  let maxFingerprintCount = 0;
  const fingerprintCounts = new Map<string, number>();

  for (const step of steps) {
    if (step.succeeded) {
      consecutiveFailures = 0;
    } else {
      consecutiveFailures += 1;
    }

    const nextCount = step.fingerprint.startsWith("readonly:")
      ? 0
      : (fingerprintCounts.get(step.fingerprint) ?? 0) + 1;
    if (!step.fingerprint.startsWith("readonly:")) {
      fingerprintCounts.set(step.fingerprint, nextCount);
    }
    if (nextCount > maxFingerprintCount) {
      maxFingerprintCount = nextCount;
    }

    if (
      config.maxConsecutiveFailures > 0 &&
      consecutiveFailures >= config.maxConsecutiveFailures
    ) {
      return {
        action: "escalate_to_coordinator",
        reason: `consecutive failures reached threshold (${consecutiveFailures}/${config.maxConsecutiveFailures})`,
        consecutiveFailures,
        maxFingerprintCount,
      };
    }

    if (
      config.maxRepeatedFingerprints > 0 &&
      nextCount >= config.maxRepeatedFingerprints
    ) {
      return {
        action: "escalate_to_coordinator",
        reason: `oscillation detected: fingerprint '${step.fingerprint}' repeated ${nextCount} times (limit ${config.maxRepeatedFingerprints})`,
        consecutiveFailures,
        maxFingerprintCount,
      };
    }
  }

  return {
    action: "continue",
    consecutiveFailures,
    maxFingerprintCount,
  };
}

// =====================================================================
// Swarm Parallel Execution Optimization:
//   - Dependency-aware, lease-disjoint, budget-bounded wave planning
//   - Atomic lease acquisition/release & expired-lease reaping
//   - Deterministic parallelism efficiency metrics
// =====================================================================

export interface SwarmTaskSpec {
  taskId: string;
  tenantId: string;
  pathPrefixes: string[];
  dependsOn: string[];
  estimatedTokens: number;
  priority?: number;
  /** Read-only tasks may execute concurrently even when pathPrefixes overlap. */
  readOnly?: boolean;
}

export interface SwarmWaveConfig {
  /** Maximum concurrent workers allowed in a single wave. */
  maxParallelWorkers: number;
  /** Optional token budget ceiling per wave. */
  maxTokensPerWave?: number;
}

export interface SwarmParallelismMetrics {
  totalTasks: number;
  waveCount: number;
  maxWaveWidth: number;
  avgParallelism: number;
  conflictDeferrals: number;
  totalEstimatedTokens: number;
  estimatedSpeedupFactor: number;
}

export interface SwarmWavePlan {
  waves: SwarmTaskSpec[][];
  hasCycle: boolean;
  cycleTaskIds: string[];
  unknownDependencies: string[];
  metrics: SwarmParallelismMetrics;
}

function taskPrefixesConflict(a: SwarmTaskSpec, b: SwarmTaskSpec): boolean {
  if (a.tenantId !== b.tenantId) return false;
  if (a.readOnly && b.readOnly) return false;

  const aNorm = a.pathPrefixes
    .map(normalizePath)
    .filter((p): p is string => p !== null);
  const bNorm = b.pathPrefixes
    .map(normalizePath)
    .filter((p): p is string => p !== null);

  for (const ap of aNorm) {
    for (const bp of bNorm) {
      if (prefixesOverlap(ap, bp)) return true;
    }
  }
  return false;
}

/**
 * Schedules swarm tasks into conflict-free, dependency-safe parallel waves.
 *
 * Guarantees:
 * - No task runs before all of its `dependsOn` prerequisites finish.
 * - Two tasks with overlapping `pathPrefixes` in the same tenant NEVER share
 *   a wave unless both are explicitly `readOnly: true`.
 * - Respects `maxParallelWorkers` and optional `maxTokensPerWave` budgets.
 * - Detects dependency cycles explicitly instead of deadlocking.
 */
export function planParallelSwarmWaves(
  tasks: readonly SwarmTaskSpec[],
  config: SwarmWaveConfig,
): SwarmWavePlan {
  const maxWorkers = Math.max(1, Math.floor(config.maxParallelWorkers));
  const maxTokens =
    config.maxTokensPerWave && config.maxTokensPerWave > 0
      ? config.maxTokensPerWave
      : Number.POSITIVE_INFINITY;

  const taskMap = new Map<string, SwarmTaskSpec>();
  for (const t of tasks) {
    taskMap.set(t.taskId, t);
  }

  const unknownDepSet = new Set<string>();
  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      if (!taskMap.has(dep)) unknownDepSet.add(dep);
    }
  }
  const unknownDependencies = Array.from(unknownDepSet).sort();

  const remaining = new Map<string, SwarmTaskSpec>(taskMap);
  const completed = new Set<string>();
  const waves: SwarmTaskSpec[][] = [];
  let conflictDeferrals = 0;

  while (remaining.size > 0) {
    // Ready tasks: all known dependencies completed
    const ready: SwarmTaskSpec[] = [];
    for (const task of remaining.values()) {
      const depsSatisfied = task.dependsOn.every(
        (dep) => !taskMap.has(dep) || completed.has(dep),
      );
      if (depsSatisfied) {
        ready.push(task);
      }
    }

    if (ready.length === 0) {
      // Dependency cycle detected — fail explicitly with remaining task IDs.
      const cycleTaskIds = Array.from(remaining.keys()).sort();
      return {
        waves,
        hasCycle: true,
        cycleTaskIds,
        unknownDependencies,
        metrics: computeSwarmParallelismMetrics(tasks, waves, conflictDeferrals),
      };
    }

    // Prioritize higher priority, then narrower token footprint to maximize pack width
    ready.sort(
      (a, b) =>
        (b.priority ?? 0) - (a.priority ?? 0) ||
        a.estimatedTokens - b.estimatedTokens ||
        a.taskId.localeCompare(b.taskId),
    );

    const wave: SwarmTaskSpec[] = [];
    let waveTokens = 0;

    for (const candidate of ready) {
      if (wave.length >= maxWorkers) {
        break;
      }
      const nextTokens = waveTokens + Math.max(0, candidate.estimatedTokens);
      if (wave.length > 0 && nextTokens > maxTokens) {
        continue;
      }
      const hasConflict = wave.some((placed) =>
        taskPrefixesConflict(placed, candidate),
      );
      if (hasConflict) {
        conflictDeferrals += 1;
        continue;
      }
      wave.push(candidate);
      waveTokens = nextTokens;
    }

    // Always make progress even if a single task exceeds maxTokens
    if (wave.length === 0) {
      wave.push(ready[0]);
    }

    waves.push(wave);
    for (const placed of wave) {
      completed.add(placed.taskId);
      remaining.delete(placed.taskId);
    }
  }

  return {
    waves,
    hasCycle: false,
    cycleTaskIds: [],
    unknownDependencies,
    metrics: computeSwarmParallelismMetrics(tasks, waves, conflictDeferrals),
  };
}

/**
 * Computes deterministic parallelism metrics for a wave plan.
 */
export function computeSwarmParallelismMetrics(
  tasks: readonly SwarmTaskSpec[],
  waves: readonly (readonly SwarmTaskSpec[])[],
  conflictDeferrals = 0,
): SwarmParallelismMetrics {
  const totalTasks = tasks.length;
  const waveCount = waves.length;
  const maxWaveWidth = waves.reduce((max, w) => Math.max(max, w.length), 0);
  const scheduledTasks = waves.reduce((sum, w) => sum + w.length, 0);
  const avgParallelism =
    waveCount > 0 ? Number((scheduledTasks / waveCount).toFixed(2)) : 0;
  const totalEstimatedTokens = tasks.reduce(
    (sum, t) => sum + Math.max(0, t.estimatedTokens),
    0,
  );
  const estimatedSpeedupFactor =
    waveCount > 0 && scheduledTasks > 0
      ? Number((scheduledTasks / waveCount).toFixed(2))
      : 0;

  return {
    totalTasks,
    waveCount,
    maxWaveWidth,
    avgParallelism,
    conflictDeferrals,
    totalEstimatedTokens,
    estimatedSpeedupFactor,
  };
}

/**
 * Reaps expired leases so crashed or stalled workers never block parallel waves.
 */
export function reapExpiredLeases(
  leases: readonly FileLease[],
  nowMs: number = Date.now(),
): FileLease[] {
  return leases.filter((lease) => lease.expiresAtMs > nowMs);
}

export interface AcquireLeaseResult {
  granted: boolean;
  lease?: FileLease;
  leases: FileLease[];
  conflict?: LeaseOverlapResult;
}

/**
 * Atomically acquires a file lease after reaping expired leases and checking
 * for cross-worker overlaps within the same tenant.
 */
export function acquireWorkerLease(
  existingLeases: readonly FileLease[],
  request: FileLease,
  nowMs: number = Date.now(),
): AcquireLeaseResult {
  const active = reapExpiredLeases(existingLeases, nowMs);
  if (request.expiresAtMs <= nowMs) {
    return {
      granted: false,
      leases: active,
      conflict: {
        hasOverlap: true,
        conflictingWorker: "expired_lease_request",
      },
    };
  }
  const overlap = checkLeaseOverlap(
    active,
    request.tenantId,
    request.workerId,
    request.pathPrefixes,
    nowMs,
  );
  if (overlap.hasOverlap) {
    return {
      granted: false,
      leases: active,
      conflict: overlap,
    };
  }
  const nextLeases = [
    ...active.filter((l) => l.leaseId !== request.leaseId),
    request,
  ];
  return {
    granted: true,
    lease: request,
    leases: nextLeases,
  };
}

/**
 * Releases a worker's lease by leaseId (requires BOTH matching tenant AND owning worker).
 */
export function releaseWorkerLease(
  existingLeases: readonly FileLease[],
  tenantId: string,
  workerId: string,
  leaseId: string,
): FileLease[] {
  return existingLeases.filter(
    (l) =>
      !(
        l.leaseId === leaseId &&
        l.tenantId === tenantId &&
        l.workerId === workerId
      ),
  );
}
