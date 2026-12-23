// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/ops/super-admin/route.ts
//
// Fail-closed Super-Admin Operations Governance API (`/api/ops/super-admin`).
// Requires cryptographically verified JWT + `hasSuperAdminAccess(claims)` (`lidian727@gmail.com` or `platform_operator`).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorClaims } from "@/app/api/providers/_shared/accountSession";
import {
  forbiddenSuperAdminResponse,
  hasSuperAdminAccess,
  unauthorizedResponse,
} from "@/app/api/providers/_shared/apiHelpers";
import { applySuperAdminMutation, getSuperAdminSnapshot } from "./_store";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  if (!hasSuperAdminAccess(claims)) {
    return forbiddenSuperAdminResponse();
  }

  return NextResponse.json(getSuperAdminSnapshot(claims), { status: 200 });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  if (!hasSuperAdminAccess(claims)) {
    return forbiddenSuperAdminResponse();
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const result = applySuperAdminMutation(claims, body as Record<string, unknown>);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      auditEntry: result.auditEntry,
      ...result.snapshot,
    },
    { status: 200 },
  );
}
