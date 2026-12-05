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

Research first-party documentation and source for T3 Code and Orca integration patterns that can inform Star's Task Card external-agent workspace. The user wants Star to compose existing agents and their harnesses, not replace those harnesses. A Task Card should eventually offer the selected agent's CLI and GUI plus Star-mediated memory/context sharing.

## Existing Star evidence supplied by the parent

- `WorkItemDetailDrawer` currently declares `details`, `cli`, `comments`, and `history` tabs.
- `TaskCardCommand` is a command input/handoff surface. Its current honest badge says execution is not integrated and content only reaches chat until a host agent gateway is connected.
- The drawer calls the terminal REST surface with preview fallback. Do not present preview or terminal text buffering as an executable agent harness.
- Agent execution already has versioned provider references, execution profiles, signed task execution grants, task/worktree context, and a verifier path.
- Memory contracts include a `TaskCard` scope and exact Run snapshots. Any shared context must remain owner-authorized, scoped, versioned, and attributable; do not copy raw provider transcripts by default.
- Codebase-memory MCP returned `Transport closed`; coverage is UNKNOWN. CodeGraph is indexed at the root checkout only and may not reflect lane-local changes.

## Research instructions

1. Use first-party product documentation, official source repositories, or official protocol specifications only. Record exact URLs and cite every factual product claim inline.
2. Resolve the identity of “T3 Code” and “Orca” only as far as official sources support it. If either name is ambiguous, show the ambiguity instead of guessing.
3. Compare only integration-relevant capabilities: opening a provider CLI/TUI, opening its GUI, attaching a task/worktree context, supported automation/API boundaries, provider-owned memory/context, and documented embedding/deep-link constraints.
4. Separate documented facts from design inference. Do not claim private implementation details or unsupported memory synchronization behavior.
5. Recommend a Star composition model that preserves each provider's own harness while Star remains canonical for Task Card/Worktree binding, actor authorization, execution profile/policy, and Memory Owner mediated context. Include limits and unverified questions.
6. Write findings only to `docs/research/agent-harness-composition-20261204.md`. Do not change source, WBS, requirements, design, or provider configuration in this research lane.
7. Before handoff, run `py -3 scripts/automation/task_card_harness_research.py --preflight --report-check`, `py -3 scripts/automation/task_card_harness_research.py --self-test`, and `git diff --check`. Do not push. Commit only the owned brief, research report, and purpose script; commit message must cite `scripts/automation/task_card_harness_research.py` and this brief path.

## Acceptance

- At least two official, directly relevant source links are included.
- Every product-specific statement has a nearby inline citation.
- The report distinguishes documented facts, Star evidence supplied above, and design inference.
- Ambiguity, unsupported provider features, and requirements for a later adapter proof are explicit.
- The research lane does not claim a provider is integrated or production-ready.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
