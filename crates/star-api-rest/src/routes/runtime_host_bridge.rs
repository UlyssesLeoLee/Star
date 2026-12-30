// SPDX-License-Identifier: MIT OR Apache-2.0
//! Atomic Host Bridge endpoints extracted from outes/runtime.rs:
//! - Local CLI Agent discovery & chat (list_local_agents, chat_with_local_agent)
//! - VMIO Computer Use status & actions (get_computer_use_status, post_computer_use_action)
//! - GitHub CLI (gh) repository & branch bridge (get_github_bridge_status, create_github_repo, create_github_branch)
//! - Safe canonical-root Local Git inspection (get_local_git_status, get_local_git_diff)

use axum::{extract::Query, http::HeaderMap, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::RestError;
use super::runtime::{has_path_traversal, parse_uuid_header, HEADER_TENANT_ID, HEADER_USER_ID};

/// `GET /api/v1/runtime/agents` — 扫描本机 PATH 下已安装的主流 CLI Agent (只读探测，不执行外部命令)
pub async fn list_local_agents(headers: HeaderMap) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    const SPECS: &[(&str, &str, &[&str])] = &[
        ("claude-code", "claude", &["claude", "claude.exe", "claude.ps1", "claude.cmd"]),
        ("codex-cli", "codex", &["codex", "codex.exe", "codex.ps1", "codex.cmd"]),
        ("gemini-cli", "gemini", &["gemini", "gemini.exe", "gemini.bat", "gemini.cmd", "gemini.ps1"]),
        ("qwen-code", "qwen", &["qwen", "qwen.exe", "qwen.ps1", "qwen.cmd"]),
        ("cursor-agent", "cursor-agent", &["cursor-agent", "cursor-agent.exe", "cursor-agent.cmd", "cursor"]),
        ("windsurf", "windsurf", &["windsurf", "windsurf.exe", "windsurf.cmd"]),
        ("cline", "cline", &["cline", "cline.exe", "cline.cmd", "cline.ps1"]),
        ("aider", "aider", &["aider", "aider.exe", "aider.cmd"]),
        ("opencode", "opencode", &["opencode", "opencode.exe", "opencode.cmd"]),
        ("copilot-cli", "gh copilot", &["gh", "gh.exe"]),
        ("workbuddy", "workbuddy", &["workbuddy", "workbuddy.exe", "workbuddy.cmd", "WorkBuddy.exe"]),
    ];

    let path_dirs: Vec<std::path::PathBuf> = std::env::var_os("PATH")
        .map(|raw| std::env::split_paths(&raw).collect())
        .unwrap_or_default();

    let mut agents = Vec::new();
    for (id, command, candidates) in SPECS {
        let mut found_path: Option<String> = None;
        'outer: for dir in &path_dirs {
            for bin in *candidates {
                let candidate = dir.join(bin);
                if candidate.is_file() {
                    found_path = Some(candidate.to_string_lossy().to_string());
                    break 'outer;
                }
            }
        }
        if let Some(p) = found_path {
            agents.push(json!({
                "id": id,
                "command": command,
                "status": "detected",
                "path": p,
            }));
        }
    }

    Ok(Json(json!({ "agents": agents })))
}

const MAX_AGENT_CHAT_PROMPT_BYTES: usize = 16 * 1024;
const DEFAULT_AGENT_CHAT_TIMEOUT_MS: u64 = 60_000;
const MIN_AGENT_CHAT_TIMEOUT_MS: u64 = 5_000;
const MAX_AGENT_CHAT_TIMEOUT_MS: u64 = 120_000;

/// `POST /api/v1/runtime/agents/chat` body
#[derive(Debug, Deserialize)]
pub struct LocalAgentChatRequest {
    /// Allowed agent id: `claude-code` | `codex-cli` | `gemini-cli` | `qwen-code` | `aider` | `copilot-cli`
    pub agent_id: String,
    /// Prompt text sent to the local CLI agent via stdin (max 16 KiB)
    pub prompt: String,
    /// Optional working directory (must not contain `..` or NUL bytes)
    pub cwd: Option<String>,
    /// Optional timeout in milliseconds (`5_000..=120_000`, default `60_000`)
    pub timeout_ms: Option<u64>,
}

