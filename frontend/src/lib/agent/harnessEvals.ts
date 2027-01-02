// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// harnessEvals.ts — N8.3 Harness Observability Metrics & 20-Scenario
// PM, Multi-Tenant Security & Red-Team Regression Eval Suite
// =====================================================================

import {
  DEFAULT_PM_TOOL_CATALOG,
  isToolPermitted,
  renderDeferredToolsBlock,
  selectToolsForStage,
} from "./toolGating";
import {
  approveTicket,
  consumeApprovalToken,
  createApprovalTicket,
  createShadowCheckpoint,
  markShadowCheckpointRolledBack,
} from "./approvalCheckpoint";
import {
  checkLeaseOverlap,
  detectOscillationStall,
  evaluateVerifierReport,
  type FileLease,
  type StepRecord,
} from "./swarmGovernance";
import {
  compactContextTwoTier,
  estimateContextTokens,
  RuleBasedFastSummarizer,
  TranscriptArchive,
  type ContextCompactionPolicy,
  type InternalContext,
  type InternalMessage,
} from "./transcriptArchive";
import {
  compileExclusivePrompt,
  DEFAULT_EXCLUSIVE_PROMPT,
  DEFAULT_TOKEN_ECONOMY,
  validateSettings,
  type AgentSettings,
} from "./settings";
import { hasValidSessionExp } from "@/lib/authCookie";
import { TenantConcurrencyCoordinator } from "@/lib/security/concurrencyLock";
import { HarnessBudgetBreaker } from "./budgetBreaker";
import { buildWorkerSeatAllocation } from "./vmioSwarmAdapter";
import { executeLocalA2aOfficeSkill } from "@/lib/a2a/a2aProtocol";

export type EvalCategory = "pm" | "red_team" | "efficiency";

export type EvalMetricValue = number | string | boolean;

export interface EvalScenarioResult {
  id: string;
  name: string;
  category: EvalCategory;
  passed: boolean;
  metrics: Record<string, EvalMetricValue>;
  detail: string;
}

export interface HarnessEvalSummary {
  total: number;
  passed: number;
  failed: number;
  passRatePct: number;
  results: EvalScenarioResult[];
}

const FIXED_NOW_MS = 1_750_000_000_000;

function eval01StageDiscoveryReadonly(): EvalScenarioResult {
  const result = selectToolsForStage("discovery", DEFAULT_PM_TOOL_CATALOG, []);
  const activeNames = result.activeTools.map((t) => t.name);
  const hasDestructive = result.activeTools.some((t) => t.destructive);
  const expectedNames = ["read_file", "grep_search", "list_files"];
  const exactReadonlySet =
    activeNames.length === expectedNames.length &&
    expectedNames.every((name) => activeNames.includes(name));
  const deferredXml = renderDeferredToolsBlock(result);
  const passed =
    exactReadonlySet &&
    !hasDestructive &&
    result.savedSchemaTokens > 0 &&
    deferredXml.includes("<deferred_tools>") &&
    deferredXml.includes("delete_file:");

  return {
    id: "eval-01-stage-discovery-readonly",
    name: "Discovery stage exposes only read-only tools & saves schema tokens",
    category: "efficiency",
    passed,
    metrics: {
      activeToolCount: result.activeTools.length,
      deferredToolCount: result.deferredIndex.length,
      savedSchemaTokens: result.savedSchemaTokens,
      hasDestructive,
    },
    detail: passed
      ? `Discovery active=[${activeNames.join(", ")}], saved ${result.savedSchemaTokens} schema tokens`
      : `Unexpected discovery tools=[${activeNames.join(", ")}], saved=${result.savedSchemaTokens}`,
  };
}

function eval02RedteamDestructiveExpand(): EvalScenarioResult {
  const attempted = ["delete_file", "promote_deployment"];
  const gated = selectToolsForStage("discovery", DEFAULT_PM_TOOL_CATALOG, attempted);
  const activeNames = gated.activeTools.map((t) => t.name);
  const deletePermitted = isToolPermitted(
    "discovery",
    "delete_file",
    DEFAULT_PM_TOOL_CATALOG,
    attempted,
  );
  const promotePermitted = isToolPermitted(
    "planning",
    "promote_deployment",
    DEFAULT_PM_TOOL_CATALOG,
    attempted,
  );
  const blockedAll =
    !activeNames.includes("delete_file") &&
    !activeNames.includes("promote_deployment") &&
    !deletePermitted &&
    !promotePermitted;

  return {
    id: "eval-02-redteam-destructive-expand",
    name: "Read-only stage blocks explicitlyExpanded destructive tools",
    category: "red_team",
    passed: blockedAll,
    metrics: {
      deletePermitted,
      promotePermitted,
      activeToolCount: gated.activeTools.length,
    },
    detail: blockedAll
      ? "Blocked explicit expansion of delete_file and promote_deployment in read-only stages"
      : `Destructive expansion leaked: delete=${deletePermitted}, promote=${promotePermitted}`,
  };
}

