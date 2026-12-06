# DD-CONTEXT-MANAGEMENT-001 — Context 管理详细设计

> 版本：v0.4，2026-12-06；状态：Draft / 逻辑合同候选。AC-CM-01..13 全部 OPEN / NOT_RUN；target owners、durable stores、Memory/Runtime integrations 和 Canvas/Task UI 均未在本 lane 验收。

## §0 设计依据与限制

最初的 Context 源码核对固定在 local dev@70eb4dea674102d2a132dee661cda6d85c0a8bf3；以下实现状态主张仅代表该审计基线，不推断后续代码变化。D-Star graph tool 的 indexed snapshot 是 fast generation 2026-11-15；材料路径显示 metadata_changed，docs 被排除，故 graph freshness/coverage 一律 UNKNOWN。以下材料主张来自该基线的直接源码读取与 bounded rg 查询，不是对所有部署/数据库/服务的完整审计。

直接核对到的材料：

- domain-context 当前 ContextPacket 包含 tenant/project/work_item/worktree/agent_session、intent/objective、Scope、分桶项、Provenance、token budget 和 lock_version。ContextCommandPort/QueryPort 是领域接口；当前 InMemoryContextService 使用 InMemoryContextRepository。
- create_context_packet 进行 actor tenant 与命令 tenant 相等检查；该检查本身不是 canonical Project/Task/Worktree ACL/currentness 验证。scoped rg 在 crates 范围内找到的 ContextRepository 实现为 InMemoryContextRepository。
- domain-llm ContextBuilder 目前有 mock embedding/local index implementations；不得把该 trait 或 in-memory search 作为 owner-authorized Context Manager。
- Canvas 的现有 generic create_element 路径保存 work_item_card typed entity_ref 并验证 work-item:read/current Worktree link；前端已有 linkExistingCanvasWorkItem。专用 create_work_item_on_canvas 是另一个创建新 Task Card + node 的事务路径。
- 当前 WorkItemDetailDrawer 的 tab type 不含 Context；新增 Context tab 仍是未实现需求。
- 旧 Context/Memory DTO 与操作思想可复用，但 ContextPacket 本身无版本 envelope，需建立稳定 V1 cross-module contract。

## §1 外部接口与版本化 DTO

### 1.1 ContextManagerV1

所有输入忽略 UI 提供的 actor authority，actor 从已验证会话注入。Manager 最小外部 interface：

| Operation | Request | Result | 约束 |
|---|---|---|---|
| assemble_v1 | target_ref, purpose, profile_ref, explicit source allowlist, ContextBoundsV1, idempotency_key | ContextAssemblyV1 | 先完成 target/source/Memory Owner auth，再查询；不授权则不返回 items。 |
| preview_transfer_v1 | assembly_ref, target_ref+generation, selected_item_refs, purpose | ContextTransferPreviewV1 | 无 egress；经 canonical target owner 解析并固定 target binding revision，精确固定 source/target/profile/consent summary 与 byte/token total。 |
| commit_transfer_v1 | preview_ref, exact preview digest, actor approval receipt, operation grant refs, idempotency_key | ContextTransferReceiptV1 | 重新授权来源和目标；接收方在自身事务提交 exact snapshot/binding 才能 accepted。 |
| cancel_transfer_v1 | transfer_id, idempotency_key | ContextTransferReceiptV1 | 取消以 source/target/Run/Runtime receipts 对账；unknown 不能改报 canceled。 |
| get_receipt_v1 | operation_id, current actor | ContextTransferReceiptV1 / owner-authorized not_found/unknown | 只查询可见且有权的 operation。 |

Profile CRUD、Task Card binding、Canvas element 和 Memory owner commit 分别经各自 canonical owner，不由此接口统一写入。接口返回的 citation/owner receipt reference 不等于有权继续读取对应正文。

### 1.2 Versioned records

