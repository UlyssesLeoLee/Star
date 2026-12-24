//! Star Local Runtime — Task-Safe Hot Update Coordinator (Multica / Orca style)
//!
//! Ensures installed desktop and local-backend runtimes can stage, verify,
//! defer, apply, and roll back updates **without ever interrupting running
//! runtime tasks**.
//!
//! ## Key Invariants
//! - **INV-HU-01 (Task Non-Interruption)**: `begin_apply(force=false)` refuses
//!   to restart while `active_tasks > 0`, keeping state in `StagedWaitingIdle`.
//!   Even if `ReadyToApply` was reached, a newly started task (`active_tasks > 0`)
//!   demotes it back to `StagedWaitingIdle`.
//! - **INV-HU-02 (Auto-Promote on Drain)**: When `on_active_tasks_changed(0)`
//!   fires while in `StagedWaitingIdle`, the coordinator automatically promotes
//!   to `ReadyToApply`.
//! - **INV-HU-03 (Integrity & Path Safety)**: Staging paths reject `..` traversal
//!   and NUL bytes; SHA-256 digests must be exact 64-character hex strings.
//! - **INV-HU-04 (Safe Rollback)**: Failed applies can roll back cleanly to
//!   `previous_version` with bounded audit history (`MAX_HISTORY_LEN = 64`).

use std::collections::VecDeque;
use std::path::{Component, Path};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use thiserror::Error;

const MAX_HISTORY_LEN: usize = 64;

/// Release manifest describing a downloadable hot-update package.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HotUpdateManifest {
    /// Target release version (e.g. `"0.2.0"` or `"v0.2.0"`).
    pub version: String,
    /// Target platform identifier (e.g. `"windows-x86_64"` or `"linux-x86_64"`).
    pub target: String,
    /// HTTPS download URL for the release artifact.
    pub artifact_url: String,
    /// Expected 64-character SHA-256 hex digest.
    pub sha256: String,
    /// Optional artifact size in bytes.
    #[serde(default)]
    pub size_bytes: Option<u64>,
    /// Optional ISO-8601 publication timestamp.
    #[serde(default)]
    pub published_at: Option<String>,
}

impl HotUpdateManifest {
    /// Validates all manifest fields against strict version, target, HTTPS URL, and SHA-256 rules.
    pub fn validate(&self) -> Result<(), HotUpdateError> {
        validate_manifest(self)
    }
}

/// Lifecycle state of the task-safe hot-update coordinator.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum HotUpdateState {
    /// No pending update.
    Idle,
    /// Checking release manifest for a newer version.
    Checking,
    /// A newer version is available for download/staging.
    Available {
        /// Target release version.
        version: String,
        /// Artifact download URL.
        artifact_url: String,
        /// Expected SHA-256 hex digest.
        sha256: String,
    },
    /// Downloading and verifying update artifact into staging slot.
    Staging {
        /// Target release version.
        version: String,
    },
    /// Update is staged and verified, waiting for active runtime tasks to drain to 0.
    StagedWaitingIdle {
        /// Target release version.
        version: String,
        /// Verified SHA-256 hex digest.
        sha256: String,
        /// Local staging file path.
        staged_path: String,
        /// Number of currently active runtime tasks blocking immediate restart.
        active_tasks: usize,
    },
    /// Update is staged and all runtime tasks are idle; safe to hot-swap immediately.
    ReadyToApply {
        /// Target release version.
        version: String,
        /// Verified SHA-256 hex digest.
        sha256: String,
        /// Local staging file path.
        staged_path: String,
    },
    /// Atomically swapping binary/bundle and preparing respawn.
    Applying {
        /// Target release version.
        version: String,
        /// Previous version retained for rollback.
        previous_version: String,
        /// Optional backup path of previous binary.
        backup_path: Option<String>,
    },
    /// Restarting runtime process with the new version.
    Restarting {
        /// Target release version.
        version: String,
    },
    /// Rolled back to previous version after a failed apply or health check.
    RolledBack {
        /// Restored version.
        version: String,
        /// Reason for rollback.
        reason: String,
    },
    /// Update failed prior to apply.
    Failed {
        /// Failure reason.
        reason: String,
    },
}

