import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setBackendTarget } from "@/lib/backendTarget";
import * as authLib from "@/lib/auth";
import {
  ALL_AGENT_IDS,
  agentKindDisplayLabel,
  credentialCategory,
  type CredentialKind,
} from "../types";
import { AgentCredentialStore } from "../credentials";
import {
  approveTicket,
  consumeApprovalToken,
  createApprovalTicket,
  createShadowCheckpoint,
  markShadowCheckpointRolledBack,
  rejectTicket,
} from "../approvalCheckpoint";
import {
  CoreEdgeClientError,
  fetchInboxSummary,
  fetchMemoryEntries,
} from "../coreEdgeClients";
import {
  HostBrokerClientError,
  consumeHostGrant,
  execLocalRuntimeCli,
  issueHostGrant,
  probeLocalHostCapabilities,
} from "../hostBrokerClient";
import {
  LiveChatClientError,
  sendLiveAgentChat,
  streamLiveAgentChat,
  summarizeArchivedTurnsWithFastTier,
} from "../liveChatClient";
import { compileExclusivePrompt, validateSettings, createInitialAgentSettings } from "../settings";
import { checkLeaseOverlap, detectOscillationStall, evaluateVerifierReport } from "../swarmGovernance";
import {
  RuleBasedFastSummarizer,
  TranscriptArchive,
  compactContextTwoTier,
  compactContextTwoTierAsync,
  extractErrorRefs,
  extractFileLineRefs,
  type ArchivedTurn,
  type InternalContext,
} from "../transcriptArchive";

