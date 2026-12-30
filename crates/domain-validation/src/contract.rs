// SPDX-License-Identifier: MIT OR Apache-2.0
//! Unified Execution Contract Compiler & Mathematical Acceptance Gate (`STAR_UNIFIED`).
//!
//! Consolidates governance profile inference, hierarchical policy inheritance
//! (`Organization -> Project -> Lane -> Worktree -> Task`), semantic capability-pack
//! control deduplication, conflict detection, canonical SHA-256 contract pinning,
//! progressive-disclosure views (`AgentFacingContract` vs `AuditorFacingContract`),
//! and the mathematical acceptance gate:
//!
//! `Accept = P AND I AND Q AND V AND E AND H`
//!
//! Design invariants:
//! - Reuse `star_context::ActorContext` and `domain-validation` types; zero duplicate engines.
//! - Lower scopes may strengthen policies but MUST NOT downgrade mandatory parent policies.
//! - Multiple frameworks map to ONE shared control implementation (no duplicate execution).
//! - Mandatory `Unknown`, `Violated`, or `PendingAuthorizedAssessment` blocks acceptance.
//! - Mandatory failures can NEVER be averaged away or overridden by weighted scores.
//! - Self-approval (`approver_id == executor_id`), stale contracts, stale approvals,
//!   cross-tenant access, and tampered evidence hashes ALWAYS block acceptance.
//! - Ordinary users and execution agents do NOT see raw ISO clause identifiers by default.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use star_context::ActorContext;
use thiserror::Error;
use uuid::Uuid;

// =====================================================================
// Governance Profile & Risk Classification
// =====================================================================

/// Predefined governance profiles hiding framework complexity behind intent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GovernanceProfile {
    /// Personal projects, prototypes, exploratory work.
    Lightweight,
    /// Commercial software, collaborative development, production services.
    Professional,
    /// Organizational governance, multi-team delivery.
    Enterprise,
    /// Critical infrastructure, high-risk AI, security/safety-critical systems.
    HighAssurance,
}

impl GovernanceProfile {
    /// Monotonic strength level used to prevent lower-scope downgrades.
    pub fn strength(self) -> u8 {
        match self {
            Self::Lightweight => 1,
            Self::Professional => 2,
            Self::Enterprise => 3,
            Self::HighAssurance => 4,
        }
    }

    /// Returns the stricter of two profiles.
    pub fn max_profile(self, other: Self) -> Self {
        if other.strength() > self.strength() {
            other
        } else {
            self
        }
    }
}

/// Risk classification driving automatic profile inference and verification depth.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RiskLevel {
    Low,
    Medium,
    High,
    Critical,
}

/// Metadata used to infer an effective governance profile automatically.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ProfileInferenceInput {
    pub is_production_service: bool,
    pub touches_auth_or_security: bool,
    pub touches_tenant_isolation: bool,
    pub touches_ai_high_risk: bool,
    pub multi_team_project: bool,
    pub risk_level: Option<RiskLevel>,
    pub explicit_profile: Option<GovernanceProfile>,
    pub inherited_minimum: Option<GovernanceProfile>,
}

/// Infers the effective governance profile without requiring users to know standards.
///
/// Always enforces `inherited_minimum` as a floor so lower scopes cannot downgrade
/// mandatory organizational/project requirements.
pub fn infer_governance_profile(input: &ProfileInferenceInput) -> Result<GovernanceProfile, ContractCompileError> {
    let inferred = if input.touches_ai_high_risk
        || input.touches_tenant_isolation
        || matches!(input.risk_level, Some(RiskLevel::Critical))
    {
        GovernanceProfile::HighAssurance
    } else if input.touches_auth_or_security
        || input.multi_team_project
        || matches!(input.risk_level, Some(RiskLevel::High))
    {
        GovernanceProfile::Enterprise
    } else if input.is_production_service || matches!(input.risk_level, Some(RiskLevel::Medium)) {
        GovernanceProfile::Professional
    } else {
        GovernanceProfile::Lightweight
    };

    let candidate = input.explicit_profile.unwrap_or(inferred);

    if let Some(min_profile) = input.inherited_minimum {
        if let Some(explicit) = input.explicit_profile {
            if explicit.strength() < min_profile.strength() {
                return Err(ContractCompileError::PolicyDowngradeDenied {
                    scope: PolicyScope::Task,
                    requested: explicit,
                    minimum_required: min_profile,
                });
            }
        }
        return Ok(candidate.max_profile(min_profile));
    }

    Ok(candidate)
}

// =====================================================================
// Policy Scope & Inheritance
// =====================================================================

/// Hierarchical scope in STAR's native project hierarchy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PolicyScope {
    Organization,
    Project,
    Lane,
    Worktree,
    Task,
}

/// A policy directive scoped to a level of the STAR hierarchy.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScopedPolicyDirective {
    pub scope: PolicyScope,
    pub minimum_profile: GovernanceProfile,
    /// Control IDs explicitly required at this scope.
    pub required_controls: Vec<String>,
    /// Control IDs this scope attempts to disable (denied if mandatory in a parent scope).
    pub disabled_controls: Vec<String>,
}

// =====================================================================
// Evaluation Semantics & Capability Packs
// =====================================================================

/// Evaluation class for a control obligation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EvaluationClass {
    /// Executable rule producing exact pass/fail.
    Deterministic,
    /// Automated metric or test suite.
    Measurable,
    /// Formal verification adapter (e.g., TLA+, Alloy, Z3, PBT).
    Formal,
    /// Authorized independent human assessment.
    Qualitative,
    /// Non-blocking AI/heuristic advisory signal.
    Advisory,
}

