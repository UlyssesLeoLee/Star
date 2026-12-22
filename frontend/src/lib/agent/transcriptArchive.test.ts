// =====================================================================
// transcriptArchive.test.ts — Two-tier smart context compaction &
// tenant-isolated transcript archive recall tests.
// =====================================================================

import { describe, it, expect, vi } from "vitest";
import {
  TranscriptArchive,
  RuleBasedFastSummarizer,
  DefaultRuleFastTierSummarizer,
  compactContextTwoTier,
  compactContextTwoTierAsync,
  extractFileLineRefs,
  extractErrorRefs,
  type AsyncFastTierSummarizer,
  type ContextCompactionPolicy,
  type InternalContext,
  type InternalMessage,
} from "./transcriptArchive";

const NOW_MS = 1_700_000_000_000;

function makeMsg(
  seq: number,
  role: InternalMessage["role"],
  content: string,
): InternalMessage {
  return {
    id: `msg-${seq}`,
    role,
    content,
    tool: role === "tool" ? "cargo_check" : undefined,
    seq,
  };
}

describe("extractFileLineRefs & extractErrorRefs", () => {
  it("extracts compiler file:line references and error signatures while ignoring URLs", () => {
    const log = [
      "error[E0308]: mismatched types at crates/domain-agent/src/lib.rs:142:9",
      "thread 'main' panicked at src/worker.rs:88:5: index out of bounds",
      "Upstream returned HTTP 503 Service Unavailable and HTTP 429 Too Many Requests",
      "Ignore https://example.com:8443/health and bare label foo:12",
    ].join("\n");

    expect(extractFileLineRefs(log)).toEqual([
      "crates/domain-agent/src/lib.rs:142",
      "src/worker.rs:88",
    ]);

    const errors = extractErrorRefs(log);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain("error[E0308]");
    expect(errors[1]).toContain("panicked at");
    expect(errors[2]).toContain("HTTP 503");
  });
});

describe("TranscriptArchive", () => {
  it("enforces strict tenant and session isolation on search", () => {
    const archive = new TranscriptArchive();
    archive.archiveTurns(
      "tenant-a",
      "session-1",
      [makeMsg(1, "tool", "error[E0599]: missing method at src/auth.rs:42")],
      NOW_MS,
    );
    archive.archiveTurns(
      "tenant-b",
      "session-1",
      [makeMsg(2, "tool", "HTTP 500 internal error at src/billing.rs:19")],
      NOW_MS,
    );
    archive.archiveTurns(
      "tenant-a",
      "session-2",
      [makeMsg(3, "assistant", "Resolved src/auth.rs:42 in another session")],
      NOW_MS,
    );

    const hits = archive.search("tenant-a", "session-1", "src/auth.rs:42", 10);
    expect(hits).toHaveLength(1);
    expect(hits[0].tenantId).toBe("tenant-a");
    expect(hits[0].sessionId).toBe("session-1");

    expect(
      archive.search("tenant-b", "session-1", "src/auth.rs:42", 10),
    ).toEqual([]);
    expect(
      archive.search("tenant-a", "session-1", "another session", 10),
    ).toEqual([]);
  });

  it("evicts oldest turns when exceeding capacity bound", () => {
    const archive = new TranscriptArchive(3);
    archive.archiveTurns(
      "tenant-a",
      "session-1",
      [
        makeMsg(1, "user", "turn one"),
        makeMsg(2, "user", "turn two"),
        makeMsg(3, "user", "turn three"),
        makeMsg(4, "user", "turn four"),
      ],
      NOW_MS,
    );

    expect(archive.size).toBe(3);
    const recalled = archive.search("tenant-a", "session-1", "", 10);
    expect(recalled.map((t) => t.seq)).toEqual([2, 3, 4]);
  });
});

