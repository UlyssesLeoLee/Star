//! Two-tier smart context compaction and tenant-isolated transcript archive retrieval.
//!
//! When conversation context crosses the configured token watermark, older non-anchor
//! turns are archived into [`TranscriptArchive`] (strictly scoped by `tenant_id` and
//! `session_id`) and replaced with a concise fast-tier summary produced by a
//! [`FastTierSummarizer`] that preserves `file:line` references, error signatures,
//! and an archive recall hint.

use std::collections::{HashSet, VecDeque};
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::loop_boundary::{
    estimate_context_tokens, ContextCompactionPolicy, InternalContext, InternalMessage,
    InternalRole,
};

/// Maximum number of archived turns retained in memory by [`TranscriptArchive`].
pub const MAX_ARCHIVED_TURNS: usize = 8_192;

/// Maximum character length kept per extracted error reference line.
const MAX_ERROR_REF_CHARS: usize = 160;

/// Maximum character length for a single turn snippet inside [`RuleBasedFastSummarizer`].
const MAX_SUMMARY_SNIPPET_CHARS: usize = 80;

/// Maximum number of per-turn highlight bullets emitted by [`RuleBasedFastSummarizer`].
const MAX_SUMMARY_BULLETS: usize = 10;

/// A single archived conversation turn stored inside [`TranscriptArchive`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArchivedTurn {
    /// Stable identifier of the archived message.
    pub id: Uuid,
    /// Owning tenant identifier for strict multi-tenant isolation.
    pub tenant_id: Uuid,
    /// Owning agent session identifier.
    pub session_id: Uuid,
    /// Monotonic sequence number from the originating [`InternalMessage`].
    pub seq: u64,
    /// Speaker role label (e.g. `"user"`, `"assistant"`, `"tool"`, `"system"`, `"steering"`).
    pub role: String,
    /// Full original message content.
    pub content: String,
    /// Extracted `file:line` references (e.g. `src/foo.rs:42`).
    pub file_line_refs: Vec<String>,
    /// Extracted error signatures (e.g. `error[`, `panicked at`, `HTTP 4xx`/`HTTP 5xx`).
    pub error_refs: Vec<String>,
    /// Archive timestamp in milliseconds since the Unix epoch.
    pub archived_at_ms: u64,
}

/// Thread-safe, bounded, tenant-isolated in-memory transcript archive.
#[derive(Debug)]
pub struct TranscriptArchive {
    turns: RwLock<VecDeque<ArchivedTurn>>,
    max_turns: usize,
}

impl Default for TranscriptArchive {
    fn default() -> Self {
        Self::new()
    }
}

impl TranscriptArchive {
    /// Creates an empty [`TranscriptArchive`] bounded to [`MAX_ARCHIVED_TURNS`].
    pub fn new() -> Self {
        Self::with_max_turns(MAX_ARCHIVED_TURNS)
    }

    /// Creates an empty [`TranscriptArchive`] with a custom capacity bound.
    pub fn with_max_turns(max_turns: usize) -> Self {
        Self {
            turns: RwLock::new(VecDeque::new()),
            max_turns,
        }
    }

    /// Archives a slice of [`InternalMessage`]s under `(tenant_id, session_id)`.
    ///
    /// Automatically extracts `file:line` references and error signatures into each
    /// [`ArchivedTurn`]. Evicts oldest entries when total stored turns exceed the
    /// configured capacity bound. Returns the number of turns archived.
    pub fn archive_turns(
        &self,
        tenant_id: Uuid,
        session_id: Uuid,
        turns: &[InternalMessage],
    ) -> usize {
        if turns.is_empty() || self.max_turns == 0 {
            return 0;
        }
        let archived = build_archived_turns(tenant_id, session_id, turns);
        self.push_archived_turns(&archived)
    }

