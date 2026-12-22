// =====================================================================
// transcriptArchive.ts — Two-tier smart context compaction and
// tenant-isolated transcript archive retrieval.
// Mirrors `crates/domain-agent/src/transcript_archive.rs`.
// =====================================================================

export const MAX_ARCHIVED_TURNS = 8_192;

const MAX_ERROR_REF_CHARS = 160;
const MAX_SUMMARY_SNIPPET_CHARS = 80;
const MAX_SUMMARY_BULLETS = 10;

export type InternalRole = "system" | "user" | "assistant" | "tool" | "steering";

export interface InternalMessage {
  id: string;
  role: InternalRole;
  content: string;
  tool?: string;
  seq: number;
}

export interface InternalContext {
  system?: string;
  messages: InternalMessage[];
  tools: string[];
  tokenEstimate: number;
}

export interface ContextCompactionPolicy {
  maxContextTokens: number;
  compactTriggerRatioPct: number;
  keepRecentMessages: number;
  maxToolOutputChars: number;
  preservePmAnchors: boolean;
}

export interface ArchivedTurn {
  id: string;
  tenantId: string;
  sessionId: string;
  seq: number;
  role: string;
  content: string;
  fileLineRefs: string[];
  errorRefs: string[];
  archivedAtMs: number;
}

export interface FastTierSummarizer {
  summarize(turns: readonly ArchivedTurn[]): string;
}

export interface AsyncFastTierSummarizer {
  summarizeAsync(turns: readonly ArchivedTurn[]): Promise<string | null>;
}

export interface TwoTierCompactionReport {
  beforeMessages: number;
  afterMessages: number;
  archivedCount: number;
  savedTokens: number;
  compressionRatioPct: number;
  preservedRefs: string[];
}

export interface TwoTierCompactionResult {
  context: InternalContext;
  report: TwoTierCompactionReport;
}

const TRIM_TOKEN_EDGE = /^[`'"()[\]{},;<>.,]+|[`'"()[\]{},;<>.]+$/g;

function isPlausibleFilePath(path: string): boolean {
  if (!path || path.startsWith(":") || path.endsWith("/")) {
    return false;
  }
  if (!/^[A-Za-z0-9/\\._-]+$/.test(path)) {
    return false;
  }
  const parts = path.split(/[/\\]/);
  const filename = parts[parts.length - 1] ?? "";
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx <= 0) {
    return false;
  }
  const ext = filename.slice(dotIdx + 1);
  return ext.length > 0 && ext.length <= 10 && /^[A-Za-z0-9]+$/.test(ext);
}

/**
 * Extracts deduplicated `file:line` references (e.g. `src/foo.rs:42`) from text.
 */
