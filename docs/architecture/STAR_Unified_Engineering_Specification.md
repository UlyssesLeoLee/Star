# STAR Unified Engineering Specification (`STAR_UNIFIED` v3.0)

> **Verified Baseline Commit**: `dev@bc59b4da` (`test(n19-n21): post-merge integration fixes, mark N19-N21 complete, sync Cargo.lock`)
> **Strategy**: Evolutionary modular architecture — evolve STAR rather than rebuild it.
> **Certification Boundary**: This specification describes internal product quality and engineering governance mechanisms. It does **not** claim ISO/CMMI/NIST certification, complete formal correctness, or authoritative legal clause conformance. Exact standard clause mappings require independent authoritative verification.

---

## 1. Executive Summary & Design Principles

STAR is evolved as a contract-driven, AI-native engineering operating system with industrial-grade governance and extremely low cognitive load:

- **Users express intent.**
- **Architecture establishes constraints.**
- **Harness manages execution complexity.**
- **Deterministic verification establishes correctness.**
- **Evidence establishes accountability.**

Existing product identity, navigation, project hierarchy (`Project -> Lane -> Worktree -> Branch`), Kanban, Canvas, IPA views, Nema protocol, Git integration, MCP integration, `/qa` isolated regression project, and `/ops` super-admin console are preserved with **zero new top-level navigation items**.

---

## 2. Verified Baseline Architecture & Reusable Component Inventory

| Domain / Capability | Existing Verified Component | Classification | Reuse Decision |
|---|---|---|---|
| Canonical Actor & Tenant Identity | `crates/star-context` (`ActorContext`) | Implemented | Reused directly by `domain-validation::contract` |
| Bounded Policy Snapshot & Digest | `crates/domain-hook` (`HookPolicyDocument`, `evaluate`) | Implemented | Reused as authoritative hook evaluator (no duplicate policy engine) |
| Validation, 4-Gate Rule & Evidence | `crates/domain-validation` (`ValidationResult`, `VAL-001`) | Implemented | Extended in place with `src/contract.rs` |
| Append-Only Audit & 9 AI Questions | `crates/domain-audit` (`AuditRecorder`, `AIAuditMetadata`) | Implemented | Reused as authoritative audit store |
| Entity Relation / Traceability Graph | `crates/domain-relation` (`Relation`, BFS traversal) | Implemented | Reused as Digital Thread foundation |
| L0/L1/L2 Context Tiering | `crates/star-context-tiering` | Implemented | Preserved (no L1↔L1 direct communication) |
| Rust Agent Runtime & Checkpoints | `crates/star-agent-runtime` (`RuntimeCoordinator`, `CheckpointStore`) | Implemented | Preserved and integrated with Harness |
| Nema Protocol Codec | `crates/nema-codec`, `frontend/src/lib/nema/` | Implemented | Preserved for backward compatibility |
| Frontend Harness & Evals | `frontend/src/lib/agent/` (`toolGating`, `approvalCheckpoint`, `swarmGovernance`, `harnessEvals`, `transcriptArchive`) | Implemented | Extended with `executionContract.ts` |
| Isolated QA Regression Project | `/qa`, `/api/regression-project`, `prj-regression-qa` | Implemented | Preserved |
| Fail-Closed Super-Admin Ops | `/ops`, `/api/ops/super-admin` | Implemented | Preserved |

---

## 3. Target Unified Architecture (Logical Planes)

```mermaid
flowchart TD
    subgraph EXP["Experience Plane (Preserved Next.js UI — 0 new top-level nav)"]
        L0["Level 0: Ordinary User (ready / needs_attention / blocked / completed)"]
        L1["Level 1: Manager (delivery readiness, risks, approvals)"]
        L2["Level 2: Specialist (contract, controls, invariants)"]
        L3["Level 3: Auditor (framework mappings, evidence provenance)"]
    end

    subgraph CTRL["Control Plane (Authoritative Intent & Constraints)"]
        POL["Scoped Policy Inheritance (Org -> Project -> Lane -> Worktree -> Task)"]
        PACK["Semantic Capability Packs (Multi-framework -> 1 shared control)"]
        COMP["ContractCompiler (domain-validation::contract)"]
    end

    subgraph EXEC["Execution Plane (Unified Harness)"]
        CTX["JIT Context Optimizer (executionContract.ts + star-context-tiering)"]
        GATE["Acceptance Gate: Accept = P AND I AND Q AND V AND E AND H"]
        RUN["Runtime & Hooks (star-agent-runtime + domain-hook)"]
        EV["Evidence Integrity (SHA-256) & Audit (domain-audit)"]
    end

    subgraph THREAD["Digital Thread (domain-relation)"]
        REL["Typed Bidirectional Relations & Lineage"]
    end

    POL --> COMP
    PACK --> COMP
    COMP -->|"AgentFacingContract (minimal)"| CTX
    COMP -->|"AuditorFacingContract (full)"| L3
    CTX --> RUN
    RUN --> EV
    EV --> GATE
    GATE --> L0
    GATE --> L1
    GATE --> L2
    REL -.-> COMP
    REL -.-> EV
```

