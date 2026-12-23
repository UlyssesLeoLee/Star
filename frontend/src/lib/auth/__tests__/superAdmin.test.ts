import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  DOUBAO_WORK_SPEC,
  signStarWebSessionJwt,
  verifyJwtAndExtractClaims,
  type VerifiedActorClaims,
} from "@/app/api/providers/_shared/accountSession";
import { forbiddenSuperAdminResponse } from "@/app/api/providers/_shared/apiHelpers";
import { isSuperAdminSession, type StarSession } from "@/lib/auth";
import {
  getConfiguredSuperAdminEmails,
  getSuperAdminVerificationSource,
  hasSuperAdminAccess,
  PRIMARY_SUPER_ADMIN_EMAIL,
} from "../superAdmin";

function makeSession(payloadOverrides: Partial<StarSession["payload"]>): StarSession {
  return {
    token: "header.payload.sig",
    isAdmin: payloadOverrides.platform_operator === true,
    payload: {
      sub: "usr-1",
      iss: "https://api.star.local",
      aud: "star-web",
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      tenant_id: "ten-1",
      user_id: "usr-1",
      roles: ["member"],
      scope: "read write",
      ...payloadOverrides,
    },
  };
}

function signHs256Jwt(payload: Record<string, unknown>): string {
  const secret = crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
  const hdr = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", process.env.STAR_SESSION_SECRET?.trim() || secret)
    .update(`${hdr}.${body}`)
    .digest("base64url");
  return `${hdr}.${body}.${sig}`;
}

const originalSuperAdminEnv = process.env.STAR_SUPER_ADMIN_EMAILS;
const originalPubPem = process.env.JWT_PUBLIC_KEY_PEM;

afterEach(() => {
  if (originalSuperAdminEnv === undefined) {
    delete process.env.STAR_SUPER_ADMIN_EMAILS;
  } else {
    process.env.STAR_SUPER_ADMIN_EMAILS = originalSuperAdminEnv;
  }
  if (originalPubPem === undefined) {
    delete process.env.JWT_PUBLIC_KEY_PEM;
  } else {
    process.env.JWT_PUBLIC_KEY_PEM = originalPubPem;
  }
});