    /// Searches archived turns strictly within `(tenant_id, session_id)`.
    ///
    /// Matches `keyword` case-insensitively against `content`, `role`,
    /// `file_line_refs`, and `error_refs`. An empty or whitespace-only keyword
    /// returns up to `limit` turns belonging to `(tenant_id, session_id)`.
    pub fn search(
        &self,
        tenant_id: Uuid,
        session_id: Uuid,
        keyword: &str,
        limit: usize,
    ) -> Vec<ArchivedTurn> {
        if limit == 0 {
            return Vec::new();
        }
        let needle = keyword.trim().to_ascii_lowercase();
        let Ok(guard) = self.turns.read() else {
            return Vec::new();
        };
        guard
            .iter()
            .filter(|turn| turn.tenant_id == tenant_id && turn.session_id == session_id)
            .filter(|turn| {
                if needle.is_empty() {
                    return true;
                }
                turn.content.to_ascii_lowercase().contains(&needle)
                    || turn.role.to_ascii_lowercase().contains(&needle)
                    || turn
                        .file_line_refs
                        .iter()
                        .any(|r| r.to_ascii_lowercase().contains(&needle))
                    || turn
                        .error_refs
                        .iter()
                        .any(|r| r.to_ascii_lowercase().contains(&needle))
            })
            .take(limit)
            .cloned()
            .collect()
    }

    /// Returns the total number of turns currently stored across all tenants.
    pub fn len(&self) -> usize {
        self.turns.read().map(|g| g.len()).unwrap_or(0)
    }

    /// Returns `true` if the archive contains no turns.
    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    fn push_archived_turns(&self, archived: &[ArchivedTurn]) -> usize {
        if archived.is_empty() || self.max_turns == 0 {
            return 0;
        }
        let Ok(mut guard) = self.turns.write() else {
            return 0;
        };
        let mut count = 0usize;
        for turn in archived {
            if guard.len() >= self.max_turns {
                guard.pop_front();
            }
            guard.push_back(turn.clone());
            count += 1;
        }
        count
    }
}

/// Fast-tier summarizer trait used to condense archived turns during compaction.
pub trait FastTierSummarizer: Send + Sync {
    /// Produces a concise summary string from archived conversation turns.
    fn summarize(&self, turns: &[ArchivedTurn]) -> String;
}

/// Deterministic, zero-dependency fast-tier summarizer that builds a structured
/// bullet summary while preserving all extracted `file:line` and error references.
#[derive(Debug, Default, Clone, Copy)]
pub struct RuleBasedFastSummarizer;

impl FastTierSummarizer for RuleBasedFastSummarizer {
    fn summarize(&self, turns: &[ArchivedTurn]) -> String {
        if turns.is_empty() {
            return "No archived turns.".to_string();
        }

        let mut lines: Vec<String> = Vec::new();
        let mut file_refs: Vec<String> = Vec::new();
        let mut file_seen: HashSet<String> = HashSet::new();
        let mut error_refs: Vec<String> = Vec::new();
        let mut error_seen: HashSet<String> = HashSet::new();

        for (idx, turn) in turns.iter().enumerate() {
            if idx < MAX_SUMMARY_BULLETS {
                let compact_body = turn
                    .content
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ");
                let snippet: String = compact_body
                    .chars()
                    .take(MAX_SUMMARY_SNIPPET_CHARS)
                    .collect();
                if !snippet.is_empty() {
                    lines.push(format!("- [seq={} {}] {}", turn.seq, turn.role, snippet));
                }
            }
            for r in &turn.file_line_refs {
                if file_seen.insert(r.clone()) {
                    file_refs.push(r.clone());
                }
            }
            for r in &turn.error_refs {
                if error_seen.insert(r.clone()) {
                    error_refs.push(r.clone());
                }
            }
        }

        if turns.len() > MAX_SUMMARY_BULLETS {
            lines.push(format!(
                "- ... ({} additional archived turns omitted; query archive to recall)",
                turns.len() - MAX_SUMMARY_BULLETS
            ));
        }

        if !file_refs.is_empty() {
            lines.push(format!("File refs: {}", file_refs.join(", ")));
        }
        if !error_refs.is_empty() {
            lines.push("Error refs:".to_string());
            for err in &error_refs {
                lines.push(format!("  * {err}"));
            }
        }

        lines.join("\n")
    }
}

/// Metrics and metadata produced by [`compact_context_two_tier`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TwoTierCompactionReport {
    /// Message count before compaction.
    pub before_messages: usize,
    /// Message count after compaction.
    pub after_messages: usize,
    /// Number of older turns archived into [`TranscriptArchive`].
    pub archived_count: usize,
    /// Estimated tokens saved by compaction.
    pub saved_tokens: u64,
    /// Token compression ratio as an integer percentage (`0..=100`).
    pub compression_ratio_pct: u8,
    /// Deduplicated `file:line` and error references preserved in the summary.
    pub preserved_refs: Vec<String>,
}