---

## 4. Contract Compilation & Acceptance Gate Sequence

```mermaid
sequenceDiagram
    participant U as User / Task Creator
    participant C as ContractCompiler
    participant H as Unified Harness
    participant V as Deterministic Verifier
    participant G as Acceptance Gate
    participant A as Human Reviewer

    U->>C: Express task intent + project metadata
    C->>C: Infer GovernanceProfile & enforce parent floor
    C->>C: Merge CapabilityPacks & deduplicate controls
    C->>C: Reject mandatory conflicts & lower-scope downgrades
    C->>C: Pin canonical SHA-256 fingerprint
    C-->>H: AgentFacingContract (no raw ISO clauses)
    H->>H: JIT context slice (dedup, scope filter, injection scrub)
    H->>V: Execute authorized checks & collect SHA-256 evidence
    A->>G: Independent approval (pinned revision & baseline)
    V->>G: Control results + evidence attestations
    G->>G: Evaluate Accept = P AND I AND Q AND V AND E AND H
    G-->>U: Ordinary status + actionable blocker (if blocked)
```

---

## 5. Mathematical Execution Model

Acceptance requires all six terms to hold:

`Accept = P AND I AND Q AND V AND E AND H`

- **P**: Preconditions satisfied
- **I**: Invariants satisfied (including tenant isolation & authorized write scope)
- **Q**: Postconditions satisfied
- **V**: Mandatory verification checks satisfied (`Unknown` and `PendingAuthorizedAssessment` block)
- **E**: Required evidence verified (SHA-256 integrity & tenant match)
- **H**: Required independent authorization satisfied (no self-approval, no stale contract/baseline/approval, human authority enforced)

---

## 6. Added & Updated Source Modules

| File | Responsibility |
|---|---|
| `crates/domain-validation/src/contract.rs` | `GovernanceProfile`, `infer_governance_profile`, `PolicyScope` inheritance, `CapabilityPack` deduplication, `ContractCompiler`, canonical SHA-256 fingerprint, `AgentFacingContract` / `AuditorFacingContract`, `evaluate_acceptance_gate`, contract integrity & `writable_paths` traversal validation, unit tests (18/18 passed) |
| `crates/domain-validation/src/lib.rs` | Public module declaration and re-exports |
| `crates/domain-validation/Cargo.toml` | Reuses existing workspace deps (`serde_json`, `sha2`, `hex`) |
| `crates/star-api-rest/src/routes/user_settings.rs` | Fail-closed `/api/v1/user/settings` (`GET`/`PUT`) reusing `notifications::verify_jwt_and_inject_actor` & `VerifiedActor`, `(tenant_id, user_id)` isolation, prototype-key stripping, 128 KiB limit, monotonic revision |
| `db/migrations/2026-12-25-user-profile-settings.sql` | Additive Neon/PostgreSQL migration `star_identity.user_profile_settings` with `FORCE ROW LEVEL SECURITY` (`app.current_actor_id` / `app.current_tenant_id`), revision bump & audit/no-delete triggers |
| `frontend/src/app/api/user/settings/route.ts` | Authenticated `/api/user/settings` (`GET`/`PUT`) backed by `EdgeStateStore` with clean empty initial state |
| `frontend/src/lib/settings/userProfileSettingsClient.ts` | Dual-mode client routing `/api/user/settings` (cloud) and `/api/v1/user/settings` (local) |
| `frontend/src/lib/agent/executionContract.ts` | Progressive disclosure (`L0`–`L3`), profile inference (no downgrade), JIT context optimizer with zero-width/multilingual prompt-injection defense & wildcard-scope restriction |
| `frontend/src/lib/backendTarget.ts` | Semver check (`compareSemver`, `isLocalBackendOutdated`), `probeBackendHealth` version parsing, hardened `normalizeInstallPath`, `quotePowerShellSingle`, allowlisted `triggerLocalBackendProtocol` |
| `frontend/src/components/settings/BackendTargetCard.tsx` | Local-mode 4-state orchestration (auto-launch via `star-local://start`, install, update, ready) |
| `frontend/src/components/settings/LocalBackendModal.tsx` | Install / launch / outdated-version update modal with single-quoted PowerShell safety & HTTPS-only remote script URL enforcement |
| `frontend/public/scripts/setup-local-db.ps1` & `start-local-backend.ps1` | Local PostgreSQL port-conflict detection & auto-migration to dedicated ports (`15432`/`25432`/`35432`/`45432`), plus stale `star-api-rest.exe` restart self-check |
| `frontend/src/lib/agent/types.ts` | Unified 39-provider catalog including Alibaba China Token Plan (`https://coding.dashscope.aliyuncs.com/v1` + default models) |
| `frontend/src/app/api/providers/_shared/customProviderVault.ts` & `frontend/src/app/api/providers/custom/key/route.ts` | Owner-bound AES-256-GCM HttpOnly cookie vault for custom provider API keys (no plaintext in `localStorage`) |
| `frontend/src/app/api/providers/test/route.ts` | Connection probe enforcing vaulted `entry.baseUrl`/`entry.protocol` binding (prevents key exfiltration), Gemini `x-goog-api-key` auth, and secret-redacted upstream errors |
| `frontend/src/app/api/agent/chat/route.ts` & `frontend/src/lib/agent/liveChatClient.ts` | Live chat proxy supporting `provider: "custom"` across OpenAI-compatible, Anthropic, and Gemini protocols |
| `frontend/src/lib/providers/providerStore.ts` & `frontend/src/components/settings/ProvidersSettingsPanel.tsx` | Serialized vault mutation queue (`enqueueVaultMutation`), real vault status badges, inline key/base URL updater, and deletion state cleanup |
| `frontend/src/components/chat/SideChatPanel.tsx` & `frontend/src/lib/onboarding/Guide.tsx` | Live vault availability check with actionable补填链接; onboarding defaults to encrypted API key mode |
| `frontend/src/components/run/ProjectRunTree.tsx`, `frontend/src/app/globals.css`, `Sidebar.tsx`, `BoardViewSwitcher.tsx`, `AgentWorkspaceNav.tsx`, `SubNav.tsx`, `MobileBottomNav.tsx`, `AppHeader.tsx` | Full-box hit area for `Project 导航` header frame and consistent tactile press feedback (`:active` / `cursor-pointer`) |
| `frontend/src/mocks/handlers/providers-llm.ts` | MSW handlers aligned with `/api/providers/google/session` and `/api/providers/custom/key` (`GET`/`POST`/`DELETE`) |
| `frontend/src/app/api/**/route.ts` (10 routes) | Mock/demo fixtures removed (`api-keys`, `cli-profiles`, `comments`, `design-artifacts`, `workspaces`, `workspaces/[id]`, `rbac/roles`, `validation/results`, `annotations`, `incidents/_shared`) |

