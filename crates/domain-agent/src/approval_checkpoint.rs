//! Interactive approval tokens and shadow checkpoint / rollback guard (P0-2).
//!
//! Provides single-use, tenant- and path-scoped approval tokens (`appr_*`) for
//! destructive or high-impact agent tool calls, paired with shadow git
//! checkpoint tracking so edits can be rolled back cleanly if needed.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

/// Lifecycle state of an interactive [`ApprovalTicket`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalStatus {
    /// Ticket has been created and is awaiting human review.
    Pending,
    /// Ticket was approved and a single-use token was issued.
    Approved,
    /// Ticket was explicitly rejected by the reviewer.
    Rejected,
    /// Ticket or its issued token passed `expires_at_ms` before consumption.
    Expired,
    /// Issued one-time token has been verified and consumed; replay is forbidden.
    Consumed,
}

/// Interactive approval ticket gating a sensitive agent tool invocation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApprovalTicket {
    /// Unique identifier for this approval ticket.
    pub ticket_id: Uuid,
    /// Tenant owning the session and ticket (enforces strict tenant isolation).
    pub tenant_id: Uuid,
    /// Agent session requesting approval.
    pub session_id: Uuid,
    /// Name of the tool requiring human approval (e.g. `delete_file`, `git_reset_hard`).
    pub tool: String,
    /// Target filesystem or repository path bound to this approval.
    pub target_path: String,
    /// Human-readable rationale explaining why the operation is requested.
    pub reason: String,
    /// Current lifecycle status of the ticket.
    pub status: ApprovalStatus,
    /// Ticket creation timestamp in Unix epoch milliseconds.
    pub created_at_ms: u64,
    /// Ticket expiration timestamp in Unix epoch milliseconds.
    pub expires_at_ms: u64,
    /// One-time approval token (`appr_*`), populated once approved.
    pub one_time_token: Option<String>,
}

/// Shadow git checkpoint recorded prior to executing an approved mutation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ShadowCheckpoint {
    /// Unique identifier for this shadow checkpoint.
    pub checkpoint_id: Uuid,
    /// Tenant owning the worktree and checkpoint.
    pub tenant_id: Uuid,
    /// Agent session associated with this checkpoint.
    pub session_id: Uuid,
    /// Absolute or repo-relative worktree path snapshotted before mutation.
    pub worktree_path: String,
    /// Git commit SHA or shadow ref (e.g. `refs/star-shadow/...`) captured for rollback.
    pub git_ref: String,
    /// Human-readable label describing the checkpoint.
    pub label: String,
    /// Checkpoint creation timestamp in Unix epoch milliseconds.
    pub created_at_ms: u64,
    /// Whether this checkpoint has already been rolled back.
    pub rolled_back: bool,
}

const MAX_STORE_ENTRIES: usize = 4_096;

#[derive(Debug, Default)]
struct StoreState {
    tickets: HashMap<Uuid, ApprovalTicket>,
    token_index: HashMap<String, Uuid>,
    checkpoints: HashMap<Uuid, ShadowCheckpoint>,
}

impl StoreState {
    fn prune_if_needed(&mut self, now_ms: u64) {
        if self.tickets.len() > MAX_STORE_ENTRIES {
            let mut expired_ids: Vec<Uuid> = self
                .tickets
                .iter()
                .filter(|(_, t)| {
                    t.expires_at_ms <= now_ms
                        || matches!(
                            t.status,
                            ApprovalStatus::Consumed
                                | ApprovalStatus::Rejected
                                | ApprovalStatus::Expired
                        )
                })
                .map(|(id, _)| *id)
                .collect();
            if expired_ids.is_empty() {
                if let Some((&oldest_id, _)) =
                    self.tickets.iter().min_by_key(|(_, t)| t.created_at_ms)
                {
                    expired_ids.push(oldest_id);
                }
            }
            for id in expired_ids {
                if let Some(removed) = self.tickets.remove(&id) {
                    if let Some(tok) = removed.one_time_token {
                        self.token_index.remove(&tok);
                    }
                }
            }
        }
        if self.checkpoints.len() > MAX_STORE_ENTRIES {
            if let Some((&oldest_id, _)) =
                self.checkpoints.iter().min_by_key(|(_, c)| c.created_at_ms)
            {
                self.checkpoints.remove(&oldest_id);
            }
        }
    }
}

