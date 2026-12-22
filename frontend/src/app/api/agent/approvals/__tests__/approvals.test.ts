import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  GOOGLE_AI_SPEC,
  signStarWebSessionJwt,
} from "@/app/api/providers/_shared/accountSession";
import { createApprovalTicket } from "@/lib/agent/approvalCheckpoint";
import { GET, POST } from "../route";
import { _resetApprovalStoreForTests, MAX_STORE_ENTRIES, ticketsById } from "../_store";

function jwtFor(userId: string): string {
  return signStarWebSessionJwt(
    {
      accountId: userId,
      accountName: userId,
      workspaceName: "test-ws",
      authMode: "token",
      ownerUserId: userId,
      baseUrl: GOOGLE_AI_SPEC.defaultBaseUrl,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    },
    GOOGLE_AI_SPEC,
  );
}

function forgedJwtFor(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ user_id: userId, sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString("base64url");
  return `${header}.${payload}.forged-invalid-signature`;
}

function unsignedJwtFor(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ user_id: userId, sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString("base64url");
  return `${header}.${payload}.`;
}

function makePost(body: Record<string, unknown>, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/agent/approvals", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function makeGet(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/agent/approvals", {
    method: "GET",
    headers,
  });
}

beforeEach(() => {
  _resetApprovalStoreForTests();
});

