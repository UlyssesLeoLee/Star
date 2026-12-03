/*
@cypher schema=1 source_sha256=pending
MERGE (self:File {path:"frontend/src/lib/ipa-skills/waterfallPrompts.ts"})
MERGE (promptFn:Function {name:"buildWaterfallTaskPrompt", language:"typescript", visibility:"public"})
MERGE (descFn:Function {name:"buildWaterfallWorkItemDescription", language:"typescript", visibility:"public"})
MERGE (collectFn:Function {name:"collectAvailableAiProfiles", language:"typescript", visibility:"public"})
MERGE (dirFn:Function {name:"resolveWaterfallDirectoryStatus", language:"typescript", visibility:"public"})
MERGE (self)-[:DEFINES]->(promptFn)
MERGE (self)-[:DEFINES]->(descFn)
MERGE (self)-[:DEFINES]->(collectFn)
MERGE (self)-[:DEFINES]->(dirFn)
@endcypher
*/
// =====================================================================
// Waterfall Flow Standard Prompts, User AI Binding & Directory Helpers
// =====================================================================
// Built for /kanban Waterfall Flow ("瀑布式流程", replacing legacy
// "IPA 流程图" naming in UI while keeping underlying ipa-skills catalog IDs).
// =====================================================================

import type { Language } from "@/lib/i18n/config";
import type { IpaSkillEntry } from "./catalog";
import type { AgentSettings } from "@/lib/agent/settings";
import { modelOptionsFor } from "@/lib/agent/settings";
import type { AgentSession, Worktree } from "@/types/ids";
import type { ApiKey, CliProfile } from "@/mocks/schemas/cli";
import type { GitBinding } from "@/lib/group/gitBindingStore";

export interface WaterfallPhaseLocale {
  zh: string;
  ja: string;
  en: string;
}

export const WATERFALL_PHASE_LABELS: Record<string, WaterfallPhaseLocale> = {
  P1: { zh: "超上游工程", ja: "超上流", en: "Ultra-Upstream" },
  P2: { zh: "需求定义", ja: "要件定義", en: "Requirements" },
  P3: { zh: "基本设计", ja: "基本設計", en: "Basic Design" },
  P4: { zh: "详细设计", ja: "詳細設計", en: "Detailed Design" },
  P5: { zh: "实现", ja: "実装", en: "Implementation" },
  "P6.1": { zh: "单元测试", ja: "単体テスト", en: "Unit Testing" },
  "P6.2": { zh: "集成测试", ja: "結合テスト", en: "Integration Testing" },
  "P6.3": { zh: "系统测试", ja: "システムテスト", en: "System Testing" },
  "P6.4": { zh: "验收测试", ja: "受入テスト", en: "Acceptance Testing" },
  P7: { zh: "迁移发布", ja: "移行・リリース", en: "Migration & Release" },
  P8: { zh: "运维保守", ja: "運用・保守", en: "Operations & Maintenance" },
  P9: { zh: "终结", ja: "終結", en: "Closure" },
  "PX-MG": { zh: "管理", ja: "マネジメント", en: "Management" },
  "PX-RV": { zh: "审查", ja: "レビュー", en: "Review" },
  "PX-TT": { zh: "测试型", ja: "テスト型", en: "Test Strategy" },
  "PX-DL": { zh: "交付物", ja: "成果物", en: "Deliverables" },
};

const WATERFALL_MODE_LABELS: Record<string, WaterfallPhaseLocale> = {
  approval: { zh: "审批门禁", ja: "承認ゲート", en: "Approval" },
  development: { zh: "工程开发", ja: "開発実装", en: "Development" },
  document: { zh: "文档产研", ja: "文書作成", en: "Document" },
  "failure-prone": { zh: "高风险评审", ja: "高リスク精査", en: "Failure-Prone" },
};

export function getWaterfallPhaseLabel(
  phase: string,
  language: Language,
  fallback?: { zh?: string; ja?: string },
): string {
  const mapped = WATERFALL_PHASE_LABELS[phase];
  if (mapped) {
    if (language === "en") return mapped.en;
    if (language === "ja") return mapped.ja;
    return mapped.zh;
  }
  if (language === "ja") return fallback?.ja ?? phase;
  if (language === "en") return fallback?.ja ?? phase;
  return fallback?.zh ?? fallback?.ja ?? phase;
}

