import type { NextRequest } from "next/server";
import { WORKBUDDY_SPEC, handleAccountModelsGet } from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountModelsGet(req, WORKBUDDY_SPEC);
}
