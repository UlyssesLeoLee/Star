// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/memory/route.ts
//
// Authenticated Memory Edge API (Next.js in-memory facade;
// Rust canonical PgMemoryRepository wiring remains tracked under N9.2).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  MAX_MEMORY_CONTENT_BYTES,
  generateMemoryId,
  isMemoryScope,
  listActorMemories,
  memoriesById,
  normalizeMemoryTags,
  pruneMemoriesIfNeeded,
  type MemoryRecord,
  type MemoryScope,
} from "./_store";
import {
  detectEdgeStoreMode,
  loadCollection,
  saveCollection,
} from "@/lib/server/edgeStateStore";

const MEMORIES_NAMESPACE = "memory_records";

let memoriesHydrated = false;
let memoriesHydrationPromise: Promise<void> | null = null;

async function ensureMemoriesHydrated(): Promise<void> {
  if (memoriesHydrated || detectEdgeStoreMode() === "memory") {
    memoriesHydrated = true;
    return;
  }
  if (memoriesHydrationPromise) {
    return memoriesHydrationPromise;
  }
  memoriesHydrationPromise = (async () => {
    try {
      if (memoriesById.size === 0) {
        const savedMemories = await loadCollection<MemoryRecord>(MEMORIES_NAMESPACE);
        for (const record of savedMemories) {
          if (record && typeof record.id === "string" && !memoriesById.has(record.id)) {
            memoriesById.set(record.id, record);
          }
        }
      }
    } finally {
      memoriesHydrated = true;
      memoriesHydrationPromise = null;
    }
  })();
  return memoriesHydrationPromise;
}

function persistMemoriesNonBlocking(): void {
  void saveCollection(
    MEMORIES_NAMESPACE,
    Array.from(memoriesById.values()),
  ).catch(() => {});
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  await ensureMemoriesHydrated();

  const { searchParams } = req.nextUrl;
  const rawScope = searchParams.get("scope")?.trim();
  const scope: MemoryScope = rawScope && rawScope.length > 0 ? (rawScope as MemoryScope) : "user_global";

  if (!isMemoryScope(scope)) {
    return NextResponse.json(
      {
        error: "INVALID_SCOPE",
        message: "scope must be 'user_global' or 'task_card'.",
      },
      { status: 400 },
    );
  }

  const taskCardId = searchParams.get("taskCardId")?.trim() || undefined;
  const q = searchParams.get("q")?.trim() || undefined;

  const memories = listActorMemories(actorId, {
    scope,
    taskCardId,
    q,
  });

  return NextResponse.json(
    {
      memories,
      total: memories.length,
    },
    { status: 200 },
  );
}

interface MemoryPostBody {
  id?: string;
  scope?: string;
  taskCardId?: string;
  sourceOrigin?: string;
  content?: string;
  tags?: unknown;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  await ensureMemoriesHydrated();

  let body: MemoryPostBody;
  try {
    body = (await req.json()) as MemoryPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const rawScope = typeof body.scope === "string" && body.scope.trim().length > 0
    ? body.scope.trim()
    : "user_global";
  if (!isMemoryScope(rawScope)) {
    return NextResponse.json(
      {
        error: "INVALID_SCOPE",
        message: "scope must be 'user_global' or 'task_card'.",
      },
      { status: 400 },
    );
  }

  const taskCardId = typeof body.taskCardId === "string" ? body.taskCardId.trim() : "";
  if (rawScope === "task_card" && !taskCardId) {
    return NextResponse.json(
      {
        error: "MISSING_TASK_CARD_ID",
        message: "taskCardId is required when scope is 'task_card'.",
      },
      { status: 400 },
    );
  }

  const sourceOrigin = typeof body.sourceOrigin === "string" ? body.sourceOrigin.trim() : "";
  if (!sourceOrigin) {
    return NextResponse.json(
      {
        error: "MISSING_SOURCE_ORIGIN",
        message: "sourceOrigin provenance is required.",
      },
      { status: 400 },
    );
  }

  const content = typeof body.content === "string" ? body.content : "";
  if (content.trim().length === 0) {
    return NextResponse.json(
      {
        error: "MISSING_CONTENT",
        message: "content must be a non-empty string.",
      },
      { status: 400 },
    );
  }

  const contentBytes = Buffer.byteLength(content, "utf8");
  if (contentBytes > MAX_MEMORY_CONTENT_BYTES) {
    return NextResponse.json(
      {
        error: "PAYLOAD_TOO_LARGE",
        message: `Memory content exceeds maximum allowed size of ${MAX_MEMORY_CONTENT_BYTES} bytes.`,
      },
      { status: 413 },
    );
  }

  const tags = normalizeMemoryTags(body.tags);
  const requestedId = typeof body.id === "string" ? body.id.trim() : "";

  if (requestedId) {
    const existing = memoriesById.get(requestedId);
    if (existing) {
      if (existing.ownerActorId !== actorId) {
        return NextResponse.json(
          {
            error: "FORBIDDEN",
            message: "Cross-actor memory modification is forbidden.",
          },
          { status: 403 },
        );
      }

      const updated: MemoryRecord = {
        ...existing,
        scope: rawScope,
        ...(rawScope === "task_card" ? { taskCardId } : { taskCardId: undefined }),
        sourceOrigin,
        content,
        tags,
        revision: existing.revision + 1,
      };
      if (rawScope === "user_global") {
        delete updated.taskCardId;
      }
      memoriesById.set(existing.id, updated);
      persistMemoriesNonBlocking();
      return NextResponse.json({ memory: updated }, { status: 200 });
    }
  }

  pruneMemoriesIfNeeded();
  const id = requestedId || generateMemoryId();
  const record: MemoryRecord = {
    id,
    ownerActorId: actorId,
    scope: rawScope,
    ...(rawScope === "task_card" ? { taskCardId } : {}),
    sourceOrigin,
    content,
    tags,
    revision: 1,
    createdAt: new Date().toISOString(),
  };

  memoriesById.set(record.id, record);
  persistMemoriesNonBlocking();
  return NextResponse.json({ memory: record }, { status: 201 });
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  await ensureMemoriesHydrated();

  let targetId = req.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!targetId) {
    try {
      const body = (await req.json()) as { id?: string };
      if (body && typeof body.id === "string") {
        targetId = body.id.trim();
      }
    } catch {
      // No JSON body provided; handled below if targetId is still empty.
    }
  }

  if (!targetId) {
    return NextResponse.json(
      { error: "MISSING_ID", message: "Memory id is required." },
      { status: 400 },
    );
  }

  const existing = memoriesById.get(targetId);
  if (!existing) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "Memory record not found." },
      { status: 404 },
    );
  }

  if (existing.ownerActorId !== actorId) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Cross-actor memory deletion is forbidden." },
      { status: 403 },
    );
  }

  memoriesById.delete(targetId);
  persistMemoriesNonBlocking();
  return NextResponse.json({ deleted: true, id: targetId }, { status: 200 });
}