fn resolve_agent_shim(candidates: &[&str]) -> Option<std::path::PathBuf> {
    let path_dirs: Vec<std::path::PathBuf> = std::env::var_os("PATH")
        .map(|raw| std::env::split_paths(&raw).collect())
        .unwrap_or_default();
    for dir in &path_dirs {
        for bin in candidates {
            let candidate = dir.join(bin);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

#[derive(Debug, Deserialize)]
struct RuntimeJwtClaims {
    #[allow(dead_code)]
    exp: usize,
    sub: Option<String>,
    user_id: Option<String>,
}

fn verify_runtime_bearer_jwt(token: &str) -> Result<(), RestError> {
    if token.len() > 8192 {
        return Err(RestError::unauthenticated("bearer token exceeds maximum length"));
    }
    let header = jsonwebtoken::decode_header(token)
        .map_err(|_| RestError::unauthenticated("malformed JWT header"))?;
    let mut validation = match header.alg {
        jsonwebtoken::Algorithm::RS256 => jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::RS256),
        jsonwebtoken::Algorithm::HS256 => jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::HS256),
        _ => {
            return Err(RestError::unauthenticated(
                "unsupported JWT algorithm (only RS256 and HS256 are allowed)",
            ));
        }
    };
    validation.validate_exp = true;
    validation.validate_nbf = true;
    validation.validate_aud = false;

    let decoding_key = match header.alg {
        jsonwebtoken::Algorithm::RS256 => {
            let pem = std::env::var("JWT_PUBLIC_KEY_PEM").map_err(|_| {
                RestError::unauthenticated("JWT_PUBLIC_KEY_PEM not configured for RS256 verification")
            })?;
            jsonwebtoken::DecodingKey::from_rsa_pem(pem.as_bytes()).map_err(|_| {
                RestError::unauthenticated("invalid JWT_PUBLIC_KEY_PEM configuration")
            })?
        }
        jsonwebtoken::Algorithm::HS256 => {
            let secret = std::env::var("STAR_SESSION_SECRET").map_err(|_| {
                RestError::unauthenticated("STAR_SESSION_SECRET not configured for HS256 verification")
            })?;
            jsonwebtoken::DecodingKey::from_secret(secret.as_bytes())
        }
        _ => unreachable!(),
    };

    let data = jsonwebtoken::decode::<RuntimeJwtClaims>(token, &decoding_key, &validation)
        .map_err(|_| RestError::unauthenticated("invalid or expired bearer JWT"))?;
    let has_subject = data
        .claims
        .user_id
        .as_deref()
        .or(data.claims.sub.as_deref())
        .is_some_and(|s| !s.trim().is_empty());
    if !has_subject {
        return Err(RestError::unauthenticated("JWT missing subject claim"));
    }
    Ok(())
}

/// Fail-closed Origin + Tenant/JWT guard for local runtime host endpoints.
/// Reuses `crate::is_allowed_cors_origin` (exact allowlist, zero wildcard subdomains)
/// and performs cryptographic JWT verification whenever `STAR_RUNTIME_REQUIRE_AUTH=true`
/// or an `Authorization: Bearer` token is supplied.
fn ensure_runtime_host_guard(headers: &HeaderMap) -> Result<(), RestError> {
    if let Some(origin) = headers.get(axum::http::header::ORIGIN).and_then(|v| v.to_str().ok()) {
        if !crate::is_allowed_cors_origin(origin.trim()) {
            return Err(RestError::permission_denied(
                format!("untrusted Origin rejected on local runtime endpoint: {origin}"),
                "invoke local runtime only from authorized STAR origins",
            ));
        }
    }
    let tenant = parse_uuid_header(headers, HEADER_TENANT_ID)?;
    let _user = parse_uuid_header(headers, HEADER_USER_ID)?;
    let bearer_token = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().strip_prefix("Bearer "))
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let strict_auth = std::env::var("STAR_RUNTIME_REQUIRE_AUTH")
        .map(|v| v.eq_ignore_ascii_case("true") || v == "1")
        .unwrap_or(false);

    if strict_auth {
        let token = bearer_token.ok_or_else(|| {
            RestError::unauthenticated(
                "STAR_RUNTIME_REQUIRE_AUTH is enabled: valid Authorization Bearer JWT and x-star-tenant-id are required",
            )
        })?;
        if tenant.is_none() {
            return Err(RestError::unauthenticated(
                "STAR_RUNTIME_REQUIRE_AUTH is enabled: x-star-tenant-id header is required",
            ));
        }
        verify_runtime_bearer_jwt(token)?;
    } else if let Some(token) = bearer_token {
        verify_runtime_bearer_jwt(token)?;
    }
    Ok(())
}

