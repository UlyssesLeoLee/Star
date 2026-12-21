import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as inboxGet, POST as inboxPost } from "../route";
import { _resetCoreApiStoresForTests } from "../_store";
import { GET as analyticsGet, POST as analyticsPost } from "@/app/api/analytics/route";
import { GET as opsGet, POST as opsPost } from "@/app/api/ops/route";

function getDevSigningSecret(): string {
  const configured = process.env.STAR_SESSION_SECRET?.trim();
  if (configured) return configured;
  return crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
}

function signTestJwt(payload: {
  user_id: string;
  roles?: string[];
  platform_operator?: boolean;
  exp?: number;
}): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString(
    "base64url",
  );
  const nowSec = Math.floor(Date.now() / 1000);
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: payload.user_id,
      user_id: payload.user_id,
      iat: nowSec,
      exp: payload.exp ?? nowSec + 3600,
      roles: payload.roles ?? ["member"],
      platform_operator: payload.platform_operator ?? false,
    }),
    "utf8",
  ).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", getDevSigningSecret())
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

function forgedJwtFor(userId: string, roles: string[] = ["admin"]): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      user_id: userId,
      sub: userId,
      roles,
      platform_operator: true,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${payload}.forged-invalid-signature`;
}

function unsignedJwtFor(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      user_id: userId,
      sub: userId,
      roles: ["admin"],
      platform_operator: true,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${payload}.`;
}

function makeGet(path: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "GET",
    headers,
  });
}

function makePost(
  path: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  _resetCoreApiStoresForTests();
});

