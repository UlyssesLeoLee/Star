// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/agent/approvals/route.ts
//
// Authenticated interactive approval & shadow checkpoint API (N8.1).
// Enforces strict verified-JWT actor isolation, bounded in-memory storage,
// path traversal rejection, one-time token redaction on GET, and replay/cross-actor guards.

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import { unauthorizedResponse } from "@/app/api/providers/_shared/apiHelpers";
import {
  approveTicket,
  consumeApprovalToken,
  createApprovalTicket,
  createShadowCheckpoint,
  markShadowCheckpointRolledBack,
  rejectTicket,
  type ApprovalTicket,
  type ShadowCheckpoint,
} from "@/lib/agent/approvalCheckpoint";
import { buildShadowGitRollbackPlan } from "@/lib/agent/shadowRollbackBridge";

import {
  checkpointsById,
  pruneCheckpointsIfNeeded,
  pruneTicketsIfNeeded,
  refreshTicketExpiry,
  ticketsById,
} from "./_store";
import {
  detectEdgeStoreMode,
  loadCollection,
  saveCollection,
} from "@/lib/server/edgeStateStore";

const APPROVAL_TICKETS_NAMESPACE = "approvals_tickets";
const APPROVAL_CHECKPOINTS_NAMESPACE = "approvals_checkpoints";

let approvalsHydrated = false;
let approvalsHydrationPromise: Promise<void> | null = null;

async function ensureApprovalsHydrated(actorId: string): Promise<void> {
  const mode = detectEdgeStoreMode();
  if (mode === "memory") {
    approvalsHydrated = true;
    return;
  }
  // In postgres_rls mode, always refresh the actor's RLS-scoped rows per request so
  // peer Serverless Lambdas never serve or overwrite stale consumed one-time tokens.
  if (mode === "postgres_rls") {
    const [savedTickets, savedCheckpoints] = await Promise.all([
      loadCollection<ApprovalTicket>(APPROVAL_TICKETS_NAMESPACE, { tenantId: actorId }),
      loadCollection<ShadowCheckpoint>(APPROVAL_CHECKPOINTS_NAMESPACE, { tenantId: actorId }),
    ]);
    for (const [id, t] of ticketsById) {
      if (t.tenantId === actorId) ticketsById.delete(id);
    }
    for (const ticket of savedTickets) {
      if (ticket && typeof ticket.ticketId === "string" && ticket.tenantId === actorId) {
        ticketsById.set(ticket.ticketId, ticket);
      }
    }
    for (const [id, c] of checkpointsById) {
      if (c.tenantId === actorId) checkpointsById.delete(id);
    }
    for (const cp of savedCheckpoints) {
      if (cp && typeof cp.checkpointId === "string" && cp.tenantId === actorId) {
        checkpointsById.set(cp.checkpointId, cp);
      }
    }
    return;
  }
  if (approvalsHydrated) return;
  if (approvalsHydrationPromise) {
    return approvalsHydrationPromise;
  }
  approvalsHydrationPromise = (async () => {
    try {
      if (ticketsById.size === 0) {
        const savedTickets = await loadCollection<ApprovalTicket>(
          APPROVAL_TICKETS_NAMESPACE,
        );
        for (const ticket of savedTickets) {
          if (
            ticket &&
            typeof ticket.ticketId === "string" &&
            !ticketsById.has(ticket.ticketId)
          ) {
            ticketsById.set(ticket.ticketId, ticket);
          }
        }
      }
      if (checkpointsById.size === 0) {
        const savedCheckpoints = await loadCollection<ShadowCheckpoint>(
          APPROVAL_CHECKPOINTS_NAMESPACE,
        );
        for (const checkpoint of savedCheckpoints) {
          if (
            checkpoint &&
            typeof checkpoint.checkpointId === "string" &&
            !checkpointsById.has(checkpoint.checkpointId)
          ) {
            checkpointsById.set(checkpoint.checkpointId, checkpoint);
          }
        }
      }
    } finally {
      approvalsHydrated = true;
      approvalsHydrationPromise = null;
    }
  })();
  return approvalsHydrationPromise;
}

