// SPDX-License-Identifier: MIT OR Apache-2.0
import { redirect } from "next/navigation";

/** 总记忆管理已统一收口至「设置 → 总记忆」 */
export default function MemoryConsolidatedRedirect() {
  redirect("/settings?tab=memory");
}