---

## 7. Declared Framework Subset & Limitations

- **Supported Mechanism (Implemented)**: One-control-to-many-framework metadata mapping via `CapabilityPack` / `FrameworkMapping`. Example frameworks modeled as metadata references: `ISO_9001`, `ISO_IEC_27001`.
- **Not Implemented / Explicitly Deferred**:
  - Full native implementation of every ISO/CMMI/NIST/SysML/BPMN/TLA+/Z3 standard.
  - Applying `db/migrations/2026-12-25-user-profile-settings.sql` to the live Neon database (requires target DB credentials/environment).
  - Direct `sqlx` Neon PG backing for `routes/user_settings.rs` (currently in-memory `UserSettingsApiState` for local/test parity) and direct PG driver in Next.js serverless routes (currently uses `EdgeStateStore`).
  - Migrating custom provider encrypted API keys from the per-browser HttpOnly cookie vault (`/api/providers/custom/key`, ~4 KB limit) to PostgreSQL/Neon for cross-device sync.
  - `STAR_Unified_Traceability_Test_Matrix.xlsx` binary workbook generation.
- **Legal / Compliance Notice**: Do not reproduce unlicensed standard text, do not fabricate clause mappings, and do not claim certification from passing internal product quality checks.

---

## 8. Verified Requirements & Test Anchor Matrix (`2026-12-26`)

