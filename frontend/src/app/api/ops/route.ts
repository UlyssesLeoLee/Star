// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/ops/route.ts
//
// Authenticated Operations Health & RBAC-guarded Ops Mutation API with Audit Logging (N9.1).

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import {
  ALLOWED_OPS_ACTIONS,
  extractVerifiedActorClaims,
  getOpsHealthSummary,
  hasOpsAdminRole,
  isAllowedOpsAction,
  listOpsAuditEvents,
  recordOpsAuditEvent,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  return NextResponse.json(
    {
      health: getOpsHealthSummary(),
      auditEvents: listOpsAuditEvents(actorId),
    },
    { status: 200 },
  );
}

interface OpsPostBody {
  action?: string;
  target?: string;
  reason?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  if (!hasOpsAdminRole(claims)) {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Admin, tenant_admin, or platform_operator role is required for ops actions.",
      },
      { status: 403 },
    );
  }

  let body: OpsPostBody;
  try {
    body = (await req.json()) as OpsPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || !isAllowedOpsAction(body.action)) {
    return NextResponse.json(
      {
        error: "INVALID_ACTION",
        message: `action must be one of: ${ALLOWED_OPS_ACTIONS.join(", ")}.`,
      },
      { status: 400 },
    );
  }

  const target =
    typeof body.target === "string" && body.target.trim().length > 0
      ? body.target.trim().slice(0, 128)
      : "default";
  const reason =
    typeof body.reason === "string" && body.reason.trim().length > 0
      ? body.reason.trim().slice(0, 500)
      : undefined;

  const auditEvent = recordOpsAuditEvent(claims, {
    action: body.action,
    target,
    reason,
  });

  return NextResponse.json(
    {
      ok: true,
      auditEvent,
      health: getOpsHealthSummary(),
    },
    { status: 200 },
  );
}
