/*
@cypher schema=1 source_sha256=5367421a8540f2860e100d72a2ba39a22a09fcfddc7104e1cadd29fa60e452b9
MERGE (self:File {path:"frontend/src/app/api/workspaces/[id]/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/workspaces/[id]/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import { extractVerifiedActorClaims, unauthorizedResponse } from "@/app/api/inbox/_store";

// Clean initial state: no hardcoded MOCK_WORKSPACES lookup; fail-closed auth.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const { id } = await params;
  return NextResponse.json({ error: "NOT_FOUND", id }, { status: 404 });
}