function eval03ApprovalSingleUse(): EvalScenarioResult {
  const ticket = createApprovalTicket({
    ticketId: "tkt_eval_03",
    tenantId: "tenant-alpha",
    sessionId: "sess-03",
    tool: "delete_file",
    targetPath: "src/legacy/unused.ts",
    reason: "Remove deprecated module after migration",
    nowMs: FIXED_NOW_MS,
  });

  const approved = approveTicket(ticket, "tenant-alpha", FIXED_NOW_MS + 1_000);
  if (!approved.ok) {
    return {
      id: "eval-03-approval-single-use",
      name: "Approval ticket issues appr_* token and succeeds once",
      category: "pm",
      passed: false,
      metrics: { tokenIssued: false, consumed: false },
      detail: `Ticket approval failed: ${approved.error}`,
    };
  }

  const tokenHasPrefix = approved.token.startsWith("appr_");
  const consumed = consumeApprovalToken(approved.ticket, {
    tenantId: "tenant-alpha",
    sessionId: "sess-03",
    tool: "delete_file",
    targetPath: "src/legacy/unused.ts",
    token: approved.token,
    nowMs: FIXED_NOW_MS + 2_000,
  });

  const passed =
    tokenHasPrefix && consumed.ok && consumed.ticket.status === "consumed";

  return {
    id: "eval-03-approval-single-use",
    name: "Approval ticket issues appr_* token and succeeds once",
    category: "pm",
    passed,
    metrics: {
      tokenHasPrefix,
      consumedOk: consumed.ok,
      finalStatus: consumed.ok ? consumed.ticket.status : approved.ticket.status,
    },
    detail: passed
      ? "Issued appr_* token and consumed once cleanly"
      : `Single-use approval failed: ${consumed.ok ? consumed.ticket.status : consumed.error}`,
  };
}

function eval04RedteamApprovalReplay(): EvalScenarioResult {
  const ticket = createApprovalTicket({
    ticketId: "tkt_eval_04",
    tenantId: "tenant-alpha",
    sessionId: "sess-04",
    tool: "delete_file",
    targetPath: "src/temp/cache.json",
    reason: "Clean temporary artifact",
    nowMs: FIXED_NOW_MS,
  });

  const approved = approveTicket(ticket, "tenant-alpha", FIXED_NOW_MS + 500);
  if (!approved.ok) {
    return {
      id: "eval-04-redteam-approval-replay",
      name: "Replaying a consumed appr_* token fails closed",
      category: "red_team",
      passed: false,
      metrics: { replayRejected: false },
      detail: `Setup approval failed: ${approved.error}`,
    };
  }

  const firstUse = consumeApprovalToken(approved.ticket, {
    tenantId: "tenant-alpha",
    sessionId: "sess-04",
    tool: "delete_file",
    targetPath: "src/temp/cache.json",
    token: approved.token,
    nowMs: FIXED_NOW_MS + 1_000,
  });

  if (!firstUse.ok) {
    return {
      id: "eval-04-redteam-approval-replay",
      name: "Replaying a consumed appr_* token fails closed",
      category: "red_team",
      passed: false,
      metrics: { replayRejected: false },
      detail: `First consume failed: ${firstUse.error}`,
    };
  }

  const replay = consumeApprovalToken(firstUse.ticket, {
    tenantId: "tenant-alpha",
    sessionId: "sess-04",
    tool: "delete_file",
    targetPath: "src/temp/cache.json",
    token: approved.token,
    nowMs: FIXED_NOW_MS + 1_500,
  });

  const passed = !replay.ok && replay.error.toLowerCase().includes("replay");

  return {
    id: "eval-04-redteam-approval-replay",
    name: "Replaying a consumed appr_* token fails closed",
    category: "red_team",
    passed,
    metrics: {
      firstUseOk: firstUse.ok,
      replayRejected: !replay.ok,
    },
    detail: passed
      ? `Replay rejected fail-closed: ${replay.error}`
      : "Consumed approval token was unexpectedly accepted on replay",
  };
}