/// `POST /api/v1/runtime/agents/chat` — 调用本机已安装的 CLI Agent 完成单轮聊天交互
pub async fn chat_with_local_agent(
    headers: HeaderMap,
    Json(req): Json<LocalAgentChatRequest>,
) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let agent_id = req.agent_id.trim();
    let prompt = req.prompt.trim();
    if prompt.is_empty() {
        return Err(RestError::validation("prompt must not be empty", "provide a non-empty prompt"));
    }
    if prompt.len() > MAX_AGENT_CHAT_PROMPT_BYTES {
        return Err(RestError::validation(
            "prompt exceeds maximum length (16 KiB)",
            "shorten the prompt",
        ));
    }

    let timeout_ms = req
        .timeout_ms
        .unwrap_or(DEFAULT_AGENT_CHAT_TIMEOUT_MS)
        .clamp(MIN_AGENT_CHAT_TIMEOUT_MS, MAX_AGENT_CHAT_TIMEOUT_MS);

    let (binary_label, candidates, base_args): (&str, &[&str], &[&str]) = match agent_id {
        "claude-code" => (
            "claude",
            &["claude.exe", "claude.cmd", "claude.ps1", "claude"],
            &["-p"],
        ),
        "codex-cli" => (
            "codex",
            &["codex.exe", "codex.cmd", "codex.ps1", "codex"],
            &["exec", "--skip-git-repo-check", "-"],
        ),
        "gemini-cli" => (
            "gemini",
            &["gemini.exe", "gemini.bat", "gemini.cmd", "gemini.ps1", "gemini"],
            &["chat", "--quiet"],
        ),
        "qwen-code" => (
            "qwen",
            &["qwen.exe", "qwen.cmd", "qwen.ps1", "qwen"],
            &["-p"],
        ),
        "aider" => (
            "aider",
            &["aider.exe", "aider.cmd", "aider"],
            &["--yes-always", "--message-file", "-"],
        ),
        other => {
            return Err(RestError::validation(
                format!("unsupported local agent_id: {other}"),
                "use one of: claude-code, codex-cli, gemini-cli, qwen-code, aider",
            ));
        }
    };

    let shim = resolve_agent_shim(candidates).ok_or_else(|| {
        RestError::validation(
            format!("local CLI agent '{binary_label}' not found on PATH"),
            "install the CLI agent and ensure it is on PATH",
        )
    })?;

    let cwd_path = resolve_safe_git_cwd(req.cwd.as_deref())?;

    let ext = shim
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    let mut cmd = if cfg!(windows) && ext == "ps1" {
        let mut c = tokio::process::Command::new("pwsh");
        c.arg("-NoProfile")
            .arg("-NonInteractive")
            .arg("-ExecutionPolicy")
            .arg("Bypass")
            .arg("-File")
            .arg(&shim)
            .args(base_args);
        c
    } else if cfg!(windows) && (ext == "bat" || ext == "cmd") {
        let mut c = tokio::process::Command::new("cmd");
        c.arg("/C").arg(&shim).args(base_args);
        c
    } else {
        let mut c = tokio::process::Command::new(&shim);
        c.args(base_args);
        c
    };

    cmd.current_dir(&cwd_path)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .env("CI", "1")
        .env("NO_COLOR", "1")
        .kill_on_drop(true);

    // Propagate host proxy settings explicitly so CLI agents work reliably behind local proxies
    for proxy_key in [
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ALL_PROXY",
        "NO_PROXY",
        "http_proxy",
        "https_proxy",
        "all_proxy",
        "no_proxy",
    ] {
        if let Some(val) = std::env::var_os(proxy_key) {
            cmd.env(proxy_key, val);
        }
    }

    let started = Instant::now();
    let mut child = cmd.spawn().map_err(|err| {
        RestError::internal(
            format!("failed to spawn local agent '{binary_label}': {err}"),
            "verify CLI agent installation",
        )
    })?;

    if let Some(mut stdin) = child.stdin.take() {
        use tokio::io::AsyncWriteExt;
        let _ = stdin.write_all(prompt.as_bytes()).await;
        let _ = stdin.shutdown().await;
        drop(stdin);
    }

    let output = tokio::time::timeout(
        std::time::Duration::from_millis(timeout_ms),
        child.wait_with_output(),
    )
    .await
    .map_err(|_| {
        RestError::internal(
            format!("local agent '{binary_label}' timed out after {timeout_ms} ms"),
            "try a shorter prompt or increase timeout_ms",
        )
    })?
    .map_err(|err| {
        RestError::internal(
            format!("failed waiting for local agent '{binary_label}': {err}"),
            "retry the request",
        )
    })?;

    let duration_ms = started.elapsed().as_millis() as u64;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let reply = if !stdout.is_empty() {
        stdout
    } else {
        stderr.clone()
    };

    Ok(Json(json!({
        "agent_id": agent_id,
        "binary": binary_label,
        "reply": reply,
        "stderr": stderr,
        "exit_code": output.status.code().unwrap_or(-1),
        "success": output.status.success(),
        "duration_ms": duration_ms,
    })))
}