export function getWaterfallModeLabel(mode: string, language: Language): string {
  const mapped = WATERFALL_MODE_LABELS[mode];
  if (!mapped) return mode;
  if (language === "en") return mapped.en;
  if (language === "ja") return mapped.ja;
  return mapped.zh;
}

export interface WaterfallPromptContext {
  directoryPath?: string;
  branchName?: string;
  projectName?: string;
  aiSummary?: string;
}

function formatList(items: ReadonlyArray<string>, emptyLabel: string): string {
  if (items.length === 0) return `- ${emptyLabel}`;
  return items.map((item) => `- ${item}`).join("\n");
}

/**
 * Generate a standard engineering prompt for creating the selected Waterfall
 * phase deliverable.
 */
export function buildWaterfallTaskPrompt(
  skill: IpaSkillEntry,
  language: Language,
  context: WaterfallPromptContext = {},
): string {
  const phaseLabel = getWaterfallPhaseLabel(skill.phase, language, {
    zh: skill.phaseZh,
    ja: skill.phaseJa,
  });
  const modeLabel = getWaterfallModeLabel(skill.mode, language);
  const directoryLine = context.directoryPath?.trim()
    ? context.directoryPath.trim()
    : language === "en"
      ? "(Directory not selected — configure a working directory / worktree before execution)"
      : language === "ja"
        ? "（未設定 — 実行前に作業ディレクトリ / Worktree を設定してください）"
        : "（尚未选择目录 — 执行前请先在项目目录/Worktree 中设置工作路径）";
  const branchLine = context.branchName?.trim() || "-";

  if (language === "en") {
    const gateNote = skill.hasHumanGate
      ? "Human approval gate is REQUIRED: clearly mark review checkpoints, sign-off conditions, and unresolved risks before finalizing."
      : "Ensure deliverables are self-consistent and ready for downstream phase consumption.";
    return [
      `# Waterfall Flow Standard Task Prompt · ${skill.id}`,
      "",
      `## Stage & Deliverable`,
      `- Phase: ${skill.phase} (${phaseLabel})`,
      `- Work Item: ${skill.titleJa} (${modeLabel})`,
      ...(context.projectName ? [`- Project: ${context.projectName}`] : []),
      `- Working Directory: ${directoryLine}`,
      `- Checkout Branch: ${branchLine}`,
      ...(context.aiSummary ? [`- Assigned AI Processor: ${context.aiSummary}`] : []),
      "",
      `## Objective`,
      skill.purpose || skill.titleJa,
      "",
      `## Required Inputs`,
      formatList(skill.inputs, "Confirm baseline scope and upstream agreements in the target directory."),
      "",
      `## Expected Deliverable Outputs`,
      formatList(skill.outputs, "Produce traceable structured specification / deliverable artifact."),
      "",
      `## Execution & Quality Criteria`,
      `- ${gateNote}`,
      "- Ground all file references, module names, and constraints strictly in the bound working directory.",
      "- Organize output into: (1) Scope & Assumptions, (2) Core Deliverable Content, (3) Input-to-Output Traceability Table, (4) Acceptance Checklist & Open Risks.",
    ].join("\n");
  }

  if (language === "ja") {
    const gateNote = skill.hasHumanGate
      ? "人間承認ゲート必須工程です。確定前にレビュー基準・承認条件・未解決リスクを明記してください。"
      : "後続工程でそのまま参照できるよう、整合性と追跡可能性を確保してください。";
    return [
      `# ウォーターフォールフロー標準作成プロンプト · ${skill.id}`,
      "",
      `## 工程・成果物定義`,
      `- 工程フェーズ: ${skill.phase}（${phaseLabel}）`,
      `- タスク項目: ${skill.titleJa}（種別: ${modeLabel}）`,
      ...(context.projectName ? [`- 対象プロジェクト: ${context.projectName}`] : []),
      `- 作業ディレクトリ: ${directoryLine}`,
      `- 対象ブランチ: ${branchLine}`,
      ...(context.aiSummary ? [`- 担当 AI: ${context.aiSummary}`] : []),
      "",
      `## 作成目的`,
      skill.purpose || skill.titleJa,
      "",
      `## 前提入力資料`,
      formatList(skill.inputs, "作業ディレクトリ内の既存仕様・合意事項を確認してください。"),
      "",
      `## 標準成果物・出力要件`,
      formatList(skill.outputs, "追跡可能な標準成果物ドキュメントを生成してください。"),
      "",
      `## 生成・検証要件`,
      `- ${gateNote}`,
      "- 実在するディレクトリ構成・設定・制約のみを根拠とし、未確認事項は推測せず明示してください。",
      "- 構成は「1. 対象範囲と前提 / 2. 成果物本文 / 3. 入出力トレーサビリティ / 4. 受入チェックリストと残課題」で整理してください。",
    ].join("\n");
  }

  const gateNote = skill.hasHumanGate
    ? "本步骤包含人工审批门禁（Human Gate）：交付物必须明确列出审查通过标准、签批条件与未决风险清单。"
    : "请保证交付物前后一致、可追溯，并可直接作为下一阶段输入。";

  return [
    `# 瀑布式流程标准生成提示词 · ${skill.id}`,
    "",
    `## 阶段与流程定义`,
    `- 所属阶段: ${skill.phase}（${phaseLabel}）`,
    `- 流程节点: ${skill.titleJa}（模式: ${modeLabel}）`,
    ...(context.projectName ? [`- 所属项目: ${context.projectName}`] : []),
    `- 目标目录: ${directoryLine}`,
    `- 关联分支: ${branchLine}`,
    ...(context.aiSummary ? [`- 处理 AI: ${context.aiSummary}`] : []),
    "",
    `## 生成目标`,
    skill.purpose || skill.titleJa,
    "",
    `## 前置输入清单`,
    formatList(skill.inputs, "请核对目标目录中的上游设计与业务约定文档。"),
    "",
    `## 标准交付产物清单`,
    formatList(skill.outputs, "输出结构化、可验收的标准阶段交付文档。"),
    "",
    `## 生成与验收要求`,
    `- ${gateNote}`,
    "- 严格基于目标目录内的真实代码、配置与文档事实编写，禁止编造未核实的文件或状态。",
    "- 交付结构建议包含：1) 范围与前提假设  2) 流程标准正文产物  3) 输入-输出追溯对照表  4) 自检验收清单与待确认风险。",
  ].join("\n");
}