/// Executes two-tier smart context compaction:
///
/// 1. When estimated tokens are below `policy.trigger_tokens()` (or message count
///    does not exceed `policy.keep_recent_messages`), returns the context unchanged.
/// 2. Preserves PM anchor messages (`System`, `Steering`, task contract / WBS /
///    acceptance criteria / milestone / authorization scope) and the most recent
///    `policy.keep_recent_messages` turns.
/// 3. Archives all folded older turns into `archive` under `(tenant_id, session_id)`.
/// 4. Injects a fast-tier summary generated by `summarizer` with an archive recall
///    hint, preserved `file:line` and error references, and `<`/`>` escaped inside
///    the summary body.
pub fn compact_context_two_tier(
    tenant_id: Uuid,
    session_id: Uuid,
    mut context: InternalContext,
    policy: &ContextCompactionPolicy,
    archive: &TranscriptArchive,
    summarizer: &dyn FastTierSummarizer,
) -> (InternalContext, TwoTierCompactionReport) {
    let before_messages = context.messages.len();
    let before_tokens = estimate_context_tokens(&context).max(context.token_estimate);
    let trigger = policy.trigger_tokens();

    if before_tokens < trigger || before_messages <= policy.keep_recent_messages {
        context.token_estimate = before_tokens;
        let report = TwoTierCompactionReport {
            before_messages,
            after_messages: before_messages,
            archived_count: 0,
            saved_tokens: 0,
            compression_ratio_pct: 0,
            preserved_refs: Vec::new(),
        };
        return (context, report);
    }

    let split_idx = before_messages.saturating_sub(policy.keep_recent_messages);
    let (older, recent) = context.messages.split_at(split_idx);

    let mut kept_anchors: Vec<InternalMessage> = Vec::new();
    let mut folded_messages: Vec<InternalMessage> = Vec::new();

    for msg in older {
        if policy.preserve_pm_anchors && is_pm_anchor_message(msg) {
            kept_anchors.push(msg.clone());
        } else {
            folded_messages.push(msg.clone());
        }
    }

    let archived_turns = build_archived_turns(tenant_id, session_id, &folded_messages);
    let archived_count = archive.push_archived_turns(&archived_turns);
    let preserved_refs = collect_preserved_refs(&archived_turns);

    let mut next_messages = Vec::with_capacity(kept_anchors.len() + recent.len() + 1);
    next_messages.extend(kept_anchors.iter().cloned());

    if !archived_turns.is_empty() {
        let raw_summary = summarizer.summarize(&archived_turns);
        let escaped_body = escape_angle_brackets(&raw_summary);
        let mut summary_parts = vec![
            format!(
                "[Two-Tier Compacted Context Summary] archived={archived_count} session={session_id} anchors={} recent={} (recall via TranscriptArchive::search with tenant_id & session_id)",
                kept_anchors.len(),
                recent.len(),
            ),
            escaped_body.clone(),
        ];

        let missing_refs: Vec<String> = preserved_refs
            .iter()
            .map(|r| escape_angle_brackets(r))
            .filter(|escaped| !escaped_body.contains(escaped.as_str()))
            .collect();
        if !missing_refs.is_empty() {
            summary_parts.push(format!("Preserved refs: {}", missing_refs.join(" | ")));
        }

        next_messages.push(InternalMessage {
            id: Uuid::new_v4(),
            role: InternalRole::System,
            content: summary_parts.join("\n"),
            tool: None,
            seq: older.last().map_or(0, |m| m.seq),
        });
    }

    for msg in recent {
        let mut cloned = msg.clone();
        if cloned.role == InternalRole::Tool
            && cloned.content.chars().count() > policy.max_tool_output_chars
        {
            let head: String = cloned
                .content
                .chars()
                .take(policy.max_tool_output_chars)
                .collect();
            cloned.content = format!("{head}… [tool output truncated]");
        }
        next_messages.push(cloned);
    }

    let after_messages = next_messages.len();
    context.messages = next_messages;
    let after_tokens = estimate_context_tokens(&context);
    context.token_estimate = after_tokens;
    let saved_tokens = before_tokens.saturating_sub(after_tokens);
    let compression_ratio_pct = if before_tokens == 0 {
        0
    } else {
        ((saved_tokens.saturating_mul(100)) / before_tokens).min(100) as u8
    };

    let report = TwoTierCompactionReport {
        before_messages,
        after_messages,
        archived_count,
        saved_tokens,
        compression_ratio_pct,
        preserved_refs,
    };

    (context, report)
}