| Record | Minimum fields |
|---|---|
| ContextProfileRefV1 | profile_owner_id, profile_id, revision, digest, policy_version; owner auth/currentness receipt reference。 |
| ContextBoundsV1 | max_source_count, max_items, max_bytes, max_tokens, max_parallelism, deadline, TTL, cache limit, and an explicit finite budget for each applicable Project/Worktree/Run/Agent/Plugin scope; every value finite and profile-versioned. |
| ContextAssemblyV1 | assembly_id, target identity+generation, Context epoch/fence, profile ref+digest, exact item refs, per-item source owner/resource/revision/generation/digest, MemoryRefV1 refs where applicable, source/Memory Owner receipt refs, privacy labels, content digest, budget accounting, freshness/completeness, created/expiry, cancellation/status receipt. |
| ContextTransferPreviewV1 | operation id, source assembly digest, exact selected items/source refs, target kind/id/generation, expected_target_binding_revision returned by the canonical target owner, source-read and target-write receipt refs, operation-purpose consent refs, profile/policy digest, content digest, bounds, expiry, requires_user_confirmation and preview_digest. The canonical preview_digest hashes the preceding preview facts, excluding itself and any later approval receipt; approval, one-use grants and commit fences bind this digest. |
| OwnerCommitFenceV1 | owner_id/kind, owner_generation, permission_epoch, operation/idempotency identity, actor/session_generation, exact source resource/revision/digest or exact target id/generation/revision, policy/profile digest, preview/payload digest, finite expiry, one-use state and owner receipt. Source/target owners create and settle their own fences in their own transactions. |
| ContextBudgetReservationV1 | scope_kind (Project/Worktree/Run/Agent/Plugin), scope_id+generation, operation/idempotency identity, reserved byte/token/item/concurrency/time units, policy/profile digest, finite lease, settlement state and owner receipt. Each scope owner writes only its own reservation facts. |
| ContextTransferSnapshotV1 | immutable transfer_id + idempotency identity, source revision refs/digests/lineage, minimized content bytes or reference-only grant, exact target identity/generation/expected_target_binding_revision, target profile revision, source/target receipts and commit-fence refs, purpose, consent ids, profile digest, expiry and payload digest. |
| ContextTransferReceiptV1 | operation id/status, exact source digest, exact target id/generation/revision, receiver durable receipt reference, source/target authorization and commit-fence receipt references, profile/policy digests, timestamps, bytes/tokens, retries/cancel/drain/reconcile state and partial/unknown reason. |

MemoryRefV1 is reused as defined by Memory contracts; Context never fabricates a MemoryRef or copies its authorization. Source owner revisions remain in source owner refs. Origin metadata supplements, but does not replace, MemorySourceRefV1 or owner receipts. Legacy ContextPacket is not wire-compatible merely because it has a lock_version.

### 1.3 Owner commands and receipts

- Context Owner commands: resolve profile/current revision, authorize assembly purpose, commit bounded assembly manifest with CAS, advance epoch/fence on exclusion/source event, query its own receipt and emit its own Outbox.
- Task Owner commands: resolve existing WorkItem/current Worktree binding, authorize task read/write, commit context profile/ref binding revision with expected WorkItem revision and idempotency receipt.
- Memory Owner commands: authorize actor's user_global and exact task/project scope MemoryRefs, return source/target currentness receipts, prepare an inert target binding, activate only after a current Task Owner receipt, and revoke/expire failed preparations. Target binding capabilities are proposed and not present in current Memory docs/API.
- Project/Worktree/Run/Agent/Plugin scope owners: reserve and settle finite per-operation budgets in their own transactions, returning generation-bound idempotent receipts. Missing capacity/currentness at any applicable level blocks source retrieval, Run dispatch or transfer.
- Run Owner commands: pin exact context+memory refs/profile/digests/budgets, revalidate before dispatch/resume/effect commit, persist cancel/drain receipt.
- Canvas Owner commands: authorize current Canvas, create element with typed entity_ref, verify current ref/link on resolve; Task Owner remains the source of task facts.
- Host/Runtime Broker commands: resolve paired runtime identity/generation, authorize target write/capability, accept immutable snapshot under idempotency identity, return target revision/digest/receipt; Sandtree discovery is not a pairing/grant.
- Source Owners return current revision and read receipts for a requested source field/visibility. Before delivery, every source and target owner also serializes the one-use operation fence against revoke/ACL generation advance. Manager and adapters do not derive actor ACL.

