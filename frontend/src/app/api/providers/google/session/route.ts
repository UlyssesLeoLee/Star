import type { NextRequest } from "next/server";
import {
  GOOGLE_AI_SPEC,
  handleAccountApiKeyPatch,
  handleAccountSessionDelete,
  handleAccountSessionGet,
} from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountSessionGet(req, GOOGLE_AI_SPEC);
}

export async function PATCH(req: NextRequest) {
  return handleAccountApiKeyPatch(req, GOOGLE_AI_SPEC);
}

export async function DELETE() {
  return handleAccountSessionDelete(GOOGLE_AI_SPEC);
}
