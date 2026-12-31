// SPDX-License-Identifier: MIT OR Apache-2.0
import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import { globalTenantConcurrency } from "@/lib/security/concurrencyLock";
import {
  acquireLeasePg,
  commitVersionedWritePg,
  getVersionPg,
  isPostgresConfigured,
  releaseLeasePg,
} from "@/lib/security/neonPostgresClient";

export const dynamic = "force-dynamic";

const SAFE_RESOURCE_TYPE_RE = /^[A-Za-z0-9._:-]{1,64}$/;

function isValidResourceId(value: string): boolean {
  return value.length >= 1 && value.length <= 160 && !/[\0\r\n]/.test(value);
}

/**
 * GET /api/concurrency/leases?resourceType=office_doc&resourceId=doc-1
 * Returns the current monotonic version for the tenant-scoped resource.
 * Uses Neon PostgreSQL (FORCE ROW LEVEL SECURITY) when DATABASE_URL is configured.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);
  const resourceType = req.nextUrl.searchParams.get("resourceType")?.trim() || "office_doc";
  const resourceId = req.nextUrl.searchParams.get("resourceId")?.trim() || "";
  if (!SAFE_RESOURCE_TYPE_RE.test(resourceType) || !isValidResourceId(resourceId)) {
    return NextResponse.json({ error: "INVALID_RESOURCE_IDENTIFIER" }, { status: 400 });
  }

  let storageMode: "postgres-rls" | "memory" = "memory";
  let version: number;
  if (isPostgresConfigured()) {
    const pgVersion = await getVersionPg(tenantId, resourceType, resourceId);
    if (pgVersion !== null) {
      storageMode = "postgres-rls";
      version = pgVersion;
    } else {
      version = globalTenantConcurrency.getVersion(tenantId, resourceType, resourceId);
    }
  } else {
    version = globalTenantConcurrency.getVersion(tenantId, resourceType, resourceId);
  }

  return NextResponse.json({
    ok: true,
    tenantId,
    resourceType,
    resourceId,
    version,
    storageMode,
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
  const startedAt = performance.now();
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

  if (!SAFE_RESOURCE_TYPE_RE.test(resourceType) || !isValidResourceId(resourceId)) {
    return NextResponse.json({ error: "INVALID_RESOURCE_IDENTIFIER" }, { status: 400 });
  }

  const usePg = isPostgresConfigured();

  if (action === "acquire") {
    const ttlMs = typeof body.ttlMs === "number" ? body.ttlMs : undefined;
    const pgResult = usePg
      ? await acquireLeasePg({
          tenantId,
          resourceType,
          resourceId,
          actorId: claims.actorId,
          ttlMs,
        })
      : null;
    const storageMode = pgResult !== null ? "postgres-rls" : "memory";
    const result =
      pgResult ??
      globalTenantConcurrency.acquireLease({
        tenantId,
        resourceType,
        resourceId,
        actorId: claims.actorId,
        ttlMs,
      });

    metric("star.concurrency.lease", 1, {
      action: "acquire",
      outcome: result.ok ? "acquired" : "conflict",
      storage_mode: storageMode,
    });
    metric("star.concurrency.lease.duration_ms", performance.now() - startedAt, {
      action: "acquire",
      storage_mode: storageMode,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.code,
          holderActorId: result.holderActorId,
          expiresAtMs: result.expiresAtMs,
          message: result.message,
          storageMode,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true, lease: result.lease, storageMode });
  }

  if (action === "commit") {
    const expectedVersion =
      typeof body.expectedVersion === "number" ? body.expectedVersion : undefined;
    const pgResult = usePg
      ? await commitVersionedWritePg({
          tenantId,
          resourceType,
          resourceId,
          actorId: claims.actorId,
          expectedVersion,
        })
      : null;
    const storageMode = pgResult !== null ? "postgres-rls" : "memory";
    const result =
      pgResult ??
      globalTenantConcurrency.commitVersionedWrite({
        tenantId,
        resourceType,
        resourceId,
        actorId: claims.actorId,
        expectedVersion,
      });

    metric("star.concurrency.lease", 1, {
      action: "commit",
      outcome: result.ok ? "committed" : "conflict",
      storage_mode: storageMode,
    });
    metric("star.concurrency.lease.duration_ms", performance.now() - startedAt, {
      action: "commit",
      storage_mode: storageMode,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.code,
          currentVersion: result.currentVersion,
          holderActorId: result.holderActorId,
          message: result.message,
          storageMode,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({
      ok: true,
      nextVersion: result.nextVersion,
      fencingToken: result.fencingToken,
      storageMode,
    });
  }

  if (action === "release") {
    const pgReleased = usePg
      ? await releaseLeasePg({
          tenantId,
          resourceType,
          resourceId,
          actorId: claims.actorId,
        })
      : null;
    const storageMode = pgReleased !== null ? "postgres-rls" : "memory";
    const released =
      pgReleased ??
      globalTenantConcurrency.releaseLease({
        tenantId,
        resourceType,
        resourceId,
        actorId: claims.actorId,
      });

    metric("star.concurrency.lease", 1, {
      action: "release",
      outcome: released ? "released" : "noop",
      storage_mode: storageMode,
    });
    return NextResponse.json({ ok: released, storageMode });
  }

  return NextResponse.json(
    { error: "UNSUPPORTED_ACTION", message: "action 必须为 acquire / commit / release" },
    { status: 400 },
  );
}
