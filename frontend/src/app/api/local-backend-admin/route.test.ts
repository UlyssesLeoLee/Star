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
});
