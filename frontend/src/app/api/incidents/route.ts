/*
@cypher schema=1 source_sha256=aff947fcf2fd0218ead420a85f5c7e9131fc2c4a8fac5f5651081eec647d67d7
MERGE (self:File {path:"frontend/src/app/api/incidents/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/incidents/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import {
  SIMULATED_HEADERS,
  appendSimulatedIncident,
  listSimulatedIncidents,
} from "./_shared";

export async function GET(req: NextRequest) {
  if (!extractVerifiedActorClaims(req)) {
    return unauthorizedResponse();
  }
  return NextResponse.json(listSimulatedIncidents(), {
    headers: SIMULATED_HEADERS,
  });
}

export async function POST(req: NextRequest) {
  if (!extractVerifiedActorClaims(req)) {
    return unauthorizedResponse();
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const source = body.source;
  if (source !== "human_entry" && source !== "integration_webhook") {
    return NextResponse.json(
      { error: "Invalid source: expected human_entry or integration_webhook" },
      { status: 400, headers: SIMULATED_HEADERS },
    );
  }
  const resolvedId =
    typeof body.id === "string" && body.id.trim() ? body.id.trim() : `inc-${Date.now()}`;
  const record = {
    ...body,
    id: resolvedId,
    source,
    title: typeof body.title === "string" ? body.title : "Untitled Incident",
    description: typeof body.description === "string" ? body.description : "",
    severity: typeof body.severity === "string" ? body.severity : "medium",
    status: "open",
    created_at: new Date().toISOString(),
    simulated: true as const,
  };
  appendSimulatedIncident(record);
  return NextResponse.json(record, { status: 201, headers: SIMULATED_HEADERS });
}
