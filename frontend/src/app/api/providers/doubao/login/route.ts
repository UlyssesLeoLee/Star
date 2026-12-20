import type { NextRequest } from "next/server";
import { DOUBAO_WORK_SPEC, handleAccountLoginPost } from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handleAccountLoginPost(req, DOUBAO_WORK_SPEC);
}
