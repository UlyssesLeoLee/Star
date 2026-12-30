// SPDX-License-Identifier: MIT OR Apache-2.0
import { redirect } from "next/navigation";

/** API 凭据已统一整合至「设置 → 大模型供应商与凭据」 */
export default function ApiKeysConsolidatedRedirect() {
  redirect("/settings?tab=providers");
}
