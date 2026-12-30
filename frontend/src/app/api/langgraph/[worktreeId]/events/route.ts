import { NextRequest, NextResponse } from "next/server";
import { getLangGraphServerRecord, subscribeLangGraphServerEvents } from "../../_store";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { isSafeWorktreeId } from "../route";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ worktreeId: string }> },
) {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }
  const { worktreeId } = await context.params;
  if (!isSafeWorktreeId(worktreeId)) {
    return NextResponse.json({ error: "INVALID_WORKTREE_ID" }, { status: 400 });
  }
  const tenantId = claims.tenantId || `personal:${claims.actorId}`;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (eventName: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };

      const initial = getLangGraphServerRecord(worktreeId, tenantId);
      if (initial) {
        send("revision", initial);
      }

      const unsubscribe = subscribeLangGraphServerEvents(
        worktreeId,
        (record) => {
          send("revision", record);
        },
        tenantId,
      );

      const keepAlive = setInterval(() => {
        controller.enqueue(encoder.encode(": keepalive\n\n"));
      }, 20_000);

      req.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
