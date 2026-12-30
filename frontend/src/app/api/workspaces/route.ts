/*
@cypher schema=1 source_sha256=4bcdb62aafc9b348828900f077ec9ce1b84118c55be21445cb335c33ca461f93
MERGE (self:File {path:"frontend/src/app/api/workspaces/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/workspaces/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import { extractVerifiedActorClaims, unauthorizedResponse } from "@/app/api/inbox/_store";

// Clean initial state: no hardcoded MOCK_WORKSPACES returned; fail-closed verified auth.
export async function GET(req?: NextRequest) {
  const claims = req ? extractVerifiedActorClaims(req) : null;
  if (!claims) return unauthorizedResponse();
  return NextResponse.json([]);
}

export async function POST(req: NextRequest) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  return NextResponse.json(body, { status: 201 });
}
