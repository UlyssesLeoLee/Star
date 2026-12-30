import { NextResponse } from "next/server";
import { STAR_A2A_AGENT_CARD } from "@/lib/a2a/a2aProtocol";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(STAR_A2A_AGENT_CARD, {
    headers: { "Cache-Control": "no-store" },
  });
}