// =====================================================================
// AI Processor Profiles (from user settings / API keys / custom entry)
// =====================================================================

export type WaterfallAiSource = "agent_session" | "api_key" | "cli_profile" | "custom";

export interface WaterfallAiProfile {
  id: string;
  label: string;
  source: WaterfallAiSource;
  provider: string;
  model: string;
  baseUrl?: string;
  /** Env var name reference (never stores plaintext secrets in browser storage) */
  envVarName?: string;
  apiKeyId?: string;
  assigneeAgentId?: string;
  enabled: boolean;
}

export interface WaterfallCustomAiDraft {
  label: string;
  provider: string;
  model: string;
  baseUrl: string;
  envVarName: string;
}

export const WATERFALL_CUSTOM_AIS_STORAGE_KEY = "star:waterfall-custom-ais:v1";

export const WATERFALL_AI_PROVIDER_MODELS: Record<string, string[]> = {
  openai: ["gpt-4o", "o3-mini", "codex-mini-latest"],
  anthropic: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-latest"],
  google: ["gemini-2.5-pro", "gemini-2.0-flash"],
  minimax: ["MiniMax-M3", "minimax-text-01"],
  codex: ["codex-mini-latest", "o3-mini"],
  custom: ["custom-model"],
};

export function loadSavedCustomAis(): WaterfallAiProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WATERFALL_CUSTOM_AIS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is WaterfallAiProfile =>
        typeof item === "object" &&
        item !== null &&
        typeof item.id === "string" &&
        typeof item.label === "string" &&
        typeof item.provider === "string" &&
        typeof item.model === "string",
    );
  } catch {
    return [];
  }
}