/// Five-valued result semantics (STAR_UNIFIED §mathematical_execution_model).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResultStatus {
    Satisfied,
    Violated,
    Unknown,
    NotApplicable,
    PendingAuthorizedAssessment,
}

/// Ordinary-user terminology (Level 0) hiding governance internals.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrdinaryStatus {
    Ready,
    NeedsAttention,
    Blocked,
    Completed,
}

/// Mapping from a single shared control to a framework reference (metadata only).
/// Note: Exact clause mappings require authoritative verification and applicability review.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct FrameworkMapping {
    pub framework: String,
    pub edition: String,
    /// Optional reference identifier kept hidden from ordinary users/agents.
    pub reference_id: String,
}

/// Shared reusable control definition belonging to a capability pack.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ControlDefinition {
    pub control_id: String,
    /// Plain-language title shown to users and agents.
    pub title: String,
    pub description: String,
    pub mandatory: bool,
    pub minimum_profile: GovernanceProfile,
    pub evaluation_class: EvaluationClass,
    /// Verification adapter identifier (e.g., `unit_test`, `independent_review`, `sha256_attestation`).
    pub verification_adapter: String,
    /// Evidence kind required to satisfy this control.
    pub required_evidence_kind: Option<String>,
    pub requires_independent_approval: bool,
    /// Mutually exclusive control IDs; activating both causes a mandatory conflict error.
    pub conflicts_with: Vec<String>,
    /// Multi-framework mappings sharing this single implementation.
    pub framework_mappings: Vec<FrameworkMapping>,
}

/// Versioned semantic capability pack.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CapabilityPack {
    pub pack_id: String,
    pub version: String,
    pub controls: Vec<ControlDefinition>,
    pub limitations: Vec<String>,
}

/// Deduplicated effective control compiled into an `ExecutionContract`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CompiledControl {
    pub control_id: String,
    pub title: String,
    pub mandatory: bool,
    pub evaluation_class: EvaluationClass,
    pub verification_adapter: String,
    pub required_evidence_kind: Option<String>,
    pub requires_independent_approval: bool,
    pub source_packs: Vec<String>,
    pub framework_mappings: Vec<FrameworkMapping>,
}

// =====================================================================
// Execution Contract & Views
// =====================================================================

/// Compilation request supplied to `ContractCompiler::compile`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContractCompileInput {
    pub contract_id: Uuid,
    pub contract_revision: u64,
    pub tenant_id: Uuid,
    pub project_id: Uuid,
    pub task_id: Uuid,
    pub actor: ActorContext,
    pub intent: String,
    pub baseline_commit: String,
    pub writable_paths: Vec<String>,
    pub profile_input: ProfileInferenceInput,
    pub scoped_policies: Vec<ScopedPolicyDirective>,
    pub capability_packs: Vec<CapabilityPack>,
    pub preconditions: Vec<String>,
    pub invariants: Vec<String>,
    pub postconditions: Vec<String>,
    pub max_tool_calls: Option<u32>,
    pub max_tokens: Option<u64>,
}

/// Typed, versioned, pinned Execution Contract produced by `ContractCompiler`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecutionContract {
    pub schema_version: String,
    pub contract_id: Uuid,
    pub contract_revision: u64,
    pub tenant_id: Uuid,
    pub project_id: Uuid,
    pub task_id: Uuid,
    pub actor_id: Uuid,
    pub intent: String,
    pub baseline_commit: String,
    pub effective_profile: GovernanceProfile,
    pub writable_paths: Vec<String>,
    pub preconditions: Vec<String>,
    pub invariants: Vec<String>,
    pub postconditions: Vec<String>,
    pub controls: Vec<CompiledControl>,
    pub execution_budget: ExecutionBudget,
    /// Deterministic SHA-256 hex digest over canonical contract payload.
    pub fingerprint: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecutionBudget {
    pub max_tool_calls: Option<u32>,
    pub max_tokens: Option<u64>,
}

/// Minimal agent-facing contract projection (low cognitive load).
///
/// Omits raw ISO clause identifiers and pack internals while preserving
/// every mandatory constraint and scope boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentFacingContract {
    pub contract_id: Uuid,
    pub contract_revision: u64,
    pub fingerprint: String,
    pub baseline_commit: String,
    pub intent: String,
    pub writable_paths: Vec<String>,
    pub mandatory_invariants: Vec<String>,
    pub required_checks: Vec<AgentRequiredCheck>,
    pub execution_budget: ExecutionBudget,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentRequiredCheck {
    pub id: String,
    pub title: String,
    pub mandatory: bool,
    pub adapter: String,
    pub evidence_kind: Option<String>,
}

/// Full auditor-facing contract projection preserving framework mappings and provenance.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuditorFacingContract {
    pub contract_id: Uuid,
    pub contract_revision: u64,
    pub fingerprint: String,
    pub tenant_id: Uuid,
    pub project_id: Uuid,
    pub task_id: Uuid,
    pub effective_profile: GovernanceProfile,
    pub controls: Vec<CompiledControl>,
}