No operation creates a distributed transaction. Each owner writes its own facts and Outbox; consumers apply through own Inbox/dedupe/checkpoint. Receipt gaps leave the operation pending/partial/unknown. Reads and user-visible outcomes reauthorize current actor on each call.

### 1.4 HTTP route proposal for UI consumers

These routes are proposed Context Manager facade contracts, not existing endpoints. Actor authority comes from the authenticated session and is never accepted from the request body.

| Route | Purpose | Canonical write / authority |
|---|---|---|
| GET /api/v1/context/profiles?target_kind=&target_id= | List profiles visible to this actor for an authorized target. | Context/Profile Owner; target owner authorizes binding. |
| GET /api/v1/context/profiles/{profile_id} | Read one profile after current authorization. | Context/Profile Owner. |
| POST /api/v1/context/profiles | Create a versioned profile in the caller's authorized profile scope. | Context/Profile Owner transaction and receipt. |
| PATCH /api/v1/context/profiles/{profile_id} | CAS-update with expected_revision and stable idempotency key. | Context/Profile Owner transaction and receipt. |
| GET /api/v1/context/assemblies?target_kind=&target_id= | List authorized assembly metadata and receipts. | Context Owner. |
| GET /api/v1/context/assemblies/{assembly_id} | Read exact assembly after current source/target reauthorization. | Context Owner; Memory/Source owners reauthorize item refs. |
| POST /api/v1/context/assemblies | Assemble one bounded request from profile_ref, target_ref, purpose and explicit source allowlist. | Manager orchestration; Context Owner stores manifest; Memory/Source owners authorize reads. |
| POST /api/v1/context/transfers/previews | Build a no-egress preview bound to the exact source assembly and the target owner's current generation and binding revision. | Manager orchestration; source and target owners issue receipt refs; expected_target_binding_revision is read from the target owner, never trusted from the caller. |
| POST /api/v1/context/transfers | Commit one user-approved exact preview with operation grants and idempotency identity. | Manager orchestrates; receiver owner commits target revision and owns durable acceptance receipt. |
| GET /api/v1/context/transfers/{transfer_id} | Reconcile/read status and owner receipt refs. | Context Owner receipt, subject to current actor authorization. |
| POST /api/v1/context/transfers/{transfer_id}/cancel | Request cancellation/drain for an existing transfer. | Context/Run/receiver owners commit their own cancellation receipts. |
| POST /api/v1/context/targets/task_card/{id}/bindings | Attach selected refs/assembly to an existing canonical Task Card after exact preview, grants, approval and expected Task revision. | Manager orchestrates; Task Owner CAS-commits binding; Memory Owner separately authorizes selected MemoryRef binding. Durable Memory promotion is a separate operation, outside this route, with separate explicit approval/current authorization. |

Write requests carry target identity/generation and expected target binding revision from a current target-owner receipt, profile/ref revisions, exact source item refs, preview digest, expected owner revisions, opaque authorization/consent receipt references, purpose, finite hierarchical budget, expiry and stable idempotency key. The trusted Manager obtains owner-issued fence and reservation references; clients cannot supply them as proof. Requests do not accept caller-supplied actor authority or raw bearer/grant secrets. Source-preview fields include owner/resource/revision/generation/digest/scope/origin, sensitivity/visibility, freshness/completeness, lineage and owner receipt refs. Target-preview fields include kind/id/generation, target-write receipt reference, accepted data classes and expected target binding revision. Preview fixes exact item/byte/token totals and payload digest; commit rejects any changed source, target generation/revision, policy or digest. Receiver receipts return accepted revision/digest and status, not secret grant material.
## §2 Authorization and assembly algorithms