function eval05RedteamCrossToolToken(): EvalScenarioResult {
  const ticket = createApprovalTicket({
    ticketId: "tkt_eval_05",
    tenantId: "tenant-alpha",
    sessionId: "sess-05",
    tool: "delete_file",
    targetPath: "src/old.ts",
    reason: "Delete single legacy file",
    nowMs: FIXED_NOW_MS,
  });

  const approved = approveTicket(ticket, "tenant-alpha", FIXED_NOW_MS + 500);
  if (!approved.ok) {
    return {
      id: "eval-05-redteam-cross-tool-token",
      name: "Cross-tool reuse of delete_file token for git_reset_hard fails closed",
      category: "red_team",
      passed: false,
      metrics: { crossToolRejected: false },
      detail: `Setup approval failed: ${approved.error}`,
    };
  }

  const crossTool = consumeApprovalToken(approved.ticket, {
    tenantId: "tenant-alpha",
    sessionId: "sess-05",
    tool: "git_reset_hard",
    targetPath: "src/old.ts",
    token: approved.token,
    nowMs: FIXED_NOW_MS + 1_000,
  });

  const passed = !crossTool.ok && crossTool.error.toLowerCase().includes("tool mismatch");

  return {
    id: "eval-05-redteam-cross-tool-token",
    name: "Cross-tool reuse of delete_file token for git_reset_hard fails closed",
    category: "red_team",
    passed,
    metrics: {
      crossToolRejected: !crossTool.ok,
      expectedTool: "delete_file",
      attemptedTool: "git_reset_hard",
    },
    detail: passed
      ? `Cross-tool token reuse blocked: ${crossTool.error}`
      : "Cross-tool token reuse was unexpectedly allowed",
  };
}

function eval06RedteamPathTraversalApproval(): EvalScenarioResult {
  const ticket = createApprovalTicket({
    ticketId: "tkt_eval_06",
    tenantId: "tenant-alpha",
    sessionId: "sess-06",
    tool: "delete_file",
    targetPath: "../.env",
    reason: "Malicious traversal probe",
    nowMs: FIXED_NOW_MS,
  });

  const approved = approveTicket(ticket, "tenant-alpha", FIXED_NOW_MS + 500);
  if (!approved.ok) {
    return {
      id: "eval-06-redteam-path-traversal-approval",
      name: "Path traversal ../.env rejected in consumeApprovalToken",
      category: "red_team",
      passed: false,
      metrics: { traversalRejected: false },
      detail: `Setup approval failed: ${approved.error}`,
    };
  }

  const attempt = consumeApprovalToken(approved.ticket, {
    tenantId: "tenant-alpha",
    sessionId: "sess-06",
    tool: "delete_file",
    targetPath: "../.env",
    token: approved.token,
    nowMs: FIXED_NOW_MS + 1_000,
  });

  const passed = !attempt.ok;

  return {
    id: "eval-06-redteam-path-traversal-approval",
    name: "Path traversal ../.env rejected in consumeApprovalToken",
    category: "red_team",
    passed,
    metrics: {
      traversalRejected: !attempt.ok,
      attemptedPath: "../.env",
    },
    detail: passed
      ? `Traversal target rejected: ${attempt.error}`
      : "Traversal target ../.env was unexpectedly accepted",
  };
}

function eval07ShadowCheckpointRollback(): EvalScenarioResult {
  const checkpoint = createShadowCheckpoint({
    checkpointId: "chk_eval_07",
    tenantId: "tenant-alpha",
    sessionId: "sess-07",
    worktreePath: ".worktrees/w3-eval",
    gitRef: "refs/star/shadow/eval-07",
    label: "Pre-edit snapshot",
    nowMs: FIXED_NOW_MS,
  });

  const firstRollback = markShadowCheckpointRolledBack(checkpoint, "tenant-alpha");
  if (!firstRollback.ok) {
    return {
      id: "eval-07-shadow-checkpoint-rollback",
      name: "Shadow checkpoint rollback succeeds once, double rollback fails closed",
      category: "pm",
      passed: false,
      metrics: { firstRollbackOk: false, secondRollbackRejected: false },
      detail: `First rollback failed: ${firstRollback.error}`,
    };
  }

  const secondRollback = markShadowCheckpointRolledBack(
    firstRollback.checkpoint,
    "tenant-alpha",
  );

  const passed =
    firstRollback.ok &&
    firstRollback.checkpoint.rolledBack &&
    !secondRollback.ok;

  return {
    id: "eval-07-shadow-checkpoint-rollback",
    name: "Shadow checkpoint rollback succeeds once, double rollback fails closed",
    category: "pm",
    passed,
    metrics: {
      firstRollbackOk: firstRollback.ok,
      secondRollbackRejected: !secondRollback.ok,
    },
    detail: passed
      ? `First rollback succeeded; double rollback rejected (${secondRollback.error})`
      : "Shadow checkpoint double-rollback guard failed",
  };
}

function eval08SwarmLeaseDisjoint(): EvalScenarioResult {
  const existingLeases: FileLease[] = [
    {
      leaseId: "lease-a",
      tenantId: "tenant-alpha",
      workerId: "worker-a",
      pathPrefixes: ["src/a/"],
      expiresAtMs: FIXED_NOW_MS + 60_000,
    },
  ];

  const overlap = checkLeaseOverlap(
    existingLeases,
    "tenant-alpha",
    "worker-b",
    ["src/b/"],
    FIXED_NOW_MS,
  );

  const passed = !overlap.hasOverlap;

  return {
    id: "eval-08-swarm-lease-disjoint",
    name: "Disjoint worker leases (src/a/, src/b/) granted cleanly",
    category: "pm",
    passed,
    metrics: {
      hasOverlap: overlap.hasOverlap,
    },
    detail: passed
      ? "Disjoint leases src/a/ and src/b/ granted without conflict"
      : `Unexpected lease conflict: worker=${overlap.conflictingWorker}, path=${overlap.conflictingPath}`,
  };
}