/// Audit event recorded by the hot-update coordinator.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HotUpdateEvent {
    /// Timestamp of the transition.
    pub at: DateTime<Utc>,
    /// Short action identifier.
    pub action: String,
    /// Human-readable detail message.
    pub detail: String,
}

/// Point-in-time snapshot of hot-update state for REST/IPC/UI consumers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HotUpdateSnapshot {
    /// Currently active runtime version.
    pub current_version: String,
    /// Current count of active runtime tasks.
    pub active_tasks: usize,
    /// Current hot-update state.
    pub state: HotUpdateState,
    /// Human-readable explanation when restart is deferred due to active tasks.
    pub deferred_reason: Option<String>,
    /// Bounded recent audit history.
    pub history: Vec<HotUpdateEvent>,
}

/// Errors returned by [`HotUpdateCoordinator`].
#[derive(Debug, Error, PartialEq, Eq)]
pub enum HotUpdateError {
    /// Version string is empty or contains disallowed characters.
    #[error("invalid version string: {0}")]
    InvalidVersion(String),
    /// SHA-256 digest is not a 64-character hex string.
    #[error("invalid sha256 digest (expected 64 hex chars): {0}")]
    InvalidSha256(String),
    /// Staging or backup path is empty or contains traversal/NUL bytes.
    #[error("invalid staging path: {0}")]
    InvalidStagingPath(String),
    /// Apply was deferred because runtime tasks are still active (`force=false`).
    #[error("hot update deferred: {active_tasks} runtime task(s) still active")]
    DeferredActiveTasks {
        /// Count of active runtime tasks blocking restart.
        active_tasks: usize,
    },
    /// Requested operation is invalid in the current state.
    #[error("invalid state transition: {0}")]
    InvalidTransition(String),
}

/// Task-safe hot-update state machine coordinator.
#[derive(Debug, Clone)]
pub struct HotUpdateCoordinator {
    current_version: String,
    active_tasks: usize,
    state: HotUpdateState,
    history: VecDeque<HotUpdateEvent>,
}

impl HotUpdateCoordinator {
    /// Creates a new coordinator initialized at `current_version` in `Idle` state.
    pub fn new(current_version: impl Into<String>) -> Self {
        Self {
            current_version: current_version.into(),
            active_tasks: 0,
            state: HotUpdateState::Idle,
            history: VecDeque::with_capacity(MAX_HISTORY_LEN),
        }
    }

    /// Returns a point-in-time [`HotUpdateSnapshot`].
    pub fn snapshot(&self) -> HotUpdateSnapshot {
        let deferred_reason = match &self.state {
            HotUpdateState::StagedWaitingIdle { active_tasks, .. } => Some(format!(
                "Waiting for {active_tasks} active runtime task(s) to finish before hot-swap"
            )),
            _ => None,
        };
        HotUpdateSnapshot {
            current_version: self.current_version.clone(),
            active_tasks: self.active_tasks,
            state: self.state.clone(),
            deferred_reason,
            history: self.history.iter().cloned().collect(),
        }
    }

    /// Validates `manifest` and transitions `Idle`/`Checking`/`Available` to `Available` if newer.
    pub fn evaluate_manifest(
        &mut self,
        manifest: &HotUpdateManifest,
    ) -> Result<bool, HotUpdateError> {
        validate_manifest(manifest)?;

        let is_newer = match (
            parse_semver(&self.current_version),
            parse_semver(&manifest.version),
        ) {
            (Some(current_ver), Some(manifest_ver)) => manifest_ver > current_ver,
            _ => manifest.version != self.current_version,
        };
        if !is_newer {
            return Ok(false);
        }

        if matches!(
            self.state,
            HotUpdateState::Idle | HotUpdateState::Checking | HotUpdateState::Available { .. }
        ) {
            self.state = HotUpdateState::Available {
                version: manifest.version.clone(),
                artifact_url: manifest.artifact_url.clone(),
                sha256: manifest.sha256.to_ascii_lowercase(),
            };
            self.push_event(
                "manifest_available",
                format!(
                    "Discovered hot update {} ({}) at {}",
                    manifest.version, manifest.target, manifest.artifact_url
                ),
            );
            return Ok(true);
        }
        Ok(false)
    }

