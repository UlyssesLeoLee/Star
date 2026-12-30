// SPDX-License-Identifier: MIT OR Apache-2.0
import { redirect } from "next/navigation";

/** Agent 多窗口视图已统一收口至 Agent 中心 */
export default function AgentWindowsConsolidatedRedirect() {
  redirect("/agents");
}
