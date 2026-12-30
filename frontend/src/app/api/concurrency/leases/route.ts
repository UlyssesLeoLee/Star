// SPDX-License-Identifier: MIT OR Apache-2.0
import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import { globalTenantConcurrency } from "@/lib/security/concurrencyLock";

export const dynamic = "force-dynamic";

/**
 * GET /api/concurrency/leases?resourceType=office_doc&resourceId=doc-1
 * Returns the current monotonic version for the tenant-scoped resource.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);
  const resourceType = req.nextUrl.searchParams.get("resourceType")?.trim() || "office_doc";
  const resourceId = req.nextUrl.searchParams.get("resourceId")?.trim() || "";
  if (!resourceId) {
    return NextResponse.json({ error: "RESOURCE_ID_REQUIRED" }, { status: 400 });
  }
  const version = globalTenantConcurrency.getVersion(tenantId, resourceType, resourceId);
  return NextResponse.json({
    ok: true,
    tenantId,
    resourceType,
    resourceId,
    version,
  });
}

/**
 * POST /api/concurrency/leases
 * Supports:
 * - action: "acquire" -> acquires or renews an exclusive edit lease (409 LEASE_CONFLICT if held by another actor)
 * - action: "commit"  -> commits an optimistic versioned write (409 LEASE_CONFLICT / VERSION_CONFLICT)
 * - action: "release" -> releases an exclusive edit lease held by the current actor
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  const resourceType =
    typeof body.resourceType === "string" && body.resourceType.trim()
      ? body.resourceType.trim()
      : "office_doc";
  const resourceId = typeof body.resourceId === "string" ? body.resourceId.trim() : "";

  if (!resourceId) {
    return NextResponse.json({ error: "RESOURCE_ID_REQUIRED" }, { status: 400 });
  }

  if (action === "acquire") {
    const ttlMs = typeof body.ttlMs === "number" ? body.ttlMs : undefined;
    const result = globalTenantConcurrency.acquireLease({
      tenantId,
      resourceType,
      resourceId,
      actorId: claims.actorId,
      ttlMs,
    });
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.code,
          holderActorId: result.holderActorId,
          expiresAtMs: result.expiresAtMs,
          message: result.message,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true, lease: result.lease });
  }

  if (action === "commit") {
    const expectedVersion =
      typeof body.expectedVersion === "number" ? body.expectedVersion : undefined;
    const result = globalTenantConcurrency.commitVersionedWrite({
      tenantId,
      resourceType,
      resourceId,
      actorId: claims.actorId,
      expectedVersion,
    });
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.code,
          currentVersion: result.currentVersion,
          holderActorId: result.holderActorId,
          message: result.message,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({
      ok: true,
      nextVersion: result.nextVersion,
      fencingToken: result.fencingToken,
    });
  }

  if (action === "release") {
    const released = globalTenantConcurrency.releaseLease({
      tenantId,
      resourceType,
      resourceId,
      actorId: claims.actorId,
    });
    return NextResponse.json({ ok: released });
  }

  return NextResponse.json(
    { error: "UNSUPPORTED_ACTION", message: "action 必须为 acquire / commit / release" },
    { status: 400 },
  );
}
