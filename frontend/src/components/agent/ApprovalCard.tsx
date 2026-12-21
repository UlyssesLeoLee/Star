// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/components/agent/ApprovalCard.tsx
//
// Interactive Approval Card (P0-2): displays a guarded tool request with its
// target path, rationale, shadow snapshot badge, and Approve & Issue Token /
// Reject actions.
"use client";

import { memo, useState } from "react";
import type {
  ApprovalStatus,
  ApprovalTicket,
  ShadowCheckpoint,
} from "@/lib/agent/approvalCheckpoint";
import { approveTicket, rejectTicket } from "@/lib/agent/approvalCheckpoint";

export interface ApprovalCardProps {
  /** Approval ticket requiring human review. */
  ticket: ApprovalTicket;
  /** Optional shadow checkpoint captured prior to mutation. */
  checkpoint?: ShadowCheckpoint;
  /** Invoked when the ticket is approved and a one-time `appr_*` token is issued. */
  onApprove?: (ticket: ApprovalTicket, token: string) => void;
  /** Invoked when the ticket is rejected. */
  onReject?: (ticket: ApprovalTicket) => void;
  /** Optional rollback trigger when a shadow checkpoint is attached. */
  onRollback?: (checkpoint: ShadowCheckpoint) => void;
}

function statusBadgeClass(status: ApprovalStatus): string {
  switch (status) {
    case "pending":
      return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300";
    case "approved":
      return "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300";
    case "consumed":
      return "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300";
    case "rejected":
      return "border-red-300 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-300";
    case "expired":
      return "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400";
  }
}

function ApprovalCardInner({
  ticket,
  checkpoint,
  onApprove,
  onReject,
  onRollback,
}: ApprovalCardProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isPending = ticket.status === "pending";

  const handleApprove = () => {
    setErrorMessage(null);
    const result = approveTicket(ticket, ticket.tenantId);
    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }
    onApprove?.(result.ticket, result.token);
  };

  const handleReject = () => {
    setErrorMessage(null);
    const result = rejectTicket(ticket, ticket.tenantId);
    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }
    onReject?.(result.ticket);
  };

  return (
    <div
      data-testid="approval-card"
      className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Approval Required
          </span>
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            {ticket.tool}
          </code>
        </div>
        <span
          data-testid="approval-status-badge"
          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadgeClass(ticket.status)}`}
        >
          {ticket.status}
        </span>
      </div>

      <div className="mb-2 space-y-1 text-slate-700 dark:text-slate-300">
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0 font-medium text-slate-500 dark:text-slate-400">
            Target Path:
          </span>
          <code
            data-testid="approval-target-path"
            className="break-all font-mono text-[11px] text-slate-900 dark:text-slate-100"
          >
            {ticket.targetPath}
          </code>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0 font-medium text-slate-500 dark:text-slate-400">
            Reason:
          </span>
          <span data-testid="approval-reason">{ticket.reason}</span>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span
          data-testid="shadow-snapshot-badge"
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
            checkpoint?.rolledBack
              ? "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-300"
              : checkpoint
                ? "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-300"
                : "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          <span>Shadow Snapshot:</span>
          <span className="font-mono">
            {checkpoint
              ? checkpoint.rolledBack
                ? `${checkpoint.gitRef} (rolled back)`
                : checkpoint.gitRef
              : "armed"}
          </span>
        </span>
        {checkpoint && !checkpoint.rolledBack && onRollback ? (
          <button
            type="button"
            onClick={() => onRollback(checkpoint)}
            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Rollback Snapshot
          </button>
        ) : null}
      </div>

      {ticket.oneTimeToken ? (
        <div
          data-testid="approval-token-preview"
          className="mb-3 rounded border border-emerald-200 bg-emerald-50/70 px-2 py-1 font-mono text-[11px] text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          One-time token issued: {ticket.oneTimeToken.slice(0, 5)}***
          {ticket.oneTimeToken.slice(-4)} (single-use, redacted)
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mb-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={!isPending}
          onClick={handleReject}
          className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40"
        >
          Reject
        </button>
        <button
          type="button"
          disabled={!isPending}
          onClick={handleApprove}
          className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Approve &amp; Issue Token
        </button>
      </div>
    </div>
  );
}

export const ApprovalCard = memo(ApprovalCardInner);
export default ApprovalCard;
