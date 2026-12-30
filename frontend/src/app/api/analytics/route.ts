// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/analytics/route.ts
//
// Authenticated actor-scoped Harness & Token telemetry API (N9.1).

import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedRequest } from "@/lib/security/requestAuth";
import {
  getTelemetrySummary,
  recordTelemetrySample,
} from "@/app/api/inbox/_store";

const MAX_TELEMETRY_VALUE = 1e12;

function parseNonNegativeNumber(value: unknown, fallback = 0): number | null {
  if (value === undefined) return fallback;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_TELEMETRY_VALUE
  ) {
    return null;
  }
  return value;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const auth = requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  const summary = getTelemetrySummary(auth.ctx.actorId, auth.ctx.claims.tenantId);
  return NextResponse.json(summary, { status: 200 });
}

interface AnalyticsPostBody {
  sessionId?: string;
  totalTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
  estimatedUsd?: number;
  compactionSavedTokens?: number;
  blockedDestructiveOps?: number;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const auth = requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;
  const { actorId, claims } = auth.ctx;

  let body: AnalyticsPostBody;
  try {
    body = (await req.json()) as AnalyticsPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Telemetry payload must be a JSON object." },
      { status: 400 },
    );
  }

  const inputTokens = parseNonNegativeNumber(body.inputTokens, 0);
  const outputTokens = parseNonNegativeNumber(body.outputTokens, 0);
  const explicitTotalTokens =
    body.totalTokens !== undefined ? parseNonNegativeNumber(body.totalTokens) : undefined;
  const cachedTokens = parseNonNegativeNumber(body.cachedTokens, 0);
  const estimatedUsd = parseNonNegativeNumber(body.estimatedUsd, 0);
  const compactionSavedTokens = parseNonNegativeNumber(body.compactionSavedTokens, 0);
  const blockedDestructiveOps = parseNonNegativeNumber(body.blockedDestructiveOps, 0);

  if (
    inputTokens === null ||
    outputTokens === null ||
    explicitTotalTokens === null ||
    cachedTokens === null ||
    estimatedUsd === null ||
    compactionSavedTokens === null ||
    blockedDestructiveOps === null
  ) {
    return NextResponse.json(
      {
        error: "INVALID_TELEMETRY",
        message: "All telemetry counters must be finite non-negative numbers.",
      },
      { status: 400 },
    );
  }

  const totalTokens = explicitTotalTokens ?? inputTokens + outputTokens;
  const sessionId =
    typeof body.sessionId === "string" && body.sessionId.trim().length > 0
      ? body.sessionId.trim().slice(0, 128)
      : "default-session";

  const recorded = recordTelemetrySample(
    actorId,
    {
      sessionId,
      totalTokens,
      cachedTokens,
      estimatedUsd,
      compactionSavedTokens,
      blockedDestructiveOps,
    },
    claims.tenantId,
  );

  return NextResponse.json(recorded, { status: 201 });
}