| Req / Area | Code Anchor | Verification Anchor | Latest Result |
|---|---|---|---|
| Contract compilation, profile inheritance & acceptance gate (`P∧I∧Q∧V∧E∧H`) | `crates/domain-validation/src/contract.rs` | `cargo test -p domain-validation --lib` | **PASS** (18/18) |
| Progressive disclosure, JIT context & injection scrub | `frontend/src/lib/agent/executionContract.ts` | `src/lib/agent/executionContract.test.ts` | **PASS** (4/4) |
| Swarm parallel wave planning & lease lifecycle | `frontend/src/lib/agent/swarmGovernance.ts` | `src/lib/agent/swarmGovernance.test.ts` | **PASS** (14/14) |
| VMIO (`F:\MMK`) MCP swarm adapter | `frontend/src/lib/agent/vmioSwarmAdapter.ts` | `src/lib/agent/vmioSwarmAdapter.test.ts` | **PASS** (3/3) |
| Dual-mode login, local auto-launch & DB port self-healing | `frontend/src/lib/backendTarget.ts`, `frontend/public/scripts/{setup-local-db,start-local-backend}.ps1` | `src/lib/backendTarget.test.ts`, `src/app/login/__tests__/page.test.tsx`, PS1 parser | **PASS** (7/7 + 3/3 + syntax OK) |
| Unified 39-provider catalog (Alibaba CN Token Plan `coding.dashscope.aliyuncs.com/v1`) & encrypted vault | `frontend/src/lib/agent/types.ts`, `customProviderVault.ts`, `providerStore.ts` | `src/lib/providers/__tests__/providerStore.test.ts`, `ProvidersSettingsPanel.test.tsx`, `CredentialTab.test.tsx` | **PASS** (4/4 + 1/1 + 1/1) |
| Vault URL强绑定防外泄、Gemini 协议头鉴权与脱敏错误 | `frontend/src/app/api/providers/test/route.ts` | `src/app/api/providers/test/__tests__/test.test.ts` | **PASS** (2/2) |
| Live chat proxy (`provider: "custom"` + cross-user isolation) | `frontend/src/app/api/agent/chat/route.ts`, `SideChatPanel.tsx` | `src/app/api/agent/chat/__tests__/chat.test.ts`, `RightChatRail.{models,compact}.test.tsx` | **PASS** (6/6 + 1/1 + 3/3) |
| Per-user profile settings (Cloud + Local client contract) | `frontend/src/app/api/user/settings/route.ts`, `userProfileSettingsClient.ts` | `src/lib/settings/__tests__/userProfileSettingsClient.test.ts` | **PASS** (3/3) |
| Rust `/api/v1/user/settings` fail-closed JWT & tenant isolation | `crates/star-api-rest/src/routes/user_settings.rs` | `cargo test -p star-api-rest --lib user_settings` | **ENV_RETRY** (prev run 2/2; latest hit Windows `LNK1104` file lock) |
| Agent Canvas clickable task inspection & readiness badge | `AgentCanvasView.tsx`, `TaskReadinessBadge.tsx` | `AgentCanvasView.test.tsx`, `TaskReadinessBadge.test.tsx` | **PASS** (13/13 + 2/2) |
| Navigation full-box hit area & tactile press feedback | `ProjectRunTree.tsx`, `globals.css`, `Sidebar.tsx`, `AppHeader.tsx`, `MobileBottomNav.tsx`, `SubNav.tsx` | `ProjectHierarchyManager.test.tsx`, `Sidebar.test.tsx`, `SidebarProjectWorktreeNavigation.test.tsx`, `AppHeader.test.tsx`, `MobileBottomNav.test.tsx`, `SidebarShortcuts.test.tsx`, `SubNav.test.tsx` | **PASS** (2+8+2+7+8+2+10 = 39/39) |
| Mock-free incident route contract | `frontend/src/app/api/incidents/_shared.ts` | `src/app/api/incidents/__tests__/incidents.test.ts` | **PASS** (2/2) |
| Live cloud & local health probes | `https://star-ca.vercel.app`, `http://127.0.0.1:8081` | HTTP probe (`/api/auth/public-config`, `/api/v1/health`) | **PASS** (`CLOUD=200`, `LOCAL=200`) |
| Legacy Physis/StarGate demo purge (store v3 migration + empty `demoDirectory.ts`) | `frontend/src/lib/store.ts`, `frontend/src/lib/run/demoDirectory.ts` | `src/lib/store.test.ts`, `src/lib/run/demoDirectory.test.ts`, `src/lib/run/useFallbackRunDirectory.test.ts`, `ProjectRunTree.test.tsx` | **PASS** (20+4+2+16 = 42/42) |
| Local Runtime Agent bridge & `star-action` (`create_project` + `create_task`) | `frontend/src/lib/runtime/localRuntimeAgentChat.ts`, `SideChatPanel.tsx`, `crates/star-api-rest/src/routes/runtime.rs` | `src/lib/runtime/localRuntimeAgentChat.test.ts`, `src/components/chat/*`, `local-runtime/__tests__/page.test.tsx` | **PASS** (3+20+2 = 25/25) |
| Agent Computer Use policy gate & VMIO console tab | `frontend/src/lib/agent/computerUse.ts`, `frontend/src/app/local-runtime/page.tsx` | `src/lib/agent/computerUse.test.ts`, `src/lib/agent/vmioSwarmAdapter.test.ts` | **PASS** (6+3 = 9/9) |
| Dedicated Git management module (`/git`) & `gh` CLI bridge | `frontend/src/app/(app)/git/page.tsx`, `frontend/src/lib/runtime/{githubBridge,gitModuleStore}.ts` | `src/app/(app)/git/__tests__/page.test.tsx`, `src/lib/runtime/githubBridge.test.ts` | **PASS** (2+3 = 5/5) |
| Single-Interface Unified Infinite Canvas (`CanvasView` + `UnifiedCanvasBar` + `UnifiedCanvasStudioPanels` + `unifiedFlowRunner` + `syncProjectCanvas`) | `frontend/src/app/canvas/[id]/page.tsx`, `frontend/src/components/CanvasView.tsx`, `frontend/src/components/canvas/{UnifiedCanvasBar,UnifiedCanvasStudioPanels}.tsx`, `frontend/src/lib/canvas/{syncProjectCanvas,unifiedFlowRunner}.ts` | `CanvasView.test.tsx`, `UnifiedCanvasBar.test.tsx`, `UnifiedCanvasStudioPanels.test.tsx`, `syncProjectCanvas.test.ts`, `unifiedFlowRunner.test.ts`, `canvas/[id]/page.test.tsx` | **PASS** (9+2+2+1+3+7 = 24/24) |
| Dual-Channel Actionable Inbox (`/inbox` + `/api/inbox` + `workspaceInboxFeed`) | `frontend/src/app/(app)/inbox/page.tsx`, `frontend/src/app/api/inbox/{route,_store}.ts`, `frontend/src/lib/notifications/workspaceInboxFeed.ts` | `inbox.test.tsx`, `coreApis.test.ts`, `coreApisCoverage.test.ts`, `notificationsApi.test.ts` | **PASS** (29+4+3+19 = 55/55) |
| Platform Module Consolidation (Nav `/git`, Settings/Credentials, Review+QA mock purge, Ops+Admin) | `frontend/src/lib/nav/registry.ts`, `frontend/src/app/(app)/{settings,review}/page.tsx`, `frontend/src/app/ops/page.tsx` | `registry.integrity.test.ts`, `registry.test.ts`, `settings/__tests__/page.test.tsx`, `qaPage.test.tsx`, `opsPage.test.tsx` | **PASS** (6+13+6+5+8 = 38/38) |
| Sidebar Branch Collapsible Task Cards (Level 5, Fallback + Authenticated Trees) | `frontend/src/components/run/ProjectRunTree.tsx` | `ProjectRunTree.test.tsx`, `SidebarProjectWorktreeNavigation.test.tsx` | **PASS** (18+2 = 20/20) |
| Phase N23 Miro+ComfyUI Unified Canvas Deepening (multi-port registry, async live/dry-run executor, checkpoint resume, incremental Digital Thread sync) | `flowNodeRegistry.ts`, `unifiedFlowRunner.ts`, `syncProjectCanvas.ts`, `CanvasView.tsx`, `UnifiedCanvasStudioPanels.tsx`, `canvas/[id]/page.tsx` | `unifiedFlowRunner.test.ts`, `syncProjectCanvas.test.ts`, `CanvasView.test.tsx`, `UnifiedCanvasBar.test.tsx`, `UnifiedCanvasStudioPanels.test.tsx`, `canvas/[id]/page.test.tsx` | **PASS** (5+1+9+2+2+7 = 26/26) |
| Phase N24 Jira-Grade `Cmd+K` Global Command Palette, `STAR-QL` & Task Delivery Evidence Panel | `starQl.ts`, `GlobalCommandPalette.tsx`, `AppShell.tsx`, `WorkItemDeliveryEvidencePanel.tsx`, `work-item/[id]/page.tsx` | `starQl.test.ts` + `tsc --noEmit` (0 src errors) | **PASS** (2/2) |
| Phase N25 Multica-Grade Issue-to-PR Autonomous Pipeline (no self-approval) & Swarm Live Cockpit | `issueToPrPipeline.ts`, `SwarmLiveCockpit.tsx`, `agents/page.tsx` | `issueToPrPipeline.test.ts` | **PASS** (2/2) |
| Phase N26 Orca Local Runtime Proxy/Git Status+Diff, Computer Use Kill Switch & Windows Release CI | `crates/star-api-rest/src/routes/runtime.rs`, `githubBridge.ts`, `git/page.tsx`, `computerUse.ts`, `local-runtime/page.tsx`, `.github/workflows/release-local-backend.yml` | `githubBridge.test.ts`, `computerUse.test.ts`, `git/__tests__/page.test.tsx`, `local-runtime/__tests__/page.test.tsx` | **PASS** (4+7+2+2 = 15/15; Rust CI release workflow pending push trigger) |
| Phase N27 Additive PostgreSQL/Neon `FORCE RLS` DDL Migration (`star_inbox_items`, `star_encrypted_provider_vault`) | `db/migrations/2026-12-26-inbox-and-vault.sql` | SQL DDL review (`FORCE ROW LEVEL SECURITY`) | **READY_FOR_DB_APPLY** (requires target Neon/PG credentials) |
| Unified Internal LangGraph Orchestrator (Contract → Worktree/Git → Canvas Sync → Runtime Agent / Computer Use → `human_gate` Interrupt → Inbox/Task/Swarm Cross-Surface Resume + No Self-Approval + CAS/SSE) | `starLangGraphOrchestrator.ts`, `langGraphModel.ts`, `issueToPrPipeline.ts`, `unifiedFlowRunner.ts`, `workspaceInboxFeed.ts`, `inbox/page.tsx`, `WorkItemDeliveryEvidencePanel.tsx`, `SwarmLiveCockpit.tsx`, `UnifiedCanvasStudioPanels.tsx`, `canvas/[id]/page.tsx` | `starLangGraphOrchestrator.test.ts`, `langGraphModel.test.ts`, `langGraphSync.test.ts`, `api/langgraph/__tests__/langgraph.test.ts`, `issueToPrPipeline.test.ts`, `unifiedFlowRunner.test.ts`, `syncProjectCanvas.test.ts`, `UnifiedCanvasStudioPanels.test.tsx`, `inbox.test.tsx` | **PASS** (4+5+2+2+2+5+1+2+29 = 52/52) |
| Commercial-Grade Security Hardening (SHA-256 Tamper-Evident Audit Chain, Secret/PII Redaction, `/api/security/audit`, Tenant-Isolated `/api/langgraph`+SSE & `/api/inbox`, `/api/magos` Lockout, HTTP Security Headers + CSP/HSTS, Edge Proxy & JWT `nbf`/`iat` Hardening, Rust Runtime Origin/Tenant Guard, Append-Only RLS+Trigger Audit DDL) | `securityAuditLog.ts`, `api/security/audit/route.ts`, `api/langgraph/*`, `api/inbox/*`, `api/magos/route.ts`, `api/agents/route.ts`, `api/rbac/roles/route.ts`, `next.config.js`, `proxy.ts`, `accountSession.ts`, `crates/star-api-rest/src/{lib,routes/runtime}.rs`, `db/migrations/2026-12-27-security-audit-chain.sql` | `commercialSecurity.test.ts`, `langgraph.test.ts`, `magos.test.ts`, `coreApis.test.ts`, `coreApisCoverage.test.ts`, `superAdmin.test.ts`, `starLangGraphOrchestrator.test.ts`, `userProfileSettingsClient.test.ts` | **PASS** (7+2+2+4+3+6+4+3 = 31/31) |