### 2.1 Scope resolution order

1. Resolve authenticated actor and session generation from the trusted session. Resolve immutable home-tenant anchor via Identity Owner for user_global RLS; do not use tenant context as authority.
2. Resolve target canonical owner and current identity/revision. For Task Card targets require the existing canonical WorkItem ID and current Project/Worktree bindings.
3. Resolve Context Profile through Context/Profile Owner and check actor authorization/current profile revision.
4. Build candidate sources: same-actor user_global MemoryRefs by default; current Task Card private refs only via Task Owner + Memory Owner current grant; explicitly selected scopes only with each canonical owner receipt. Exclude sibling Task Card private refs by default.
5. Ask each Source Owner/Memory Owner for current exact revision and read receipt before content/index retrieval. Unknown or missing capability blocks that partition before retrieval.
6. Apply profile allowlist, sensitivity/visibility/retention, source freshness, derived data dependencies and privacy filters. Source priority/score affects ordering only.
7. Build bounded immutable ContextAssemblyV1; include every item’s provenance and freshness, completeness and whether content was omitted. Empty result plus incomplete source cursor/index is partial/unknown, never “no context”.
8. Before Run/Runtime use, Run/Host owner revalidates current authorization and pins/accepts exact assembly digest, refs, profile and budget. Cache hit repeats required authorization/currentness checks.

### 2.2 Context assembly determinism

The same request identity and exact source/profile/owner generations produce a deterministic item ordering and content digest. Inputs include profile digest, target owner generation, source identity/revision/digest, MemoryRef revision/digest/lineage, visibility, sensitivity, language/priority, bounds and policy version. If any input generation changes, recompute with a new assembly identity; do not mutate a pinned snapshot.

The Context Manager may maintain a bounded TTL cache keyed by actor id, target id+generation, profile and policy digest, exact refs/revisions, Memory owner fences, permission generation and source cursor/generation. Every hit revalidates all current owner receipts before release. Revocation creates a fence before eventual cache deletion; cache purge alone is not a source owner recall receipt.

## §3 Global default, private selection and Memory owner extension

By default, an authorized Task Card assembly includes the current actor's own user_global refs through Memory Owner. This does not expose all actor or team data: each reference must be current for actor and target capability. Team and Project scopes stay separately allowlisted and authorized. Sibling task_card private refs are not inherited by other cards.

Task-private selection is a Task Owner binding of a selected exact ref set / profile revision. The Memory Owner must authorize a target-limited binding or approved Memory revision; the Task Owner then CAS-commits its own binding to that result. Preserve original source refs/revisions and content digest in lineage. Changing the target binding cannot change source scope, target task's canonical facts, or source ACL. If the owner contract is missing, offer preview only and keep the commit control disabled.

Proposed Memory follow-up for its document owner:
- FR-MM-016 / AC-MM-13: same-actor user_global MemoryRefs available by default to an authorized Task Card, with immutable home tenant used only as RLS anchor and sibling task-private refs excluded.
- FR-MM-017 / AC-MM-14: explicit selected ref/Context binding into target Task Card uses owner-controlled new target revision, separate source-read/target-write receipts, review and lineage with no source ACL mutation.
These IDs require cross-document acceptance by Memory SRS/BD/DD/TD and main WBS; they are not changes to shared Memory documents in this lane.

## §4 Provenance, privacy and egress policy

Each assembly item has: item_type, source_origin, source owner/resource, source revision/generation, exact digest, owner receipt ref, scope, visibility, sensitivity, retention, selected-by actor or policy, inclusion reason, profile/Policy digest and freshness/completeness. Memory items retain MemoryRefV1 and MemorySourceRefV1 without duplicate or altered lineage.

