// SPDX-License-Identifier: MIT OR Apache-2.0
// Authenticated fail-closed API for triggering & listing isolated QA regression runs (WBS N20).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorClaims } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import { REGRESSION_PROJECT_SPEC } from "@/lib/regression/fixtureProject";
import {
  getRegressionLedgerSnapshot,
  isRegressionRunLayer,
  listRegressionRuns,
  recordRegressionRun,
} from "@/lib/regression/store";
import type { CoverageMetrics } from "@/lib/regression/types";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const snapshot = getRegressionLedgerSnapshot(claims.actorId);
  return NextResponse.json(
    {
      projectId: REGRESSION_PROJECT_SPEC.id,
      runs: listRegressionRuns(claims.actorId),
      total: snapshot.runs.length,
      coverageGate: snapshot.coverageGate,
    },
    { status: 200 },
  );
}

interface TriggerRunBody {
  layer?: unknown;
  coverageOverride?: unknown;
  simulateFailureCaseId?: unknown;
  notes?: unknown;
}

const METRIC_KEYS = ["statements", "branches", "functions", "lines"] as const;

function parseCoverageOverride(raw: unknown): Partial<CoverageMetrics> | null {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length === 0) return null;

  const parsed: Partial<CoverageMetrics> = {};
  for (const key of keys) {
    if (!(METRIC_KEYS as readonly string[]).includes(key)) {
      return null;
    }
    const val = obj[key];
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0 || val > 100) {
      return null;
    }
    parsed[key as keyof CoverageMetrics] = val;
  }
  return parsed;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  let body: TriggerRunBody;
  try {
    body = (await req.json()) as TriggerRunBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Run payload must be a JSON object." },
      { status: 400 },
    );
  }

  const layer = body.layer === undefined ? "FULL" : body.layer;
  if (!isRegressionRunLayer(layer)) {
    return NextResponse.json(
      {
        error: "INVALID_LAYER",
        message: "layer must be one of: UT, IT, ST, E2E, FULL.",
      },
      { status: 400 },
    );
  }

  const coverageOverride = parseCoverageOverride(body.coverageOverride);
  if (coverageOverride === null) {
    return NextResponse.json(
      {
        error: "INVALID_COVERAGE_OVERRIDE",
        message:
          "coverageOverride must be an object with finite [0, 100] numbers for statements/branches/functions/lines.",
      },
      { status: 400 },
    );
  }

  let simulateFailureCaseId: string | undefined;
  if (body.simulateFailureCaseId !== undefined) {
    if (
      typeof body.simulateFailureCaseId !== "string" ||
      !body.simulateFailureCaseId.trim() ||
      body.simulateFailureCaseId.trim().length > 128
    ) {
      return NextResponse.json(
        {
          error: "INVALID_SIMULATE_CASE_ID",
          message: "simulateFailureCaseId must be a non-empty string (<= 128 chars).",
        },
        { status: 400 },
      );
    }
    simulateFailureCaseId = body.simulateFailureCaseId.trim();
  }

  let notes: string | undefined;
  if (body.notes !== undefined) {
    if (typeof body.notes !== "string" || body.notes.length > 500) {
      return NextResponse.json(
        { error: "INVALID_NOTES", message: "notes must be a string (<= 500 chars)." },
        { status: 400 },
      );
    }
    notes = body.notes.trim() || undefined;
  }

  const result = recordRegressionRun(claims.actorId, {
    layer,
    coverageOverride:
      Object.keys(coverageOverride).length > 0 ? coverageOverride : undefined,
    simulateFailureCaseId,
    notes,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: 400 },
    );
  }

  return NextResponse.json(
    {
      run: result.run,
      coverageGate: result.coverageGate,
      summary: result.summary,
    },
    { status: 201 },
  );
}
