// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/inbox/route.ts
//
// Authenticated actor-isolated Inbox API supporting @me mentions and audit events (N9.1).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import {
  createInboxItem,
  listInboxItems,
  markAllInboxItemsRead,
  markInboxItemRead,
  unauthorizedResponse,
  type InboxFilter,
  type InboxItemType,
} from "./_store";

const VALID_FILTERS = new Set<InboxFilter>(["all", "mentions", "audit"]);

export async function GET(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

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

  const result = listInboxItems(actorId, rawFilter as InboxFilter, limit);
  return NextResponse.json(result, { status: 200 });
}

interface InboxPostBody {
  action?: "create" | "mark_read" | "mark_all_read";
  type?: InboxItemType;
  title?: string;
  body?: string;
  source?: string;
  id?: string;
  itemId?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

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

      const created = createInboxItem(actorId, {
        type,
        title: title.slice(0, 200),
        body: content.slice(0, 2000),
        source,
      });

      return NextResponse.json(created, { status: 201 });
    }

    case "mark_read": {
      const targetId =
        typeof body.id === "string" && body.id.trim().length > 0
          ? body.id.trim()
          : typeof body.itemId === "string"
            ? body.itemId.trim()
            : "";

      if (!targetId) {
        return NextResponse.json(
          { error: "MISSING_ITEM_ID", message: "id is required for mark_read." },
          { status: 400 },
        );
      }
      if (targetId.length > 128) {
        return NextResponse.json(
          { error: "INVALID_ITEM_ID", message: "id must not exceed 128 characters." },
          { status: 400 },
        );
      }

      const result = markInboxItemRead(actorId, targetId);
      if (!result.found) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Inbox item not found." },
          { status: 404 },
        );
      }

      return NextResponse.json(
        { item: result.item, unreadCount: result.unreadCount },
        { status: 200 },
      );
    }

    case "mark_all_read": {
      const result = markAllInboxItemsRead(actorId);
      return NextResponse.json(result, { status: 200 });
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