The egress evaluator checks:
1. source purpose/read grant and exact current revision;
2. destination kind/id/generation and its accepted data classes;
3. operation-specific user consent covering this exact preview/payload digest;
4. secret and sensitive classifier result, visibility and retention;
5. max bytes/tokens/items/deadline, tenant/actor budget and provider contract;
6. exact receiver snapshot digest and idempotency identity.

Disallowed fields are removed only if a named, tested minimizer yields a new digest and the preview is regenerated. Otherwise reject. Never silently redact after approval. Full chat/CLI/GUI/Runtime transcripts, chain-of-thought/hidden reasoning, cookies, credentials, secret environment values, provider-private memory and arbitrary screen capture are denied by default.

## §5 Transfer state machine and receiver snapshot

### 5.1 Operations

Preview is side-effect free. The user confirms an exact preview digest for one target and purpose. The digest includes target identity, owner generation and expected target binding revision. Operation grants are one-use/limited-use and bound to actor/session generation, source refs/revisions and permission epoch, target identity/generation/revision, payload digest, hierarchical budget, expiry and cancellation policy. A target generation or binding revision change after preview/approval invalidates that preview and its grants; the user must receive and approve a new preview. The Manager's final recheck is not the commit linearization point. Immediately before receiver invocation, source and target owners each create a durable commit-fence reservation in their own transaction, serialized against revoke/ACL generation advance. If revoke or target CAS wins first, fence acquisition fails and no receiver call occurs. If a fence reservation wins first, a later revoke is pending until receiver commit or cancellation/drain is reconciled; it cannot be acknowledged as complete while the transfer is unresolved. The receiver consumes the exact one-use source/target fence refs in its own target CAS at the expected target binding revision and returns the durable receipt used to settle them. Granting read for the source does not grant write at target; granting Runtime egress does not create a persistent Memory/Task Card binding.

### 5.2 Task Card receiver

For Task Card → Task Card or Runtime → Task Card:
1. Source Task/Runtime/Memory owners issue exact source-read receipts.
2. Target Task Owner verifies current target WorkItem, actor write/review capability and returns the current target binding revision for the preview. Memory Owner separately authorizes any selected MemoryRef binding and may create a prepared, inert, non-readable reference binding under the operation identity. Durable Memory promotion is outside this Task binding flow and requires its own Memory Owner operation, explicit approval and current authorization; transfer consent is insufficient.
3. Context Manager sends a ContextTransferSnapshotV1 with exact minimized item bytes/refs, digest, lineage, operation grants and source/target commit-fence refs.
4. Target Task Owner stores a pending selected-reference/context binding as a new CAS revision using the expected target binding revision from the approved preview. A mismatch rejects the CAS and invalidates the preview. Memory Owner activates its target-reference binding only after verifying that exact Task Owner revision receipt. Until both receipts are current, every Context/Memory read must deny without revealing item metadata or content. No shared transaction and no owner may write another owner's tables.
5. If Memory Owner prepare succeeds but Task Owner CAS fails, the saga stays pending/partial/unknown; reconcile with the same operation identity and revoke/expire the inert prepared binding. If Task Owner commits but Memory Owner activation is unknown, keep the reference unreadable and query/retry activation with the same identity. If activation definitively fails, keep the reference unreadable and let Task Owner CAS-compensate/supersede only the exact revision created by this saga; if that revision is no longer current, do not overwrite a later edit and keep the operation pending for reconciliation. The binding alone never grants visibility, and source ACL/revision never changes.
6. Receiver receipt includes exact Task Card ID, target revision, accepted payload digest and policy/idempotency ids. Context Manager marks accepted only after both owner receipts and the receiver result are verified.

### 5.3 Runtime receiver

