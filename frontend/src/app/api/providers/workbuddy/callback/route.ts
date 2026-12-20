import type { NextRequest } from "next/server";
import { WORKBUDDY_SPEC, handleAccountCallbackGet } from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountCallbackGet(req, WORKBUDDY_SPEC);
}
