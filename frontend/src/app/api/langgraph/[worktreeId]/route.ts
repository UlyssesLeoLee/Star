import { NextRequest, NextResponse } from "next/server";
import { getLangGraphServerRecord, putLangGraphServerRecord } from "../_store";
import type { LangGraphDefinition, LangGraphState } from "@/lib/langgraph/langGraphModel";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ worktreeId: string }> },
) {
  const { worktreeId } = await context.params;
  const record = getLangGraphServerRecord(worktreeId);
  if (!record) {
    return NextResponse.json({ record: null }, { status: 200 });
  }
  return NextResponse.json({ record }, { status: 200 });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ worktreeId: string }> },
) {
  const { worktreeId } = await context.params;
  const body = (await req.json().catch(() => null)) as {
    baseVersion?: number;
    actorId?: string;
    graph?: LangGraphDefinition;
    stateOverrides?: LangGraphState;
    forceOverwrite?: boolean;
  } | null;

  if (!body || typeof body.baseVersion !== "number" || !body.graph) {
    return NextResponse.json({ error: "INVALID_LANGGRAPH_PAYLOAD" }, { status: 400 });
  }

  const res = putLangGraphServerRecord(
    worktreeId,
    body.baseVersion,
    {
      actorId: String(body.actorId || "anonymous"),
      graph: body.graph,
      stateOverrides: body.stateOverrides ?? {},
    },
    Boolean(body.forceOverwrite),
  );

  if (!res.ok) {
    return NextResponse.json({ conflict: res.conflict }, { status: 409 });
  }
  return NextResponse.json({ record: res.record }, { status: 200 });
}
