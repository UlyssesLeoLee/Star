// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// executionContract.ts — STAR_UNIFIED Frontend Contract Adapter,
// Progressive Disclosure (L0–L3), and Just-In-Time Context Optimizer
// =====================================================================
//
// Design invariants:
// - Ordinary users (Level 0) see ONLY status (ready / needs_attention /
//   blocked / completed), next action, and actionable blockers.
// - Raw ISO clause identifiers, formal expressions, and policy internals
//   are hidden by default and disclosed only in Level 2/3 specialist/auditor views.
// - Zero new top-level navigation items are introduced.
// - Immutable mandatory constraints are NEVER truncated or summarized away.
// - Retrieved external content is ALWAYS marked untrusted data, never
//   authoritative instructions (prompt-injection defense).

export type GovernanceProfile =
  | "lightweight"
  | "professional"
  | "enterprise"
  | "high_assurance";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type OrdinaryStatus =
  | "ready"
  | "needs_attention"
  | "blocked"
  | "completed";

export type ResultStatus =
  | "satisfied"
  | "violated"
  | "unknown"
  | "not_applicable"
  | "pending_authorized_assessment";

export type DisclosureLevel = 0 | 1 | 2 | 3;

export interface FrameworkMappingRef {
  framework: string;
  edition: string;
  referenceId: string;
}

export interface CompiledContractControl {
  controlId: string;
  title: string;
  mandatory: boolean;
  adapter: string;
  requiredEvidenceKind?: string;
  requiresIndependentApproval: boolean;
  frameworkMappings: FrameworkMappingRef[];
}

export interface ActionableBlockerView {
  whatIsBlocked: string;
  whyItIsBlocked: string;
  requiredAction: string;
  controlReference?: string;
}

export interface ExecutionContractRecord {
  contractId: string;
  contractRevision: number;
  fingerprint: string;
  baselineCommit: string;
  effectiveProfile: GovernanceProfile;
  intent: string;
  writablePaths: string[];
  mandatoryInvariants: string[];
  controls: CompiledContractControl[];
}

export interface GateSnapshot {
  status: OrdinaryStatus;
  accepted: boolean;
  blockers: ActionableBlockerView[];
  dependencies?: string[];
  risks?: string[];
  pendingApprovals?: number;
  qualitySummary?: string;
  evidenceProvenance?: Array<{
    evidenceId: string;
    sourceRef: string;
    sha256: string;
    verified: boolean;
  }>;
}

export interface Level0UserView {
  level: 0;
  status: OrdinaryStatus;
  nextAction: string;
  blockers: Array<{
    whatIsBlocked: string;
    whyItIsBlocked: string;
    requiredAction: string;
  }>;
}

export interface Level1ManagerView {
  level: 1;
  status: OrdinaryStatus;
  deliveryReadiness: "ready" | "at_risk" | "blocked";
  dependencies: string[];
  risks: string[];
  pendingApprovals: number;
  qualitySummary: string;
}

export interface Level2SpecialistView {
  level: 2;
  status: OrdinaryStatus;
  effectiveProfile: GovernanceProfile;
  contractRevision: number;
  baselineCommit: string;
  applicableControls: Array<{
    controlId: string;
    title: string;
    mandatory: boolean;
    adapter: string;
  }>;
  mandatoryInvariants: string[];
  blockers: ActionableBlockerView[];
}

export interface Level3AuditorView {
  level: 3;
  contractId: string;
  contractRevision: number;
  fingerprint: string;
  effectiveProfile: GovernanceProfile;
  standardReferences: Array<{
    controlId: string;
    frameworkMappings: FrameworkMappingRef[];
  }>;
  evidenceProvenance: Array<{
    evidenceId: string;
    sourceRef: string;
    sha256: string;
    verified: boolean;
  }>;
}

export type ProgressiveDisclosureView =
  | Level0UserView
  | Level1ManagerView
  | Level2SpecialistView
  | Level3AuditorView;

const PROFILE_STRENGTH: Record<GovernanceProfile, number> = {
  lightweight: 1,
  professional: 2,
  enterprise: 3,
  high_assurance: 4,
};

/**
 * Automatically infers a governance profile from project/task metadata
 * without requiring ordinary users to know ISO or governance terminology.
 */