describe("N9.1 Core Authenticated APIs (/api/inbox, /api/analytics, /api/ops)", () => {
  it("returns 401 UNAUTHORIZED for missing, forged, unsigned, or expired JWTs on all 3 routes", async () => {
    const forged = forgedJwtFor("user-attacker");
    const unsigned = unsignedJwtFor("user-attacker");
    const expired = signTestJwt({
      user_id: "user-expired",
      roles: ["admin"],
      exp: Math.floor(Date.now() / 1000) - 60,
    });

    const invalidAuthHeaders: Record<string, string>[] = [
      {},
      { Authorization: `Bearer ${forged}` },
      { Cookie: `star_session=${unsigned}` },
      { Authorization: `Bearer ${expired}` },
    ];

    for (const headers of invalidAuthHeaders) {
      expect((await inboxGet(makeGet("/api/inbox", headers))).status).toBe(401);
      expect(
        (await inboxPost(makePost("/api/inbox", { action: "mark_all_read" }, headers))).status,
      ).toBe(401);

      expect((await analyticsGet(makeGet("/api/analytics", headers))).status).toBe(401);
      expect(
        (await analyticsPost(makePost("/api/analytics", { totalTokens: 100 }, headers))).status,
      ).toBe(401);

      expect((await opsGet(makeGet("/api/ops", headers))).status).toBe(401);
      expect(
        (await opsPost(makePost("/api/ops", { action: "drain_worker" }, headers))).status,
      ).toBe(401);
    }
  });

  it("enforces actor isolation, filtering, pagination, and read state on /api/inbox", async () => {
    const aliceJwt = signTestJwt({ user_id: "user-alice", roles: ["member"] });
    const bobJwt = signTestJwt({ user_id: "user-bob", roles: ["member"] });
    const aliceAuth = { Cookie: `star_session=${aliceJwt}` };
    const bobAuth = { Authorization: `Bearer ${bobJwt}` };

    const mentionRes = await inboxPost(
      makePost(
        "/api/inbox",
        {
          action: "create",
          type: "mention",
          title: "@me review PR #42",
          body: "Please check the RBAC middleware.",
          source: "pr-review",
        },
        aliceAuth,
      ),
    );
    expect(mentionRes.status).toBe(201);
    const mentionJson = await mentionRes.json();
    expect(mentionJson.unreadCount).toBe(1);

    const auditRes = await inboxPost(
      makePost(
        "/api/inbox",
        {
          action: "create",
          type: "audit",
          title: "Destructive command blocked",
          body: "Blocked rm -rf in sandbox.",
          source: "harness",
        },
        aliceAuth,
      ),
    );
    expect(auditRes.status).toBe(201);
    const auditJson = await auditRes.json();
    expect(auditJson.unreadCount).toBe(2);

    // Filter mentions only
    const mentionsOnly = await inboxGet(makeGet("/api/inbox?filter=mentions&limit=10", aliceAuth));
    expect(mentionsOnly.status).toBe(200);
    const mentionsData = await mentionsOnly.json();
    expect(mentionsData.items).toHaveLength(1);
    expect(mentionsData.items[0].type).toBe("mention");
    expect(mentionsData.unreadCount).toBe(2);

    // Filter audit only with limit=1
    const auditOnly = await inboxGet(makeGet("/api/inbox?filter=audit&limit=1", aliceAuth));
    expect(auditOnly.status).toBe(200);
    const auditData = await auditOnly.json();
    expect(auditData.items).toHaveLength(1);
    expect(auditData.items[0].type).toBe("audit");

    // Cross-user isolation: Bob sees 0 items and cannot mark Alice's item read
    const bobList = await inboxGet(makeGet("/api/inbox?filter=all&limit=20", bobAuth));
    expect(bobList.status).toBe(200);
    const bobListData = await bobList.json();
    expect(bobListData.items).toHaveLength(0);
    expect(bobListData.unreadCount).toBe(0);

    const bobMarkAlice = await inboxPost(
      makePost("/api/inbox", { action: "mark_read", id: mentionJson.item.id }, bobAuth),
    );
    expect(bobMarkAlice.status).toBe(404);

    // Alice marks one read, then marks all read
    const aliceMarkOne = await inboxPost(
      makePost("/api/inbox", { action: "mark_read", id: mentionJson.item.id }, aliceAuth),
    );
    expect(aliceMarkOne.status).toBe(200);
    expect((await aliceMarkOne.json()).unreadCount).toBe(1);

    const aliceMarkAll = await inboxPost(
      makePost("/api/inbox", { action: "mark_all_read" }, aliceAuth),
    );
    expect(aliceMarkAll.status).toBe(200);
    const markAllData = await aliceMarkAll.json();
    expect(markAllData.updatedCount).toBe(1);
    expect(markAllData.unreadCount).toBe(0);

    const badLimitRes = await inboxGet(makeGet("/api/inbox?limit=10abc", aliceAuth));
    expect(badLimitRes.status).toBe(400);

    const longIdRes = await inboxPost(
      makePost("/api/inbox", { action: "mark_read", id: "x".repeat(129) }, aliceAuth),
    );
    expect(longIdRes.status).toBe(400);
  });

  it("isolates and aggregates Harness & Token telemetry per actor on /api/analytics", async () => {
    const aliceJwt = signTestJwt({ user_id: "user-alice", roles: ["member"] });
    const bobJwt = signTestJwt({ user_id: "user-bob", roles: ["member"] });
    const aliceAuth = { Authorization: `Bearer ${aliceJwt}` };
    const bobAuth = { Authorization: `Bearer ${bobJwt}` };

    const sample1 = await analyticsPost(
      makePost(
        "/api/analytics",
        {
          sessionId: "sess-1",
          totalTokens: 1000,
          cachedTokens: 400,
          estimatedUsd: 0.015,
          compactionSavedTokens: 250,
          blockedDestructiveOps: 1,
        },
        aliceAuth,
      ),
    );
    expect(sample1.status).toBe(201);

    const sample2 = await analyticsPost(
      makePost(
        "/api/analytics",
        {
          sessionId: "sess-2",
          totalTokens: 1000,
          cachedTokens: 600,
          estimatedUsd: 0.01,
          compactionSavedTokens: 500,
          blockedDestructiveOps: 2,
        },
        aliceAuth,
      ),
    );
    expect(sample2.status).toBe(201);

    const aliceSummaryRes = await analyticsGet(makeGet("/api/analytics", aliceAuth));
    expect(aliceSummaryRes.status).toBe(200);
    const aliceSummary = await aliceSummaryRes.json();
    expect(aliceSummary.totalTokens).toBe(2000);
    expect(aliceSummary.cachedTokens).toBe(1000);
    expect(aliceSummary.cacheHitRatePct).toBe(50);
    expect(aliceSummary.estimatedUsd).toBe(0.025);
    expect(aliceSummary.compactionSavedTokens).toBe(750);
    expect(aliceSummary.blockedDestructiveOps).toBe(3);
    expect(aliceSummary.activeSessions).toBe(2);

    // Bob's telemetry must remain isolated at zero
    const bobSummaryRes = await analyticsGet(makeGet("/api/analytics", bobAuth));
    expect(bobSummaryRes.status).toBe(200);
    const bobSummary = await bobSummaryRes.json();
    expect(bobSummary.totalTokens).toBe(0);
    expect(bobSummary.cachedTokens).toBe(0);
    expect(bobSummary.cacheHitRatePct).toBe(0);
    expect(bobSummary.estimatedUsd).toBe(0);
    expect(bobSummary.compactionSavedTokens).toBe(0);
    expect(bobSummary.blockedDestructiveOps).toBe(0);
    expect(bobSummary.activeSessions).toBe(0);
  });

  it("enforces RBAC 403 FORBIDDEN for member role and allows 200 OK + audit log for admin/platform_operator on POST /api/ops", async () => {
    const memberJwt = signTestJwt({
      user_id: "user-member",
      roles: ["member"],
      platform_operator: false,
    });
    const tenantAdminJwt = signTestJwt({
      user_id: "user-admin",
      roles: ["tenant_admin"],
      platform_operator: false,
    });
    const operatorJwt = signTestJwt({
      user_id: "user-operator",
      roles: ["member"],
      platform_operator: true,
    });

    // Member can read health summary on GET /api/ops
    const memberGet = await opsGet(makeGet("/api/ops", { Authorization: `Bearer ${memberJwt}` }));
    expect(memberGet.status).toBe(200);
    const memberGetJson = await memberGet.json();
    expect(memberGetJson.health.status).toBe("healthy");
    expect(memberGetJson.auditEvents).toHaveLength(0);

    // Member is blocked on POST /api/ops with 403 FORBIDDEN
    const memberPost = await opsPost(
      makePost(
        "/api/ops",
        { action: "drain_worker", target: "worker-1", reason: "maintenance" },
        { Authorization: `Bearer ${memberJwt}` },
      ),
    );
    expect(memberPost.status).toBe(403);
    const memberPostJson = await memberPost.json();
    expect(memberPostJson.error).toBe("FORBIDDEN");

    // tenant_admin succeeds with 200 OK and records an audit event
    const adminPost = await opsPost(
      makePost(
        "/api/ops",
        { action: "restart_service", target: "agent-harness", reason: "deploy" },
        { Authorization: `Bearer ${tenantAdminJwt}` },
      ),
    );
    expect(adminPost.status).toBe(200);
    const adminPostJson = await adminPost.json();
    expect(adminPostJson.ok).toBe(true);
    expect(adminPostJson.auditEvent.action).toBe("restart_service");
    expect(adminPostJson.auditEvent.actorId).toBe("user-admin");

    const adminGet = await opsGet(
      makeGet("/api/ops", { Authorization: `Bearer ${tenantAdminJwt}` }),
    );
    expect(adminGet.status).toBe(200);
    const adminGetJson = await adminGet.json();
    expect(adminGetJson.auditEvents).toHaveLength(1);
    expect(adminGetJson.auditEvents[0].action).toBe("restart_service");

    // platform_operator also succeeds with 200 OK
    const operatorPost = await opsPost(
      makePost(
        "/api/ops",
        { action: "rotate_session_cache", target: "session-cache" },
        { Cookie: `star_session=${operatorJwt}` },
      ),
    );
    expect(operatorPost.status).toBe(200);
    const operatorPostJson = await operatorPost.json();
    expect(operatorPostJson.auditEvent.platformOperator).toBe(true);
    expect(operatorPostJson.auditEvent.action).toBe("rotate_session_cache");

    // Unsupported ops action returns 400
    const badAction = await opsPost(
      makePost(
        "/api/ops",
        { action: "drop_database" },
        { Authorization: `Bearer ${tenantAdminJwt}` },
      ),
    );
    expect(badAction.status).toBe(400);
  });
});
