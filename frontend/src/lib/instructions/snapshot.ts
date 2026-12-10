// =====================================================================
// 指令快照 (FR-IP-050) — 纯函数, 可预览, 不可执行
// =====================================================================
// 字段语义镜像 crates/domain-agent/src/loop_boundary.rs 的 InternalContext:
//   - system : 任务层系统提示词正文 (合并到 InternalContext.system 的顺序见 layers)
//   - tools  : 工具名列表 (只含名称; schema 门控属于 PI-4, 本快照不包含 schema)
// 分层顺序固定 (SRS §5 C-5): 平台守卫 > 仓库策略(引用) > Agent 基础提示词(引用) > 任务层 > 工具策略 > 每轮引导。
// 执行状态固定为 not_connected: 快照不会发送给模型, 也不会执行工具。
// =====================================================================

import { fingerprintOf } from "./fingerprint";
import { resolveBinding } from "./resolve";
import type { BindingBlocker, BindingWarning } from "./resolve";
import { availableToolNames, orderAvailable } from "./toolCatalog";
import type {
  GuidancePlacement,
  GuidanceTrigger,
  InstructionLibrary,
  TaskInstructionBinding,
  TaskKind,
  ToolChoice,
} from "./types";

export const SNAPSHOT_SCHEMA = "star.instruction-snapshot/v1" as const;

export const EXECUTION_NOT_CONNECTED_REASON =
  "执行适配器未接入：本快照仅供预览，不会发送给模型，也不会执行任何工具或注入每轮引导。";

export type SnapshotLayerKey =
  | "platform_guard"
  | "repo_policy"
  | "agent_base"
  | "task_system_prompt"
  | "tool_policy"
  | "turn_guidance";

export type SnapshotLayerStatus = "fixed_outside_scope" | "referenced" | "included" | "per_turn" | "not_selected";

export interface SnapshotLayer {
  order: number;
  layer: SnapshotLayerKey;
  status: SnapshotLayerStatus;
  note: string;
}

export interface SnapshotSource {
  profileId: string;
  name: string;
  revision: number;
  fingerprint: string;
}

export interface SnapshotToolPolicy {
  toolChoice: ToolChoice;
  parallelToolCalls: boolean;
  maxCallsPerTurn: number;
  confirmBeforeCall: string[];
}

export interface SnapshotGuidanceRule {
  id: string;
  trigger: GuidanceTrigger;
  everyN: number | null;
  placement: GuidancePlacement;
  text: string;
}

export interface InstructionSnapshot {
  schema: typeof SNAPSHOT_SCHEMA;
  taskKind: TaskKind;
  validity: "valid" | "blocked";
  blockers: BindingBlocker[];
  warnings: BindingWarning[];
  layers: SnapshotLayer[];
  /** 镜像 InternalContext.system: 任务层系统提示词 (未选择时为 null)。 */
  system: string | null;
  /** 镜像 InternalContext.tools: 工具名 (按可选目录顺序)。 */
  tools: string[];
  toolPolicy: SnapshotToolPolicy | null;
  turnGuidance: { budgetChars: number; rules: SnapshotGuidanceRule[] } | null;
  sources: {
    systemPrompt: SnapshotSource | null;
    functionCalling: SnapshotSource | null;
    turnGuidance: SnapshotSource | null;
  };
  execution: { state: "not_connected"; reason: string };
  /** 快照正文 (不含本字段) 的指纹。 */
  fingerprint: string;
}

const LAYER_NOTES: Record<SnapshotLayerKey, string> = {
  platform_guard: "平台安全、原生 Hook 与工具调用守卫位于最上层，本配置不可覆盖。",
  repo_policy: "仓库与项目策略由其既有入口维护，本快照只作引用，不复制。",
  agent_base: "Agent 基础系统提示词由 Agent 设置维护（lib/agent/settings.ts），本快照只作引用，不复制。",
  task_system_prompt: "任务层系统提示词，取自任务卡选择的系统提示词配置。",
  tool_policy: "工具名与调用策略，取自任务卡选择的函数调用配置。",
  turn_guidance: "每轮引导规则，取自任务卡选择的每轮引导配置，按触发条件逐轮注入（本快照未执行）。",
};

