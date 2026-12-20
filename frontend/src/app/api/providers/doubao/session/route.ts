import type { NextRequest } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  handleAccountApiKeyPatch,
  handleAccountSessionDelete,
  handleAccountSessionGet,
} from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountSessionGet(req, DOUBAO_WORK_SPEC);
}

export async function PATCH(req: NextRequest) {
  return handleAccountApiKeyPatch(req, DOUBAO_WORK_SPEC);
}

export async function DELETE() {
  return handleAccountSessionDelete(DOUBAO_WORK_SPEC);
}
