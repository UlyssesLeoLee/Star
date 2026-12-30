//! Native Tokio CLI runner and host sandbox capability probe.
//!
//! Provides a fail-closed, allowlisted async process runner (`NativeCliRunner`)
//! built on `tokio::process::Command` and `tokio::time::timeout`, plus a
//! non-failing host capability probe (`probe_host_sandbox_capabilities`).

use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::str::FromStr;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::process::Command;

use crate::TenantId;

/// Maximum number of CLI arguments permitted in a single [`CliExecRequest`].
pub const MAX_CLI_ARGS: usize = 32;

/// Minimum allowed execution timeout in milliseconds.
pub const MIN_TIMEOUT_MS: u64 = 100;

/// Maximum allowed execution timeout in milliseconds.
pub const MAX_TIMEOUT_MS: u64 = 30_000;

/// Maximum captured stdout/stderr bytes per stream (256 KiB).
pub const MAX_OUTPUT_BYTES: usize = 256 * 1024;

fn is_disallowed_arg(binary: AllowedCliBinary, arg: &str) -> bool {
    let lower = arg.trim().to_ascii_lowercase();
    if lower.starts_with("--dangerously-bypass") || lower == "--yolo" {
        return true;
    }
    match binary {
        AllowedCliBinary::Git => {
            lower == "-c"
                || lower.starts_with("-c")
                || lower == "--config"
                || lower.starts_with("--config=")
                || lower == "--exec"
                || lower.starts_with("--exec=")
                || lower == "--upload-pack"
                || lower.starts_with("--upload-pack=")
                || lower == "--receive-pack"
                || lower.starts_with("--receive-pack=")
                || lower.contains("core.sshcommand")
                || lower.contains("core.fsmonitor")
                || lower.contains("core.hookspath")
        }
        AllowedCliBinary::Cargo => {
            lower == "--config"
                || lower.starts_with("--config=")
                || lower.contains("rustc-wrapper")
                || lower.contains("rustc_wrapper")
        }
        AllowedCliBinary::Codex | AllowedCliBinary::Claude | AllowedCliBinary::Gemini => false,
    }
}

fn decode_bounded_output(bytes: &[u8]) -> String {
    if bytes.len() <= MAX_OUTPUT_BYTES {
        return String::from_utf8_lossy(bytes).into_owned();
    }
    let mut text = String::from_utf8_lossy(&bytes[..MAX_OUTPUT_BYTES]).into_owned();
    text.push_str("\n... [output truncated]");
    text
}

/// Strictly allowlisted CLI binaries that [`NativeCliRunner`] may execute.
///
/// Arbitrary shells (`sh`, `cmd`, `powershell`, `bash`) and path-qualified
/// executable strings (containing `/`, `\`, or `..`) are rejected by [`AllowedCliBinary::parse`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AllowedCliBinary {
    /// OpenAI Codex CLI (`codex`).
    Codex,
    /// Anthropic Claude CLI (`claude`).
    Claude,
    /// Google Gemini CLI (`gemini`).
    Gemini,
    /// Git CLI (`git`).
    Git,
    /// Rust Cargo CLI (`cargo`).
    Cargo,
}

impl AllowedCliBinary {
    /// Parses a bare allowlisted binary name.
    ///
    /// Rejects shells (`sh`, `cmd`, `powershell`, `bash`), paths containing
    /// `/` or `\`, parent-directory segments (`..`), NUL bytes, and any unknown binary.
    pub fn parse(raw: &str) -> Result<Self, CliRunnerError> {
        if raw.is_empty()
            || raw.contains('\0')
            || raw.contains('/')
            || raw.contains('\\')
            || raw.contains("..")
            || raw.chars().any(char::is_whitespace)
        {
            return Err(CliRunnerError::DisallowedBinary(raw.to_string()));
        }

        match raw {
            "codex" => Ok(Self::Codex),
            "claude" => Ok(Self::Claude),
            "gemini" => Ok(Self::Gemini),
            "git" => Ok(Self::Git),
            "cargo" => Ok(Self::Cargo),
            _ => Err(CliRunnerError::DisallowedBinary(raw.to_string())),
        }
    }