/// Thread-safe in-memory store managing one-time approval tokens and shadow checkpoints.
#[derive(Debug, Default)]
pub struct ApprovalCheckpointStore {
    state: RwLock<StoreState>,
}

impl ApprovalCheckpointStore {
    /// Creates a new empty [`ApprovalCheckpointStore`].
    pub fn new() -> Self {
        Self::default()
    }

    /// Creates and stores a new [`ApprovalTicket`] in [`ApprovalStatus::Pending`] state.
    pub fn request_approval(
        &self,
        tenant_id: Uuid,
        session_id: Uuid,
        tool: impl Into<String>,
        target_path: impl Into<String>,
        reason: impl Into<String>,
        ttl_ms: u64,
    ) -> ApprovalTicket {
        let now_ms = current_time_ms();
        let ticket = ApprovalTicket {
            ticket_id: Uuid::new_v4(),
            tenant_id,
            session_id,
            tool: tool.into(),
            target_path: target_path.into(),
            reason: reason.into(),
            status: ApprovalStatus::Pending,
            created_at_ms: now_ms,
            expires_at_ms: now_ms.saturating_add(ttl_ms),
            one_time_token: None,
        };

        let mut guard = self.state.write().unwrap_or_else(|e| e.into_inner());
        guard.prune_if_needed(now_ms);
        guard.tickets.insert(ticket.ticket_id, ticket.clone());
        ticket
    }

    /// Approves a pending ticket and issues a unique one-time token prefixed with `appr_`.
    ///
    /// Fails closed if the ticket does not exist, belongs to a different tenant,
    /// is not in [`ApprovalStatus::Pending`] state, or has expired.
    pub fn approve_ticket(&self, tenant_id: Uuid, ticket_id: Uuid) -> Result<String, String> {
        let now_ms = current_time_ms();
        let mut guard = self.state.write().unwrap_or_else(|e| e.into_inner());

        let (session_id, target_path, created_at_ms) = {
            let ticket = guard
                .tickets
                .get_mut(&ticket_id)
                .ok_or_else(|| format!("approval ticket not found: {ticket_id}"))?;

            if ticket.tenant_id != tenant_id {
                return Err("tenant mismatch for approval ticket".to_string());
            }

            if ticket.status != ApprovalStatus::Pending {
                return Err(format!(
                    "approval ticket is not pending (current status: {:?})",
                    ticket.status
                ));
            }

            if now_ms >= ticket.expires_at_ms {
                ticket.status = ApprovalStatus::Expired;
                return Err("approval ticket expired".to_string());
            }

            (
                ticket.session_id,
                ticket.target_path.clone(),
                ticket.created_at_ms,
            )
        };

        let token = generate_one_time_token(
            ticket_id,
            tenant_id,
            session_id,
            &target_path,
            created_at_ms,
        );

        if let Some(ticket) = guard.tickets.get_mut(&ticket_id) {
            ticket.status = ApprovalStatus::Approved;
            ticket.one_time_token = Some(token.clone());
        }
        guard.token_index.insert(token.clone(), ticket_id);

        Ok(token)
    }

    /// Rejects a pending approval ticket so no token can be issued for it.
    ///
    /// Fails closed if the ticket does not exist, belongs to another tenant,
    /// or is no longer pending.
    pub fn reject_ticket(
        &self,
        tenant_id: Uuid,
        ticket_id: Uuid,
    ) -> Result<ApprovalTicket, String> {
        let mut guard = self.state.write().unwrap_or_else(|e| e.into_inner());
        let ticket = guard
            .tickets
            .get_mut(&ticket_id)
            .ok_or_else(|| format!("approval ticket not found: {ticket_id}"))?;

        if ticket.tenant_id != tenant_id {
            return Err("tenant mismatch for approval ticket".to_string());
        }

        if ticket.status != ApprovalStatus::Pending {
            return Err(format!(
                "approval ticket is not pending (current status: {:?})",
                ticket.status
            ));
        }

        ticket.status = ApprovalStatus::Rejected;
        Ok(ticket.clone())
    }