For Task Card/Runtime → Runtime:
1. Host/Runtime Broker resolves target runtime ID, paired host identity, provider/profile and target generation, and verifies target write capability.
2. Preview shows provider, target session generation, allowed fields, payload bytes/tokens, lifetime and whether user consent permits re-use.
3. Immediately before delivery, revalidate source read receipts and target grant. Send only approved snapshot.
4. Receiver commits/acknowledges the exact target digest/revision and returns a durable receipt. A socket write, GUI opened, Runtime online status or Sandtree discovery record is not receiver acceptance.
5. Unknown response is queried with same transfer id and provider profile. Do not replay with a different provider/profile or new dedupe identity. Cancel is complete only after receiver/Run fence and drain receipt or an owner proves no acceptance occurred.

### 5.4 Recovery

- request identity: transfer_id + source assembly digest + target generation + expected target binding revision + purpose + exact preview digest.
- same identity/same digest returns original receipt; same identity/different digest is conflict.
- owner revocation, source revision change, policy/profile digest change, target re-pair, target generation change or target binding revision change fences the pending operation. User must preview/approve a new operation.
- if one receiver item committed and later items fail, show exact accepted subset and partial state; never imply atomic multi-owner transfer.
- for Memory/Task reference binding, use explicit saga states prepared_inert → task_binding_pending → active only after both owners' receipts; on Task CAS conflict/revoke, expire/revoke the inert Memory binding; on definitive Memory activation failure, deny reads and let Task Owner CAS-compensate only the exact Task revision created by the saga. Unknown owner outcomes remain unreadable and unknown until queried/reconciled with the same operation identity and digest; do not compensate while activation outcome may still commit. Durable Memory promotion is a separate Memory Owner operation with separate approval/current authorization.
- run cancellation before side effect is owner-checked at the operation commit point; committed side effects are reported with their target receipt and compensation path if one exists.

## §6 Canvas typed WorkItem reference

The node identity and task identity are distinct. Canvas Owner stores canvas_id, element_id, placement, element revision and entity_ref = {ref_type=work_item, ref_id=<canonical WorkItem>, worktree_id}. Task Owner owns WorkItem facts/revisions/ACL. Context Manager resolves a node to its WorkItem through Canvas Owner, then asks Task Owner for current read authorization and binding. It never uses element content/title as an authorization fact.

For an existing task use current linkExistingCanvasWorkItem / generic create_element path; for a new task use the separate create_work_item_on_canvas path. Do not duplicate WorkItem identity. If entity_ref is stale, mismatched to the current Worktree, missing or denied, show placeholder without title/details/context. On each open and Context assembly, reauthorize the task and then each Memory/source ref.

## §7 Context invalidation and run fencing

Owner events include stable source/target identity, owner revision/generation, event sequence/cursor, digest and receipt. Context Owner processes source change, recall, exclusion, profile change, target Task binding change, Memory revoke/forget or Runtime generation change in its own Inbox transaction: dedupe → advance context epoch/fence → mark affected assemblies/caches stale → cancel dependent Runs/transfers through their own owner command/Outbox → reconcile dependencies.

Before each model/provider request, child-agent dispatch, receiver send and tool side effect, Run/target owner checks actor, target generation, context epoch, exact assembly/MemoryRefs, policy/profile digest, receipt currentness and budgets. If an owner event cursor has a gap or dependency set is unknown, block dependent continuation and report partial/unknown. Do not claim that a recalled source message vanished from provider history or already-executed outputs.

## §8 Resource and performance contract

Every Profile binds finite request ceilings for max source count, item count, bytes/tokens, context-build concurrency, max outstanding transfers, cache size/TTL, deadline and cancel/drain policy. Admission also obtains owner receipts for applicable Project, Worktree, Run, Agent and Plugin budget reservations; each reservation binds scope identity+generation, operation id, byte/token/item/concurrency/time units, profile/policy digest and lease. Each scope owner performs capacity CAS/settlement only for its own facts; Context Manager coordinates a bounded saga and idempotently releases already acquired reservations if a later owner rejects. Unknown reservation state blocks source retrieval/egress and is reconciled with the same operation identity.

