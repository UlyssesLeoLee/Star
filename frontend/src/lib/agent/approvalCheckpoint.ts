// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/agent/approvalCheckpoint.ts
//
// Interactive approval token and shadow checkpoint / rollback guard (P0-2).
// Mirrors `crates/domain-agent/src/approval_checkpoint.rs`.

export type ApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "expired"
  | "consumed";

export interface ApprovalTicket {
  ticketId: string;
  tenantId: string;
  sessionId: string;
  tool: string;
  targetPath: string;
  reason: string;
  status: ApprovalStatus;
  createdAtMs: number;
  expiresAtMs: number;
  oneTimeToken: string | null;
}

export interface ShadowCheckpoint {
  checkpointId: string;
  tenantId: string;
  sessionId: string;
  worktreePath: string;
  gitRef: string;
  label: string;
  createdAtMs: number;
  rolledBack: boolean;
}

export interface CreateApprovalTicketInput {
  tenantId: string;
  sessionId: string;
  tool: string;
  targetPath: string;
  reason: string;
  ttlMs?: number;
  nowMs?: number;
  ticketId?: string;
}

export interface CreateShadowCheckpointInput {
  tenantId: string;
  sessionId: string;
  worktreePath: string;
  gitRef: string;
  label: string;
  nowMs?: number;
  checkpointId?: string;
}

export interface ConsumeApprovalTokenInput {
  tenantId: string;
  sessionId: string;
  /** Optional tool name binding; when provided, cross-tool reuse is rejected. */
  tool?: string;
  targetPath: string;
  token: string;
  nowMs?: number;
}

export type ApproveTicketResult =
  | { ok: true; ticket: ApprovalTicket; token: string }
  | { ok: false; error: string; ticket?: ApprovalTicket };

export type RejectTicketResult =
  | { ok: true; ticket: ApprovalTicket }
  | { ok: false; error: string };

export type ConsumeApprovalTokenResult =
  | { ok: true; ticket: ApprovalTicket }
  | { ok: false; error: string; ticket?: ApprovalTicket };

export type RollbackCheckpointResult =
  | { ok: true; checkpoint: ShadowCheckpoint }
  | { ok: false; error: string };

const DEFAULT_TTL_MS = 5 * 60 * 1000;

let fallbackCounter = 0;

function generateId(prefix: string): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
  }
  fallbackCounter += 1;
  return `${prefix}_${Date.now().toString(16)}${fallbackCounter.toString(16).padStart(8, "0")}`;
}

/**
 * Creates a new pending ApprovalTicket bound to a tenant, session, tool, and target path.
 */
export function createApprovalTicket(
  input: CreateApprovalTicketInput
): ApprovalTicket {
  const nowMs = input.nowMs ?? Date.now();
  const ttlMs = Math.max(0, input.ttlMs ?? DEFAULT_TTL_MS);

  return {
    ticketId: input.ticketId ?? generateId("tkt"),
    tenantId: input.tenantId,
    sessionId: input.sessionId,
    tool: input.tool,
    targetPath: input.targetPath,
    reason: input.reason,
    status: "pending",
    createdAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
    oneTimeToken: null,
  };
}

/**
 * Approves a pending ticket and issues a unique one-time `appr_` token.
 * Fails closed on tenant mismatch, non-pending status, or expiry.
 */
export function approveTicket(
  ticket: ApprovalTicket,
  tenantId: string,
  nowMs: number = Date.now()
): ApproveTicketResult {
  if (ticket.tenantId !== tenantId) {
    return { ok: false, error: "tenant mismatch for approval ticket" };
  }

  if (ticket.status !== "pending") {
    return {
      ok: false,
      error: `approval ticket is not pending (current status: ${ticket.status})`,
    };
  }

  if (nowMs >= ticket.expiresAtMs) {
    return {
      ok: false,
      error: "approval ticket expired",
      ticket: { ...ticket, status: "expired" },
    };
  }

  const token = generateId("appr");
  const updated: ApprovalTicket = {
    ...ticket,
    status: "approved",
    oneTimeToken: token,
  };

  return { ok: true, ticket: updated, token };
}

