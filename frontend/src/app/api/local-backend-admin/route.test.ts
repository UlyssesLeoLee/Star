import { describe, it, expect, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST, maskDatabaseUrl } from "./route";

describe("local-backend-admin API route", () => {
  const originalVercelEnv = process.env.VERCEL_ENV;

  afterEach(() => {
    if (originalVercelEnv === undefined) {
      delete process.env.VERCEL_ENV;
    } else {
      process.env.VERCEL_ENV = originalVercelEnv;
    }
  });

  it("masks credentials in DATABASE_URL while preserving host:port and dbName", () => {
    const info = maskDatabaseUrl("postgres://star_user:supersecret@127.0.0.1:5555/star_db");
    expect(info.masked).toBe("postgres://***@127.0.0.1:5555/star_db");
    expect(info.masked).not.toContain("supersecret");
    expect(info.host).toBe("127.0.0.1");
    expect(info.port).toBe(5555);
    expect(info.dbName).toBe("star_db");
  });

  it("blocks access with 403 LOCAL_ONLY when VERCEL_ENV is set", async () => {
    process.env.VERCEL_ENV = "production";
    const res = await GET();
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("LOCAL_ONLY");
  });

  it("rejects invalid actions and non-postgres DATABASE_URL updates with 400", async () => {
    delete process.env.VERCEL_ENV;
    const badActionReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
      method: "POST",
      body: JSON.stringify({ action: "drop-database" }),
      headers: { "Content-Type": "application/json" },
    });
    const badActionRes = await POST(badActionReq);
    expect(badActionRes.status).toBe(400);

    const badDbReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
      method: "POST",
      body: JSON.stringify({ action: "update-config", databaseUrl: "mysql://root:123@127.0.0.1:3306/x" }),
      headers: { "Content-Type": "application/json" },
    });
    const badDbRes = await POST(badDbReq);
    expect(badDbRes.status).toBe(400);
  });

  it("defers hot-update-apply with 409 when runtime reports active tasks", async () => {
    delete process.env.VERCEL_ENV;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/runtime/ecs/status")) {
        return new Response(JSON.stringify({ data: { agent_count: 2 } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { state: { kind: "staged_waiting_idle" } } }), { status: 200 });
    }) as typeof fetch;

    try {
      const req = new NextRequest("http://localhost:3000/api/local-backend-admin", {
        method: "POST",
        body: JSON.stringify({ action: "hot-update-apply", force: false }),
        headers: { "Content-Type": "application/json" },
      });
      const res = await POST(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.deferred).toBe(true);
      expect(body.error).toBe("UPDATE_DEFERRED_ACTIVE_TASKS");
      expect(body.activeTasks).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("rejects CRLF injection in update-config and path traversal in stagedPath", async () => {
    delete process.env.VERCEL_ENV;
    const crlfReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
      method: "POST",
      body: JSON.stringify({
        action: "update-config",
        databaseUrl: "postgres://u:p@127.0.0.1:5432/db\nSTAR_ADMIN=1",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const crlfRes = await POST(crlfReq);
    expect(crlfRes.status).toBe(400);

    const travReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
      method: "POST",
      body: JSON.stringify({
        action: "hot-update-apply",
        stagedPath: "../../evil.exe",
      }),
      headers: { "Content-Type": "application/json" },
    });
    const travRes = await POST(travReq);
    expect(travRes.status).toBe(400);
  });
});
