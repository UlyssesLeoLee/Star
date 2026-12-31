// SPDX-License-Identifier: MIT OR Apache-2.0
import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import {
  isPostgresConfigured,
  listActivePresencePg,
  upsertPresencePg,
  type PresenceEntry,
} from "@/lib/security/neonDomainStores";

export const dynamic = "force-dynamic";

const PRESENCE_TTL_MS = 60_000;
const MAX_PRESENCE_ENTRIES = 1000;
const memoryPresence = new Map<string, PresenceEntry>();

function pruneMemoryPresence(nowMs: number): void {
  for (const [k, entry] of memoryPresence.entries()) {
    if (nowMs - entry.updatedAtMs > PRESENCE_TTL_MS) {
      memoryPresence.delete(k);
    }
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);
  const surface = req.nextUrl.searchParams.get("surface")?.trim() || undefined;
  const resourceId = req.nextUrl.searchParams.get("resourceId")?.trim() || undefined;

  if (isPostgresConfigured()) {
    const pgEntries = await listActivePresencePg(
      tenantId,
      surface,
      resourceId,
      PRESENCE_TTL_MS,
    );
    if (pgEntries !== null) {
      return NextResponse.json({
        ok: true,
        storageMode: "postgres-rls",
        entries: pgEntries,
      });
    }
  }

  const nowMs = Date.now();
  pruneMemoryPresence(nowMs);
  const entries = Array.from(memoryPresence.values())
    .filter(
      (e) =>
        e.tenantId === tenantId &&
        (!surface || e.surface === surface) &&
        (!resourceId || e.resourceId === resourceId),
    )
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, 50);

  return NextResponse.json({
    ok: true,
    storageMode: "memory",
    entries,
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const surface =
    typeof body.surface === "string" && body.surface.trim()
      ? body.surface.trim().slice(0, 32)
      : "canvas";
  const resourceId =
    typeof body.resourceId === "string" && body.resourceId.trim()
      ? body.resourceId.trim().slice(0, 128)
      : "workspace";
  const rawStatus = typeof body.status === "string" ? body.status.trim() : "viewing";
  const status: PresenceEntry["status"] =
    rawStatus === "editing" || rawStatus === "running_agent" ? rawStatus : "viewing";
  const actorLabel =
    typeof body.actorLabel === "string" && body.actorLabel.trim()
      ? body.actorLabel.trim().slice(0, 64)
      : claims.actorId;

  const entry: PresenceEntry = {
    tenantId,
    actorId: claims.actorId,
    actorLabel,
    surface,
    resourceId,
    status,
    updatedAtMs: Date.now(),
  };

  let storageMode: "postgres-rls" | "memory" = "memory";
  if (isPostgresConfigured()) {
    const saved = await upsertPresencePg(entry);
    if (saved) storageMode = "postgres-rls";
  }

  const key = `${tenantId}::${claims.actorId}::${surface}::${resourceId}`;
  if (!memoryPresence.has(key) && memoryPresence.size >= MAX_PRESENCE_ENTRIES) {
    const oldest = memoryPresence.keys().next().value;
    if (oldest !== undefined) memoryPresence.delete(oldest);
  }
  memoryPresence.set(key, entry);

  return NextResponse.json({ ok: true, entry, storageMode });
}
