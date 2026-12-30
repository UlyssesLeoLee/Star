/*
@cypher schema=1 source_sha256=165a80498288704e1b58cfa5a59469c01263a0f04c3a4eb4c77813ba9628291c
MERGE (self:File {path:"frontend/src/app/api/incidents/[id]/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/incidents/[id]/route.ts::Route",kind:"route"})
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
  UNIMPLEMENTED_INCIDENT_CAPABILITIES,
  findSimulatedIncident,
  notImplementedCapability,
} from "../_shared";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (UNIMPLEMENTED_INCIDENT_CAPABILITIES.has(id)) {
    return notImplementedCapability(id);
  }
  if (!extractVerifiedActorClaims(req)) {
    return unauthorizedResponse();
  }
  const found = findSimulatedIncident(id);
  if (!found) {
    return NextResponse.json(
      { error: "Incident not found", id, simulated: true },
      { status: 404, headers: SIMULATED_HEADERS },
    );
  }
  return NextResponse.json(found, { headers: SIMULATED_HEADERS });
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (UNIMPLEMENTED_INCIDENT_CAPABILITIES.has(id)) {
    return notImplementedCapability(id);
  }
  return NextResponse.json(
    { error: "Method not allowed", id, simulated: true },
    { status: 405, headers: SIMULATED_HEADERS },
  );
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!extractVerifiedActorClaims(req)) {
    return unauthorizedResponse();
  }
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return NextResponse.json(
    { ...body, id, simulated: true },
    { headers: SIMULATED_HEADERS },
  );
}
