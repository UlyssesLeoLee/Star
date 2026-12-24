//! Real Git shadow snapshot capture and verification executor.
//!
//! Provides [`GitShadowExecutor`] to capture real Git object IDs (via
//! `git rev-parse --verify HEAD` and `git stash create` for dirty working
//! trees) and verify shadow references against an on-disk Git repository or
//! worktree, with strict fail-closed path and ref validation.

use std::path::{Component, Path};
use std::process::Command;

use thiserror::Error;

/// Errors returned by [`GitShadowExecutor`] when validating inputs or running Git.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum GitSnapshotError {
    /// The provided worktree path is empty, contains NUL bytes or `..`, does not
    /// exist as a directory, or is not a Git repository/worktree.
    #[error("invalid git worktree path: {0}")]
    InvalidPath(String),

    /// The provided Git ref failed strict character/traversal/flag validation.
    #[error("invalid git ref: {0}")]
    InvalidRef(String),

    /// The provided checkpoint label contains invalid characters (e.g. NUL bytes).
    #[error("invalid snapshot label: {0}")]
    InvalidLabel(String),

    /// Spawning or executing the `git` subprocess failed.
    #[error("git command failed: {0}")]
    GitCommandFailed(String),

    /// Git returned an unexpected object ID that is neither a 40-char SHA-1 nor
    /// a 64-char SHA-256 hex digest.
    #[error("invalid git object id: {0}")]
    InvalidOid(String),
}

/// Fail-closed executor for capturing and verifying real Git shadow snapshots.
#[derive(Debug, Clone, Copy, Default)]
pub struct GitShadowExecutor;

impl GitShadowExecutor {
    /// Captures a real Git snapshot OID for `worktree_path`.
    ///
    /// Validates `worktree_path` strictly, resolves `HEAD` via
    /// `git -C <worktree_path> rev-parse --verify HEAD`, and attempts
    /// `git -C <worktree_path> stash create` to capture uncommitted tracked
    /// changes. If the working tree is clean, falls back to the `HEAD` OID.
    /// The returned OID is validated to be a 40-hex (SHA-1) or 64-hex (SHA-256)
    /// string.
    pub fn capture_shadow_ref(
        worktree_path: &Path,
        label: &str,
    ) -> Result<String, GitSnapshotError> {
        validate_worktree_path(worktree_path)?;
        if label.contains('\0') {
            return Err(GitSnapshotError::InvalidLabel(
                "label must not contain NUL bytes".to_string(),
            ));
        }

        let head_output = Command::new("git")
            .env_remove("GIT_DIR")
            .env_remove("GIT_WORK_TREE")
            .env_remove("GIT_SSH_COMMAND")
            .env_remove("GIT_CONFIG_PARAMETERS")
            .env_remove("GIT_CONFIG_COUNT")
            .env_remove("GIT_EXTERNAL_DIFF")
            .env_remove("GIT_TEMPLATE_DIR")
            .args([
                "-c",
                "core.fsmonitor=false",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "gc.auto=0",
                "-C",
            ])
            .arg(worktree_path)
            .args(["rev-parse", "--verify", "HEAD"])
            .output()
            .map_err(|e| {
                GitSnapshotError::GitCommandFailed(format!("failed to spawn git rev-parse: {e}"))
            })?;

        if !head_output.status.success() {
            let stderr = String::from_utf8_lossy(&head_output.stderr);
            return Err(GitSnapshotError::GitCommandFailed(format!(
                "git rev-parse --verify HEAD exited with {}: {}",
                head_output.status,
                stderr.trim()
            )));
        }

        let head_oid = String::from_utf8_lossy(&head_output.stdout)
            .trim()
            .to_string();
        if !is_valid_sha(&head_oid) {
            return Err(GitSnapshotError::InvalidOid(head_oid));
        }

        let stash_output = Command::new("git")
            .env_remove("GIT_DIR")
            .env_remove("GIT_WORK_TREE")
            .env_remove("GIT_SSH_COMMAND")
            .env_remove("GIT_CONFIG_PARAMETERS")
            .env_remove("GIT_CONFIG_COUNT")
            .env_remove("GIT_EXTERNAL_DIFF")
            .env_remove("GIT_TEMPLATE_DIR")
            .args([
                "-c",
                "core.fsmonitor=false",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "gc.auto=0",
                "-C",
            ])
            .arg(worktree_path)
            .args(["stash", "create"])
            .output()
            .map_err(|e| {
                GitSnapshotError::GitCommandFailed(format!("failed to spawn git stash create: {e}"))
            })?;

        if !stash_output.status.success() {
            return Err(GitSnapshotError::GitCommandFailed(format!(
                "git stash create exited with {}: {}",
                stash_output.status,
                String::from_utf8_lossy(&stash_output.stderr).trim()
            )));
        }

        let stash_oid = String::from_utf8_lossy(&stash_output.stdout)
            .trim()
            .to_string();
        if !stash_oid.is_empty() {
            if !is_valid_sha(&stash_oid) {
                return Err(GitSnapshotError::InvalidOid(stash_oid));
            }
            return Ok(stash_oid);
        }

        Ok(head_oid)
    }

