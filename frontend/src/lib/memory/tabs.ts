// 记忆模块的页签 (FR-MU-001)。页签在模块页内切换, 不使用子路由。

export const MEMORY_TABS = [
  { id: "policy", label: "策略" },
  { id: "journal", label: "手账" },
  { id: "notebook", label: "备忘" },
  { id: "project", label: "项目记忆" },
] as const;

export type MemoryTabId = (typeof MEMORY_TABS)[number]["id"];

export function isMemoryTab(value: string): value is MemoryTabId {
  return MEMORY_TABS.some((tab) => tab.id === value);
}
