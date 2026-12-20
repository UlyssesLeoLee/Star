import type { NextRequest } from "next/server";
import { DOUBAO_WORK_SPEC, handleAccountCallbackGet } from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountCallbackGet(req, DOUBAO_WORK_SPEC);
}
