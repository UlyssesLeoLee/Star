// SPDX-License-Identifier: MIT OR Apache-2.0
import { redirect } from "next/navigation";

/** 凭证管理已统一整合至「设置 → 大模型供应商与凭据」 */
export default function CredentialsConsolidatedRedirect() {
  redirect("/settings?tab=providers");
}