    /// Verifies and consumes a one-time approval token.
    ///
    /// Enforces tenant, session, tool name, target path, expiry, and single-use guarantees.
    /// Once consumed, the ticket transitions to [`ApprovalStatus::Consumed`] and
    /// any subsequent replay attempt is rejected.
    pub fn consume_token(
        &self,
        tenant_id: Uuid,
        session_id: Uuid,
        tool: &str,
        target_path: &str,
        token: &str,
    ) -> Result<(), String> {
        if !token.starts_with("appr_") {
            return Err("invalid approval token format".to_string());
        }

        let now_ms = current_time_ms();
        let mut guard = self.state.write().unwrap_or_else(|e| e.into_inner());

        let ticket_id = *guard
            .token_index
            .get(token)
            .ok_or_else(|| "unknown approval token".to_string())?;

        let ticket = guard
            .tickets
            .get_mut(&ticket_id)
            .ok_or_else(|| format!("approval ticket not found: {ticket_id}"))?;

        if ticket.tenant_id != tenant_id {
            return Err("tenant mismatch for approval token".to_string());
        }

        if ticket.session_id != session_id {
            return Err("session mismatch for approval token".to_string());
        }

        if ticket.tool != tool {
            return Err(format!(
                "tool mismatch for approval token: expected '{}', got '{}'",
                ticket.tool, tool
            ));
        }

        if ticket.target_path != target_path {
            return Err(format!(
                "target path mismatch: expected '{}', got '{}'",
                ticket.target_path, target_path
            ));
        }

        match ticket.status {
            ApprovalStatus::Consumed => {
                return Err("approval token already consumed (replay rejected)".to_string());
            }
            ApprovalStatus::Expired => {
                return Err("approval token expired".to_string());
            }
            ApprovalStatus::Rejected => {
                return Err("approval ticket was rejected".to_string());
            }
            ApprovalStatus::Pending => {
                return Err("approval ticket has not been approved".to_string());
            }
            ApprovalStatus::Approved => {}
        }

        if now_ms >= ticket.expires_at_ms {
            ticket.status = ApprovalStatus::Expired;
            return Err("approval token expired".to_string());
        }

        if ticket.one_time_token.as_deref() != Some(token) {
            return Err("approval token mismatch".to_string());
        }

        ticket.status = ApprovalStatus::Consumed;
        Ok(())
    }

    /// Records a [`ShadowCheckpoint`] before executing a destructive or guarded edit.
    pub fn record_shadow_checkpoint(
        &self,
        tenant_id: Uuid,
        session_id: Uuid,
        worktree_path: impl Into<String>,
        git_ref: impl Into<String>,
        label: impl Into<String>,
    ) -> ShadowCheckpoint {
        let checkpoint = ShadowCheckpoint {
            checkpoint_id: Uuid::new_v4(),
            tenant_id,
            session_id,
            worktree_path: worktree_path.into(),
            git_ref: git_ref.into(),
            label: label.into(),
            created_at_ms: current_time_ms(),
            rolled_back: false,
        };

        let mut guard = self.state.write().unwrap_or_else(|e| e.into_inner());
        guard.prune_if_needed(checkpoint.created_at_ms);
        guard
            .checkpoints
            .insert(checkpoint.checkpoint_id, checkpoint.clone());
        checkpoint
    }

    /// Marks an existing [`ShadowCheckpoint`] as rolled back for the owning tenant.
    ///
    /// Fails closed if the checkpoint does not exist, belongs to another tenant,
    /// or was already rolled back.
    pub fn mark_rolled_back(
        &self,
        tenant_id: Uuid,
        checkpoint_id: Uuid,
    ) -> Result<ShadowCheckpoint, String> {
        let mut guard = self.state.write().unwrap_or_else(|e| e.into_inner());
        let checkpoint = guard
            .checkpoints
            .get_mut(&checkpoint_id)
            .ok_or_else(|| format!("shadow checkpoint not found: {checkpoint_id}"))?;

        if checkpoint.tenant_id != tenant_id {
            return Err("tenant mismatch for shadow checkpoint".to_string());
        }

        if checkpoint.rolled_back {
            return Err("shadow checkpoint already rolled back".to_string());
        }

        checkpoint.rolled_back = true;
        Ok(checkpoint.clone())
    }

