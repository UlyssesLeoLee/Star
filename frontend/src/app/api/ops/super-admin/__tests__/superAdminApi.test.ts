import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  signStarWebSessionJwt,
} from "@/app/api/providers/_shared/accountSession";
import { GET, POST } from "../route";
import { _resetSuperAdminStoreForTests, MAX_AUDIT_TRAIL_ENTRIES } from "../_store";

function signStarJwt(payload: Record<string, unknown>): string {
  const configured = process.env.STAR_SESSION_SECRET?.trim();
  const secret =
    configured ||
    crypto.createHash("sha256").update("STAR:star-local-dev-session-secret").digest("hex");
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: "usr-test",
      user_id: "usr-test",
      iat: nowSec,
      exp: nowSec + 3600,
      roles: ["member"],
      platform_operator: false,
      ...payload,
    }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");
  return `${headerB64}.${payloadB64}.${sig}`;
}

function makeGet(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/ops/super-admin", {
    method: "GET",
    headers,
  });
}

function makePost(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/ops/super-admin", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const superAdminGoogleJwt = () =>
  signStarJwt({
    sub: "usr-lidian",
    user_id: "usr-lidian",
    email: "lidian727@gmail.com",
    iss: "https://api.star.local",
    auth_provider: "google",
    roles: ["tenant_admin", "user"],
    platform_operator: false,
  });

const platformOperatorJwt = () =>
  signStarJwt({
    sub: "usr-operator",
    user_id: "usr-operator",
    email: "ops-grant@star.local",
    roles: ["member"],
    platform_operator: true,
  });

beforeEach(() => {
  _resetSuperAdminStoreForTests();
});

describe("/api/ops/super-admin fail-closed governance API", () => {
  it("returns 401 UNAUTHORIZED when unauthenticated or JWT signature is invalid", async () => {
    const expiredJwt = signStarJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    for (const headers of [
      {},
      { Authorization: "Bearer header.payload.forged" },
      { Cookie: `star_session=${expiredJwt}` },
    ]) {
      expect((await GET(makeGet(headers))).status).toBe(401);
      expect(
        (
          await POST(
            makePost({ action: "update_platform_controls", maintenanceMode: true }, headers),
          )
        ).status,
      ).toBe(401);
    }
  });

  it("returns 403 FORBIDDEN_SUPER_ADMIN for member, tenant_admin, other@gmail.com, and doubao-work spoof", async () => {
    const memberJwt = signStarJwt({ user_id: "usr-m", roles: ["member"] });
    const tenantAdminJwt = signStarJwt({
      user_id: "usr-ta",
      email: "admin@tenant.local",
      roles: ["tenant_admin", "owner"],
      auth_provider: "google",
      iss: "https://api.star.local",
    });
    const otherGoogleJwt = signStarJwt({
      user_id: "usr-other",
      email: "other@gmail.com",
      roles: ["tenant_admin"],
      auth_provider: "google",
      iss: "https://api.star.local",
      email_verified: true,
    });
    const doubaoSpoofJwt = signStarWebSessionJwt(
      {
        accountId: "dbw-spoof",
        accountName: "lidian727@gmail.com",
        workspaceName: "Spoof",
        authMode: "local_oauth",
        baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC,
    );

    for (const jwt of [memberJwt, tenantAdminJwt, otherGoogleJwt, doubaoSpoofJwt]) {
      const getRes = await GET(makeGet({ Authorization: `Bearer ${jwt}` }));
      expect(getRes.status).toBe(403);
      expect((await getRes.json()).error).toBe("FORBIDDEN_SUPER_ADMIN");

      const postRes = await POST(
        makePost(
          { action: "update_platform_controls", maintenanceMode: true },
          { Cookie: `star_session=${jwt}` },
        ),
      );
      expect(postRes.status).toBe(403);
      expect((await postRes.json()).error).toBe("FORBIDDEN_SUPER_ADMIN");
    }
  });

  it("allows verified lidian727@gmail.com and platform_operator to read governance snapshot", async () => {
    delete (globalThis as Record<string, unknown>).__starSuperAdminGovernanceStoreV1;
    const res1 = await GET(makeGet({ Authorization: `Bearer ${superAdminGoogleJwt()}` }));
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.operator.email).toBe("lidian727@gmail.com");
    expect(json1.operator.verificationSource).toBe("verified_oidc_super_admin");
    expect(json1.operator.isPrimarySuperAdmin).toBe(true);
    expect(json1.tenants).toHaveLength(4);
    expect(json1.users).toHaveLength(4);
    expect(json1.apps).toHaveLength(5);
    expect(json1.platformControls.regressionMinCoveragePct).toBe(95);
    expect(json1.auditTrail).toEqual([]);

    const noEmailOpJwt = signStarJwt({
      sub: "usr-op-no-email",
      user_id: "usr-op-no-email",
      roles: ["member"],
      platform_operator: true,
    });
    const res2 = await GET(makeGet({ Cookie: `star_session=${noEmailOpJwt}` }));
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.operator.email).toBeNull();
    expect(json2.operator.verificationSource).toBe("platform_operator_grant");
    expect(json2.operator.platformOperator).toBe(true);
  });

  it("mutates tenant quotas and tenant status with validation and 404 checks", async () => {
    const auth = { Authorization: `Bearer ${superAdminGoogleJwt()}` };

    const quotaRes = await POST(
      makePost(
        {
          action: "update_tenant_quota",
          tenantId: "ten-physis",
          concurrentRunLimit: 42,
          storageLimitGb: 512,
        },
        auth,
      ),
    );
    expect(quotaRes.status).toBe(200);
    const quotaJson = await quotaRes.json();
    const physis = quotaJson.tenants.find((t: { id: string }) => t.id === "ten-physis");
    expect(physis.concurrentRunLimit).toBe(42);
    expect(physis.storageLimitGb).toBe(512);
    expect(quotaJson.auditEntry.action).toBe("update_tenant_quota");

    const suspendRes = await POST(
      makePost({ action: "toggle_tenant_status", tenantId: "ten-stargate", status: "suspended" }, auth),
    );
    expect(suspendRes.status).toBe(200);
    expect(
      (await suspendRes.json()).tenants.find((t: { id: string }) => t.id === "ten-stargate").status,
    ).toBe("suspended");

    expect(
      (
        await POST(
          makePost(
            { action: "update_tenant_quota", tenantId: "ten-physis", concurrentRunLimit: 0, storageLimitGb: 10 },
            auth,
          ),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost(
            { action: "update_tenant_quota", tenantId: "ten-missing", concurrentRunLimit: 5, storageLimitGb: 50 },
            auth,
          ),
        )
      ).status,
    ).toBe(404);
    expect(
      (await POST(makePost({ action: "toggle_tenant_status", tenantId: "ten-stargate", status: "bad" }, auth)))
        .status,
    ).toBe(400);
    expect(
      (await POST(makePost({ action: "toggle_tenant_status", tenantId: "ten-missing", status: "active" }, auth)))
        .status,
    ).toBe(404);
  });

  it("enforces 409 anti-lockout protection on lidian727@gmail.com and supports grant/revoke/status for others", async () => {
    const auth = { Authorization: `Bearer ${superAdminGoogleJwt()}` };

    // Grant operator to Ulysses first so lidian727 is NOT the sole operator
    const grantRes = await POST(
      makePost({ action: "grant_operator", userId: "usr-ulysses" }, auth),
    );
    expect(grantRes.status).toBe(200);
    const grantJson = await grantRes.json();
    expect(grantJson.summary.activeOperators).toBe(2);

    // Primary super-admin lidian727@gmail.com STILL cannot be revoked or suspended
    const revokePrimary = await POST(
      makePost({ action: "revoke_operator", userId: "usr-superadmin-lidian727" }, auth),
    );
    expect(revokePrimary.status).toBe(409);
    expect((await revokePrimary.json()).error).toBe("LAST_OPERATOR_PROTECTED");

    const suspendPrimary = await POST(
      makePost(
        { action: "toggle_user_status", userId: "usr-superadmin-lidian727", status: "suspended" },
        auth,
      ),
    );
    expect(suspendPrimary.status).toBe(409);
    expect((await suspendPrimary.json()).error).toBe("PRIMARY_SUPER_ADMIN_PROTECTED");

    // Non-primary operator Ulysses can be revoked back to tenant_admin
    const revokeUlysses = await POST(
      makePost({ action: "revoke_operator", userId: "usr-ulysses" }, auth),
    );
    expect(revokeUlysses.status).toBe(200);
    const ulysses = (await revokeUlysses.json()).users.find(
      (u: { id: string }) => u.id === "usr-ulysses",
    );
    expect(ulysses.role).toBe("tenant_admin");

    // Suspend & restore regular user
    const suspendLin = await POST(
      makePost({ action: "toggle_user_status", userId: "usr-lin", status: "suspended" }, auth),
    );
    expect(suspendLin.status).toBe(200);
    expect(
      (await suspendLin.json()).users.find((u: { id: string }) => u.id === "usr-lin").status,
    ).toBe("suspended");

    expect((await POST(makePost({ action: "grant_operator", userId: "" }, auth))).status).toBe(400);
    expect((await POST(makePost({ action: "grant_operator", userId: "usr-none" }, auth))).status).toBe(404);
    expect(
      (await POST(makePost({ action: "toggle_user_status", userId: "usr-lin", status: "bad" }, auth))).status,
    ).toBe(400);
    expect(
      (await POST(makePost({ action: "toggle_user_status", userId: "usr-none", status: "active" }, auth))).status,
    ).toBe(404);
  });

  it("updates platform controls, app canary weight / promotion / rollback, and rejects malformed payloads", async () => {
    const auth = { Authorization: `Bearer ${superAdminGoogleJwt()}` };

    const ctrlRes = await POST(
      makePost(
        {
          action: "update_platform_controls",
          maintenanceMode: true,
          teamCreationEnabled: false,
          hotUpdateChannel: "canary",
          regressionMinCoveragePct: 98,
          maxConcurrentRunsPerTenant: 30,
          reason: "release freeze",
        },
        auth,
      ),
    );
    expect(ctrlRes.status).toBe(200);
    const ctrlJson = await ctrlRes.json();
    expect(ctrlJson.platformControls).toMatchObject({
      maintenanceMode: true,
      teamCreationEnabled: false,
      hotUpdateChannel: "canary",
      regressionMinCoveragePct: 98,
      maxConcurrentRunsPerTenant: 30,
    });

    // Canary step -> step update while already canary -> promote 100% -> rollback -> zero reset
    const canary30 = await POST(
      makePost(
        { action: "trigger_app_canary", appName: "star-api-rest", canaryWeight: 30 },
        auth,
      ),
    );
    expect(canary30.status).toBe(200);
    expect(
      (await canary30.json()).apps.find((a: { appName: string }) => a.appName === "star-api-rest")
        .status,
    ).toBe("canary");

    const canary60 = await POST(
      makePost(
        { action: "trigger_app_canary", appName: "star-api-rest", canaryWeight: 60 },
        auth,
      ),
    );
    expect(canary60.status).toBe(200);

    const canary100 = await POST(
      makePost(
        {
          action: "trigger_app_canary",
          appName: "star-api-rest",
          canaryWeight: 100,
          targetVersion: "0.4.3",
        },
        auth,
      ),
    );
    expect(canary100.status).toBe(200);
    const promoted = (await canary100.json()).apps.find(
      (a: { appName: string }) => a.appName === "star-api-rest",
    );
    expect(promoted.currentVersion).toBe("0.4.3");
    expect(promoted.canaryWeight).toBe(100);
    expect(promoted.status).toBe("healthy");

    const rollback = await POST(
      makePost(
        {
          action: "rollback_app_release",
          appName: "star-api-rest",
          reason: "canary regression detected",
        },
        auth,
      ),
    );
    expect(rollback.status).toBe(200);
    const rolled = (await rollback.json()).apps.find(
      (a: { appName: string }) => a.appName === "star-api-rest",
    );
    expect(rolled.currentVersion).toBe("0.4.2");
    expect(rolled.canaryWeight).toBe(0);
    expect(rolled.status).toBe("rolled_back");

    // Rollback when previousVersion === currentVersion (already at baseline)
    const rollback2 = await POST(
      makePost({ action: "rollback_app_release", appName: "star-api-rest" }, auth),
    );
    expect(rollback2.status).toBe(200);

    const canaryZero = await POST(
      makePost(
        {
          action: "trigger_app_canary",
          appName: "star-api-rest",
          canaryWeight: 0,
        },
        auth,
      ),
    );
    expect(canaryZero.status).toBe(200);

    const canaryZeroWithTarget = await POST(
      makePost(
        {
          action: "trigger_app_canary",
          appName: "star-api-rest",
          canaryWeight: 0,
          targetVersion: "0.4.4",
        },
        auth,
      ),
    );
    expect(canaryZeroWithTarget.status).toBe(200);

    // Invalid inputs
    expect((await POST(makePost("{bad-json", auth))).status).toBe(400);
    expect((await POST(makePost(["not-an-object"], auth))).status).toBe(400);
    expect((await POST(makePost({ action: "unknown_op" }, auth))).status).toBe(400);
    expect((await POST(makePost({ action: "update_platform_controls" }, auth))).status).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "update_platform_controls", maintenanceMode: "true" }, auth),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "update_platform_controls", teamCreationEnabled: 123 }, auth),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "update_platform_controls", hotUpdateChannel: "nightly" }, auth),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "update_platform_controls", regressionMinCoveragePct: 101 }, auth),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "update_platform_controls", maxConcurrentRunsPerTenant: 0 }, auth),
        )
      ).status,
    ).toBe(400);
    expect((await POST(makePost({ action: "trigger_app_canary", appName: "" }, auth))).status).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "trigger_app_canary", appName: "star-api-rest", canaryWeight: 105 }, auth),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost(
            { action: "trigger_app_canary", appName: "star-api-rest", canaryWeight: 10, targetVersion: "" },
            auth,
          ),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          makePost({ action: "trigger_app_canary", appName: "missing-app", canaryWeight: 10 }, auth),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await POST(
          makePost({ action: "trigger_app_canary", appName: "star-bff", canaryWeight: 10 }, auth),
        )
      ).status,
    ).toBe(400);
    expect((await POST(makePost({ action: "rollback_app_release", appName: "" }, auth))).status).toBe(400);
    expect(
      (await POST(makePost({ action: "rollback_app_release", appName: "missing-app" }, auth))).status,
    ).toBe(404);
  });

  it("caps auditTrail at MAX_AUDIT_TRAIL_ENTRIES", async () => {
    const auth = { Authorization: `Bearer ${superAdminGoogleJwt()}` };
    let lastJson: { auditTrail: unknown[] } | null = null;
    for (let i = 0; i < MAX_AUDIT_TRAIL_ENTRIES + 5; i++) {
      const res = await POST(
        makePost(
          {
            action: "update_platform_controls",
            maintenanceMode: i % 2 === 0,
          },
          auth,
        ),
      );
      lastJson = (await res.json()) as { auditTrail: unknown[] };
    }
    expect(lastJson?.auditTrail.length).toBe(MAX_AUDIT_TRAIL_ENTRIES);
  });
});
