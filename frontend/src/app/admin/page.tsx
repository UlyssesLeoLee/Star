// SPDX-License-Identifier: MIT OR Apache-2.0
import { redirect } from "next/navigation";

/** 管理后台已统一整合至 /ops 超级运维控制台 */
export default function AdminConsolidatedRedirect() {
  redirect("/ops");
}
