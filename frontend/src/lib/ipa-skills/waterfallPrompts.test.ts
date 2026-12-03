import { describe, it, expect, beforeEach } from "vitest";
import { IPA_SKILL_CATALOG } from "./catalog";
import {
  WATERFALL_CUSTOM_AIS_STORAGE_KEY,
  buildWaterfallTaskPrompt,
  buildWaterfallWorkItemDescription,
  collectAvailableAiProfiles,
  getWaterfallModeLabel,
  getWaterfallPhaseLabel,
  persistCustomAi,
  resolveWaterfallDirectoryStatus,
} from "./waterfallPrompts";

describe("waterfallPrompts — standard prompt, user AI & directory resolution", () => {
  beforeEach(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(WATERFALL_CUSTOM_AIS_STORAGE_KEY);
    }
  });

  it("generates trilingual standard deliverable prompts containing skill metadata & gate rules", () => {
    const gatedSkill = IPA_SKILL_CATALOG.find((s) => s.hasHumanGate) ?? IPA_SKILL_CATALOG[0];

    const zh = buildWaterfallTaskPrompt(gatedSkill, "zh-CN", {
      directoryPath: "D:/Star/wt-req",
      branchName: "feat/req-spec",
      aiSummary: "Claude Architect (anthropic/claude-sonnet-4)",
    });
    expect(zh).toContain("瀑布式流程标准生成提示词");
    expect(zh).toContain(gatedSkill.id);
    expect(zh).toContain(gatedSkill.titleJa);
    expect(zh).toContain("D:/Star/wt-req");
    expect(zh).toContain("Claude Architect");
    expect(zh).toContain("人工审批门禁");

    const en = buildWaterfallTaskPrompt(gatedSkill, "en", {
      directoryPath: "/workspace/demo",
      branchName: "main",
    });
    expect(en).toContain("Waterfall Flow Standard Task Prompt");
    expect(en).toContain("/workspace/demo");
    expect(en).toContain("Human approval gate is REQUIRED");

    const ja = buildWaterfallTaskPrompt(gatedSkill, "ja", {});
    expect(ja).toContain("ウォーターフォールフロー標準作成プロンプト");
    expect(ja).toContain("未設定");
    expect(ja).toContain("人間承認ゲート必須工程");
  });

  it("translates phase and mode labels cleanly across zh-CN, en, and ja", () => {
    expect(getWaterfallPhaseLabel("P2", "zh-CN")).toBe("需求定义");
    expect(getWaterfallPhaseLabel("P2", "en")).toBe("Requirements");
    expect(getWaterfallPhaseLabel("P2", "ja")).toBe("要件定義");
    expect(getWaterfallModeLabel("document", "zh-CN")).toBe("文档产研");
    expect(getWaterfallModeLabel("document", "en")).toBe("Document");
    expect(getWaterfallModeLabel("document", "ja")).toBe("文書作成");
  });

  it("resolves directory status accurately across missing, worktree-without-path, and ready states", () => {
    const missing = resolveWaterfallDirectoryStatus({
      selectedWorktreeId: "",
      worktrees: [],
      gitBindings: [],
    });
    expect(missing.kind).toBe("missing");
    expect(missing.hasDirectory).toBe(false);

    const noPath = resolveWaterfallDirectoryStatus({
      selectedWorktreeId: "wt-1",
      selectedBranch: "feat/x",
      worktrees: [
        {
          id: "wt-1",
          tenant_id: "t1",
          project_id: "p1",
          name: "wt-demo",
          branch: "feat/x",
          base_branch: "main",
          status: "active",
          lock_version: 1,
          last_event_at: "2026-01-01T00:00:00Z",
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      gitBindings: [],
    });
    expect(noPath.kind).toBe("worktree_without_path");
    expect(noPath.hasDirectory).toBe(false);

    const fromBinding = resolveWaterfallDirectoryStatus({
      selectedWorktreeId: "wt-1",
      selectedBranch: "feat/x",
      worktrees: [
        {
          id: "wt-1",
          tenant_id: "t1",
          project_id: "p1",
          name: "wt-demo",
          branch: "feat/x",
          base_branch: "main",
          status: "active",
          lock_version: 1,
          last_event_at: "2026-01-01T00:00:00Z",
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      gitBindings: [
        {
          id: "gb-1",
          provider: "github",
          base_url: "https://github.com",
          full_name: "org/repo",
          local_path: "D:/Repos/Star",
          default_branch: "main",
          bound_at_ms: 1,
        },
      ],
    });
    expect(fromBinding.kind).toBe("ready");
    expect(fromBinding.hasDirectory).toBe(true);
    expect(fromBinding.directoryPath).toBe("D:/Repos/Star/feat-x");
  });

  it("collects deduplicated AI profiles from custom entries, api keys, cli profiles, and sessions", () => {
    const custom = persistCustomAi({
      label: "User Architect AI",
      provider: "openai",
      model: "gpt-4o",
      baseUrl: "https://api.openai.com/v1",
      envVarName: "OPENAI_API_KEY",
    });
    const list = collectAvailableAiProfiles({
      customAis: [custom],
      apiKeys: [
        {
          id: "key-1",
          provider: "anthropic",
          label: "Team Claude Key",
          mode: "environment_var",
          preview: "$ANTHROPIC_API_KEY",
          envVarName: "ANTHROPIC_API_KEY",
          createdAt: "2026-01-01T00:00:00Z",
        },
      ],
      cliProfiles: [
        {
          id: "cli-codex",
          name: "Codex CLI",
          kind: "codex",
          command: "codex",
          args: "",
          env: "",
          worktreeBinding: "auto",
          enabled: true,
          hasApiKey: true,
        },
      ],
      agentSessions: [
        {
          id: "ag-001",
          name: "Agent ag-001",
          tenant_id: "t1",
          project_id: "p1",
          worktree_id: "wt-1",
          agent_kind: "claude-sonnet",
          status: "completed",
          current_step: "done",
          token_usage: { input: 0, output: 0, total: 0 },
          cost_summary: { usd: 0, budget_usd: 1 },
          started_at: "2026-01-01T00:00:00Z",
        },
      ],
      agentSettings: {},
    });

    expect(list.map((a) => a.id)).toEqual([
      custom.id,
      "key:key-1",
      "cli:cli-codex",
      "agent:ag-001",
    ]);

    const description = buildWaterfallWorkItemDescription({
      prompt: "Generate SRS",
      skill: IPA_SKILL_CATALOG[0],
      aiProfile: custom,
      processWithAi: true,
      directoryStatus: {
        kind: "ready",
        hasDirectory: true,
        directoryPath: "D:/Star",
        worktreeId: "wt-1",
        worktreeName: "wt-1",
        branchName: "dev",
      },
      executionModeLabel: "prepared",
    });
    expect(description).toContain("User Architect AI (openai / gpt-4o)");
    expect(description).toContain("D:/Star");
    expect(description).not.toContain("secret");
  });
});