export function buildInstructionSnapshot(args: {
  taskKind: TaskKind;
  binding: TaskInstructionBinding;
  library: InstructionLibrary;
}): InstructionSnapshot {
  const resolution = resolveBinding(args.binding, args.taskKind, args.library);
  const systemProfile = resolution.systemPrompt.profile;
  const toolProfile = resolution.functionCalling.profile;
  const guidanceProfile = resolution.turnGuidance.profile;
  const available = availableToolNames((args.library.functionTools ?? []).map((tool) => tool.name));

  const system = systemProfile ? systemProfile.content : null;
  const tools = toolProfile ? orderAvailable(toolProfile.toolNames, available) : [];
  const toolPolicy: SnapshotToolPolicy | null = toolProfile
    ? {
        toolChoice: toolProfile.toolChoice,
        parallelToolCalls: toolProfile.parallelToolCalls,
        maxCallsPerTurn: toolProfile.maxCallsPerTurn,
        confirmBeforeCall: orderAvailable(toolProfile.confirmBeforeCall, available),
      }
    : null;
  const guidanceRules: SnapshotGuidanceRule[] = guidanceProfile
    ? guidanceProfile.rules
        .filter((rule) => rule.enabled)
        .map((rule) => ({
          id: rule.id,
          trigger: rule.trigger,
          everyN: rule.everyN,
          placement: rule.placement,
          text: rule.text,
        }))
    : [];
  const turnGuidance = guidanceProfile
    ? { budgetChars: guidanceProfile.budgetChars, rules: guidanceRules }
    : null;

  const sources: InstructionSnapshot["sources"] = {
    systemPrompt: systemProfile
      ? {
          profileId: systemProfile.id,
          name: systemProfile.name,
          revision: systemProfile.revision,
          fingerprint: fingerprintOf({ content: systemProfile.content }),
        }
      : null,
    functionCalling: toolProfile
      ? {
          profileId: toolProfile.id,
          name: toolProfile.name,
          revision: toolProfile.revision,
          fingerprint: fingerprintOf({ tools, toolPolicy }),
        }
      : null,
    turnGuidance: guidanceProfile
      ? {
          profileId: guidanceProfile.id,
          name: guidanceProfile.name,
          revision: guidanceProfile.revision,
          fingerprint: fingerprintOf({ turnGuidance }),
        }
      : null,
  };

  const blockers = resolution.blockers;
  const body: Omit<InstructionSnapshot, "fingerprint"> = {
    schema: SNAPSHOT_SCHEMA,
    taskKind: args.taskKind,
    validity: blockers.length > 0 ? "blocked" : "valid",
    blockers,
    warnings: resolution.warnings,
    layers: [
      { order: 1, layer: "platform_guard", status: "fixed_outside_scope", note: LAYER_NOTES.platform_guard },
      { order: 2, layer: "repo_policy", status: "referenced", note: LAYER_NOTES.repo_policy },
      { order: 3, layer: "agent_base", status: "referenced", note: LAYER_NOTES.agent_base },
      {
        order: 4,
        layer: "task_system_prompt",
        status: systemProfile ? "included" : "not_selected",
        note: LAYER_NOTES.task_system_prompt,
      },
      {
        order: 5,
        layer: "tool_policy",
        status: toolProfile ? "included" : "not_selected",
        note: LAYER_NOTES.tool_policy,
      },
      {
        order: 6,
        layer: "turn_guidance",
        status: guidanceProfile ? "per_turn" : "not_selected",
        note: LAYER_NOTES.turn_guidance,
      },
    ],
    system,
    tools,
    toolPolicy,
    turnGuidance,
    sources,
    execution: { state: "not_connected", reason: EXECUTION_NOT_CONNECTED_REASON },
  };
  return { ...body, fingerprint: fingerprintOf(body) };
}
