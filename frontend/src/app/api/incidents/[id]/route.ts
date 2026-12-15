/*
@cypher schema=1 source_sha256=1c4fcfb277815077e57976903ba07a21fabe9986ba605bf3baacbab534ec9f98
MERGE (self:File {path:"frontend/src/app/api/incidents/[id]/route.ts"})
MERGE (r:Symbol {id:"frontend/src/app/api/incidents/[id]/route.ts::Route",kind:"route"})
MERGE (self)-[:DEFINES]->(r)
@endcypher
*/

// WBS-BACKEND-SUPPORT-001 W1 (2026-11-14): 缺后端功能补全 — 与 MSW mock 同数据源

import { NextRequest, NextResponse } from "next/server";
import { MOCK_INCIDENTS } from "@/mocks/data/incidents";

function notImplemented(capability: string) {
  return NextResponse.json(
    {
      error: "Capability not implemented (REQ-OPS-003)",
      capability,
    },
    { status: 404 },
  );
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const found = MOCK_INCIDENTS.find((item) => item.id === id);
  if (!found) {
    return notImplemented(id);
  }
  return NextResponse.json(found);
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return notImplemented(id);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  return NextResponse.json({ id, ...body });
}
