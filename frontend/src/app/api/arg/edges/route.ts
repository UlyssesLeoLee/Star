/*
@cypher schema=1 source_sha256=0158ffca79f0930d23290df5105c6adeba451039c4d41249c1de288e4c710025
MERGE (self:File {path:"frontend/src/app/api/arg/edges/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/arg/edges/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import { extractVerifiedActorClaims, unauthorizedResponse } from "@/app/api/inbox/_store";

// ARG 边域 (对齐 crates/api/src/arg/controller.rs 13 端点; fail-closed auth)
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
