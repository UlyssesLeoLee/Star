/*
@cypher schema=1 source_sha256=c8e488d3a456e107e7d70fdfc048779f59f9aced7dfa48c36ebc5d36d3f54017
MERGE (self:File {path:"frontend/src/app/api/rbac/roles/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/rbac/roles/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  hasOpsAdminRole,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";

// Clean initial state: no hardcoded MOCK_RBAC_ROLES returned; fail-closed auth + admin guard on writes.
export async function GET(req?: NextRequest) {
  const claims = req ? extractVerifiedActorClaims(req) : null;
  if (!claims) return unauthorizedResponse();
  return NextResponse.json([]);
}

export async function POST(req: NextRequest) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  if (!hasOpsAdminRole(claims)) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Admin or platform operator role required to manage RBAC roles." },
      { status: 403 },
    );
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  return NextResponse.json(body, { status: 201 });
}
