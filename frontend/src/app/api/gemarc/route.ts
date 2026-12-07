/*
@cypher schema=1 source_sha256=b74431d7e74ba92bf4a5b23dfb7adcc9476e48abdf19100b66a0d1873a98747a
MERGE (self:File {path:"frontend/src/app/api/gemarc/route.ts"})
MERGE (get:Symbol {id:"frontend/src/app/api/gemarc/route.ts::GET",kind:"route"})
MERGE (post:Symbol {id:"frontend/src/app/api/gemarc/route.ts::POST",kind:"route"})
MERGE (response:Symbol {id:"frontend/src/app/api/gemarc/route.ts::notConnectedResponse",kind:"function"})
MERGE (self)-[:DEFINES]->(get)
MERGE (self)-[:DEFINES]->(post)
MERGE (self)-[:DEFINES]->(response)
MERGE (get)-[:CALLS]->(response)
MERGE (post)-[:CALLS]->(response)
@endcypher
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_CONNECTED = {
  status: "not_connected",
  error: {
    code: "GEMARC_NOT_CONNECTED",
    message: "GemArc is unavailable until Star authorization is connected.",
  },
  local: { status: "not_connected" },
  remote: { status: "not_connected" },
} as const;

function notConnectedResponse(): Response {
  return Response.json(NOT_CONNECTED, {
    status: 503,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(): Promise<Response> {
  return notConnectedResponse();
}

export async function POST(_request: Request): Promise<Response> {
  return notConnectedResponse();
}