async function persistTicketsDurable(actorId: string): Promise<void> {
  const mode = detectEdgeStoreMode();
  if (mode === "memory") return;
  const items =
    mode === "postgres_rls"
      ? Array.from(ticketsById.values()).filter((t) => t.tenantId === actorId)
      : Array.from(ticketsById.values());
  await saveCollection(
    APPROVAL_TICKETS_NAMESPACE,
    items,
    mode === "postgres_rls" ? { tenantId: actorId } : undefined,
  ).catch(() => {});
}

async function persistCheckpointsDurable(actorId: string): Promise<void> {
  const mode = detectEdgeStoreMode();
  if (mode === "memory") return;
  const items =
    mode === "postgres_rls"
      ? Array.from(checkpointsById.values()).filter((c) => c.tenantId === actorId)
      : Array.from(checkpointsById.values());
  await saveCollection(
    APPROVAL_CHECKPOINTS_NAMESPACE,
    items,
    mode === "postgres_rls" ? { tenantId: actorId } : undefined,
  ).catch(() => {});
}

function hasPathTraversal(rawPath: string): boolean {
  if (rawPath.includes("\0") || rawPath.includes("%")) return true;
  if (/^[a-zA-Z]:/.test(rawPath) || rawPath.startsWith("/") || rawPath.startsWith("\\")) {
    return true;
  }
  const segments = rawPath.replace(/\\/g, "/").split("/");
  return segments.includes("..");
}

function isValidGitRef(gitRef: string): boolean {
  return (
    gitRef.length > 0 &&
    gitRef.length <= 256 &&
    !gitRef.startsWith("-") &&
    !gitRef.includes("..") &&
    /^[A-Za-z0-9_./-]+$/.test(gitRef)
  );
}

