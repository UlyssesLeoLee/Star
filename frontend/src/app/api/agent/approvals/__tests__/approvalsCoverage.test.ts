import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as edgeStateStore from "@/lib/server/edgeStateStore";
import {
  MAX_STORE_ENTRIES,
  _resetApprovalStoreForTests,
  checkpointsById,
  pruneCheckpointsIfNeeded,
  pruneTicketsIfNeeded,
  ticketsById,
} from "../_store";
import { GET as approvalsGet, POST as approvalsPost } from "../route";

const TEST_SECRET = "test-approvals-secret-minimum-32-chars!!";

function makeBearerJwt(actorId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: actorId,
      user_id: actorId,
      roles: ["member"],
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", TEST_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function authReq(url: string, actorId: string, init: RequestInit = {}): NextRequest {
  const merged = new Headers(init.headers);
  merged.set("Authorization", `Bearer ${makeBearerJwt(actorId)}`);
  return new NextRequest(url, { ...init, headers: merged });
}

describe("agent/approvals API & store thorough coverage", () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
    _resetApprovalStoreForTests();
  });

  afterEach(() => {
    _resetApprovalStoreForTests();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("covers request/approve/reject/consume/rollback validation, cross-actor guards, and conflicts", async () => {
    const post = (actorId: string, body: string) =>
      approvalsPost(
        authReq("http://localhost:3000/api/agent/approvals", actorId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );

    expect((await post("u1", "{bad")).status).toBe(400);
    expect((await post("u1", "null")).status).toBe(400);
    expect((await post("u1", JSON.stringify({ action: "unknown" }))).status).toBe(400);
    expect((await post("u1", JSON.stringify({ action: "request", sessionId: "s1" }))).status).toBe(400);

    const badWt = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s1",
        tool: "write_file",
        targetPath: "src/app.ts",
        reason: "test traversal",
        worktreePath: "../outside",
      }),
    );
    expect(badWt.status).toBe(400);

    const badGitRef = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s1",
        tool: "write_file",
        targetPath: "src/app.ts",
        reason: "bad ref",
        gitRef: "-bad-ref",
      }),
    );
    expect(badGitRef.status).toBe(400);

    // Request a second checkpoint + custom ttlMs + gitRef + label so GET sorts multiple checkpoints
    const rSecondCp = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s2",
        tool: "write_file",
        targetPath: "src/second.ts",
        reason: "second cp",
        gitRef: "feat/cov",
        label: "Named checkpoint",
        ttlMs: 60_000,
      }),
    );
    expect(rSecondCp.status).toBe(201);

    // ttlMs: 0 expires immediately before approve/reject/consume
    const rExpire = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s2",
        tool: "write_file",
        targetPath: "src/exp.ts",
        reason: "expiring",
        ttlMs: 0,
      }),
    );
    const tExpireId = (await rExpire.json()).ticket.ticketId as string;
    expect((await post("u1", JSON.stringify({ action: "approve", ticketId: tExpireId }))).status).toBe(409);

    const rExpire2 = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s2",
        tool: "write_file",
        targetPath: "src/exp2.ts",
        reason: "expiring2",
        ttlMs: 0,
      }),
    );
    const tExpire2Id = (await rExpire2.json()).ticket.ticketId as string;
    expect((await post("u1", JSON.stringify({ action: "reject", ticketId: tExpire2Id }))).status).toBe(409);

    // Approved ticket that expires before consume -> 409 and persists expired state (L462)
    const rSoonExpire = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s-exp",
        tool: "write_file",
        targetPath: "src/soon.ts",
        reason: "soon expiring",
        ttlMs: 20,
      }),
    );
    const tSoonId = (await rSoonExpire.json()).ticket.ticketId as string;
    const approvedSoon = await (
      await post("u1", JSON.stringify({ action: "approve", ticketId: tSoonId }))
    ).json();
    await new Promise((r) => setTimeout(r, 35));
    const expiredConsume = await post(
      "u1",
      JSON.stringify({
        action: "consume",
        ticketId: tSoonId,
        oneTimeToken: approvedSoon.oneTimeToken,
        sessionId: "s-exp",
        tool: "write_file",
        targetPath: "src/soon.ts",
      }),
    );
    expect(expiredConsume.status).toBe(409);

    expect((await post("u1", JSON.stringify({ action: "approve" }))).status).toBe(400);
    expect((await post("u1", JSON.stringify({ action: "approve", ticketId: "missing" }))).status).toBe(404);

    expect((await post("u1", JSON.stringify({ action: "reject" }))).status).toBe(400);
    expect((await post("u1", JSON.stringify({ action: "reject", ticketId: "missing" }))).status).toBe(404);

    const rReject = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s1",
        tool: "delete_file",
        targetPath: "tmp/a.txt",
        reason: "cleanup temporary artifact",
      }),
    );
    expect(rReject.status).toBe(201);
    const tReject = (await rReject.json()).ticket.ticketId as string;

    expect((await post("u2", JSON.stringify({ action: "reject", ticketId: tReject }))).status).toBe(403);
    const rejected = await post(
      "u1",
      JSON.stringify({ action: "reject", ticketId: tReject, reason: "Unsafe" }),
    );
    expect(rejected.status).toBe(200);
    expect((await rejected.json()).ticket.status).toBe("rejected");
    expect((await post("u1", JSON.stringify({ action: "reject", ticketId: tReject }))).status).toBe(409);
    expect((await post("u1", JSON.stringify({ action: "approve", ticketId: tReject }))).status).toBe(409);

    const rApprove = await post(
      "u1",
      JSON.stringify({
        action: "request",
        sessionId: "s2",
        tool: "write_file",
        targetPath: "src/file.ts",
        reason: "apply verified edit",
        createCheckpoint: true,
      }),
    );
    expect(rApprove.status).toBe(201);
    const tApprove = (await rApprove.json()).ticket.ticketId as string;

    const approved = await post("u1", JSON.stringify({ action: "approve", ticketId: tApprove }));
    expect(approved.status).toBe(200);
    const token = (await approved.json()).oneTimeToken as string;

    expect((await post("u1", JSON.stringify({ action: "consume", ticketId: tApprove }))).status).toBe(400);
    expect(
      (
        await post(
          "u1",
          JSON.stringify({
            action: "consume",
            ticketId: "missing",
            oneTimeToken: token,
            sessionId: "s2",
            tool: "write_file",
            targetPath: "src/file.ts",
          }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await post(
          "u2",
          JSON.stringify({
            action: "consume",
            ticketId: tApprove,
            oneTimeToken: token,
            sessionId: "s2",
            tool: "write_file",
            targetPath: "src/file.ts",
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post(
          "u1",
          JSON.stringify({
            action: "consume",
            ticketId: tApprove,
            oneTimeToken: token,
            sessionId: "wrong-session",
            tool: "write_file",
            targetPath: "src/file.ts",
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post(
          "u1",
          JSON.stringify({
            action: "consume",
            ticketId: tApprove,
            oneTimeToken: token,
            sessionId: "s2",
            tool: "other_tool",
            targetPath: "src/file.ts",
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post(
          "u1",
          JSON.stringify({
            action: "consume",
            ticketId: tApprove,
            oneTimeToken: token,
            sessionId: "s2",
            tool: "write_file",
            targetPath: "src/other.ts",
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await post(
          "u1",
          JSON.stringify({
            action: "consume",
            ticketId: tApprove,
            oneTimeToken: "wrong-token-value",
            sessionId: "s2",
            tool: "write_file",
            targetPath: "src/file.ts",
          }),
        )
      ).status,
    ).toBe(403);

    const consumed = await post(
      "u1",
      JSON.stringify({
        action: "consume",
        ticketId: tApprove,
        oneTimeToken: token,
        sessionId: "s2",
        tool: "write_file",
        targetPath: "src/file.ts",
      }),
    );
    expect(consumed.status).toBe(200);
    expect((await consumed.json()).consumed).toBe(true);

    const listAfterConsume = await approvalsGet(
      authReq("http://localhost:3000/api/agent/approvals", "u1"),
    );
    expect(listAfterConsume.status).toBe(200);
    const listJson = (await listAfterConsume.json()) as {
      checkpoints: Array<{ checkpointId: string }>;
    };
    expect(listJson.checkpoints.length).toBeGreaterThanOrEqual(1);
    const checkpointId = listJson.checkpoints[0].checkpointId;

    expect(
      (
        await post(
          "u1",
          JSON.stringify({
            action: "consume",
            ticketId: tApprove,
            oneTimeToken: token,
            sessionId: "s2",
            tool: "write_file",
            targetPath: "src/file.ts",
          }),
        )
      ).status,
    ).toBe(409);

    expect((await post("u1", JSON.stringify({ action: "rollback" }))).status).toBe(400);
    expect((await post("u1", JSON.stringify({ action: "rollback", checkpointId: "missing" }))).status).toBe(404);
    expect((await post("u2", JSON.stringify({ action: "rollback", checkpointId }))).status).toBe(403);
    expect((await post("u1", JSON.stringify({ action: "rollback", checkpointId }))).status).toBe(200);
    expect((await post("u1", JSON.stringify({ action: "rollback", checkpointId }))).status).toBe(409);

    const unauthGet = await approvalsGet(new NextRequest("http://localhost:3000/api/agent/approvals"));
    expect(unauthGet.status).toBe(401);
  });

  it("hydrates persisted tickets/checkpoints and expires stale pending tickets on GET", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "star-appr-hyd-"));
    tempDirs.push(tmpDir);
    vi.stubEnv("STAR_EDGE_STATE_DIR", tmpDir);

    const past = Date.now() - 60_000;
    await edgeStateStore.saveCollection("approvals_tickets", [
      {
        ticketId: "t-expired",
        tenantId: "u-hyd",
        sessionId: "s1",
        tool: "write_file",
        targetPath: "a.ts",
        reason: "old",
        riskLevel: "destructive",
        status: "pending",
        createdAtMs: past - 60_000,
        expiresAtMs: past,
        oneTimeToken: null,
      },
    ]);
    await edgeStateStore.saveCollection("approvals_checkpoints", [
      {
        checkpointId: "cp-1",
        ticketId: "t-expired",
        tenantId: "u-hyd",
        sessionId: "s1",
        tool: "write_file",
        targetPath: "a.ts",
        reason: "old",
        createdAtMs: past,
        rolledBack: false,
        beforeHash: "abc",
      },
    ]);

    vi.resetModules();
    const freshStore = await import("@/lib/server/edgeStateStore");
    const freshRoute = await import("../route");
    const [r1, r2] = await Promise.all([
      freshRoute.GET(authReq("http://localhost:3000/api/agent/approvals", "u-hyd")),
      freshRoute.GET(authReq("http://localhost:3000/api/agent/approvals", "u-hyd")),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const body = await r1.json();
    expect(body.tickets[0].status).toBe("expired");
    expect(body.checkpoints.length).toBe(1);

    // Non-blocking save failure .catch(() => {}) coverage
    vi.spyOn(freshStore, "saveCollection").mockRejectedValue(new Error("disk full"));
    const persistErrReq = await freshRoute.POST(
      authReq("http://localhost:3000/api/agent/approvals", "u-hyd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          sessionId: "s-err",
          tool: "write_file",
          targetPath: "src/x.ts",
          reason: "trigger persist catch",
          createCheckpoint: true,
        }),
      }),
    );
    expect(persistErrReq.status).toBe(201);
  });

  it("prunes stale, same-tenant, and heaviest-tenant checkpoints and tickets past MAX_STORE_ENTRIES", () => {
    const now = Date.now();
    // 1. Stale/expired items alone drop size below MAX_STORE_ENTRIES (early return branch)
    for (let i = 0; i < MAX_STORE_ENTRIES + 1; i += 1) {
      checkpointsById.set(`stale-cp-${i}`, {
        checkpointId: `stale-cp-${i}`,
        ticketId: `t-${i}`,
        tenantId: "t-stale",
        sessionId: "s1",
        tool: "write_file",
        targetPath: "a.ts",
        reason: "op",
        createdAtMs: now - i,
        rolledBack: i < 3,
      });
      ticketsById.set(`stale-tk-${i}`, {
        ticketId: `stale-tk-${i}`,
        tenantId: "t-stale",
        sessionId: "s1",
        tool: "write_file",
        targetPath: "a.ts",
        reason: "op",
        riskLevel: "destructive",
        status: "pending",
        createdAtMs: now - i,
        expiresAtMs: i < 3 ? now - 10 : now + 60_000,
        oneTimeToken: null,
      });
    }
    pruneCheckpointsIfNeeded("t-stale");
    pruneTicketsIfNeeded(now, "t-stale");
    expect(checkpointsById.size).toBe(MAX_STORE_ENTRIES - 1);
    expect(ticketsById.size).toBe(MAX_STORE_ENTRIES - 1);

    _resetApprovalStoreForTests();
    // 2. Active entries with non-heaviest entry inserted first, omitting tenantId
    checkpointsById.set("light-first-cp", {
      checkpointId: "light-first-cp",
      ticketId: "t-light",
      tenantId: "light-tenant",
      sessionId: "s1",
      tool: "write_file",
      targetPath: "a.ts",
      reason: "op",
      createdAtMs: now,
      rolledBack: false,
    });
    ticketsById.set("light-first-tk", {
      ticketId: "light-first-tk",
      tenantId: "light-tenant",
      sessionId: "s1",
      tool: "write_file",
      targetPath: "a.ts",
      reason: "op",
      riskLevel: "destructive",
      status: "pending",
      createdAtMs: now,
      expiresAtMs: now + 60_000,
      oneTimeToken: null,
    });
    for (let i = 0; i < MAX_STORE_ENTRIES + 8; i += 1) {
      checkpointsById.set(`cp-${i}`, {
        checkpointId: `cp-${i}`,
        ticketId: `t-${i}`,
        tenantId: i < 600 ? "heavy-other" : `tenant-${i}`,
        sessionId: "s1",
        tool: "write_file",
        targetPath: "a.ts",
        reason: "op",
        createdAtMs: now - i,
        rolledBack: false,
      });
      ticketsById.set(`tk-${i}`, {
        ticketId: `tk-${i}`,
        tenantId: i < 600 ? "heavy-other" : `tenant-${i}`,
        sessionId: "s1",
        tool: "write_file",
        targetPath: "a.ts",
        reason: "op",
        riskLevel: "destructive",
        status: "pending",
        createdAtMs: now - i,
        expiresAtMs: now + 60_000,
        oneTimeToken: null,
      });
    }
    pruneCheckpointsIfNeeded();
    pruneTicketsIfNeeded(now);
    expect(checkpointsById.size).toBe(MAX_STORE_ENTRIES - 1);
    expect(ticketsById.size).toBe(MAX_STORE_ENTRIES - 1);

    // Also cover same-tenant pruning branch explicitly
    checkpointsById.set("same-1", {
      checkpointId: "same-1",
      ticketId: "ts1",
      tenantId: "caller-same",
      sessionId: "s1",
      tool: "write_file",
      targetPath: "a.ts",
      reason: "op",
      createdAtMs: now,
      rolledBack: false,
    });
    checkpointsById.set("same-2", {
      checkpointId: "same-2",
      ticketId: "ts2",
      tenantId: "caller-same",
      sessionId: "s1",
      tool: "write_file",
      targetPath: "a.ts",
      reason: "op",
      createdAtMs: now,
      rolledBack: false,
    });
    ticketsById.set("tsame-1", {
      ticketId: "tsame-1",
      tenantId: "caller-same",
      sessionId: "s1",
      tool: "write_file",
      targetPath: "a.ts",
      reason: "op",
      riskLevel: "destructive",
      status: "pending",
      createdAtMs: now,
      expiresAtMs: now + 60_000,
      oneTimeToken: null,
    });
    ticketsById.set("tsame-2", {
      ticketId: "tsame-2",
      tenantId: "caller-same",
      sessionId: "s1",
      tool: "write_file",
      targetPath: "a.ts",
      reason: "op",
      riskLevel: "destructive",
      status: "pending",
      createdAtMs: now,
      expiresAtMs: now + 60_000,
      oneTimeToken: null,
    });
    pruneCheckpointsIfNeeded("caller-same");
    pruneTicketsIfNeeded(now, "caller-same");
    expect(checkpointsById.size).toBeLessThan(MAX_STORE_ENTRIES);
    expect(ticketsById.size).toBeLessThan(MAX_STORE_ENTRIES);
  });
});