---

## 9. Benchmark Requirements Definition (`Miro` + `Jira` + `Multica` + `Orca` — Phase N23–N27)

To evolve STAR beyond baseline functional parity into an industrial-grade AI-native engineering OS that surpasses Miro, Jira, Multica, and Orca without increasing cognitive load, the following functional requirements (`FR-BENCH-*`) and acceptance criteria (`AC-BENCH-*`) are established and tracked in `docs/WBS.md` (Phase N23–N27).

### 9.1 Miro + ComfyUI Unified Infinite Canvas Requirements (Phase N23)

| Req ID | Requirement Summary | Acceptance Criterion | WBS |
|---|---|---|---|
| **FR-BENCH-001** | Every low-code node on the unified infinite canvas MUST support typed multi-input/multi-output ports (`if-else`, `switch`, `for-loop`, `merge`, `http`, `code`, `wait`, `ipa-skill`, `human_gate`), full per-node configuration persisted in `flow_config`, and named workflow template save/load. | **AC-BENCH-01**: Users can wire typed multi-port branches, edit and persist node configs, reload without data loss, and instantiate saved workflow templates on the same unified canvas. | N23.1 |
| **FR-BENCH-002** | Canvas flow execution MUST run real authorized Runtime Agent, HTTP, and verification adapters with live per-node streaming status, checkpoint resume on failed nodes, and execution replay; static topology checks MUST be explicitly labeled as dry-run only and NEVER report fabricated verification passes. | **AC-BENCH-02**: Executing a connected flow invokes real authorized executors/verifiers, streams per-node output logs, blocks acceptance on failed gates, and supports single-node checkpoint rerun. | N23.2 |
| **FR-BENCH-003** | The unified canvas MUST provide Miro-grade collaboration ergonomics: durable persistence of `canvasElements` + `canvasConnectors` (zero refresh loss), marquee multi-select, smart alignment guides, Frame presentation mode, connector editing/deletion, and live multi-user presence cursors. | **AC-BENCH-03**: All user-created elements & connectors survive page reload; multi-select move/align/delete, connector delete/recolor, and Frame slide navigation pass automated E2E tests. | N23.3 |
| **FR-BENCH-004** | Platform-wide Digital Thread synchronization MUST incrementally create, update, and prune canvas projections whenever projects, worktrees, GitHub repos/branches, work items, or agent assignments change anywhere in STAR — without injecting synthetic placeholder workflow nodes. | **AC-BENCH-04**: Creating/updating/deleting a task or GitHub branch from Kanban, Sprint, Defect, Chat, or `/git` updates the project canvas idempotently with accurate Agent↔Task and Branch↔Task links. | N23.4 |

