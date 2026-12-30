// SPDX-License-Identifier: MIT OR Apache-2.0
import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  _getMutableAuditChainForTests,
  _resetSecurityAuditLogForTests,
  recordSecurityAuditEvent,
  redactAuditValue,
  verifySecurityAuditChain,
} from "./securityAuditLog";
import { GET as auditGet, POST as auditPost } from "@/app/api/security/audit/route";
import { GET as lgGet, PUT as lgPut } from "@/app/api/langgraph/[worktreeId]/route";
import { GET as lgEventsGet } from "@/app/api/langgraph/[worktreeId]/events/route";
import { _resetLangGraphServerStoreForTests } from "@/app/api/langgraph/_store";
import { GET as inboxGet, POST as inboxPost } from "@/app/api/inbox/route";
import { _resetCoreApiStoresForTests } from "@/app/api/inbox/_store";
import { GET as magosGet } from "@/app/api/magos/route";
import { POST as rbacRolesPost } from "@/app/api/rbac/roles/route";
import { verifyJwtAndExtractClaims } from "@/app/api/providers/_shared/accountSession";
import { proxy } from "@/proxy";

function signTestJwt(payload: Record<string, unknown>, alg: string = "HS256"): string {
  const secret = crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
  const headerB64 = Buffer.from(JSON.stringify({ alg, typ: "JWT" }), "utf8").toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac("sha256", secret).update(signingInput).digest("base64url");
  return `${signingInput}.${sig}`;
}

