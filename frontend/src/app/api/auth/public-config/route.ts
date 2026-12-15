import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || null;
  return NextResponse.json(
    { google_client_id: googleClientId },
    {
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    },
  );
}