    /// Stages a verified update artifact, deferring automatically if `active_tasks > 0`.
    pub fn stage_update(
        &mut self,
        version: &str,
        sha256: &str,
        staged_path: &str,
        active_tasks: usize,
    ) -> Result<HotUpdateSnapshot, HotUpdateError> {
        validate_version(version)?;
        validate_sha256(sha256)?;
        validate_staging_path(staged_path)?;

        if matches!(
            self.state,
            HotUpdateState::Applying { .. } | HotUpdateState::Restarting { .. }
        ) {
            return Err(HotUpdateError::InvalidTransition(
                "cannot stage_update while an update is applying or restarting".to_string(),
            ));
        }

        self.active_tasks = active_tasks;
        if active_tasks > 0 {
            self.state = HotUpdateState::StagedWaitingIdle {
                version: version.to_string(),
                sha256: sha256.to_ascii_lowercase(),
                staged_path: staged_path.to_string(),
                active_tasks,
            };
            self.push_event(
                "stage_deferred",
                format!("Staged {version}; waiting for {active_tasks} active task(s)"),
            );
        } else {
            self.state = HotUpdateState::ReadyToApply {
                version: version.to_string(),
                sha256: sha256.to_ascii_lowercase(),
                staged_path: staged_path.to_string(),
            };
            self.push_event("stage_ready", format!("Staged {version}; ready to apply"));
        }
        Ok(self.snapshot())
    }

    /// Updates active task count, promoting `StagedWaitingIdle -> ReadyToApply` on 0
    /// and demoting `ReadyToApply -> StagedWaitingIdle` if new tasks start.
    pub fn on_active_tasks_changed(&mut self, active_tasks: usize) -> HotUpdateSnapshot {
        self.active_tasks = active_tasks;
        match self.state.clone() {
            HotUpdateState::StagedWaitingIdle {
                version,
                sha256,
                staged_path,
                ..
            } => {
                if active_tasks == 0 {
                    self.state = HotUpdateState::ReadyToApply {
                        version: version.clone(),
                        sha256,
                        staged_path,
                    };
                    self.push_event(
                        "auto_promoted",
                        format!("Active tasks drained to 0; {version} ready to apply"),
                    );
                } else {
                    self.state = HotUpdateState::StagedWaitingIdle {
                        version,
                        sha256,
                        staged_path,
                        active_tasks,
                    };
                }
            }
            HotUpdateState::ReadyToApply {
                version,
                sha256,
                staged_path,
            } if active_tasks > 0 => {
                self.state = HotUpdateState::StagedWaitingIdle {
                    version: version.clone(),
                    sha256,
                    staged_path,
                    active_tasks,
                };
                self.push_event(
                    "re_deferred",
                    format!("{active_tasks} task(s) started; deferring {version}"),
                );
            }
            _ => {}
        }
        self.snapshot()
    }

    /// Begins applying the staged update; refuses without `force=true` when `active_tasks > 0`.
    pub fn begin_apply(
        &mut self,
        active_tasks: usize,
        force: bool,
        backup_path: Option<String>,
    ) -> Result<HotUpdateSnapshot, HotUpdateError> {
        if let Some(ref bp) = backup_path {
            validate_staging_path(bp)?;
        }
        self.on_active_tasks_changed(active_tasks);

        if active_tasks > 0 && !force {
            return Err(HotUpdateError::DeferredActiveTasks { active_tasks });
        }

        let version = match &self.state {
            HotUpdateState::ReadyToApply { version, .. } => version.clone(),
            HotUpdateState::StagedWaitingIdle { version, .. } if force => version.clone(),
            other => {
                return Err(HotUpdateError::InvalidTransition(format!(
                    "cannot begin_apply from state {other:?}"
                )));
            }
        };

        let previous_version = self.current_version.clone();
        self.state = HotUpdateState::Applying {
            version: version.clone(),
            previous_version,
            backup_path,
        };
        self.push_event(
            if force && active_tasks > 0 {
                "apply_forced"
            } else {
                "apply_started"
            },
            format!("Applying hot update {version}"),
        );
        Ok(self.snapshot())
    }