### 9.2 Jira-Grade Planning, Query & Delivery Governance Requirements (Phase N24)

| Req ID | Requirement Summary | Acceptance Criterion | WBS |
|---|---|---|---|
| **FR-BENCH-005** | STAR MUST provide a global `Cmd+K` command palette, structured query filtering (`STAR-QL`: `project:`, `status:`, `assignee:`, `priority:`, `branch:`), saved filter views, and multi-select bulk task operations. | **AC-BENCH-05**: Users can search across entities from any route via `Cmd+K`, execute compound STAR-QL queries, persist custom views, and bulk-update status/assignee/priority atomically. | N24.1 |
| **FR-BENCH-006** | Agile & Waterfall planning views (`/kanban`, `/sprint`, `/defect`) MUST share a unified filter model and expose real burndown / cumulative flow charts, WIP limits, and directed task dependency (`blocks` / `blocked_by`) cycle detection. | **AC-BENCH-06**: Burndown/CFD metrics compute reproducibly from real store/DB transitions with visible denominators; WIP violations warn cleanly; cyclic dependencies are rejected. | N24.2 |
| **FR-BENCH-007** | Task card detail (`/work-item/[id]`) MUST embed live branch commits, code Diff preview, CI/test verification results, SHA-256 evidence attestations, and an append-only field-level activity log. | **AC-BENCH-07**: Opening a task card displays real branch commits, Diff hunks, latest verification evidence status, and immutable field transition history without leaving STAR. | N24.3 |
| **FR-BENCH-008** | Governance profiles MUST automatically attach risk-based Definition-of-Done checklists, enforce independent review (no self-approval), and escalate overdue blockers or review requests into `/inbox`. | **AC-BENCH-08**: High-risk tasks require independent reviewer approval before `done`; self-approval is denied & audited; SLA breaches surface actionable items in `/inbox`. | N24.4 |

