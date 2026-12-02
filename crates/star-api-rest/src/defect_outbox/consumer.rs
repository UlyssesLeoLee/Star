// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=f946350315c4f9566bef0aa809e933dda05ea85e6e1451104637905c924a355c
MERGE (self:File {path:"crates/star-api-rest/src/defect_outbox/consumer.rs"})
MERGE (port:Type {id:"crates/star-api-rest/src/defect_outbox/consumer.rs::DefectInboxStore",kind:"trait"})
MERGE (pg:Type {id:"crates/star-api-rest/src/defect_outbox/consumer.rs::PgDefectInboxStore",kind:"struct"})
MERGE (mem:Type {id:"crates/star-api-rest/src/defect_outbox/consumer.rs::InMemoryDefectInbox",kind:"struct"})
MERGE (outcome:Type {id:"crates/star-api-rest/src/defect_outbox/consumer.rs::ApplyOutcome",kind:"enum"})
MERGE (error:Type {id:"crates/star-api-rest/src/defect_outbox/consumer.rs::DefectInboxError",kind:"enum"})
MERGE (self)-[:DEFINES]->(port),(module)-[:DEFINES]->(pg),(module)-[:DEFINES]->(mem)
MERGE (self)-[:DEFINES]->(outcome),(module)-[:DEFINES]->(error)
@endcypher
*/
//! Defect Notification Inbox consumer: applies Defect Outbox events through its own
//! idempotent Inbox, updates the local notification projection, and advances
//! the durable cursor only inside the same committed transaction.
//!
//! Based on `device_outbox::collaboration_inbox` pattern, adapted for Defect → Notification.

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::contract::decide_apply;

/// Result of one durable inbox apply.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ApplyOutcome {
    /// New event applied; projection updated and cursor advanced in the same
    /// committed transaction.
    Committed {
        receipt_id: Uuid,
        committed_at: DateTime<Utc>,
        next_expected_sequence: i64,
    },
    /// Same identity + same digest replay → stable existing receipt returned;
    /// nothing was overwritten.
    ExactReplay {
        receipt_id: Uuid,
        committed_at: DateTime<Utc>,
    },
    /// Same identity, different digest → isolated incident recorded, alarm
    /// raised, nothing overwritten.
    DigestConflict,
    /// A sequence gap was detected → incident recorded, consumer checkpoint
    /// suspended; the projection must be reconciled before any further apply.
    SequenceGap { next_expected_sequence: i64 },
    /// The event is behind the durable cursor and no stored receipt exists →
    /// retention gap; fail closed with a suspended checkpoint.
    StaleCursor { next_expected_sequence: i64 },
    /// Envelope rejected by the candidate contract (unknown type/version).
    Rejected,
    /// The consumer checkpoint was already suspended → fail closed without
    /// touching the projection.
    Suspended { next_expected_sequence: i64 },
}

#[derive(Debug, thiserror::Error)]
pub enum DefectInboxError {
    #[error("defect inbox apply failed: {0}")]
    Apply(String),
    #[error("cursor error: {0}")]
    Cursor(String),
    #[error("projection error: {0}")]
    Projection(String),
}

/// Defect Inbox persistence port
#[async_trait]
pub trait DefectInboxStore: Send + Sync {
    /// Apply a received event, update projection, advance cursor — all in one transaction.
    async fn apply(
        &self,
        cursor: &super::contract::InboxCursor,
        event: &super::contract::ReceivedEvent,
        stored_row: Option<&super::contract::StoredInboxRow>,
    ) -> Result<ApplyOutcome, DefectInboxError>;

    /// Get current cursor for this consumer/producer pair.
    async fn get_cursor(
        &self,
        consumer_id: &str,
        producer_id: &str,
    ) -> Result<super::contract::InboxCursor, DefectInboxError>;

    /// Get stored inbox row by sequence (for replay/digest check).
    async fn get_stored_row(
        &self,
        sequence: i64,
    ) -> Result<Option<super::contract::StoredInboxRow>, DefectInboxError>;
}