/**
 * Rejects a pending approval ticket so no token can be issued.
 */
export function rejectTicket(
  ticket: ApprovalTicket,
  tenantId: string
): RejectTicketResult {
  if (ticket.tenantId !== tenantId) {
    return { ok: false, error: "tenant mismatch for approval ticket" };
  }

  if (ticket.status !== "pending") {
    return {
      ok: false,
      error: `approval ticket is not pending (current status: ${ticket.status})`,
    };
  }

  return {
    ok: true,
    ticket: { ...ticket, status: "rejected" },
  };
}

/**
 * Verifies and consumes a single-use approval token.
 * Enforces tenant, session, target path, expiry, and replay protection.
 */
export function consumeApprovalToken(
  ticket: ApprovalTicket,
  input: ConsumeApprovalTokenInput
): ConsumeApprovalTokenResult {
  if (!input.token.startsWith("appr_")) {
    return { ok: false, error: "invalid approval token format" };
  }

  if (ticket.tenantId !== input.tenantId) {
    return { ok: false, error: "tenant mismatch for approval token" };
  }

  if (ticket.sessionId !== input.sessionId) {
    return { ok: false, error: "session mismatch for approval token" };
  }

  if (input.tool !== undefined && ticket.tool !== input.tool) {
    return {
      ok: false,
      error: `tool mismatch for approval token: expected '${ticket.tool}', got '${input.tool}'`,
    };
  }

  if (
    input.targetPath.replace(/\\/g, "/").split("/").includes("..") ||
    ticket.targetPath !== input.targetPath
  ) {
    return {
      ok: false,
      error: `target path mismatch: expected '${ticket.targetPath}', got '${input.targetPath}'`,
    };
  }

  if (ticket.status === "consumed") {
    return {
      ok: false,
      error: "approval token already consumed (replay rejected)",
    };
  }

  if (ticket.status === "expired") {
    return { ok: false, error: "approval token expired" };
  }

  if (ticket.status === "rejected") {
    return { ok: false, error: "approval ticket was rejected" };
  }

  if (ticket.status !== "approved") {
    return { ok: false, error: "approval ticket has not been approved" };
  }

  const nowMs = input.nowMs ?? Date.now();
  if (nowMs >= ticket.expiresAtMs) {
    return {
      ok: false,
      error: "approval token expired",
      ticket: { ...ticket, status: "expired" },
    };
  }

  const expected = ticket.oneTimeToken ?? "";
  const presented = input.token ?? "";
  let diff = expected.length ^ presented.length;
  const maxLen = Math.max(expected.length, presented.length);
  for (let i = 0; i < maxLen; i++) {
    diff |= (expected.charCodeAt(i) || 0) ^ (presented.charCodeAt(i) || 0);
  }
  if (expected.length === 0 || diff !== 0) {
    return { ok: false, error: "approval token mismatch" };
  }

  return {
    ok: true,
    ticket: { ...ticket, status: "consumed", oneTimeToken: null },
  };
}

/**
 * Records a shadow checkpoint captured before running an approved edit or deletion.
 */
export function createShadowCheckpoint(
  input: CreateShadowCheckpointInput
): ShadowCheckpoint {
  return {
    checkpointId: input.checkpointId ?? generateId("chk"),
    tenantId: input.tenantId,
    sessionId: input.sessionId,
    worktreePath: input.worktreePath,
    gitRef: input.gitRef,
    label: input.label,
    createdAtMs: input.nowMs ?? Date.now(),
    rolledBack: false,
  };
}

/**
 * Marks a shadow checkpoint as rolled back for the owning tenant.
 */
export function markShadowCheckpointRolledBack(
  checkpoint: ShadowCheckpoint,
  tenantId: string
): RollbackCheckpointResult {
  if (checkpoint.tenantId !== tenantId) {
    return { ok: false, error: "tenant mismatch for shadow checkpoint" };
  }

  if (checkpoint.rolledBack) {
    return { ok: false, error: "shadow checkpoint already rolled back" };
  }

  return {
    ok: true,
    checkpoint: { ...checkpoint, rolledBack: true },
  };
}