describe("compactContextTwoTier", () => {
  it("archives folded turns, preserves PM anchors and refs, escapes angle brackets, and supports recall", () => {
    const archive = new TranscriptArchive();
    const summarizer = new RuleBasedFastSummarizer();
    const policy: ContextCompactionPolicy = {
      maxContextTokens: 400,
      compactTriggerRatioPct: 50,
      keepRecentMessages: 2,
      maxToolOutputChars: 40,
      preservePmAnchors: true,
    };

    const context: InternalContext = {
      system: "You are a disciplined engineering agent.",
      tools: ["read_file"],
      tokenEstimate: 0,
      messages: [
        makeMsg(
          1,
          "user",
          "Task Contract & WBS: implement N8.2 compaction with tenant isolation.",
        ),
        makeMsg(
          2,
          "tool",
          `error[E0308]: expected <Vec<String>> at src/foo.rs:42 ${"verbose_log ".repeat(40)}`,
        ),
        makeMsg(
          3,
          "assistant",
          `Investigating <script>alert(1)</script> panicked at src/bar.rs:99 ${"analysis_detail ".repeat(40)}`,
        ),
        makeMsg(
          4,
          "tool",
          `Gateway returned HTTP 404 Not Found ${"trace_line ".repeat(40)}`,
        ),
        makeMsg(5, "user", "Keep this recent user turn intact."),
        makeMsg(
          6,
          "tool",
          "0123456789012345678901234567890123456789_extra_tail_to_truncate",
        ),
      ],
    };

    const { context: compacted, report } = compactContextTwoTier(
      "tenant-a",
      "session-1",
      context,
      policy,
      archive,
      summarizer,
      NOW_MS,
    );

    expect(report.beforeMessages).toBe(6);
    expect(report.archivedCount).toBe(3);
    expect(report.afterMessages).toBe(4);
    expect(report.savedTokens).toBeGreaterThan(0);
    expect(report.compressionRatioPct).toBeGreaterThan(0);
    expect(report.preservedRefs).toContain("src/foo.rs:42");
    expect(report.preservedRefs).toContain("src/bar.rs:99");
    expect(report.preservedRefs.some((r) => r.includes("error[E0308]"))).toBe(
      true,
    );
    expect(report.preservedRefs.some((r) => r.includes("panicked at"))).toBe(
      true,
    );
    expect(report.preservedRefs.some((r) => r.includes("HTTP 404"))).toBe(true);

    // PM anchor preserved at index 0.
    expect(compacted.messages[0].content).toContain("Task Contract");

    // Fast-tier summary at index 1 has recall hint, refs, and escaped `<`/`>`.
    const summaryMsg = compacted.messages[1];
    expect(summaryMsg.role).toBe("system");
    expect(summaryMsg.content).toContain("TranscriptArchive.search");
    expect(summaryMsg.content).toContain("src/foo.rs:42");
    expect(summaryMsg.content).toContain("src/bar.rs:99");
    expect(summaryMsg.content).not.toContain("<");
    expect(summaryMsg.content).not.toContain(">");
    expect(summaryMsg.content).toContain("&lt;");
    expect(summaryMsg.content).toContain("&gt;");

    // Recent tool output truncated.
    expect(compacted.messages[3].content.endsWith("… [tool output truncated]")).toBe(
      true,
    );

    // Recall search finds the archived HTTP 404 turn.
    const recalled = archive.search("tenant-a", "session-1", "HTTP 404", 5);
    expect(recalled).toHaveLength(1);
    expect(recalled[0].seq).toBe(4);
  });

  it("is a no-op when below the trigger watermark", () => {
    const archive = new TranscriptArchive();
    const policy: ContextCompactionPolicy = {
      maxContextTokens: 160_000,
      compactTriggerRatioPct: 75,
      keepRecentMessages: 10,
      maxToolOutputChars: 240,
      preservePmAnchors: true,
    };
    const context: InternalContext = {
      messages: [makeMsg(1, "user", "short prompt")],
      tools: [],
      tokenEstimate: 0,
    };

    const { context: next, report } = compactContextTwoTier(
      "tenant-a",
      "session-1",
      context,
      policy,
      archive,
      new RuleBasedFastSummarizer(),
      NOW_MS,
    );

    expect(report.archivedCount).toBe(0);
    expect(report.savedTokens).toBe(0);
    expect(report.compressionRatioPct).toBe(0);
    expect(next.messages).toHaveLength(1);
    expect(archive.size).toBe(0);
  });
});