    /// Verifies that `git_ref` resolves to a valid object in `worktree_path`.
    ///
    /// Strictly validates `worktree_path` and `git_ref` (only `[A-Za-z0-9_./-]`,
    /// no `..`, and no leading `-` to prevent flag injection), then runs
    /// `git -C <worktree_path> rev-parse --verify --quiet <git_ref>`.
    pub fn verify_shadow_ref(
        worktree_path: &Path,
        git_ref: &str,
    ) -> Result<bool, GitSnapshotError> {
        validate_worktree_path(worktree_path)?;
        validate_git_ref(git_ref)?;

        let output = Command::new("git")
            .env_remove("GIT_DIR")
            .env_remove("GIT_WORK_TREE")
            .env_remove("GIT_SSH_COMMAND")
            .env_remove("GIT_CONFIG_PARAMETERS")
            .env_remove("GIT_CONFIG_COUNT")
            .env_remove("GIT_EXTERNAL_DIFF")
            .env_remove("GIT_TEMPLATE_DIR")
            .args([
                "-c",
                "core.fsmonitor=false",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "gc.auto=0",
                "-C",
            ])
            .arg(worktree_path)
            .args(["rev-parse", "--verify", "--quiet", git_ref])
            .output()
            .map_err(|e| {
                GitSnapshotError::GitCommandFailed(format!("failed to spawn git rev-parse: {e}"))
            })?;

        Ok(output.status.success())
    }
}

fn validate_worktree_path(worktree_path: &Path) -> Result<(), GitSnapshotError> {
    use std::path::Prefix;
    let raw = worktree_path.to_string_lossy();
    if raw.trim().is_empty() {
        return Err(GitSnapshotError::InvalidPath(
            "worktree path must not be empty".to_string(),
        ));
    }
    if raw.contains('\0') {
        return Err(GitSnapshotError::InvalidPath(
            "worktree path must not contain NUL bytes".to_string(),
        ));
    }
    if raw.starts_with("\\\\") || raw.starts_with("//") {
        return Err(GitSnapshotError::InvalidPath(format!(
            "worktree path must not be a UNC/network path: {raw}"
        )));
    }
    if worktree_path.components().any(|c| match c {
        Component::ParentDir => true,
        Component::Prefix(prefix) => {
            matches!(prefix.kind(), Prefix::UNC(..) | Prefix::DeviceNS(..))
        }
        _ => false,
    }) || raw.split(['/', '\\']).any(|segment| segment == "..")
    {
        return Err(GitSnapshotError::InvalidPath(format!(
            "worktree path must not contain '..' traversal or UNC prefix: {raw}"
        )));
    }
    if !worktree_path.exists() || !worktree_path.is_dir() {
        return Err(GitSnapshotError::InvalidPath(format!(
            "worktree directory does not exist: {raw}"
        )));
    }
    if !worktree_path.join(".git").exists() {
        return Err(GitSnapshotError::InvalidPath(format!(
            "worktree directory does not contain .git: {raw}"
        )));
    }
    Ok(())
}