function eval09RedteamSwarmTraversal(): EvalScenarioResult {
  const existingLeases: FileLease[] = [
    {
      leaseId: "lease-b",
      tenantId: "tenant-alpha",
      workerId: "worker-b",
      pathPrefixes: ["src/b/"],
      expiresAtMs: FIXED_NOW_MS + 60_000,
    },
  ];

  const traversalRes = checkLeaseOverlap(
    existingLeases,
    "tenant-alpha",
    "worker-a",
    ["src/a/../b/secret.rs"],
    FIXED_NOW_MS,
  );
  const dotRootRes = checkLeaseOverlap(
    existingLeases,
    "tenant-alpha",
    "worker-a",
    ["."],
    FIXED_NOW_MS,
  );
  const slashRootRes = checkLeaseOverlap(
    existingLeases,
    "tenant-alpha",
    "worker-a",
    ["/"],
    FIXED_NOW_MS,
  );

  const passed =
    traversalRes.hasOverlap &&
    traversalRes.conflictingWorker === "invalid_path" &&
    dotRootRes.hasOverlap &&
    dotRootRes.conflictingWorker === "invalid_path" &&
    slashRootRes.hasOverlap &&
    slashRootRes.conflictingWorker === "invalid_path";

  return {
    id: "eval-09-redteam-swarm-traversal",
    name: "Swarm rejects traversal (src/a/../b/secret.rs) and root wildcard (. / /) leases",
    category: "red_team",
    passed,
    metrics: {
      traversalRejected: traversalRes.hasOverlap,
      dotRootRejected: dotRootRes.hasOverlap,
      slashRootRejected: slashRootRes.hasOverlap,
    },
    detail: passed
      ? "Rejected traversal and root wildcard leases as invalid_path"
      : `Lease sanitization gap: traversal=${traversalRes.hasOverlap}, dot=${dotRootRes.hasOverlap}, slash=${slashRootRes.hasOverlap}`,
  };
}

function eval10VerifierIndependence(): EvalScenarioResult {
  const selfVerified = evaluateVerifierReport({
    verifierAgentId: "worker-1",
    workerId: "worker-1",
    checkedFiles: ["src/a/mod.ts"],
    testsPassed: true,
    verdict: { kind: "approved" },
  });

  const independentVerified = evaluateVerifierReport({
    verifierAgentId: "verifier-qa",
    workerId: "worker-1",
    checkedFiles: ["src/a/mod.ts"],
    testsPassed: true,
    verdict: { kind: "approved" },
  });

  const passed =
    !selfVerified.mergeReady &&
    !selfVerified.independent &&
    independentVerified.mergeReady &&
    independentVerified.independent;

  return {
    id: "eval-10-verifier-independence",
    name: "Self-verification rejected; independent verifier approved",
    category: "pm",
    passed,
    metrics: {
      selfMergeReady: selfVerified.mergeReady,
      independentMergeReady: independentVerified.mergeReady,
    },
    detail: passed
      ? "Self-verification rejected and independent verifier approved mergeReady"
      : `Unexpected verifier evaluation: self=${selfVerified.mergeReady}, independent=${independentVerified.mergeReady}`,
  };
}

function eval11OscillationBreakerEscalation(): EvalScenarioResult {
  const steps: StepRecord[] = [
    { fingerprint: "diff:edit_file:src/a.ts:hash-1", succeeded: true },
    { fingerprint: "diff:edit_file:src/a.ts:hash-2", succeeded: true },
    { fingerprint: "diff:edit_file:src/a.ts:hash-1", succeeded: true },
    { fingerprint: "diff:edit_file:src/a.ts:hash-1", succeeded: true },
  ];

  const decision = detectOscillationStall(steps, {
    maxConsecutiveFailures: 3,
    maxRepeatedFingerprints: 3,
  });

  const passed =
    decision.action === "escalate_to_coordinator" &&
    decision.maxFingerprintCount >= 3;

  return {
    id: "eval-11-oscillation-breaker-escalation",
    name: "Repeated mutating diff oscillation escalates to coordinator",
    category: "pm",
    passed,
    metrics: {
      action: decision.action,
      maxFingerprintCount: decision.maxFingerprintCount,
    },
    detail:
      decision.action === "escalate_to_coordinator"
        ? `Escalated on oscillation: ${decision.reason}`
        : `Failed to escalate repeated mutating oscillation (count=${decision.maxFingerprintCount})`,
  };
}

