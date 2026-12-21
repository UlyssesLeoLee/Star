// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/context/route.ts
//
// Authenticated Bounded Context Owner API (N9.2).
// Enforces strict verified-JWT authentication (zero unauthenticated bypass),
// ContextBoundsV1 limits (maxInputBytes <= 65_536, maxInputTokens <= 16_384, maxSources <= 16),
// actor-scoped memory resolution, and XML tag-breakout escaping.

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import {
  CONTEXT_BOUNDS_V1_LIMITS,
  getActorMemoriesByIds,
  listActorMemories,
  type ContextBoundsV1,
  type MemoryRecord,
} from "@/app/api/memory/_store";

interface ContextSourceInput {
  id?: string;
  label?: string;
  kind?: string;
  content: string;
}

interface ContextPostBody {
  memoryIds?: string[];
  includeUserGlobal?: boolean;
  taskCardId?: string;
  sources?: ContextSourceInput[];
  bounds?: Partial<ContextBoundsV1>;
}

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      error: "UNAUTHORIZED",
      message: "Valid authenticated session (star_session cookie or Bearer JWT) is required.",
    },
    { status: 401 },
  );
}

function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeXmlAttr(raw: string): string {
  return escapeXmlText(raw)
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function resolveEffectiveBounds(raw?: Partial<ContextBoundsV1>): ContextBoundsV1 {
  const clamp = (value: unknown, ceiling: number): number => {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      return ceiling;
    }
    return Math.min(Math.floor(value), ceiling);
  };

  return {
    maxInputBytes: clamp(raw?.maxInputBytes, CONTEXT_BOUNDS_V1_LIMITS.maxInputBytes),
    maxInputTokens: clamp(raw?.maxInputTokens, CONTEXT_BOUNDS_V1_LIMITS.maxInputTokens),
    maxSources: clamp(raw?.maxSources, CONTEXT_BOUNDS_V1_LIMITS.maxSources),
  };
}

function estimateTokensFromBytes(bytes: number): number {
  return Math.ceil(bytes / 4);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  let body: ContextPostBody;
  try {
    body = (await req.json()) as ContextPostBody;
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

  const bounds = resolveEffectiveBounds(body.bounds);

  // Validate caller-provided sources array if present
  const callerSources: Array<{ id: string; label: string; kind: string; content: string }> = [];
  if (body.sources !== undefined) {
    if (!Array.isArray(body.sources)) {
      return NextResponse.json(
        { error: "INVALID_SOURCES", message: "sources must be an array." },
        { status: 400 },
      );
    }
    for (let i = 0; i < body.sources.length; i += 1) {
      const item = body.sources[i];
      if (!item || typeof item !== "object" || typeof item.content !== "string") {
        return NextResponse.json(
          {
            error: "INVALID_SOURCE_ITEM",
            message: `sources[${i}] must be an object with a string content field.`,
          },
          { status: 400 },
        );
      }
      callerSources.push({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `src_${i + 1}`,
        label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : `source-${i + 1}`,
        kind: typeof item.kind === "string" && item.kind.trim() ? item.kind.trim() : "inline",
        content: item.content,
      });
    }
  }

  // Collect authorized memories owned by actorId (strict per-actor isolation)
  const memoryMap = new Map<string, MemoryRecord>();

  if (Array.isArray(body.memoryIds) && body.memoryIds.length > 0) {
    for (const mem of getActorMemoriesByIds(actorId, body.memoryIds)) {
      memoryMap.set(mem.id, mem);
    }
  }

  if (body.includeUserGlobal === true) {
    for (const mem of listActorMemories(actorId, { scope: "user_global" })) {
      memoryMap.set(mem.id, mem);
    }
  }

  const taskCardId = typeof body.taskCardId === "string" ? body.taskCardId.trim() : "";
  if (taskCardId) {
    for (const mem of listActorMemories(actorId, { scope: "task_card", taskCardId })) {
      memoryMap.set(mem.id, mem);
    }
  }

  const authorizedMemories = Array.from(memoryMap.values());
  const sourceCount = authorizedMemories.length + callerSources.length;

  // Enforce maxSources bound before assembly
  if (sourceCount > bounds.maxSources) {
    return NextResponse.json(
      {
        error: "PAYLOAD_TOO_LARGE",
        message: `Context source count (${sourceCount}) exceeds maximum allowed (${bounds.maxSources}).`,
        stats: {
          bytes: 0,
          estimatedTokens: 0,
          sourceCount,
          boundsEnforced: true as const,
        },
      },
      { status: 413 },
    );
  }

  // Pre-check raw input bytes before XML expansion
  let rawInputBytes = 0;
  for (const mem of authorizedMemories) {
    rawInputBytes += Buffer.byteLength(mem.content, "utf8");
  }
  for (const src of callerSources) {
    rawInputBytes += Buffer.byteLength(src.content, "utf8");
  }

  if (rawInputBytes > bounds.maxInputBytes) {
    return NextResponse.json(
      {
        error: "PAYLOAD_TOO_LARGE",
        message: `Context input bytes (${rawInputBytes}) exceed maximum allowed (${bounds.maxInputBytes}).`,
        stats: {
          bytes: rawInputBytes,
          estimatedTokens: estimateTokensFromBytes(rawInputBytes),
          sourceCount,
          boundsEnforced: true as const,
        },
      },
      { status: 413 },
    );
  }

  // Assemble XML-escaped <context_packet> preventing tag breakout injection
  const lines: string[] = [
    `<context_packet actor="${escapeXmlAttr(actorId)}" version="1">`,
  ];

  for (const mem of authorizedMemories) {
    const taskAttr = mem.taskCardId ? ` task_card_id="${escapeXmlAttr(mem.taskCardId)}"` : "";
    lines.push(
      `  <memory id="${escapeXmlAttr(mem.id)}" scope="${escapeXmlAttr(mem.scope)}"${taskAttr} source_origin="${escapeXmlAttr(mem.sourceOrigin)}" revision="${mem.revision}">${escapeXmlText(mem.content)}</memory>`,
    );
  }

  for (const src of callerSources) {
    lines.push(
      `  <source id="${escapeXmlAttr(src.id)}" kind="${escapeXmlAttr(src.kind)}" label="${escapeXmlAttr(src.label)}">${escapeXmlText(src.content)}</source>`,
    );
  }

  lines.push("</context_packet>");
  const packet = lines.join("\n");

  const bytes = Buffer.byteLength(packet, "utf8");
  const estimatedTokens = estimateTokensFromBytes(bytes);

  if (bytes > bounds.maxInputBytes || estimatedTokens > bounds.maxInputTokens) {
    return NextResponse.json(
      {
        error: "PAYLOAD_TOO_LARGE",
        message: `Assembled context packet (${bytes} bytes, ~${estimatedTokens} tokens) exceeds ContextBoundsV1 limits (maxInputBytes=${bounds.maxInputBytes}, maxInputTokens=${bounds.maxInputTokens}).`,
        stats: {
          bytes,
          estimatedTokens,
          sourceCount,
          boundsEnforced: true as const,
        },
      },
      { status: 413 },
    );
  }

  return NextResponse.json(
    {
      packet,
      stats: {
        bytes,
        estimatedTokens,
        sourceCount,
        boundsEnforced: true as const,
      },
    },
    { status: 200 },
  );
}
