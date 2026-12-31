// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/inbox/route.ts
//
// Authenticated actor-isolated Inbox API supporting @me mentions and audit events (N9.1).

import { NextRequest, NextResponse } from "next/server";
import {
  createInboxItem,
  deleteInboxItem,
  extractVerifiedActorClaims,
  listInboxItems,
  markAllInboxItemsRead,
  markInboxItemRead,
  markInboxItemUnread,
  unauthorizedResponse,
  type InboxFilter,
  type InboxItemType,
} from "./_store";
import { recordSecurityAuditEvent } from "@/lib/security/securityAuditLog";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import {
  createInboxItemPg,
  deleteInboxItemPg,
  insertSecurityAuditPg,
  isPostgresConfigured,
  listInboxItemsPg,
  markAllInboxReadPg,
  updateInboxItemReadPg,
} from "@/lib/security/neonDomainStores";

const VALID_FILTERS = new Set<InboxFilter>(["all", "mentions", "audit"]);

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  const actorId = claims.actorId;
  const canonicalTenant = resolveCanonicalTenantId(claims);
  const tenantId = canonicalTenant;

  const rawFilter = req.nextUrl.searchParams.get("filter")?.trim() || "all";
  if (!VALID_FILTERS.has(rawFilter as InboxFilter)) {
    return NextResponse.json(
      {
        error: "INVALID_FILTER",
        message: "filter must be one of: all, mentions, audit.",
      },
      { status: 400 },
    );
  }

  const rawLimit = req.nextUrl.searchParams.get("limit");
  let limit = 20;
  if (rawLimit !== null && rawLimit.trim().length > 0) {
    const trimmedLimit = rawLimit.trim();
    if (!/^\d+$/.test(trimmedLimit)) {
      return NextResponse.json(
        { error: "INVALID_LIMIT", message: "limit must be a positive integer." },
        { status: 400 },
      );
    }
    const parsed = Number.parseInt(trimmedLimit, 10);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      return NextResponse.json(
        { error: "INVALID_LIMIT", message: "limit must be a positive integer." },
        { status: 400 },
      );
    }
    limit = Math.min(parsed, 100);
  }

  const pgResult = isPostgresConfigured()
    ? await listInboxItemsPg(canonicalTenant, actorId, rawFilter as InboxFilter, limit)
    : null;
  const result = pgResult ?? listInboxItems(actorId, rawFilter as InboxFilter, limit, canonicalTenant);
  return NextResponse.json(
    { ...result, storageMode: pgResult !== null ? "postgres-rls" : "memory" },
    { status: 200 },
  );
}

interface InboxPostBody {
  action?: "create" | "mark_read" | "mark_unread" | "mark_all_read" | "delete";
  type?: InboxItemType;
  title?: string;
  body?: string;
  source?: string;
  id?: string;
  itemId?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  const actorId = claims.actorId;
  const canonicalTenant = resolveCanonicalTenantId(claims);
  const tenantId = canonicalTenant;

  let body: InboxPostBody;
  try {
    body = (await req.json()) as InboxPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || typeof body.action !== "string") {
    return NextResponse.json(
      { error: "INVALID_ACTION", message: "Missing or invalid action." },
      { status: 400 },
    );
  }

  switch (body.action) {
    case "create": {
      const type: InboxItemType = body.type ?? "mention";
      if (type !== "mention" && type !== "audit") {
        return NextResponse.json(
          { error: "INVALID_TYPE", message: "type must be 'mention' or 'audit'." },
          { status: 400 },
        );
      }

      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (!title) {
        return NextResponse.json(
          { error: "MISSING_TITLE", message: "title is required." },
          { status: 400 },
        );
      }

      const content = typeof body.body === "string" ? body.body.trim() : "";
      const source =
        typeof body.source === "string" && body.source.trim().length > 0
          ? body.source.trim().slice(0, 128)
          : undefined;

      const created = createInboxItem(
        actorId,
        {
          type,
          title: title.slice(0, 200),
          body: content.slice(0, 2000),
          source,
        },
        canonicalTenant,
      );
      const pgCreated = isPostgresConfigured()
        ? await createInboxItemPg(canonicalTenant, created.item)
        : null;

      const auditEv = recordSecurityAuditEvent({
        tenantId: canonicalTenant,
        actorId,
        category: "data_access",
        action: "inbox.item_created",
        outcome: "allow",
        resourceType: "inbox_item",
        resourceId: created.item.id,
        metadata: { type },
      });
      if (isPostgresConfigured()) await insertSecurityAuditPg(auditEv);

      return NextResponse.json(
        { ...(pgCreated ?? created), storageMode: pgCreated !== null ? "postgres-rls" : "memory" },
        { status: 201 },
      );
    }

    case "mark_read":
    case "mark_unread":
    case "delete": {
      const targetId =
        typeof body.id === "string" && body.id.trim().length > 0
          ? body.id.trim()
          : typeof body.itemId === "string"
            ? body.itemId.trim()
            : "";

      if (!targetId) {
        return NextResponse.json(
          { error: "MISSING_ITEM_ID", message: `id is required for ${body.action}.` },
          { status: 400 },
        );
      }
      if (targetId.length > 128) {
        return NextResponse.json(
          { error: "INVALID_ITEM_ID", message: "id must not exceed 128 characters." },
          { status: 400 },
        );
      }

      if (body.action === "delete") {
        const pgDeleted = isPostgresConfigured()
          ? await deleteInboxItemPg(canonicalTenant, actorId, targetId)
          : null;
        const deleted = pgDeleted ?? deleteInboxItem(actorId, targetId, canonicalTenant);
        if (!deleted.found) {
          return NextResponse.json(
            { error: "NOT_FOUND", message: "Inbox item not found." },
            { status: 404 },
          );
        }
        const delAuditEv = recordSecurityAuditEvent({
          tenantId: canonicalTenant,
          actorId,
          category: "data_access",
          action: "inbox.item_deleted",
          outcome: "allow",
          resourceType: "inbox_item",
          resourceId: targetId,
        });
        if (isPostgresConfigured()) await insertSecurityAuditPg(delAuditEv);
        return NextResponse.json(
          {
            deleted: true,
            id: targetId,
            unreadCount: deleted.unreadCount,
            storageMode: pgDeleted !== null ? "postgres-rls" : "memory",
          },
          { status: 200 },
        );
      }

      const pgUpdated = isPostgresConfigured()
        ? await updateInboxItemReadPg(canonicalTenant, actorId, targetId, body.action !== "mark_unread")
        : null;
      const result =
        pgUpdated ??
        (body.action === "mark_unread"
          ? markInboxItemUnread(actorId, targetId, canonicalTenant)
          : markInboxItemRead(actorId, targetId, canonicalTenant));
      if (!result.found) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Inbox item not found." },
          { status: 404 },
        );
      }

      return NextResponse.json(
        {
          item: result.item,
          unreadCount: result.unreadCount,
          storageMode: pgUpdated !== null ? "postgres-rls" : "memory",
        },
        { status: 200 },
      );
    }

    case "mark_all_read": {
      const pgMarked = isPostgresConfigured()
        ? await markAllInboxReadPg(canonicalTenant, actorId)
        : null;
      const result = pgMarked ?? markAllInboxItemsRead(actorId, canonicalTenant);
      return NextResponse.json(
        { ...result, storageMode: pgMarked !== null ? "postgres-rls" : "memory" },
        { status: 200 },
      );
    }

    default:
      return NextResponse.json(
        {
          error: "INVALID_ACTION",
          message: "Unsupported action. Must be create, mark_read, or mark_all_read.",
        },
        { status: 400 },
      );
  }
}
