import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  GOOGLE_AI_SPEC,
  signStarWebSessionJwt,
} from "@/app/api/providers/_shared/accountSession";
import { GET, POST } from "../route";
import { MAX_HOSTS, _resetHostBrokerStoreForTests } from "../_store";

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
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      user_id: userId,
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${payload}.forged-invalid-signature`;
}

function unsignedJwtFor(userId: string): string {
  const header = Buffer.from(
    JSON.stringify({ alg: "none", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      user_id: userId,
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${payload}.`;
}

function makePost(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest("http://localhost:3000/api/host-broker", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function makeGet(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/host-broker", {
    method: "GET",
    headers,
  });
}

beforeEach(() => {
  _resetHostBrokerStoreForTests();
});

describe("/api/host-broker route", () => {
  it("rejects missing, forged, and unsigned JWTs with 401 UNAUTHORIZED", async () => {
    const missingGet = await GET(makeGet());
    expect(missingGet.status).toBe(401);

    const forgedGet = await GET(
      makeGet({ Authorization: `Bearer ${forgedJwtFor("user-alice")}` }),
    );
    expect(forgedGet.status).toBe(401);

    const unsignedPost = await POST(
      makePost(
        { action: "pair", label: "win-box", runtimeKind: "windows_sandbox" },
        { Cookie: `star_session=${unsignedJwtFor("user-alice")}` },
      ),
    );
    expect(unsignedPost.status).toBe(401);
  });

  it("rejects arbitrary shell operations fail-closed with 400 OPERATION_NOT_ALLOWED", async () => {
    const aliceAuth = { Authorization: `Bearer ${jwtFor("user-alice")}` };

    const pairRes = await POST(
      makePost(
        { action: "pair", label: "docker-node", runtimeKind: "docker" },
        aliceAuth,
      ),
    );
    expect(pairRes.status).toBe(201);
    const { host } = await pairRes.json();

    for (const badOp of ["shell_exec", "arbitrary_cmd", "rm -rf /"]) {
      const res = await POST(
        makePost(
          { action: "issue_grant", hostId: host.hostId, operation: badOp },
          aliceAuth,
        ),
      );
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe("OPERATION_NOT_ALLOWED");
    }
  });

  it("enforces pair -> issue_grant -> consume_grant (200) -> replay (409) and redacts nonces on GET", async () => {
    const aliceAuth = { Cookie: `star_session=${jwtFor("user-alice")}` };

    // 1. Pair host
    const pairRes = await POST(
      makePost(
        { action: "pair", label: "multipass-dev", runtimeKind: "multipass" },
        aliceAuth,
      ),
    );
    expect(pairRes.status).toBe(201);
    const { host } = await pairRes.json();
    expect(host.generation).toBe(1);
    expect(host.revoked).toBe(false);

    // 2. Issue allowlisted grant
    const issueRes = await POST(
      makePost(
        {
          action: "issue_grant",
          hostId: host.hostId,
          operation: "start_sandbox",
          ttlMs: 60_000,
        },
        aliceAuth,
      ),
    );
    expect(issueRes.status).toBe(201);
    const { grant } = await issueRes.json();
    expect(grant.nonce).toMatch(/^hbn_/);
    expect(grant.hostGeneration).toBe(1);
    expect(grant.consumed).toBe(false);

    // 3. GET lists host and grant with nonce redacted
    const getRes = await GET(makeGet(aliceAuth));
    expect(getRes.status).toBe(200);
    const listed = await getRes.json();
    expect(listed.hosts).toHaveLength(1);
    expect(listed.grants).toHaveLength(1);
    expect(listed.grants[0].nonce).toBeNull();

    // 4. Wrong nonce fails with 403 without consuming
    const wrongNonceRes = await POST(
      makePost(
        {
          action: "consume_grant",
          hostId: host.hostId,
          grantId: grant.grantId,
          nonce: "hbn_invalid",
        },
        aliceAuth,
      ),
    );
    expect(wrongNonceRes.status).toBe(403);

    // 5. Valid consume succeeds once with 200
    const consumeRes = await POST(
      makePost(
        {
          action: "consume_grant",
          hostId: host.hostId,
          grantId: grant.grantId,
          nonce: grant.nonce,
        },
        aliceAuth,
      ),
    );
    expect(consumeRes.status).toBe(200);
    const consumedJson = await consumeRes.json();
    expect(consumedJson.consumed).toBe(true);
    expect(consumedJson.grant.consumed).toBe(true);
    expect(consumedJson.grant.nonce).toBeNull();

    // 6. Replay must fail with 409 CONFLICT
    const replayRes = await POST(
      makePost(
        {
          action: "consume_grant",
          hostId: host.hostId,
          grantId: grant.grantId,
          nonce: grant.nonce,
        },
        aliceAuth,
      ),
    );
    expect(replayRes.status).toBe(409);
    const replayJson = await replayRes.json();
    expect(replayJson.error).toBe("GRANT_ALREADY_CONSUMED");
  });

  it("revoking a host increments generation, invalidates existing grants (403), and blocks new grants (403)", async () => {
    const aliceAuth = { Authorization: `Bearer ${jwtFor("user-alice")}` };

    const pairRes = await POST(
      makePost(
        { action: "pair", label: "local-box", runtimeKind: "local_paired" },
        aliceAuth,
      ),
    );
    const { host } = await pairRes.json();

    const issueRes = await POST(
      makePost(
        {
          action: "issue_grant",
          hostId: host.hostId,
          operation: "sync_prototype",
        },
        aliceAuth,
      ),
    );
    const { grant } = await issueRes.json();

    const revokeRes = await POST(
      makePost({ action: "revoke", hostId: host.hostId }, aliceAuth),
    );
    expect(revokeRes.status).toBe(200);
    const { host: revokedHost } = await revokeRes.json();
    expect(revokedHost.revoked).toBe(true);
    expect(revokedHost.generation).toBe(2);

    // Previously issued grant is now rejected with 403
    const consumeRes = await POST(
      makePost(
        {
          action: "consume_grant",
          hostId: host.hostId,
          grantId: grant.grantId,
          nonce: grant.nonce,
        },
        aliceAuth,
      ),
    );
    expect(consumeRes.status).toBe(403);
    const consumeJson = await consumeRes.json();
    expect(consumeJson.error).toBe("HOST_REVOKED");

    // Issuing a new grant on the revoked host is also rejected with 403
    const newIssueRes = await POST(
      makePost(
        {
          action: "issue_grant",
          hostId: host.hostId,
          operation: "sync_nema_presence",
        },
        aliceAuth,
      ),
    );
    expect(newIssueRes.status).toBe(403);
  });

  it("enforces strict cross-actor isolation (403 on revoke/issue/consume and empty GET)", async () => {
    const aliceAuth = { Authorization: `Bearer ${jwtFor("user-alice")}` };
    const bobAuth = { Authorization: `Bearer ${jwtFor("user-bob")}` };

    const pairRes = await POST(
      makePost(
        { action: "pair", label: "alice-host", runtimeKind: "windows_sandbox" },
        aliceAuth,
      ),
    );
    const { host } = await pairRes.json();

    const issueRes = await POST(
      makePost(
        {
          action: "issue_grant",
          hostId: host.hostId,
          operation: "probe_capabilities",
        },
        aliceAuth,
      ),
    );
    const { grant } = await issueRes.json();

    // Bob sees nothing on GET
    const bobGet = await GET(makeGet(bobAuth));
    expect(bobGet.status).toBe(200);
    const bobListed = await bobGet.json();
    expect(bobListed.hosts).toHaveLength(0);
    expect(bobListed.grants).toHaveLength(0);

    // Bob cannot issue, consume, or revoke on Alice's host
    const bobIssue = await POST(
      makePost(
        {
          action: "issue_grant",
          hostId: host.hostId,
          operation: "probe_capabilities",
        },
        bobAuth,
      ),
    );
    expect(bobIssue.status).toBe(403);

    const bobConsume = await POST(
      makePost(
        {
          action: "consume_grant",
          hostId: host.hostId,
          grantId: grant.grantId,
          nonce: grant.nonce,
        },
        bobAuth,
      ),
    );
    expect(bobConsume.status).toBe(403);

    const bobRevoke = await POST(
      makePost({ action: "revoke", hostId: host.hostId }, bobAuth),
    );
    expect(bobRevoke.status).toBe(403);
  });

  it("evicts flooding tenant hosts before evicting another tenant's host", async () => {
    const aliceAuth = { Authorization: `Bearer ${jwtFor("user-alice-host")}` };
    const bobAuth = { Authorization: `Bearer ${jwtFor("user-bob-host-flood")}` };

    const alicePair = await POST(
      makePost({ action: "pair", label: "alice-primary", runtimeKind: "local_paired" }, aliceAuth),
    );
    expect(alicePair.status).toBe(201);
    const aliceHostId = (await alicePair.json()).host.hostId;

    for (let i = 0; i < MAX_HOSTS; i++) {
      await POST(
        makePost({ action: "pair", label: `bob-${i}`, runtimeKind: "docker" }, bobAuth),
      );
    }

    const aliceList = await GET(makeGet(aliceAuth));
    const aliceJson = (await aliceList.json()) as { hosts: Array<{ hostId: string }> };
    expect(aliceJson.hosts.some((h) => h.hostId === aliceHostId)).toBe(true);
  });
});