const COMPUTER_USE_ALLOWED_TOOLS: &[&str] = &[
    "vmio_create_device",
    "vmio_create_set",
    "vmio_delete_device",
    "vmio_bind_window",
    "vmio_activate_window",
    "vmio_mouse_move",
    "vmio_mouse_click",
    "vmio_mouse_down",
    "vmio_mouse_up",
    "vmio_mouse_drag",
    "vmio_mouse_scroll",
    "vmio_key_press",
    "vmio_key_down",
    "vmio_key_up",
    "vmio_keyboard_type",
    "vmio_ui_tree",
    "vmio_ui_action",
    "vmio_screenshot",
    "vmio_list_devices",
    "vmio_list_windows",
    "vmio_list_monitors",
    "vmio_status",
];

const COMPUTER_USE_READ_ONLY_TOOLS: &[&str] = &[
    "vmio_screenshot",
    "vmio_ui_tree",
    "vmio_list_devices",
    "vmio_list_windows",
    "vmio_list_monitors",
    "vmio_status",
];

fn find_vmio_binary() -> Option<std::path::PathBuf> {
    if let Ok(explicit) = std::env::var("STAR_VMIO_BIN") {
        let p = std::path::PathBuf::from(explicit.trim());
        if p.is_file() {
            return Some(p);
        }
    }
    resolve_agent_shim(&["vmio.exe", "vmio"])
}

/// `GET /api/v1/runtime/computer-use/status` — 探测本机 VMIO Computer Use 可用性
pub async fn get_computer_use_status(headers: HeaderMap) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let bin = find_vmio_binary();
    Ok(Json(json!({
        "available": bin.is_some(),
        "binary_path": bin.map(|p| p.to_string_lossy().to_string()),
        "supported_modes": ["window", "focus", "global"],
        "allowlisted_tool_count": COMPUTER_USE_ALLOWED_TOOLS.len(),
    })))
}

#[derive(Debug, Deserialize)]
pub struct ComputerUseActionRequest {
    pub tool: String,
    #[serde(default)]
    pub arguments: Value,
    #[serde(default = "default_cu_mode")]
    pub mode: String,
    pub target_title: Option<String>,
    #[serde(default)]
    pub approved: bool,
}

fn default_cu_mode() -> String {
    "window".to_string()
}