    /// Returns the canonical bare executable name for this binary.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Claude => "claude",
            Self::Gemini => "gemini",
            Self::Git => "git",
            Self::Cargo => "cargo",
        }
    }
}

impl FromStr for AllowedCliBinary {
    type Err = CliRunnerError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Self::parse(s)
    }
}

impl TryFrom<&str> for AllowedCliBinary {
    type Error = CliRunnerError;

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        Self::parse(value)
    }
}

impl std::fmt::Display for AllowedCliBinary {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Bounded, validated execution request for [`NativeCliRunner`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CliExecRequest {
    /// Owning tenant identifier (must be non-nil).
    pub tenant_id: TenantId,
    /// Allowlisted CLI binary to invoke.
    pub binary: AllowedCliBinary,
    /// Argument list passed directly to the binary without shell interpolation.
    pub args: Vec<String>,
    /// Working directory for process execution (must not contain `..` traversal).
    pub cwd: String,
    /// Execution timeout in milliseconds (`100..=30_000`).
    pub timeout_ms: u64,
}

impl CliExecRequest {
    /// Validates all fail-closed bounds and path/input invariants.
    pub fn validate(&self) -> Result<(), CliRunnerError> {
        if self.tenant_id.0.is_nil() {
            return Err(CliRunnerError::InvalidTenantId);
        }

        if self.args.len() > MAX_CLI_ARGS {
            return Err(CliRunnerError::TooManyArgs {
                count: self.args.len(),
                max: MAX_CLI_ARGS,
            });
        }

        for arg in &self.args {
            if arg.contains('\0') {
                return Err(CliRunnerError::NulByteInInput { field: "args" });
            }
            if is_disallowed_arg(self.binary, arg) {
                return Err(CliRunnerError::DisallowedArgument(arg.clone()));
            }
        }

        if self.cwd.is_empty() {
            return Err(CliRunnerError::InvalidCwd(
                "cwd must not be empty".to_string(),
            ));
        }

        if self.cwd.contains('\0') {
            return Err(CliRunnerError::NulByteInInput { field: "cwd" });
        }

        if has_parent_traversal(&self.cwd) {
            return Err(CliRunnerError::InvalidCwd(format!(
                "path traversal '..' is not allowed in cwd: {}",
                self.cwd
            )));
        }

        if !(MIN_TIMEOUT_MS..=MAX_TIMEOUT_MS).contains(&self.timeout_ms) {
            return Err(CliRunnerError::InvalidTimeout {
                timeout_ms: self.timeout_ms,
                min_ms: MIN_TIMEOUT_MS,
                max_ms: MAX_TIMEOUT_MS,
            });
        }

        Ok(())
    }
}

fn has_parent_traversal(path: &str) -> bool {
    if Path::new(path)
        .components()
        .any(|c| matches!(c, Component::ParentDir))
    {
        return true;
    }

    path.split(['/', '\\']).any(|segment| segment == "..")
}

/// Captured output from an executed CLI command.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CliExecOutput {
    /// Process exit code (`-1` when terminated without a numeric code).
    pub exit_code: i32,
    /// Whether the process exited with status zero.
    pub success: bool,
    /// Lossy UTF-8 decoded standard output.
    pub stdout: String,
    /// Lossy UTF-8 decoded standard error.
    pub stderr: String,
    /// Wall-clock execution duration in milliseconds.
    pub duration_ms: u64,
}

/// Errors returned by [`NativeCliRunner`] and [`AllowedCliBinary`].
#[derive(Debug, Error)]
pub enum CliRunnerError {
    /// Binary name is not on the strict allowlist or contains disallowed characters.
    #[error("disallowed CLI binary: {0}")]
    DisallowedBinary(String),
    /// Tenant ID is nil.
    #[error("tenant_id must not be nil")]
    InvalidTenantId,
    /// Argument count exceeds [`MAX_CLI_ARGS`].
    #[error("too many CLI arguments: {count} (max {max})")]
    TooManyArgs {
        /// Provided argument count.
        count: usize,
        /// Maximum allowed argument count.
        max: usize,
    },
    /// Argument contains a disallowed flag or execution override.
    #[error("disallowed CLI argument: {0}")]
    DisallowedArgument(String),
    /// NUL byte found in request input.
    #[error("NUL byte is not allowed in {field}")]
    NulByteInInput {
        /// Name of the offending field.
        field: &'static str,
    },
    /// Working directory failed validation or does not exist.
    #[error("invalid cwd: {0}")]
    InvalidCwd(String),
    /// Timeout falls outside `100..=30_000` ms.
    #[error("invalid timeout_ms {timeout_ms}: must be within {min_ms}..={max_ms}")]
    InvalidTimeout {
        /// Requested timeout in milliseconds.
        timeout_ms: u64,
        /// Minimum allowed timeout in milliseconds.
        min_ms: u64,
        /// Maximum allowed timeout in milliseconds.
        max_ms: u64,
    },
    /// Failed to spawn the child process.
    #[error("failed to spawn '{binary}': {source}")]
    SpawnFailed {
        /// Executable name.
        binary: String,
        /// Underlying I/O error.
        #[source]
        source: std::io::Error,
    },
    /// Failed while waiting for child output.
    #[error("failed while executing '{binary}': {source}")]
    IoFailed {
        /// Executable name.
        binary: String,
        /// Underlying I/O error.
        #[source]
        source: std::io::Error,
    },
    /// Process exceeded `timeout_ms` and was cancelled (`kill_on_drop(true)`).
    #[error("command '{binary}' timed out after {timeout_ms} ms")]
    TimedOut {
        /// Executable name.
        binary: String,
        /// Configured timeout in milliseconds.
        timeout_ms: u64,
    },
}

/// Async Tokio process runner for allowlisted local CLI binaries.
#[derive(Debug, Clone, Default)]
pub struct NativeCliRunner;

impl NativeCliRunner {
    /// Creates a new [`NativeCliRunner`].
    pub fn new() -> Self {
        Self
    }