function redactTicket(ticket: ApprovalTicket): ApprovalTicket {
  return {
    ...ticket,
    oneTimeToken: null,
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  await ensureApprovalsHydrated(actorId);

  const nowMs = Date.now();
  const tickets: ApprovalTicket[] = [];
  let ticketsMutated = false;
  for (const rawTicket of ticketsById.values()) {
    if (rawTicket.tenantId !== actorId) continue;
    const current = refreshTicketExpiry(rawTicket, nowMs);
    if (current !== rawTicket) {
      ticketsMutated = true;
    }
    tickets.push(redactTicket(current));
  }
  if (ticketsMutated) {
    await persistTicketsDurable(actorId);
  }

  const checkpoints: ShadowCheckpoint[] = [];
  for (const checkpoint of checkpointsById.values()) {
    if (checkpoint.tenantId !== actorId) continue;
    checkpoints.push(checkpoint);
  }

  tickets.sort((a, b) => b.createdAtMs - a.createdAtMs);
  checkpoints.sort((a, b) => b.createdAtMs - a.createdAtMs);

  return NextResponse.json({ tickets, checkpoints }, { status: 200 });
}

interface ApprovalPostBody {
  action?: "request" | "approve" | "reject" | "consume" | "rollback";
  ticketId?: string;
  checkpointId?: string;
  tool?: string;
  targetPath?: string;
  reason?: string;
  ttlMs?: number;
  sessionId?: string;
  gitRef?: string;
  worktreePath?: string;
  label?: string;
  createCheckpoint?: boolean;
  oneTimeToken?: string;
  token?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  await ensureApprovalsHydrated(actorId);

  let body: ApprovalPostBody;
  try {
    body = (await req.json()) as ApprovalPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || typeof body.action !== "string") {
    return NextResponse.json(
      { error: "INVALID_ACTION", message: "Missing or invalid action." },
      { status: 400 },
    );
  }

  const nowMs = Date.now();

  switch (body.action) {
    case "request": {
      const tool = typeof body.tool === "string" ? body.tool.trim() : "";
      const targetPath = typeof body.targetPath === "string" ? body.targetPath.trim() : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      const sessionId =
        typeof body.sessionId === "string" && body.sessionId.trim().length > 0
          ? body.sessionId.trim()
          : "default-session";

      if (!tool || !targetPath || !reason) {
        return NextResponse.json(
          {
            error: "MISSING_FIELDS",
            message: "tool, targetPath, and reason are required.",
          },
          { status: 400 },
        );
      }

      if (hasPathTraversal(targetPath)) {
        return NextResponse.json(
          {
            error: "PATH_TRAVERSAL_REJECTED",
            message: "targetPath must not contain '..' path traversal segments.",
          },
          { status: 400 },
        );
      }

      const worktreePath =
        typeof body.worktreePath === "string" && body.worktreePath.trim().length > 0
          ? body.worktreePath.trim()
          : ".";
      if (hasPathTraversal(worktreePath)) {
        return NextResponse.json(
          {
            error: "PATH_TRAVERSAL_REJECTED",
            message: "worktreePath must not contain '..' path traversal segments.",
          },
          { status: 400 },
        );
      }

      const gitRef = typeof body.gitRef === "string" ? body.gitRef.trim() : "";
      if (gitRef.length > 0 && !isValidGitRef(gitRef)) {
        return NextResponse.json(
          {
            error: "INVALID_GIT_REF",
            message: "gitRef must not start with '-', contain '..', or contain invalid characters.",
          },
          { status: 400 },
        );
      }

      const ttlMs =
        typeof body.ttlMs === "number" && Number.isFinite(body.ttlMs) && body.ttlMs >= 0
          ? Math.min(body.ttlMs, 24 * 60 * 60 * 1000)
          : undefined;

      pruneTicketsIfNeeded(nowMs, actorId);
      const ticket = createApprovalTicket({
        tenantId: actorId,
        sessionId,
        tool,
        targetPath,
        reason,
        ttlMs,
        nowMs,
      });
      ticketsById.set(ticket.ticketId, ticket);
      await persistTicketsDurable(actorId);

      let checkpoint: ShadowCheckpoint | null = null;
      if (gitRef.length > 0 || body.createCheckpoint === true) {
        pruneCheckpointsIfNeeded(actorId);
        checkpoint = createShadowCheckpoint({
          tenantId: actorId,
          sessionId,
          worktreePath,
          gitRef: gitRef || "HEAD",
          label:
            typeof body.label === "string" && body.label.trim().length > 0
              ? body.label.trim()
              : `${tool}: ${targetPath}`,
          nowMs,
        });
        checkpointsById.set(checkpoint.checkpointId, checkpoint);
        await persistCheckpointsDurable(actorId);
      }

      return NextResponse.json(
        { ticket: redactTicket(ticket), checkpoint },
        { status: 201 },
      );
    }

    case "approve": {
      const ticketId = typeof body.ticketId === "string" ? body.ticketId.trim() : "";
      if (!ticketId) {
        return NextResponse.json(
          { error: "MISSING_TICKET_ID", message: "ticketId is required." },
          { status: 400 },
        );
      }

      const existing = ticketsById.get(ticketId);
      if (!existing) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Approval ticket not found." },
          { status: 404 },
        );
      }

      if (existing.tenantId !== actorId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-actor approval is forbidden." },
          { status: 403 },
        );
      }

      const result = approveTicket(existing, actorId, nowMs);
      if (!result.ok) {
        if (result.ticket) {
          ticketsById.set(ticketId, result.ticket);
          await persistTicketsDurable(actorId);
        }
        return NextResponse.json(
          { error: "CONFLICT", message: result.error },
          { status: 409 },
        );
      }

      ticketsById.set(ticketId, result.ticket);
      await persistTicketsDurable(actorId);
      return NextResponse.json(
        {
          ticket: redactTicket(result.ticket),
          oneTimeToken: result.token,
        },
        { status: 200 },
      );
    }

    case "reject": {
      const ticketId = typeof body.ticketId === "string" ? body.ticketId.trim() : "";
      if (!ticketId) {
        return NextResponse.json(
          { error: "MISSING_TICKET_ID", message: "ticketId is required." },
          { status: 400 },
        );
      }

      const existing = ticketsById.get(ticketId);
      if (!existing) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Approval ticket not found." },
          { status: 404 },
        );
      }

      if (existing.tenantId !== actorId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-actor rejection is forbidden." },
          { status: 403 },
        );
      }

      const current = refreshTicketExpiry(existing, nowMs);
      if (current.status !== existing.status) {
        await persistTicketsDurable(actorId);
      }
      const result = rejectTicket(current, actorId);
      if (!result.ok) {
        return NextResponse.json(
          { error: "CONFLICT", message: result.error },
          { status: 409 },
        );
      }

      ticketsById.set(ticketId, result.ticket);
      await persistTicketsDurable(actorId);
      return NextResponse.json(
        { ticket: redactTicket(result.ticket) },
        { status: 200 },
      );
    }

    case "consume": {
      const ticketId = typeof body.ticketId === "string" ? body.ticketId.trim() : "";
      const token =
        typeof body.oneTimeToken === "string"
          ? body.oneTimeToken.trim()
          : typeof body.token === "string"
            ? body.token.trim()
            : "";
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const tool = typeof body.tool === "string" ? body.tool.trim() : "";
      const targetPath = typeof body.targetPath === "string" ? body.targetPath.trim() : "";

      if (!ticketId || !token || !sessionId || !tool || !targetPath) {
        return NextResponse.json(
          {
            error: "MISSING_FIELDS",
            message: "ticketId, oneTimeToken, sessionId, tool, and targetPath are required.",
          },
          { status: 400 },
        );
      }

      const existing = ticketsById.get(ticketId);
      if (!existing) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Approval ticket not found." },
          { status: 404 },
        );
      }

      if (existing.tenantId !== actorId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-actor token consumption is forbidden." },
          { status: 403 },
        );
      }

      if (existing.sessionId !== sessionId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Session mismatch for approval token." },
          { status: 403 },
        );
      }

      if (existing.tool !== tool) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-tool token reuse is forbidden." },
          { status: 403 },
        );
      }

      if (hasPathTraversal(targetPath) || existing.targetPath !== targetPath) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Target path mismatch for approval token." },
          { status: 403 },
        );
      }

      const result = consumeApprovalToken(existing, {
        tenantId: actorId,
        sessionId,
        tool,
        targetPath,
        token,
        nowMs,
      });

      if (!result.ok) {
        if (result.ticket) {
          ticketsById.set(ticketId, result.ticket);
          await persistTicketsDurable(actorId);
        }
        const isTokenError =
          result.error.includes("mismatch") || result.error.includes("invalid approval token");
        return NextResponse.json(
          { error: isTokenError ? "FORBIDDEN" : "CONFLICT", message: result.error },
          { status: isTokenError ? 403 : 409 },
        );
      }

      ticketsById.set(ticketId, result.ticket);
      await persistTicketsDurable(actorId);
      return NextResponse.json(
        { ticket: redactTicket(result.ticket), consumed: true },
        { status: 200 },
      );
    }

    case "rollback": {
      const checkpointId =
        typeof body.checkpointId === "string" ? body.checkpointId.trim() : "";
      if (!checkpointId) {
        return NextResponse.json(
          { error: "MISSING_CHECKPOINT_ID", message: "checkpointId is required." },
          { status: 400 },
        );
      }

      const existing = checkpointsById.get(checkpointId);
      if (!existing) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Shadow checkpoint not found." },
          { status: 404 },
        );
      }

      if (existing.tenantId !== actorId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-actor checkpoint rollback is forbidden." },
          { status: 403 },
        );
      }

      const result = markShadowCheckpointRolledBack(existing, actorId);
      if (!result.ok) {
        return NextResponse.json(
          { error: "CONFLICT", message: result.error },
          { status: 409 },
        );
      }

      checkpointsById.set(checkpointId, result.checkpoint);
      await persistCheckpointsDurable(actorId);
      const rollbackPlan = buildShadowGitRollbackPlan(result.checkpoint);
      return NextResponse.json(
        { checkpoint: result.checkpoint, rollbackPlan },
        { status: 200 },
      );
    }

    default:
      return NextResponse.json(
        {
          error: "INVALID_ACTION",
          message: "Unsupported action. Must be request, approve, reject, consume, or rollback.",
        },
        { status: 400 },
      );
  }
}
