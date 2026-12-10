// /settings/instructions 没有自身内容, 默认进入第一个子页签 (系统提示词)。

import { redirect } from "next/navigation";

export default function InstructionSettingsIndexPage() {
  redirect("/settings/instructions/system-prompts");
}