describe("agent domain & client thorough coverage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    window.localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(authLib, "getSession").mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("maps every CredentialKind and agent kind display label", () => {
    expect(ALL_AGENT_IDS).toHaveLength(10);
    const expectations: Array<[CredentialKind, string]> = [
      ["openai", "llm"],
      ["claude", "llm"],
      ["anthropic", "llm"],
      ["google_gemini", "llm"],
      ["mistral", "llm"],
      ["github_copilot", "code_ai"],
      ["cursor", "code_ai"],
      ["openai_codex", "code_ai"],
      ["claude_code", "code_ai"],
      ["cline", "code_ai"],
      ["tavily", "search"],
      ["brave", "search"],
      ["serpapi", "search"],
      ["openai_embedding", "embedding"],
      ["cohere", "embedding"],
      ["voyage", "embedding"],
      ["custom", "custom"],
    ];
    for (const [kind, cat] of expectations) {
      expect(credentialCategory(kind)).toBe(cat);
    }

    expect(agentKindDisplayLabel("claude-sonnet")).toBe("Claude Sonnet");
    expect(agentKindDisplayLabel("gpt-4o")).toBe("GPT-4o");
    expect(agentKindDisplayLabel("codex")).toBe("Codex");
    expect(agentKindDisplayLabel("internal-vibe-coder")).toBe("Built-in Code Agent");
    expect(agentKindDisplayLabel("gemini-2")).toBe("Gemini");
    expect(agentKindDisplayLabel("minimax-v1")).toBe("MiniMax");
    expect(agentKindDisplayLabel("other-kind")).toBe("Custom Agent");
  });

  it("handles AgentCredentialStore corrupted JSON and missing record edge cases", () => {
    const store = new AgentCredentialStore();
    window.localStorage.setItem("star-agent-cred:SA-01", "{bad-json");
    expect(store.list("SA-01")).toEqual([]);

    const added = store.add("SA-01", { kind: "openai", displayName: "K1", envKey: "OPENAI_API_KEY" });
    const otherKind = store.add("SA-01", { kind: "claude", displayName: "C1", envKey: "ANTHROPIC_API_KEY" });
    const added2 = store.add("SA-01", { kind: "openai", displayName: "K2", envKey: "OPENAI_API_KEY_2" });
    // Now added.active is false while added2.active is true; adding added3 checks existing inactive credential branch (L59[1])
    const added3 = store.add("SA-01", { kind: "openai", displayName: "K3", envKey: "OPENAI_API_KEY_3" });
    expect(store.activate("SA-01", added.id)?.active).toBe(true);
    expect(store.getActive("SA-01", "openai")?.id).toBe(added.id);
    expect(store.getActive("SA-01", "tavily")).toBeNull();
    expect(store.remove("SA-01", otherKind.id)).toBe(true);
    expect(store.update("SA-01", added2.id, { displayName: "K2-v2" })?.displayName).toBe("K2-v2");
    void added3;
    expect(store.update("SA-01", "missing", { displayName: "X" })).toBeNull();
    expect(store.remove("SA-01", "missing")).toBe(false);
    expect(store.activate("SA-01", "missing")).toBeNull();
  });

  it("covers approvalCheckpoint fallback IDs and every fail-closed state guard", () => {
    const origRandomUuid = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    try {
      const t = createApprovalTicket({
        tenantId: "t1",
        sessionId: "s1",
        tool: "delete_file",
        targetPath: "tmp/a.txt",
        reason: "cleanup",
        nowMs: 1_000,
      });
      expect(t.ticketId.startsWith("tkt_")).toBe(true);
    } finally {
      Object.defineProperty(globalThis.crypto, "randomUUID", {
        value: origRandomUuid,
        configurable: true,
      });
    }

    expect(
      createApprovalTicket({
        tenantId: "t1",
        sessionId: "s1",
        tool: "delete_file",
        targetPath: "a",
        reason: "r",
      }).expiresAtMs,
    ).toBeGreaterThan(0);

    const cp = createShadowCheckpoint({
      tenantId: "t1",
      sessionId: "s1",
      worktreePath: "w",
      gitRef: "HEAD",
      label: "cp",
    });
    expect(markShadowCheckpointRolledBack(cp, "wrong-tenant").ok).toBe(false);
    const rb1 = markShadowCheckpointRolledBack(cp, "t1");
    expect(rb1.ok).toBe(true);
    if (rb1.ok) {
      expect(markShadowCheckpointRolledBack(rb1.checkpoint, "t1").ok).toBe(false);
    }

    const base = createApprovalTicket({
      ticketId: "tkt_1",
      tenantId: "t1",
      sessionId: "s1",
      tool: "delete_file",
      targetPath: "tmp/a.txt",
      reason: "cleanup",
      nowMs: 1_000,
      ttlMs: 10_000,
    });

    // Reject guards
    expect(rejectTicket(base, "t2").ok).toBe(false);
    const rejected = rejectTicket(base, "t1");
    expect(rejected.ok).toBe(true);
    if (rejected.ok) {
      expect(rejectTicket(rejected.ticket, "t1").ok).toBe(false);
      expect(
        consumeApprovalToken(rejected.ticket, {
          tenantId: "t1",
          sessionId: "s1",
          targetPath: "tmp/a.txt",
          token: "appr_123",
        }),
      ).toMatchObject({ ok: false, error: "approval ticket was rejected" });
    }

    // Consume format, pending, expired, and token mismatch
    expect(
      consumeApprovalToken(base, {
        tenantId: "t1",
        sessionId: "s1",
        targetPath: "tmp/a.txt",
        token: "bad_prefix",
      }).ok,
    ).toBe(false);
    expect(
      consumeApprovalToken(base, {
        tenantId: "t1",
        sessionId: "s1",
        targetPath: "tmp/a.txt",
        token: "appr_unapproved",
      }),
    ).toMatchObject({ ok: false, error: "approval ticket has not been approved" });
    expect(
      consumeApprovalToken({ ...base, status: "expired" }, {
        tenantId: "t1",
        sessionId: "s1",
        targetPath: "tmp/a.txt",
        token: "appr_x",
      }),
    ).toMatchObject({ ok: false, error: "approval token expired" });

    const approved = approveTicket(base, "t1", 2_000);
    expect(approved.ok).toBe(true);
    if (approved.ok) {
      // Omit nowMs defaults (uses current-time fresh tickets) + consumed ticket status guard
      const freshForApprove = createApprovalTicket({
        tenantId: "t1",
        sessionId: "s1",
        tool: "delete_file",
        targetPath: "tmp/a.txt",
        reason: "cleanup",
        ttlMs: 60_000,
      });
      const freshApproved = approveTicket(freshForApprove, "t1");
      expect(freshApproved.ok).toBe(true);
      if (freshApproved.ok) {
        const consumedOnce = consumeApprovalToken(freshApproved.ticket, {
          tenantId: "t1",
          sessionId: "s1",
          targetPath: "tmp/a.txt",
          token: freshApproved.token,
        });
        expect(consumedOnce.ok).toBe(true);
        if (consumedOnce.ok) {
          expect(
            consumeApprovalToken(consumedOnce.ticket, {
              tenantId: "t1",
              sessionId: "s1",
              targetPath: "tmp/a.txt",
              token: freshApproved.token,
            }),
          ).toMatchObject({ ok: false });
        }
      }
      const freshForReject = createApprovalTicket({
        tenantId: "t1",
        sessionId: "s1",
        tool: "delete_file",
        targetPath: "tmp/a.txt",
        reason: "cleanup",
        ttlMs: 60_000,
      });
      expect(rejectTicket(freshForReject, "t1").ok).toBe(true);

      expect(approveTicket(approved.ticket, "t1", 2_500).ok).toBe(false);
      expect(approveTicket(base, "other-tenant", 2_500).ok).toBe(false);
      expect(
        consumeApprovalToken(approved.ticket, {
          tenantId: "t1",
          sessionId: "wrong-session",
          targetPath: "tmp/a.txt",
          token: approved.token,
          nowMs: 3_000,
        }),
      ).toMatchObject({ ok: false });
      expect(
        consumeApprovalToken(approved.ticket, {
          tenantId: "t1",
          sessionId: "s1",
          tool: "wrong_tool",
          targetPath: "tmp/a.txt",
          token: approved.token,
          nowMs: 3_000,
        }),
      ).toMatchObject({ ok: false });
      expect(
        consumeApprovalToken(approved.ticket, {
          tenantId: "t1",
          sessionId: "s1",
          targetPath: "wrong/path.txt",
          token: approved.token,
          nowMs: 3_000,
        }),
      ).toMatchObject({ ok: false });
      expect(
        consumeApprovalToken(approved.ticket, {
          tenantId: "t1",
          sessionId: "s1",
          targetPath: "tmp/a.txt",
          token: "appr_wrong_token",
          nowMs: 3_000,
        }),
      ).toMatchObject({ ok: false, error: "approval token mismatch" });
      expect(
        consumeApprovalToken(approved.ticket, {
          tenantId: "t1",
          sessionId: "s1",
          targetPath: "tmp/a.txt",
          token: approved.token,
          nowMs: 20_000,
        }),
      ).toMatchObject({ ok: false, error: "approval token expired" });
    }
  });

  it("covers coreEdgeClients omitted params and non-JSON error fallback", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [], total: 0, unreadCount: 0, filter: "all", limit: 20 }), { status: 200 }),
    );
    await fetchInboxSummary();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/inbox");

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ memories: [], total: 0 }), { status: 200 }));
    await fetchMemoryEntries();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/memory");

    fetchMock.mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }));
    await expect(fetchInboxSummary()).rejects.toEqual(
      expect.objectContaining<Partial<CoreEdgeClientError>>({
        name: "CoreEdgeClientError",
        status: 503,
        code: "CORE_EDGE_ERROR",
        message: "Core edge request failed (503)",
      }),
    );
  });

  it("covers hostBrokerClient ttlMs, omitted hostId, abort, 404 HTML, and error parsing", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ grant: {} }), { status: 201 }));
    await issueHostGrant("h1", "start_sandbox", undefined, 5000);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      action: "issue_grant",
      hostId: "h1",
      operation: "start_sandbox",
      ttlMs: 5000,
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ consumed: true, grant: {} }), { status: 200 }));
    await consumeHostGrant("g1", "hbn_1");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      action: "consume_grant",
      grantId: "g1",
      nonce: "hbn_1",
    });

    // Non-JSON error body from host-broker
    fetchMock.mockResolvedValueOnce(new Response("oops", { status: 500 }));
    await expect(issueHostGrant("h1", "start_sandbox")).rejects.toMatchObject({
      status: 500,
      code: "HOST_BROKER_ERROR",
    });

    // Local runtime 404 without JSON body -> LOCAL_RUNTIME_UNAVAILABLE
    setBackendTarget({ mode: "cloud", localOrigin: "http://127.0.0.1:8081" });
    fetchMock.mockResolvedValueOnce(new Response("not found", { status: 404 }));
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({
      status: 404,
      code: "LOCAL_RUNTIME_UNAVAILABLE",
    });

    // Local runtime flat error + array payload + non-object error fallback
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "RATE_LIMITED", message: "slow down" }), { status: 429 }),
    );
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      message: "slow down",
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ code: "BAD_REQ" }), { status: 400 }));
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({
      status: 400,
      code: "BAD_REQ",
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify("plain"), { status: 500 }));
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({
      status: 500,
      code: "HTTP_500",
    });

    // Plain object without data wrapper passes unwrapRestData directly
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          git_available: true,
          docker_available: false,
          multipass_available: false,
          wsl_available: false,
          windows_sandbox_available: false,
        }),
        { status: 200 },
      ),
    );
    expect((await probeLocalHostCapabilities()).git_available).toBe(true);

    // Pre-aborted signal triggers REQUEST_ABORTED
    const ac = new AbortController();
    ac.abort();
    fetchMock.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await expect(probeLocalHostCapabilities({ signal: ac.signal })).rejects.toMatchObject({
      status: 0,
      code: "REQUEST_ABORTED",
    });

    // Explicit userId, timeoutMs, non-array args fallback
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { binary: "git", exit_code: 0, success: true, stdout: "", stderr: "", duration_ms: 1 } }), { status: 200 }),
    );
    await execLocalRuntimeCli({
      binary: "git",
      args: "not-array" as unknown as string[],
      worktreePath: "D:/Star",
      tenantId: "ten-x",
      userId: "usr-x",
      timeoutMs: 2500,
    });
    const execInit = fetchMock.mock.calls.at(-1)?.[1];
    expect((execInit?.headers as Record<string, string>)["x-star-user-id"]).toBe("usr-x");
    expect(JSON.parse(String(execInit?.body))).toMatchObject({
      args: [],
      timeout_ms: 2500,
      tenant_id: "ten-x",
      user_id: "usr-x",
    });
  });

  it("covers liveChatClient error, SSE stream edge cases, and fast-tier prompt truncation", async () => {
    fetchMock.mockResolvedValueOnce(new Response("down", { status: 502 }));
    await expect(
      sendLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toEqual(
      expect.objectContaining<Partial<LiveChatClientError>>({
        name: "LiveChatClientError",
        status: 502,
        code: "LIVE_CHAT_ERROR",
      }),
    );

    const makeSse = (chunks: string[]) =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          const enc = new TextEncoder();
          for (const c of chunks) controller.enqueue(enc.encode(c));
          controller.close();
        },
      });

    // Stream with blank data, malformed JSON, fallback done without [DONE] or done event, trailing buffer without \n
    fetchMock.mockResolvedValueOnce(
      new Response(
        makeSse([
          "data: \n\n",
          "data: {not-json}\n\n",
          'data: {"type":"delta","text":"tail-chunk"}',
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    const fallbackStreamed = await streamLiveAgentChat({
      provider: "codex",
      messages: [{ role: "user", content: "hi" }],
    });
    expect(fallbackStreamed.reply).toBe("tail-chunk");

    // Stream emitting type=error throws LiveChatClientError
    fetchMock.mockResolvedValueOnce(
      new Response(
        makeSse(['data: {"type":"error","error":"STREAM_FAIL","message":"upstream broke"}\n\n']),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    await expect(
      streamLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toMatchObject({ code: "STREAM_FAIL", message: "upstream broke" });

    // Stream with done partial fields falls back cleanly
    fetchMock.mockResolvedValueOnce(
      new Response(makeSse(['data: {"type":"delta","text":"abc"}\ndata: {"type":"done"}\n']), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    const partialDone = await streamLiveAgentChat({
      provider: "claude",
      messages: [{ role: "user", content: "hi" }],
    });
    expect(partialDone.reply).toBe("abc");
    expect(partialDone.provider).toBe("claude");

    // summarizeArchivedTurnsWithFastTier: already aborted signal & large budget truncation
    vi.spyOn(authLib, "getSession").mockReturnValue({
      token: "tok",
      isAdmin: false,
      payload: {
        sub: "u",
        iss: "s",
        aud: "s",
        exp: 9999999999,
        iat: 1,
        tenant_id: "t",
        user_id: "u",
        roles: ["member"],
        scope: "all",
      },
    });
    const aborted = new AbortController();
    aborted.abort();
    expect(
      await summarizeArchivedTurnsWithFastTier(
        [
          {
            id: "1",
            tenantId: "t",
            sessionId: "s",
            seq: 1,
            role: "user",
            content: "hi",
            fileLineRefs: [],
            errorRefs: [],
            archivedAtMs: 1,
          },
        ],
        { signal: aborted.signal },
      ),
    ).toBeNull();

    const manyTurns: ArchivedTurn[] = Array.from({ length: 30 }, (_, i) => ({
      id: `t-${i}`,
      tenantId: "t",
      sessionId: "s",
      seq: i + 1,
      role: "assistant",
      content: "x".repeat(400),
      fileLineRefs: ["src/a.ts:1"],
      errorRefs: ["error[E0001]: bad"],
      archivedAtMs: 1,
    }));
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ reply: "compact ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const summaryRes = await summarizeArchivedTurnsWithFastTier(manyTurns, {
      provider: "codex",
    });
    expect(summaryRes).toBe("compact ok");
    const sent = JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body));
    expect(sent.messages[1].content).toContain("more turns omitted for fast-tier budget");
  });

  it("covers settings, swarmGovernance, transcriptArchive edge branches, and harnessEvals failure path", async () => {
    // settings.ts empty fields & compileExclusivePrompt empty persona
    expect(
      compileExclusivePrompt({
        roleTitle: " ",
        standingInstructions: "",
        workingRules: " \n ",
        outputStyle: "",
        forbiddenActions: "",
      }),
    ).toBe("<agent_persona>\n</agent_persona>");
    const baseSettings = createInitialAgentSettings({
      id: "ag-1",
      tenant_id: "t1",
      project_id: "p1",
      worktree_id: "w1",
      agent_kind: "claude-sonnet",
      status: "executing",
      current_step: "x",
      token_usage: { input: 0, output: 0, total: 0 },
      cost_summary: { usd: 0, budget_usd: 1 },
      started_at: "2026-01-01T00:00:00Z",
    });
    const emptyUrlRes = validateSettings({ ...baseSettings, baseUrl: "" });
    expect(emptyUrlRes.ok).toBe(false);
    expect(emptyUrlRes.errors).toContain("baseUrl empty");

    // swarmGovernance.ts empty prefix, empty issues array, disabled thresholds
    expect(checkLeaseOverlap([], "t", "w", ["  "])).toEqual({ hasOverlap: false });
    const emptyIssuesEval = evaluateVerifierReport({
      verifierAgentId: "v1",
      workerId: "w1",
      checkedFiles: [],
      testsPassed: true,
      verdict: { kind: "changes_requested", issues: [] },
    });
    expect(emptyIssuesEval.reasons).toContain("verifier requested changes");
    expect(
      detectOscillationStall([{ fingerprint: "a", succeeded: false }], {
        maxConsecutiveFailures: 0,
        maxRepeatedFingerprints: 0,
      }).action,
    ).toBe("continue");
    expect(
      checkLeaseOverlap(
        [{ agentId: "a1", tenantId: "t", worktreePath: "w", pathPrefixes: ["src/app"] }],
        "t",
        "w",
        ["src/app"],
      ),
    ).toMatchObject({ hasOverlap: true });

    // transcriptArchive.ts search limit, tool output truncation, async fallback, and empty context
    expect(extractFileLineRefs(":10 dir/:10 bad$file.ts:10 noext:10 file.toolongext123:10 a.ts:0 a.ts:1234567890")).toEqual([]);
    expect(extractErrorRefs("\n   \n")).toEqual([]);
    const zeroCap = new TranscriptArchive(0);
    expect(zeroCap.archiveTurns("t", "s", [{ id: "1", role: "user", content: "x", seq: 1 }])).toBe(0);
    expect(zeroCap.pushArchivedTurns([])).toBe(0);
    expect(zeroCap.search("t", "s", "", 0)).toEqual([]);
    expect(new RuleBasedFastSummarizer().summarize([])).toBe("No archived turns.");

    const archLimit = new TranscriptArchive();
    archLimit.archiveTurns("t", "s", [
      { id: "1", role: "user", content: "match line src/a.ts:1", seq: 1 },
      { id: "2", role: "assistant", content: "match line error[E01]: fail", seq: 2 },
    ]);
    expect(archLimit.search("t", "s", "match", 1)).toHaveLength(1);

    // Async summarizer returning empty string or throwing falls back cleanly, plus empty context (beforeTokens=0)
    await expect(
      compactContextTwoTierAsync(
        "t",
        "s-empty",
        { tools: [], tokenEstimate: 0, messages: [] },
        { maxContextTokens: 100, compactTriggerRatioPct: 50, keepRecentMessages: 1, maxToolOutputChars: 10, preservePmAnchors: true },
        archLimit,
        { summarizeAsync: async () => "" },
        1000,
      ),
    ).resolves.toMatchObject({ report: { archivedCount: 0 } });

    await expect(
      compactContextTwoTierAsync(
        "t",
        "s-tool",
        {
          tools: [],
          tokenEstimate: 5000,
          messages: [
            { id: "1", role: "user", content: "old " + "a".repeat(300), seq: 1 },
            { id: "2", role: "tool", content: "x".repeat(80), seq: 2 },
          ],
        },
        { maxContextTokens: 50, compactTriggerRatioPct: 50, keepRecentMessages: 1, maxToolOutputChars: 20, preservePmAnchors: false },
        archLimit,
        { summarizeAsync: async () => { throw new Error("llm down"); } },
        1000,
      ),
    ).resolves.toMatchObject({ report: { archivedCount: 1 } });

    // hostBrokerClient disallowed binary + path traversal + liveChatClient network/abort fallbacks
    await expect(execLocalRuntimeCli({ binary: "rm" as unknown as "git", worktreePath: "D:/Star" })).rejects.toMatchObject({
      code: "DISALLOWED_BINARY",
    });
    await expect(execLocalRuntimeCli({ binary: "git", worktreePath: "../escape" })).rejects.toMatchObject({
      code: "INVALID_WORKTREE_PATH",
    });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await expect(sendLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      "offline",
    );
    expect(await summarizeArchivedTurnsWithFastTier([])).toBeNull();

    // Extra transcriptArchive sync/async summary + preserved refs + hostBrokerClient/liveChatClient branches
    const syncArch = new TranscriptArchive();
    await expect(
      compactContextTwoTierAsync(
        "t",
        "s-llm-ok",
        {
          tools: [],
          tokenEstimate: 5000,
          messages: [
            { id: "1", role: "user", content: "Old file src/missed.ts:99 and error[E999]: boom " + "z".repeat(400), seq: 1 },
            { id: "2", role: "assistant", content: "Current step", seq: 2 },
          ],
        },
        { maxContextTokens: 50, compactTriggerRatioPct: 50, keepRecentMessages: 1, maxToolOutputChars: 100, preservePmAnchors: false },
        syncArch,
        { summarizeAsync: async () => "LLM condensed summary without ref paths" },
        1000,
      ),
    ).resolves.toMatchObject({ report: { archivedCount: 1 } });

    // No-op sync compaction when below trigger threshold
    expect(
      compactContextTwoTier(
        "t",
        "s-noop",
        { tools: [], tokenEstimate: 10, messages: [{ id: "1", role: "user", content: "hi", seq: 1 }] },
        { maxContextTokens: 1000, compactTriggerRatioPct: 80, keepRecentMessages: 2, maxToolOutputChars: 100, preservePmAnchors: true },
        syncArch,
      ).report.archivedCount,
    ).toBe(0);

    // liveChatClient: text/event-stream without body, SSE [DONE] + full done metadata, empty error fallback, AbortError
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ reply: "", provider: "codex", model: "codex-1" }), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    const noBodyStream = await streamLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] });
    expect(noBodyStream.reply).toBe("");

    fetchMock.mockResolvedValueOnce(
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            const enc = new TextEncoder();
            c.enqueue(enc.encode('data: {"type":"done","reply":"full","usage":{"promptTokens":1,"completionTokens":2,"totalTokens":3},"harness":{"stage":"execution"}}\n\n'));
            c.enqueue(enc.encode("data: [DONE]\n\n"));
            c.close();
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    const onDelta = vi.fn();
    const onDone = vi.fn();
    const fullDone = await streamLiveAgentChat(
      { provider: "codex", messages: [{ role: "user", content: "hi" }] },
      { onDelta, onDone },
    );
    expect(fullDone.reply).toBe("full");
    expect(onDone).toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode('data: {"type":"error"}\n\n'));
            c.close();
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    await expect(
      streamLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toMatchObject({ code: "LIVE_CHAT_STREAM_ERROR" });

    // hostBrokerClient nested blank error strings + non-Error throw + array unwrapRestData
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "  ", message: "  " } }), { status: 500 }),
    );
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({ status: 500, code: "HTTP_500" });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "", message: "" }), { status: 400 }));
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({ status: 400, code: "HTTP_400" });

    fetchMock.mockRejectedValueOnce("string failure");
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({ status: 0, code: "LOCAL_RUNTIME_OFFLINE" });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));
    expect(await probeLocalHostCapabilities()).toEqual([]);

    // hostBrokerClient session tenant_id/user_id inheritance + empty Error message + status 0
    vi.spyOn(authLib, "getSession").mockReturnValue({
      token: "tok",
      isAdmin: false,
      payload: {
        sub: "u-sess",
        iss: "s",
        aud: "s",
        exp: 9999999999,
        iat: 1,
        tenant_id: "ten-sess",
        user_id: "u-sess",
        roles: ["member"],
        scope: "all",
      },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { binary: "git", exit_code: 0, success: true, stdout: "", stderr: "", duration_ms: 1 } }), { status: 200 }),
    );
    await execLocalRuntimeCli({ binary: "git", worktreePath: "D:/Star" });

    fetchMock.mockRejectedValueOnce(new Error(""));
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({ status: 0, code: "LOCAL_RUNTIME_OFFLINE" });

    // liveChatClient external AbortSignal abort & JSON error with only message
    const extAc = new AbortController();
    fetchMock.mockImplementationOnce(
      (_u, init) =>
        new Promise((_res, rej) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            rej(err);
          });
        }),
    );
    const pendingAbort = streamLiveAgentChat(
      { provider: "codex", messages: [{ role: "user", content: "hi" }] },
      { signal: extAc.signal },
    );
    extAc.abort();
    await expect(pendingAbort).rejects.toMatchObject({ name: "AbortError" });

    // Deduplication in extractFileLineRefs / extractErrorRefs / collectTurnRefs & anchor blending whitespace guard
    expect(extractFileLineRefs("src/a.ts:10 again src/a.ts:10")).toEqual(["src/a.ts:10"]);
    expect(extractErrorRefs("error[E1]: dup\nerror[E1]: dup")).toEqual(["error[E1]: dup"]);

    // TranscriptArchive capacity eviction + async whitespace summary fallback + keepRecentMessages 0
    const capArch = new TranscriptArchive(2);
    capArch.archiveTurns("t", "s", [
      { id: "1", role: "user", content: "first src/x.ts:1 error[E1]: fail", seq: 1 },
      { id: "2", role: "assistant", content: "second src/x.ts:1 error[E1]: fail", seq: 2 },
      { id: "3", role: "user", content: "third", seq: 3 },
    ]);
    await expect(
      compactContextTwoTierAsync(
        "t",
        "s-ws",
        {
          tools: [],
          tokenEstimate: 5000,
          messages: [
            { id: "1", role: "system", content: "   ", seq: 1 },
            { id: "2", role: "user", content: "Old src/x.ts:1 error[E1]: fail " + "x".repeat(300), seq: 2 },
          ],
        },
        { maxContextTokens: 50, compactTriggerRatioPct: 50, keepRecentMessages: 0, maxToolOutputChars: 100, preservePmAnchors: true },
        capArch,
        { summarizeAsync: async () => "   " },
        1000,
      ),
    ).resolves.toMatchObject({ report: { archivedCount: 1 } });

    await expect(
      compactContextTwoTierAsync(
        "t",
        "s-ws-llm",
        {
          tools: [],
          tokenEstimate: 5000,
          messages: [
            { id: "1", role: "system", content: "   ", seq: 1 },
            { id: "2", role: "steering", content: "Keep this steering note", seq: 2 },
            { id: "3", role: "user", content: "Old src/x.ts:1 error[E1]: fail " + "x".repeat(300), seq: 3 },
          ],
        },
        { maxContextTokens: 50, compactTriggerRatioPct: 50, keepRecentMessages: 0, maxToolOutputChars: 100, preservePmAnchors: true },
        capArch,
        { summarizeAsync: async () => "Condensed ok" },
        1000,
      ),
    ).resolves.toMatchObject({ report: { archivedCount: 1 } });

    // liveChatClient & hostBrokerClient extra error/abort/helper branches
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "msg only" }), { status: 400 }),
    );
    await expect(
      sendLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toMatchObject({ status: 400, code: "LIVE_CHAT_ERROR", message: "msg only" });

    fetchMock.mockResolvedValueOnce(new Response("down", { status: 500 }));
    expect(
      await summarizeArchivedTurnsWithFastTier(
        [
          {
            id: "1",
            tenantId: "t",
            sessionId: "s",
            seq: 1,
            role: "user",
            content: "short",
            fileLineRefs: [],
            errorRefs: [],
            archivedAtMs: 1,
          },
        ],
        { provider: "google-ai", model: "gemini-2.5-flash" },
      ),
    ).toBeNull();

    fetchMock.mockRejectedValueOnce(new Error("boom"));
    expect(
      await summarizeArchivedTurnsWithFastTier([
        {
          id: "1",
          tenantId: "t",
          sessionId: "s",
          seq: 1,
          role: "user",
          content: "short",
          fileLineRefs: [],
          errorRefs: [],
          archivedAtMs: 1,
        },
      ]),
    ).toBeNull();

    // hostBrokerClient list/pair/revoke & status=0 error fallback
    const { getHostBrokerState, pairHostBroker, revokeHostBroker } = await import("../hostBrokerClient");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ hosts: [], grants: [] }), { status: 200 }));
    expect(await getHostBrokerState()).toEqual({ hosts: [], grants: [] });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ host: { hostId: "h1" } }), { status: 201 }));
    await pairHostBroker("Box", "docker");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ host: { hostId: "h1", revoked: true } }), { status: 200 }));
    await revokeHostBroker("h1");
    fetchMock.mockResolvedValueOnce({ status: 0, ok: false, json: async () => null } as unknown as Response);
    await expect(probeLocalHostCapabilities()).rejects.toMatchObject({ code: "LOCAL_RUNTIME_ERROR" });

    // hostBrokerClient exec with args array and session without tenant_id/user_id + liveChatClient empty delta/done fallbacks
    vi.spyOn(authLib, "getSession").mockReturnValueOnce({
      token: "t",
      isAdmin: false,
      payload: { sub: "u", iss: "s", aud: "s", exp: 9999999999, iat: 1, tenant_id: "", user_id: "", roles: [], scope: "" },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { binary: "git", exit_code: 0, success: true, stdout: "", stderr: "", duration_ms: 1 } }), { status: 200 }),
    );
    await execLocalRuntimeCli({ binary: "git", args: ["--version"], worktreePath: "D:/Star" });

    fetchMock.mockResolvedValueOnce(
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            const enc = new TextEncoder();
            c.enqueue(enc.encode('data: {"type":"delta"}\n\n'));
            c.enqueue(enc.encode('data: {"type":"done","reply":"","provider":123,"model":123,"usage":null,"harness":null}\n\n'));
            c.close();
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    const streamDefaults = await streamLiveAgentChat({ provider: "claude", model: "m-custom", messages: [{ role: "user", content: "hi" }] });
    expect(streamDefaults.provider).toBe("claude");
    expect(streamDefaults.model).toBe("m-custom");

    // streamLiveAgentChat when content-type is SSE but res.body is null -> JSON fallback + onDelta
    const onDeltaNoBody = vi.fn();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/event-stream" }),
      body: null,
      json: async () => ({ reply: "json-body-null", provider: "codex", model: "codex-1" }),
    } as unknown as Response);
    const bodyNullRes = await streamLiveAgentChat(
      { provider: "codex", messages: [{ role: "user", content: "hi" }] },
      { onDelta: onDeltaNoBody },
    );
    expect(bodyNullRes.reply).toBe("json-body-null");
    expect(onDeltaNoBody).toHaveBeenCalledWith("json-body-null", "json-body-null");

    // hostBrokerClient null-byte path traversal + empty error message fallback
    await expect(execLocalRuntimeCli({ binary: "git", worktreePath: "dir\0bad" })).rejects.toMatchObject({
      code: "INVALID_WORKTREE_PATH",
    });

    // sendLiveAgentChat JSON { error: "CODE_ONLY" } without message, non-aborted signal failure, and backslash refs
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "CODE_ONLY" }), { status: 422 }),
    );
    await expect(
      sendLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toMatchObject({ status: 422, code: "CODE_ONLY" });

    const liveSignalAc = new AbortController();
    fetchMock.mockRejectedValueOnce(new Error("socket reset"));
    await expect(
      sendLiveAgentChat({ provider: "codex", messages: [{ role: "user", content: "hi" }] }, { signal: liveSignalAc.signal }),
    ).rejects.toThrow("socket reset");

    expect(extractFileLineRefs("win\\dir\\file.ts:12 invalid/.:5")).toEqual(["win\\dir\\file.ts:12"]);

    // Two archived messages sharing identical refs hit collectTurnRefs dedup branches
    const dedupArch = new TranscriptArchive();
    await expect(
      compactContextTwoTierAsync(
        "t",
        "s-dedup",
        {
          tools: [],
          tokenEstimate: 5000,
          messages: [
            { id: "d1", role: "user", content: "dup1 src/dup.ts:7 error[EDUP]: x " + "a".repeat(200), seq: 1 },
            { id: "d2", role: "assistant", content: "dup2 src/dup.ts:7 error[EDUP]: x " + "b".repeat(200), seq: 2 },
            { id: "d3", role: "user", content: "recent", seq: 3 },
          ],
        },
        { maxContextTokens: 50, compactTriggerRatioPct: 50, keepRecentMessages: 1, maxToolOutputChars: 100, preservePmAnchors: false },
        dedupArch,
        { summarizeAsync: async () => "Summary without refs" },
        1000,
      ),
    ).resolves.toMatchObject({ report: { archivedCount: 2 } });

    const longTurns = Array.from({ length: 12 }, (_, i) => ({
      id: `id-${i}`,
      tenantId: "t",
      sessionId: "s",
      seq: i + 1,
      role: "assistant",
      content: `Turn ${i}`,
      fileLineRefs: [],
      errorRefs: [],
      archivedAtMs: 1,
    }));
    expect(new RuleBasedFastSummarizer().summarize(longTurns)).toContain("additional archived turns omitted");

    // compactContextTwoTier with preservePmAnchors: false & async without summarizer and only anchors
    const arch = new TranscriptArchive();
    const anchorOnlyCtx: InternalContext = {
      tools: [],
      tokenEstimate: 5000,
      messages: [
        { id: "1", role: "system", content: "WBS anchor 1 " + "x".repeat(400), seq: 1 },
        { id: "2", role: "steering", content: "Milestone anchor 2 " + "x".repeat(400), seq: 2 },
        { id: "3", role: "user", content: "Recent", seq: 3 },
      ],
    };
    const noSummaryRes = await compactContextTwoTierAsync(
      "t",
      "s",
      anchorOnlyCtx,
      {
        maxContextTokens: 100,
        compactTriggerRatioPct: 50,
        keepRecentMessages: 1,
        maxToolOutputChars: 100,
        preservePmAnchors: true,
      },
      arch,
      undefined,
      new RuleBasedFastSummarizer(),
      1000,
    );
    expect(noSummaryRes.report.archivedCount).toBe(0);

    const noAnchorSync = compactContextTwoTier(
      "t",
      "s2",
      anchorOnlyCtx,
      {
        maxContextTokens: 100,
        compactTriggerRatioPct: 50,
        keepRecentMessages: 1,
        maxToolOutputChars: 100,
        preservePmAnchors: false,
      },
      arch,
    );
    expect(noAnchorSync.report.archivedCount).toBe(2);

    // Verify harnessEvals failure aggregation paths across all evals via isolated module mocks
    vi.resetModules();
    vi.doMock("../approvalCheckpoint", async () => {
      const actual = await vi.importActual<typeof import("../approvalCheckpoint")>("../approvalCheckpoint");
      return {
        ...actual,
        approveTicket: () => ({ ok: false as const, error: "injected approval failure" }),
        markShadowCheckpointRolledBack: () => ({ ok: false as const, error: "injected rollback failure" }),
      };
    });
    vi.doMock("../toolGating", async () => {
      const actual = await vi.importActual<typeof import("../toolGating")>("../toolGating");
      return {
        ...actual,
        enforceStageToolPolicy: () => ({ allowed: false, code: "INJECTED", reason: "mocked deny", toolName: "read_file", stage: "discovery" }),
      };
    });
    vi.doMock("../swarmGovernance", async () => {
      const actual = await vi.importActual<typeof import("../swarmGovernance")>("../swarmGovernance");
      return {
        ...actual,
        checkLeaseOverlap: () => ({ hasOverlap: true, overlappingPrefixes: ["src/"], conflictingAgentId: "a2" }),
        validateSwarmWorktreePath: () => ({ ok: true, normalized: "valid" }),
        evaluateVerifierReport: () => ({ accepted: false, reasons: ["mock fail"] }),
        detectOscillationStall: () => ({ action: "continue" as const, reason: "mock", repeatedCount: 0 }),
      };
    });
    vi.doMock("../settings", async () => {
      const actual = await vi.importActual<typeof import("../settings")>("../settings");
      return {
        ...actual,
        compileExclusivePrompt: () => "<agent_persona></agent_persona>",
      };
    });
    vi.doMock("../transcriptArchive", async () => {
      const actual = await vi.importActual<typeof import("../transcriptArchive")>("../transcriptArchive");
      class LeakyArchive extends actual.TranscriptArchive {
        override search() {
          return [{ id: "leak", tenantId: "x", sessionId: "s", seq: 1, role: "assistant" as const, content: "leak", fileLineRefs: [], errorRefs: [], archivedAtMs: 1 }];
        }
      }
      return {
        ...actual,
        TranscriptArchive: LeakyArchive,
        compactContextTwoTier: () => ({
          context: { tools: [], tokenEstimate: 99999, messages: [] },
          report: { beforeMessages: 1, afterMessages: 1, archivedCount: 0, savedTokens: 0, compressionRatioPct: 0, preservedRefs: [] },
        }),
      };
    });
    vi.doMock("../toolGating", async () => {
      const actual = await vi.importActual<typeof import("../toolGating")>("../toolGating");
      return {
        ...actual,
        enforceStageToolPolicy: () => ({ allowed: false, code: "INJECTED", reason: "mocked deny", toolName: "read_file", stage: "discovery" }),
        isToolAllowedInStage: () => false,
      };
    });
    const { runPmHarnessEvalSuite } = await import("../harnessEvals");
    const failedSummary = runPmHarnessEvalSuite();
    expect(failedSummary.failed).toBeGreaterThan(5);
    expect(failedSummary.passRatePct).toBeLessThan(50);

    // Also test eval03/eval04/eval05/eval06 failure branches when approveTicket returns malformed token
    vi.resetModules();
    vi.doMock("../approvalCheckpoint", async () => {
      const actual = await vi.importActual<typeof import("../approvalCheckpoint")>("../approvalCheckpoint");
      return {
        ...actual,
        approveTicket: (t: Parameters<typeof actual.approveTicket>[0]) => ({
          ok: true as const,
          ticket: { ...t, status: "approved" as const, oneTimeToken: "bad_tok" },
          token: "bad_tok",
        }),
        consumeApprovalToken: () => ({ ok: true as const, ticket: {} as never }),
      };
    });
    const { runPmHarnessEvalSuite: runBadTokenSuite } = await import("../harnessEvals");
    expect(runBadTokenSuite().failed).toBeGreaterThan(0);

    vi.doUnmock("../approvalCheckpoint");
    vi.doUnmock("../toolGating");
    vi.doUnmock("../swarmGovernance");
    vi.doUnmock("../settings");
    vi.doUnmock("../transcriptArchive");
  });
});
