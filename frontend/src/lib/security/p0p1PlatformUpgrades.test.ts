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
      "create",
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
      worktreePath: "../../etc/passwd",
      gitRef: "main",
      label: "Malicious traversal",
    });
    const unsafePlan = buildShadowGitRollbackPlan(unsafeCp);
    expect(unsafePlan.safe).toBe(false);
    expect(unsafePlan.reason).toBe("UNSAFE_WORKTREE_PATH");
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
});
