// 指令配置的子页面 (FR-IP-001)。路由 /settings/instructions/<id>; 未知子路由返回 404。

export const INSTRUCTION_TABS = [
  { id: "system-prompts", label: "系统提示词", href: "/settings/instructions/system-prompts" },
  { id: "function-calling", label: "函数调用", href: "/settings/instructions/function-calling" },
  { id: "turn-guidance", label: "每轮引导", href: "/settings/instructions/turn-guidance" },
] as const;

export type InstructionTabId = (typeof INSTRUCTION_TABS)[number]["id"];

export function isInstructionTab(value: string): value is InstructionTabId {
  return INSTRUCTION_TABS.some((tab) => tab.id === value);
}