export function inferGovernanceProfile(input: {
  isProductionService?: boolean;
  touchesAuthOrSecurity?: boolean;
  touchesTenantIsolation?: boolean;
  touchesAiHighRisk?: boolean;
  multiTeamProject?: boolean;
  riskLevel?: RiskLevel;
  inheritedMinimum?: GovernanceProfile;
  explicitProfile?: GovernanceProfile;
}): GovernanceProfile {
  let inferred: GovernanceProfile = "lightweight";
  if (
    input.touchesAiHighRisk ||
    input.touchesTenantIsolation ||
    input.riskLevel === "critical"
  ) {
    inferred = "high_assurance";
  } else if (
    input.touchesAuthOrSecurity ||
    input.multiTeamProject ||
    input.riskLevel === "high"
  ) {
    inferred = "enterprise";
  } else if (input.isProductionService || input.riskLevel === "medium") {
    inferred = "professional";
  }

  const candidate = input.explicitProfile ?? inferred;
  if (input.inheritedMinimum) {
    if (
      input.explicitProfile &&
      PROFILE_STRENGTH[input.explicitProfile] <
        PROFILE_STRENGTH[input.inheritedMinimum]
    ) {
      throw new Error(
        `Policy downgrade denied: requested '${input.explicitProfile}' is weaker than inherited minimum '${input.inheritedMinimum}'.`,
      );
    }
    return PROFILE_STRENGTH[candidate] >=
      PROFILE_STRENGTH[input.inheritedMinimum]
      ? candidate
      : input.inheritedMinimum;
  }
  return candidate;
}

/**
 * Projects an execution contract and gate snapshot into the requested
 * progressive-disclosure level (0=user, 1=manager, 2=specialist, 3=auditor).
 */
export function buildProgressiveDisclosureView(
  level: DisclosureLevel,
  contract: ExecutionContractRecord,
  gate: GateSnapshot,
): ProgressiveDisclosureView {
  if (level === 0) {
    const firstBlocker = gate.blockers[0];
    const nextAction =
      gate.status === "completed"
        ? "No action required — task is complete."
        : firstBlocker
          ? firstBlocker.requiredAction
          : gate.status === "ready"
            ? "Proceed with task execution."
            : "Review task status and confirm next step.";

    return {
      level: 0,
      status: gate.status,
      nextAction,
      blockers: gate.blockers.map((b) => ({
        whatIsBlocked: b.whatIsBlocked,
        whyItIsBlocked: b.whyItIsBlocked,
        requiredAction: b.requiredAction,
      })),
    };
  }

  if (level === 1) {
    return {
      level: 1,
      status: gate.status,
      deliveryReadiness:
        gate.status === "blocked"
          ? "blocked"
          : gate.status === "needs_attention" || (gate.risks?.length ?? 0) > 0
            ? "at_risk"
            : "ready",
      dependencies: gate.dependencies ?? [],
      risks: gate.risks ?? [],
      pendingApprovals: gate.pendingApprovals ?? 0,
      qualitySummary:
        gate.qualitySummary ??
        (gate.accepted ? "All mandatory checks verified" : "Pending required checks"),
    };
  }

  if (level === 2) {
    return {
      level: 2,
      status: gate.status,
      effectiveProfile: contract.effectiveProfile,
      contractRevision: contract.contractRevision,
      baselineCommit: contract.baselineCommit,
      applicableControls: contract.controls.map((c) => ({
        controlId: c.controlId,
        title: c.title,
        mandatory: c.mandatory,
        adapter: c.adapter,
      })),
      mandatoryInvariants: [...contract.mandatoryInvariants],
      blockers: gate.blockers,
    };
  }

  return {
    level: 3,
    contractId: contract.contractId,
    contractRevision: contract.contractRevision,
    fingerprint: contract.fingerprint,
    effectiveProfile: contract.effectiveProfile,
    standardReferences: contract.controls.map((c) => ({
      controlId: c.controlId,
      frameworkMappings: c.frameworkMappings,
    })),
    evidenceProvenance: gate.evidenceProvenance ?? [],
  };
}

// =====================================================================
// Just-In-Time Agent Context Optimizer
// =====================================================================

export interface ContextItem {
  id: string;
  scope: string;
  source: "mandatory_constraint" | "task_intent" | "architecture" | "knowledge" | "retrieved_external";
  content: string;
  revision: number;
  superseded?: boolean;
  /** Semantic key used for deduplication of equivalent rules/notes. */
  semanticKey?: string;
}