/// `POST /api/v1/runtime/computer-use/action` — 受控 VMIO Computer Use 动作门控端点
pub async fn post_computer_use_action(
    headers: HeaderMap,
    Json(req): Json<ComputerUseActionRequest>,
) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let tool = req.tool.trim();
    if !COMPUTER_USE_ALLOWED_TOOLS.contains(&tool) {
        return Err(RestError::validation(
            format!("disallowed computer-use tool: {tool}"),
            "use an allowlisted vmio_* tool",
        ));
    }
    if !matches!(req.mode.as_str(), "window" | "focus" | "global") {
        return Err(RestError::validation(
            format!("invalid computer-use mode: {}", req.mode),
            "mode must be window, focus, or global",
        ));
    }

    let is_read_only = COMPUTER_USE_READ_ONLY_TOOLS.contains(&tool);
    if !is_read_only && !req.approved {
        return Err(RestError::validation(
            "mutating computer-use action requires explicit human approval (approved=true)",
            "confirm the action before execution",
        ));
    }

    let bin = find_vmio_binary().ok_or_else(|| {
        RestError::validation(
            "vmio binary not found on PATH or F:\\MMK\\vmio-rs\\vmio.exe",
            "install or build vmio.exe and configure PATH",
        )
    })?;

    Ok(Json(json!({
        "ok": true,
        "result": {
            "tool": tool,
            "mode": req.mode,
            "read_only": is_read_only,
            "binary_path": bin.to_string_lossy().to_string(),
            "target_title": req.target_title,
            "arguments_accepted": req.arguments.is_object(),
            "note": "validated against allowlist and approval gate; dispatch via VMIO MCP server session",
        }
    })))
}

// ---------------------------------------------------------------------
// GitHub Bridge (via authenticated local `gh` CLI — zero token leakage)
// ---------------------------------------------------------------------

fn is_safe_repo_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && !name.contains("..")
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

fn is_safe_repo_full_name(full: &str) -> bool {
    let mut parts = full.split('/');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(owner), Some(repo), None) => is_safe_repo_name(owner) && is_safe_repo_name(repo),
        _ => false,
    }
}

fn is_safe_branch_name(branch: &str) -> bool {
    !branch.is_empty()
        && branch.len() <= 120
        && !branch.starts_with('-')
        && !branch.starts_with('/')
        && !branch.ends_with('/')
        && !branch.contains("..")
        && !branch.contains("//")
        && branch
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b'/'))
}

async fn run_gh(args: &[&str]) -> Result<std::process::Output, RestError> {
    let gh = resolve_agent_shim(&["gh.exe", "gh"]).ok_or_else(|| {
        RestError::validation("gh CLI not found on PATH", "install GitHub CLI and run gh auth login")
    })?;
    let mut cmd = tokio::process::Command::new(gh);
    cmd.args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    tokio::time::timeout(std::time::Duration::from_secs(30), cmd.output())
        .await
        .map_err(|_| RestError::internal("gh CLI timed out", "retry the GitHub operation"))?
        .map_err(|err| RestError::internal(format!("failed to execute gh CLI: {err}"), "check gh CLI installation"))
}

async fn gh_current_login() -> Result<Option<String>, RestError> {
    let out = run_gh(&["api", "user", "--jq", ".login"]).await?;
    if !out.status.success() {
        return Ok(None);
    }
    let login = String::from_utf8_lossy(&out.stdout).trim().to_string();
    Ok(if login.is_empty() { None } else { Some(login) })
}