/// In-memory implementation (development/testing only)
pub struct InMemoryDefectInbox {
    cursors: std::sync::RwLock<
        std::collections::BTreeMap<(String, String), super::contract::InboxCursor>,
    >,
    inbox: std::sync::RwLock<std::collections::BTreeMap<i64, super::contract::StoredInboxRow>>,
    projection: std::sync::RwLock<Vec<super::contract::ReceivedEvent>>,
}

impl InMemoryDefectInbox {
    pub fn new() -> Self {
        let mut cursors = std::collections::BTreeMap::new();
        cursors.insert(
            ("notification.owner".to_string(), "defect.owner".to_string()),
            super::contract::InboxCursor {
                consumer_id: "notification.owner".to_string(),
                producer_id: "defect.owner".to_string(),
                sequence: 0,
                suspended_reason: None,
                updated_at: chrono::Utc::now(),
            },
        );
        Self {
            cursors: std::sync::RwLock::new(cursors),
            inbox: std::sync::RwLock::new(std::collections::BTreeMap::new()),
            projection: std::sync::RwLock::new(Vec::new()),
        }
    }

    fn set_suspended(
        &self,
        cursor: &super::contract::InboxCursor,
        reason: &str,
    ) -> Result<(), DefectInboxError> {
        let mut guard = self
            .cursors
            .write()
            .map_err(|_| DefectInboxError::Cursor("cursors lock poisoned".into()))?;
        let key = (cursor.consumer_id.clone(), cursor.producer_id.clone());
        let entry = guard
            .entry(key)
            .or_insert_with(|| super::contract::InboxCursor {
                consumer_id: cursor.consumer_id.clone(),
                producer_id: cursor.producer_id.clone(),
                sequence: cursor.sequence,
                suspended_reason: None,
                updated_at: chrono::Utc::now(),
            });
        entry.suspended_reason = Some(reason.to_string());
        entry.updated_at = chrono::Utc::now();
        Ok(())
    }
}

#[async_trait]
impl DefectInboxStore for InMemoryDefectInbox {
    async fn apply(
        &self,
        cursor: &super::contract::InboxCursor,
        event: &super::contract::ReceivedEvent,
        stored_row: Option<&super::contract::StoredInboxRow>,
    ) -> Result<ApplyOutcome, DefectInboxError> {
        let decision = decide_apply(cursor, event, stored_row);

        match decision {
            super::contract::ApplyDecision::Accept => {
                let receipt_id = uuid::Uuid::new_v4();
                let now = chrono::Utc::now();
                let seq = event.envelope.sequence;

                // Store inbox row
                let row = super::contract::StoredInboxRow {
                    sequence: seq,
                    event_type: event.envelope.event_type.clone(),
                    event_id: event.envelope.event_id,
                    correlation_id: event.envelope.correlation_id,
                    payload_digest: event.envelope.digest,
                    payload: event.payload.clone(),
                    received_at: now,
                    applied_at: Some(now),
                    receipt_id: Some(receipt_id),
                };

                {
                    let mut inbox_guard = self
                        .inbox
                        .write()
                        .map_err(|_| DefectInboxError::Apply("inbox lock poisoned".into()))?;
                    inbox_guard.insert(seq, row);
                }
                {
                    let mut proj_guard = self.projection.write().map_err(|_| {
                        DefectInboxError::Projection("projection lock poisoned".into())
                    })?;
                    proj_guard.push(event.clone());
                }

                // Advance cursor for (consumer_id, producer_id)
                let next_seq =
                    {
                        let mut cursors_guard = self.cursors.write().map_err(|_| {
                            DefectInboxError::Cursor("cursors lock poisoned".into())
                        })?;
                        let key = (cursor.consumer_id.clone(), cursor.producer_id.clone());
                        let entry = cursors_guard.entry(key).or_insert_with(|| {
                            super::contract::InboxCursor {
                                consumer_id: cursor.consumer_id.clone(),
                                producer_id: cursor.producer_id.clone(),
                                sequence: 0,
                                suspended_reason: None,
                                updated_at: now,
                            }
                        });
                        entry.sequence = seq;
                        entry.suspended_reason = None;
                        entry.updated_at = now;
                        entry.sequence + 1
                    };

                Ok(ApplyOutcome::Committed {
                    receipt_id,
                    committed_at: now,
                    next_expected_sequence: next_seq,
                })
            }
            super::contract::ApplyDecision::Replay => {
                let receipt_id = stored_row
                    .and_then(|r| r.receipt_id)
                    .unwrap_or_else(uuid::Uuid::new_v4);
                let committed_at = stored_row
                    .and_then(|r| r.applied_at)
                    .unwrap_or_else(chrono::Utc::now);
                Ok(ApplyOutcome::ExactReplay {
                    receipt_id,
                    committed_at,
                })
            }
            super::contract::ApplyDecision::DigestConflict => {
                self.set_suspended(cursor, "digest_conflict")?;
                Ok(ApplyOutcome::DigestConflict)
            }
            super::contract::ApplyDecision::SequenceGap { next_expected } => {
                self.set_suspended(cursor, "sequence_gap")?;
                Ok(ApplyOutcome::SequenceGap {
                    next_expected_sequence: next_expected,
                })
            }
            super::contract::ApplyDecision::StaleCursor { next_expected } => {
                self.set_suspended(cursor, "retention_gap")?;
                Ok(ApplyOutcome::StaleCursor {
                    next_expected_sequence: next_expected,
                })
            }
            super::contract::ApplyDecision::InvalidEnvelope => Ok(ApplyOutcome::Rejected),
            super::contract::ApplyDecision::Suspended { next_expected } => {
                Ok(ApplyOutcome::Suspended {
                    next_expected_sequence: next_expected,
                })
            }
        }
    }