    /// Returns a tenant-scoped snapshot of an [`ApprovalTicket`], if it exists.
    pub fn get_ticket(&self, tenant_id: Uuid, ticket_id: Uuid) -> Option<ApprovalTicket> {
        let guard = self.state.read().unwrap_or_else(|e| e.into_inner());
        guard
            .tickets
            .get(&ticket_id)
            .filter(|t| t.tenant_id == tenant_id)
            .cloned()
    }

    /// Returns a tenant-scoped snapshot of a [`ShadowCheckpoint`], if it exists.
    pub fn get_checkpoint(&self, tenant_id: Uuid, checkpoint_id: Uuid) -> Option<ShadowCheckpoint> {
        let guard = self.state.read().unwrap_or_else(|e| e.into_inner());
        guard
            .checkpoints
            .get(&checkpoint_id)
            .filter(|c| c.tenant_id == tenant_id)
            .cloned()
    }
}

fn current_time_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn generate_one_time_token(
    ticket_id: Uuid,
    tenant_id: Uuid,
    session_id: Uuid,
    target_path: &str,
    created_at_ms: u64,
) -> String {
    let nonce_a = Uuid::new_v4();
    let nonce_b = Uuid::new_v4();
    let mut hasher = Sha256::new();
    hasher.update(ticket_id.as_bytes());
    hasher.update(tenant_id.as_bytes());
    hasher.update(session_id.as_bytes());
    hasher.update(target_path.as_bytes());
    hasher.update(created_at_ms.to_be_bytes());
    hasher.update(nonce_a.as_bytes());
    hasher.update(nonce_b.as_bytes());
    let digest = hasher.finalize();

    let mut token = String::with_capacity(5 + 64);
    token.push_str("appr_");
    for byte in &digest {
        let _ = write!(&mut token, "{byte:02x}");
    }
    token
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_issuance_and_single_use_consumption() {
        let store = ApprovalCheckpointStore::new();
        let tenant = Uuid::new_v4();
        let session = Uuid::new_v4();

        let ticket = store.request_approval(
            tenant,
            session,
            "delete_file",
            "crates/domain-agent/src/legacy.rs",
            "Remove deprecated legacy module",
            60_000,
        );
        assert_eq!(ticket.status, ApprovalStatus::Pending);
        assert!(ticket.one_time_token.is_none());

        let token = store
            .approve_ticket(tenant, ticket.ticket_id)
            .expect("approval should succeed");
        assert!(token.starts_with("appr_"));
        assert_eq!(token.len(), 5 + 64);

        let approved = store
            .get_ticket(tenant, ticket.ticket_id)
            .expect("ticket should be readable");
        assert_eq!(approved.status, ApprovalStatus::Approved);
        assert_eq!(approved.one_time_token.as_deref(), Some(token.as_str()));

        // First consumption succeeds.
        store
            .consume_token(
                tenant,
                session,
                "delete_file",
                "crates/domain-agent/src/legacy.rs",
                &token,
            )
            .expect("first consume should succeed");

        let consumed = store
            .get_ticket(tenant, ticket.ticket_id)
            .expect("ticket should still exist");
        assert_eq!(consumed.status, ApprovalStatus::Consumed);

        // Replay must fail closed.
        let replay_err = store
            .consume_token(
                tenant,
                session,
                "delete_file",
                "crates/domain-agent/src/legacy.rs",
                &token,
            )
            .expect_err("replay must be rejected");
        assert!(replay_err.contains("replay"));
    }

    #[test]
    fn rejects_cross_tenant_cross_session_and_cross_path() {
        let store = ApprovalCheckpointStore::new();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();
        let session_a = Uuid::new_v4();
        let session_b = Uuid::new_v4();

        let ticket = store.request_approval(
            tenant_a,
            session_a,
            "rm",
            "src/allowed.rs",
            "Clean up temp file",
            60_000,
        );

        // Cross-tenant approval is rejected.
        let approve_err = store
            .approve_ticket(tenant_b, ticket.ticket_id)
            .expect_err("wrong tenant cannot approve");
        assert!(approve_err.contains("tenant mismatch"));

        let token = store
            .approve_ticket(tenant_a, ticket.ticket_id)
            .expect("owning tenant can approve");

        // Cross-tenant consumption is rejected.
        let tenant_err = store
            .consume_token(tenant_b, session_a, "rm", "src/allowed.rs", &token)
            .expect_err("wrong tenant cannot consume");
        assert!(tenant_err.contains("tenant mismatch"));

        // Cross-session consumption is rejected.
        let session_err = store
            .consume_token(tenant_a, session_b, "rm", "src/allowed.rs", &token)
            .expect_err("wrong session cannot consume");
        assert!(session_err.contains("session mismatch"));

        // Cross-tool consumption is rejected.
        let tool_err = store
            .consume_token(
                tenant_a,
                session_a,
                "git_reset_hard",
                "src/allowed.rs",
                &token,
            )
            .expect_err("wrong tool cannot consume");
        assert!(tool_err.contains("tool mismatch"));

        // Cross-path consumption is rejected.
        let path_err = store
            .consume_token(tenant_a, session_a, "rm", "src/other.rs", &token)
            .expect_err("wrong path cannot consume");
        assert!(path_err.contains("target path mismatch"));

        // Original valid parameters still work because rejected attempts did not consume the token.
        store
            .consume_token(tenant_a, session_a, "rm", "src/allowed.rs", &token)
            .expect("valid consume should succeed");
    }

    #[test]
    fn expired_and_rejected_tickets_fail_closed() {
        let store = ApprovalCheckpointStore::new();
        let tenant = Uuid::new_v4();
        let session = Uuid::new_v4();

        // Zero TTL expires immediately.
        let expired_ticket = store.request_approval(
            tenant,
            session,
            "git_reset_hard",
            "worktree/main",
            "Reset dirty tree",
            0,
        );
        let exp_err = store
            .approve_ticket(tenant, expired_ticket.ticket_id)
            .expect_err("expired ticket cannot be approved");
        assert!(exp_err.contains("expired"));
        assert_eq!(
            store
                .get_ticket(tenant, expired_ticket.ticket_id)
                .unwrap()
                .status,
            ApprovalStatus::Expired
        );

        // Explicitly rejected ticket cannot be approved later.
        let ticket = store.request_approval(
            tenant,
            session,
            "delete_file",
            "src/important.rs",
            "Delete file",
            60_000,
        );
        let rejected = store
            .reject_ticket(tenant, ticket.ticket_id)
            .expect("reject should succeed");
        assert_eq!(rejected.status, ApprovalStatus::Rejected);

        let approve_err = store
            .approve_ticket(tenant, ticket.ticket_id)
            .expect_err("rejected ticket cannot be approved");
        assert!(approve_err.contains("not pending"));
    }

    #[test]
    fn shadow_checkpoint_recording_and_rollback_tracking() {
        let store = ApprovalCheckpointStore::new();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();
        let session = Uuid::new_v4();

        let cp = store.record_shadow_checkpoint(
            tenant_a,
            session,
            "D:/Star/.worktrees/p0-approval-snapshot",
            "refs/star-shadow/2026-12-20/abc1234",
            "Before deleting legacy adapter",
        );
        assert!(!cp.rolled_back);
        assert_eq!(cp.tenant_id, tenant_a);
        assert_eq!(cp.session_id, session);

        // Cross-tenant rollback must fail closed.
        let cross_err = store
            .mark_rolled_back(tenant_b, cp.checkpoint_id)
            .expect_err("wrong tenant cannot roll back checkpoint");
        assert!(cross_err.contains("tenant mismatch"));
        assert!(
            !store
                .get_checkpoint(tenant_a, cp.checkpoint_id)
                .unwrap()
                .rolled_back
        );

        // Owning tenant rollback succeeds.
        let rolled = store
            .mark_rolled_back(tenant_a, cp.checkpoint_id)
            .expect("rollback should succeed");
        assert!(rolled.rolled_back);

        // Double rollback fails closed.
        let double_err = store
            .mark_rolled_back(tenant_a, cp.checkpoint_id)
            .expect_err("second rollback should fail");
        assert!(double_err.contains("already rolled back"));
    }
}
