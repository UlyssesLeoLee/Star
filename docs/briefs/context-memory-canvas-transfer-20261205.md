# Context, Memory, Transfer, and Canvas Task Node Design Brief

Date: 2026-12-05
Base: local `dev@70eb4dea674102d2a132dee661cda6d85c0a8bf3`
Owner: `/root` coordinates this isolated design lane.

## Deliverables

Create candidate v0.1 requirement, basic-design, detailed-design, and test-design documents at the paths registered for `codex/context-manager-design-20261205`. Define the Context Management UI and backend contracts, their interaction with the existing Memory Management module, task cards, Canvas, CLI/GUI/Runtime consumers, and measurable implementation gates. Do not edit WBS in this lane; a separate existing lane owns `docs/WBS.md`.

## User decisions and product behavior

- Default memory/context scope is the current actor's personal `user_global` scope, anchored to the immutable personal/home tenant solely for RLS. Actor-global memory is not team-wide memory.
- Authorized Task Cards for the same actor can consume actor-global references by default, with current owner authorization rechecked at each read/assembly/transfer. Team or project scoped items require their canonical owner authorization.
- Users can select a subset of memory or context for a Task Card exclusive scope. This creates a new target binding/revision with explicit review and lineage; it does not mutate or broaden the source ACL.
- Context is transient, bounded, source-attributed material assembled for an operation. Durable Memory is canonical retained information owned by Memory Owner. Context assembly does not silently store/promote memory.
- Users can transfer selected memory/context to another Runtime or Task Card. Require separate source-read and target-write authorization, consent, a visible bounded preview, operation-specific grants, cancellation/drain, and durable receipts. Preserve source provenance and do not transfer raw transcripts, hidden reasoning, credentials, browser cookies, or provider-private memory.
- Task Cards remain canonical WorkItems. A Canvas Task Card node is a reference/projection to the same WorkItem ID; Canvas owns node placement, task owner owns task facts, and node creation grants no task read/write permission. Denied or unavailable task refs render a non-disclosing placeholder.
- The Context Manager is available from global configurable app navigation outside Lane tabs. Task Card and Canvas context panels are consumers of the canonical managers/owners.

## Security, reliability, and performance

- Keep Memory Manager, Memory Owner, Context Manager, Context/Run owners, Task Owner, Canvas Owner, Source Owners, and Host/Runtime Broker as distinct boundaries. Managers orchestrate; canonical owners own authorization, facts, revisions, and receipts. No cross-owner direct table writes.
- Reuse versioned Memory/Context/Run contracts where sound. Do not reuse the legacy in-memory `/api/v1/memory` route as a production interface. Sandtree discovery metadata is not Host pairing or authorization.
- Use bounded source counts, item/byte/token budgets, concurrency, queues, caches and TTLs; fair per-actor scheduling; cancellation/drain and unknown-state handling. Cache keys must bind scope/owner generation, source revision, policy and profile digests, and hits must revalidate authorization.
- Benchmark retrieval ranking separately from answerability/abstention, citation support/completeness, write-back fidelity, cross-session continuity, ACL isolation, p50/p95/p99, ingest/index lag, CPU/RSS/storage/network/cost, backpressure, cancel and recovery. Establish Star baseline before numeric SLOs; do not copy GBrain results.

## Existing-source evidence supplied by parent

- Current parent Codebase Memory project STAR-D-Star reports ready, but its fast indexed snapshot is stale at generation 2026-11-15T15:38:24Z (41,379 nodes / 197,239 edges). check_index_coverage is available and best-effort: the context, LLM, Canvas REST, WorkItem and drawer source paths have metadata_changed; the frontend Canvas client is not_tracked; docs/ and db/migrations/ are excluded subtrees. These are coverage signals, not completeness proof.
- Direct source reads in the current lane confirmed ContextCommandPort/ContextQueryPort with InMemoryContextService, mock/local ContextBuilder implementations, the existing Canvas WorkItem reference path, and a Task Card drawer without a Context tab. Candidate Context documents remain untracked in this isolated worktree and are not in dev or the graph index.
- Use current graph results only as structural leads; read source directly for material claims and disclose stale or excluded coverage. Do not infer that current in-memory context services or Canvas elements implement the requested flow.

## Traceability proposal

Use FR-CM-001..013 / AC-CM-01..13 for source catalog, context profiles/assembly, global defaults, explicit Task Card sharing/private narrowing, transfer, provenance/consent, authorization/revocation, Canvas Task Card node projection, UI, performance/recovery, generation-bound commit fences, five-level budget admission, and idempotent Memory/Task reference-binding saga. Durable Memory promotion remains a separate Memory Owner operation with separate explicit approval/current authorization. Propose Memory follow-up FR-MM-016..017 / AC-MM-13..14 for global default availability and owner-mediated transfer/scope narrowing. Current WBS already contains Agent Harness parent 7.8 and Task Card Shared Memory UI row 8.7.9; the proposed Context Manager linkages to those existing rows still await WBS-owner confirmation. Context phase rows 6.8.1..6.8.8 and new consumer rows 8.5.4, 8.7.12, 8.7.13 and 9.17 are proposals, not current integrated WBS rows. This brief does not modify WBS.

## Out of scope for these design files

Do not mark production OAuth, provider adapters, Host pairing, Windows Sandbox, PostgreSQL/RLS, Canvas TaskCard node, Memory Manager, Context Manager, or performance acceptance as implemented. Do not claim GBrain code or scores were copied or verified in Star. All new acceptance criteria begin `OPEN / NOT_RUN`.