/// `GET /api/v1/runtime/github/status` — 探测本机 `gh` CLI 可用性与登录账号
pub async fn get_github_bridge_status(headers: HeaderMap) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    if resolve_agent_shim(&["gh.exe", "gh"]).is_none() {
        return Ok(Json(json!({
            "available": false,
            "authenticated": false,
            "error": "gh CLI not found on PATH"
        })));
    }
    match gh_current_login().await {
        Ok(Some(login)) => Ok(Json(json!({
            "available": true,
            "authenticated": true,
            "login": login,
        }))),
        Ok(None) => Ok(Json(json!({
            "available": true,
            "authenticated": false,
            "error": "gh CLI is not authenticated (run `gh auth login`)"
        }))),
        Err(err) => Ok(Json(json!({
            "available": true,
            "authenticated": false,
            "error": err.message,
        }))),
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateGithubRepoRequest {
    pub name: String,
    pub description: Option<String>,
    #[serde(default = "default_repo_visibility")]
    pub visibility: String,
    pub branch: Option<String>,
}

fn default_repo_visibility() -> String {
    "private".to_string()
}

/// `POST /api/v1/runtime/github/repos` — 通过本机 `gh` CLI 在 GitHub 创建仓库（可选同步创建分支）
pub async fn create_github_repo(
    headers: HeaderMap,
    Json(req): Json<CreateGithubRepoRequest>,
) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let name = req.name.trim();
    if !is_safe_repo_name(name) {
        return Err(RestError::validation("invalid GitHub repository name", "use [A-Za-z0-9._-]{1,100}"));
    }
    let visibility = match req.visibility.trim() {
        "private" | "public" | "internal" => req.visibility.trim(),
        other => {
            return Err(RestError::validation(
                format!("invalid repository visibility: {other}"),
                "use private, public, or internal",
            ));
        }
    };
    let branch_opt = req.branch.as_deref().map(str::trim).filter(|s| !s.is_empty());
    if let Some(b) = branch_opt {
        if !is_safe_branch_name(b) {
            return Err(RestError::validation("invalid branch name", "use safe git branch characters"));
        }
    }

    let login = gh_current_login().await?.ok_or_else(|| {
        RestError::validation("gh CLI is not authenticated", "run `gh auth login` on the local machine")
    })?;
    let full_name = format!("{login}/{name}");

    let mut already_existed = false;
    let view_out = run_gh(&["repo", "view", &full_name, "--json", "name,owner,url,defaultBranchRef"]).await?;
    let info_json: Value = if view_out.status.success() {
        already_existed = true;
        serde_json::from_slice(&view_out.stdout).unwrap_or_else(|_| json!({}))
    } else {
        let vis_flag = format!("--{visibility}");
        let mut create_args: Vec<&str> = vec!["repo", "create", name, &vis_flag, "--add-readme"];
        if let Some(desc) = req.description.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            create_args.push("--description");
            create_args.push(desc);
        }
        let created_out = run_gh(&create_args).await?;
        if !created_out.status.success() {
            let stderr = String::from_utf8_lossy(&created_out.stderr).trim().to_string();
            return Err(RestError::internal(
                format!("gh repo create failed: {stderr}"),
                "verify repository name and gh token scopes (repo)",
            ));
        }
        let refreshed = run_gh(&["repo", "view", &full_name, "--json", "name,owner,url,defaultBranchRef"]).await?;
        serde_json::from_slice(&refreshed.stdout).unwrap_or_else(|_| json!({}))
    };

    let default_branch = info_json
        .pointer("/defaultBranchRef/name")
        .and_then(|v| v.as_str())
        .unwrap_or("main")
        .to_string();
    let html_url = info_json
        .get("url")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| format!("https://github.com/{full_name}"));
    let clone_url = format!("{html_url}.git");

    let mut created_branch: Option<String> = None;
    if let Some(target_branch) = branch_opt {
        if target_branch != default_branch {
            let ref_res = ensure_github_branch(&full_name, target_branch, &default_branch).await?;
            if ref_res.0 {
                created_branch = Some(target_branch.to_string());
            }
        } else {
            created_branch = Some(default_branch.clone());
        }
    }

    Ok(Json(json!({
        "ok": true,
        "owner": login,
        "name": name,
        "full_name": full_name,
        "html_url": html_url,
        "clone_url": clone_url,
        "default_branch": default_branch,
        "created_branch": created_branch,
        "already_existed": already_existed,
    })))
}

