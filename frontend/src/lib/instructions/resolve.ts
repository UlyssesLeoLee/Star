// =====================================================================
// 任务卡绑定解析 (FR-IP-041)
// =====================================================================
// 顺序: 显式 profile → 类型默认 → none。
// 显式引用的配置缺失或已停用时 status = blocked, 绝不回退到其他配置。
// 类型默认只考虑启用的配置; 多个候选时取最近更新者并告警 (multiple_defaults)。
// =====================================================================

import type {
  FunctionCallingProfile,
  InstructionLibrary,
  InstructionModule,
  ProfileBase,
  ProfileSelection,
  SystemPromptProfile,
  TaskInstructionBinding,
  TaskKind,
  TurnGuidanceProfile,
} from "./types";

export type ResolutionStatus = "none" | "explicit" | "default" | "no_default" | "blocked";
export type ResolutionBlocker = "missing_profile" | "disabled_profile";
export type ResolutionWarning = "multiple_defaults";

export interface ModuleResolution<T extends ProfileBase> {
  module: InstructionModule;
  selection: ProfileSelection;
  status: ResolutionStatus;
  profile: T | null;
  blocker: ResolutionBlocker | null;
  warnings: ResolutionWarning[];
}

/** 默认候选排序: 最近更新优先; 更新时间相同则按 id 升序, 保证结果确定。 */
function compareDefaultCandidates(a: ProfileBase, b: ProfileBase): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export function resolveModule<T extends ProfileBase>(
  module: InstructionModule,
  selection: ProfileSelection,
  list: readonly T[],
  kind: TaskKind,
): ModuleResolution<T> {
  if (selection.mode === "none") {
    return { module, selection, status: "none", profile: null, blocker: null, warnings: [] };
  }
  if (selection.mode === "profile") {
    const profile = list.find((item) => item.id === selection.profileId);
    if (!profile) {
      return { module, selection, status: "blocked", profile: null, blocker: "missing_profile", warnings: [] };
    }
    if (!profile.enabled) {
      return { module, selection, status: "blocked", profile: null, blocker: "disabled_profile", warnings: [] };
    }
    return { module, selection, status: "explicit", profile, blocker: null, warnings: [] };
  }
  const candidates = list
    .filter((item) => item.enabled && item.defaultForKinds.includes(kind))
    .sort(compareDefaultCandidates);
  const first = candidates[0];
  if (first === undefined) {
    return { module, selection, status: "no_default", profile: null, blocker: null, warnings: [] };
  }
  return {
    module,
    selection,
    status: "default",
    profile: first,
    blocker: null,
    warnings: candidates.length > 1 ? ["multiple_defaults"] : [],
  };
}

export interface BindingBlocker {
  module: InstructionModule;
  blocker: ResolutionBlocker;
  profileId: string;
}

export interface BindingWarning {
  module: InstructionModule;
  warning: ResolutionWarning;
}

export interface BindingResolution {
  systemPrompt: ModuleResolution<SystemPromptProfile>;
  functionCalling: ModuleResolution<FunctionCallingProfile>;
  turnGuidance: ModuleResolution<TurnGuidanceProfile>;
  blockers: BindingBlocker[];
  warnings: BindingWarning[];
}

export function resolveBinding(
  binding: TaskInstructionBinding,
  kind: TaskKind,
  library: InstructionLibrary,
): BindingResolution {
  const systemPrompt = resolveModule("system_prompt", binding.systemPrompt, library.systemPrompts, kind);
  const functionCalling = resolveModule(
    "function_calling",
    binding.functionCalling,
    library.functionCallingProfiles,
    kind,
  );
  const turnGuidance = resolveModule("turn_guidance", binding.turnGuidance, library.turnGuidanceProfiles, kind);

  const blockers: BindingBlocker[] = [];
  const warnings: BindingWarning[] = [];
  const results: Array<{ module: InstructionModule; selection: ProfileSelection; blocker: ResolutionBlocker | null; warnings: ResolutionWarning[] }> = [
    systemPrompt,
    functionCalling,
    turnGuidance,
  ];
  for (const result of results) {
    if (result.blocker !== null && result.selection.mode === "profile") {
      blockers.push({ module: result.module, blocker: result.blocker, profileId: result.selection.profileId });
    }
    for (const warning of result.warnings) {
      warnings.push({ module: result.module, warning });
    }
  }
  return { systemPrompt, functionCalling, turnGuidance, blockers, warnings };
}