function makeAuthHeaders(claims: {
  user_id: string;
  tenant_id: string;
  roles?: string[];
  platform_operator?: boolean;
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const jwt = signTestJwt({
    sub: claims.user_id,
    user_id: claims.user_id,
    tenant_id: claims.tenant_id,
    roles: claims.roles ?? ["user"],
    platform_operator: claims.platform_operator ?? false,
    iat: nowSec,
    exp: nowSec + 3600,
  });
  return { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" };
}

describe("Commercial-Grade Security: Tenant Isolation, Auth, Confidentiality & Tamper-Evident Audit", () => {
  beforeEach(() => {
    _resetSecurityAuditLogForTests();
    _resetLangGraphServerStoreForTests();
    _resetCoreApiStoresForTests();
  });

  it("maintains a valid SHA-256 hash chain and detects single-character payload tampering", () => {
    recordSecurityAuditEvent({
      tenantId: "ten-alpha",
      actorId: "usr-1",
      category: "auth",
      action: "session.login",
      outcome: "allow",
      resourceType: "session",
      resourceId: "sess-1",
    });
    recordSecurityAuditEvent({
      tenantId: "ten-alpha",
      actorId: "usr-1",
      category: "data_access",
      action: "work_item.update",
      outcome: "allow",
      resourceType: "work_item",
      resourceId: "wi-1",
    });

    const ok = verifySecurityAuditChain("ten-alpha");
    expect(ok.valid).toBe(true);
    expect(ok.checkedCount).toBe(2);

    // Simulate adversarial tampering in-place
    const rawChain = _getMutableAuditChainForTests("ten-alpha")!;
    rawChain[0].action = "session.forged";

    const tampered = verifySecurityAuditChain("ten-alpha");
    expect(tampered.valid).toBe(false);
    expect(tampered.brokenAtSeq).toBe(1);
    expect(tampered.reason).toBe("payload_hash_tampered");
  });

  it("redacts secrets, API keys, bearer tokens, and strips prototype-pollution keys from audit payloads", () => {
    const cleaned = redactAuditValue({
      apiKey: "sk-live-secret-1234567890abcdef",
      authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig",
      note: "leaked ghp_1234567890abcdefghij and AIzaSyA12345678901234567890",
      safeField: "ok",
      __proto__: { polluted: true },
    }) as Record<string, unknown>;

    expect(cleaned.apiKey).toBe("[REDACTED]");
    expect(cleaned.authorization).toBe("[REDACTED]");
    expect(String(cleaned.note)).not.toContain("ghp_");
    expect(String(cleaned.note)).not.toContain("AIza");
    expect(cleaned.safeField).toBe("ok");
    expect(Object.prototype.hasOwnProperty.call(cleaned, "__proto__")).toBe(false);
  });

  it("enforces fail-closed auth, RBAC self-vs-tenant scoping, and cross-tenant 403 denial on /api/security/audit", async () => {
    // Unauthenticated -> 401
    const unauth = await auditGet(new NextRequest("http://localhost:3000/api/security/audit"));
    expect(unauth.status).toBe(401);

    const tenAUser1 = makeAuthHeaders({ user_id: "usr-a1", tenant_id: "ten-a", roles: ["user"] });
    const tenAUser2 = makeAuthHeaders({ user_id: "usr-a2", tenant_id: "ten-a", roles: ["user"] });
    const tenAAdmin = makeAuthHeaders({
      user_id: "usr-admin",
      tenant_id: "ten-a",
      roles: ["tenant_admin"],
    });

    await auditPost(
      new NextRequest("http://localhost:3000/api/security/audit", {
        method: "POST",
        headers: tenAUser1,
        body: JSON.stringify({
          category: "data_access",
          action: "doc.read",
          outcome: "allow",
          resourceType: "doc",
          resourceId: "d-1",
        }),
      }),
    );
    await auditPost(
      new NextRequest("http://localhost:3000/api/security/audit", {
        method: "POST",
        headers: tenAUser2,
        body: JSON.stringify({
          category: "data_access",
          action: "doc.write",
          outcome: "allow",
          resourceType: "doc",
          resourceId: "d-2",
        }),
      }),
    );

    // Non-admin user sees ONLY their own events (scope = "self")
    const selfRes = await auditGet(
      new NextRequest("http://localhost:3000/api/security/audit", { headers: tenAUser1 }),
    );
    expect(selfRes.status).toBe(200);
    const selfJson = await selfRes.json();
    expect(selfJson.scope).toBe("self");
    expect(selfJson.events).toHaveLength(1);
    expect(selfJson.events[0].actorId).toBe("usr-a1");
    expect(selfJson.chainVerification.valid).toBe(true);

    // Tenant admin sees full tenant chain (scope = "tenant")
    const adminRes = await auditGet(
      new NextRequest("http://localhost:3000/api/security/audit", { headers: tenAAdmin }),
    );
    const adminJson = await adminRes.json();
    expect(adminJson.scope).toBe("tenant");
    expect(adminJson.events).toHaveLength(2);

    // Cross-tenant query -> 403 CROSS_TENANT_FORBIDDEN + audited!
    const crossRes = await auditGet(
      new NextRequest("http://localhost:3000/api/security/audit?tenantId=ten-b", {
        headers: tenAAdmin,
      }),
    );
    expect(crossRes.status).toBe(403);
    const afterCross = await (
      await auditGet(
        new NextRequest("http://localhost:3000/api/security/audit", { headers: tenAAdmin }),
      )
    ).json();
    expect(
      afterCross.events.some(
        (e: { action: string; outcome: string }) =>
          e.action === "audit.cross_tenant_read_denied" && e.outcome === "deny",
      ),
    ).toBe(true);
  });

  it("enforces strict authentication, actor binding, and cross-tenant isolation on /api/langgraph and SSE", async () => {
    // Unauthenticated GET/PUT/SSE -> 401
    expect(
      (
        await lgGet(new NextRequest("http://localhost:3000/api/langgraph/wt-shared"), {
          params: Promise.resolve({ worktreeId: "wt-shared" }),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await lgEventsGet(new NextRequest("http://localhost:3000/api/langgraph/wt-shared/events"), {
          params: Promise.resolve({ worktreeId: "wt-shared" }),
        })
      ).status,
    ).toBe(401);

    const tenA = makeAuthHeaders({ user_id: "usr-a", tenant_id: "ten-a" });
    const tenB = makeAuthHeaders({ user_id: "usr-b", tenant_id: "ten-b" });

    // Tenant A commits with spoofed actorId -> must bind to verified `usr-a`
    const putA = await lgPut(
      new NextRequest("http://localhost:3000/api/langgraph/wt-shared", {
        method: "PUT",
        headers: tenA,
        body: JSON.stringify({
          baseVersion: 0,
          actorId: "spoofed-admin",
          graph: { id: "g1", name: "Secret A", threadId: "t1", stateSchema: {}, initialState: {}, nodes: [], edges: [] },
        }),
      }),
      { params: Promise.resolve({ worktreeId: "wt-shared" }) },
    );
    expect(putA.status).toBe(200);
    const recA = (await putA.json()).record;
    expect(recA.actorId).toBe("usr-a");

    // Tenant B reading the exact same worktreeId gets null (zero cross-tenant bleed)
    const getB = await lgGet(
      new NextRequest("http://localhost:3000/api/langgraph/wt-shared", { headers: tenB }),
      { params: Promise.resolve({ worktreeId: "wt-shared" }) },
    );
    expect(getB.status).toBe(200);
    expect(await getB.json()).toEqual({ record: null });
  });

  it("isolates /api/inbox items per (tenantId, actorId) even for the same user switching tenants", async () => {
    const userInTenA = makeAuthHeaders({ user_id: "usr-same", tenant_id: "ten-personal" });
    const userInTenB = makeAuthHeaders({ user_id: "usr-same", tenant_id: "ten-enterprise" });

    const createdA = await inboxPost(
      new NextRequest("http://localhost:3000/api/inbox", {
        method: "POST",
        headers: userInTenA,
        body: JSON.stringify({ action: "create", type: "mention", title: "Personal Secret" }),
      }),
    );
    expect(createdA.status).toBe(201);

    const listB = await inboxGet(
      new NextRequest("http://localhost:3000/api/inbox?filter=all", { headers: userInTenB }),
    );
    const jsonB = await listB.json();
    expect(jsonB.items).toHaveLength(0);
  });

  it("hardens JWT validation (rejects alg=none, future nbf, expired exp, oversized token) and edge proxy", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    // alg=none rejected
    expect(
      verifyJwtAndExtractClaims(
        signTestJwt({ sub: "u1", exp: nowSec + 3600 }, "none"),
      ),
    ).toBeNull();
    // future nbf rejected
    expect(
      verifyJwtAndExtractClaims(
        signTestJwt({ sub: "u1", nbf: nowSec + 3600, exp: nowSec + 7200 }),
      ),
    ).toBeNull();
    // expired rejected
    expect(
      verifyJwtAndExtractClaims(signTestJwt({ sub: "u1", exp: nowSec - 10 })),
    ).toBeNull();
    // oversized rejected
    expect(verifyJwtAndExtractClaims("a".repeat(9000))).toBeNull();

    // Edge proxy rejects tampered/expired star_session even if star_auth_exp is forged in the future
    const forgedReq = new NextRequest("http://localhost:3000/kanban", {
      headers: {
        cookie: `star_auth_exp=${Date.now() + 86_400_000}; star_session=forged.bad.jwt`,
      },
    });
    const proxyRes = await proxy(forgedReq);
    expect(proxyRes.status).toBe(307);
    expect(proxyRes.headers.get("location")).toContain("/login");

    // Edge proxy cryptographically rejects HS256 JWT signed with wrong secret when STAR_SESSION_SECRET is set
    const prevSecret = process.env.STAR_SESSION_SECRET;
    process.env.STAR_SESSION_SECRET = "correct-edge-secret";
    try {
      const badSigJwt = signTestJwt({ sub: "u1", user_id: "u1", exp: nowSec + 3600 });
      const badSigReq = new NextRequest("http://localhost:3000/kanban", {
        headers: { cookie: `star_session=${badSigJwt}` },
      });
      const badSigRes = await proxy(badSigReq);
      expect(badSigRes.status).toBe(307);
    } finally {
      if (prevSecret === undefined) delete process.env.STAR_SESSION_SECRET;
      else process.env.STAR_SESSION_SECRET = prevSecret;
    }
  });

  it("blocks non-admin users from forging server-authoritative audit categories on POST /api/security/audit", async () => {
    const userHeaders = makeAuthHeaders({ user_id: "usr-std", tenant_id: "ten-z", roles: ["user"] });
    const forged = await auditPost(
      new NextRequest("http://localhost:3000/api/security/audit", {
        method: "POST",
        headers: userHeaders,
        body: JSON.stringify({
          category: "admin_ops",
          action: "forged.privilege",
          outcome: "allow",
          resourceType: "tenant",
          resourceId: "ten-z",
        }),
      }),
    );
    expect(forged.status).toBe(403);
  });

  it("blocks unauthenticated/malicious /api/magos calls and non-admin /api/rbac/roles writes", async () => {
    // Unauthenticated magos -> 401
    expect((await magosGet(new Request("http://localhost:3000/api/magos?cmd=list"))).status).toBe(401);

    const userHeaders = makeAuthHeaders({ user_id: "usr-1", tenant_id: "ten-1", roles: ["user"] });
    // Path traversal -> 400
    const badPath = await magosGet(
      new Request("http://localhost:3000/api/magos?cmd=list&repo=..%2F..%2Fetc", {
        headers: userHeaders,
      }),
    );
    expect(badPath.status).toBe(400);

    // Non-admin RBAC write -> 403
    const rbacDenied = await rbacRolesPost(
      new NextRequest("http://localhost:3000/api/rbac/roles", {
        method: "POST",
        headers: userHeaders,
        body: JSON.stringify({ name: "super" }),
      }),
    );
    expect(rbacDenied.status).toBe(403);
  });
});
