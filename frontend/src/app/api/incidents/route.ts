/*
@cypher schema=1 source_sha256=abf382150e0d1ef59a3b7f6c470add385216e31310a2d2a57a46509372f466d7
MERGE (self:File {path:"frontend/src/app/api/incidents/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/incidents/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import { MOCK_INCIDENTS } from "@/mocks/data/incidents";

export async function GET() {
  return NextResponse.json(MOCK_INCIDENTS);
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const source = body.source;
  if (source !== "human_entry" && source !== "integration_webhook") {
    return NextResponse.json(
      { error: "Invalid source: expected human_entry or integration_webhook" },
      { status: 400 },
    );
  }
  const record = {
    id: typeof body.id === "string" && body.id.trim() ? body.id : `inc-${Date.now()}`,
    source,
    title: typeof body.title === "string" ? body.title : "Untitled Incident",
    description: typeof body.description === "string" ? body.description : "",
    severity: typeof body.severity === "string" ? body.severity : "medium",
    status: "open",
    created_at: new Date().toISOString(),
    ...body,
  };
  return NextResponse.json(record, { status: 201 });
}