describe("Super-Admin Authorization (src/lib/auth/superAdmin.ts)", () => {
  it("defaults configured super-admin allowlist to lidian727@gmail.com and parses env overrides", () => {
    expect(PRIMARY_SUPER_ADMIN_EMAIL).toBe("lidian727@gmail.com");

    delete process.env.STAR_SUPER_ADMIN_EMAILS;
    expect(getConfiguredSuperAdminEmails()).toEqual(["lidian727@gmail.com"]);

    process.env.STAR_SUPER_ADMIN_EMAILS = "   ";
    expect(getConfiguredSuperAdminEmails()).toEqual(["lidian727@gmail.com"]);

    process.env.STAR_SUPER_ADMIN_EMAILS = " , , ";
    expect(getConfiguredSuperAdminEmails()).toEqual(["lidian727@gmail.com"]);

    process.env.STAR_SUPER_ADMIN_EMAILS =
      "  LiDian727@Gmail.com , ops-backup@star.local, lidian727@gmail.com ";
    expect(getConfiguredSuperAdminEmails()).toEqual([
      "lidian727@gmail.com",
      "ops-backup@star.local",
    ]);
  });

  it("fails closed for null, undefined, ordinary members, workspace admins, and random Google users", () => {
    expect(hasSuperAdminAccess(null)).toBe(false);
    expect(hasSuperAdminAccess(undefined)).toBe(false);
    expect(getSuperAdminVerificationSource(null)).toBe("none");

    const memberClaims: VerifiedActorClaims = {
      actorId: "usr-member",
      roles: ["member", "user"],
      platformOperator: false,
      email: "member@star.local",
      issuer: "https://api.star.local",
      authProvider: "google",
      emailVerified: true,
    };
    expect(hasSuperAdminAccess(memberClaims)).toBe(false);
    expect(getSuperAdminVerificationSource(memberClaims)).toBe("none");

    const workspaceAdminClaims: VerifiedActorClaims = {
      actorId: "usr-tenant-admin",
      roles: ["tenant_admin", "owner", "admin"],
      platformOperator: false,
      email: "owner@company.com",
      issuer: "https://api.star.local",
      authProvider: "google",
      emailVerified: true,
    };
    expect(hasSuperAdminAccess(workspaceAdminClaims)).toBe(false);

    const otherGoogleClaims: VerifiedActorClaims = {
      actorId: "usr-random-google",
      roles: ["tenant_admin", "user"],
      platformOperator: false,
      email: "other@gmail.com",
      issuer: "https://api.star.local",
      authProvider: "google",
      emailVerified: true,
    };
    expect(hasSuperAdminAccess(otherGoogleClaims)).toBe(false);

    const missingEmailClaims: VerifiedActorClaims = {
      actorId: "usr-no-email",
      roles: ["admin"],
      platformOperator: false,
      issuer: "https://api.star.local",
      authProvider: "google",
    };
    expect(hasSuperAdminAccess(missingEmailClaims)).toBe(false);
  });

  it("rejects spoofable doubao-work/workbuddy OAuth display names and explicit emailVerified=false", () => {
    const spoofedDoubaoJwt = signStarWebSessionJwt(
      {
        accountId: "spoof-1",
        accountName: "lidian727@gmail.com",
        workspaceName: "SpoofWS",
        authMode: "local_oauth",
        baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC,
    );
    const spoofedClaims = verifyJwtAndExtractClaims(spoofedDoubaoJwt);
    expect(spoofedClaims).not.toBeNull();
    expect(spoofedClaims?.email).toBe("lidian727@gmail.com");
    expect(spoofedClaims?.issuer).toBe("star-web-oauth");
    expect(spoofedClaims?.authProvider).toBe("doubao-work");
    expect(hasSuperAdminAccess(spoofedClaims)).toBe(false);

    const explicitUnverified: VerifiedActorClaims = {
      actorId: "usr-unverified",
      roles: ["tenant_admin"],
      platformOperator: false,
      email: "lidian727@gmail.com",
      authProvider: "google",
      issuer: "https://api.star.local",
      emailVerified: false,
    };
    expect(hasSuperAdminAccess(explicitUnverified)).toBe(false);
  });

  it("grants super-admin access for verified lidian727@gmail.com and platform_operator grants", () => {
    const platformOpFlag: VerifiedActorClaims = {
      actorId: "usr-op-flag",
      roles: ["member"],
      platformOperator: true,
    };
    expect(hasSuperAdminAccess(platformOpFlag)).toBe(true);
    expect(getSuperAdminVerificationSource(platformOpFlag)).toBe("platform_operator_grant");

    const platformOpRole: VerifiedActorClaims = {
      actorId: "usr-op-role",
      roles: [" PLATFORM_OPERATOR "],
      platformOperator: false,
    };
    expect(hasSuperAdminAccess(platformOpRole)).toBe(true);
    expect(getSuperAdminVerificationSource(platformOpRole)).toBe("platform_operator_grant");

    const googleSuperAdmin: VerifiedActorClaims = {
      actorId: "usr-lidian",
      roles: ["tenant_admin", "user"],
      platformOperator: false,
      email: "LiDian727@Gmail.COM",
      authProvider: "google",
    };
    expect(hasSuperAdminAccess(googleSuperAdmin)).toBe(true);
    expect(getSuperAdminVerificationSource(googleSuperAdmin)).toBe("verified_oidc_super_admin");

    const backendIssuerSuperAdmin: VerifiedActorClaims = {
      actorId: "usr-lidian-2",
      roles: ["member"],
      platformOperator: false,
      email: "lidian727@gmail.com",
      issuer: "https://api.star.local",
    };
    expect(hasSuperAdminAccess(backendIssuerSuperAdmin)).toBe(true);

    const emailVerifiedClaim: VerifiedActorClaims = {
      actorId: "usr-lidian-3",
      roles: ["member"],
      platformOperator: false,
      email: "lidian727@gmail.com",
      emailVerified: true,
    };
    expect(hasSuperAdminAccess(emailVerifiedClaim)).toBe(true);
  });

  it("extracts email, issuer, authProvider, and emailVerified from HS256 and RS256 verified JWTs", () => {
    const now = Math.floor(Date.now() / 1000);
    const hsJwt = signHs256Jwt({
      sub: "usr-lidian",
      user_id: "usr-lidian",
      email: "lidian727@gmail.com",
      iss: "https://api.star.local",
      auth_provider: "google",
      email_verified: true,
      roles: ["tenant_admin"],
      platform_operator: false,
      exp: now + 3600,
    });
    const hsClaims = verifyJwtAndExtractClaims(hsJwt);
    expect(hsClaims).toEqual({
      actorId: "usr-lidian",
      roles: ["tenant_admin"],
      platformOperator: false,
      email: "lidian727@gmail.com",
      issuer: "https://api.star.local",
      authProvider: "google",
      emailVerified: true,
    });
    expect(hasSuperAdminAccess(hsClaims)).toBe(true);

    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    process.env.JWT_PUBLIC_KEY_PEM = publicKey;

    const rsHeader = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const rsPayload = Buffer.from(
      JSON.stringify({
        sub: "usr-rs-lidian",
        email: "lidian727@gmail.com",
        iss: "https://api.star.local",
        auth_provider: "google",
        roles: ["member"],
        platform_operator: false,
        exp: now + 3600,
      }),
    ).toString("base64url");
    const rsSig = crypto
      .sign("RSA-SHA256", Buffer.from(`${rsHeader}.${rsPayload}`, "utf8"), privateKey)
      .toString("base64url");
    const rsClaims = verifyJwtAndExtractClaims(`${rsHeader}.${rsPayload}.${rsSig}`);
    expect(hasSuperAdminAccess(rsClaims)).toBe(true);
    expect(rsClaims?.issuer).toBe("https://api.star.local");
  });

  it("matches client-side isSuperAdminSession UX gate and forbiddenSuperAdminResponse helper", async () => {
    expect(isSuperAdminSession(null)).toBe(false);
    expect(isSuperAdminSession(makeSession({ platform_operator: true }))).toBe(true);
    expect(isSuperAdminSession(makeSession({ roles: ["platform_operator"] }))).toBe(true);
    expect(
      isSuperAdminSession(
        makeSession({ email: "lidian727@gmail.com", auth_provider: "google" }),
      ),
    ).toBe(true);
    expect(
      isSuperAdminSession(
        makeSession({ email: "lidian727@gmail.com", iss: "https://api.star.local" }),
      ),
    ).toBe(true);
    expect(
      isSuperAdminSession(
        makeSession({
          email: "lidian727@gmail.com",
          iss: "star-web-oauth",
          auth_provider: "doubao-work",
        }),
      ),
    ).toBe(false);
    expect(
      isSuperAdminSession(
        makeSession({
          email: "lidian727@gmail.com",
          auth_provider: "google",
          email_verified: false,
        }),
      ),
    ).toBe(false);
    expect(
      isSuperAdminSession(
        makeSession({
          roles: ["tenant_admin"],
          email: "other@gmail.com",
          auth_provider: "google",
        }),
      ),
    ).toBe(false);

    const res = forbiddenSuperAdminResponse("custom denied");
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({
      error: "FORBIDDEN_SUPER_ADMIN",
      message: "custom denied",
    });
  });
});