impl ExecutionContract {
    /// Returns the minimal, low-cognitive-load projection for execution agents.
    pub fn agent_view(&self) -> AgentFacingContract {
        let mut invariants = self.invariants.clone();
        if !invariants.iter().any(|i| i == "tenant_isolation") {
            invariants.push("tenant_isolation".to_string());
        }
        if !invariants.iter().any(|i| i == "authorized_write_scope") {
            invariants.push("authorized_write_scope".to_string());
        }
        if !invariants.iter().any(|i| i == "no_self_approval") {
            invariants.push("no_self_approval".to_string());
        }

        AgentFacingContract {
            contract_id: self.contract_id,
            contract_revision: self.contract_revision,
            fingerprint: self.fingerprint.clone(),
            baseline_commit: self.baseline_commit.clone(),
            intent: self.intent.clone(),
            writable_paths: self.writable_paths.clone(),
            mandatory_invariants: invariants,
            required_checks: self
                .controls
                .iter()
                .map(|c| AgentRequiredCheck {
                    id: c.control_id.clone(),
                    title: c.title.clone(),
                    mandatory: c.mandatory,
                    adapter: c.verification_adapter.clone(),
                    evidence_kind: c.required_evidence_kind.clone(),
                })
                .collect(),
            execution_budget: self.execution_budget.clone(),
        }
    }

    /// Returns the full provenance projection for auditors and administrators (Level 3).
    pub fn auditor_view(&self) -> AuditorFacingContract {
        AuditorFacingContract {
            contract_id: self.contract_id,
            contract_revision: self.contract_revision,
            fingerprint: self.fingerprint.clone(),
            tenant_id: self.tenant_id,
            project_id: self.project_id,
            task_id: self.task_id,
            effective_profile: self.effective_profile,
            controls: self.controls.clone(),
        }
    }
}

/// Errors returned by `ContractCompiler`.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ContractCompileError {
    #[error("tenant mismatch: actor tenant {actor_tenant} != contract tenant {target_tenant}")]
    TenantMismatch {
        actor_tenant: Uuid,
        target_tenant: Uuid,
    },
    #[error("policy downgrade denied at {scope:?}: requested {requested:?} < minimum {minimum_required:?}")]
    PolicyDowngradeDenied {
        scope: PolicyScope,
        requested: GovernanceProfile,
        minimum_required: GovernanceProfile,
    },
    #[error("cannot disable mandatory control '{control_id}' at scope {scope:?}")]
    MandatoryControlDisableDenied {
        scope: PolicyScope,
        control_id: String,
    },
    #[error("unresolved mandatory control conflict between '{left}' and '{right}'")]
    MandatoryConflict { left: String, right: String },
    #[error("baseline commit is required")]
    MissingBaselineCommit,
    #[error("invalid writable path '{0}': path traversal, absolute roots, and control characters are forbidden")]
    InvalidWritablePath(String),
    #[error("canonical serialization failed: {0}")]
    Serialization(String),
}

fn is_safe_writable_path(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return false;
    }
    if trimmed.contains('\0') || trimmed.contains('\n') || trimmed.contains('\r') {
        return false;
    }
    // Reject leading slashes or Windows drive letters (must be repo-relative)
    if trimmed.starts_with('/') || trimmed.starts_with('\\') {
        return false;
    }
    if trimmed.len() >= 2 && trimmed.as_bytes()[1] == b':' && trimmed.as_bytes()[0].is_ascii_alphabetic() {
        return false;
    }
    // Reject parent-directory traversal segments
    for seg in trimmed.split(['/', '\\']) {
        if seg == ".." {
            return false;
        }
    }
    true
}