    /// Validates `req` and executes the allowlisted CLI binary using `tokio::process::Command`
    /// with `kill_on_drop(true)` and `tokio::time::timeout`.
    pub async fn execute(&self, req: CliExecRequest) -> Result<CliExecOutput, CliRunnerError> {
        req.validate()?;

        let cwd_path = Path::new(&req.cwd);
        if !cwd_path.is_dir() {
            return Err(CliRunnerError::InvalidCwd(format!(
                "cwd is not an existing directory: {}",
                req.cwd
            )));
        }

        let binary_name = req.binary.as_str();
        let mut cmd = Command::new(binary_name);
        cmd.args(&req.args)
            .current_dir(cwd_path)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env_remove("GIT_SSH_COMMAND")
            .env_remove("GIT_EXEC_PATH")
            .env_remove("GIT_DIR")
            .env_remove("GIT_WORK_TREE")
            .env_remove("RUSTC_WRAPPER")
            .env_remove("LD_PRELOAD")
            .env_remove("DYLD_INSERT_LIBRARIES")
            // Who the agent is to VMIO, should it control the desktop: its
            // claims and devices end with it, and the kill switch reaches it.
            .env(
                "VMIO_AGENT",
                format!("star/{}/{binary_name}-{}", req.tenant_id.0, uuid::Uuid::new_v4().simple()),
            )
            .env("VMIO_AGENT_CLEANUP", "1")
            .kill_on_drop(true);

        let started = Instant::now();
        let child = cmd.spawn().map_err(|source| CliRunnerError::SpawnFailed {
            binary: binary_name.to_string(),
            source,
        })?;

        let timeout_dur = Duration::from_millis(req.timeout_ms);
        let output = match tokio::time::timeout(timeout_dur, child.wait_with_output()).await {
            Ok(Ok(out)) => out,
            Ok(Err(source)) => {
                return Err(CliRunnerError::IoFailed {
                    binary: binary_name.to_string(),
                    source,
                });
            }
            Err(_) => {
                return Err(CliRunnerError::TimedOut {
                    binary: binary_name.to_string(),
                    timeout_ms: req.timeout_ms,
                });
            }
        };

        let duration_ms = started.elapsed().as_millis() as u64;
        Ok(CliExecOutput {
            exit_code: output.status.code().unwrap_or(-1),
            success: output.status.success(),
            stdout: decode_bounded_output(&output.stdout),
            stderr: decode_bounded_output(&output.stderr),
            duration_ms,
        })
    }
}

/// Host local sandbox and tooling availability discovered without failing on missing tools.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HostSandboxCapabilities {
    /// Whether `git` is available on `PATH`.
    pub git_available: bool,
    /// Whether `docker` is available on `PATH`.
    pub docker_available: bool,
    /// Whether `multipass` is available on `PATH`.
    pub multipass_available: bool,
    /// Whether `wsl` is available on `PATH`.
    pub wsl_available: bool,
    /// Whether `WindowsSandbox.exe` is available (Windows only).
    pub windows_sandbox_available: bool,
}

