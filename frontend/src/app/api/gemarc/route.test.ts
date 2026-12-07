/*
@cypher schema=1 source_sha256=cfba846e7dd6741a9a265fdda51989a5172b2817ef7c66aee7306d447e4e58ba
MERGE (self:File {path:"frontend/src/app/api/gemarc/route.test.ts"})
MERGE (get:Symbol {id:"frontend/src/app/api/gemarc/route.ts::GET",kind:"route"})
MERGE (post:Symbol {id:"frontend/src/app/api/gemarc/route.ts::POST",kind:"route"})
MERGE (test:Symbol {id:"frontend/src/app/api/gemarc/route.test.ts::GemArc route fail-closed",kind:"test"})
MERGE (self)-[:DEFINES]->(test)
MERGE (test)-[:TESTS]->(get)
MERGE (test)-[:TESTS]->(post)
@endcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const fetchSpy = vi.fn();
const unavailableBody = {
  status: "not_connected",
  error: {
    code: "GEMARC_NOT_CONNECTED",
    message: "GemArc is unavailable until Star authorization is connected.",
  },
  local: { status: "not_connected" },
  remote: { status: "not_connected" },
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function expectNotConnected(response: Response): Promise<void> {
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body: unknown = await response.json();
  expect(body).toEqual(unavailableBody);
  expect(JSON.stringify(body)).not.toContain("internal.example");
  expect(JSON.stringify(body)).not.toContain("secret-token");
  expect(JSON.stringify(body).length).toBeLessThan(512);
  expect(fetchSpy).not.toHaveBeenCalled();
}

describe("/api/gemarc fail-closed route", () => {
  it("does not probe either upstream for GET", async () => {
    await expectNotConnected(await GET());
  });

  it("does not parse or forward a valid MCP POST", async () => {
    const request = new Request("http://localhost/api/gemarc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "tools/call",
        params: { name: "gemarc_brief", _meta: { token: "secret-token" } },
        endpoint: "https://internal.example/mcp",
      }),
    });
    await expectNotConnected(await POST(request));
  });

  it("does not parse or forward malformed POST bodies", async () => {
    const request = new Request("http://localhost/api/gemarc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ malformed secret-token https://internal.example/mcp",
    });
    await expectNotConnected(await POST(request));
  });
});