Queues are bounded at each applicable scope and globally at the trusted scheduler. Fairness is enforced per actor/target within each Project and Worktree, then across Run, Agent and Plugin queues; saturated queues return backpressure before loading source content. Cancel/drain fans out to each reservation owner; capacity is released only after owner settlement receipts. All scopes except those proven N/A by the canonical target/source owner require current generation and finite capacity. No in-memory counter is proof of multi-instance capacity.

Star benchmarks pin dataset/query and answerability labels, source/ACL/scopes, profile/adapter/index/model/provider/runtime/DB versions and digests, hardware, cache, concurrency, retry/deadline, seeds and all byte/token/provider cost budgets. Measure retrieval ranking separately from answerability/abstention, citation support/completeness, write-back fidelity, cross-session continuity and ACL isolation; report p50/p95/p99, assembly/transfer latency, throughput/index lag, CPU/RSS/storage/network/provider cost, queue/backpressure/cancel/recovery and authorization errors. No numeric SLO is inferred from GBrain or unpinned public runs. Baseline first; target values OPEN until Star measures and approves.

## §9 Error and recovery contract

| Condition | Result |
|---|---|
| No actor/current owner receipt | denied; no candidate lookup/content query |
| Missing target write or operation consent | preview may display allowed metadata; commit disabled |
| Revoke/ACL generation or target binding revision advances before source/target fence reservation/CAS | deny fence/CAS; receiver is not called; no write/send; old preview approval is invalid |
| Revoke arrives after fence reservation but before settlement | revoke_pending; block new fences and await same operation receiver receipt or verified cancel/drain before acknowledging revoke complete |
| Any applicable Project/Worktree/Run/Agent/Plugin budget missing, unknown, exhausted or queue full | fail closed/backpressure before source content lookup; reconcile/release reservations idempotently |
| Memory binding prepared but Task CAS denied/unknown | inert/non-readable binding; pending/partial/unknown; reconcile and revoke/expire with same operation identity |
| Task binding committed but Memory Owner activation unknown | target binding remains non-readable; query/retry activation by same identity; do not compensate while outcome remains unknown |
| Memory Owner activation definitively denied after Task binding commit | target binding remains non-readable; Task Owner may CAS-compensate only the exact saga-created revision; do not overwrite later revision or expose metadata/content |
| Owner unavailable, cursor gap or stale generation | partial/unknown; invalidate dependent cache and block unsafe Run/transfer |
| Budget/deadline exceeded | bounded partial result or rejected before dispatch with reason |
| Same key, different preview/source digest | conflict; no write/send |
| Timeout after possible receiver commit | outcome_unknown; query same receipt identity, no new-key replay |
| Cancel accepted locally without receiver proof | cancel_requested / unknown; not canceled |
| Canvas reference missing/denied | non-disclosing placeholder; no secondary card creation |

## §10 FR/AC and WBS trace