/// Extracts deduplicated `file:line` references (e.g. `src/foo.rs:42`) from free text.
pub fn extract_file_line_refs(text: &str) -> Vec<String> {
    let mut refs = Vec::new();
    let mut seen = HashSet::new();

    for raw_token in text.split_whitespace() {
        let token = raw_token.trim_matches(|c: char| {
            matches!(
                c,
                '`' | '\'' | '"' | '(' | ')' | '[' | ']' | '{' | '}' | ',' | ';' | '<' | '>' | '.'
            )
        });
        if token.is_empty() || token.contains("://") {
            continue;
        }
        let Some((path, line_num)) = parse_file_line_token(token) else {
            continue;
        };
        let normalized = format!("{path}:{line_num}");
        if seen.insert(normalized.clone()) {
            refs.push(normalized);
        }
    }

    refs
}

/// Extracts deduplicated error reference lines containing `error[`, `panicked at`,
/// `HTTP 4`, or `HTTP 5` from free text.
pub fn extract_error_refs(text: &str) -> Vec<String> {
    let mut refs = Vec::new();
    let mut seen = HashSet::new();

    for raw_line in text.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        let matched = lower.contains("error[")
            || lower.contains("panicked at")
            || lower.contains("http 4")
            || lower.contains("http 5");
        if matched {
            let bounded: String = trimmed.chars().take(MAX_ERROR_REF_CHARS).collect();
            if seen.insert(bounded.clone()) {
                refs.push(bounded);
            }
        }
    }

    refs
}

fn parse_file_line_token(token: &str) -> Option<(&str, &str)> {
    let mut parts = token.split(':');
    let path = parts.next()?;
    let line_raw = parts.next()?;
    if path.is_empty() || line_raw.is_empty() {
        return None;
    }
    let line_digits = line_raw.trim_end_matches(|c: char| !c.is_ascii_digit());
    if line_digits.is_empty()
        || line_digits.len() > 9
        || !line_digits.chars().all(|c| c.is_ascii_digit())
    {
        return None;
    }
    if line_digits.parse::<u64>().ok()? == 0 {
        return None;
    }
    if !is_plausible_file_path(path) {
        return None;
    }
    Some((path, line_digits))
}

fn is_plausible_file_path(path: &str) -> bool {
    if path.starts_with(':') || path.ends_with('/') {
        return false;
    }
    if !path
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '\\' | '.' | '_' | '-'))
    {
        return false;
    }
    let filename = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let Some((stem, ext)) = filename.rsplit_once('.') else {
        return false;
    };
    !stem.is_empty()
        && !ext.is_empty()
        && ext.len() <= 10
        && ext.chars().all(|c| c.is_ascii_alphanumeric())
}

fn build_archived_turns(
    tenant_id: Uuid,
    session_id: Uuid,
    turns: &[InternalMessage],
) -> Vec<ArchivedTurn> {
    let archived_at_ms = now_epoch_ms();
    turns
        .iter()
        .map(|msg| ArchivedTurn {
            id: msg.id,
            tenant_id,
            session_id,
            seq: msg.seq,
            role: role_label(msg.role).to_string(),
            content: msg.content.clone(),
            file_line_refs: extract_file_line_refs(&msg.content),
            error_refs: extract_error_refs(&msg.content),
            archived_at_ms,
        })
        .collect()
}

fn collect_preserved_refs(turns: &[ArchivedTurn]) -> Vec<String> {
    let mut preserved = Vec::new();
    let mut seen = HashSet::new();
    for turn in turns {
        for r in &turn.file_line_refs {
            if seen.insert(r.clone()) {
                preserved.push(r.clone());
            }
        }
        for r in &turn.error_refs {
            if seen.insert(r.clone()) {
                preserved.push(r.clone());
            }
        }
    }
    preserved
}

fn escape_angle_brackets(input: &str) -> String {
    input.replace('<', "&lt;").replace('>', "&gt;")
}

fn role_label(role: InternalRole) -> &'static str {
    match role {
        InternalRole::System => "system",
        InternalRole::User => "user",
        InternalRole::Assistant => "assistant",
        InternalRole::Tool => "tool",
        InternalRole::Steering => "steering",
    }
}

