"use client";

// 指令配置子页面 (路由 /settings/instructions/<id>); 未知子路由返回 404 (FR-IP-001)。

import { notFound, useParams } from "next/navigation";
import { FunctionCallingPanel } from "@/components/instructions/FunctionCallingPanel";
import { SystemPromptPanel } from "@/components/instructions/SystemPromptPanel";
import { TurnGuidancePanel } from "@/components/instructions/TurnGuidancePanel";
import { isInstructionTab } from "@/lib/instructions/tabs";

export default function InstructionSettingsTabPage() {
  const params = useParams<{ tab: string }>();
  const tab = params.tab;
  if (!isInstructionTab(tab)) return notFound();
  if (tab === "system-prompts") return <SystemPromptPanel />;
  if (tab === "function-calling") return <FunctionCallingPanel />;
  return <TurnGuidancePanel />;
}