fn is_valid_sha256_hex(digest: &str) -> bool {
    digest.len() == 64 && digest.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Deterministic contract compiler.
pub struct ContractCompiler;

impl ContractCompiler {
    /// Compiles scoped policies, capability packs, and task intent into a pinned `ExecutionContract`.
    pub fn compile(input: ContractCompileInput) -> Result<ExecutionContract, ContractCompileError> {
        if input.actor.tenant_id != input.tenant_id {
            return Err(ContractCompileError::TenantMismatch {
                actor_tenant: input.actor.tenant_id,
                target_tenant: input.tenant_id,
            });
        }
        if input.baseline_commit.trim().is_empty() {
            return Err(ContractCompileError::MissingBaselineCommit);
        }

        // 1. Sort policy directives from broadest (Organization) to narrowest (Task).
        let mut policies = input.scoped_policies;
        policies.sort_by_key(|p| p.scope);

        let mut inherited_min = input.profile_input.inherited_minimum;
        let mut mandatory_required_ids: BTreeSet<String> = BTreeSet::new();
        let mut parent_disabled_denied: BTreeSet<String> = BTreeSet::new();

        for policy in &policies {
            if let Some(floor) = inherited_min {
                if policy.minimum_profile.strength() < floor.strength() {
                    return Err(ContractCompileError::PolicyDowngradeDenied {
                        scope: policy.scope,
                        requested: policy.minimum_profile,
                        minimum_required: floor,
                    });
                }
            }
            inherited_min = Some(match inherited_min {
                Some(cur) => cur.max_profile(policy.minimum_profile),
                None => policy.minimum_profile,
            });

            for disabled in &policy.disabled_controls {
                if parent_disabled_denied.contains(disabled) {
                    return Err(ContractCompileError::MandatoryControlDisableDenied {
                        scope: policy.scope,
                        control_id: disabled.clone(),
                    });
                }
            }

            for required in &policy.required_controls {
                mandatory_required_ids.insert(required.clone());
                parent_disabled_denied.insert(required.clone());
            }
        }

        let mut profile_input = input.profile_input;
        profile_input.inherited_minimum = inherited_min;
        let effective_profile = infer_governance_profile(&profile_input)?;

        // 2. Deduplicate equivalent controls across capability packs while merging framework mappings.
        let mut merged: BTreeMap<String, CompiledControl> = BTreeMap::new();
        let mut conflicts_map: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();

        for pack in input.capability_packs {
            let pack_ref = format!("{}@{}", pack.pack_id, pack.version);
            for ctrl in pack.controls {
                let explicitly_required = mandatory_required_ids.contains(&ctrl.control_id);
                let applies = explicitly_required
                    || effective_profile.strength() >= ctrl.minimum_profile.strength();
                if !applies {
                    continue;
                }

                for c in &ctrl.conflicts_with {
                    conflicts_map
                        .entry(ctrl.control_id.clone())
                        .or_default()
                        .insert(c.clone());
                }

                let entry = merged
                    .entry(ctrl.control_id.clone())
                    .or_insert_with(|| CompiledControl {
                        control_id: ctrl.control_id.clone(),
                        title: ctrl.title.clone(),
                        mandatory: ctrl.mandatory || explicitly_required,
                        evaluation_class: ctrl.evaluation_class,
                        verification_adapter: ctrl.verification_adapter.clone(),
                        required_evidence_kind: ctrl.required_evidence_kind.clone(),
                        requires_independent_approval: ctrl.requires_independent_approval,
                        source_packs: Vec::new(),
                        framework_mappings: Vec::new(),
                    });

                // Never weaken an already-mandatory control during merge.
                entry.mandatory = entry.mandatory || ctrl.mandatory || explicitly_required;
                entry.requires_independent_approval =
                    entry.requires_independent_approval || ctrl.requires_independent_approval;

                if !entry.source_packs.contains(&pack_ref) {
                    entry.source_packs.push(pack_ref.clone());
                    entry.source_packs.sort();
                }

                for mapping in ctrl.framework_mappings {
                    if !entry.framework_mappings.contains(&mapping) {
                        entry.framework_mappings.push(mapping);
                    }
                }
                entry.framework_mappings.sort();
            }
        }

        // 3. Reject unresolved mandatory conflicts.
        for (left_id, right_set) in &conflicts_map {
            let Some(left) = merged.get(left_id) else {
                continue;
            };
            if !left.mandatory {
                continue;
            }
            for right_id in right_set {
                if let Some(right) = merged.get(right_id) {
                    if right.mandatory {
                        let (a, b) = if left_id <= right_id {
                            (left_id.clone(), right_id.clone())
                        } else {
                            (right_id.clone(), left_id.clone())
                        };
                        return Err(ContractCompileError::MandatoryConflict { left: a, right: b });
                    }
                }
            }
        }

        let controls: Vec<CompiledControl> = merged.into_values().collect();
        let mut writable_paths = input.writable_paths;
        for wp in &writable_paths {
            if !is_safe_writable_path(wp) {
                return Err(ContractCompileError::InvalidWritablePath(wp.clone()));
            }
        }
        writable_paths.sort();
        writable_paths.dedup();

        let mut contract = ExecutionContract {
            schema_version: "1.0".to_string(),
            contract_id: input.contract_id,
            contract_revision: input.contract_revision,
            tenant_id: input.tenant_id,
            project_id: input.project_id,
            task_id: input.task_id,
            actor_id: input.actor.user_id,
            intent: input.intent,
            baseline_commit: input.baseline_commit,
            effective_profile,
            writable_paths,
            preconditions: input.preconditions,
            invariants: input.invariants,
            postconditions: input.postconditions,
            controls,
            execution_budget: ExecutionBudget {
                max_tool_calls: input.max_tool_calls,
                max_tokens: input.max_tokens,
            },
            fingerprint: String::new(),
        };

        contract.fingerprint = compute_contract_fingerprint(&contract)?;
        Ok(contract)
    }
}

/// Computes a deterministic SHA-256 hex digest over the contract excluding its fingerprint field.
pub fn compute_contract_fingerprint(
    contract: &ExecutionContract,
) -> Result<String, ContractCompileError> {
    let mut canonical = contract.clone();
    canonical.fingerprint = String::new();
    let bytes = serde_json::to_vec(&canonical)
        .map_err(|e| ContractCompileError::Serialization(e.to_string()))?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    Ok(hex::encode(hasher.finalize()))
}

/// Computes canonical SHA-256 hex hash for evidence payload integrity verification.
pub fn compute_evidence_hash(payload: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(payload);
    hex::encode(hasher.finalize())
}

// =====================================================================
// Mathematical Acceptance Gate: Accept = P AND I AND Q AND V AND E AND H
// =====================================================================

/// Evidence attestation record checked by the acceptance gate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EvidenceAttestation {
    pub evidence_id: Uuid,
    pub control_id: String,
    pub kind: String,
    pub tenant_id: Uuid,
    pub expected_sha256: String,
    pub actual_sha256: String,
    pub verified: bool,
}

/// Approval record checked for freshness and independence (no self-approval).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApprovalAttestation {
    pub approver_id: Uuid,
    pub approved_contract_revision: u64,
    pub approved_baseline_commit: String,
    pub is_human: bool,
}

/// Control verification outcome evaluated against the compiled contract.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ControlCheckResult {
    pub control_id: String,
    pub status: ResultStatus,
    pub detail: String,
}

/// Input to `evaluate_acceptance_gate`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AcceptanceGateInput {
    pub contract: ExecutionContract,
    pub current_contract_revision: u64,
    pub current_baseline_commit: String,
    pub executor_id: Uuid,
    pub request_tenant_id: Uuid,
    pub preconditions_status: ResultStatus,
    pub invariants_status: ResultStatus,
    pub postconditions_status: ResultStatus,
    pub control_results: Vec<ControlCheckResult>,
    pub evidence: Vec<EvidenceAttestation>,
    pub approval: Option<ApprovalAttestation>,
}