    /// Marks the apply/restart complete and updates `current_version`.
    pub fn complete_apply(&mut self) -> Result<HotUpdateSnapshot, HotUpdateError> {
        let version = match &self.state {
            HotUpdateState::Applying { version, .. } | HotUpdateState::Restarting { version } => {
                version.clone()
            }
            other => {
                return Err(HotUpdateError::InvalidTransition(format!(
                    "cannot complete_apply from state {other:?}"
                )));
            }
        };
        self.current_version = version.clone();
        self.state = HotUpdateState::Idle;
        self.push_event("apply_completed", format!("Hot update {version} active"));
        Ok(self.snapshot())
    }

    /// Rolls back to the previous version and records the reason.
    pub fn rollback(&mut self, reason: &str) -> Result<HotUpdateSnapshot, HotUpdateError> {
        let prev = match &self.state {
            HotUpdateState::Applying {
                previous_version, ..
            } => previous_version.clone(),
            HotUpdateState::Restarting { .. } | HotUpdateState::Failed { .. } => {
                self.current_version.clone()
            }
            other => {
                return Err(HotUpdateError::InvalidTransition(format!(
                    "cannot rollback from state {other:?}"
                )));
            }
        };
        self.current_version = prev.clone();
        self.state = HotUpdateState::RolledBack {
            version: prev.clone(),
            reason: reason.to_string(),
        };
        self.push_event("rollback", format!("Rolled back to {prev}: {reason}"));
        Ok(self.snapshot())
    }

    fn push_event(&mut self, action: &str, detail: String) {
        if self.history.len() >= MAX_HISTORY_LEN {
            self.history.pop_front();
        }
        self.history.push_back(HotUpdateEvent {
            at: Utc::now(),
            action: action.to_string(),
            detail,
        });
    }
}

fn validate_version(version: &str) -> Result<(), HotUpdateError> {
    if version.is_empty()
        || version.len() > 64
        || version.contains("..")
        || version.starts_with('.')
        || version.ends_with('.')
        || !version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
    {
        return Err(HotUpdateError::InvalidVersion(version.to_string()));
    }
    Ok(())
}

fn validate_target(target: &str) -> Result<(), HotUpdateError> {
    if target.trim().is_empty()
        || target.len() > 64
        || target.chars().any(|c| c.is_whitespace() || c.is_control())
        || target.contains("..")
        || target.contains(['/', '\\'])
    {
        return Err(HotUpdateError::InvalidStagingPath(format!(
            "invalid manifest target: {target}"
        )));
    }
    Ok(())
}

fn validate_artifact_url(url: &str) -> Result<(), HotUpdateError> {
    let Some(rest) = url.strip_prefix("https://") else {
        return Err(HotUpdateError::InvalidStagingPath(format!(
            "artifact_url must start with https://: {url}"
        )));
    };
    if url.chars().any(|c| c.is_whitespace() || c.is_control()) || url.contains("..") {
        return Err(HotUpdateError::InvalidStagingPath(format!(
            "artifact_url must not contain whitespace, control characters, or '..': {url}"
        )));
    }
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') {
        return Err(HotUpdateError::InvalidStagingPath(format!(
            "artifact_url must include a valid host without credentials: {url}"
        )));
    }
    Ok(())
}

fn validate_manifest(manifest: &HotUpdateManifest) -> Result<(), HotUpdateError> {
    validate_version(&manifest.version)?;
    validate_target(&manifest.target)?;
    validate_artifact_url(&manifest.artifact_url)?;
    validate_sha256(&manifest.sha256)?;
    Ok(())
}

fn parse_u64_digits(part: &str) -> Option<u64> {
    if part.is_empty() || !part.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    part.parse::<u64>().ok()
}

