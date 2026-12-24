import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

class FakeChildProcess extends EventEmitter {
  pid = 42424;
  exitCode: number | null = null;
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  kill = vi.fn(() => {
    this.exitCode = 0;
    this.emit("exit", 0);
    return true;
  });
}

const spawnMock = vi.fn();

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return {
    ...actual,
    spawn: (...args: unknown[]) => spawnMock(...args),
  };
});

import { GET, POST, maskDatabaseUrl } from "../route";

describe("local-backend-admin route comprehensive coverage", () => {
  const tempDirs: string[] = [];

  function makeInstallRoot(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "star-local-admin-"));
    tempDirs.push(dir);
    return dir;
  }

  function makeReq(method: "GET" | "POST", body?: unknown, headers: Record<string, string> = {}) {
    return new NextRequest("http://localhost:3000/api/local-backend-admin", {
      method,
      headers: {
        host: "localhost:3000",
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  beforeEach(() => {
    spawnMock.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 503 })),
    );
  });

  afterEach(async () => {
    await POST(makeReq("POST", { action: "stop" })).catch(() => undefined);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("masks database URLs and blocks non-local requests or unsupported content types", async () => {
    expect(maskDatabaseUrl("")).toEqual({
      masked: null,
      host: null,
      port: null,
      dbName: null,
    });
    expect(maskDatabaseUrl("postgres://user:pass@localhost:5432/stardb")).toMatchObject({
      host: "localhost",
      port: 5432,
      dbName: "stardb",
    });
    expect(maskDatabaseUrl("postgres://user@localhost/")).toEqual({
      masked: "postgres://***@localhost:5432/",
      host: "localhost",
      port: 5432,
      dbName: null,
    });
    expect(maskDatabaseUrl("postgres:///db")).toMatchObject({
      host: null,
      port: 5432,
      dbName: "db",
    });
    expect(maskDatabaseUrl("postgres://bad host")).toEqual({
      masked: "invalid-url",
      host: null,
      port: null,
      dbName: null,
    });

    const remoteHostGet = await GET(makeReq("GET", undefined, { host: "evil.example.com" }));
    expect(remoteHostGet.status).toBe(403);
    expect((await remoteHostGet.json()).error).toBe("LOCAL_ONLY");

    const remoteOriginPost = await POST(
      makeReq("POST", { action: "stop" }, { origin: "https://evil.example.com" }),
    );
    expect(remoteOriginPost.status).toBe(403);

    const badCt = await POST(
      new NextRequest("http://localhost:3000/api/local-backend-admin", {
        method: "POST",
        headers: { host: "localhost:3000", "Content-Type": "text/plain" },
        body: "{}",
      }),
    );
    expect(badCt.status).toBe(415);

    const missingAction = await POST(makeReq("POST", {}));
    expect(missingAction.status).toBe(400);
    expect((await missingAction.json()).error).toBe("INVALID_ACTION");

    const unknownAction = await POST(makeReq("POST", { action: "unknown-op" }));
    expect(unknownAction.status).toBe(400);
    expect((await unknownAction.json()).error).toBe("UNKNOWN_ACTION");
  });

  it("validates and updates .env.local config while removing duplicate keys", async () => {
    const root = makeInstallRoot();
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", root);
    const envLocalPath = path.join(root, ".env.local");
    fs.writeFileSync(
      envLocalPath,
      [
        "# existing comment",
        "DATABASE_URL=postgres://old",
        "DATABASE_URL=postgres://dup",
        "OTHER_KEY=keep",
      ].join("\n"),
      "utf8",
    );

    expect(
      (await POST(makeReq("POST", { action: "update-config", databaseUrl: "mysql://bad" }))).status,
    ).toBe(400);
    expect(
      (await POST(makeReq("POST", { action: "update-config", googleClientId: "bad\nid" }))).status,
    ).toBe(400);
    expect(
      (await POST(makeReq("POST", { action: "update-config", bindAddr: "0.0.0.0:8081" }))).status,
    ).toBe(400);
    expect((await POST(makeReq("POST", { action: "update-config" }))).status).toBe(400);

    const okRes = await POST(
      makeReq("POST", {
        action: "update-config",
        databaseUrl: "postgresql://u:p@127.0.0.1:5432/star",
        googleClientId: "cid-123.apps.googleusercontent.com",
        bindAddr: "127.0.0.1:8099",
      }),
    );
    expect(okRes.status).toBe(200);
    const written = fs.readFileSync(envLocalPath, "utf8");
    expect(written).toContain("OTHER_KEY=keep");
    expect(written.match(/^DATABASE_URL=/gm)?.length).toBe(1);
    expect(written).toContain("GOOGLE_CLIENT_ID=cid-123.apps.googleusercontent.com");
    expect(written).toContain("STAR_API_REST_BIND_ADDR=127.0.0.1:8099");
  });

  it("manages start, restart deferral, forced restart, and stop with mocked child process", async () => {
    const root = makeInstallRoot();
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", root);

    const missingStart = await POST(makeReq("POST", { action: "start" }));
    expect(missingStart.status).toBe(500);

    const launcher = path.join(root, "start-local-backend.ps1");
    fs.writeFileSync(launcher, "Write-Output 'ok'\n", "utf8");

    const child1 = new FakeChildProcess();
    const child2 = new FakeChildProcess();
    spawnMock.mockReturnValueOnce(child1).mockReturnValueOnce(child2);

    const started = await POST(makeReq("POST", { action: "start" }));
    expect(started.status).toBe(200);
    child1.stdout.emit("data", Buffer.from("booting line\n"));
    child1.stderr.emit("data", Buffer.from("warn line\n"));

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input) => {
        const url = String(input);
        if (url.includes("/api/v1/runtime/hot-update")) {
          return new Response(JSON.stringify({ ok: true, state: null }), { status: 200 });
        }
        if (url.includes("/api/v1/runtime/ecs/status")) {
          return new Response(JSON.stringify({ data: { agent_count: 2 } }), { status: 200 });
        }
        return new Response("{}", { status: 200 });
      }),
    );

    const deferredRestart = await POST(makeReq("POST", { action: "restart", force: false }));
    expect(deferredRestart.status).toBe(409);
    expect((await deferredRestart.json()).error).toBe("UPDATE_DEFERRED_ACTIVE_TASKS");

    const forcedRestart = await POST(makeReq("POST", { action: "restart", force: true }));
    expect(forcedRestart.status).toBe(200);
    expect(spawnMock).toHaveBeenCalledTimes(2);

    const stopped = await POST(makeReq("POST", { action: "stop" }));
    expect(stopped.status).toBe(200);
  });

  it("handles hot-update-check redirects/validation, hot-update-stage, and hot-update-apply swap/rollback", async () => {
    const root = makeInstallRoot();
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", root);

    expect(
      (await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: "http://127.0.0.1/m.json" })))
        .status,
    ).toBe(400);

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 302 }))
      .mockResolvedValue(new Response(JSON.stringify({ ok: false }), { status: 503 }));
    const noLocRes = await (
      await POST(
        makeReq("POST", { action: "hot-update-check", manifestUrl: "https://updates.example.com/m.json" }),
      )
    ).json();
    expect(noLocRes.manifestCheck.valid).toBe(false);
    expect(noLocRes.manifestCheck.error).toContain("Location");

    const goodSha = "a".repeat(64);
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://updates.example.com/m1.json") {
        return new Response("", {
          status: 302,
          headers: { location: "https://cdn.example.com/m2.json" },
        });
      }
      if (url === "https://cdn.example.com/m2.json") {
        return new Response(
          JSON.stringify({
            version: "2.1.0",
            sha256: goodSha,
            artifactUrl: "https://cdn.example.com/star.exe",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/v1/runtime/hot-update/stage")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/v1/runtime/hot-update")) {
        return new Response(
          JSON.stringify({ ok: true, state: { sha256: goodSha } }),
          { status: 200 },
        );
      }
      if (url.includes("/api/v1/runtime/ecs/status")) {
        return new Response(JSON.stringify({ data: { agent_count: 0 } }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const validCheck = await (
      await POST(
        makeReq("POST", { action: "hot-update-check", manifestUrl: "https://updates.example.com/m1.json" }),
      )
    ).json();
    expect(validCheck.manifestCheck).toMatchObject({ valid: true, version: "2.1.0", sha256: goodSha });

    expect((await POST(makeReq("POST", { action: "hot-update-stage", version: "" }))).status).toBe(400);
    const stageOk = await POST(
      makeReq("POST", { action: "hot-update-stage", version: "2.1.0", sha256: goodSha }),
    );
    expect(stageOk.status).toBe(200);

    expect(
      (
        await POST(
          makeReq("POST", { action: "hot-update-apply", stagedPath: "../../evil.exe" }),
        )
      ).status,
    ).toBe(400);

    const stagingDir = path.join(root, ".star-update-staging");
    fs.mkdirSync(stagingDir, { recursive: true });
    const liveBin = path.join(root, "star-api-rest.exe");
    const stagedBin = path.join(stagingDir, "star-2.1.0.exe");
    fs.writeFileSync(liveBin, "old-binary");
    fs.writeFileSync(stagedBin, "new-binary");

    const mismatchRes = await POST(
      makeReq("POST", {
        action: "hot-update-apply",
        stagedPath: ".star-update-staging/star-2.1.0.exe",
      }),
    );
    expect(mismatchRes.status).toBe(400);
    expect((await mismatchRes.json()).error).toBe("SHA256_MISMATCH");

    const exactSha = crypto.createHash("sha256").update(Buffer.from("new-binary")).digest("hex");
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/runtime/hot-update")) {
        return new Response(JSON.stringify({ ok: true, state: { sha256: exactSha } }), { status: 200 });
      }
      if (url.includes("/api/v1/runtime/ecs/status")) {
        return new Response(JSON.stringify({ data: { agent_count: 0 } }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    const child = new FakeChildProcess();
    spawnMock.mockReturnValueOnce(child);

    const applyOk = await POST(
      makeReq("POST", {
        action: "hot-update-apply",
        stagedPath: ".star-update-staging/star-2.1.0.exe",
      }),
    );
    expect(applyOk.status).toBe(200);
    expect(fs.readFileSync(liveBin, "utf8")).toBe("new-binary");
    expect(fs.readFileSync(`${liveBin}.bak`, "utf8")).toBe("old-binary");
  });

  it("covers private IPv4/IPv6 manifest SSRF blocks, inline manifest checks, redirect loops, apply deferral, and rollback", async () => {
    const root = makeInstallRoot();
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", root);

    // Block all private/loopback IPv4 & IPv6 manifest URLs
    for (const badUrl of [
      "https://10.0.0.1/m.json",
      "https://172.16.10.1/m.json",
      "https://192.168.1.5/m.json",
      "https://169.254.169.254/m.json",
      "https://100.64.0.1/m.json",
      "https://224.0.0.1/m.json",
      "https://0.0.0.1/m.json",
      "https://[::]/m.json",
      "https://[::ffff:127.0.0.1]/m.json",
      "https://[::ffff:7f00:1]/m.json",
      "https://[fc00::1]/m.json",
      "https://[fe80::1]/m.json",
      "https://[ff02::1]/m.json",
      "https://[::1]/m.json",
      "https://svc.internal/m.json",
    ]) {
      const r = await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: badUrl }));
      expect(r.status, badUrl).toBe(400);
    }

    // Inline manifest checks (non-object, bad version, bad sha256, bad artifactUrl, valid)
    const sha = "b".repeat(64);
    for (const manifest of [
      "not-object",
      { version: "bad", sha256: sha, artifactUrl: "https://cdn.example.com/a.exe" },
      { version: "1.2.3", sha256: "short", artifactUrl: "https://cdn.example.com/a.exe" },
      { version: "1.2.3", sha256: sha, artifactUrl: "http://127.0.0.1/a.exe" },
    ]) {
      const r = await (await POST(makeReq("POST", { action: "hot-update-check", manifest }))).json();
      expect(r.manifestCheck.valid).toBe(false);
    }
    const inlineOk = await (
      await POST(
        makeReq("POST", {
          action: "hot-update-check",
          manifest: { version: "1.2.3", sha256: sha, artifactUrl: "https://cdn.example.com/a.exe" },
        }),
      )
    ).json();
    expect(inlineOk.manifestCheck.valid).toBe(true);

    // Fetch manifest error paths: HTTP 500, non-JSON body, invalid redirect location, 4-hop redirect loop, network throw
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const runUrlCheck = async () =>
      (await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: "https://updates.example.com/m.json" }))).json();

    fetchMock.mockResolvedValueOnce(new Response("err", { status: 500 })).mockResolvedValue(new Response("{}", { status: 503 }));
    expect((await runUrlCheck()).manifestCheck.error).toContain("HTTP 500");

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(new Response("not-json", { status: 200 })).mockResolvedValue(new Response("{}", { status: 503 }));
    expect((await runUrlCheck()).manifestCheck.error).toContain("JSON");

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { location: "https://127.0.0.1/evil.json" } }))
      .mockResolvedValue(new Response("{}", { status: 503 }));
    expect((await runUrlCheck()).manifestCheck.valid).toBe(false);

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { location: "https://updates.example.com/hop1" } }))
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { location: "https://updates.example.com/hop2" } }))
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { location: "https://updates.example.com/hop3" } }))
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { location: "https://updates.example.com/hop4" } }))
      .mockResolvedValue(new Response("{}", { status: 503 }));
    expect((await runUrlCheck()).manifestCheck.error).toContain("重定向");

    fetchMock.mockReset();
    fetchMock.mockRejectedValueOnce(new Error("dns fail")).mockResolvedValue(new Response("{}", { status: 503 }));
    expect((await runUrlCheck()).manifestCheck.error).toContain("dns fail");

    // Start managed backend then test hot-update-apply:
    // 1) RUNTIME_PROBE_UNAVAILABLE (503) when running & probe fails
    const liveBin = path.join(root, process.platform === "win32" ? "star-api-rest.exe" : "star-api-rest");
    const stagingDir = path.join(root, ".star-update-staging");
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(liveBin, "v1-bin");
    const stagedBin = path.join(stagingDir, "star-2.0.0.exe");
    fs.writeFileSync(stagedBin, "v2-bin");

    const runningChild = new FakeChildProcess();
    spawnMock.mockReturnValueOnce(runningChild);
    expect((await POST(makeReq("POST", { action: "start" }))).status).toBe(200);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response("down", { status: 503 }));
    const probeDownRes = await POST(
      makeReq("POST", { action: "hot-update-apply", stagedPath: ".star-update-staging/star-2.0.0.exe" }),
    );
    expect(probeDownRes.status).toBe(503);
    expect((await probeDownRes.json()).error).toBe("RUNTIME_PROBE_UNAVAILABLE");

    // 2) UPDATE_DEFERRED_ACTIVE_TASKS (409) when activeTasks > 0
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/runtime/ecs/status")) {
        return new Response(JSON.stringify({ data: { agent_count: 1 } }), { status: 200 });
      }
      if (url.includes("/api/v1/runtime/hot-update")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    const deferredApply = await POST(
      makeReq("POST", { action: "hot-update-apply", stagedPath: ".star-update-staging/star-2.0.0.exe" }),
    );
    expect(deferredApply.status).toBe(409);

    // 3) Force apply where new binary immediately exits(1) -> triggers rollback from .bak
    const failingChild = new FakeChildProcess();
    const rollbackChild = new FakeChildProcess();
    spawnMock
      .mockImplementationOnce(() => {
        setTimeout(() => {
          failingChild.exitCode = 1;
          failingChild.emit("exit", 1);
        }, 15);
        return failingChild;
      })
      .mockReturnValueOnce(rollbackChild);

    const rollbackRes = await POST(
      makeReq("POST", {
        action: "hot-update-apply",
        force: true,
        stagedPath: ".star-update-staging/star-2.0.0.exe",
      }),
    );
    expect(rollbackRes.status).toBe(500);
    expect((await rollbackRes.json()).rolledBack).toBe(true);
    expect(fs.readFileSync(liveBin, "utf8")).toBe("v1-bin");

    // Cover .env fallback, parseDotEnvFile quotes/comments/bad-lines, unreachable TCP probe, and GET snapshot
    fs.writeFileSync(
      path.join(root, ".env"),
      [
        "# comment line",
        "MALFORMED_LINE",
        'DATABASE_URL="postgres://u:p@127.0.0.1:59997/stardb"',
        "GOOGLE_CLIENT_ID='gid-quoted'",
        "STAR_API_REST_BIND_ADDR=127.0.0.1:8088",
      ].join("\n"),
      "utf8",
    );
    const snapGet = await GET(makeReq("GET"));
    expect(snapGet.status).toBe(200);

    // Cover manifest validation edge branches: empty check, array, bad artifact_url/artifact_name, validateManifestUrl bad inputs, bad redirect URL
    expect((await POST(makeReq("POST", { action: "hot-update-check" }))).status).toBe(200);
    for (const manifest of [
      [],
      { version: "1.0.0", sha256: sha, artifactUrl: 123 },
      { version: "1.0.0", sha256: sha, artifact_url: "https://cdn.example.com/ok.exe" },
      { version: "1.0.0", sha256: sha, artifactUrl: "https://user:pass@cdn.example.com/a.exe" },
      { version: "1.0.0", sha256: sha, artifactUrl: "https://cdn.example.com/bad url" },
      { version: "1.0.0", sha256: sha, artifactUrl: "ftp://cdn.example.com/a.exe" },
      { version: "1.0.0", sha256: sha, artifact_name: "star-release.exe" },
    ]) {
      await POST(makeReq("POST", { action: "hot-update-check", manifest }));
    }
    for (const badUrl of [
      123,
      "https://bad url/m.json",
      "http://cdn.example.com/m.json",
      "https://cdn.example.com/../m.json",
      "https://not a host/m.json",
      "https://user:pass@cdn.example.com/m.json",
    ]) {
      const r = await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: badUrl }));
      expect(r.status).toBe(400);
    }

    // artifact_name resolution against manifestUrl base & invalid URL redirect Location & stage network throw
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: "3.0.0", sha256: sha, artifact_name: "star-3.0.0.exe" }), { status: 200 }),
      )
      .mockResolvedValue(new Response("{}", { status: 503 }));
    const artNameRes = await (
      await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: "https://cdn.example.com/dir/m.json" }))
    ).json();
    expect(artNameRes.manifestCheck).toMatchObject({
      valid: true,
      artifactUrl: "https://cdn.example.com/dir/star-3.0.0.exe",
    });

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 302, headers: { location: "http://[::" } }))
      .mockResolvedValue(new Response("{}", { status: 503 }));
    const badRedirLoc = await (
      await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: "https://cdn.example.com/m.json" }))
    ).json();
    expect(badRedirLoc.manifestCheck.valid).toBe(false);

    fetchMock.mockRejectedValueOnce(new Error("stage offline"));
    const stageErr = await POST(makeReq("POST", { action: "hot-update-stage", version: "3.0.0", sha256: sha }));
    expect(stageErr.status).toBe(502);

    // hot-update-stage non-ok upstream response & hot-update-apply with activeTasks > 0 and force: true
    fetchMock.mockResolvedValueOnce(new Response("bad", { status: 502 }));
    const stageHttpErr = await POST(makeReq("POST", { action: "hot-update-stage", version: "3.0.0", sha256: sha }));
    expect(stageHttpErr.status).toBe(502);

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/runtime/ecs/status")) {
        return new Response(JSON.stringify({ data: { agent_count: 3 } }), { status: 200 });
      }
      if (url.includes("/api/v1/runtime/hot-update")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    fs.writeFileSync(liveBin, "v3-bin");
    const forceChild = new FakeChildProcess();
    spawnMock.mockReturnValueOnce(forceChild);
    expect(
      (await POST(makeReq("POST", { action: "hot-update-apply", force: true }))).status,
    ).toBe(200);

    // Exceed MAX_LOG_LINES & MAX_AUDIT_ENTRIES (120) cleanly
    for (let i = 0; i < 125; i += 1) {
      await POST(makeReq("POST", { action: "unknown-trim-audit" }));
    }

    // Direct star-api-rest.exe spawn (no start-local-backend.ps1), idempotent start while running, stop when stopped, VERCEL_ENV / invalid Origin
    const binRoot = makeInstallRoot();
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", binRoot);
    fs.writeFileSync(path.join(binRoot, "star-api-rest.exe"), "bin");
    const keysDir = path.join(binRoot, ".star-local", "jwt");
    fs.mkdirSync(keysDir, { recursive: true });
    fs.writeFileSync(path.join(keysDir, "private.pem"), "priv");
    fs.writeFileSync(path.join(keysDir, "public.pem"), "pub");

    // Start live TCP server so probeTcp succeeds & HTTP /api/v1/health returns 200 -> healthy snapshot!
    const tcpServer = net.createServer();
    await new Promise<void>((resolve) => tcpServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = tcpServer.address();
    const listenPort = typeof addr === "object" && addr ? addr.port : 59996;
    try {
      vi.stubEnv("DATABASE_URL", `postgres://u:p@127.0.0.1:${listenPort}/db`);
      vi.stubEnv("GOOGLE_CLIENT_ID", "gid-healthy");
      vi.stubEnv("STAR_API_REST_BIND_ADDR", `0.0.0.0:${listenPort}`);
      fetchMock.mockResolvedValue(new Response("ok-text", { status: 200 }));
      const healthySnap = await (await GET(makeReq("GET"))).json();
      expect(healthySnap.overallStatus).toBe("healthy");

      // Non-Error fetch rejection in probeHttpHealth & invalid bind port fallback
      vi.stubEnv("STAR_API_REST_BIND_ADDR", "localhost:badport");
      fetchMock.mockRejectedValue("plain-http-err");
      expect((await GET(makeReq("GET"))).status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => tcpServer.close(() => resolve()));
    }

    // Stop prior forceChild, then spawn direct binary, call start again (already running), hot-update-apply with no staged file, stop twice
    await POST(makeReq("POST", { action: "stop" }));
    const binChild = new FakeChildProcess();
    spawnMock.mockReturnValueOnce(binChild);
    expect((await POST(makeReq("POST", { action: "start" }))).status).toBe(200);
    const alreadyRunning = await POST(makeReq("POST", { action: "start" }));
    expect(alreadyRunning.status).toBe(200);
    expect((await alreadyRunning.json()).message).toContain("已在运行");

    // hot-update-apply with default stagedPath (non-existent file -> skips swap) & running child stops
    const childRestart = new FakeChildProcess();
    spawnMock.mockReturnValueOnce(childRestart);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: { agent_count: 0 } }), { status: 200 }));
    expect((await POST(makeReq("POST", { action: "hot-update-apply" }))).status).toBe(200);

    // hot-update-apply fails WITHOUT .bak when start fails (binary deleted -> start fails without spawning)
    fs.unlinkSync(path.join(binRoot, "star-api-rest.exe"));
    expect((await POST(makeReq("POST", { action: "hot-update-apply" }))).status).toBe(500);

    // Restore binary so restart actually spawns badRestartChild, then exits(1) quickly -> returns 500
    fs.writeFileSync(path.join(binRoot, "star-api-rest.exe"), "bin");
    const badRestartChild = new FakeChildProcess();
    spawnMock.mockImplementationOnce(() => {
      setTimeout(() => {
        badRestartChild.exitCode = 1;
        badRestartChild.emit("exit", 1);
      }, 15);
      return badRestartChild;
    });
    expect((await POST(makeReq("POST", { action: "restart", force: true }))).status).toBe(500);

    await POST(makeReq("POST", { action: "stop" }));
    const stopIdle = await POST(makeReq("POST", { action: "stop" }));
    expect((await stopIdle.json()).message).toContain("无运行中");

    // Additional isPrivateOrLoopbackHost edge variants (zone ID, localhost., ip6-localhost) & activeTasks + force apply + artifact_name bad path
    for (const u of [
      "https://localhost./m.json",
      "https://sub.localhost/m.json",
      "https://sub.local/m.json",
      "https://ip6-localhost/m.json",
      "https://ip6-loopback/m.json",
      "https://[fe80::1%25eth0]/m.json",
      "https://[::ffff:192.168.1.1]/m.json",
      "https://[fd12::1]/m.json",
      "https://[fc00::1]/m.json",
      "https://[ff05::1]/m.json",
    ]) {
      expect((await POST(makeReq("POST", { action: "hot-update-check", manifestUrl: u }))).status).toBe(400);
    }

    // Spawn child that immediately exits with exitCode=1 on action=start -> returns 500
    const fastFailRoot = makeInstallRoot();
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", fastFailRoot);
    fs.writeFileSync(path.join(fastFailRoot, "star-api-rest.exe"), "bin");
    const exitOneChild = new FakeChildProcess();
    spawnMock.mockImplementationOnce(() => {
      setTimeout(() => {
        exitOneChild.exitCode = 1;
        exitOneChild.emit("exit", 1);
      }, 15);
      return exitOneChild;
    });
    expect((await POST(makeReq("POST", { action: "start" }))).status).toBe(500);

    // Spawn child that exits with exitCode=0 cleanly on start (covers exitCode !== 0 false branch)
    const exitZeroChild = new FakeChildProcess();
    spawnMock.mockImplementationOnce(() => {
      setTimeout(() => {
        exitZeroChild.exitCode = 0;
        exitZeroChild.emit("exit", 0);
      }, 15);
      return exitZeroChild;
    });
    expect((await POST(makeReq("POST", { action: "start" }))).status).toBe(200);
    expect(
      (
        await (
          await POST(
            makeReq("POST", {
              action: "hot-update-check",
              manifest: { version: "1.0.0", sha256: sha, artifact_name: "../evil.exe" },
            }),
          )
        ).json()
      ).manifestCheck.valid,
    ).toBe(false);

    // update-config creates nested missing directory for .env.local automatically
    const freshCfgRoot = path.join(makeInstallRoot(), "nested-root");
    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", freshCfgRoot);
    expect(
      (await POST(makeReq("POST", { action: "update-config", googleClientId: "cid-nested" }))).status,
    ).toBe(200);

    // Missing Content-Type header, missing STAR_LOCAL_INSTALL_ROOT fallback, and force apply with activeTasks > 0
    expect(
      (
        await POST(
          new NextRequest("http://localhost:3000/api/local-backend-admin", {
            method: "POST",
            headers: { host: "localhost:3000" },
            body: "{}",
          }),
        )
      ).status,
    ).toBe(415);

    vi.stubEnv("STAR_LOCAL_INSTALL_ROOT", "");
    expect((await GET(makeReq("GET"))).status).toBe(200);

    // Invalid Origin header & VERCEL_ENV check
    expect((await POST(makeReq("POST", { action: "stop" }, { origin: "not-a-valid-url" }))).status).toBe(403);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await GET(makeReq("GET"))).status).toBe(403);
  });
});
