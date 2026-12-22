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

  it("validates inline manifest and remote manifestUrl in hot-update-check", async () => {
    delete process.env.VERCEL_ENV;
    const validSha = "ABCDEF0123456789".repeat(4);
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/runtime/ecs/status")) {
        return new Response(JSON.stringify({ data: { agent_count: 1 } }), { status: 200 });
      }
      if (url.includes("/api/v1/runtime/hot-update")) {
        return new Response(JSON.stringify({ data: { state: { kind: "idle" } } }), { status: 200 });
      }
      if (url === "https://releases.example.com/star/manifest.json") {
        return new Response(
          JSON.stringify({
            version: "v0.3.0-rc1",
            target: "windows-x86_64",
            artifact_name: "star-local-server-v0.3.0-rc1-windows-x86_64.zip",
            sha256: validSha,
          }),
          { status: 200 },
        );
      }
      if (url === "https://unreachable.example.com/manifest.json") {
        throw new Error("ECONNREFUSED");
      }
      if (url === "https://redirect.example.com/manifest.json") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://127.0.0.1/internal.json" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    try {
      // 1. Valid inline manifest
      const inlineValidReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
        method: "POST",
        body: JSON.stringify({
          action: "hot-update-check",
          manifest: {
            version: "0.2.0",
            sha256: validSha,
            artifactUrl: "https://cdn.example.com/star-0.2.0.zip",
          },
        }),
        headers: { "Content-Type": "application/json" },
      });
      const inlineValidRes = await POST(inlineValidReq);
      expect(inlineValidRes.status).toBe(200);
      const inlineValidBody = await inlineValidRes.json();
      expect(inlineValidBody.ok).toBe(true);
      expect(inlineValidBody.activeTasks).toBe(1);
      expect(inlineValidBody.hotUpdate).toEqual({ state: { kind: "idle" } });
      expect(inlineValidBody.snapshot).toBeDefined();
      expect(inlineValidBody.manifestCheck).toEqual({
        valid: true,
        version: "0.2.0",
        sha256: validSha.toLowerCase(),
        artifactUrl: "https://cdn.example.com/star-0.2.0.zip",
      });

      // 2. Invalid inline manifest (bad sha256, non-https URL, malformed version)
      for (const badManifest of [
        { version: "not-semver", sha256: validSha, artifactUrl: "https://cdn.example.com/a.zip" },
        { version: "0.2.0", sha256: "short", artifactUrl: "https://cdn.example.com/a.zip" },
        { version: "0.2.0", sha256: validSha, artifactUrl: "http://cdn.example.com/a.zip" },
      ]) {
        const badInlineReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
          method: "POST",
          body: JSON.stringify({ action: "hot-update-check", manifest: badManifest }),
          headers: { "Content-Type": "application/json" },
        });
        const badInlineRes = await POST(badInlineReq);
        expect(badInlineRes.status).toBe(200);
        const badInlineBody = await badInlineRes.json();
        expect(badInlineBody.manifestCheck.valid).toBe(false);
        expect(typeof badInlineBody.manifestCheck.error).toBe("string");
      }

      // 3. Valid remote manifestUrl (deriving artifactUrl from artifact_name)
      const remoteValidReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
        method: "POST",
        body: JSON.stringify({
          action: "hot-update-check",
          manifestUrl: "https://releases.example.com/star/manifest.json",
        }),
        headers: { "Content-Type": "application/json" },
      });
      const remoteValidRes = await POST(remoteValidReq);
      expect(remoteValidRes.status).toBe(200);
      const remoteValidBody = await remoteValidRes.json();
      expect(remoteValidBody.manifestCheck).toEqual({
        valid: true,
        version: "v0.3.0-rc1",
        sha256: validSha.toLowerCase(),
        artifactUrl: "https://releases.example.com/star/star-local-server-v0.3.0-rc1-windows-x86_64.zip",
      });

      // 4. Unreachable remote manifestUrl fails gracefully alongside snapshot
      const unreachableReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
        method: "POST",
        body: JSON.stringify({
          action: "hot-update-check",
          manifestUrl: "https://unreachable.example.com/manifest.json",
        }),
        headers: { "Content-Type": "application/json" },
      });
      const unreachableRes = await POST(unreachableReq);
      expect(unreachableRes.status).toBe(200);
      const unreachableBody = await unreachableRes.json();
      expect(unreachableBody.ok).toBe(true);
      expect(unreachableBody.snapshot).toBeDefined();
      expect(unreachableBody.manifestCheck.valid).toBe(false);
      expect(unreachableBody.manifestCheck.error).toContain("ECONNREFUSED");

      // 4b. Redirect to loopback IP is blocked fail-closed without throwing
      const redirectReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
        method: "POST",
        body: JSON.stringify({
          action: "hot-update-check",
          manifestUrl: "https://redirect.example.com/manifest.json",
        }),
        headers: { "Content-Type": "application/json" },
      });
      const redirectRes = await POST(redirectReq);
      expect(redirectRes.status).toBe(200);
      const redirectBody = await redirectRes.json();
      expect(redirectBody.manifestCheck.valid).toBe(false);
      expect(redirectBody.manifestCheck.error).toContain("禁止");

      // 5. Rejects non-HTTPS, loopback/private IP, and whitespace/control chars in manifestUrl
      for (const badUrl of [
        "http://releases.example.com/manifest.json",
        "https://127.0.0.1/manifest.json",
        "https://localhost/manifest.json",
        "https://10.0.0.5/manifest.json",
        "https://172.16.0.1/manifest.json",
        "https://192.168.1.1/manifest.json",
        "https://169.254.169.254/latest/meta-data",
        "https://[::1]/manifest.json",
        "https://releases.example.com/manifest.json\nX-Injected: 1",
        "https://releases.example.com/manifest with space.json",
      ]) {
        const unsafeReq = new NextRequest("http://localhost:3000/api/local-backend-admin", {
          method: "POST",
          body: JSON.stringify({ action: "hot-update-check", manifestUrl: badUrl }),
          headers: { "Content-Type": "application/json" },
        });
        const unsafeRes = await POST(unsafeReq);
        expect(unsafeRes.status).toBe(400);
        const unsafeBody = await unsafeRes.json();
        expect(unsafeBody.error).toBe("INVALID_MANIFEST_URL");
        expect(unsafeBody.manifestCheck.valid).toBe(false);
      }
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