describe("/api/agent/approvals route", () => {
  it("rejects missing, forged, and unsigned JWTs with 401 UNAUTHORIZED", async () => {
    const missingGet = await GET(makeGet());
    expect(missingGet.status).toBe(401);

    const forgedGet = await GET(
      makeGet({ Authorization: `Bearer ${forgedJwtFor("user-alice")}` }),
    );
    expect(forgedGet.status).toBe(401);

    const unsignedPost = await POST(
      makePost(
        {
          action: "request",
          tool: "file_delete",
          targetPath: "src/app.ts",
          reason: "cleanup",
        },
        { Cookie: `star_session=${unsignedJwtFor("user-alice")}` },
      ),
    );
    expect(unsignedPost.status).toBe(401);
  });

  it("rejects path traversal '../.env' on request with 400", async () => {
    const aliceJwt = jwtFor("user-alice");

    const res = await POST(
      makePost(
        {
          action: "request",
          tool: "file_write",
          targetPath: "../.env",
          reason: "attempt traversal",
          sessionId: "sess-1",
        },
        { Authorization: `Bearer ${aliceJwt}` },
      ),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("PATH_TRAVERSAL_REJECTED");
  });

  it("enforces request -> approve -> consume (200) -> replay (409) -> cross-tool (403) and redacts tokens on GET", async () => {
    const aliceJwt = jwtFor("user-alice");
    const authHeader = { Cookie: `star_session=${aliceJwt}` };

    // 1. Request ticket + shadow checkpoint
    const reqRes = await POST(
      makePost(
        {
          action: "request",
          tool: "file_delete",
          targetPath: "frontend/src/tmp.ts",
          reason: "Remove temporary file",
          sessionId: "sess-alpha",
          gitRef: "refs/shadow/sess-alpha-1",
        },
        authHeader,
      ),
    );
    expect(reqRes.status).toBe(201);
    const reqJson = await reqRes.json();
    expect(reqJson.ticket.status).toBe("pending");
    expect(reqJson.ticket.oneTimeToken).toBeNull();
    expect(reqJson.checkpoint).toBeTruthy();

    const ticketId: string = reqJson.ticket.ticketId;

    // 2. Approve ticket -> issues oneTimeToken once
    const approveRes = await POST(
      makePost({ action: "approve", ticketId }, authHeader),
    );
    expect(approveRes.status).toBe(200);
    const approveJson = await approveRes.json();
    expect(approveJson.ticket.status).toBe("approved");
    expect(approveJson.ticket.oneTimeToken).toBeNull();
    expect(typeof approveJson.oneTimeToken).toBe("string");
    expect(approveJson.oneTimeToken.startsWith("appr_")).toBe(true);

    const token: string = approveJson.oneTimeToken;

    // 3. GET must NEVER leak raw oneTimeToken
    const listRes = await GET(makeGet(authHeader));
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.tickets).toHaveLength(1);
    expect(listJson.tickets[0].oneTimeToken).toBeNull();
    expect(JSON.stringify(listJson)).not.toContain(token);

    // 4. Consume with valid binding -> 200
    const consumeRes = await POST(
      makePost(
        {
          action: "consume",
          ticketId,
          oneTimeToken: token,
          sessionId: "sess-alpha",
          tool: "file_delete",
          targetPath: "frontend/src/tmp.ts",
        },
        authHeader,
      ),
    );
    expect(consumeRes.status).toBe(200);
    const consumeJson = await consumeRes.json();
    expect(consumeJson.consumed).toBe(true);
    expect(consumeJson.ticket.status).toBe("consumed");

    // 5. Replay same token -> 409
    const replayRes = await POST(
      makePost(
        {
          action: "consume",
          ticketId,
          oneTimeToken: token,
          sessionId: "sess-alpha",
          tool: "file_delete",
          targetPath: "frontend/src/tmp.ts",
        },
        authHeader,
      ),
    );
    expect(replayRes.status).toBe(409);

    // 6. Cross-tool reuse -> 403
    const crossToolRes = await POST(
      makePost(
        {
          action: "consume",
          ticketId,
          oneTimeToken: token,
          sessionId: "sess-alpha",
          tool: "shell_exec",
          targetPath: "frontend/src/tmp.ts",
        },
        authHeader,
      ),
    );
    expect(crossToolRes.status).toBe(403);
  });

  it("blocks cross-user approve, consume, and rollback with 403 and isolates GET list", async () => {
    const aliceJwt = jwtFor("user-alice");
    const bobJwt = jwtFor("user-bob");

    // Alice creates ticket + checkpoint
    const reqRes = await POST(
      makePost(
        {
          action: "request",
          tool: "file_write",
          targetPath: "frontend/src/config.ts",
          reason: "Update config",
          sessionId: "sess-iso",
          gitRef: "refs/shadow/iso-1",
        },
        { Authorization: `Bearer ${aliceJwt}` },
      ),
    );
    expect(reqRes.status).toBe(201);
    const { ticket, checkpoint } = await reqRes.json();

    // Bob's GET list must not see Alice's ticket or checkpoint
    const bobListRes = await GET(makeGet({ Authorization: `Bearer ${bobJwt}` }));
    expect(bobListRes.status).toBe(200);
    const bobListJson = await bobListRes.json();
    expect(bobListJson.tickets).toHaveLength(0);
    expect(bobListJson.checkpoints).toHaveLength(0);

    // Bob attempting to approve Alice's ticket -> 403
    const bobApprove = await POST(
      makePost(
        { action: "approve", ticketId: ticket.ticketId },
        { Authorization: `Bearer ${bobJwt}` },
      ),
    );
    expect(bobApprove.status).toBe(403);

    // Alice approves her own ticket
    const aliceApprove = await POST(
      makePost(
        { action: "approve", ticketId: ticket.ticketId },
        { Authorization: `Bearer ${aliceJwt}` },
      ),
    );
    expect(aliceApprove.status).toBe(200);
    const { oneTimeToken } = await aliceApprove.json();

    // Bob attempting to consume Alice's token -> 403
    const bobConsume = await POST(
      makePost(
        {
          action: "consume",
          ticketId: ticket.ticketId,
          oneTimeToken,
          sessionId: "sess-iso",
          tool: "file_write",
          targetPath: "frontend/src/config.ts",
        },
        { Authorization: `Bearer ${bobJwt}` },
      ),
    );
    expect(bobConsume.status).toBe(403);

    // Bob attempting to rollback Alice's checkpoint -> 403
    const bobRollback = await POST(
      makePost(
        { action: "rollback", checkpointId: checkpoint.checkpointId },
        { Authorization: `Bearer ${bobJwt}` },
      ),
    );
    expect(bobRollback.status).toBe(403);
  });

  it("rolls back shadow checkpoint (200) and rejects double rollback (409)", async () => {
    const aliceJwt = jwtFor("user-alice");
    const authHeader = { Authorization: `Bearer ${aliceJwt}` };

    const reqRes = await POST(
      makePost(
        {
          action: "request",
          tool: "file_delete",
          targetPath: "frontend/src/old.ts",
          reason: "Cleanup legacy file",
          sessionId: "sess-rb",
          gitRef: "refs/shadow/rb-1",
        },
        authHeader,
      ),
    );
    expect(reqRes.status).toBe(201);
    const { checkpoint } = await reqRes.json();

    const firstRollback = await POST(
      makePost({ action: "rollback", checkpointId: checkpoint.checkpointId }, authHeader),
    );
    expect(firstRollback.status).toBe(200);
    const firstJson = await firstRollback.json();
    expect(firstJson.checkpoint.rolledBack).toBe(true);

    const secondRollback = await POST(
      makePost({ action: "rollback", checkpointId: checkpoint.checkpointId }, authHeader),
    );
    expect(secondRollback.status).toBe(409);
  });

  it("rejects partial percent-encoded traversal and unsafe gitRef flags, and isolates per-tenant eviction", async () => {
    const aliceAuth = { Authorization: `Bearer ${jwtFor("user-alice-quota")}` };
    const bobAuth = { Authorization: `Bearer ${jwtFor("user-bob-flood")}` };

    const encodedTraversal = await POST(
      makePost(
        {
          action: "request",
          tool: "file_write",
          targetPath: "src/%2e./secret.txt",
          reason: "Test partial percent encoding",
        },
        aliceAuth,
      ),
    );
    expect(encodedTraversal.status).toBe(400);

    const badRef = await POST(
      makePost(
        {
          action: "request",
          tool: "file_write",
          targetPath: "src/safe.ts",
          reason: "Test gitRef flag injection",
          gitRef: "--upload-pack=evil",
        },
        aliceAuth,
      ),
    );
    expect(badRef.status).toBe(400);

    const aliceReq = await POST(
      makePost(
        {
          action: "request",
          tool: "file_write",
          targetPath: "src/alice-safe.ts",
          reason: "Alice ticket must survive Bob flooding",
          ttlMs: 600_000,
        },
        aliceAuth,
      ),
    );
    expect(aliceReq.status).toBe(201);
    const aliceId = (await aliceReq.json()).ticket.ticketId;

    const nowMs = Date.now();
    for (let i = 0; i < MAX_STORE_ENTRIES - 1; i++) {
      const seeded = createApprovalTicket({
        tenantId: "user-bob-flood",
        sessionId: "sess-bob",
        tool: "file_write",
        targetPath: `src/bob-seed-${i}.ts`,
        reason: "Bob seed flood",
        ttlMs: 600_000,
        nowMs,
      });
      ticketsById.set(seeded.ticketId, seeded);
    }
    for (let i = 0; i < 4; i++) {
      await POST(
        makePost(
          {
            action: "request",
            tool: "file_write",
            targetPath: `src/bob-live-${i}.ts`,
            reason: "Bob live flood triggering eviction",
            ttlMs: 600_000,
          },
          bobAuth,
        ),
      );
    }

    const aliceList = await GET(makeGet(aliceAuth));
    const aliceJson = (await aliceList.json()) as { tickets: Array<{ ticketId: string }> };
    expect(aliceJson.tickets.some((t) => t.ticketId === aliceId)).toBe(true);
  });
});