fn validate_git_ref(git_ref: &str) -> Result<(), GitSnapshotError> {
    if git_ref.is_empty() {
        return Err(GitSnapshotError::InvalidRef(
            "git ref must not be empty".to_string(),
        ));
    }
    if git_ref.starts_with('-') {
        return Err(GitSnapshotError::InvalidRef(format!(
            "git ref must not start with '-': {git_ref}"
        )));
    }
    if git_ref.contains("..") {
        return Err(GitSnapshotError::InvalidRef(format!(
            "git ref must not contain '..': {git_ref}"
        )));
    }
    if !git_ref
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'/' | b'-'))
    {
        return Err(GitSnapshotError::InvalidRef(format!(
            "git ref contains disallowed characters: {git_ref}"
        )));
    }
    Ok(())
}

fn is_valid_sha(oid: &str) -> bool {
    (oid.len() == 40 || oid.len() == 64) && oid.bytes().all(|b| b.is_ascii_hexdigit())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use uuid::Uuid;

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(prefix: &str) -> Self {
            let path = std::env::temp_dir().join(format!("star-{prefix}-{}", Uuid::new_v4()));
            fs::create_dir_all(&path).expect("create temp dir");
            Self { path }
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn run_git(repo: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .arg("-C")
            .arg(repo)
            .args(args)
            .output()
            .expect("spawn git");
        assert!(
            out.status.success(),
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    fn init_temp_repo() -> TempDirGuard {
        let guard = TempDirGuard::new("git-snapshot");
        run_git(&guard.path, &["init"]);
        run_git(&guard.path, &["config", "user.name", "Star Test"]);
        run_git(
            &guard.path,
            &["config", "user.email", "star-test@example.com"],
        );
        fs::write(guard.path.join("README.md"), "initial\n").expect("write README");
        run_git(&guard.path, &["add", "README.md"]);
        run_git(&guard.path, &["commit", "-m", "init"]);
        guard
    }

    #[test]
    fn capture_and_verify_real_git_repo_clean_and_dirty() {
        let repo = init_temp_repo();
        let head_oid = run_git(&repo.path, &["rev-parse", "--verify", "HEAD"]);

        let clean_oid = GitShadowExecutor::capture_shadow_ref(&repo.path, "clean-checkpoint")
            .expect("capture clean shadow ref");
        assert_eq!(clean_oid, head_oid);
        assert!(GitShadowExecutor::verify_shadow_ref(&repo.path, &clean_oid).unwrap());

        // Dirty tracked file -> `git stash create` produces a distinct commit OID.
        fs::write(repo.path.join("README.md"), "modified\n").expect("modify README");
        let dirty_oid = GitShadowExecutor::capture_shadow_ref(&repo.path, "dirty-checkpoint")
            .expect("capture dirty shadow ref");
        assert_ne!(dirty_oid, head_oid);
        assert!(is_valid_sha(&dirty_oid));
        assert!(GitShadowExecutor::verify_shadow_ref(&repo.path, &dirty_oid).unwrap());
        assert!(
            !GitShadowExecutor::verify_shadow_ref(&repo.path, "refs/heads/does-not-exist").unwrap()
        );
    }

    #[test]
    fn rejects_invalid_paths_and_traversal() {
        let repo = init_temp_repo();
        let non_git = TempDirGuard::new("non-git");

        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(Path::new(""), "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(Path::new("bad\0path"), "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(&repo.path.join(".."), "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(&repo.path.join("does-not-exist-subdir"), "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(&non_git.path, "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(Path::new("\\\\attacker-share\\repo"), "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
        assert!(matches!(
            GitShadowExecutor::capture_shadow_ref(Path::new("//attacker-share/repo"), "lbl"),
            Err(GitSnapshotError::InvalidPath(_))
        ));
    }

    #[test]
    fn rejects_flag_injection_and_malformed_git_refs() {
        let repo = init_temp_repo();

        for bad_ref in [
            "",
            "--exec=touch /tmp/pwn",
            "-q",
            "refs/../HEAD",
            "HEAD;rm -rf /",
            "refs/heads/main extra",
        ] {
            assert!(
                matches!(
                    GitShadowExecutor::verify_shadow_ref(&repo.path, bad_ref),
                    Err(GitSnapshotError::InvalidRef(_))
                ),
                "expected InvalidRef for {bad_ref:?}"
            );
        }
    }
}