export function persistCustomAi(draft: WaterfallCustomAiDraft): WaterfallAiProfile {
  const id = `custom-ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const profile: WaterfallAiProfile = {
    id,
    label: draft.label.trim() || `${draft.provider}/${draft.model}`,
    source: "custom",
    provider: draft.provider.trim() || "custom",
    model: draft.model.trim() || "default",
    baseUrl: draft.baseUrl.trim() || undefined,
    envVarName: draft.envVarName.trim() || undefined,
    enabled: true,
  };
  if (typeof window !== "undefined") {
    const existing = loadSavedCustomAis();
    try {
      window.localStorage.setItem(
        WATERFALL_CUSTOM_AIS_STORAGE_KEY,
        JSON.stringify([profile, ...existing].slice(0, 20)),
      );
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return profile;
}

export interface CollectAiProfilesInput {
  agentSessions: ReadonlyArray<AgentSession>;
  agentSettings: Readonly<Record<string, AgentSettings>>;
  apiKeys?: ReadonlyArray<ApiKey>;
  cliProfiles?: ReadonlyArray<CliProfile>;
  customAis?: ReadonlyArray<WaterfallAiProfile>;
}

/**
 * Aggregate all user-configured AI targets without duplicating IDs or exposing
 * plaintext credentials.
 */
export function collectAvailableAiProfiles(
  input: CollectAiProfilesInput,
): WaterfallAiProfile[] {
  const out: WaterfallAiProfile[] = [];
  const seen = new Set<string>();

  for (const custom of input.customAis ?? []) {
    if (seen.has(custom.id)) continue;
    seen.add(custom.id);
    out.push(custom);
  }

  for (const key of input.apiKeys ?? []) {
    const id = `key:${key.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const model =
      key.agent_kind ??
      WATERFALL_AI_PROVIDER_MODELS[key.provider]?.[0] ??
      key.provider;
    out.push({
      id,
      label: key.label || `${key.provider} (${key.preview})`,
      source: "api_key",
      provider: key.provider,
      model,
      envVarName: key.envVarName,
      apiKeyId: key.id,
      assigneeAgentId: key.agent_id,
      enabled: true,
    });
  }

  for (const cli of input.cliProfiles ?? []) {
    if (!cli.enabled) continue;
    const id = `cli:${cli.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: cli.name,
      source: "cli_profile",
      provider: cli.kind,
      model: cli.command,
      enabled: cli.enabled,
    });
  }

  for (const [agentId, settings] of Object.entries(input.agentSettings)) {
    const id = `agent:${agentId}`;
    if (seen.has(id)) continue;
    const session = input.agentSessions.find((a) => a.id === agentId);
    const hasCustomSettings =
      Boolean(settings.baseUrl?.trim()) ||
      Boolean(settings.model?.trim()) ||
      settings.enabled;
    if (!hasCustomSettings) continue;
    seen.add(id);
    out.push({
      id,
      label: session?.name ? `${session.name} (${settings.model})` : `${agentId} (${settings.model})`,
      source: "agent_session",
      provider: session?.agent_kind ?? "agent",
      model: settings.model || (session ? modelOptionsFor(session.agent_kind)[0] : "custom"),
      baseUrl: settings.baseUrl?.trim() || undefined,
      assigneeAgentId: agentId,
      enabled: settings.enabled,
    });
  }

  for (const session of input.agentSessions) {
    const id = `agent:${session.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: session.name || session.id,
      source: "agent_session",
      provider: session.agent_kind,
      model: modelOptionsFor(session.agent_kind)[0] ?? session.agent_kind,
      assigneeAgentId: session.id,
      enabled: true,
    });
  }

  return out;
}

// =====================================================================
// Directory Status Resolution
// =====================================================================

export type DirectoryStatusKind = "ready" | "worktree_without_path" | "missing";

export interface WaterfallDirectoryStatus {
  kind: DirectoryStatusKind;
  hasDirectory: boolean;
  directoryPath: string;
  worktreeId: string;
  worktreeName: string;
  branchName: string;
}

