import type { NextRequest } from "next/server";
import {
  WORKBUDDY_SPEC,
  handleAccountSessionDelete,
  handleAccountSessionGet,
} from "../../_shared/accountSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleAccountSessionGet(req, WORKBUDDY_SPEC);
}

export async function DELETE() {
  return handleAccountSessionDelete(WORKBUDDY_SPEC);
}
