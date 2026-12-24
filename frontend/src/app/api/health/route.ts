// SPDX-License-Identifier: MIT OR Apache-2.0
// Public liveness probe used by CI/CD smoke gates (WBS Q1.4, SM-01).
// Deliberately exposes no secrets: only build identity and environment tier.

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface HealthPayload {
  status: "ok";
  service: "star-frontend";
  commit: string;
  environment: string;
  time: string;
}

export function buildHealthPayload(
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date(),
): HealthPayload {
  const commit =
    env.VERCEL_GIT_COMMIT_SHA?.trim() || env.GITHUB_SHA?.trim() || env.STAR_BUILD_SHA?.trim() || "local";
  const environment = env.VERCEL_ENV?.trim() || env.NODE_ENV?.trim() || "unknown";
  return {
    status: "ok",
    service: "star-frontend",
    commit,
    environment,
    time: now.toISOString(),
  };
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(buildHealthPayload(), {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
