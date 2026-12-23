// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/auth/superAdmin.ts
//
// Fail-closed Super-Admin authorization for Star Ops Console (`/ops` and `/api/ops/super-admin`).
// Only verified `platform_operator` grants or verified OIDC/backend identities matching
// `STAR_SUPER_ADMIN_EMAILS` (default: `lidian727@gmail.com`) are granted super-admin access.

import type { VerifiedActorClaims } from "@/app/api/providers/_shared/accountSession";

export const PRIMARY_SUPER_ADMIN_EMAIL = "lidian727@gmail.com";

export type SuperAdminVerificationSource =
  | "platform_operator_grant"
  | "verified_oidc_super_admin"
  | "none";

/**
 * Reads `process.env.STAR_SUPER_ADMIN_EMAILS` (comma-separated, trimmed lowercase),
 * defaulting cleanly to `["lidian727@gmail.com"]`.
 */
export function getConfiguredSuperAdminEmails(): string[] {
  const raw =
    typeof process !== "undefined" ? process.env?.STAR_SUPER_ADMIN_EMAILS?.trim() : undefined;
  if (!raw) {
    return [PRIMARY_SUPER_ADMIN_EMAIL];
  }
  const parsed = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [PRIMARY_SUPER_ADMIN_EMAIL];
}

function isVerifiedIdentitySource(claims: VerifiedActorClaims): boolean {
  if (claims.emailVerified === false) {
    return false;
  }
  return (
    claims.emailVerified === true ||
    claims.issuer === "https://api.star.local" ||
    claims.authProvider === "google"
  );
}

/**
 * Identifies how a verified actor qualifies for Super-Admin authority, or `"none"` when denied.
 */
export function getSuperAdminVerificationSource(
  claims: VerifiedActorClaims | null | undefined,
): SuperAdminVerificationSource {
  if (!claims) {
    return "none";
  }

  if (
    claims.platformOperator === true ||
    claims.roles.some((role) => role.trim().toLowerCase() === "platform_operator")
  ) {
    return "platform_operator_grant";
  }

  const normalizedEmail = claims.email?.trim().toLowerCase();
  if (!normalizedEmail) {
    return "none";
  }

  if (
    isVerifiedIdentitySource(claims) &&
    getConfiguredSuperAdminEmails().includes(normalizedEmail)
  ) {
    return "verified_oidc_super_admin";
  }

  return "none";
}

/**
 * Fail-closed Super-Admin authorization check.
 * Rejects unauthenticated callers, ordinary members, ordinary workspace `tenant_admin` / `owner` / `admin`
 * actors, random Google users, and spoofable OAuth display names (`star-web-oauth` without verification).
 */
export function hasSuperAdminAccess(claims: VerifiedActorClaims | null | undefined): boolean {
  return getSuperAdminVerificationSource(claims) !== "none";
}
