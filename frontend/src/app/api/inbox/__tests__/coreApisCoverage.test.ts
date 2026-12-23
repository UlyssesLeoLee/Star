import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  ALLOWED_OPS_ACTIONS,
  MAX_ACTORS,
  MAX_INBOX_ITEMS_PER_ACTOR,
  MAX_TELEMETRY_SAMPLES_PER_ACTOR,
  _resetCoreApiStoresForTests,
} from "../_store";
import { GET as inboxGet, POST as inboxPost } from "../route";
import { GET as analyticsGet, POST as analyticsPost } from "../../analytics/route";
import { GET as opsGet, POST as opsPost } from "../../ops/route";

const TEST_SECRET = "test-core-apis-secret-minimum-32-chars!!";

function makeBearerJwt(
  actorId: string,
  options: { roles?: string[]; platformOperator?: boolean } = {},
): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const payload = Buffer.from(
    JSON.stringify({
      sub: actorId,
      user_id: actorId,
      roles: options.roles ?? ["member"],
      platform_operator: options.platformOperator ?? false,
      exp,
    }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", TEST_SECRET)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function authReq(
  url: string,
  actorId: string,
  init: RequestInit & { roles?: string[]; platformOperator?: boolean } = {},
): NextRequest {
  const { roles, platformOperator, headers, ...rest } = init;
  const token = makeBearerJwt(actorId, { roles, platformOperator });
  const merged = new Headers(headers);
  merged.set("Authorization", `Bearer ${token}`);
  return new NextRequest(url, { ...rest, headers: merged });
}

describe("core APIs (inbox, analytics, ops) thorough branch & store coverage", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
    _resetCoreApiStoresForTests();
  });

  afterEach(() => {
    _resetCoreApiStoresForTests();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("validates inbox query filters, limits, JSON/action/type/title errors, mark_read, and bucket eviction", async () => {
    const badFilter = await inboxGet(authReq("http://localhost:3000/api/inbox?filter=bogus", "u1"));
    expect(badFilter.status).toBe(400);
    expect((await badFilter.json()).error).toBe("INVALID_FILTER");

    const nanLimit = await inboxGet(authReq("http://localhost:3000/api/inbox?limit=abc", "u1"));
    expect(nanLimit.status).toBe(400);
    expect((await nanLimit.json()).error).toBe("INVALID_LIMIT");

    const zeroLimit = await inboxGet(authReq("http://localhost:3000/api/inbox?limit=0", "u1"));
    expect(zeroLimit.status).toBe(400);
    expect((await zeroLimit.json()).error).toBe("INVALID_LIMIT");

    const emptyAll = await inboxPost(
      authReq("http://localhost:3000/api/inbox", "empty-actor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      }),
    );
    expect(emptyAll.status).toBe(200);
    expect((await emptyAll.json()).updatedCount).toBe(0);

    for (const [body, expectedError] of [
      ["{broken", "INVALID_JSON"],
      [JSON.stringify({}), "INVALID_ACTION"],
      [JSON.stringify({ action: "archive" }), "INVALID_ACTION"],
      [JSON.stringify({ action: "create", type: "system", title: "hi" }), "INVALID_TYPE"],
      [JSON.stringify({ action: "create", type: "mention", title: "   " }), "MISSING_TITLE"],
      [JSON.stringify({ action: "mark_read" }), "MISSING_ITEM_ID"],
      [JSON.stringify({ action: "mark_read", id: "x".repeat(129) }), "INVALID_ITEM_ID"],
    ] as const) {
      const res = await inboxPost(
        authReq("http://localhost:3000/api/inbox", "u1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(expectedError);
    }

    const notFound = await inboxPost(
      authReq("http://localhost:3000/api/inbox", "no-bucket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_read", itemId: "missing" }),
      }),
    );
    expect(notFound.status).toBe(404);
    expect((await notFound.json()).error).toBe("NOT_FOUND");

    // Second item keeps unreadCount > 0 after mark_read on first item
    await inboxPost(
      authReq("http://localhost:3000/api/inbox", "u1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", type: "audit", title: "Unread sibling" }),
      }),
    );
    const created = await inboxPost(
      authReq("http://localhost:3000/api/inbox", "u1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", title: "Mention default", detail: "Details here" }),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { item: { id: string } };

    const markByItemId = await inboxPost(
      authReq("http://localhost:3000/api/inbox", "u1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_read", itemId: createdBody.item.id }),
      }),
    );
    expect(markByItemId.status).toBe(200);
    const markJson = await markByItemId.json();
    expect(markJson.item.read).toBe(true);
    expect(markJson.unreadCount).toBe(1);

    // mark_all_read clears remaining unread items -> updatedCount > 0
    const markAll = await inboxPost(
      authReq("http://localhost:3000/api/inbox", "u1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      }),
    );
    expect(markAll.status).toBe(200);
    expect((await markAll.json()).updatedCount).toBe(1);

    // Fill past MAX_INBOX_ITEMS_PER_ACTOR (200); route clamps query limit to 100
    for (let i = 0; i < MAX_INBOX_ITEMS_PER_ACTOR + 5; i += 1) {
      await inboxPost(
        authReq("http://localhost:3000/api/inbox", "u1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "create", type: "mention", title: `Msg ${i}` }),
        }),
      );
    }
    const listAll = await inboxGet(authReq("http://localhost:3000/api/inbox?limit=500", "u1"));
    const listJson = await listAll.json();
    expect(listJson.items.length).toBe(100);
    expect(listJson.unreadCount).toBe(MAX_INBOX_ITEMS_PER_ACTOR);

    for (let i = 0; i < MAX_ACTORS + 2; i += 1) {
      await inboxPost(
        authReq("http://localhost:3000/api/inbox", `actor-${i}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "create", type: "mention", title: "Ping" }),
        }),
      );
    }
    const evictedGet = await inboxGet(authReq("http://localhost:3000/api/inbox", "u1"));
    expect((await evictedGet.json()).items.length).toBe(0);
  });

  it("validates analytics auth, telemetry parsing, defaults, and eviction", async () => {
    const unauth = await analyticsGet(new NextRequest("http://localhost:3000/api/analytics"));
    expect(unauth.status).toBe(401);

    for (const [body, expectedError] of [
      ["{bad", "INVALID_JSON"],
      [JSON.stringify([1, 2]), "INVALID_BODY"],
      [JSON.stringify({ inputTokens: "10" }), "INVALID_TELEMETRY"],
      [JSON.stringify({ inputTokens: -1 }), "INVALID_TELEMETRY"],
      [JSON.stringify({ outputTokens: 2e12 }), "INVALID_TELEMETRY"],
    ] as const) {
      const res = await analyticsPost(
        authReq("http://localhost:3000/api/analytics", "a1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(expectedError);
    }

    const resOk = await analyticsPost(
      authReq("http://localhost:3000/api/analytics", "a1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputTokens: 120, outputTokens: 30, compactionSavedTokens: 15 }),
      }),
    );
    expect(resOk.status).toBe(201);
    const sampleJson = (await resOk.json()) as {
      sample: { totalTokens: number; sessionId: string; compactionSavedTokens: number };
    };
    expect(sampleJson.sample.totalTokens).toBe(150);
    expect(sampleJson.sample.sessionId).toBe("default-session");
    expect(sampleJson.sample.compactionSavedTokens).toBe(15);

    for (let i = 0; i < MAX_TELEMETRY_SAMPLES_PER_ACTOR + 2; i += 1) {
      await analyticsPost(
        authReq("http://localhost:3000/api/analytics", "a1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputTokens: 1, outputTokens: 1, totalTokens: 2 }),
        }),
      );
    }
    const summaryRes = await analyticsGet(authReq("http://localhost:3000/api/analytics", "a1"));
    expect((await summaryRes.json()).sampleCount).toBe(MAX_TELEMETRY_SAMPLES_PER_ACTOR);

    for (let i = 0; i < MAX_ACTORS + 2; i += 1) {
      await analyticsPost(
        authReq("http://localhost:3000/api/analytics", `ana-${i}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputTokens: 1, outputTokens: 0 }),
        }),
      );
    }
    const evictedSummary = await analyticsGet(authReq("http://localhost:3000/api/analytics", "a1"));
    expect((await evictedSummary.json()).sampleCount).toBe(0);
  });

  it("validates ops RBAC, malformed JSON, invalid action, and allowed ops audit recording", async () => {
    const unauth = await opsGet(new NextRequest("http://localhost:3000/api/ops"));
    expect(unauth.status).toBe(401);

    const forbidden = await opsPost(
      authReq("http://localhost:3000/api/ops", "member-1", {
        method: "POST",
        roles: ["member"],
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: ALLOWED_OPS_ACTIONS[0] }),
      }),
    );
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json()).error).toBe("FORBIDDEN");

    const badJson = await opsPost(
      authReq("http://localhost:3000/api/ops", "admin-1", {
        method: "POST",
        roles: ["admin"],
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      }),
    );
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error).toBe("INVALID_JSON");

    const badAction = await opsPost(
      authReq("http://localhost:3000/api/ops", "admin-1", {
        method: "POST",
        platformOperator: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "nuke_cluster" }),
      }),
    );
    expect(badAction.status).toBe(400);
    expect((await badAction.json()).error).toBe("INVALID_ACTION");

    const ok = await opsPost(
      authReq("http://localhost:3000/api/ops", "admin-1", {
        method: "POST",
        platformOperator: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: ALLOWED_OPS_ACTIONS[0],
          target: "star-api",
          reason: "Verified canary",
        }),
      }),
    );
    expect(ok.status).toBe(200);
    const ok2 = await opsPost(
      authReq("http://localhost:3000/api/ops", "admin-1", {
        method: "POST",
        platformOperator: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: ALLOWED_OPS_ACTIONS[1],
        }),
      }),
    );
    expect(ok2.status).toBe(200);
    const listRes = await opsGet(
      authReq("http://localhost:3000/api/ops", "admin-1", { platformOperator: true }),
    );
    expect((await listRes.json()).auditEvents.length).toBeGreaterThanOrEqual(2);
  });
});
