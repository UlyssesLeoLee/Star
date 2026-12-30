/*
@cypher schema=1 source_sha256=pending
MERGE (self:File {path:"frontend/src/app/(app)/kanban/kanbanViews.ts"})
MERGE (parseFn:Function {name:"parseViewTab", language:"typescript", visibility:"public"})
MERGE (self)-[:DEFINES]->(parseFn)
@endcypher
*/

export const VIEW_TABS = [
  "kanban",
  "sprint",
  "waterfall",
  "files",
  "timeline",
  "calendar",
  "burndown",
  "swimlane",
] as const;

export type ViewTab = (typeof VIEW_TABS)[number];

const VIEW_TAB_ALIASES: Record<string, ViewTab> = {
  kanban: "kanban",
  "任务看板": "kanban",
  sprint: "sprint",
  Sprint: "sprint",
  waterfall: "waterfall",
  "瀑布式流程": "waterfall",
  "Waterfall Flow": "waterfall",
  "ウォーターフォールフロー": "waterfall",
  "IPA 流程图": "waterfall",
  ipa: "waterfall",
  files: "files",
  "按文件开卡": "files",
  timeline: "timeline",
  "时间线": "timeline",
  calendar: "calendar",
  "日历": "calendar",
  burndown: "burndown",
  "燃尽图": "burndown",
  swimlane: "swimlane",
  lane: "swimlane",
  "泳道": "swimlane",
  Swimlane: "swimlane",
  "スイムレーン": "swimlane",
};

export function parseViewTab(value: string | null): ViewTab | null {
  if (!value) return null;
  return VIEW_TAB_ALIASES[value] ?? null;
}