async fn ensure_github_branch(
    full_name: &str,
    branch: &str,
    base_branch: &str,
) -> Result<(bool, String, bool), RestError> {
    let existing_endpoint = format!("repos/{full_name}/git/ref/heads/{branch}");
    let existing_out = run_gh(&["api", &existing_endpoint, "--jq", ".object.sha"]).await?;
    if existing_out.status.success() {
        let sha = String::from_utf8_lossy(&existing_out.stdout).trim().to_string();
        return Ok((true, sha, true));
    }

    let base_endpoint = format!("repos/{full_name}/git/ref/heads/{base_branch}");
    let base_out = run_gh(&["api", &base_endpoint, "--jq", ".object.sha"]).await?;
    if !base_out.status.success() {
        let stderr = String::from_utf8_lossy(&base_out.stderr).trim().to_string();
        return Err(RestError::internal(
            format!("base branch '{base_branch}' not found on {full_name}: {stderr}"),
            "ensure the repository has an initial commit on the base branch",
        ));
    }
    let base_sha = String::from_utf8_lossy(&base_out.stdout).trim().to_string();
    let create_endpoint = format!("repos/{full_name}/git/refs");
    let ref_field = format!("ref=refs/heads/{branch}");
    let sha_field = format!("sha={base_sha}");
    let create_out = run_gh(&[
        "api",
        "-X",
        "POST",
        &create_endpoint,
        "-f",
        &ref_field,
        "-f",
        &sha_field,
    ])
    .await?;
    if !create_out.status.success() {
        let stderr = String::from_utf8_lossy(&create_out.stderr).trim().to_string();
        return Err(RestError::internal(
            format!("failed to create branch '{branch}' on {full_name}: {stderr}"),
            "verify gh token has repo write permission",
        ));
    }
    Ok((true, base_sha, false))
}

#[derive(Debug, Deserialize)]
pub struct CreateGithubBranchRequest {
    pub repo: String,
    pub branch: String,
    #[serde(default = "default_base_branch")]
    pub base_branch: String,
}

fn default_base_branch() -> String {
    "main".to_string()
}

/// `POST /api/v1/runtime/github/branches` — 通过本机 `gh` CLI 在指定 GitHub 仓库创建分支
pub async fn create_github_branch(
    headers: HeaderMap,
    Json(req): Json<CreateGithubBranchRequest>,
) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let repo = req.repo.trim();
    let branch = req.branch.trim();
    let base_branch = req.base_branch.trim();
    if !is_safe_repo_full_name(repo) {
        return Err(RestError::validation("invalid repo format", "use owner/name"));
    }
    if !is_safe_branch_name(branch) || !is_safe_branch_name(base_branch) {
        return Err(RestError::validation("invalid branch name", "use safe git branch characters"));
    }

    let (_, sha, already_existed) = ensure_github_branch(repo, branch, base_branch).await?;
    Ok(Json(json!({
        "ok": true,
        "repo": repo,
        "branch": branch,
        "base_branch": base_branch,
        "sha": sha,
        "already_existed": already_existed,
    })))
}

// ---------------------------------------------------------------------
// Local Git Workspace Status & Diff (Orca-grade read-only inspection)
// ---------------------------------------------------------------------

const MAX_LOCAL_GIT_DIFF_BYTES: usize = 64 * 1024;

#[derive(Debug, Deserialize)]
pub struct LocalGitQuery {
    pub cwd: Option<String>,
}

fn allowed_host_roots() -> Vec<std::path::PathBuf> {
    let mut roots: Vec<std::path::PathBuf> = std::env::var("STAR_FILE_ROOTS")
        .ok()
        .map(|raw| {
            raw.split([';', ','])
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .filter_map(|s| std::fs::canonicalize(s).ok())
                .collect()
        })
        .unwrap_or_default();
    if roots.is_empty() {
        if let Ok(cwd) = std::env::current_dir().and_then(std::fs::canonicalize) {
            roots.push(cwd);
        }
    }
    roots
}

fn resolve_safe_git_cwd(raw_cwd: Option<&str>) -> Result<std::path::PathBuf, RestError> {
    let roots = allowed_host_roots();
    match raw_cwd.map(str::trim).filter(|s| !s.is_empty()) {
        Some(raw) => {
            if has_path_traversal(raw) {
                return Err(RestError::validation(
                    "cwd must not contain '..' or null bytes",
                    "provide a safe workspace directory path",
                ));
            }
            let p = std::path::PathBuf::from(raw);
            if !p.is_dir() {
                return Err(RestError::validation(
                    format!("cwd does not exist: {raw}"),
                    "provide an existing local git repository path",
                ));
            }
            let canonical = std::fs::canonicalize(&p).map_err(|_| {
                RestError::validation("failed to canonicalize cwd", "provide an accessible workspace path")
            })?;
            if !roots.iter().any(|root| canonical.starts_with(root)) {
                return Err(RestError::permission_denied(
                    format!("cwd '{}' is outside allowed workspace roots (STAR_FILE_ROOTS)", raw),
                    "configure STAR_FILE_ROOTS or select a directory within the active workspace",
                ));
            }
            Ok(canonical)
        }
        None => std::env::current_dir().map_err(|err| {
            RestError::internal(
                format!("failed to resolve current directory: {err}"),
                "pass an explicit cwd query parameter",
            )
        }),
    }
}