    async fn get_cursor(
        &self,
        consumer_id: &str,
        producer_id: &str,
    ) -> Result<super::contract::InboxCursor, DefectInboxError> {
        let cursors_guard = self
            .cursors
            .read()
            .map_err(|_| DefectInboxError::Cursor("cursors lock poisoned".into()))?;
        Ok(cursors_guard
            .get(&(consumer_id.to_string(), producer_id.to_string()))
            .cloned()
            .unwrap_or_else(|| super::contract::InboxCursor {
                consumer_id: consumer_id.to_string(),
                producer_id: producer_id.to_string(),
                sequence: 0,
                suspended_reason: None,
                updated_at: chrono::Utc::now(),
            }))
    }

    async fn get_stored_row(
        &self,
        sequence: i64,
    ) -> Result<Option<super::contract::StoredInboxRow>, DefectInboxError> {
        let inbox_guard = self
            .inbox
            .read()
            .map_err(|_| DefectInboxError::Apply("inbox lock poisoned".into()))?;
        Ok(inbox_guard.get(&sequence).cloned())
    }
}

impl Default for InMemoryDefectInbox {
    fn default() -> Self {
        Self::new()
    }
}

/// PG implementation（生产）——per G-8 关闭条件：消费者回路必须真实落库。
///
/// 三个物理表（由 `db/migrations/2026-11-25-defect-domain-phase-a.sql` 建）：
/// - `defect.notification_inbox`      幂等 inbox 行（同序列只存一份）
/// - `defect.notification_inbox_cursor` 持久游标（可挂起，不丢位点）
/// - `defect.notification_projection`  通知投影（消费结果）
///
/// 语义与 `InMemoryDefectInbox` 完全一致，差别只在持久化：
/// inbox 行 + 投影 + 游标推进在**同一事务**内提交（per DD §2.1 不变量）。
pub struct PgDefectInboxStore {
    pool: sqlx::PgPool,
}