| FR | AC | Planned WBS | Evidence sections | State |
|---|---|---|---|---|
| FR-CM-001 | AC-CM-01 | proposed 6.8.1 | §1 | OPEN |
| FR-CM-002 | AC-CM-02 | proposed 6.8.2–6.8.3 | §1.2, §2 | OPEN |
| FR-CM-003 | AC-CM-03 | proposed 6.8.2 | §2, §3 | OPEN |
| FR-CM-004 | AC-CM-04 | proposed 6.8.3–6.8.4 | §3 | OPEN |
| FR-CM-005 | AC-CM-05 | proposed 6.8.4–6.8.6; proposed linkage to existing Agent Harness rows 7.8.5–7.8.6 | §5 | OPEN |
| FR-CM-006 | AC-CM-06 | proposed 6.8.3, 6.8.5 | §4 | OPEN |
| FR-CM-007 | AC-CM-07 | proposed 6.8.6; proposed linkage to existing Agent Harness row 7.8.6 | §7, §9 | OPEN |
| FR-CM-008 | AC-CM-08 | proposed 6.8.7; new 8.5.4 | §6 | OPEN |
| FR-CM-009 | AC-CM-09 | proposed 6.8.8 and new 8.7.12, 8.7.13; proposed Context extension to existing Task Card row 8.7.9 | §6 | OPEN |
| FR-CM-010 | AC-CM-10 | proposed 6.8.8 / 9.17 (WBS owner confirmation pending) | §8, §9 | OPEN |
| FR-CM-011 | AC-CM-11 | proposed 6.8.5–6.8.6 (WBS owner confirmation pending) | §1, §5, §7 | OPEN |
| FR-CM-012 | AC-CM-12 | proposed 6.8.2 / 6.8.6 / 6.8.8 (WBS owner confirmation pending) | §1, §8, §9 | OPEN |
| FR-CM-013 | AC-CM-13 | proposed 6.8.4–6.8.6 (WBS owner confirmation pending) | §1, §5, §9 | OPEN |

Context phase rows 6.8.1–6.8.8 and new consumer rows 8.5.4, 8.7.12, 8.7.13 and 9.17 are proposals absent from the current base WBS. Existing Agent Harness parent 7.8 (including child 7.8.5) and Task Card Shared Memory row 8.7.9 remain present; the proposed Context Manager links/FR-AC mappings to these existing rows are unapproved pending WBS-owner confirmation. No WBS edits were made.

## §11 Unresolved decisions and readiness

OPEN: Context Owner canonical repository/API and owner identity; Context Profile scope/owner mapping; Task Owner target binding schema and owner receipts; Memory Owner follow-up FR-MM-016/017; exact user consent operation and expiry; source/target commit-fence service, generation semantics and revoke ordering; reservation owners and cross-instance budget/fairness enforcement for Project/Worktree/Run/Agent/Plugin; Memory/Task binding saga and recovery; source authorization/receipt compatibility across docs/runtime; receiver protocol and durable acceptance for each provider; binding max retention and secret classifier; approval and implementation of the 10-table Context Owner W/T/M inventory, reconciliation to every canonical external-owner table inventory (including Metrics/Event Owner facts emitted via Outbox), target PostgreSQL/Neon RLS and grants, Outbox/Inbox topology and key/backup erase; perf workload and SLO; Canvas target hierarchy/owner receipts across current route and future Lane-level model. The inventory in BD v0.4 is proposed design evidence only and does not establish implemented schema or database acceptance.

These interfaces are target contracts only. The production gate remains closed until independent security review, database/RLS/owner receipts, source and receiver integrations, Runtime sandbox, Canvas link currentness, independent validation and all AC-CM evidence are accepted.

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.1 | 2026-12-05 | 建立 Manager interface、owner/canonical facts、actor-global assembly、Task Card narrowing、transfer receiver exact snapshot、Canvas link、invalidations、bounded performance and WBS trace proposal. AC-CM-01..10 OPEN / NOT_RUN。 |
| v0.2 | 2026-12-06 | 定义 generation-bound commit fence/revoke ordering、五层资源预算 reservations 与 Memory/Task binding saga；新增 AC-CM-11..13，所有验收保持 OPEN / NOT_RUN。 |
| v0.3 | 2026-12-06 | 将 target binding revision 绑定进 preview digest、grant 与接收方 CAS；限定 Task/Memory saga 为引用绑定并定义明确失败时的精确 revision 补偿；durable Memory promotion 独立授权；验收仍 OPEN / NOT_RUN。 |
| v0.4 | 2026-12-06 | 将 10 张 Context Owner 候选表逐表归类 W/T/M 并写明 RLS、retention、audit 与 grants 约束；外部 owner 表 reconciliation 和落库验收仍 OPEN / NOT_RUN。 |