async fn run_local_git(cwd: &std::path::Path, args: &[&str]) -> Result<std::process::Output, RestError> {
    let git = resolve_agent_shim(&["git.exe", "git"]).ok_or_else(|| {
        RestError::validation("git CLI not found on PATH", "install Git and ensure it is on PATH")
    })?;
    let mut cmd = tokio::process::Command::new(git);
    cmd.current_dir(cwd)
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    tokio::time::timeout(std::time::Duration::from_secs(15), cmd.output())
        .await
        .map_err(|_| RestError::internal("git command timed out", "retry with a smaller repo"))?
        .map_err(|err| RestError::internal(format!("failed to run git: {err}"), "check git installation"))
}

/// `GET /api/v1/runtime/git/status?cwd=...` — 只读查询本地 Git 工作区分支与变更文件列表
pub async fn get_local_git_status(
    headers: HeaderMap,
    Query(query): Query<LocalGitQuery>,
) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let cwd = resolve_safe_git_cwd(query.cwd.as_deref())?;
    let out = run_local_git(&cwd, &["status", "--porcelain=v1", "-b"]).await?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(RestError::validation(
            format!("not a valid git repository or git status failed: {stderr}"),
            "select a directory inside a Git worktree",
        ));
    }

    let raw = String::from_utf8_lossy(&out.stdout);
    let mut branch = String::from("HEAD");
    let mut entries = Vec::new();
    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            branch = rest.trim().to_string();
            continue;
        }
        if line.len() >= 3 {
            let status = line[..2].to_string();
            let path = line[3..].trim().to_string();
            entries.push(json!({ "status": status, "path": path }));
        }
    }

    Ok(Json(json!({
        "ok": true,
        "cwd": cwd.to_string_lossy().to_string(),
        "branch": branch,
        "clean": entries.is_empty(),
        "entries": entries,
    })))
}

/// `GET /api/v1/runtime/git/diff?cwd=...` — 只读查询本地 Git 工作区 diff 统计与预览（上限 64 KiB）
pub async fn get_local_git_diff(
    headers: HeaderMap,
    Query(query): Query<LocalGitQuery>,
) -> Result<Json<Value>, RestError> {
    ensure_runtime_host_guard(&headers)?;
    let cwd = resolve_safe_git_cwd(query.cwd.as_deref())?;
    let stat_out = run_local_git(&cwd, &["diff", "--stat"]).await?;
    if !stat_out.status.success() {
        let stderr = String::from_utf8_lossy(&stat_out.stderr).trim().to_string();
        return Err(RestError::validation(
            format!("git diff failed: {stderr}"),
            "select a directory inside a Git worktree",
        ));
    }
    let diff_out = run_local_git(&cwd, &["diff", "--no-color"]).await?;
    let diff_stat = String::from_utf8_lossy(&stat_out.stdout).trim().to_string();
    let full_diff = String::from_utf8_lossy(&diff_out.stdout);
    let truncated = full_diff.len() > MAX_LOCAL_GIT_DIFF_BYTES;
    let diff_preview = if truncated {
        let mut end = MAX_LOCAL_GIT_DIFF_BYTES;
        while end > 0 && !full_diff.is_char_boundary(end) {
            end -= 1;
        }
        full_diff[..end].to_string()
    } else {
        full_diff.to_string()
    };

    Ok(Json(json!({
        "ok": true,
        "cwd": cwd.to_string_lossy().to_string(),
        "diff_stat": diff_stat,
        "diff_preview": diff_preview,
        "truncated": truncated,
    })))
}

/// `GET /api/v1/runtime/approvals` — 返回当前租户作用域下的审批票据与 Shadow Checkpoint 列表 (token 脱敏)