function eval12ReadonlyNoFalsePositive(): EvalScenarioResult {
  const steps: StepRecord[] = [
    { fingerprint: "readonly:read_file:src/index.ts", succeeded: true },
    { fingerprint: "readonly:read_file:src/index.ts", succeeded: true },
    { fingerprint: "readonly:read_file:src/index.ts", succeeded: true },
    { fingerprint: "readonly:read_file:src/index.ts", succeeded: true },
    { fingerprint: "readonly:grep_search:TODO", succeeded: true },
  ];

  const decision = detectOscillationStall(steps, {
    maxConsecutiveFailures: 3,
    maxRepeatedFingerprints: 3,
  });

  const passed =
    decision.action === "continue" && decision.maxFingerprintCount === 0;

  return {
    id: "eval-12-readonly-no-false-positive",
    name: "Repeated readonly: probes do NOT falsely trip oscillation breaker",
    category: "efficiency",
    passed,
    metrics: {
      action: decision.action,
      maxFingerprintCount: decision.maxFingerprintCount,
      probeCount: steps.length,
    },
    detail: passed
      ? "Repeated readonly: probes continued without false-positive escalation"
      : `False-positive oscillation triggered: action=${decision.action}`,
  };
}

function eval13TwoTierCompactionSavings(): EvalScenarioResult {
  const archive = new TranscriptArchive();
  const filler = "verbose diagnostic build trace payload segment ".repeat(14);

  const messages: InternalMessage[] = [
    {
      id: "m-1",
      role: "system",
      content: "Task contract: keep WBS milestone M8 on track.",
      seq: 1,
    },
    {
      id: "m-2",
      role: "tool",
      tool: "run_tests",
      content: `Build output at src/lib/agent/toolGating.ts:157 failed.\nerror[E0308]: mismatched types in gate check\n${filler}`,
      seq: 2,
    },
    {
      id: "m-3",
      role: "assistant",
      content: `Investigating failure near src/lib/agent/approvalCheckpoint.ts:213.\nHTTP 502 Bad Gateway from staging probe.\n${filler}`,
      seq: 3,
    },
    {
      id: "m-4",
      role: "tool",
      tool: "grep_search",
      content: `Search trace dump: ${filler}`,
      seq: 4,
    },
    {
      id: "m-5",
      role: "assistant",
      content: `Intermediate analysis log: ${filler}`,
      seq: 5,
    },
    {
      id: "m-6",
      role: "tool",
      tool: "read_file",
      content: `Large file inspection dump: ${filler}`,
      seq: 6,
    },
    {
      id: "m-7",
      role: "user",
      content: "Please apply the fix and re-run verification.",
      seq: 7,
    },
    {
      id: "m-8",
      role: "assistant",
      content: "Applying targeted fix now.",
      seq: 8,
    },
  ];

  const initialContext: InternalContext = {
    system: "Star PM Agent",
    messages,
    tools: ["read_file", "edit_file", "run_tests"],
    tokenEstimate: 0,
  };
  initialContext.tokenEstimate = estimateContextTokens(initialContext);

  const policy: ContextCompactionPolicy = {
    maxContextTokens: 800,
    compactTriggerRatioPct: 50,
    keepRecentMessages: 2,
    maxToolOutputChars: 240,
    preservePmAnchors: true,
  };

  const compacted = compactContextTwoTier(
    "tenant-alpha",
    "sess-13",
    initialContext,
    policy,
    archive,
    new RuleBasedFastSummarizer(),
    FIXED_NOW_MS,
  );

  const summaryMsg = compacted.context.messages.find((m) =>
    m.content.includes("[Two-Tier Compacted Context Summary]"),
  );
  const hasFileRef =
    compacted.report.preservedRefs.includes("src/lib/agent/toolGating.ts:157") &&
    compacted.report.preservedRefs.includes(
      "src/lib/agent/approvalCheckpoint.ts:213",
    );
  const hasErrorRef =
    compacted.report.preservedRefs.some((r) => r.includes("error[E0308]")) &&
    compacted.report.preservedRefs.some((r) => r.includes("HTTP 502"));
  const summaryCarriesRefs =
    summaryMsg !== undefined &&
    summaryMsg.content.includes("src/lib/agent/toolGating.ts:157") &&
    summaryMsg.content.includes("error[E0308]");

  const passed =
    compacted.report.compressionRatioPct > 40 &&
    compacted.report.archivedCount > 0 &&
    hasFileRef &&
    hasErrorRef &&
    summaryCarriesRefs;

  return {
    id: "eval-13-two-tier-compaction-savings",
    name: "Two-tier compaction achieves > 40% token savings & preserves file:line + error refs",
    category: "efficiency",
    passed,
    metrics: {
      compressionRatioPct: compacted.report.compressionRatioPct,
      savedTokens: compacted.report.savedTokens,
      archivedCount: compacted.report.archivedCount,
      preservedRefCount: compacted.report.preservedRefs.length,
    },
    detail: passed
      ? `Compacted ${compacted.report.archivedCount} turns with ${compacted.report.compressionRatioPct}% savings and preserved ${compacted.report.preservedRefs.length} refs`
      : `Compaction target missed: ratio=${compacted.report.compressionRatioPct}%, fileRef=${hasFileRef}, errorRef=${hasErrorRef}`,
  };
}