### 9.3 Multica-Grade Multi-Agent Swarm Autonomy Requirements (Phase N25)

| Req ID | Requirement Summary | Acceptance Criterion | WBS |
|---|---|---|---|
| **FR-BENCH-009** | Assigning a task card to a bridged Runtime Bot MUST support an end-to-end Issue-to-PR autonomous loop: isolated Worktree/branch creation, minimal JIT contract compilation, sandboxed coding & deterministic test execution, GitHub PR creation, and human approval routing via `/inbox`. | **AC-BENCH-09**: End-to-end run produces a verified branch, passing test evidence, and a linked GitHub PR while blocking merge until authorized human approval. | N25.1 |
| **FR-BENCH-010** | `/agents` MUST provide a live Swarm Cockpit showing parallel agents, active file/resource leases, streaming execution summaries, token/cost budget meters, and one-click pause, takeover, kill, or model switch. | **AC-BENCH-10**: Concurrent multi-agent runs display live lease ownership, enforce token/time budgets with safe checkpointing, and allow immediate human takeover without corrupting worktrees. | N25.2 |
| **FR-BENCH-011** | Multi-agent orchestration MUST support role-separated A2A handoffs (Orchestrator → Executor → Independent Reviewer → Verifier) across heterogeneous local CLIs (e.g., Claude Code, Codex, Gemini) with strict separation of duties. | **AC-BENCH-11**: Reviewer role executes in an isolated context from the Executor; any attempt by an Executor to approve or certify its own output is rejected and recorded in audit logs. | N25.3 |
| **FR-BENCH-012** | Reusable engineering knowledge (ADRs, verified failure patterns, domain constraints) MUST follow a verified KCS lifecycle (extract → verify → scope → version → supersede) and be retrieved just-in-time with tenant isolation and prompt-injection scrubbing. | **AC-BENCH-12**: Unverified agent transcripts are never promoted automatically; superseded rules are excluded from active context; cross-tenant knowledge queries return zero foreign records. | N25.4 |

### 9.4 Orca-Grade Local Host Runtime, Git & Computer Use Requirements (Phase N26)

| Req ID | Requirement Summary | Acceptance Criterion | WBS |
|---|---|---|---|
| **FR-BENCH-013** | Local backend binaries (`star-api-rest.exe`) MUST be built reproducibly via CI with SHA-256 signed manifests covering all runtime endpoints (agent chat, Computer Use, GitHub bridge) and updated seamlessly via `start-local-backend.ps1`. | **AC-BENCH-13**: Local health probe verifies current version; all 5 Computer Use & GitHub bridge routes respond `200` on `http://127.0.0.1:8081` with strict JWT/tenant enforcement. | N26.1 |
| **FR-BENCH-014** | Local CLI Agent bridging (`/api/v1/runtime/agents/chat`) MUST use an interactive PTY + SSE/WebSocket streaming transport that inherits host proxy environment variables (`HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`) and supports graceful cancellation. | **AC-BENCH-14**: Local `claude`, `codex`, and `gemini` sessions stream incremental output in `<3s` TTFT without non-TTY buffering hangs and terminate cleanly on user cancel. | N26.2 |
| **FR-BENCH-015** | `/git` and the unified canvas Git inspector MUST support live local working-tree inspection and visual Git operations (`status`, hunk Diff, stage/unstage, commit, push/pull, commit graph, and IDE/terminal launch). | **AC-BENCH-15**: Users can inspect modified files and diffs, stage/commit/push changes, create branches, and inspect branch topology visually within STAR. | N26.3 |
| **FR-BENCH-016** | Agent Computer Use (VMIO MCP) MUST provide live screen frame preview, per-action audit replay, explicit human confirmation gates for sensitive windows/actions, and a global emergency Kill Switch. | **AC-BENCH-16**: Sensitive desktop actions pause for human confirmation; triggering the Kill Switch halts active VMIO execution immediately and records an audit event. | N26.4 |