/// Plain-language actionable blocker surfaced to ordinary users (Level 0).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActionableBlocker {
    pub what_is_blocked: String,
    pub why_it_is_blocked: String,
    pub required_action: String,
    /// Optional specialist/auditor reference hidden by default in ordinary views.
    pub control_reference: Option<String>,
}

/// Result of evaluating `Accept = P AND I AND Q AND V AND E AND H`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AcceptanceGateDecision {
    pub accepted: bool,
    pub status: OrdinaryStatus,
    pub preconditions_ok: bool,
    pub invariants_ok: bool,
    pub postconditions_ok: bool,
    pub verification_ok: bool,
    pub evidence_ok: bool,
    pub authorization_ok: bool,
    pub blockers: Vec<ActionableBlocker>,
}

fn is_mandatory_pass(status: ResultStatus) -> bool {
    matches!(status, ResultStatus::Satisfied | ResultStatus::NotApplicable)
}

/// Evaluates the mathematical acceptance gate:
/// `Accept = P AND I AND Q AND V AND E AND H`.
pub fn evaluate_acceptance_gate(input: &AcceptanceGateInput) -> AcceptanceGateDecision {
    let mut blockers: Vec<ActionableBlocker> = Vec::new();

    // Verify contract integrity (detect post-compile tampering of controls/profile/scope)
    let contract_tampered = match compute_contract_fingerprint(&input.contract) {
        Ok(expected_fp) => expected_fp != input.contract.fingerprint,
        Err(_) => true,
    };
    if contract_tampered {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: "The execution contract failed integrity verification.".to_string(),
            required_action: "Recompile the contract from authoritative policies.".to_string(),
            control_reference: Some("contract_integrity".to_string()),
        });
    }

    // Verify contract revision & baseline freshness first.
    let stale_contract = input.current_contract_revision != input.contract.contract_revision;
    let stale_baseline = input.current_baseline_commit != input.contract.baseline_commit;
    let tenant_mismatch = input.request_tenant_id != input.contract.tenant_id;

    if tenant_mismatch {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: "The request belongs to a different workspace tenant.".to_string(),
            required_action: "Switch to the authorized workspace before retrying.".to_string(),
            control_reference: Some("tenant_isolation".to_string()),
        });
    }

    if stale_contract {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: "Project rules changed after this task contract was compiled."
                .to_string(),
            required_action: "Refresh the contract and re-run required checks.".to_string(),
            control_reference: Some("contract_revision_pinning".to_string()),
        });
    }

    if stale_baseline {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: "The underlying code baseline changed since execution started."
                .to_string(),
            required_action: "Rebase onto the latest baseline and re-verify.".to_string(),
            control_reference: Some("baseline_revision_pinning".to_string()),
        });
    }

    // P, I, Q
    let preconditions_ok = is_mandatory_pass(input.preconditions_status);
    if !preconditions_ok {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: format!("Preconditions are {:?}.", input.preconditions_status),
            required_action: "Resolve prerequisite requirements before completing this task."
                .to_string(),
            control_reference: Some("preconditions".to_string()),
        });
    }

    let invariants_ok =
        is_mandatory_pass(input.invariants_status) && !tenant_mismatch && !contract_tampered;
    if !is_mandatory_pass(input.invariants_status) {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: format!("Required invariants are {:?}.", input.invariants_status),
            required_action: "Fix the violated invariant before continuing.".to_string(),
            control_reference: Some("invariants".to_string()),
        });
    }

    let postconditions_ok = is_mandatory_pass(input.postconditions_status);
    if !postconditions_ok {
        blockers.push(ActionableBlocker {
            what_is_blocked: "Task acceptance".to_string(),
            why_it_is_blocked: format!("Postconditions are {:?}.", input.postconditions_status),
            required_action: "Complete the remaining acceptance criteria.".to_string(),
            control_reference: Some("postconditions".to_string()),
        });
    }

    // V (verification) & E (evidence)
    let mut verification_ok = true;
    let mut evidence_ok = true;
    let mut requires_human_approval = false;

    for ctrl in &input.contract.controls {
        if ctrl.requires_independent_approval && ctrl.mandatory {
            requires_human_approval = true;
        }
        if !ctrl.mandatory {
            continue;
        }

        let check = input
            .control_results
            .iter()
            .find(|r| r.control_id == ctrl.control_id);
        match check {
            Some(result) if is_mandatory_pass(result.status) => {}
            Some(result) => {
                verification_ok = false;
                blockers.push(ActionableBlocker {
                    what_is_blocked: "Task acceptance".to_string(),
                    why_it_is_blocked: format!(
                        "Required check '{}' is {:?}.",
                        ctrl.title, result.status
                    ),
                    required_action: if result.detail.trim().is_empty() {
                        format!("Resolve '{}' and re-run verification.", ctrl.title)
                    } else {
                        result.detail.clone()
                    },
                    control_reference: Some(ctrl.control_id.clone()),
                });
            }
            None => {
                verification_ok = false;
                blockers.push(ActionableBlocker {
                    what_is_blocked: "Task acceptance".to_string(),
                    why_it_is_blocked: format!("Required check '{}' has not run yet.", ctrl.title),
                    required_action: format!("Run '{}' to generate verification results.", ctrl.title),
                    control_reference: Some(ctrl.control_id.clone()),
                });
            }
        }

        if let Some(ref required_kind) = ctrl.required_evidence_kind {
            let matching_evidence = input
                .evidence
                .iter()
                .find(|ev| ev.control_id == ctrl.control_id && &ev.kind == required_kind);

            match matching_evidence {
                Some(ev) if ev.tenant_id != input.contract.tenant_id => {
                    evidence_ok = false;
                    blockers.push(ActionableBlocker {
                        what_is_blocked: "Task acceptance".to_string(),
                        why_it_is_blocked: format!(
                            "Evidence for '{}' does not belong to this tenant.",
                            ctrl.title
                        ),
                        required_action: "Regenerate evidence in the current workspace."
                            .to_string(),
                        control_reference: Some(ctrl.control_id.clone()),
                    });
                }
                Some(ev)
                    if !is_valid_sha256_hex(&ev.expected_sha256)
                        || !is_valid_sha256_hex(&ev.actual_sha256)
                        || !ev.expected_sha256.eq_ignore_ascii_case(&ev.actual_sha256) =>
                {
                    evidence_ok = false;
                    blockers.push(ActionableBlocker {
                        what_is_blocked: "Task acceptance".to_string(),
                        why_it_is_blocked: format!(
                            "Verification evidence for '{}' failed integrity check.",
                            ctrl.title
                        ),
                        required_action: "Re-run the check to produce tamper-free evidence."
                            .to_string(),
                        control_reference: Some(ctrl.control_id.clone()),
                    });
                }
                Some(ev) if ev.verified => {}
                Some(_) => {
                    evidence_ok = false;
                    blockers.push(ActionableBlocker {
                        what_is_blocked: "Task acceptance".to_string(),
                        why_it_is_blocked: format!(
                            "Evidence for '{}' is not yet verified.",
                            ctrl.title
                        ),
                        required_action: "Wait for automated verification to complete."
                            .to_string(),
                        control_reference: Some(ctrl.control_id.clone()),
                    });
                }
                None => {
                    evidence_ok = false;
                    blockers.push(ActionableBlocker {
                        what_is_blocked: "Task acceptance".to_string(),
                        why_it_is_blocked: format!(
                            "Missing required verification evidence for '{}'.",
                            ctrl.title
                        ),
                        required_action: format!(
                            "Run '{}' to attach '{}' evidence.",
                            ctrl.title, required_kind
                        ),
                        control_reference: Some(ctrl.control_id.clone()),
                    });
                }
            }
        }
    }

    // H (authorization & independent approval)
    let mut authorization_ok = !tenant_mismatch && !stale_contract && !stale_baseline;
    if requires_human_approval {
        match &input.approval {
            None => {
                authorization_ok = false;
                blockers.push(ActionableBlocker {
                    what_is_blocked: "Task acceptance".to_string(),
                    why_it_is_blocked: "Independent human approval is required.".to_string(),
                    required_action: "Request review from an authorized reviewer.".to_string(),
                    control_reference: Some("independent_review".to_string()),
                });
            }
            Some(approval) if approval.approver_id == input.executor_id => {
                authorization_ok = false;
                blockers.push(ActionableBlocker {
                    what_is_blocked: "Task acceptance".to_string(),
                    why_it_is_blocked: "Self-approval is not permitted.".to_string(),
                    required_action: "Have a different authorized reviewer approve this change."
                        .to_string(),
                    control_reference: Some("no_self_approval".to_string()),
                });
            }
            Some(approval)
                if approval.approved_contract_revision != input.contract.contract_revision
                    || approval.approved_baseline_commit != input.contract.baseline_commit =>
            {
                authorization_ok = false;
                blockers.push(ActionableBlocker {
                    what_is_blocked: "Task acceptance".to_string(),
                    why_it_is_blocked: "The existing approval is stale after recent changes."
                        .to_string(),
                    required_action: "Request a fresh approval for the updated change."
                        .to_string(),
                    control_reference: Some("stale_approval_invalidation".to_string()),
                });
            }
            Some(approval) if !approval.is_human => {
                authorization_ok = false;
                blockers.push(ActionableBlocker {
                    what_is_blocked: "Task acceptance".to_string(),
                    why_it_is_blocked: "An agent cannot satisfy human approval requirements."
                        .to_string(),
                    required_action: "Request approval from an authorized human reviewer."
                        .to_string(),
                    control_reference: Some("human_authority".to_string()),
                });
            }
            Some(_) => {}
        }
    }

    let accepted = preconditions_ok
        && invariants_ok
        && postconditions_ok
        && verification_ok
        && evidence_ok
        && authorization_ok;

    let status = if accepted {
        OrdinaryStatus::Completed
    } else if !blockers.is_empty() {
        OrdinaryStatus::Blocked
    } else {
        OrdinaryStatus::NeedsAttention
    };

    AcceptanceGateDecision {
        accepted,
        status,
        preconditions_ok,
        invariants_ok,
        postconditions_ok,
        verification_ok,
        evidence_ok,
        authorization_ok,
        blockers,
    }
}

