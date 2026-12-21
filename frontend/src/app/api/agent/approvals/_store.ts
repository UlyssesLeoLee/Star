// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/agent/approvals/_store.ts
//
// Bounded server-side in-memory store for ApprovalTickets and ShadowCheckpoints.

import type {
  ApprovalTicket,
  ShadowCheckpoint,
} from "@/lib/agent/approvalCheckpoint";

export const MAX_STORE_ENTRIES = 1024;

export const ticketsById = new Map<string, ApprovalTicket>();
export const checkpointsById = new Map<string, ShadowCheckpoint>();

/** Test-only helper to clear the in-memory approval store between test cases. */
export function _resetApprovalStoreForTests(): void {
  ticketsById.clear();
  checkpointsById.clear();
}

export function refreshTicketExpiry(
  ticket: ApprovalTicket,
  nowMs: number,
): ApprovalTicket {
  if (
    (ticket.status === "pending" || ticket.status === "approved") &&
    nowMs >= ticket.expiresAtMs
  ) {
    const expired: ApprovalTicket = { ...ticket, status: "expired" };
    ticketsById.set(ticket.ticketId, expired);
    return expired;
  }
  return ticket;
}

export function pruneTicketsIfNeeded(nowMs: number): void {
  if (ticketsById.size < MAX_STORE_ENTRIES) return;
  for (const [id, ticket] of ticketsById) {
    if (
      ticket.status === "expired" ||
      ticket.status === "consumed" ||
      ticket.status === "rejected" ||
      nowMs >= ticket.expiresAtMs
    ) {
      ticketsById.delete(id);
    }
    if (ticketsById.size < MAX_STORE_ENTRIES) return;
  }
  while (ticketsById.size >= MAX_STORE_ENTRIES) {
    const oldestKey = ticketsById.keys().next().value;
    if (oldestKey === undefined) break;
    ticketsById.delete(oldestKey);
  }
}

export function pruneCheckpointsIfNeeded(): void {
  if (checkpointsById.size < MAX_STORE_ENTRIES) return;
  for (const [id, checkpoint] of checkpointsById) {
    if (checkpoint.rolledBack) {
      checkpointsById.delete(id);
    }
    if (checkpointsById.size < MAX_STORE_ENTRIES) return;
  }
  while (checkpointsById.size >= MAX_STORE_ENTRIES) {
    const oldestKey = checkpointsById.keys().next().value;
    if (oldestKey === undefined) break;
    checkpointsById.delete(oldestKey);
  }
}
