import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { clearSession, setSessionToken } from "@/lib/auth";
import { HarnessBudgetBreaker } from "@/lib/agent/budgetBreaker";
import { buildShadowGitRollbackPlan } from "@/lib/agent/shadowRollbackBridge";
import { createShadowCheckpoint } from "@/lib/agent/approvalCheckpoint";
import {
  executeGoldenReplay,
  useGoldenBenchmarkStore,
} from "@/lib/agent/goldenBenchmark";
import { GET as presenceGet, POST as presencePost } from "@/app/api/presence/route";
import { POST as leasesPost } from "@/app/api/concurrency/leases/route";
import { proxy } from "@/proxy";

function makeSignedHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const crypto = require("node:crypto") as typeof import("node:crypto");
  const b64u = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const body = b64u(payload);
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${body}.${sig}`;
}

describe("P0/P1 Platform Upgrades: Budget Breaker, Shadow Rollback, Golden Replay, Live Presence", () => {
  const secret = "star-p0p1-unit-test-secret-0123456789";

  beforeEach(() => {
    process.env.STAR_SESSION_SECRET = secret;
    clearSession();
    window.localStorage.clear();
  });

  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it("enforces real-token budget ceilings and error escalation in HarnessBudgetBreaker", () => {
    const breaker = new HarnessBudgetBreaker({
      maxSteps: 10,
      maxTokens: 10_000,
      maxConsecutiveErrors: 2,
      downgradeAtRatio: 0.75,
    });
    expect(breaker.recordStep({ tokens: 4_000, ok: true }).action).toBe("continue");
    expect(breaker.recordStep({ tokens: 4_000, ok: true }).action).toBe("downgrade_model");
    expect(breaker.recordStep({ tokens: 0, ok: false }).action).toBe("downgrade_model");
    expect(breaker.recordStep({ tokens: 0, ok: false }).action).toBe("escalate_hitl");
    const halted = breaker.recordStep({ tokens: 3_000, ok: true });
    expect(halted.action).toBe("halt");
    expect(breaker.isHalted()).toBe(true);
  });

  it("builds safe Shadow Git rollback plans and rejects path traversal or flag injection", () => {
    const safeCp = createShadowCheckpoint({
      checkpointId: "cp-safe-1",
      tenantId: "ten-1",
      sessionId: "sess-1",
      worktreePath: "worktrees/feat-a2a",
      gitRef: "main",
      label: "Before refactor",
    });
    const safePlan = buildShadowGitRollbackPlan(safeCp);
    expect(safePlan.safe).toBe(true);
    expect(safePlan.snapshotArgv).toEqual([
      "git",
      "-C",
      "worktrees/feat-a2a",
      "stash",
      "push",
      "-u",
      "-m",
      "star-shadow-cp-safe-1",
    ]);
    expect(safePlan.restoreArgv).toEqual([
      "git",
      "-C",
      "worktrees/feat-a2a",
      "reset",
      "--hard",
      "main",
    ]);

    const unsafeCp = createShadowCheckpoint({
      checkpointId: "cp-bad-1",
      tenantId: "ten-1",
      sessionId: "sess-1",
      worktreePath: "/etc/passwd",
      gitRef: "main",
      label: "Malicious absolute path",
    });
    const unsafePlan = buildShadowGitRollbackPlan(unsafeCp);
    expect(unsafePlan.safe).toBe(false);
    expect(unsafePlan.reason).toBe("UNSAFE_WORKTREE_PATH");

    const badRefCp = createShadowCheckpoint({
      checkpointId: "cp-bad-ref",
      tenantId: "ten-1",
      sessionId: "sess-1",
      worktreePath: "worktrees/feat-a2a",
      gitRef: ".",
      label: "Degenerate git ref",
    });
    expect(buildShadowGitRollbackPlan(badRefCp).safe).toBe(false);
  });

  it("runs deterministic Golden Benchmark replay and isolates custom cases per tenant", () => {
    const expSec = Math.floor(Date.now() / 1000) + 3600;
    setSessionToken(
      makeSignedHs256Jwt({ user_id: "alice", tenant_id: "ten-a", exp: expSec }, secret),
    );
    const summary = executeGoldenReplay(useGoldenBenchmarkStore.getState().cases);
    expect(summary.total).toBeGreaterThanOrEqual(3);
    expect(summary.passed).toBe(summary.total);
    expect(summary.passRatePct).toBe(100);

    useGoldenBenchmarkStore.getState().addCase({
      name: "Alice Custom Benchmark",
      stage: "planning",
      skillId: "office_writer",
      prompt: "Alpha custom prompt",
      expectedKeywords: ["Alpha"],
      baselineTokens: 500,
    });
    expect(useGoldenBenchmarkStore.getState().cases.some((c) => c.name === "Alice Custom Benchmark")).toBe(true);

    // Switch tenant -> Alice's custom golden benchmark is wiped from Bob's view
    setSessionToken(
      makeSignedHs256Jwt({ user_id: "bob", tenant_id: "ten-b", exp: expSec }, secret),
    );
    expect(useGoldenBenchmarkStore.getState().cases.some((c) => c.name === "Alice Custom Benchmark")).toBe(false);
  });

  it("enforces strict tenant isolation on /api/presence heartbeats", async () => {
    const expSec = Math.floor(Date.now() / 1000) + 3600;
    const tokenA = makeSignedHs256Jwt({ sub: "alice", tenant_id: "ten-alpha", exp: expSec }, secret);
    const tokenB = makeSignedHs256Jwt({ sub: "bob", tenant_id: "ten-beta", exp: expSec }, secret);

    const postRes = await presencePost(
      new NextRequest("http://localhost/api/presence", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          surface: "canvas",
          resourceId: "canvas-shared-id",
          status: "editing",
          actorLabel: "Alice",
        }),
      }),
    );
    expect(postRes.status).toBe(200);

    // Tenant A sees Alice
    const getA = await presenceGet(
      new NextRequest("http://localhost/api/presence?surface=canvas&resourceId=canvas-shared-id", {
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
    );
    const bodyA = (await getA.json()) as { entries: Array<{ actorId: string }> };
    expect(bodyA.entries.some((e) => e.actorId === "alice")).toBe(true);

    // Tenant B must NOT see Tenant A's presence even for identical resourceId
    const getB = await presenceGet(
      new NextRequest("http://localhost/api/presence?surface=canvas&resourceId=canvas-shared-id", {
        headers: { Authorization: `Bearer ${tokenB}` },
      }),
    );
    const bodyB = (await getB.json()) as { entries: Array<{ actorId: string }> };
    expect(bodyB.entries.some((e) => e.actorId === "alice")).toBe(false);
  });

  it("enforces exclusive lease 409 conflict and stale version 409 on /api/concurrency/leases", async () => {
    const expSec = Math.floor(Date.now() / 1000) + 3600;
    const tokenA = makeSignedHs256Jwt({ sub: "alice", tenant_id: "ten-lock", exp: expSec }, secret);
    const tokenB = makeSignedHs256Jwt({ sub: "bob", tenant_id: "ten-lock", exp: expSec }, secret);
    const resourceId = `card-${Date.now().toString(36)}`;

    const acqA = await leasesPost(
      new NextRequest("http://localhost/api/concurrency/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ action: "acquire", resourceType: "work_item", resourceId }),
      }),
    );
    expect(acqA.status).toBe(200);

    const acqB = await leasesPost(
      new NextRequest("http://localhost/api/concurrency/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ action: "acquire", resourceType: "work_item", resourceId }),
      }),
    );
    expect(acqB.status).toBe(409);

    const commitA = await leasesPost(
      new NextRequest("http://localhost/api/concurrency/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ action: "commit", resourceType: "work_item", resourceId, expectedVersion: 1 }),
      }),
    );
    expect(commitA.status).toBe(200);

    await leasesPost(
      new NextRequest("http://localhost/api/concurrency/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ action: "release", resourceType: "work_item", resourceId }),
      }),
    );

    const staleB = await leasesPost(
      new NextRequest("http://localhost/api/concurrency/leases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ action: "commit", resourceType: "work_item", resourceId, expectedVersion: 1 }),
      }),
    );
    expect(staleB.status).toBe(409);
  });

  it("verifies RS256 JWT signatures with escaped PEM newlines and enforces STAR_STRICT_EDGE_AUTH=1 in proxy", async () => {
    const crypto = require("node:crypto") as typeof import("node:crypto");
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const prevPem = process.env.JWT_PUBLIC_KEY_PEM;
    const prevStrict = process.env.STAR_STRICT_EDGE_AUTH;
    try {
      // Simulate single-line Vercel env var with literal \n escapes
      process.env.JWT_PUBLIC_KEY_PEM = publicKey.replace(/\n/g, "\\n");
      process.env.STAR_STRICT_EDGE_AUTH = "1";

      const b64u = (obj: unknown) =>
        Buffer.from(JSON.stringify(obj))
          .toString("base64")
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");
      const header = b64u({ alg: "RS256", typ: "JWT" });
      const payload = b64u({
        sub: "rsa-user",
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      const sig = crypto
        .sign("RSA-SHA256", Buffer.from(`${header}.${payload}`), privateKey)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
      const validJwt = `${header}.${payload}.${sig}`;

      // Valid RS256 star_session passes
      const okReq = new NextRequest("http://localhost/kanban", {
        headers: { cookie: `star_session=${validJwt}` },
      });
      const okRes = await proxy(okReq);
      expect(okRes.status).toBe(200);

      // Tampered RS256 signature is redirected to /login
      const badReq = new NextRequest("http://localhost/kanban", {
        headers: { cookie: `star_session=${header}.${payload}.invalidSig` },
      });
      const badRes = await proxy(badReq);
      expect(badRes.status).toBe(307);

      // In STAR_STRICT_EDGE_AUTH=1, client-writable star_auth_exp alone is rejected
      const expOnlyReq = new NextRequest("http://localhost/kanban", {
        headers: { cookie: `star_auth_exp=${Date.now() + 86_400_000}` },
      });
      const expOnlyRes = await proxy(expOnlyReq);
      expect(expOnlyRes.status).toBe(307);
    } finally {
      if (prevPem === undefined) delete process.env.JWT_PUBLIC_KEY_PEM;
      else process.env.JWT_PUBLIC_KEY_PEM = prevPem;
      if (prevStrict === undefined) delete process.env.STAR_STRICT_EDGE_AUTH;
      else process.env.STAR_STRICT_EDGE_AUTH = prevStrict;
    }
  });
});