// =====================================================================
// Unit Tests (covering E2E_001..E2E_014 core invariants)
// =====================================================================

#[cfg(test)]
mod tests {
    use super::*;

    fn test_actor(tenant_id: Uuid) -> ActorContext {
        ActorContext::new(Uuid::new_v4(), tenant_id).with_role("developer")
    }

    fn shared_review_packs() -> Vec<CapabilityPack> {
        vec![
            CapabilityPack {
                pack_id: "iso-quality".to_string(),
                version: "1.0.0".to_string(),
                controls: vec![ControlDefinition {
                    control_id: "independent_change_review".to_string(),
                    title: "Independent change review".to_string(),
                    description: "A separate authorized reviewer validates the change.".to_string(),
                    mandatory: true,
                    minimum_profile: GovernanceProfile::Professional,
                    evaluation_class: EvaluationClass::Qualitative,
                    verification_adapter: "independent_review".to_string(),
                    required_evidence_kind: Some("review_record".to_string()),
                    requires_independent_approval: true,
                    conflicts_with: vec![],
                    framework_mappings: vec![FrameworkMapping {
                        framework: "ISO_9001".to_string(),
                        edition: "2015".to_string(),
                        reference_id: "design-review-ref".to_string(),
                    }],
                }],
                limitations: vec!["Clause references require authoritative mapping verification.".to_string()],
            },
            CapabilityPack {
                pack_id: "security-baseline".to_string(),
                version: "1.0.0".to_string(),
                controls: vec![ControlDefinition {
                    control_id: "independent_change_review".to_string(),
                    title: "Independent change review".to_string(),
                    description: "Security-verified change review.".to_string(),
                    mandatory: true,
                    minimum_profile: GovernanceProfile::Professional,
                    evaluation_class: EvaluationClass::Qualitative,
                    verification_adapter: "independent_review".to_string(),
                    required_evidence_kind: Some("review_record".to_string()),
                    requires_independent_approval: true,
                    conflicts_with: vec![],
                    framework_mappings: vec![FrameworkMapping {
                        framework: "ISO_IEC_27001".to_string(),
                        edition: "2022".to_string(),
                        reference_id: "change-mgmt-ref".to_string(),
                    }],
                }],
                limitations: vec![],
            },
        ]
    }

