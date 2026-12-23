// SPDX-License-Identifier: MIT OR Apache-2.0
// Authenticated fail-closed API for updating & deleting individual regression cases (WBS N20).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorClaims } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  deleteRegressionCase,
  isRegressionCaseStatus,
  updateRegressionCase,
  type UpdateRegressionCaseInput,
} from "@/lib/regression/store";

interface PatchCaseBody {
  status?: unknown;
  lastCoveragePct?: unknown;
  notes?: unknown;
  expectedInvariant?: unknown;
  isBaseline?: unknown;
  isolated?: unknown;
}

const ALLOWED_PATCH_KEYS = new Set([
  "status",
  "lastCoveragePct",
  "notes",
  "expectedInvariant",
]);

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const { id } = await params;
  const caseId = id?.trim();
  if (!caseId || caseId.length > 128) {
    return NextResponse.json(
      { error: "INVALID_CASE_ID", message: "Valid case id is required." },
      { status: 400 },
    );
  }

  let body: PatchCaseBody;
  try {
    body = (await req.json()) as PatchCaseBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Patch payload must be a JSON object." },
      { status: 400 },
    );
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    return NextResponse.json(
      { error: "EMPTY_PATCH", message: "At least one updatable field is required." },
      { status: 400 },
    );
  }

  for (const key of keys) {
    if (!ALLOWED_PATCH_KEYS.has(key)) {
      return NextResponse.json(
        {
          error: "UNSUPPORTED_FIELD",
          message: `Field '${key}' cannot be modified via PATCH.`,
        },
        { status: 400 },
      );
    }
  }

  const patch: UpdateRegressionCaseInput = {};

  if (body.status !== undefined) {
    if (!isRegressionCaseStatus(body.status)) {
      return NextResponse.json(
        {
          error: "INVALID_STATUS",
          message: "status must be one of: passing, failing, flaky, quarantined.",
        },
        { status: 400 },
      );
    }
    patch.status = body.status;
  }

  if (body.lastCoveragePct !== undefined) {
    if (
      typeof body.lastCoveragePct !== "number" ||
      !Number.isFinite(body.lastCoveragePct) ||
      body.lastCoveragePct < 0 ||
      body.lastCoveragePct > 100
    ) {
      return NextResponse.json(
        {
          error: "INVALID_COVERAGE",
          message: "lastCoveragePct must be a finite number between 0 and 100.",
        },
        { status: 400 },
      );
    }
    patch.lastCoveragePct = body.lastCoveragePct;
  }

  if (body.notes !== undefined) {
    if (typeof body.notes !== "string" || body.notes.length > 1000) {
      return NextResponse.json(
        { error: "INVALID_NOTES", message: "notes must be a string (<= 1000 chars)." },
        { status: 400 },
      );
    }
    patch.notes = body.notes.trim();
  }

  if (body.expectedInvariant !== undefined) {
    if (
      typeof body.expectedInvariant !== "string" ||
      !body.expectedInvariant.trim() ||
      body.expectedInvariant.trim().length > 500
    ) {
      return NextResponse.json(
        {
          error: "INVALID_INVARIANT",
          message: "expectedInvariant must be a non-empty string (<= 500 chars).",
        },
        { status: 400 },
      );
    }
    patch.expectedInvariant = body.expectedInvariant.trim();
  }

  const result = updateRegressionCase(claims.actorId, caseId, patch);
  if (!result.found) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: `Regression case '${caseId}' not found.` },
      { status: 404 },
    );
  }

  return NextResponse.json(
    {
      case: result.case,
      summary: result.summary,
      coverageGate: result.coverageGate,
    },
    { status: 200 },
  );
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const { id } = await params;
  const caseId = id?.trim();
  if (!caseId || caseId.length > 128) {
    return NextResponse.json(
      { error: "INVALID_CASE_ID", message: "Valid case id is required." },
      { status: 400 },
    );
  }

  const result = deleteRegressionCase(claims.actorId, caseId);
  if (result.status === "not_found") {
    return NextResponse.json(
      { error: "NOT_FOUND", message: `Regression case '${caseId}' not found.` },
      { status: 404 },
    );
  }
  if (result.status === "baseline_protected") {
    return NextResponse.json(
      {
        error: "BASELINE_PROTECTED",
        message: "Core baseline regression cases cannot be deleted.",
      },
      { status: 409 },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      deletedId: result.deletedId,
      summary: result.summary,
      coverageGate: result.coverageGate,
    },
    { status: 200 },
  );
}
