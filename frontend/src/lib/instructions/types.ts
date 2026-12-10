// =====================================================================
// 指令配置 (instruction profiles) — 类型、常量与输入结构
// =====================================================================
// 术语: 本专题统一称"指令配置", 不使用 "harness" 一词
// (见 docs/requirements/SRS-INSTRUCTION-PROFILE-001.md §0), 以免与
// SRS-AGENT-HARNESS-COMPOSITION-001 的 "Harness profile" 混淆。
//
// 本目录只负责配置、校验、解析、快照与模拟预览:
//   - 不执行工具, 不发送模型请求, 不注入每轮引导 (执行状态 = not_connected)
//   - 配置仅保存在本浏览器 (localStorage), 服务端同步未接入
// =====================================================================

import type { WorkItemKind } from "@/types/ids";

/** 任务类型 = 任务卡 kind (story | task | bug | spike | epic)。 */
export type TaskKind = WorkItemKind;

export const TASK_KINDS: readonly TaskKind[] = ["story", "task", "bug", "spike", "epic"];

/** 有界性约束 (NFR-IP-02)。 */
export const INSTRUCTION_LIMITS = {
  nameMax: 80,
  descriptionMax: 300,
  systemPromptMax: 20000,
  systemPromptAdvisoryAt: 4000,
  maxCallsMin: 1,
  maxCallsMax: 20,
  guidanceRulesMax: 12,
  guidanceTextMax: 1000,
  everyNMin: 2,
  everyNMax: 50,
  budgetMin: 200,
  budgetMax: 8000,
  budgetDefault: 2000,
} as const;

export const TOOL_CHOICES = ["auto", "none", "required"] as const;
export type ToolChoice = (typeof TOOL_CHOICES)[number];

export const GUIDANCE_TRIGGERS = ["every_turn", "first_turn", "every_n_turns", "after_tool_error"] as const;
export type GuidanceTrigger = (typeof GUIDANCE_TRIGGERS)[number];

export const GUIDANCE_PLACEMENTS = ["system", "user_prefix"] as const;
export type GuidancePlacement = (typeof GUIDANCE_PLACEMENTS)[number];

/** 三类可配置模块。 */
export type InstructionModule = "system_prompt" | "function_calling" | "turn_guidance";

export interface ProfileBase {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  /** 任务类型默认: 启用且包含该类型的配置, 作为未显式选择时的默认。 */
  defaultForKinds: TaskKind[];
  /** 乐观并发版本 (CAS): 新建为 1, 每次成功保存 +1。 */
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/** 系统提示词配置 (任务层正文)。 */
export interface SystemPromptProfile extends ProfileBase {
  content: string;
}

/**
 * 函数调用配置: 只能从注册工具目录中选择 (FR-IP-020),
 * 不定义可执行代码、不接受自定义 schema。
 */
export interface FunctionCallingProfile extends ProfileBase {
  /** 已选工具名, 必须来自工具目录, 按目录顺序保存。 */
  toolNames: string[];
  /** 额外要求确认的工具 (已选工具的子集); 只能增加确认, 不能放宽守卫 (BR-3)。 */
  confirmBeforeCall: string[];
  toolChoice: ToolChoice;
  parallelToolCalls: boolean;
  maxCallsPerTurn: number;
}

export interface TurnGuidanceRule {
  id: string;
  trigger: GuidanceTrigger;
  /** 仅 every_n_turns 使用, 其余触发为 null。 */
  everyN: number | null;
  placement: GuidancePlacement;
  text: string;
  enabled: boolean;
}

/** 每轮引导配置: 有序规则 + 字数预算。 */
export interface TurnGuidanceProfile extends ProfileBase {
  rules: TurnGuidanceRule[];
  /** 每轮注入文本总字数上限。 */
  budgetChars: number;
}

/** 任务卡对单个模块的选择: 跟随类型默认 / 不使用 / 指定配置。 */
export type ProfileSelection =
  | { mode: "inherit" }
  | { mode: "none" }
  | { mode: "profile"; profileId: string };

/** 任务卡绑定 (FR-IP-040)。 */
export interface TaskInstructionBinding {
  systemPrompt: ProfileSelection;
  functionCalling: ProfileSelection;
  turnGuidance: ProfileSelection;
}

export function inheritAllBinding(): TaskInstructionBinding {
  return {
    systemPrompt: { mode: "inherit" },
    functionCalling: { mode: "inherit" },
    turnGuidance: { mode: "inherit" },
  };
}

/** 绑定记录: 按任务卡 id 存放, 带 revision 做 CAS。 */
export interface TaskBindingRecord {
  revision: number;
  selection: TaskInstructionBinding;
  updatedAt: string;
}

// ---- 表单输入 (不含 id / revision / 时间戳) ----

export interface SystemPromptInput {
  name: string;
  description: string;
  content: string;
  enabled: boolean;
  defaultForKinds: TaskKind[];
}

export interface FunctionCallingInput {
  name: string;
  description: string;
  enabled: boolean;
  defaultForKinds: TaskKind[];
  toolNames: string[];
  confirmBeforeCall: string[];
  toolChoice: ToolChoice;
  parallelToolCalls: boolean;
  maxCallsPerTurn: number;
}

export interface TurnGuidanceInput {
  name: string;
  description: string;
  enabled: boolean;
  defaultForKinds: TaskKind[];
  rules: TurnGuidanceRule[];
  budgetChars: number;
}

/** 解析所需的配置库快照。 */
export interface InstructionLibrary {
  systemPrompts: SystemPromptProfile[];
  functionCallingProfiles: FunctionCallingProfile[];
  turnGuidanceProfiles: TurnGuidanceProfile[];
  /**
   * 用户添加与执行记录汇总的工具名 (内置工具不在此列出)。
   * 与内置工具合并为函数调用的可选项 (FR-IP-022); 缺省视为空。
   */
  functionTools?: ReadonlyArray<{ name: string }>;
}