    fn base_compile_input(tenant_id: Uuid) -> ContractCompileInput {
        ContractCompileInput {
            contract_id: Uuid::new_v4(),
            contract_revision: 1,
            tenant_id,
            project_id: Uuid::new_v4(),
            task_id: Uuid::new_v4(),
            actor: test_actor(tenant_id),
            intent: "Implement authorized feature".to_string(),
            baseline_commit: "bc59b4da".to_string(),
            writable_paths: vec!["src/feature/".to_string()],
            profile_input: ProfileInferenceInput {
                is_production_service: true,
                ..Default::default()
            },
            scoped_policies: vec![],
            capability_packs: shared_review_packs(),
            preconditions: vec!["baseline_verified".to_string()],
            invariants: vec!["interface_compatibility".to_string()],
            postconditions: vec!["acceptance_tests_passed".to_string()],
            max_tool_calls: Some(40),
            max_tokens: Some(32_000),
        }
    }

    #[test]
    fn e2e_001_and_003_infers_profile_and_deduplicates_shared_control() {
        let tenant_id = Uuid::new_v4();
        let contract = ContractCompiler::compile(base_compile_input(tenant_id)).unwrap();

        assert_eq!(contract.effective_profile, GovernanceProfile::Professional);
        // Two packs share one control -> exactly one compiled control.
        assert_eq!(contract.controls.len(), 1);
        assert_eq!(contract.controls[0].source_packs.len(), 2);
        assert_eq!(contract.controls[0].framework_mappings.len(), 2);
        assert!(!contract.fingerprint.is_empty());

        // Agent view hides raw ISO framework mappings.
        let agent_json = serde_json::to_string(&contract.agent_view()).unwrap();
        assert!(!agent_json.contains("ISO_9001"));
        assert!(!agent_json.contains("ISO_IEC_27001"));
        assert!(agent_json.contains("no_self_approval"));
        assert!(agent_json.contains("tenant_isolation"));
    }

    #[test]
    fn e2e_007_lower_scope_cannot_downgrade_policy_or_disable_mandatory_control() {
        let tenant_id = Uuid::new_v4();
        let mut input = base_compile_input(tenant_id);
        input.scoped_policies = vec![
            ScopedPolicyDirective {
                scope: PolicyScope::Organization,
                minimum_profile: GovernanceProfile::Enterprise,
                required_controls: vec!["independent_change_review".to_string()],
                disabled_controls: vec![],
            },
            ScopedPolicyDirective {
                scope: PolicyScope::Task,
                minimum_profile: GovernanceProfile::Lightweight,
                required_controls: vec![],
                disabled_controls: vec![],
            },
        ];
        assert!(matches!(
            ContractCompiler::compile(input),
            Err(ContractCompileError::PolicyDowngradeDenied { .. })
        ));

        let mut input2 = base_compile_input(tenant_id);
        input2.scoped_policies = vec![
            ScopedPolicyDirective {
                scope: PolicyScope::Project,
                minimum_profile: GovernanceProfile::Professional,
                required_controls: vec!["independent_change_review".to_string()],
                disabled_controls: vec![],
            },
            ScopedPolicyDirective {
                scope: PolicyScope::Task,
                minimum_profile: GovernanceProfile::Professional,
                required_controls: vec![],
                disabled_controls: vec!["independent_change_review".to_string()],
            },
        ];
        assert!(matches!(
            ContractCompiler::compile(input2),
            Err(ContractCompileError::MandatoryControlDisableDenied { .. })
        ));
    }

    #[test]
    fn detects_unresolved_mandatory_conflict() {
        let tenant_id = Uuid::new_v4();
        let mut input = base_compile_input(tenant_id);
        input.capability_packs = vec![CapabilityPack {
            pack_id: "conflict-pack".to_string(),
            version: "1.0.0".to_string(),
            controls: vec![
                ControlDefinition {
                    control_id: "ctrl_a".to_string(),
                    title: "Control A".to_string(),
                    description: "A".to_string(),
                    mandatory: true,
                    minimum_profile: GovernanceProfile::Lightweight,
                    evaluation_class: EvaluationClass::Deterministic,
                    verification_adapter: "rule".to_string(),
                    required_evidence_kind: None,
                    requires_independent_approval: false,
                    conflicts_with: vec!["ctrl_b".to_string()],
                    framework_mappings: vec![],
                },
                ControlDefinition {
                    control_id: "ctrl_b".to_string(),
                    title: "Control B".to_string(),
                    description: "B".to_string(),
                    mandatory: true,
                    minimum_profile: GovernanceProfile::Lightweight,
                    evaluation_class: EvaluationClass::Deterministic,
                    verification_adapter: "rule".to_string(),
                    required_evidence_kind: None,
                    requires_independent_approval: false,
                    conflicts_with: vec![],
                    framework_mappings: vec![],
                },
            ],
            limitations: vec![],
        }];
        assert!(matches!(
            ContractCompiler::compile(input),
            Err(ContractCompileError::MandatoryConflict { .. })
        ));
    }