fn is_pm_anchor_message(msg: &InternalMessage) -> bool {
    if matches!(msg.role, InternalRole::System | InternalRole::Steering) {
        return true;
    }
    let lower = msg.content.to_ascii_lowercase();
    lower.contains("wbs")
        || lower.contains("task contract")
        || lower.contains("acceptance criteria")
        || lower.contains("milestone")
        || lower.contains("authorization scope")
        || msg.content.contains("任务契约")
        || msg.content.contains("验收标准")
        || msg.content.contains("里程碑")
        || msg.content.contains("删除权限")
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_msg(seq: u64, role: InternalRole, content: impl Into<String>) -> InternalMessage {
        InternalMessage {
            id: Uuid::new_v4(),
            role,
            content: content.into(),
            tool: if role == InternalRole::Tool {
                Some("cargo_check".to_string())
            } else {
                None
            },
            seq,
        }
    }

    #[test]
    fn extract_file_line_and_error_refs_parses_compiler_and_http_diagnostics() {
        let text = "\
Compiling domain-agent v0.1.0
error[E0308]: mismatched types at crates/domain-agent/src/lib.rs:142:9
thread 'main' panicked at src/worker.rs:88:5: index out of bounds
Upstream gateway returned HTTP 503 Service Unavailable and HTTP 429 Too Many Requests
Ignore URL https://example.com:8443/health and bare label foo:12";

        let file_refs = extract_file_line_refs(text);
        assert_eq!(
            file_refs,
            vec![
                "crates/domain-agent/src/lib.rs:142".to_string(),
                "src/worker.rs:88".to_string(),
            ]
        );

        let error_refs = extract_error_refs(text);
        assert_eq!(error_refs.len(), 3);
        assert!(error_refs[0].contains("error[E0308]"));
        assert!(error_refs[1].contains("panicked at"));
        assert!(error_refs[2].contains("HTTP 503"));
    }

    #[test]
    fn archive_enforces_strict_tenant_and_session_isolation() {
        let archive = TranscriptArchive::new();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();
        let session_1 = Uuid::new_v4();
        let session_2 = Uuid::new_v4();

        let archived_a = archive.archive_turns(
            tenant_a,
            session_1,
            &[make_msg(
                1,
                InternalRole::Tool,
                "error[E0599]: missing method at src/auth.rs:42",
            )],
        );
        assert_eq!(archived_a, 1);

        archive.archive_turns(
            tenant_b,
            session_1,
            &[make_msg(
                2,
                InternalRole::Tool,
                "HTTP 500 internal error at src/billing.rs:19",
            )],
        );
        archive.archive_turns(
            tenant_a,
            session_2,
            &[make_msg(
                3,
                InternalRole::Assistant,
                "Resolved src/auth.rs:42 in another session",
            )],
        );

        // Tenant A + Session 1 sees only its own record.
        let hits_a1 = archive.search(tenant_a, session_1, "src/auth.rs:42", 10);
        assert_eq!(hits_a1.len(), 1);
        assert_eq!(hits_a1[0].tenant_id, tenant_a);
        assert_eq!(hits_a1[0].session_id, session_1);

        // Tenant B cannot recall Tenant A's record even with the same session_id.
        let cross_tenant = archive.search(tenant_b, session_1, "src/auth.rs:42", 10);
        assert!(cross_tenant.is_empty());

        // Tenant A Session 1 cannot recall Tenant A Session 2's record.
        let cross_session = archive.search(tenant_a, session_1, "another session", 10);
        assert!(cross_session.is_empty());
    }

    #[test]
    fn archive_bounds_capacity_by_evicting_oldest_turns() {
        let archive = TranscriptArchive::with_max_turns(3);
        let tenant = Uuid::new_v4();
        let session = Uuid::new_v4();

        let msgs = vec![
            make_msg(1, InternalRole::User, "turn one"),
            make_msg(2, InternalRole::User, "turn two"),
            make_msg(3, InternalRole::User, "turn three"),
            make_msg(4, InternalRole::User, "turn four"),
        ];
        assert_eq!(archive.archive_turns(tenant, session, &msgs), 4);
        assert_eq!(archive.len(), 3);

        let all = archive.search(tenant, session, "", 10);
        let seqs: Vec<u64> = all.iter().map(|t| t.seq).collect();
        assert_eq!(seqs, vec![2, 3, 4]);
    }

    #[test]
    fn two_tier_compaction_archives_folds_preserves_refs_and_escapes_angles() {
        let tenant_id = Uuid::new_v4();
        let session_id = Uuid::new_v4();
        let archive = TranscriptArchive::new();
        let summarizer = RuleBasedFastSummarizer;

        let policy = ContextCompactionPolicy {
            max_context_tokens: 400,
            compact_trigger_ratio_pct: 50,
            keep_recent_messages: 2,
            max_tool_output_chars: 40,
            preserve_pm_anchors: true,
        };

        let mut messages = vec![
            make_msg(
                1,
                InternalRole::User,
                "Task Contract & WBS: implement N8.2 compaction with tenant isolation.",
            ),
            make_msg(
                2,
                InternalRole::Tool,
                format!(
                    "error[E0308]: expected <Vec<String>> at src/foo.rs:42 {}",
                    "verbose_log ".repeat(40)
                ),
            ),
            make_msg(
                3,
                InternalRole::Assistant,
                format!(
                    "Investigating <script>alert(1)</script> panic: panicked at src/bar.rs:99 {}",
                    "analysis_detail ".repeat(40)
                ),
            ),
            make_msg(
                4,
                InternalRole::Tool,
                format!(
                    "Gateway returned HTTP 404 Not Found {}",
                    "trace_line ".repeat(40)
                ),
            ),
            make_msg(
                5,
                InternalRole::User,
                "Please keep this recent user turn intact.",
            ),
            make_msg(
                6,
                InternalRole::Tool,
                "0123456789012345678901234567890123456789_extra_tail_to_truncate",
            ),
        ];

        let context = InternalContext {
            system: Some("You are a disciplined engineering agent.".to_string()),
            messages: std::mem::take(&mut messages),
            tools: vec!["read_file".to_string()],
            token_estimate: 0,
        };

        let (compacted, report) = compact_context_two_tier(
            tenant_id,
            session_id,
            context,
            &policy,
            &archive,
            &summarizer,
        );

        assert_eq!(report.before_messages, 6);
        assert_eq!(report.archived_count, 3);
        // 1 PM anchor + 1 summary message + 2 recent messages = 4
        assert_eq!(report.after_messages, 4);
        assert!(report.saved_tokens > 0);
        assert!(report.compression_ratio_pct > 0);

        // Preserved refs contain both file:line and error signatures.
        assert!(report.preserved_refs.contains(&"src/foo.rs:42".to_string()));
        assert!(report.preserved_refs.contains(&"src/bar.rs:99".to_string()));
        assert!(report
            .preserved_refs
            .iter()
            .any(|r| r.contains("error[E0308]")));
        assert!(report
            .preserved_refs
            .iter()
            .any(|r| r.contains("panicked at")));
        assert!(report.preserved_refs.iter().any(|r| r.contains("HTTP 404")));

        // PM anchor preserved at index 0.
        assert!(compacted.messages[0].content.contains("Task Contract"));

        // Summary injected at index 1 with recall hint, refs, and escaped `<`/`>`.
        let summary_msg = &compacted.messages[1];
        assert_eq!(summary_msg.role, InternalRole::System);
        assert!(summary_msg.content.contains("TranscriptArchive::search"));
        assert!(summary_msg.content.contains("src/foo.rs:42"));
        assert!(summary_msg.content.contains("src/bar.rs:99"));
        assert!(!summary_msg.content.contains('<'));
        assert!(!summary_msg.content.contains('>'));
        assert!(summary_msg.content.contains("&lt;"));
        assert!(summary_msg.content.contains("&gt;"));

        // Recent tool output truncated.
        assert!(compacted.messages[3]
            .content
            .ends_with("… [tool output truncated]"));

        // Recall search retrieves the full archived turn by file:line or error keyword.
        let recalled = archive.search(tenant_id, session_id, "HTTP 404", 5);
        assert_eq!(recalled.len(), 1);
        assert_eq!(recalled[0].seq, 4);
    }

    #[test]
    fn two_tier_compaction_is_noop_below_trigger_watermark() {
        let tenant_id = Uuid::new_v4();
        let session_id = Uuid::new_v4();
        let archive = TranscriptArchive::new();
        let summarizer = RuleBasedFastSummarizer;
        let policy = ContextCompactionPolicy::project_manager();

        let context = InternalContext::from_user_prompt("short prompt");
        let (result, report) = compact_context_two_tier(
            tenant_id,
            session_id,
            context,
            &policy,
            &archive,
            &summarizer,
        );

        assert_eq!(report.before_messages, 1);
        assert_eq!(report.after_messages, 1);
        assert_eq!(report.archived_count, 0);
        assert_eq!(report.saved_tokens, 0);
        assert_eq!(report.compression_ratio_pct, 0);
        assert!(report.preserved_refs.is_empty());
        assert_eq!(result.messages.len(), 1);
        assert!(archive.is_empty());
    }
}