impl PgDefectInboxStore {
    pub fn new(pool: sqlx::PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl DefectInboxStore for PgDefectInboxStore {
    async fn apply(
        &self,
        cursor: &super::contract::InboxCursor,
        event: &super::contract::ReceivedEvent,
        stored_row: Option<&super::contract::StoredInboxRow>,
    ) -> Result<ApplyOutcome, DefectInboxError> {
        let decision = decide_apply(cursor, event, stored_row);
        match decision {
            super::contract::ApplyDecision::Accept => {
                let mut tx = self
                    .pool
                    .begin()
                    .await
                    .map_err(|e| DefectInboxError::Apply(e.to_string()))?;

                let receipt_id = uuid::Uuid::new_v4();
                let now = chrono::Utc::now();
                let seq = event.envelope.sequence;

                // 1. inbox 行（幂等：同序列重复插入会撞主键 → ON CONFLICT DO NOTHING）
                sqlx::query(
                    r#"INSERT INTO defect.notification_inbox
                         (sequence, event_type, event_id, correlation_id, payload_digest,
                          payload, received_at, applied_at, receipt_id)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                       ON CONFLICT (sequence) DO NOTHING"#,
                )
                .bind(seq)
                .bind(&event.envelope.event_type)
                .bind(event.envelope.event_id)
                .bind(event.envelope.correlation_id)
                .bind(event.envelope.digest.to_vec())
                .bind(&event.payload)
                .bind(now)
                .bind(now)
                .bind(receipt_id)
                .execute(&mut *tx)
                .await
                .map_err(|e| DefectInboxError::Apply(e.to_string()))?;

                // 2. 通知投影（消费结果）
                sqlx::query(
                    r#"INSERT INTO defect.notification_projection
                         (event_id, event_type, correlation_id, payload, recorded_at)
                       VALUES ($1,$2,$3,$4,$5)
                       ON CONFLICT (event_id) DO NOTHING"#,
                )
                .bind(event.envelope.event_id)
                .bind(&event.envelope.event_type)
                .bind(event.envelope.correlation_id)
                .bind(&event.payload)
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(|e| DefectInboxError::Projection(e.to_string()))?;

                // 3. 游标推进（同一事务；解除挂起）
                sqlx::query(
                    r#"INSERT INTO defect.notification_inbox_cursor
                         (consumer_id, producer_id, sequence, suspended_reason, updated_at)
                       VALUES ($1,$2,$3,NULL,$4)
                       ON CONFLICT (consumer_id, producer_id) DO UPDATE
                       SET sequence=EXCLUDED.sequence,
                           suspended_reason=NULL,
                           suspended_at=NULL,
                           updated_at=EXCLUDED.updated_at"#,
                )
                .bind(&cursor.consumer_id)
                .bind(&cursor.producer_id)
                .bind(seq)
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(|e| DefectInboxError::Cursor(e.to_string()))?;

                tx.commit()
                    .await
                    .map_err(|e| DefectInboxError::Apply(e.to_string()))?;

                Ok(ApplyOutcome::Committed {
                    receipt_id,
                    committed_at: now,
                    next_expected_sequence: seq + 1,
                })
            }
            super::contract::ApplyDecision::Replay => {
                // 精确重放：返回既有回执，不写任何行（幂等）。
                let receipt_id = stored_row
                    .and_then(|r| r.receipt_id)
                    .unwrap_or_else(uuid::Uuid::new_v4);
                Ok(ApplyOutcome::ExactReplay {
                    receipt_id,
                    committed_at: chrono::Utc::now(),
                })
            }
            super::contract::ApplyDecision::DigestConflict => {
                // 同序列不同摘要 → 隔离事故并挂起游标，不覆盖既有行。
                self.record_incident(event, "digest_conflict").await?;
                self.suspend_cursor(cursor, "digest_conflict").await?;
                Ok(ApplyOutcome::DigestConflict)
            }
            super::contract::ApplyDecision::SequenceGap { next_expected } => {
                self.suspend_cursor(cursor, "sequence_gap").await?;
                Ok(ApplyOutcome::SequenceGap {
                    next_expected_sequence: next_expected,
                })
            }
            super::contract::ApplyDecision::StaleCursor { next_expected } => {
                self.suspend_cursor(cursor, "retention_gap").await?;
                Ok(ApplyOutcome::StaleCursor {
                    next_expected_sequence: next_expected,
                })
            }
            super::contract::ApplyDecision::InvalidEnvelope => {
                self.record_incident(event, "invalid_envelope").await?;
                Ok(ApplyOutcome::Rejected)
            }
            super::contract::ApplyDecision::Suspended { next_expected } => {
                Ok(ApplyOutcome::Suspended {
                    next_expected_sequence: next_expected,
                })
            }
        }
    }

    async fn get_cursor(
        &self,
        consumer_id: &str,
        producer_id: &str,
    ) -> Result<super::contract::InboxCursor, DefectInboxError> {
        use sqlx::Row;
        let row = sqlx::query(
            r#"SELECT consumer_id, producer_id, sequence, suspended_reason, updated_at
               FROM defect.notification_inbox_cursor
               WHERE consumer_id=$1 AND producer_id=$2"#,
        )
        .bind(consumer_id)
        .bind(producer_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| DefectInboxError::Cursor(e.to_string()))?;

        Ok(match row {
            Some(r) => super::contract::InboxCursor {
                consumer_id: r.get::<String, _>("consumer_id"),
                producer_id: r.get::<String, _>("producer_id"),
                sequence: r.get::<i64, _>("sequence"),
                suspended_reason: r.get::<Option<String>, _>("suspended_reason"),
                updated_at: r.get::<chrono::DateTime<chrono::Utc>, _>("updated_at"),
            },
            None => super::contract::InboxCursor {
                consumer_id: consumer_id.to_string(),
                producer_id: producer_id.to_string(),
                sequence: 0,
                suspended_reason: None,
                updated_at: chrono::Utc::now(),
            },
        })
    }

    async fn get_stored_row(
        &self,
        sequence: i64,
    ) -> Result<Option<super::contract::StoredInboxRow>, DefectInboxError> {
        use sqlx::Row;
        let row = sqlx::query(
            r#"SELECT sequence, event_type, event_id, correlation_id, payload_digest,
                      payload, received_at, applied_at, receipt_id
               FROM defect.notification_inbox WHERE sequence=$1"#,
        )
        .bind(sequence)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| DefectInboxError::Apply(e.to_string()))?;

        Ok(row.map(|r| {
            let digest_vec: Vec<u8> = r.get("payload_digest");
            let mut digest = [0u8; 32];
            let len = digest_vec.len().min(32);
            digest[..len].copy_from_slice(&digest_vec[..len]);
            super::contract::StoredInboxRow {
                sequence: r.get("sequence"),
                event_type: r.get("event_type"),
                event_id: r.get("event_id"),
                correlation_id: r.get("correlation_id"),
                payload_digest: digest,
                payload: r.get("payload"),
                received_at: r.get("received_at"),
                applied_at: r.get("applied_at"),
                receipt_id: r.get("receipt_id"),
            }
        }))
    }
}

impl PgDefectInboxStore {
    /// 挂起游标（fail-closed：不再前进，等人工/自动对账）。
    async fn suspend_cursor(
        &self,
        cursor: &super::contract::InboxCursor,
        reason: &str,
    ) -> Result<(), DefectInboxError> {
        sqlx::query(
            r#"INSERT INTO defect.notification_inbox_cursor
                 (consumer_id, producer_id, sequence, suspended_reason, suspended_at, updated_at)
               VALUES ($1,$2,$3,$4,now(),now())
               ON CONFLICT (consumer_id, producer_id) DO UPDATE
               SET suspended_reason=EXCLUDED.suspended_reason,
                   suspended_at=EXCLUDED.suspended_at,
                   updated_at=EXCLUDED.updated_at"#,
        )
        .bind(&cursor.consumer_id)
        .bind(&cursor.producer_id)
        .bind(cursor.sequence)
        .bind(reason)
        .execute(&self.pool)
        .await
        .map_err(|e| DefectInboxError::Cursor(e.to_string()))?;
        Ok(())
    }