export function resolveWaterfallDirectoryStatus(params: {
  selectedWorktreeId?: string;
  selectedBranch?: string;
  worktrees?: ReadonlyArray<Worktree>;
  gitBindings?: ReadonlyArray<GitBinding>;
  explicitDirectoryPath?: string;
  selectedDirectoryPath?: string;
}): WaterfallDirectoryStatus {
  const worktreeId = (params.selectedWorktreeId ?? "").trim();
  const explicit = (params.explicitDirectoryPath ?? "").trim();
  const propPath = (params.selectedDirectoryPath ?? "").trim();
  const worktree = worktreeId
    ? params.worktrees?.find((w) => w.id === worktreeId)
    : undefined;
  const branchName =
    (params.selectedBranch ?? "").trim() || worktree?.branch || "";

  let resolvedPath = explicit || propPath || worktree?.host_path?.trim() || "";

  if (!resolvedPath && worktree && params.gitBindings?.length) {
    const binding =
      params.gitBindings.find((b) => b.default_branch === worktree.base_branch) ??
      params.gitBindings[0];
    if (binding?.local_path?.trim()) {
      const cleanLocal = binding.local_path.trim().replace(/[\\/]+$/, "");
      const branchSegment = (branchName || worktree.name).replace(/[^a-zA-Z0-9._-]/g, "-");
      resolvedPath = branchSegment ? `${cleanLocal}/${branchSegment}` : cleanLocal;
    }
  }

  if (resolvedPath) {
    return {
      kind: "ready",
      hasDirectory: true,
      directoryPath: resolvedPath,
      worktreeId,
      worktreeName: worktree?.name ?? "",
      branchName,
    };
  }

  if (worktreeId) {
    return {
      kind: "worktree_without_path",
      hasDirectory: false,
      directoryPath: "",
      worktreeId,
      worktreeName: worktree?.name ?? worktreeId,
      branchName,
    };
  }

  return {
    kind: "missing",
    hasDirectory: false,
    directoryPath: "",
    worktreeId: "",
    worktreeName: "",
    branchName,
  };
}

export interface BuildWaterfallWorkItemDescriptionInput {
  prompt: string;
  skill: IpaSkillEntry;
  aiProfile: WaterfallAiProfile | null;
  processWithAi: boolean;
  directoryStatus: WaterfallDirectoryStatus;
  executionModeLabel: string;
}

/**
 * Format structured Waterfall prompt, selected AI processor, and directory context
 * into the WorkItem description so both local store and unified server API retain
 * full traceability.
 */
export function buildWaterfallWorkItemDescription(
  input: BuildWaterfallWorkItemDescriptionInput,
): string {
  const sections: string[] = [input.prompt.trim()];
  sections.push(
    "",
    "---",
    `[Waterfall Metadata]`,
    `- step_id: ${input.skill.id}`,
    `- phase: ${input.skill.phase}`,
    `- directory: ${input.directoryStatus.directoryPath || "(unset)"}`,
    `- worktree_id: ${input.directoryStatus.worktreeId || "(unset)"}`,
    `- branch: ${input.directoryStatus.branchName || "(unset)"}`,
  );
  if (input.aiProfile) {
    sections.push(
      `- ai_processor: ${input.aiProfile.label} (${input.aiProfile.provider} / ${input.aiProfile.model})`,
      `- ai_source: ${input.aiProfile.source}`,
      `- ai_dispatch_requested: ${input.processWithAi ? "yes" : "no"}`,
      `- ai_execution_state: ${input.executionModeLabel}`,
      ...(input.aiProfile.baseUrl ? [`- ai_base_url: ${input.aiProfile.baseUrl}`] : []),
      ...(input.aiProfile.envVarName ? [`- ai_credential_env: ${input.aiProfile.envVarName}`] : []),
      ...(input.aiProfile.apiKeyId ? [`- ai_key_id: ${input.aiProfile.apiKeyId}`] : []),
    );
  } else {
    sections.push(`- ai_processor: (none selected)`);
  }
  return sections.join("\n");
}