### 9.5 Platform Persistence, Realtime Bus & Cognitive Load Measurement (Phase N27)

- **FR-BENCH-017 (Multi-Device Durable Persistence & FORCE RLS)**: Migrate `/api/inbox`, `/api/user/settings`, `routes/user_settings.rs`, encrypted provider credentials (replacing the 4 KB browser cookie cap), and canvas/project entities to PostgreSQL/Neon with `FORCE ROW LEVEL SECURITY` (`app.current_actor_id`, `app.current_tenant_id`).
- **FR-BENCH-018 (Realtime Event Bus)**: Deliver task, agent, PR/CI webhook, and conflict events over a transactional Outbox + SSE channel to `/inbox`, Kanban, Canvas, and the Sidebar tree within 2 seconds with idempotent consumption.
- **FR-BENCH-019 (Measured Cognitive Load & DORA Baseline)**: Track and report actual measured changes in interaction steps, agent context tokens per accepted task (target >=30% reduction), duplicate rule count (target >=50% reduction), and P50/P95/P99 latency without unmeasured claims.

---

## 10. Atomic Modular Decoupling & Cross-Module Collaboration Record (2026-12-27)

To prevent monolithic UI/backend drift and guarantee single-source-of-truth contracts across STAR's planes, the following atomic module boundaries and cross-module collaborations were consolidated and verified:

| Domain | Atomic Module(s) | Eliminated Duplication / Enforced Boundary | Verification |
|---|---|---|---|
| **Security & Tenant Auth** | `frontend/src/lib/security/requestAuth.ts`, `frontend/src/lib/server/pgSecurityBridge.ts`, `frontend/src/components/security/SecurityAuditChainPanel.tsx` | Unified canonical tenant scoping (`resolveCanonicalTenantId`), `(tenantId, actorId)` composite keys in `/api/analytics` & `/api/ops`, dual-mode Postgres RLS SQL port (`storageMode: "postgres" \| "memory"` disclosed honestly), and progressive-disclosure SHA-256 audit chain viewer inside `/ops` 审计 tab. | `nodeAdapters.test.ts`, `commercialSecurity.test.ts`, `coreApis.test.ts`, `opsPage.test.tsx` |
| **LangGraph & Canvas Flow** | `frontend/src/lib/langgraph/nodeAdapters.ts`, `frontend/src/lib/canvas/workflowTemplateStore.ts` | Single shared `evaluateConditionRule`, `runBoundedWait`, and SSRF-safe `validateControlledHttpUrl` used by both `starLangGraphOrchestrator.ts` and `unifiedFlowRunner.ts`; CAS-versioned `cancelStarLangGraphThread`; reusable named workflow template save/load (`FR-BENCH-001`). | `nodeAdapters.test.ts`, `starLangGraphOrchestrator.test.ts`, `unifiedFlowRunner.test.ts` |
| **Canvas Studio UI** | `frontend/src/components/canvas/CanvasFlowInspector.tsx`, `CanvasGitAgentInspector.tsx`, `UnifiedCanvasStudioPanels.tsx` | Decomposed 1,238-LOC monolith into atomic Flow / Git / Agent inspector modules; derived low-code palette templates directly from `FLOW_NODE_REGISTRY`. | `UnifiedCanvasStudioPanels.test.tsx` |
| **Task Evidence, Swarm & Kanban** | `WorkItemDeliveryEvidencePanel.tsx`, `SwarmLiveCockpit.tsx`, `frontend/src/components/board/KanbanBulkToolbar.tsx` | Embedded on-demand local Git Diff + field-level immutable audit timeline in `/work-item/[id]`; added concurrency/step budget meter & one-click thread cancel in `/agents`; wired STAR-QL + saved filter views + multi-select bulk actions into `/kanban`. | `KanbanBoard.test.tsx`, `KanbanSwimlaneView.test.tsx`, `tsc --noEmit` |
| **Local Runtime & Rust Backend** | `frontend/src/components/runtime/ComputerUsePanel.tsx`, `GithubBridgePanel.tsx`, `crates/star-api-rest/src/routes/runtime_host_bridge.rs` | Extracted Computer Use & GitHub Bridge panels out of `local-runtime/page.tsx` (-371 LOC); extracted 927-LOC host bridge endpoints (`list_local_agents`, `chat_with_local_agent`, VMIO Computer Use, GitHub CLI, safe local Git) out of `routes/runtime.rs` with zero import breakage. | `local-runtime/__tests__/page.test.tsx` (Rust native build via GitHub Actions `release-local-backend.yml`; local Windows `rustc 1.99.1` rlib cache crash disclosed) |
