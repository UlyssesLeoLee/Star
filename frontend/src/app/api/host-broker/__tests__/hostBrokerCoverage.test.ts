import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  MAX_GRANTS,
  MAX_HOSTS,
  _resetHostBrokerStoreForTests,
  grantsById,
  hostsById,
  pruneGrantsIfNeeded,
  pruneHostsIfNeeded,
} from "../_store";
import { GET, POST } from "../route";

const TEST_SECRET = "test-host-broker-secret-minimum-32-chars!!";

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

function authReq(actorId: string, body: string): NextRequest {
  return new NextRequest("http://localhost:3000/api/host-broker", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${makeBearerJwt(actorId)}`,
      "Content-Type": "application/json",
    },
    body,
  });
}

describe("host-broker API & store thorough branch coverage", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
    _resetHostBrokerStoreForTests();
  });

  afterEach(() => {
    _resetHostBrokerStoreForTests();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("validates pair, revoke, issue_grant, and consume_grant errors, hostId mismatch, and grant expiry", async () => {
    expect((await GET(new NextRequest("http://localhost:3000/api/host-broker"))).status).toBe(401);
    expect((await POST(authReq("h1", "{bad"))).status).toBe(400);
    expect((await POST(authReq("h1", JSON.stringify({})))).status).toBe(400);
    expect((await POST(authReq("h1", JSON.stringify({ action: "bogus" })))).status).toBe(400);

    expect((await POST(authReq("h1", JSON.stringify({ action: "pair" })))).status).toBe(400);
    expect(
      (
        await POST(
          authReq("h1", JSON.stringify({ action: "pair", label: "Mac", runtimeKind: "k8s" })),
        )
      ).status,
    ).toBe(400);

    expect((await POST(authReq("h1", JSON.stringify({ action: "revoke" })))).status).toBe(400);
    expect((await POST(authReq("h1", JSON.stringify({ action: "revoke", hostId: "none" })))).status).toBe(404);

    const p1Res = await POST(
      authReq("h1", JSON.stringify({ action: "pair", label: "Host 1", runtimeKind: "local_paired" })),
    );
    expect(p1Res.status).toBe(201);
    const pair1 = await p1Res.json();

    const p2Res = await POST(
      authReq("h1", JSON.stringify({ action: "pair", label: "Host 2", runtimeKind: "docker" })),
    );
    expect(p2Res.status).toBe(201);
    const pair2 = await p2Res.json();
    const host1Id = pair1.host.hostId as string;
    const host2Id = pair2.host.hostId as string;

    expect(
      (await POST(authReq("h2", JSON.stringify({ action: "revoke", hostId: host1Id })))).status,
    ).toBe(403);

    expect((await POST(authReq("h1", JSON.stringify({ action: "issue_grant" })))).status).toBe(400);
    expect(
      (
        await POST(
          authReq(
            "h1",
            JSON.stringify({ action: "issue_grant", hostId: host1Id, operation: "rm_rf" }),
          ),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          authReq(
            "h1",
            JSON.stringify({ action: "issue_grant", hostId: "missing", operation: "start_sandbox" }),
          ),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await POST(
          authReq(
            "h2",
            JSON.stringify({ action: "issue_grant", hostId: host1Id, operation: "start_sandbox" }),
          ),
        )
      ).status,
    ).toBe(403);

    const issuedRes = await POST(
      authReq(
        "h1",
        JSON.stringify({ action: "issue_grant", hostId: host1Id, operation: "start_sandbox" }),
      ),
    );
    expect(issuedRes.status).toBe(201);
    const issued = await issuedRes.json();
    const grantId = issued.grant.grantId as string;
    const nonce = issued.grant.nonce as string;

    const issuedRes2 = await POST(
      authReq(
        "h1",
        JSON.stringify({ action: "issue_grant", hostId: host2Id, operation: "start_sandbox", ttlMs: 120_000 }),
      ),
    );
    expect(issuedRes2.status).toBe(201);

    // GET lists 2 hosts and 2 grants sorted descending
    const listRes = await GET(
      new NextRequest("http://localhost:3000/api/host-broker", {
        headers: { Authorization: `Bearer ${makeBearerJwt("h1")}` },
      }),
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.hosts.length).toBe(2);
    expect(listJson.grants.length).toBe(2);

    expect((await POST(authReq("h1", JSON.stringify({ action: "consume_grant" })))).status).toBe(400);
    expect(
      (
        await POST(
          authReq(
            "h1",
            JSON.stringify({ action: "consume_grant", grantId: "missing", hostId: host1Id, nonce }),
          ),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await POST(
          authReq(
            "h2",
            JSON.stringify({ action: "consume_grant", grantId, hostId: host1Id, nonce }),
          ),
        )
      ).status,
    ).toBe(403);
    const mismatchRes = await POST(
      authReq(
        "h1",
        JSON.stringify({ action: "consume_grant", grantId, hostId: host2Id, nonce }),
      ),
    );
    expect(mismatchRes.status).toBe(403);
    expect((await mismatchRes.json()).error).toBe("FORBIDDEN");

    const grantObj = grantsById.get(grantId)!;
    grantObj.expiresAtMs = Date.now() - 1000;
    const expiredRes = await POST(
      authReq(
        "h1",
        JSON.stringify({ action: "consume_grant", grantId, hostId: host1Id, nonce }),
      ),
    );
    expect(expiredRes.status).toBe(409);
    expect((await expiredRes.json()).error).toBe("GRANT_EXPIRED");

    grantObj.expiresAtMs = Date.now() + 60_000;
    hostsById.delete(host1Id);
    const hostDeletedRes = await POST(
      authReq(
        "h1",
        JSON.stringify({ action: "consume_grant", grantId, hostId: host1Id, nonce }),
      ),
    );
    expect(hostDeletedRes.status).toBe(404);
  });

  it("prunes revoked hosts and expired/heavy-tenant grants cleanly", () => {
    const now = Date.now();
    // 1. Stale/revoked entries alone bring size below cap (early return branch)
    for (let i = 0; i < MAX_HOSTS + 1; i += 1) {
      hostsById.set(`stale-h-${i}`, {
        hostId: `stale-h-${i}`,
        tenantId: "t-stale",
        label: `SH${i}`,
        runtimeKind: "local_paired",
        pairedAtMs: now - i,
        revoked: i < 3,
        generation: 1,
      });
    }
    pruneHostsIfNeeded("t-stale");
    expect(hostsById.size).toBe(MAX_HOSTS - 1);

    for (let i = 0; i < MAX_GRANTS + 1; i += 1) {
      grantsById.set(`stale-gr-${i}`, {
        grantId: `stale-gr-${i}`,
        hostId: "h0",
        tenantId: "t-stale",
        operation: "start_sandbox",
        nonce: "abc",
        hostGeneration: 1,
        issuedAtMs: now - i,
        expiresAtMs: i < 3 ? now - 10 : now + 60_000,
        consumed: false,
      });
    }
    pruneGrantsIfNeeded(now, "t-stale");
    expect(grantsById.size).toBe(MAX_GRANTS - 1);

    _resetHostBrokerStoreForTests();
    // 2. Non-heaviest entry inserted first, omitting tenantId
    hostsById.set("light-host-first", {
      hostId: "light-host-first",
      tenantId: "light-tenant",
      label: "Light",
      runtimeKind: "local_paired",
      pairedAtMs: now,
      revoked: false,
      generation: 1,
    });
    for (let i = 0; i < MAX_HOSTS + 8; i += 1) {
      hostsById.set(`host-${i}`, {
        hostId: `host-${i}`,
        tenantId: i < 150 ? "heavy-other-host" : `t-${i}`,
        label: `H${i}`,
        runtimeKind: "local_paired",
        pairedAtMs: now - i,
        revoked: false,
        generation: 1,
      });
    }
    pruneHostsIfNeeded();
    expect(hostsById.size).toBe(MAX_HOSTS - 1);

    // Also cover same-tenant host pruning
    hostsById.set("host-same-1", {
      hostId: "host-same-1",
      tenantId: "caller-same",
      label: "HS1",
      runtimeKind: "docker",
      pairedAtMs: now,
      revoked: false,
      generation: 1,
    });
    hostsById.set("host-same-2", {
      hostId: "host-same-2",
      tenantId: "caller-same",
      label: "HS2",
      runtimeKind: "docker",
      pairedAtMs: now,
      revoked: false,
      generation: 1,
    });
    pruneHostsIfNeeded("caller-same");
    expect(hostsById.size).toBeLessThan(MAX_HOSTS);

    grantsById.set("light-grant-first", {
      grantId: "light-grant-first",
      hostId: "host-0",
      tenantId: "light-tenant",
      operation: "start_sandbox",
      nonce: "abc",
      hostGeneration: 1,
      issuedAtMs: now,
      expiresAtMs: now + 60_000,
      consumed: false,
    });
    for (let i = 0; i < MAX_GRANTS + 12; i += 1) {
      grantsById.set(`gr-${i}`, {
        grantId: `gr-${i}`,
        hostId: `host-${i % 10}`,
        tenantId: i < 2500 ? "heavy-other-grant" : `t-${i}`,
        operation: "start_sandbox",
        nonce: "abc",
        hostGeneration: 1,
        issuedAtMs: now - i,
        expiresAtMs: now + 60_000,
        consumed: false,
      });
    }
    pruneGrantsIfNeeded(now);
    expect(grantsById.size).toBe(MAX_GRANTS - 1);

    grantsById.set("gr-same-1", {
      grantId: "gr-same-1",
      hostId: "host-0",
      tenantId: "caller-same",
      operation: "start_sandbox",
      nonce: "abc",
      hostGeneration: 1,
      issuedAtMs: now,
      expiresAtMs: now + 60_000,
      consumed: false,
    });
    grantsById.set("gr-same-2", {
      grantId: "gr-same-2",
      hostId: "host-0",
      tenantId: "caller-same",
      operation: "start_sandbox",
      nonce: "abc",
      hostGeneration: 1,
      issuedAtMs: now,
      expiresAtMs: now + 60_000,
      consumed: false,
    });
    pruneGrantsIfNeeded(now, "caller-same");
    expect(grantsById.size).toBeLessThan(MAX_GRANTS);
  });
});