/// Probes local host availability of `git`, `docker`, `multipass`, `wsl`, and `WindowsSandbox.exe`
/// without failing when any tool is absent.
pub fn probe_host_sandbox_capabilities() -> HostSandboxCapabilities {
    let path_env = std::env::var_os("PATH");
    let path_dirs: Vec<PathBuf> = path_env
        .as_deref()
        .map(|p| std::env::split_paths(p).collect())
        .unwrap_or_default();

    HostSandboxCapabilities {
        git_available: has_executable_in_dirs(&path_dirs, "git"),
        docker_available: has_executable_in_dirs(&path_dirs, "docker"),
        multipass_available: has_executable_in_dirs(&path_dirs, "multipass"),
        wsl_available: has_executable_in_dirs(&path_dirs, "wsl"),
        windows_sandbox_available: probe_windows_sandbox(&path_dirs),
    }
}

fn has_executable_in_dirs(dirs: &[PathBuf], name: &str) -> bool {
    dirs.iter().any(|dir| {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return true;
        }
        if cfg!(windows) {
            let exe_candidate = dir.join(format!("{name}.exe"));
            if exe_candidate.is_file() {
                return true;
            }
        }
        false
    })
}

fn probe_windows_sandbox(path_dirs: &[PathBuf]) -> bool {
    if !cfg!(windows) {
        return false;
    }

    if path_dirs
        .iter()
        .any(|dir| dir.join("WindowsSandbox.exe").is_file())
    {
        return true;
    }

    let system_root = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    system_root
        .join("System32")
        .join("WindowsSandbox.exe")
        .is_file()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_cwd() -> String {
        std::env::current_dir()
            .expect("current_dir")
            .to_string_lossy()
            .into_owned()
    }

    #[test]
    fn allowed_cli_binary_rejects_shells_and_paths() {
        for allowed in ["codex", "claude", "gemini", "git", "cargo"] {
            assert!(
                AllowedCliBinary::parse(allowed).is_ok(),
                "expected '{allowed}' to be allowed"
            );
        }

        for rejected in [
            "",
            "sh",
            "bash",
            "cmd",
            "cmd.exe",
            "powershell",
            "pwsh",
            "/bin/sh",
            "/usr/bin/git",
            "..\\git",
            "../git",
            "git\0",
            "git --version",
        ] {
            let res = AllowedCliBinary::parse(rejected);
            assert!(
                matches!(res, Err(CliRunnerError::DisallowedBinary(_))),
                "expected '{rejected}' to be rejected, got {res:?}"
            );
        }
    }

    #[tokio::test]
    async fn native_cli_runner_executes_git_version() {
        let runner = NativeCliRunner::new();
        let req = CliExecRequest {
            tenant_id: TenantId::new(),
            binary: AllowedCliBinary::Git,
            args: vec!["--version".to_string()],
            cwd: test_cwd(),
            timeout_ms: 5_000,
        };

        let out = runner.execute(req).await.expect("git --version should run");
        assert!(out.success, "git --version should exit 0: {out:?}");
        assert_eq!(out.exit_code, 0);
        assert!(
            out.stdout.to_lowercase().contains("git version"),
            "unexpected stdout: {}",
            out.stdout
        );
    }

    #[tokio::test]
    async fn native_cli_runner_rejects_path_traversal_cwd() {
        let runner = NativeCliRunner::new();
        for bad_cwd in ["../escape", "sub/../../escape", r"C:\work\..\secret", ".."] {
            let req = CliExecRequest {
                tenant_id: TenantId::new(),
                binary: AllowedCliBinary::Git,
                args: vec!["--version".to_string()],
                cwd: bad_cwd.to_string(),
                timeout_ms: 1_000,
            };

            let res = runner.execute(req).await;
            assert!(
                matches!(res, Err(CliRunnerError::InvalidCwd(_))),
                "expected InvalidCwd for '{bad_cwd}', got {res:?}"
            );
        }
    }

    #[tokio::test]
    async fn native_cli_runner_rejects_excessive_args_and_invalid_timeout() {
        let runner = NativeCliRunner::new();

        let too_many_args = CliExecRequest {
            tenant_id: TenantId::new(),
            binary: AllowedCliBinary::Git,
            args: vec!["--help".to_string(); MAX_CLI_ARGS + 1],
            cwd: test_cwd(),
            timeout_ms: 1_000,
        };
        assert!(matches!(
            runner.execute(too_many_args).await,
            Err(CliRunnerError::TooManyArgs { count: 33, max: 32 })
        ));

        for bad_timeout in [0, 99, 30_001, 120_000] {
            let req = CliExecRequest {
                tenant_id: TenantId::new(),
                binary: AllowedCliBinary::Git,
                args: vec!["--version".to_string()],
                cwd: test_cwd(),
                timeout_ms: bad_timeout,
            };
            assert!(
                matches!(
                    runner.execute(req).await,
                    Err(CliRunnerError::InvalidTimeout { .. })
                ),
                "expected InvalidTimeout for timeout_ms={bad_timeout}"
            );
        }

        let nul_arg = CliExecRequest {
            tenant_id: TenantId::new(),
            binary: AllowedCliBinary::Git,
            args: vec!["bad\0arg".to_string()],
            cwd: test_cwd(),
            timeout_ms: 1_000,
        };
        assert!(matches!(
            runner.execute(nul_arg).await,
            Err(CliRunnerError::NulByteInInput { field: "args" })
        ));
    }

    #[test]
    fn cli_runner_rejects_dangerous_flag_and_config_override_args() {
        let git_override = CliExecRequest {
            tenant_id: TenantId::new(),
            binary: AllowedCliBinary::Git,
            args: vec!["-c".to_string(), "core.sshCommand=calc.exe".to_string()],
            cwd: ".".to_string(),
            timeout_ms: 1_000,
        };
        assert!(matches!(
            git_override.validate(),
            Err(CliRunnerError::DisallowedArgument(_))
        ));

        let codex_bypass = CliExecRequest {
            tenant_id: TenantId::new(),
            binary: AllowedCliBinary::Codex,
            args: vec!["--dangerously-bypass-approvals-and-sandbox".to_string()],
            cwd: ".".to_string(),
            timeout_ms: 1_000,
        };
        assert!(matches!(
            codex_bypass.validate(),
            Err(CliRunnerError::DisallowedArgument(_))
        ));
    }

    #[test]
    fn probe_host_sandbox_capabilities_smoke() {
        let caps = probe_host_sandbox_capabilities();
        // Smoke check: probing never panics or fails even if optional tools are absent;
        // on this dev machine git is expected on PATH.
        assert!(caps.git_available, "expected git to be available on PATH");
    }
}