    #[test]
    fn e2e_005_006_011_012_013_014_acceptance_gate_blocks_all_violations() {
        let tenant_id = Uuid::new_v4();
        let executor_id = Uuid::new_v4();
        let reviewer_id = Uuid::new_v4();
        let contract = ContractCompiler::compile(base_compile_input(tenant_id)).unwrap();
        let valid_hash = compute_evidence_hash(b"verified-review-artifact");

        let valid_input = AcceptanceGateInput {
            contract: contract.clone(),
            current_contract_revision: 1,
            current_baseline_commit: "bc59b4da".to_string(),
            executor_id,
            request_tenant_id: tenant_id,
            preconditions_status: ResultStatus::Satisfied,
            invariants_status: ResultStatus::Satisfied,
            postconditions_status: ResultStatus::Satisfied,
            control_results: vec![ControlCheckResult {
                control_id: "independent_change_review".to_string(),
                status: ResultStatus::Satisfied,
                detail: String::new(),
            }],
            evidence: vec![EvidenceAttestation {
                evidence_id: Uuid::new_v4(),
                control_id: "independent_change_review".to_string(),
                kind: "review_record".to_string(),
                tenant_id,
                expected_sha256: valid_hash.clone(),
                actual_sha256: valid_hash.clone(),
                verified: true,
            }],
            approval: Some(ApprovalAttestation {
                approver_id: reviewer_id,
                approved_contract_revision: 1,
                approved_baseline_commit: "bc59b4da".to_string(),
                is_human: true,
            }),
        };

        let ok = evaluate_acceptance_gate(&valid_input);
        assert!(ok.accepted);
        assert_eq!(ok.status, OrdinaryStatus::Completed);
        assert!(ok.blockers.is_empty());

        // E2E_005: Missing mandatory evidence -> blocked
        let mut missing_ev = valid_input.clone();
        missing_ev.evidence.clear();
        let res = evaluate_acceptance_gate(&missing_ev);
        assert!(!res.accepted);
        assert!(!res.evidence_ok);

        // Mandatory Unknown is NOT success
        let mut unknown_ctrl = valid_input.clone();
        unknown_ctrl.control_results[0].status = ResultStatus::Unknown;
        let res = evaluate_acceptance_gate(&unknown_ctrl);
        assert!(!res.accepted);
        assert!(!res.verification_ok);

        // E2E_006: Self-approval denied
        let mut self_approve = valid_input.clone();
        self_approve.approval.as_mut().unwrap().approver_id = executor_id;
        let res = evaluate_acceptance_gate(&self_approve);
        assert!(!res.accepted);
        assert!(!res.authorization_ok);

        // E2E_011: Tampered evidence hash detected
        let mut tampered = valid_input.clone();
        tampered.evidence[0].actual_sha256 = compute_evidence_hash(b"tampered");
        let res = evaluate_acceptance_gate(&tampered);
        assert!(!res.accepted);
        assert!(!res.evidence_ok);

        // E2E_012: Cross-tenant denied
        let mut cross_tenant = valid_input.clone();
        cross_tenant.request_tenant_id = Uuid::new_v4();
        let res = evaluate_acceptance_gate(&cross_tenant);
        assert!(!res.accepted);
        assert!(!res.invariants_ok);

        // E2E_013: Stale contract revision denied
        let mut stale_contract = valid_input.clone();
        stale_contract.current_contract_revision = 2;
        let res = evaluate_acceptance_gate(&stale_contract);
        assert!(!res.accepted);
        assert!(!res.authorization_ok);

        // E2E_014: Stale approval after baseline change denied
        let mut stale_approval = valid_input.clone();
        stale_approval.approval.as_mut().unwrap().approved_baseline_commit = "oldsha".to_string();
        let res = evaluate_acceptance_gate(&stale_approval);
        assert!(!res.accepted);
        assert!(!res.authorization_ok);

        // Security regression: Empty SHA-256 hash pair must NOT pass integrity check
        let mut empty_hash = valid_input.clone();
        empty_hash.evidence[0].expected_sha256 = String::new();
        empty_hash.evidence[0].actual_sha256 = String::new();
        let res = evaluate_acceptance_gate(&empty_hash);
        assert!(!res.accepted);
        assert!(!res.evidence_ok);

        // Security regression: Post-compile tampered contract must be rejected
        let mut tampered_contract = valid_input;
        tampered_contract.contract.controls.clear();
        let res = evaluate_acceptance_gate(&tampered_contract);
        assert!(!res.accepted);
        assert!(!res.invariants_ok);
    }

    #[test]
    fn rejects_path_traversal_and_absolute_writable_paths() {
        let tenant_id = Uuid::new_v4();
        for bad in ["../secrets/", "src/../../etc/", "/etc/passwd", "C:\\Windows\\"] {
            let mut input = base_compile_input(tenant_id);
            input.writable_paths = vec![bad.to_string()];
            assert!(matches!(
                ContractCompiler::compile(input),
                Err(ContractCompileError::InvalidWritablePath(_))
            ));
        }
    }
}
