# Brief: task-card-agent-harness-research-20261204

**Agent**: explorer
**Phase**: task-card-agent-harness-research
**Created**: 2026-12-04 17:29:52

---

# Brief: task-card-agent-harness-research-20261204

**Role:** research worker
**Lane:** `codex/task-card-harness-research-20261204`
**Worktree:** `D:\Star\.worktrees\task-card-harness-research-20261204`
**Base:** `dev@697894162ded089c46b54c6302355089af1874aa`

## Objective

Research first-party documentation and source for T3 Code, Orca, Windows Sandbox, and Star's Sandtree / Runtime boundaries. The user wants Star to compose existing agent harnesses, not replace them. A Task Card should offer independent Agent CLI, Agent GUI, Runtime, and Memory surfaces: Runtime can select local Hyper-V Windows Sandbox or a paired computer, while Star's independent Memory management module provides the canonical source registry, provenance, consent and retrieval path shared by Runtime/CLI/GUI.

## Existing Star evidence supplied by the parent

- `WorkItemDetailDrawer` currently declares `details`, `cli`, `comments`, and `history` tabs.
- `TaskCardCommand` is a command input/handoff surface. Its current honest badge says execution is not integrated and content only reaches chat until a host agent gateway is connected.
- The drawer calls the terminal REST surface with preview fallback. Do not present preview or terminal text buffering as an executable agent harness.
- Agent execution already has versioned provider references, execution profiles, signed task execution grants, task/worktree context, and a verifier path.
- Memory contracts include a `TaskCard` scope and exact Run snapshots. Any shared context must remain owner-authorized, scoped, versioned, and attributable; do not copy raw provider transcripts by default.
- `crates/sandtree-core/src/model/resource.rs` uses a general `Sandbox` resource kind and provider-declared capabilities; the model is not an authorization or Memory Owner.
- `crates/domain-local-runtime/src/task_execution.rs` defines a Runtime Worktree binding and fixed server-owned launch profile; `crates/sandboxd/src/backend/windows.rs` is a Windows process/Job Object sandbox backend, not a Hyper-V Windows Sandbox lifecycle adapter.
- Current source checks found the listed runtime/model files identical between local `dev@0e74769c` and this research lane HEAD. Codebase-memory coverage returned `no_recorded_issue` with `freshness=metadata_changed` and `read_source_and_reindex`; source was read directly. Coverage is best-effort and not proof of completeness.
- Windows Sandbox product facts must be tied to current Microsoft Learn sources and Windows version/edition capability gates. Do not infer a usable multi-instance/remote API from a UI probe or a `ResourceNode`.

## Research instructions

1. Use first-party product documentation, official source repositories, or official protocol specifications only. Record exact URLs and cite every factual product claim inline.
2. Resolve the identity of “T3 Code” and “Orca” only as far as official sources support it. If either name is ambiguous, show the ambiguity instead of guessing.
3. Compare only integration-relevant capabilities: opening a provider CLI/TUI, opening its GUI, attaching a task/worktree context, supported automation/API boundaries, provider-owned memory/context, and documented embedding/deep-link constraints.
4. Separate documented facts from design inference. Do not claim private implementation details or unsupported memory synchronization behavior.
5. Recommend a Star composition model that preserves each provider's own harness while Star remains canonical for Task Card/Worktree binding, actor authorization, execution profile/policy, Host/Runtime authorization, and independent Memory manager mediated context. Sandtree is resource/capability discovery/orchestration; it does not own authorization, canonical Memory, or cross-runtime messaging.
6. Research the local Windows Sandbox target and paired-computer Runtime design. Include disposable state, version-specific CLI/edition/instance limits, default network/clipboard, mapped-folder risks, channel pairing, per-operation grants, runtime generation, current owner checks, egress/budgets, cancel/drain/recovery and independent validation. Distinguish these Agent Runtime targets from Multipass/K3s Linux Infrastructure reservations.
7. Treat GBrain only as a comparison pattern for Memory management/performance. Do not claim its capabilities without cited primary sources, reuse its storage/authorization facts, or use it as Star's canonical owner. Record that a separate Memory design lane must verify the exact comparator and metrics.
8. Write findings only to `docs/research/agent-harness-composition-20261204.md` and this brief. Do not change source, WBS, requirements, design, automation script, or provider configuration in this research lane.
9. Before handoff, run `py -3 scripts/automation/task_card_harness_research.py --preflight --report-check` and `git diff --check`; report the exact result. Do not commit, rebase, merge, push, or clean up; return the lane to the parent for review.

## Acceptance

- At least two official, directly relevant source links are included.
- Every product-specific statement has a nearby inline citation.
- The report distinguishes documented facts, Star evidence supplied above, and design inference.
- Ambiguity, unsupported provider features, and requirements for a later adapter proof are explicit.
- Microsoft Windows Sandbox version, configuration, ephemeral state and one-instance facts are linked to official Learn pages and not treated as stable across all Windows releases.
- Sandtree's resource graph/capability set, current Star Runtime contracts, Windows process sandbox backend, and Multipass/K3s Infrastructure plane are accurately separated with source paths/line numbers.
- Runtime/CLI/GUI use the independent canonical Memory management module/Memory Owner path; GBrain is a comparison target only.
- The report identifies missing evidence for a real Windows Sandbox lifecycle adapter, paired remote-host channel, Sandtree-to-Memory retrieval bridge, and Task Card Runtime surface without claiming repository-wide completeness.
- The research lane does not claim a provider is integrated or production-ready.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
