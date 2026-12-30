// SPDX-License-Identifier: MIT OR Apache-2.0
// Atomic server-side request authentication, tenant scoping, and safe JSON helpers.
// Single source of truth for Next.js API routes (replaces ad-hoc tenant fallback expressions).

import { NextRequest, NextResponse } from "next/server";
import {
  extractRequestActorClaims,
  type VerifiedActorClaims,
} from "@/app/api/providers/_shared/accountSession";
import {
  hasOpsAdminRole,
  unauthorizedResponse,
} from "@/app/api/providers/_shared/apiHelpers";

export { hasOpsAdminRole, unauthorizedResponse, type VerifiedActorClaims };

export interface AuthenticatedContext {
  claims: VerifiedActorClaims;
  tenantId: string;
  actorId: string;
  isAdmin: boolean;
}

/**
 * Canonical tenant scope resolver: always binds to verified JWT `tenantId`,
 * or falls back deterministically to the user's isolated personal scope.
 */
export function resolveCanonicalTenantId(claims: Pick<VerifiedActorClaims, "tenantId" | "actorId">): string {
  const explicit = claims.tenantId?.trim();
  return explicit && explicit.length > 0 ? explicit : `personal:${claims.actorId}`;
}

/**
 * Fail-closed request authentication returning canonical `(tenantId, actorId, isAdmin)`
 * or a ready-to-return `401 UNAUTHORIZED` response.
 */
export function requireAuthenticatedRequest(
  req?: NextRequest | null,
): { ok: true; ctx: AuthenticatedContext } | { ok: false; response: NextResponse } {
  const claims = req ? extractRequestActorClaims(req) : null;
  if (!claims) {
    return { ok: false, response: unauthorizedResponse() };
  }
  return {
    ok: true,
    ctx: {
      claims,
      tenantId: resolveCanonicalTenantId(claims),
      actorId: claims.actorId,
      isAdmin: hasOpsAdminRole(claims),
    },
  };
}

/**
 * Parses a JSON object body safely with an explicit byte limit, returning 400 on malformed input.
 */
export async function parseSafeJsonObject<T extends Record<string, unknown>>(
  req: NextRequest,
  maxBytes = 256 * 1024,
): Promise<{ ok: true; body: T } | { ok: false; response: NextResponse }> {
  const raw = await req.text().catch(() => "");
  if (!raw || Buffer.byteLength(raw, "utf8") > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "INVALID_JSON", message: "Request body must be a valid JSON object within size limit." },
        { status: 400 },
      ),
    };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "INVALID_JSON", message: "Request body must be a JSON object." },
          { status: 400 },
        ),
      };
    }
    return { ok: true, body: parsed as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "INVALID_JSON", message: "Request body must be valid JSON." },
        { status: 400 },
      ),
    };
  }
}
