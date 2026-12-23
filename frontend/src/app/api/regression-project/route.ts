// SPDX-License-Identifier: MIT OR Apache-2.0
// Authenticated fail-closed API for Isolated Regression Testing Project (WBS N20).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorClaims } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  REGRESSION_PROJECT_SPEC,
  isSafeIsolatedTargetPath,
  referencesProductionScope,
} from "@/lib/regression/fixtureProject";
import {
  createRegressionCase,
  getRegressionLedgerSnapshot,
  isRegressionCasePriority,
  isTestLayer,
  resetIsolatedFixtures,
} from "@/lib/regression/store";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const snapshot = getRegressionLedgerSnapshot(claims.actorId);
  return NextResponse.json(
    {
      project: snapshot.project,
      summary: snapshot.summary,
      coverageGate: snapshot.coverageGate,
      cases: snapshot.cases,
      runs: snapshot.runs,
      fixtures: snapshot.fixtures,
      anomalies: snapshot.anomalies,
    },
    { status: 200 },
  );
}

interface RegressionProjectPostBody {
  action?: unknown;
  layer?: unknown;
  domain?: unknown;
  title?: unknown;
  targetPath?: unknown;
  expectedInvariant?: unknown;
  priority?: unknown;
  lastCoveragePct?: unknown;
  notes?: unknown;
  projectId?: unknown;
  tenantId?: unknown;
  workspaceId?: unknown;
  isolated?: unknown;
  productionWriteBlocked?: unknown;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractRequestActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  let body: RegressionProjectPostBody;
  try {
    body = (await req.json()) as RegressionProjectPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Request payload must be a JSON object." },
      { status: 400 },
    );
  }

  if (body.action === "reset_fixtures") {
    const result = resetIsolatedFixtures(claims.actorId);
    return NextResponse.json(
      {
        ok: true,
        action: "reset_fixtures",
        resetEvent: result.resetEvent,
        fixtures: result.fixtures,
        summary: result.summary,
        coverageGate: result.coverageGate,
      },
      { status: 200 },
    );
  }

  if (body.action !== undefined && body.action !== "create_case") {
    return NextResponse.json(
      {
        error: "INVALID_ACTION",
        message: "Unsupported action. Must be 'reset_fixtures' or 'create_case'.",
      },
      { status: 400 },
    );
  }

  // Isolation guards: reject any attempt to disable isolation or target production scope.
  if (body.isolated === false || body.productionWriteBlocked === false) {
    return NextResponse.json(
      {
        error: "ISOLATION_VIOLATION",
        message: "Regression testing project is strictly isolated; production writes are blocked.",
      },
      { status: 400 },
    );
  }
  if (
    (typeof body.projectId === "string" && body.projectId.trim() !== REGRESSION_PROJECT_SPEC.id) ||
    (typeof body.tenantId === "string" &&
      body.tenantId.trim() !== REGRESSION_PROJECT_SPEC.tenantId) ||
    (typeof body.workspaceId === "string" &&
      body.workspaceId.trim() !== REGRESSION_PROJECT_SPEC.workspaceId)
  ) {
    return NextResponse.json(
      {
        error: "ISOLATION_VIOLATION",
        message: "Only prj-regression-qa / ws-regression-qa isolated scope is permitted.",
      },
      { status: 400 },
    );
  }

  if (!isTestLayer(body.layer)) {
    return NextResponse.json(
      { error: "INVALID_LAYER", message: "layer must be one of: UT, IT, ST, E2E." },
      { status: 400 },
    );
  }

  const domain = typeof body.domain === "string" ? body.domain.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const targetPath = typeof body.targetPath === "string" ? body.targetPath.trim() : "";
  const expectedInvariant =
    typeof body.expectedInvariant === "string" ? body.expectedInvariant.trim() : "";
  const priority = body.priority === undefined ? "P1" : body.priority;

  if (!domain || domain.length > 80) {
    return NextResponse.json(
      { error: "INVALID_DOMAIN", message: "domain must be a non-empty string (<= 80 chars)." },
      { status: 400 },
    );
  }
  if (!title || title.length > 200) {
    return NextResponse.json(
      { error: "INVALID_TITLE", message: "title must be a non-empty string (<= 200 chars)." },
      { status: 400 },
    );
  }
  if (!isSafeIsolatedTargetPath(targetPath)) {
    return NextResponse.json(
      {
        error: "UNSAFE_TARGET_PATH",
        message: "targetPath must be a safe repo-relative path without traversal or scripts.",
      },
      { status: 400 },
    );
  }
  if (referencesProductionScope(domain) || referencesProductionScope(targetPath)) {
    return NextResponse.json(
      {
        error: "ISOLATION_VIOLATION",
        message: "Production target identifiers are forbidden in the isolated QA project.",
      },
      { status: 400 },
    );
  }
  if (!expectedInvariant || expectedInvariant.length > 500) {
    return NextResponse.json(
      {
        error: "INVALID_INVARIANT",
        message: "expectedInvariant must be a non-empty string (<= 500 chars).",
      },
      { status: 400 },
    );
  }
  if (!isRegressionCasePriority(priority)) {
    return NextResponse.json(
      { error: "INVALID_PRIORITY", message: "priority must be one of: P0, P1, P2, P3." },
      { status: 400 },
    );
  }

  let lastCoveragePct: number | undefined;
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
    lastCoveragePct = body.lastCoveragePct;
  }

  let notes: string | undefined;
  if (body.notes !== undefined) {
    if (typeof body.notes !== "string" || body.notes.length > 1000) {
      return NextResponse.json(
        { error: "INVALID_NOTES", message: "notes must be a string (<= 1000 chars)." },
        { status: 400 },
      );
    }
    notes = body.notes.trim() || undefined;
  }

  const created = createRegressionCase(claims.actorId, {
    layer: body.layer,
    domain,
    title,
    targetPath,
    expectedInvariant,
    priority,
    lastCoveragePct,
    notes,
  });

  return NextResponse.json(created, { status: 201 });
}