describe("compactContextTwoTierAsync", () => {
  const buildLongContext = (): InternalContext => ({
    system: "You are a disciplined engineering agent.",
    tools: ["read_file"],
    tokenEstimate: 0,
    messages: [
      makeMsg(
        1,
        "user",
        "Task Contract & WBS: implement N18.2 async compaction with anchor preservation.",
      ),
      makeMsg(
        2,
        "tool",
        `error[E0308]: expected <Vec<String>> at src/foo.rs:42 ${"verbose_log ".repeat(40)}`,
      ),
      makeMsg(
        3,
        "assistant",
        `Investigating <script>alert(1)</script> panicked at src/bar.rs:99 ${"analysis_detail ".repeat(40)}`,
      ),
      makeMsg(
        4,
        "tool",
        `Gateway returned HTTP 503 Service Unavailable ${"trace_line ".repeat(40)}`,
      ),
      makeMsg(5, "user", "Keep this recent user turn intact."),
      makeMsg(
        6,
        "tool",
        "0123456789012345678901234567890123456789_extra_tail_to_truncate",
      ),
    ],
  });

  const policy: ContextCompactionPolicy = {
    maxContextTokens: 400,
    compactTriggerRatioPct: 50,
    keepRecentMessages: 2,
    maxToolOutputChars: 40,
    preservePmAnchors: true,
  };

  it("blends non-empty LLM summary with deterministic file:line, error refs, and PM anchors while escaping angle brackets", async () => {
    const archive = new TranscriptArchive();
    const asyncSummarizer: AsyncFastTierSummarizer = {
      summarizeAsync: vi.fn().mockResolvedValue(
        "LLM summary: resolved type mismatch & <unsafe> gateway retry logic.",
      ),
    };

    const { context: compacted, report } = await compactContextTwoTierAsync(
      "tenant-a",
      "session-async-1",
      buildLongContext(),
      policy,
      archive,
      asyncSummarizer,
      NOW_MS,
    );

    expect(asyncSummarizer.summarizeAsync).toHaveBeenCalledTimes(1);
    expect(report.beforeMessages).toBe(6);
    expect(report.archivedCount).toBe(3);
    expect(report.afterMessages).toBe(4);
    expect(report.savedTokens).toBeGreaterThan(0);

    // PM anchor preserved verbatim at index 0.
    expect(compacted.messages[0].content).toContain("Task Contract & WBS");

    // Summary message includes LLM summary AND deterministic anchors/refs even though LLM omitted them.
    const summaryMsg = compacted.messages[1];
    expect(summaryMsg.role).toBe("system");
    expect(summaryMsg.content).toContain("LLM summary: resolved type mismatch");
    expect(summaryMsg.content).toContain("src/foo.rs:42");
    expect(summaryMsg.content).toContain("src/bar.rs:99");
    expect(summaryMsg.content).toContain("error[E0308]");
    expect(summaryMsg.content).toContain("panicked at");
    expect(summaryMsg.content).toContain("HTTP 503");
    expect(summaryMsg.content).toContain("PM anchors preserved:");
    expect(summaryMsg.content).not.toContain("<");
    expect(summaryMsg.content).not.toContain(">");
    expect(summaryMsg.content).toContain("&lt;unsafe&gt;");

    // Archived turns remain queryable via TranscriptArchive.
    const hits = archive.search("tenant-a", "session-async-1", "HTTP 503", 5);
    expect(hits).toHaveLength(1);
    expect(hits[0].seq).toBe(4);
  });

  it("falls back cleanly to DefaultRuleFastTierSummarizer when asyncSummarizer rejects or returns whitespace", async () => {
    const archiveErr = new TranscriptArchive();
    const throwingSummarizer: AsyncFastTierSummarizer = {
      summarizeAsync: vi.fn().mockRejectedValue(new Error("LLM timeout")),
    };

    const errResult = await compactContextTwoTierAsync(
      "tenant-a",
      "session-err",
      buildLongContext(),
      policy,
      archiveErr,
      throwingSummarizer,
      NOW_MS,
    );

    const expectedFallback = compactContextTwoTier(
      "tenant-a",
      "session-err",
      buildLongContext(),
      policy,
      new TranscriptArchive(),
      new DefaultRuleFastTierSummarizer(),
      NOW_MS,
    );
    expect(errResult.context.messages[1].content).toBe(
      expectedFallback.context.messages[1].content,
    );

    const archiveEmpty = new TranscriptArchive();
    const emptySummarizer: AsyncFastTierSummarizer = {
      summarizeAsync: vi.fn().mockResolvedValue("   \n\t  "),
    };

    const emptyResult = await compactContextTwoTierAsync(
      "tenant-a",
      "session-empty",
      buildLongContext(),
      policy,
      archiveEmpty,
      emptySummarizer,
      NOW_MS,
    );

    expect(emptyResult.context.messages[1].content).toBe(
      compactContextTwoTier(
        "tenant-a",
        "session-empty",
        buildLongContext(),
        policy,
        new TranscriptArchive(),
        new RuleBasedFastSummarizer(),
        NOW_MS,
      ).context.messages[1].content,
    );
  });

  it("skips asyncSummarizer and returns no-op when below trigger watermark", async () => {
    const archive = new TranscriptArchive();
    const asyncSummarizer: AsyncFastTierSummarizer = {
      summarizeAsync: vi.fn().mockResolvedValue("Should not be called"),
    };

    const result = await compactContextTwoTierAsync(
      "tenant-a",
      "session-noop",
      {
        messages: [makeMsg(1, "user", "short prompt")],
        tools: [],
        tokenEstimate: 0,
      },
      {
        maxContextTokens: 160_000,
        compactTriggerRatioPct: 75,
        keepRecentMessages: 10,
        maxToolOutputChars: 240,
        preservePmAnchors: true,
      },
      archive,
      asyncSummarizer,
      NOW_MS,
    );

    expect(asyncSummarizer.summarizeAsync).not.toHaveBeenCalled();
    expect(result.report.archivedCount).toBe(0);
    expect(archive.size).toBe(0);
  });
});