    /// 记录隔离事故（摘要冲突 / 非法信封）——不覆盖既有事实。
    async fn record_incident(
        &self,
        event: &super::contract::ReceivedEvent,
        reason: &str,
    ) -> Result<(), DefectInboxError> {
        sqlx::query(
            r#"INSERT INTO defect.notification_inbox_incident
                 (event_id, event_type, correlation_id, reason, payload, recorded_at)
               VALUES ($1,$2,$3,$4,$5,now())
               ON CONFLICT (event_id, reason) DO NOTHING"#,
        )
        .bind(event.envelope.event_id)
        .bind(&event.envelope.event_type)
        .bind(event.envelope.correlation_id)
        .bind(reason)
        .bind(&event.payload)
        .execute(&self.pool)
        .await
        .map_err(|e| DefectInboxError::Apply(e.to_string()))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::super::contract::{Envelope, ReceivedEvent};
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn in_memory_inbox_respects_suspended_cursor_and_preserves_receipt() {
        let inbox = InMemoryDefectInbox::new();
        let payload = json!({"defect_id": Uuid::new_v4()});
        let digest = super::super::contract::event_digest(&payload);
        let event1 = ReceivedEvent {
            envelope: Envelope {
                schema_version: super::super::contract::SCHEMA_VERSION,
                producer_id: "defect.owner".to_string(),
                event_type: "defect.created".to_string(),
                sequence: 1,
                event_id: Uuid::new_v4(),
                correlation_id: Uuid::new_v4(),
                timestamp: Utc::now(),
                digest,
                payload: payload.clone(),
            },
            payload: payload.clone(),
        };

        let cursor = inbox
            .get_cursor("notification.owner", "defect.owner")
            .await
            .expect("initial cursor");
        let outcome1 = inbox
            .apply(&cursor, &event1, None)
            .await
            .expect("apply seq 1");
        let receipt_id = match outcome1 {
            ApplyOutcome::Committed {
                receipt_id,
                next_expected_sequence: 2,
                ..
            } => receipt_id,
            other => panic!("expected Committed, got {other:?}"),
        };

        // Stored row must carry the exact same receipt_id and replay must return it.
        let stored = inbox.get_stored_row(1).await.unwrap().expect("stored row");
        assert_eq!(stored.receipt_id, Some(receipt_id));
        let cursor_after_1 = inbox
            .get_cursor("notification.owner", "defect.owner")
            .await
            .unwrap();
        let replay = inbox
            .apply(&cursor_after_1, &event1, Some(&stored))
            .await
            .unwrap();
        assert!(
            matches!(replay, ApplyOutcome::ExactReplay { receipt_id: r, .. } if r == receipt_id)
        );

        // Gap event suspends the cursor fail-closed; subsequent event stays Suspended.
        let gap_event = ReceivedEvent {
            envelope: Envelope {
                sequence: 3,
                event_id: Uuid::new_v4(),
                ..event1.envelope.clone()
            },
            payload: payload.clone(),
        };
        let gap_outcome = inbox
            .apply(&cursor_after_1, &gap_event, None)
            .await
            .unwrap();
        assert!(matches!(
            gap_outcome,
            ApplyOutcome::SequenceGap {
                next_expected_sequence: 2
            }
        ));

        let suspended_cursor = inbox
            .get_cursor("notification.owner", "defect.owner")
            .await
            .unwrap();
        assert_eq!(
            suspended_cursor.suspended_reason.as_deref(),
            Some("sequence_gap")
        );

        let seq2_event = ReceivedEvent {
            envelope: Envelope {
                sequence: 2,
                event_id: Uuid::new_v4(),
                ..event1.envelope.clone()
            },
            payload,
        };
        let blocked = inbox
            .apply(&suspended_cursor, &seq2_event, None)
            .await
            .unwrap();
        assert!(matches!(
            blocked,
            ApplyOutcome::Suspended {
                next_expected_sequence: 2
            }
        ));
    }
}
