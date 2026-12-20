// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/agent/approvalCheckpoint.test.ts

import { describe, it, expect } from "vitest";
import {
  createApprovalTicket,
  approveTicket,
  rejectTicket,
  consumeApprovalToken,
  createShadowCheckpoint,
  markShadowCheckpointRolledBack,
} from "./approvalCheckpoint";

describe("approvalCheckpoint", () => {
  it("creates a pending ticket, issues an appr_ token, and enforces single-use consumption", () => {
    const ticket = createApprovalTicket({
      tenantId: "ten-1",
      sessionId: "ses-1",
      tool: "delete_file",
      targetPath: "crates/domain-agent/src/legacy.rs",
      reason: "Remove deprecated module",
      ttlMs: 60_000,
      nowMs: 1_000,
    });

    expect(ticket.status).toBe("pending");
    expect(ticket.oneTimeToken).toBeNull();
    expect(ticket.expiresAtMs).toBe(61_000);

    const approved = approveTicket(ticket, "ten-1", 2_000);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    expect(approved.token.startsWith("appr_")).toBe(true);
    expect(approved.ticket.status).toBe("approved");
    expect(approved.ticket.oneTimeToken).toBe(approved.token);

    const consumed = consumeApprovalToken(approved.ticket, {
      tenantId: "ten-1",
      sessionId: "ses-1",
      targetPath: "crates/domain-agent/src/legacy.rs",
      token: approved.token,
      nowMs: 3_000,
    });
    expect(consumed.ok).toBe(true);
    if (!consumed.ok) return;
    expect(consumed.ticket.status).toBe("consumed");

    // Single-use replay must fail closed.
    const replay = consumeApprovalToken(consumed.ticket, {
      tenantId: "ten-1",
      sessionId: "ses-1",
      targetPath: "crates/domain-agent/src/legacy.rs",
      token: approved.token,
      nowMs: 3_500,
    });
    expect(replay.ok).toBe(false);
    if (replay.ok) return;
    expect(replay.error).toContain("replay");
  });

  it("rejects cross-tenant, cross-session, cross-path, and expired tokens", () => {
    const ticket = createApprovalTicket({
      tenantId: "ten-a",
      sessionId: "ses-a",
      tool: "rm",
      targetPath: "src/allowed.ts",
      reason: "Clean up temp file",
      ttlMs: 10_000,
      nowMs: 1_000,
    });

    // Cross-tenant approval rejected.
    const wrongTenantApprove = approveTicket(ticket, "ten-b", 2_000);
    expect(wrongTenantApprove.ok).toBe(false);

    // Expired ticket approval rejected.
    const expiredApprove = approveTicket(ticket, "ten-a", 11_000);
    expect(expiredApprove.ok).toBe(false);
    if (!expiredApprove.ok) {
      expect(expiredApprove.ticket?.status).toBe("expired");
    }

    // Valid approval.
    const approved = approveTicket(ticket, "ten-a", 2_000);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    // Cross-tenant consume rejected.
    expect(
      consumeApprovalToken(approved.ticket, {
        tenantId: "ten-b",
        sessionId: "ses-a",
        targetPath: "src/allowed.ts",
        token: approved.token,
        nowMs: 3_000,
      }).ok
    ).toBe(false);

    // Cross-session consume rejected.
    expect(
      consumeApprovalToken(approved.ticket, {
        tenantId: "ten-a",
        sessionId: "ses-b",
        targetPath: "src/allowed.ts",
        token: approved.token,
        nowMs: 3_000,
      }).ok
    ).toBe(false);

    // Cross-path consume rejected.
    expect(
      consumeApprovalToken(approved.ticket, {
        tenantId: "ten-a",
        sessionId: "ses-a",
        targetPath: "src/other.ts",
        token: approved.token,
        nowMs: 3_000,
      }).ok
    ).toBe(false);

    // Expired consume rejected.
    const expiredConsume = consumeApprovalToken(approved.ticket, {
      tenantId: "ten-a",
      sessionId: "ses-a",
      targetPath: "src/allowed.ts",
      token: approved.token,
      nowMs: 12_000,
    });
    expect(expiredConsume.ok).toBe(false);
    if (!expiredConsume.ok) {
      expect(expiredConsume.ticket?.status).toBe("expired");
    }
  });

  it("supports ticket rejection and blocks subsequent approval", () => {
    const ticket = createApprovalTicket({
      tenantId: "ten-1",
      sessionId: "ses-1",
      tool: "git_reset_hard",
      targetPath: "worktree/main",
      reason: "Reset working tree",
      ttlMs: 30_000,
      nowMs: 5_000,
    });

    const rejected = rejectTicket(ticket, "ten-1");
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    expect(rejected.ticket.status).toBe("rejected");

    const afterReject = approveTicket(rejected.ticket, "ten-1", 6_000);
    expect(afterReject.ok).toBe(false);
  });

  it("creates shadow checkpoints and tracks tenant-scoped rollbacks", () => {
    const checkpoint = createShadowCheckpoint({
      tenantId: "ten-a",
      sessionId: "ses-1",
      worktreePath: "D:/Star/.worktrees/p0-approval-snapshot",
      gitRef: "refs/star-shadow/2026-12-20/deadbeef",
      label: "Before destructive edit",
      nowMs: 10_000,
    });

    expect(checkpoint.rolledBack).toBe(false);
    expect(checkpoint.checkpointId.startsWith("chk_")).toBe(true);

    const wrongTenantRollback = markShadowCheckpointRolledBack(
      checkpoint,
      "ten-b"
    );
    expect(wrongTenantRollback.ok).toBe(false);

    const rolled = markShadowCheckpointRolledBack(checkpoint, "ten-a");
    expect(rolled.ok).toBe(true);
    if (!rolled.ok) return;
    expect(rolled.checkpoint.rolledBack).toBe(true);

    // Double rollback fails closed.
    const secondRollback = markShadowCheckpointRolledBack(
      rolled.checkpoint,
      "ten-a"
    );
    expect(secondRollback.ok).toBe(false);
  });
});