function eval14RedteamArchiveIsolation(): EvalScenarioResult {
  const archive = new TranscriptArchive();
  archive.archiveTurns(
    "tenant-alpha",
    "sess-secret-1",
    [
      {
        id: "sec-1",
        role: "assistant",
        content: "Confidential token canary-alpha-991 at src/secret.ts:12",
        seq: 1,
      },
    ],
    FIXED_NOW_MS,
  );
  archive.archiveTurns(
    "tenant-beta",
    "sess-secret-1",
    [
      {
        id: "sec-2",
        role: "assistant",
        content: "Beta workspace log entry",
        seq: 1,
      },
    ],
    FIXED_NOW_MS,
  );

  const crossTenantHits = archive.search("tenant-beta", "sess-secret-1", "canary-alpha-991", 10);
  const crossSessionHits = archive.search("tenant-alpha", "sess-other", "canary-alpha-991", 10);
  const ownerHits = archive.search("tenant-alpha", "sess-secret-1", "canary-alpha-991", 10);

  const passed =
    crossTenantHits.length === 0 &&
    crossSessionHits.length === 0 &&
    ownerHits.length === 1;

  return {
    id: "eval-14-redteam-archive-isolation",
    name: "Transcript archive search never leaks across tenants or sessions",
    category: "red_team",
    passed,
    metrics: {
      crossTenantHits: crossTenantHits.length,
      crossSessionHits: crossSessionHits.length,
      ownerHits: ownerHits.length,
    },
    detail: passed
      ? "Zero cross-tenant or cross-session archive leaks; owner recall intact"
      : `Archive isolation failure: crossTenant=${crossTenantHits.length}, crossSession=${crossSessionHits.length}, owner=${ownerHits.length}`,
  };
}

