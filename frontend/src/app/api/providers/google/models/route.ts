import type { NextRequest } from "next/server";
import { GOOGLE_AI_SPEC, handleAccountModelsGet } from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountModelsGet(req, GOOGLE_AI_SPEC);
}