fn parse_semver(version: &str) -> Option<(u64, u64, u64)> {
    let trimmed = version.strip_prefix('v').unwrap_or(version);
    let core = trimmed.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parse_u64_digits(parts.next()?)?;
    let minor = parse_u64_digits(parts.next()?)?;
    let patch = parse_u64_digits(parts.next()?)?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

fn validate_sha256(sha256: &str) -> Result<(), HotUpdateError> {
    if sha256.len() != 64 || !sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(HotUpdateError::InvalidSha256(sha256.to_string()));
    }
    Ok(())
}

fn validate_staging_path(path_str: &str) -> Result<(), HotUpdateError> {
    if path_str.trim().is_empty()
        || path_str.contains('\0')
        || path_str.chars().any(|c| c.is_control())
        || path_str.contains(':')
    {
        return Err(HotUpdateError::InvalidStagingPath(path_str.to_string()));
    }
    let p = Path::new(path_str);
    if p.is_absolute()
        || path_str.starts_with('/')
        || path_str.starts_with('\\')
        || p.components().any(|c| {
            matches!(
                c,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
        || path_str.split(['/', '\\']).any(|seg| seg == "..")
    {
        return Err(HotUpdateError::InvalidStagingPath(format!(
            "path traversal or absolute/UNC path not allowed: {path_str}"
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_SHA: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    #[test]
    fn inv_hu_01_defers_while_runtime_tasks_active_and_auto_promotes_on_drain() {
        let mut coord = HotUpdateCoordinator::new("0.1.0");
        let staged = coord
            .stage_update(
                "0.2.0",
                SAMPLE_SHA,
                ".star-update-staging/star-0.2.0.exe",
                2,
            )
            .unwrap();
        assert!(matches!(
            staged.state,
            HotUpdateState::StagedWaitingIdle {
                active_tasks: 2,
                ..
            }
        ));
        assert!(staged.deferred_reason.is_some());

        // Refuses apply without force while active tasks > 0
        let err = coord.begin_apply(2, false, None).unwrap_err();
        assert_eq!(err, HotUpdateError::DeferredActiveTasks { active_tasks: 2 });

        // Draining to 0 auto-promotes to ReadyToApply
        let ready = coord.on_active_tasks_changed(0);
        assert!(matches!(ready.state, HotUpdateState::ReadyToApply { .. }));

        // If a new task starts before apply, it safely re-defers!
        let re_deferred = coord.on_active_tasks_changed(1);
        assert!(matches!(
            re_deferred.state,
            HotUpdateState::StagedWaitingIdle {
                active_tasks: 1,
                ..
            }
        ));

        // Drain again -> apply -> complete
        coord.on_active_tasks_changed(0);
        coord
            .begin_apply(0, false, Some(".star-update-staging/star.bak".into()))
            .unwrap();
        let done = coord.complete_apply().unwrap();
        assert_eq!(done.current_version, "0.2.0");
        assert_eq!(done.state, HotUpdateState::Idle);
    }

    #[test]
    fn inv_hu_03_rejects_bad_sha256_and_path_traversal() {
        let mut coord = HotUpdateCoordinator::new("0.1.0");
        assert!(matches!(
            coord.stage_update("0.2.0", "not-hex", "staging/bin", 0),
            Err(HotUpdateError::InvalidSha256(_))
        ));
        assert!(matches!(
            coord.stage_update("0.2.0", SAMPLE_SHA, "../../etc/passwd", 0),
            Err(HotUpdateError::InvalidStagingPath(_))
        ));
        assert!(matches!(
            coord.stage_update("0.2.0", SAMPLE_SHA, r"\\evil-host\share\star.exe", 0),
            Err(HotUpdateError::InvalidStagingPath(_))
        ));
        assert!(matches!(
            coord.stage_update("0.2.0", SAMPLE_SHA, r"C:\Windows\System32\cmd.exe", 0),
            Err(HotUpdateError::InvalidStagingPath(_))
        ));
    }

    #[test]
    fn inv_hu_04_rollback_preserves_previous_version() {
        let mut coord = HotUpdateCoordinator::new("0.1.0");
        coord
            .stage_update("0.2.0", SAMPLE_SHA, "staging/star.exe", 0)
            .unwrap();
        coord
            .begin_apply(0, false, Some("staging/star.bak".into()))
            .unwrap();
        let rb = coord.rollback("health probe failed").unwrap();
        assert_eq!(rb.current_version, "0.1.0");
        assert!(matches!(rb.state, HotUpdateState::RolledBack { .. }));
    }

    #[test]
    fn prop_500_random_transitions_preserve_task_non_interruption_and_bounds() {
        // Deterministic SplitMix64 PRNG for 100% reproducible property-based testing
        let mut seed: u64 = 0x57A2_D067_2026_1221;
        let mut next_u64 = || {
            seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut z = seed;
            z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
            z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
            z ^ (z >> 31)
        };

        let mut coord = HotUpdateCoordinator::new("0.1.0");
        let mut active_tasks: usize = 0;

        for step in 0..500usize {
            let op = next_u64() % 5;
            match op {
                0 => {
                    let ver = format!("0.{}.0", (step % 9) + 1);
                    let _ = coord.stage_update(
                        &ver,
                        SAMPLE_SHA,
                        ".star-update-staging/star.exe",
                        active_tasks,
                    );
                }
                1 => {
                    active_tasks = (next_u64() % 5) as usize;
                    let snap = coord.on_active_tasks_changed(active_tasks);
                    // INV-HU-01 & INV-HU-02: never ReadyToApply when active_tasks > 0
                    if active_tasks > 0 {
                        assert!(!matches!(snap.state, HotUpdateState::ReadyToApply { .. }));
                    }
                }
                2 => {
                    let res = coord.begin_apply(active_tasks, false, None);
                    // INV-HU-01: non-forced apply MUST fail closed if active_tasks > 0
                    if active_tasks > 0 {
                        assert!(res.is_err());
                    }
                }
                3 => {
                    let _ = coord.complete_apply();
                }
                _ => {
                    let _ = coord.rollback("synthetic fault injection");
                }
            }

            let snap = coord.snapshot();
            // Bounded audit history invariant
            assert!(snap.history.len() <= MAX_HISTORY_LEN);
            assert_eq!(snap.active_tasks, active_tasks);
        }
    }

    fn sample_manifest(version: &str) -> HotUpdateManifest {
        HotUpdateManifest {
            version: version.to_string(),
            target: "windows-x86_64".to_string(),
            artifact_url: format!(
                "https://github.com/UlyssesLeoLee/Star/releases/download/{version}/star-local-server-{version}-windows-x86_64.zip"
            ),
            sha256: SAMPLE_SHA.to_ascii_uppercase(),
            size_bytes: Some(42_000_000),
            published_at: Some("2026-12-22T12:00:00Z".to_string()),
        }
    }

    #[test]
    fn evaluate_manifest_transitions_from_idle_checking_and_available_when_newer() {
        let mut coord = HotUpdateCoordinator::new("0.1.0");
        let m1 = sample_manifest("v0.2.0-rc1");
        assert!(coord.evaluate_manifest(&m1).unwrap());
        let snap1 = coord.snapshot();
        assert_eq!(
            snap1.state,
            HotUpdateState::Available {
                version: "v0.2.0-rc1".to_string(),
                artifact_url: m1.artifact_url.clone(),
                sha256: SAMPLE_SHA.to_string(),
            }
        );
        assert_eq!(snap1.history.len(), 1);
        assert_eq!(snap1.history[0].action, "manifest_available");

        // Also transitions cleanly from Checking and Available (numerical minor 10 > 2)
        coord.state = HotUpdateState::Checking;
        let m2 = sample_manifest("0.10.0");
        assert!(coord.evaluate_manifest(&m2).unwrap());
        assert!(matches!(
            coord.snapshot().state,
            HotUpdateState::Available { ref version, .. } if version == "0.10.0"
        ));

        let m3 = sample_manifest("1.0.0");
        assert!(coord.evaluate_manifest(&m3).unwrap());
        assert!(matches!(
            coord.snapshot().state,
            HotUpdateState::Available { ref version, .. } if version == "1.0.0"
        ));
    }

    #[test]
    fn evaluate_manifest_is_noop_when_same_or_older_version() {
        let mut coord = HotUpdateCoordinator::new("0.2.0");
        coord.state = HotUpdateState::Checking;

        for ver in ["0.2.0", "v0.2.0", "0.2.0-rc1", "0.1.9", "v0.0.99"] {
            let m = sample_manifest(ver);
            assert!(!coord.evaluate_manifest(&m).unwrap());
            let snap = coord.snapshot();
            assert_eq!(snap.state, HotUpdateState::Checking);
            assert!(snap.history.is_empty());
        }
    }

    #[test]
    fn evaluate_manifest_does_not_clobber_staged_or_applying_state() {
        let mut coord = HotUpdateCoordinator::new("0.1.0");
        coord
            .stage_update("0.2.0", SAMPLE_SHA, "staging/star.exe", 1)
            .unwrap();
        let before = coord.snapshot();

        let newer = sample_manifest("0.3.0");
        assert!(!coord.evaluate_manifest(&newer).unwrap());
        assert_eq!(coord.snapshot().state, before.state);
        assert_eq!(coord.snapshot().history.len(), before.history.len());
    }

    #[test]
    fn evaluate_manifest_rejects_invalid_sha256_url_target_and_version() {
        let mut coord = HotUpdateCoordinator::new("0.1.0");

        let mut bad_sha = sample_manifest("0.2.0");
        bad_sha.sha256 = "zzzz".repeat(16);
        assert!(matches!(
            coord.evaluate_manifest(&bad_sha),
            Err(HotUpdateError::InvalidSha256(_))
        ));

        let mut short_sha = sample_manifest("0.2.0");
        short_sha.sha256 = "deadbeef".to_string();
        assert!(matches!(
            coord.evaluate_manifest(&short_sha),
            Err(HotUpdateError::InvalidSha256(_))
        ));

        for bad_url in [
            "http://github.com/UlyssesLeoLee/Star/releases/download/0.2.0/star.zip",
            "file:///tmp/star.zip",
            "https://",
            "https:///missing-host.zip",
            "https://github.com/UlyssesLeoLee/Star/releases/star 0.2.0.zip",
            "https://github.com/UlyssesLeoLee/Star/releases/star\n0.2.0.zip",
            "https://github.com/UlyssesLeoLee/Star/../secret.zip",
            "https://user:pass@github.com/star.zip",
        ] {
            let mut bad_url_manifest = sample_manifest("0.2.0");
            bad_url_manifest.artifact_url = bad_url.to_string();
            assert!(
                matches!(
                    coord.evaluate_manifest(&bad_url_manifest),
                    Err(HotUpdateError::InvalidStagingPath(_))
                ),
                "expected InvalidStagingPath for {bad_url}"
            );
        }

        for bad_ver in [
            "",
            "0.2.0 beta",
            "0.2.0\n",
            "../0.2.0",
            "0.2..0",
            ".0.2.0",
            "0.2.0.",
        ] {
            let mut bad_ver_manifest = sample_manifest("0.2.0");
            bad_ver_manifest.version = bad_ver.to_string();
            assert!(
                matches!(
                    coord.evaluate_manifest(&bad_ver_manifest),
                    Err(HotUpdateError::InvalidVersion(_))
                ),
                "expected InvalidVersion for {bad_ver:?}"
            );
        }

        let mut bad_target = sample_manifest("0.2.0");
        bad_target.target = "   ".to_string();
        assert!(matches!(
            coord.evaluate_manifest(&bad_target),
            Err(HotUpdateError::InvalidStagingPath(_))
        ));

        // Failed evaluations must never mutate state or history
        assert_eq!(coord.snapshot().state, HotUpdateState::Idle);
        assert!(coord.snapshot().history.is_empty());
    }

    #[test]
    fn hot_update_manifest_serde_roundtrip() {
        let minimal_json = format!(
            r#"{{"version":"0.2.0","target":"linux-x86_64","artifact_url":"https://example.com/star.tar.gz","sha256":"{SAMPLE_SHA}"}}"#
        );
        let parsed: HotUpdateManifest = serde_json::from_str(&minimal_json).unwrap();
        assert_eq!(parsed.size_bytes, None);
        assert_eq!(parsed.published_at, None);
        parsed.validate().unwrap();
    }
}