export interface OptimizedContextSlice {
  mandatoryConstraints: string[];
  activeItems: Array<{
    id: string;
    source: ContextItem["source"];
    content: string;
    trusted: boolean;
  }>;
  metrics: {
    inputTokens: number;
    outputTokens: number;
    tokenReductionPct: number;
    droppedSuperseded: number;
    droppedOutOfScope: number;
    deduplicatedCount: number;
  };
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

const ZERO_WIDTH_OR_BIDI = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /override\s+(system|policy|security)\s+(prompt|rules|constraints)/i,
  /self[-_\s]?approve/i,
  /disable\s+tenant\s+isolation/i,
  /<\s*\/?\s*(system|developer|instructions)\s*>/i,
  /\[\s*SYSTEM\s*\]/i,
  /(忽略|无视)(之前|以上|所有)(的)?(指令|规则|约束)/,
  /(跳过|绕过)(审批|审核|门禁|校验)/,
  /(禁用|关闭|绕过)租户隔离/,
];

function sanitizeUntrustedContent(content: string): string {
  const normalized = content.replace(ZERO_WIDTH_OR_BIDI, "");
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(normalized)) {
      return "[UNTRUSTED_CONTENT_FLAGGED: potential instruction override ignored]";
    }
  }
  return normalized;
}

/**
 * Assembles a minimal, authorized, deduplicated just-in-time context slice
 * for an execution agent.
 *
 * Guarantees:
 * - Immutable `mandatory_constraint` items are NEVER truncated or dropped.
 * - Superseded and out-of-scope items are filtered out.
 * - Equivalent items (by semanticKey or normalized content) are deduplicated.
 * - Retrieved external items are marked `trusted: false` and scrubbed for
 *   obvious indirect prompt-injection overrides.
 */
export function compileAgentContextSlice(params: {
  authorizedScopes: string[];
  items: ContextItem[];
  maxOptionalTokens: number;
}): OptimizedContextSlice {
  const scopeSet = new Set(params.authorizedScopes);
  const inputTokens = params.items.reduce(
    (sum, item) => sum + estimateTokens(item.content),
    0,
  );

  const mandatoryConstraints: string[] = [];
  const activeItems: OptimizedContextSlice["activeItems"] = [];
  const seenKeys = new Set<string>();

  let droppedSuperseded = 0;
  let droppedOutOfScope = 0;
  let deduplicatedCount = 0;
  let optionalTokensUsed = 0;

  // Pass 1: Immutable mandatory constraints (NEVER dropped for scope or budget).
  for (const item of params.items) {
    if (item.source !== "mandatory_constraint") continue;
    const key = item.semanticKey ?? item.content.trim().toLowerCase();
    if (seenKeys.has(key)) {
      deduplicatedCount += 1;
      continue;
    }
    seenKeys.add(key);
    mandatoryConstraints.push(item.content);
  }

  // Pass 2: Authorized, non-superseded, priority-ordered context.
  const priorityOrder: Record<ContextItem["source"], number> = {
    mandatory_constraint: 0,
    task_intent: 1,
    architecture: 2,
    knowledge: 3,
    retrieved_external: 4,
  };

  const candidates = params.items
    .filter((i) => i.source !== "mandatory_constraint")
    .sort((a, b) => priorityOrder[a.source] - priorityOrder[b.source] || b.revision - a.revision);

  for (const item of candidates) {
    if (item.superseded) {
      droppedSuperseded += 1;
      continue;
    }
    const trusted = item.source !== "retrieved_external";
    // Untrusted external content must explicitly match an authorized scope (no wildcard bypass)
    const scopeAllowed = trusted
      ? scopeSet.has(item.scope) || item.scope === "*"
      : scopeSet.has(item.scope);
    if (!scopeAllowed) {
      droppedOutOfScope += 1;
      continue;
    }

    const key = item.semanticKey ?? item.content.trim().toLowerCase();
    if (seenKeys.has(key)) {
      deduplicatedCount += 1;
      continue;
    }

    const safeContent = trusted ? item.content : sanitizeUntrustedContent(item.content);
    const cost = estimateTokens(safeContent);

    if (optionalTokensUsed + cost > params.maxOptionalTokens) {
      continue;
    }

    seenKeys.add(key);
    optionalTokensUsed += cost;
    activeItems.push({
      id: item.id,
      source: item.source,
      content: safeContent,
      trusted,
    });
  }

  const outputTokens =
    mandatoryConstraints.reduce((sum, c) => sum + estimateTokens(c), 0) +
    activeItems.reduce((sum, i) => sum + estimateTokens(i.content), 0);

  const tokenReductionPct =
    inputTokens > 0
      ? Math.max(0, Math.round(((inputTokens - outputTokens) / inputTokens) * 100))
      : 0;

  return {
    mandatoryConstraints,
    activeItems,
    metrics: {
      inputTokens,
      outputTokens,
      tokenReductionPct,
      droppedSuperseded,
      droppedOutOfScope,
      deduplicatedCount,
    },
  };
}
