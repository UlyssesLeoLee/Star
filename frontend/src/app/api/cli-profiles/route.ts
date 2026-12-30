/*
@cypher schema=1 source_sha256=d14775e845f55feec3fe4a553ac786e295bc53490df368f4bacccfa52b626c9c
MERGE (self:File {path:"frontend/src/app/api/cli-profiles/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/cli-profiles/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import { isCliProfile } from "@/mocks/schemas/cli";
import { extractVerifiedActorClaims, unauthorizedResponse } from "@/app/api/inbox/_store";

// Clean initial state: no hardcoded MOCK_CLI_PROFILES; fail-closed auth.
export async function GET(req?: NextRequest) {
  const claims = req ? extractVerifiedActorClaims(req) : null;
  if (!claims) return unauthorizedResponse();
  return NextResponse.json([]);
}

export async function POST(req: NextRequest) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const body = await req.json().catch(() => null);
  if (!isCliProfile(body)) return NextResponse.json({ error: "INVALID_CLI_PROFILE" }, { status: 400 });
  return NextResponse.json(body, { status: 201 });
}
