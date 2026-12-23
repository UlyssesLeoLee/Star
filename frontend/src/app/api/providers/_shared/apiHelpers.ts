import { NextResponse } from "next/server";
import type { VerifiedActorClaims } from "./accountSession";

export { hasSuperAdminAccess } from "@/lib/auth/superAdmin";

/** Shared fail-closed 401 response for all authenticated API routes. */
export function unauthorizedResponse(
  message = "Valid authenticated session (star_session cookie or Bearer JWT) is required.",
): NextResponse {
  return NextResponse.json(
    {
      error: "UNAUTHORIZED",
      message,
    },
    { status: 401 },
  );
}

/** Shared fail-closed 403 response for Super-Admin governance routes. */
export function forbiddenSuperAdminResponse(
  message = "Super-admin authorization (lidian727@gmail.com or platform_operator) is required.",
): NextResponse {
  return NextResponse.json(
    {
      error: "FORBIDDEN_SUPER_ADMIN",
      message,
    },
    { status: 403 },
  );
}

/** Escapes XML metacharacters to prevent Tag Breakout Prompt Injection. */
export function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Evicts oldest entries (optionally stale entries first) so in-memory Maps stay bounded. */
export function evictOldestIfFull<K, V>(
  map: Map<K, V>,
  maxEntries: number,
  isStale?: (value: V) => boolean,
): void {
  if (isStale) {
    for (const [key, value] of map.entries()) {
      if (isStale(value)) {
        map.delete(key);
      }
    }
  }
  while (map.size >= maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** Returns true when verified JWT claims grant admin/operator privileges for Ops mutations. */
export function hasOpsAdminRole(claims: VerifiedActorClaims): boolean {
  if (claims.platformOperator) return true;
  return claims.roles.some((role) => {
    const lower = role.trim().toLowerCase();
    return lower === "tenant_admin" || lower === "admin" || lower === "platform_operator";
  });
}
