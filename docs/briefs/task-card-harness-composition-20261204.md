# Brief: task-card-harness-composition-20261204

**Agent**: worker
**Phase**: task-card-harness-composition
**Created**: 2026-12-04 18:56:39

---

## Objective

Define and record the requirements, basic design, detailed design, test design, and main WBS work items for composing external Agent harnesses from a Task Card. The product must expose distinct Agent CLI and Agent GUI tabs and a shared-memory surface while Star remains the authority for Task/Worktree binding, actor authorization, capability policy, resource budgets, and Memory Owner mediated context. Star composes provider harnesses; it does not replace their native CLI, GUI, or provider-owned session state.

## User decisions and product contract

- A Task Card is a Branch child and opens as a closeable child window inside Backlog.
- The main navigation order is Project, Lane, Worktree, Branch. Lane is a product management layer independent of a remote Branch identity.
- The CLI inherits the selected Lane/Worktree context. A local preview or terminal text buffer is not an Agent execution session.
- The Task Card needs Agent CLI and Agent GUI tabs, plus an explicit shared-memory view so multiple provider sessions can exchange Star-approved context.
- Use neutral provider labels in the Star UI. T3 Code and Stably Orca are research examples, not selected or integrated providers.
- The goal is to combine existing agent harnesses, not replace them.
- Task Card memory is isolated from sibling Task Cards and Canvas. Cross-scope memory requires an explicit allowlist and current owner authorization.
- The user-global scope is actor-owned and uses the immutable personal/home tenant only as its storage RLS anchor; that anchor grants no access. Do not include user-global memory in a Task Card context by default.
- Provider-owned credentials and native memory remain provider-owned. Star stores credential references, not provider secrets, and shares only bounded, attributable, explicitly authorized context.
- Agent-generated memory is a proposal. An Agent cannot approve its own proposal. User-global preferences require explicit human confirmation by that actor.

## Evidence supplied

- Read the accepted research report at docs/research/agent-harness-composition-20261204.md. Distinguish first-party product facts from design inference and keep its source URLs near any product-specific claim.
- Parent CodeGraph evidence from dev@69789416 shows WorkItemDetailDrawer has details, cli, comments, and history tabs. Its CLI currently uses a terminal REST surface with a preview fallback.
- TaskCardCommand is an input and handoff control; its UI states that Agent execution is not integrated.
- Rust Agent execution already has versioned provider references and execution profiles, signed task grants, task/worktree binding, and validation concepts.
- Memory contracts include TaskCard scope and an exact Run snapshot. Memory source review and target DB evidence remain incomplete.
- Codebase-memory MCP returned Transport closed; graph coverage is UNKNOWN. CodeGraph evidence came from the root dev checkout, so any lane-local source change must be checked directly.

## Owned paths

- docs/briefs/task-card-harness-composition-20261204.md
- docs/requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md
- docs/basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md
- docs/detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md
- docs/test-design/TD-AGENT-HARNESS-COMPOSITION-001.md
- docs/WBS.md
- scripts/automation/task_card_harness_composition.py

This lane does not own docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md because MAGOS reports an existing Google design lane claim. Do not edit, release, or override that claim. The detailed WBS file will be synchronized after that lane is integrated or released.

## Required work

1. Complete the SRS with FR-AHC-001 through FR-AHC-010, AC-AHC-01 through AC-AHC-08, privacy/security requirements, and traceability. State that provider availability is capability-driven and no provider is integrated by this document.
2. Complete basic and detailed designs for provider identity/profile pinning, Task/Run/Worktree binding, CLI session attach, GUI in-app/external companion modes, provider capability checks, authorization refresh, bounded context packets, Star Memory Owner exchange, receipts, cancellation/revocation, failure states, and resource limits.
3. Treat GUI interaction as a separately authorized capability. A supported embedded URL or external companion launch must come from a trusted provider adapter; do not accept arbitrary URLs, infer security from iframe loading, inject browser cookies, or bypass Star Hook/sandbox policy.
4. Define shared memory as Star-owned, scope-authorized memory references and explicit candidate proposals. Do not copy raw provider transcripts, hidden reasoning, provider credentials, or provider-private memory by default. A provider import/export capability must carry source identity, revision/digest, actor, target scope, and review state.
5. Update docs/WBS.md with design and implementation subitems under Task Card/Agent execution. Mark only the research/design work complete after files and traceability checks pass. Keep provider CLI/GUI integration, Memory Owner production path, PostgreSQL/RLS/grants, OAuth, Runtime sandbox, and AC acceptance OPEN or NOT_RUN unless this lane produces real evidence.
6. Complete the purpose script with --preflight, --prepare-dispatch, --contract-check, and --self-test. It must run with Python standard library only, validate the lane identity and requirement/acceptance traceability, and use scripts/automation/dispatcher.py to render the durable brief before any subagent dispatch.

## Hard constraints

- Do not edit source files in the dirty task-card-cli-layout-20261202 worktree. Preserve all its staged, unstaged, untracked, and ignored content.
- Do not integrate or claim support for a provider without a concrete versioned adapter, security/profile proof, real session lifecycle, and provider-specific acceptance evidence.
- Do not create a general host-shell bridge or let GUI automation bypass current actor authorization, capability grants, native HookSet, sandbox, cancellation, or independent validation.
- Do not move source-owner, Project-owner, or Memory-owner authority into a frontend snapshot or provider session.
- Keep all external database, deployment, OAuth, provider credentials, target GUI, runtime sandbox, and production acceptance evidence OPEN/NOT_RUN when not actually observed.
- Do not use competitor branding in Star product UI copy; product/provider-specific names may appear in research and adapter configuration where truthful.

## Validation

Run from this lane:

1. py -3 scripts/automation/task_card_harness_composition.py --preflight --contract-check
2. py -3 scripts/automation/task_card_harness_composition.py --prepare-dispatch
3. py -3 scripts/automation/task_card_harness_composition.py --self-test
4. git diff --check
5. C:\Users\leo19\.codex\skills\CypherGraph-Guardian\skill\cypher-graph-guardian\scripts\cgg_guard.py --changed --stamp

Report each command and exit status. Do not run provider installation, OAuth, target database migration, external GUI automation, or deployment.

## Completion criteria

The lane is ready only when all seven owned paths have been reviewed, every FR and AC maps through SRS/BD/DD/TD/WBS, the WBS labels design evidence separately from implementation gates, the purpose script passes its checks, the graph header is stamped and valid, the diff is clean, and the worktree is clean after an attributable commit.

Commit with author Ulysses <ulysses@mavis.local>. The commit message must cite scripts/automation/task_card_harness_composition.py and this brief path. Do not rebase, merge, push, release, or clean up the lane; the parent integrator owns review and integration.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
