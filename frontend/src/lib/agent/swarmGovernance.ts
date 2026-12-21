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