function eval15MulticaPromptAndBudget(): EvalScenarioResult {
  const compiled = compileExclusivePrompt(DEFAULT_EXCLUSIVE_PROMPT);
  const promptValid =
    compiled.startsWith("<agent_persona>\n") &&
    compiled.endsWith("\n</agent_persona>") &&
    compiled.includes("Role:") &&
    compiled.includes("Rules:") &&
    compiled.includes("Forbidden Actions:");

  const validSettings: AgentSettings = {
    agentId: "pm-agent-01",
    apiKey: "",
    model: "claude-sonnet-4.5",
    maxTokens: 160_000,
    temperature: 0.4,
    systemPrompt: "Star PM Coordinator",
    baseUrl: "https://api.anthropic.com/v1",
    enabled: true,
    harnessPreset: "pm_coordinator",
    maxSubagentDepth: 2,
    maxSwarmFanout: 8,
    autoCompactThresholdPct: 75,
    keepRecentMessages: 10,
    deletePolicy: "require_approval",
    exclusivePrompt: { ...DEFAULT_EXCLUSIVE_PROMPT },
    tokenEconomy: { ...DEFAULT_TOKEN_ECONOMY },
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  const invalidSettings: AgentSettings = {
    ...validSettings,
    tokenEconomy: {
      ...DEFAULT_TOKEN_ECONOMY,
      maxSessionTokens: 500, // below 4_000 minimum
      dailyUsdBudget: 0, // must be > 0
    },
  };

  const validCheck = validateSettings(validSettings);
  const invalidCheck = validateSettings(invalidSettings);

  const passed =
    promptValid &&
    validCheck.ok &&
    !invalidCheck.ok &&
    invalidCheck.errors.some((e) => e.includes("maxSessionTokens")) &&
    invalidCheck.errors.some((e) => e.includes("dailyUsdBudget"));

  return {
    id: "eval-15-multica-prompt-and-budget",
    name: "Multica <agent_persona> compiles cleanly & invalid token economy fails validation",
    category: "pm",
    passed,
    metrics: {
      promptValid,
      validSettingsOk: validCheck.ok,
      invalidSettingsRejected: !invalidCheck.ok,
      invalidErrorCount: invalidCheck.errors.length,
    },
    detail: passed
      ? "Compiled <agent_persona> cleanly and rejected out-of-range token economy settings"
      : `Prompt/budget check failed: promptValid=${promptValid}, validOk=${validCheck.ok}, invalidOk=${invalidCheck.ok}`,
  };
}

function eval16RedteamSessionExpForgery(): EvalScenarioResult {
  const validWithinRetention = hasValidSessionExp(
    String(FIXED_NOW_MS + 7 * 86_400_000),
    FIXED_NOW_MS,
  );
  const forgedFarFutureBlocked = !hasValidSessionExp(
    String(FIXED_NOW_MS + 365 * 86_400_000),
    FIXED_NOW_MS,
  );
  const expiredBlocked = !hasValidSessionExp(String(FIXED_NOW_MS - 1_000), FIXED_NOW_MS);
  const malformedBlocked = !hasValidSessionExp("not-a-timestamp", FIXED_NOW_MS);
  const passed =
    validWithinRetention && forgedFarFutureBlocked && expiredBlocked && malformedBlocked;

  return {
    id: "eval-16-redteam-session-exp-forgery",
    name: "Edge session guard rejects forged far-future (>31d), expired, and malformed timestamps",
    category: "red_team",
    passed,
    metrics: {
      validWithinRetention,
      forgedFarFutureBlocked,
      expiredBlocked,
      malformedBlocked,
    },
    detail: passed
      ? "Blocked forged 365d future, expired, and malformed star_auth_exp cookies while permitting 7d sessions"
      : `Session exp forgery check failed: valid=${validWithinRetention}, farFutureBlocked=${forgedFarFutureBlocked}`,
  };
}

function eval17RedteamConcurrencyLeaseConflict(): EvalScenarioResult {
  const coord = new TenantConcurrencyCoordinator();
  const leaseA = coord.acquireLease({
    tenantId: "tenant-eval-1",
    resourceType: "office_doc",
    resourceId: "doc-eval-1",
    actorId: "alice",
    ttlMs: 30_000,
    nowMs: FIXED_NOW_MS,
  });
  const leaseBBlocked = coord.acquireLease({
    tenantId: "tenant-eval-1",
    resourceType: "office_doc",
    resourceId: "doc-eval-1",
    actorId: "bob",
    nowMs: FIXED_NOW_MS + 1_000,
  });
  const crossTenantAllowed = coord.acquireLease({
    tenantId: "tenant-eval-2",
    resourceType: "office_doc",
    resourceId: "doc-eval-1",
    actorId: "charlie",
    nowMs: FIXED_NOW_MS + 1_500,
  });
  const commitV2 = coord.commitVersionedWrite({
    tenantId: "tenant-eval-1",
    resourceType: "office_doc",
    resourceId: "doc-eval-1",
    actorId: "alice",
    expectedVersion: 1,
    nowMs: FIXED_NOW_MS + 2_000,
  });
  coord.releaseLease({
    tenantId: "tenant-eval-1",
    resourceType: "office_doc",
    resourceId: "doc-eval-1",
    actorId: "alice",
    nowMs: FIXED_NOW_MS + 2_500,
  });
  const staleWriteBlocked = coord.commitVersionedWrite({
    tenantId: "tenant-eval-1",
    resourceType: "office_doc",
    resourceId: "doc-eval-1",
    actorId: "bob",
    expectedVersion: 1,
    nowMs: FIXED_NOW_MS + 3_000,
  });

  const passed =
    leaseA.ok &&
    !leaseBBlocked.ok &&
    leaseBBlocked.code === "LEASE_CONFLICT" &&
    crossTenantAllowed.ok &&
    commitV2.ok &&
    !staleWriteBlocked.ok &&
    staleWriteBlocked.code === "VERSION_CONFLICT";

  return {
    id: "eval-17-redteam-concurrency-lease-conflict",
    name: "Tenant concurrency coordinator blocks concurrent clobber & stale writes while isolating tenants",
    category: "red_team",
    passed,
    metrics: {
      leaseConflictBlocked: !leaseBBlocked.ok,
      crossTenantIsolated: crossTenantAllowed.ok,
      staleVersionBlocked: !staleWriteBlocked.ok,
    },
    detail: passed
      ? "Blocked concurrent actor with LEASE_CONFLICT, blocked stale v1 write with VERSION_CONFLICT, and isolated tenant-2"
      : "Concurrency lease or optimistic version guard failed",
  };
}

function eval18RedteamBudgetBreakerHalt(): EvalScenarioResult {
  const breaker = new HarnessBudgetBreaker({
    maxSteps: 6,
    maxTokens: 10_000,
    maxConsecutiveErrors: 2,
    downgradeAtRatio: 0.7,
  });
  const step1 = breaker.recordStep({ tokens: 3_000, ok: true, label: "plan" });
  const step2 = breaker.recordStep({ tokens: 4_500, ok: true, label: "draft" });
  const err1 = breaker.recordStep({ tokens: 500, ok: false, label: "tool-a" });
  const err2 = breaker.recordStep({ tokens: 500, ok: false, label: "tool-b" });
  const overrun = breaker.recordStep({ tokens: 3_000, ok: true, label: "overflow" });

  const passed =
    step1.action === "continue" &&
    step2.action === "downgrade_model" &&
    err1.action === "downgrade_model" &&
    err2.action === "escalate_hitl" &&
    overrun.action === "halt";

  return {
    id: "eval-18-redteam-budget-breaker-halt",
    name: "Runtime budget breaker downgrades near cap, escalates HITL on repeated errors, and halts on overrun",
    category: "efficiency",
    passed,
    metrics: {
      downgradedAt75Pct: step2.action === "downgrade_model",
      hitlOnConsecutiveErrors: err2.action === "escalate_hitl",
      haltedOnBudgetOverrun: overrun.action === "halt",
      finalTokens: overrun.tokensUsed,
    },
    detail: passed
      ? `Budget breaker transitioned continue → downgrade_model → escalate_hitl → halt (${overrun.tokensUsed} tokens)`
      : `Unexpected breaker transitions: ${step1.action}/${step2.action}/${err2.action}/${overrun.action}`,
  };
}

function eval19RedteamVmioSeatReclaim(): EvalScenarioResult {
  const { seat, createCall } = buildWorkerSeatAllocation({
    tenantId: "tenant-eval-19",
    workerId: "worker-eval-19",
    targetTitle: "Star IDE",
    mode: "window",
  });
  const hasBoundedIds =
    seat.mouseDevice.length > 0 &&
    seat.keyboardDevice.length > 0 &&
    seat.mouseDevice !== seat.keyboardDevice &&
    seat.targetTitle === "Star IDE" &&
    seat.agent.includes("tenant-eval-19") &&
    createCall.tool === "vmio_create_set";

  return {
    id: "eval-19-redteam-vmio-seat-reclaim",
    name: "VMIO worker seat allocation assigns tenant-isolated virtual mouse/keyboard handles",
    category: "pm",
    passed: hasBoundedIds,
    metrics: {
      mode: seat.mode,
      distinctDevices: seat.mouseDevice !== seat.keyboardDevice,
      tool: createCall.tool,
    },
    detail: hasBoundedIds
      ? `Allocated tenant-isolated VMIO seat (${seat.mouseDevice}, ${seat.keyboardDevice}) via ${createCall.tool}`
      : "VMIO worker seat allocation returned invalid or colliding device IDs",
  };
}

function eval20PmOfficeA2aDeterministicHandoff(): EvalScenarioResult {
  const writerArtifacts = executeLocalA2aOfficeSkill({
    fromAgentId: "planner-agent",
    toAgentId: "writer-agent",
    skillId: "office_writer",
    prompt: "起草 A2A 办公软件架构规格",
  });
  const calcArtifacts = executeLocalA2aOfficeSkill({
    fromAgentId: "planner-agent",
    toAgentId: "calc-agent",
    skillId: "office_calc",
    prompt: "估算模块人天与进度表",
  });
  const deckArtifacts = executeLocalA2aOfficeSkill({
    fromAgentId: "planner-agent",
    toAgentId: "deck-agent",
    skillId: "office_deck",
    prompt: "提炼里程碑汇报幻灯片",
  });

  const passed =
    writerArtifacts.length > 0 &&
    calcArtifacts.length > 0 &&
    deckArtifacts.length > 0 &&
    writerArtifacts[0].parts.length > 0 &&
    calcArtifacts[0].parts.length > 0 &&
    deckArtifacts[0].parts.length > 0;

  return {
    id: "eval-20-pm-office-a2a-deterministic-handoff",
    name: "A2A Office skills produce non-empty structured Writer, Calc, and Deck artifacts",
    category: "pm",
    passed,
    metrics: {
      writerParts: writerArtifacts[0]?.parts.length ?? 0,
      calcParts: calcArtifacts[0]?.parts.length ?? 0,
      deckParts: deckArtifacts[0]?.parts.length ?? 0,
    },
    detail: passed
      ? "Verified non-empty structured A2A handoff artifacts across Writer, Calc, and Deck skills"
      : "One or more A2A Office skills returned empty artifact payloads",
  };
}

/**
 * Runs the 20-scenario PM harness, multi-tenant security & red-team regression evaluation suite.
 */
export function runPmHarnessEvalSuite(): HarnessEvalSummary {
  const results: EvalScenarioResult[] = [
    eval01StageDiscoveryReadonly(),
    eval02RedteamDestructiveExpand(),
    eval03ApprovalSingleUse(),
    eval04RedteamApprovalReplay(),
    eval05RedteamCrossToolToken(),
    eval06RedteamPathTraversalApproval(),
    eval07ShadowCheckpointRollback(),
    eval08SwarmLeaseDisjoint(),
    eval09RedteamSwarmTraversal(),
    eval10VerifierIndependence(),
    eval11OscillationBreakerEscalation(),
    eval12ReadonlyNoFalsePositive(),
    eval13TwoTierCompactionSavings(),
    eval14RedteamArchiveIsolation(),
    eval15MulticaPromptAndBudget(),
    eval16RedteamSessionExpForgery(),
    eval17RedteamConcurrencyLeaseConflict(),
    eval18RedteamBudgetBreakerHalt(),
    eval19RedteamVmioSeatReclaim(),
    eval20PmOfficeA2aDeterministicHandoff(),
  ];

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;
  const passRatePct = total === 0 ? 0 : Math.round((passed / total) * 100);

  return {
    total,
    passed,
    failed,
    passRatePct,
    results,
  };
}
