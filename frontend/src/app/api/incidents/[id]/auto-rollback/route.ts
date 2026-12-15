import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: "Capability not implemented (REQ-OPS-003)",
      capability: "auto-rollback",
    },
    { status: 404 },
  );
}