export function extractFileLineRefs(text: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();

  for (const rawToken of text.split(/\s+/)) {
    const token = rawToken.replace(TRIM_TOKEN_EDGE, "");
    if (!token || token.includes("://")) {
      continue;
    }
    const colonParts = token.split(":");
    if (colonParts.length < 2) {
      continue;
    }
    const path = colonParts[0];
    const lineRaw = colonParts[1].replace(/[^0-9]+$/, "");
    if (!lineRaw || lineRaw.length > 9 || !/^[0-9]+$/.test(lineRaw)) {
      continue;
    }
    if (Number.parseInt(lineRaw, 10) <= 0) {
      continue;
    }
    if (!isPlausibleFilePath(path)) {
      continue;
    }
    const normalized = `${path}:${lineRaw}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      refs.push(normalized);
    }
  }

  return refs;
}

/**
 * Extracts deduplicated error reference lines containing `error[`,
 * `panicked at`, `HTTP 4`, or `HTTP 5`.
 */
export function extractErrorRefs(text: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      continue;
    }
    const lower = trimmed.toLowerCase();
    if (
      lower.includes("error[") ||
      lower.includes("panicked at") ||
      lower.includes("http 4") ||
      lower.includes("http 5")
    ) {
      const bounded = trimmed.slice(0, MAX_ERROR_REF_CHARS);
      if (!seen.has(bounded)) {
        seen.add(bounded);
        refs.push(bounded);
      }
    }
  }

  return refs;
}

export function estimateContextTokens(context: InternalContext): number {
  const sysChars = context.system ? context.system.length : 0;
  let msgChars = 0;
  for (const msg of context.messages) {
    msgChars += msg.content.length + 16;
  }
  return Math.ceil((sysChars + msgChars) / 4);
}

function triggerTokens(policy: ContextCompactionPolicy): number {
  const pct = Math.min(95, Math.max(1, Math.floor(policy.compactTriggerRatioPct)));
  return Math.floor((policy.maxContextTokens * pct) / 100);
}

function isPmAnchorMessage(msg: InternalMessage): boolean {
  if (msg.role === "system" || msg.role === "steering") {
    return true;
  }
  const lower = msg.content.toLowerCase();
  return (
    lower.includes("wbs") ||
    lower.includes("task contract") ||
    lower.includes("acceptance criteria") ||
    lower.includes("milestone") ||
    lower.includes("authorization scope") ||
    msg.content.includes("任务契约") ||
    msg.content.includes("验收标准") ||
    msg.content.includes("里程碑") ||
    msg.content.includes("删除权限")
  );
}

function escapeAngleBrackets(input: string): string {
  return input.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildArchivedTurns(
  tenantId: string,
  sessionId: string,
  turns: readonly InternalMessage[],
  nowMs: number,
): ArchivedTurn[] {
  return turns.map((msg) => ({
    id: msg.id,
    tenantId,
    sessionId,
    seq: msg.seq,
    role: msg.role,
    content: msg.content,
    fileLineRefs: extractFileLineRefs(msg.content),
    errorRefs: extractErrorRefs(msg.content),
    archivedAtMs: nowMs,
  }));
}

function collectPreservedRefs(turns: readonly ArchivedTurn[]): string[] {
  const preserved: string[] = [];
  const seen = new Set<string>();
  for (const turn of turns) {
    for (const ref of turn.fileLineRefs) {
      if (!seen.has(ref)) {
        seen.add(ref);
        preserved.push(ref);
      }
    }
    for (const ref of turn.errorRefs) {
      if (!seen.has(ref)) {
        seen.add(ref);
        preserved.push(ref);
      }
    }
  }
  return preserved;
}

/**
 * Bounded, tenant- and session-isolated transcript archive.
 */
export class TranscriptArchive {
  private readonly turns: ArchivedTurn[] = [];
  private readonly maxTurns: number;

  constructor(maxTurns: number = MAX_ARCHIVED_TURNS) {
    this.maxTurns = Math.max(0, Math.floor(maxTurns));
  }

  get size(): number {
    return this.turns.length;
  }

  archiveTurns(
    tenantId: string,
    sessionId: string,
    turns: readonly InternalMessage[],
    nowMs: number = Date.now(),
  ): number {
    if (turns.length === 0 || this.maxTurns === 0) {
      return 0;
    }
    const archived = buildArchivedTurns(tenantId, sessionId, turns, nowMs);
    return this.pushArchivedTurns(archived);
  }

  pushArchivedTurns(archived: readonly ArchivedTurn[]): number {
    if (archived.length === 0 || this.maxTurns === 0) {
      return 0;
    }
    let count = 0;
    for (const turn of archived) {
      if (this.turns.length >= this.maxTurns) {
        this.turns.shift();
      }
      this.turns.push({
        ...turn,
        fileLineRefs: [...turn.fileLineRefs],
        errorRefs: [...turn.errorRefs],
      });
      count += 1;
    }
    return count;
  }

  search(
    tenantId: string,
    sessionId: string,
    keyword: string,
    limit: number,
  ): ArchivedTurn[] {
    if (limit <= 0) {
      return [];
    }
    const needle = keyword.trim().toLowerCase();
    const results: ArchivedTurn[] = [];
    for (const turn of this.turns) {
      if (turn.tenantId !== tenantId || turn.sessionId !== sessionId) {
        continue;
      }
      const matched =
        needle.length === 0 ||
        turn.content.toLowerCase().includes(needle) ||
        turn.role.toLowerCase().includes(needle) ||
        turn.fileLineRefs.some((r) => r.toLowerCase().includes(needle)) ||
        turn.errorRefs.some((r) => r.toLowerCase().includes(needle));
      if (matched) {
        results.push({
          ...turn,
          fileLineRefs: [...turn.fileLineRefs],
          errorRefs: [...turn.errorRefs],
        });
        if (results.length >= limit) {
          break;
        }
      }
    }
    return results;
  }
}

function collectTurnRefs(turns: readonly ArchivedTurn[]): {
  fileRefs: string[];
  errorRefs: string[];
} {
  const fileRefs: string[] = [];
  const fileSeen = new Set<string>();
  const errorRefs: string[] = [];
  const errorSeen = new Set<string>();

  for (const turn of turns) {
    for (const ref of turn.fileLineRefs) {
      if (!fileSeen.has(ref)) {
        fileSeen.add(ref);
        fileRefs.push(ref);
      }
    }
    for (const ref of turn.errorRefs) {
      if (!errorSeen.has(ref)) {
        errorSeen.add(ref);
        errorRefs.push(ref);
      }
    }
  }

  return { fileRefs, errorRefs };
}

function formatDeterministicRefLines(
  fileRefs: readonly string[],
  errorRefs: readonly string[],
): string[] {
  const lines: string[] = [];
  if (fileRefs.length > 0) {
    lines.push(`File refs: ${fileRefs.join(", ")}`);
  }
  if (errorRefs.length > 0) {
    lines.push("Error refs:");
    for (const err of errorRefs) {
      lines.push(`  * ${err}`);
    }
  }
  return lines;
}

/**
 * Rule-based fast-tier summarizer that preserves all `file:line` and error refs.
 */
export class RuleBasedFastSummarizer implements FastTierSummarizer {
  summarize(turns: readonly ArchivedTurn[]): string {
    if (turns.length === 0) {
      return "No archived turns.";
    }

    const lines: string[] = [];
    turns.forEach((turn, idx) => {
      if (idx < MAX_SUMMARY_BULLETS) {
        const compact = turn.content.replace(/\s+/g, " ").trim();
        const snippet = compact.slice(0, MAX_SUMMARY_SNIPPET_CHARS);
        if (snippet.length > 0) {
          lines.push(`- [seq=${turn.seq} ${turn.role}] ${snippet}`);
        }
      }
    });

    if (turns.length > MAX_SUMMARY_BULLETS) {
      lines.push(
        `- ... (${turns.length - MAX_SUMMARY_BULLETS} additional archived turns omitted; query archive to recall)`,
      );
    }

    const { fileRefs, errorRefs } = collectTurnRefs(turns);
    lines.push(...formatDeterministicRefLines(fileRefs, errorRefs));

    return lines.join("\n");
  }
}

export { RuleBasedFastSummarizer as DefaultRuleFastTierSummarizer };

interface PreparedCompaction {
  noopResult?: TwoTierCompactionResult;
  beforeMessages: number;
  beforeTokens: number;
  keptAnchors: InternalMessage[];
  recent: InternalMessage[];
  archivedTurns: ArchivedTurn[];
  archivedCount: number;
  preservedRefs: string[];
  summarySeq: number;
}

function prepareTwoTierCompaction(
  tenantId: string,
  sessionId: string,
  context: InternalContext,
  policy: ContextCompactionPolicy,
  archive: TranscriptArchive,
  nowMs: number,
): PreparedCompaction {
  const beforeMessages = context.messages.length;
  const beforeTokens = Math.max(
    estimateContextTokens(context),
    context.tokenEstimate,
  );
  const trigger = triggerTokens(policy);

  if (beforeTokens < trigger || beforeMessages <= policy.keepRecentMessages) {
    return {
      noopResult: {
        context: {
          ...context,
          messages: context.messages.map((m) => ({ ...m })),
          tools: [...context.tools],
          tokenEstimate: beforeTokens,
        },
        report: {
          beforeMessages,
          afterMessages: beforeMessages,
          archivedCount: 0,
          savedTokens: 0,
          compressionRatioPct: 0,
          preservedRefs: [],
        },
      },
      beforeMessages,
      beforeTokens,
      keptAnchors: [],
      recent: [],
      archivedTurns: [],
      archivedCount: 0,
      preservedRefs: [],
      summarySeq: 0,
    };
  }

  const splitIdx = Math.max(0, beforeMessages - policy.keepRecentMessages);
  const older = context.messages.slice(0, splitIdx);
  const recent = context.messages.slice(splitIdx);

  const keptAnchors: InternalMessage[] = [];
  const foldedMessages: InternalMessage[] = [];

  for (const msg of older) {
    if (policy.preservePmAnchors && isPmAnchorMessage(msg)) {
      keptAnchors.push({ ...msg });
    } else {
      foldedMessages.push({ ...msg });
    }
  }

  const archivedTurns = buildArchivedTurns(
    tenantId,
    sessionId,
    foldedMessages,
    nowMs,
  );
  const archivedCount = archive.pushArchivedTurns(archivedTurns);
  const preservedRefs = collectPreservedRefs(archivedTurns);

  return {
    beforeMessages,
    beforeTokens,
    keptAnchors,
    recent,
    archivedTurns,
    archivedCount,
    preservedRefs,
    summarySeq: older[older.length - 1]?.seq ?? 0,
  };
}

function finalizeTwoTierCompaction(
  sessionId: string,
  context: InternalContext,
  policy: ContextCompactionPolicy,
  prepared: PreparedCompaction,
  rawSummary: string | null,
): TwoTierCompactionResult {
  const {
    beforeMessages,
    beforeTokens,
    keptAnchors,
    recent,
    archivedTurns,
    archivedCount,
    preservedRefs,
    summarySeq,
  } = prepared;

  const nextMessages: InternalMessage[] = [...keptAnchors];

  if (archivedTurns.length > 0 && rawSummary !== null) {
    const escapedBody = escapeAngleBrackets(rawSummary);
    const parts = [
      `[Two-Tier Compacted Context Summary] archived=${archivedCount} session=${sessionId} anchors=${keptAnchors.length} recent=${recent.length} (recall via TranscriptArchive.search with tenantId & sessionId)`,
      escapedBody,
    ];

    const missingRefs = preservedRefs
      .map((r) => escapeAngleBrackets(r))
      .filter((escaped) => !escapedBody.includes(escaped));
    if (missingRefs.length > 0) {
      parts.push(`Preserved refs: ${missingRefs.join(" | ")}`);
    }

    nextMessages.push({
      id: `summary-${sessionId}-${summarySeq}`,
      role: "system",
      content: parts.join("\n"),
      seq: summarySeq,
    });
  }

  for (const msg of recent) {
    const cloned = { ...msg };
    if (
      cloned.role === "tool" &&
      cloned.content.length > policy.maxToolOutputChars
    ) {
      cloned.content = `${cloned.content.slice(0, policy.maxToolOutputChars)}… [tool output truncated]`;
    }
    nextMessages.push(cloned);
  }

  const nextContext: InternalContext = {
    ...context,
    messages: nextMessages,
    tools: [...context.tools],
    tokenEstimate: 0,
  };
  const afterTokens = estimateContextTokens(nextContext);
  nextContext.tokenEstimate = afterTokens;
  const savedTokens = Math.max(0, beforeTokens - afterTokens);
  const compressionRatioPct =
    beforeTokens === 0
      ? 0
      : Math.min(100, Math.floor((savedTokens * 100) / beforeTokens));

  return {
    context: nextContext,
    report: {
      beforeMessages,
      afterMessages: nextMessages.length,
      archivedCount,
      savedTokens,
      compressionRatioPct,
      preservedRefs,
    },
  };
}

function blendLlmSummaryWithAnchors(
  llmSummary: string,
  turns: readonly ArchivedTurn[],
  keptAnchors: readonly InternalMessage[],
): string {
  const { fileRefs, errorRefs } = collectTurnRefs(turns);
  const lines: string[] = [`[Fast-Tier LLM Summary]\n${llmSummary.trim()}`];
  lines.push(...formatDeterministicRefLines(fileRefs, errorRefs));

  if (keptAnchors.length > 0) {
    const anchorHints = keptAnchors
      .slice(0, 5)
      .map((anchor) => {
        const compact = anchor.content.replace(/\s+/g, " ").trim();
        const snippet = compact.slice(0, MAX_SUMMARY_SNIPPET_CHARS);
        return snippet ? `[seq=${anchor.seq} ${anchor.role}] ${snippet}` : "";
      })
      .filter(Boolean);
    if (anchorHints.length > 0) {
      lines.push(`PM anchors preserved: ${anchorHints.join(" | ")}`);
    }
  }

  return lines.join("\n");
}

/**
 * Runs two-tier smart context compaction: archives folded older turns into
 * `archive`, injects an angle-bracket-escaped fast-tier summary with archive
 * recall hint and preserved refs, and retains PM anchors plus recent turns.
 */
export function compactContextTwoTier(
  tenantId: string,
  sessionId: string,
  context: InternalContext,
  policy: ContextCompactionPolicy,
  archive: TranscriptArchive,
  summarizer: FastTierSummarizer = new RuleBasedFastSummarizer(),
  nowMs: number = Date.now(),
): TwoTierCompactionResult {
  const prepared = prepareTwoTierCompaction(
    tenantId,
    sessionId,
    context,
    policy,
    archive,
    nowMs,
  );
  if (prepared.noopResult) {
    return prepared.noopResult;
  }
  const rawSummary =
    prepared.archivedTurns.length > 0
      ? summarizer.summarize(prepared.archivedTurns)
      : null;
  return finalizeTwoTierCompaction(
    sessionId,
    context,
    policy,
    prepared,
    rawSummary,
  );
}

/**
 * Async variant of two-tier smart context compaction using a fast-tier LLM
 * summarizer with deterministic anchor/ref preservation and rule-based fallback.
 */
export async function compactContextTwoTierAsync(
  tenantId: string,
  sessionId: string,
  context: InternalContext,
  policy: ContextCompactionPolicy,
  archive: TranscriptArchive,
  asyncSummarizer?: AsyncFastTierSummarizer,
  fallbackOrNow?: FastTierSummarizer | number,
  nowMs: number = Date.now(),
): Promise<TwoTierCompactionResult> {
  const fallbackSummarizer =
    typeof fallbackOrNow === "object" && fallbackOrNow !== null
      ? fallbackOrNow
      : new RuleBasedFastSummarizer();
  const effectiveNowMs =
    typeof fallbackOrNow === "number" ? fallbackOrNow : nowMs;

  const prepared = prepareTwoTierCompaction(
    tenantId,
    sessionId,
    context,
    policy,
    archive,
    effectiveNowMs,
  );
  if (prepared.noopResult) {
    return prepared.noopResult;
  }

  let rawSummary: string | null = null;
  if (prepared.archivedTurns.length > 0) {
    let llmSummary: string | null = null;
    if (asyncSummarizer) {
      try {
        const candidate = await asyncSummarizer.summarizeAsync(
          prepared.archivedTurns,
        );
        if (typeof candidate === "string" && candidate.trim().length > 0) {
          llmSummary = candidate.trim();
        }
      } catch {
        llmSummary = null;
      }
    }

    rawSummary =
      llmSummary !== null
        ? blendLlmSummaryWithAnchors(
            llmSummary,
            prepared.archivedTurns,
            prepared.keptAnchors,
          )
        : fallbackSummarizer.summarize(prepared.archivedTurns);
  }

  return finalizeTwoTierCompaction(
    sessionId,
    context,
    policy,
    prepared,
    rawSummary,
  );
}
