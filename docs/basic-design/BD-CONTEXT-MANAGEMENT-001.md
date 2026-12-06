# BD-CONTEXT-MANAGEMENT-001 — Context 管理基本设计

> 版本：v0.4，2026-12-06；状态：Draft / 目标设计；AC-CM-01..13 全部 OPEN / NOT_RUN。本文未证明 Context Manager、Context Owner durable API、Memory owner integrations、Runtime pairing 或 Canvas 变更已实现。

## §0 目标与源码事实边界

Context Manager 将 actor 当前有权使用的资料和 MemoryRefs 转成一次操作所需的有界 Context，并支持经过授权的精确传递。Context 是短时 operation input；Memory Owner 持有可长期保留的事实/修订与 ACL；Context Manager 不建立第二份 memory store，也不因组装把候选写成持久记忆。

当前源码只提供可复用的领域形状，未证明生产管理闭环：

- crates/domain-context/src/lib.rs 定义 ContextPacket、Provenance、ContextCommandPort、ContextQueryPort 和 ContextRepository；当前实现为 InMemoryContextService / InMemoryContextRepository。创建时至少比较 actor tenant 与 command tenant，但不会替代 Project/Task/Worktree canonical owner 的实时授权；scoped rg 在 crates 中只找到内存 ContextRepository 实现。Graph coverage/freshness 为 UNKNOWN；上述事实以本 lane 的直接源码读取为依据，不声称全仓所有候选实现不存在。
- crates/domain-llm/src/context.rs 的 ContextBuilder 抽象现有 InMemoryContextBuilder/mock embedding 和本地索引实现。不能把它视为生产持久化、Memory Owner 授权或本 Context Manager。
- Canvas 已有 work_item_card + typed entity_ref 路径。前端 linkExistingCanvasWorkItem 从已授权 groupProjection.work_items 中选择并限制到当前 Worktree，后端 generic create_element 校验 work_item:read 和当前 Worktree 关系；单独 create_work_item_on_canvas 路径会在事务内创建新的 canonical WorkItem + Canvas element。这里新增设计要求保留既有“链接同一个 WorkItem”语义，不重复创建 Task Card，也不把 node placement 当权限。
- 当前 WorkItemDetailDrawer 的 tab union 包含 details/cli/agent-gui/runtime/shared-memory/comments/history，未包含 Context tab；本文件要求加消费者入口但不表示 UI 已完成。
- D-Star graph index 报告 fast index 于 2026-11-15，候选文件 metadata_changed、Canvas client 未跟踪且 docs 子树 excluded。结构检索只作线索；coverage/freshness 标为 UNKNOWN，依据以 lane HEAD=70eb4dea 直接源码读取为准。

## §1 Module、interface 与 owner

Context Manager 是深模块：外部调用者提供一个授权目标、Profile reference、source allowlist、operation purpose 和硬预算；模块内部完成 owner checks、source resolution、scope filtering、budgeting、provenance、preview、fencing 与 receipts。禁止调用方逐个拼装 Source/Memory/Runtime 私有查询规则。

| Owner/module | canonical facts 与写入范围 | 对本模块的调用合同 |
|---|---|---|
| Context Manager | 编排 Profile/Assembly/Transfer；只保留有 TTL 的工作缓冲和可重建的 cursor/cache。指标事件由 Context Owner 经 Outbox 交给 Metrics/Event Owner。不能成为任何来源事实或授权的 owner。 | 一个版本化接口：assemble、preview_transfer、commit_transfer、cancel_transfer、query_receipt；request 内含 target、profile ref、source allowlist、purpose 与 budgets。 |
| Context Owner | Context Profile/revision、ContextAssembly manifest/epoch/fence、source dependency lineage、Assembly/transfer workflow receipts、owner-local persistence and Outbox/Inbox. 具体 durable adapter 尚未找到。 | authorize/revalidate profile and assembly; commit profile/assembly/exclusion/receipt by CAS; consume owner events. |
| Run Owner | Run identity, execution state, exact context snapshot/profile/hash, admission/cancel/drain receipts. | pin one immutable snapshot before each dispatch; revalidate current owner receipts at resume and effect commit. |
| Memory Manager | source registry/adapters/retrieval orchestration only; derived projections remain separate. | discover/search authorized MemoryRefs by Memory Owner capability; return reference, provenance, freshness, completeness, not a second authority. |
| Memory Owner | Memory content/revisions, MemoryRefV1/MemorySourceRefV1, source/target consent and authorization/RLS receipts. | authorize each ref; manage Task Card reference binding separately from durable Memory promotion; promotion requires its own explicit approval/current authorization; resolve canonical content/ref and revoke/forget. |
| Task Owner | canonical WorkItem facts, access, task-specific ContextProfileRef/selected-ref binding revision and write receipts. | resolve current actor permissions and current work_item/worktree binding; write a new target binding by CAS. |
| Canvas Owner | Canvas document, node placement, typed entity_ref revision and Canvas receipt. | validate current canvas/element and resolve typed reference; never decides Task Owner access. |
| Source Owner | source identity, current revision, visibility and read authorization; for runtime/CLI/GUI, owner includes the corresponding Host/provider contract. | return exact source revision, read receipt and durable change/revoke evidence where supported. |
| Host/Runtime Broker | paired host/runtime identity, generation, allowed receiver capability, target write receipt, accepted snapshot/receipt. | receive exact bounded transfer revision; do not accept UI/sandtree discovery metadata as pairing or authority. |
| Project / Worktree / Run / Agent / Plugin scope owners | each owns its scoped quota policy/revision and resource reservation/settlement facts; no one scope owner writes another scope's capacity facts. | reserve/settle finite per-operation budget for its own identity+generation, return an idempotent owner receipt; fail closed if an applicable owner cannot confirm capacity. |

The user identity comes from the authenticated request context, not an actor_id supplied by UI. user_global stays actor logical scope and immutable home-tenant RLS anchor. Manager may carry an anchor receipt as a reference but cannot treat tenant membership or TenantContext as actor authorization.

## §2 Context profile and assembly

1. Resolve canonical WorkItem, current Project/Worktree bindings, Run/Agent/Plugin scope identities and generations through their owners; resolve Context Profile revision and Context fence. Missing applicable identity or owner receipt blocks admission.
2. Before source content lookup, request finite per-operation resource reservations from each applicable Project, Worktree, Run, Agent and Plugin scope owner. Reservations bind scope generation, byte/token/item/concurrency/time budget, operation identity and TTL. Any rejection/unknown releases earlier reservations idempotently; queue saturation backpressures before source retrieval.
3. Context Manager asks Memory Owner/Memory Manager for same-actor user_global refs by default. It also queries the current Task Card's private refs only when that task grants read. Sibling Task Card private refs are excluded unless explicit source/target grants exist. team/project scope and Canvas/Worktree scope each require their own owner receipts.
4. Source Owners return fixed source revision, digest, visibility/sensitivity and authorization receipt. Memory Owner returns MemoryRefV1 plus exact revision/digest/lineage; Context Manager never interprets a label/tenant as authority.
5. Context Manager assembles only allowlisted typed materials into a new ContextAssemblyV1; every item retains exact source owner/resource/revision/digest, scope, provenance, sensitivity and fresh/partial status. It returns bounded content, refs, profile digest, budget accounting, completeness, expiration and receipt.
6. Run Owner pins the exact assembly content digest plus refs/profile/receipts into that Run's immutable context snapshot before dispatch. Resume, retry, tool commit and Runtime handoff revalidate authorization and generation; stale or unknown means stop or rebuild.
7. Assembly does not write Memory Owner. Candidate creation and durable promotion remain Memory Owner operations with explicit actor review/consent.

Existing ContextPacket is an unversioned candidate domain DTO containing tenant/project/work_item/worktree/session identity, intent/objective, allow/deny path Scope, priority buckets, provenance and token counts. Reuse its concepts and validation where sound, but a versioned ContextAssemblyV1 is required for new cross-module and receiver contracts. Do not silently serialize the current ContextPacket as a stable provider wire contract.

Profiles contain only typed selectors, allowlists, priority, max refs/bytes/tokens, TTL, allowed target classes, privacy/egress policy and policy digests. A Task Card selection profile is stored as a Task Owner binding/revision; Context Owner stores its own assembly and profile receipts. No owner duplicates another owner's ACL or canonical content.

## §3 Actor-global default and Task Card narrowing

- Default for an authorized Task Card is the current actor's user_global MemoryRefs plus that Task Card's own authorized refs and explicitly selected project/team sources. The personal/home-tenant anchor is only RLS partitioning.
- A sibling Task Card's private refs remain invisible by default even when the same actor can see the task title or when it is a Canvas node. Actor-global memory is not the same as sibling private memory.
- To create a Task Card exclusive subset, user chooses exact refs/content with visible source provenance. Source read and Task target write/review are checked independently. Memory Owner prepares an inert, non-readable target binding under the operation identity; Task Owner then CAS-writes its own binding revision; Memory Owner activates only after verifying the Task Owner receipt. Until both owner facts are current, every read is denied and no content/metadata is exposed. Original refs and ACL do not change. No direct cross-owner transaction.
- If Task Owner CAS fails after Memory Owner prepare/commit or either result is unknown, mark the same operation pending/partial/unknown; query/retry with the same idempotency identity, then revoke or expire the inert Memory Owner binding. If Task Owner wrote a pending revision but Memory Owner activation fails, keep reads disabled and compensate/supersede the exact target revision after reconciliation. A Memory Owner target binding alone never grants Task Card visibility; every read requires both Task Owner current binding authorization and Memory Owner current ref authorization.
- If either target owner cannot support versioned grants/currentness, saga receipts and recovery, the selection remains preview-only and the target feature is disabled. No manager-local allowlist can stand in for owner authorization.

These semantics intentionally extend the current Memory SRS, which has a conservative default that excludes sibling-scope refs. Proposed follow-up IDs FR-MM-016/017 and AC-MM-13/14 are recorded in the Context SRS; Memory document owner must synchronize its documents and WBS before implementation is accepted.

## §4 Transfer protocol

State: preview_requested → authorized_preview → ready_to_send → commit_reserved → sending → accepted | rejected | partial | outcome_unknown; revoke may be revoke_pending until each reserved fence is settled by receiver receipt or verified cancel/drain. cancel path: cancel_requested → canceled only after target/Run receipt proves the operation stopped. partial is a terminal user-visible outcome when some owner receipts or intended items remain unresolved.

1. User selects exact refs/items, target Task Card or Runtime ID+generation, purpose and expiration. Manager resolves source/target owner identities and builds a bounded preview; no data egress yet.
2. Each source owner confirms read/current revision. Memory Owner validates each MemoryRef. Binding a selected MemoryRef to a Task Card is distinct from promoting context into durable Memory; promotion is a separate Memory Owner operation with separate explicit approval/current authorization and is not part of this transfer. Target Task Owner or Host/Runtime Broker validates target-write capability, receiver generation and current target binding revision, accepted data kinds, quota and retention. Consent is operation-specific and does not reuse source ingestion consent.
3. The preview lists exact source identities/revisions/digests, items/bytes/tokens, privacy labels, policy/profile digests, target identity/generation/expected binding revision, expiry and likely effect. A canonical preview digest covers all fields including that exact target revision. User explicitly approves the exact preview digest. Any changed source, target generation or target binding revision, or policy invalidates approval and requires a new preview.
4. Immediately before delivery, the Manager rechecks all receipts, but this check alone is not commit authorization. It requests a one-use commit fence from every source and target owner. Each owner serializes fence reservation against revoke/ACL generation changes in its own transaction and binds the fence to actor/session generation, resource generation/revision, permission epoch, target generation and expected binding revision, profile/policy digest, exact preview/payload digest, operation identity and expiry. If revoke/generation/revision advance wins, fence acquisition fails and no receiver call is made. If fence reservation wins, a later revoke is revoke_pending until the exact receiver receipt or verified cancel/drain settles the fence; revocation is not reported complete earlier.
5. The Manager builds immutable ContextTransferSnapshotV1 with the exact source/target fence refs, transfer identity, actor, target kind/id/generation/expected binding revision, context digest, MemoryRefV1/source revision lineage, purpose, consent IDs, profile/policy digest, budget, expiry and idempotency identity.
6. Receiver verifies and consumes all fences while it CAS-commits only its own target binding/context snapshot revision against the expected target revision; it returns a durable receipt with exact target revision, accepted digest and identity. Context Manager marks accepted only after receipt verification; each source/target owner settles its own fence with that receipt.
7. Unknown network outcome is queried using the same transfer_id/idempotency identity. Do not replay with a new key. Cancel requests block further delivery and await receiver/Run cancel-drain evidence; if unknown, show unknown and disable unsafe continuation.
7. Runtime adapter may send only explicitly allowed, minimized typed content. Provider-native private memory, entire transcripts, credentials and hidden reasoning are never included. Runtime readiness or Sandtree resource metadata does not prove transfer acceptance.

Target Task Card binding and target memory write are different contracts. The former attaches a selected, owner-approved reference/snapshot for that task; the latter creates a durable Memory Owner fact only through the separately authorized Memory Owner review/promotion operation. Neither operation mutates source ACL.

## §5 Canvas WorkItem reference

Canvas node stores placement and a typed reference to the existing canonical WorkItem. The UI may create a node by choosing an already-authorized WorkItem in the current Worktree; backend must verify work-item:read and the live Task Owner/worktree association. Canvas node IDs, current Canvas membership, generic entity_ref validation or a successful createElement receipt do not grant task read/write or Context access.

Use the existing generic work_item_card + entity_ref path to link an existing card. Keep the separate create_work_item_on_canvas flow for an explicitly new Task Card; do not route “link existing” through it. Opening a node rechecks Task Owner and Context/Memory currentness. If denied or unavailable, render a non-disclosing placeholder and do not leak title, description, context profile or memory refs.

## §6 UI and navigation

| Surface | Design |
|---|---|
| Global Context Manager | Configurable global application navigation outside Lane tabs. Shows actor-selected profile, authorized sources/scopes, budgets, recent assemblies/transfers, partial/unknown receipts and settings. Selector reauthorizes each scope. |
| Task Card Context tab | New subwindow tab; consumer for that Task Card's profile, current Context refs, source revisions/provenance, privacy markers, readiness, transfer preview and receiver receipt; link to the global Manager. It does not own global sources or cross-task data. |
| Canvas Task Card node | Existing WorkItem reference; Context action only appears after Task Owner authorization. Denied or stale refs show safe placeholder. |
| Runtime / CLI / GUI tabs | Reuse current provider surfaces but ask Context Manager for exact bounded assembly/transfer. Do not create provider-local authority or expose arbitrary source history. |

The task drawer currently has CLI, Agent GUI, Runtime and Shared Memory tabs but no Context tab; the Context UI is a requirement, not an existing verified feature. Lane App tabs remain Backlog/Sprint, Canvas, Workflow, BI/Benchmark and Plugins; Task Card is not a Lane App tab.

## §7 W/T/M, recovery and capacity

| Fact | W/T/M | Owner |
|---|---|---|
| Context Profile policies and current versions | Master | Profile/Policy Owner; any per-user setting must be a separately scoped owner fact. |
| Task-specific profile/ref binding and revisions | Transaction | Task Owner; CAS and audit, no cross-owner write. |
| Context Assembly/transfer decisions, epochs, manifests, authorization/revocation facts, durable receipts and transactional owner Outbox/Inbox settlement facts | Transaction | Context Owner, Run Owner, Task Owner, Memory Owner or Host/Runtime Broker owns only its own facts; append-only audit, physical deletion prohibited. |
| Active in-flight source material, assembled content, previews, transfer envelopes, active budget/fence lease state, Inbox delivery lease/checkpoint/retry state and bounded caches | Work | Relevant Context/Project/Worktree/Run/Agent/Plugin owner; finite TTL and physical cleanup; cache must be fenced on revocation. |
| Budget/fence reservation and settlement receipt facts | Transaction | The relevant canonical scope/source/target owner records auditable issue/settlement facts append-only with no physical deletion; the live lease/reservation state remains Work and expires/cleans under TTL after settlement. |
| Persisted per-operation latency/throughput/quality/authorization outcome events | Transaction | Metrics/event owner; append-only audit and physical deletion prohibited, with no source body/prompt. Rebuildable rollups/counters/cache are Work and require finite TTL plus physical cleanup. |

The following is the proposed physical inventory for the **Context Owner schema only**. It enumerates each planned Context Owner table exactly once. It is a design proposal, not evidence that these PostgreSQL tables exist or have passed DDD, migration, grants, RLS, or target-database review. Rows owned by Task, Memory, Project, Worktree, Run, Agent, Plugin, Canvas, and Host/Runtime owners remain in those owners' own inventories; Context Manager stores references and receipts only and must not create shadow copies or write their facts. Cross-owner inventory closure remains OPEN until each referenced owner table is mapped to its canonical owner design.

| Proposed physical table | W/T/M | Owning transaction and persisted facts | Retention / deletion | Audit contract | RLS / grants |
|---|---|---|---|---|---|
| context_profile_revision | Master | Context Profile/Policy Owner within the Context Owner schema; immutable profile identity and SCD Type 2 policy revisions, including scope, version, digest, validity and status. | Physical deletion prohibited; every policy change inserts a new revision and closes the prior validity interval. | Record creator/time, changer/time and reason; no secret or source content. | Tenant and canonical profile-scope RLS on every row; actor-global records use the immutable home-tenant anchor only as a partition key plus actor scope. App role cannot bypass RLS. |
| context_assembly_decision | Transaction | Context Owner; append-only assembly manifest, exact source/resource revision references, policy/profile digest, authorization receipt references, outcome and content digest. | Physical deletion prohibited; append-only. | Required owner, actor or trusted service principal, created_at, operation, revision, decision and correlation evidence; no source body/prompt. | Tenant and target-scope RLS; read/write grants only through Context Owner repository procedures, no UPDATE/DELETE for the app role. |
| context_transfer_preview | Work | Context Owner; pending preview facts, selected item refs, target generation and expected target binding revision, digest, expiry and awaiting-review state. | Persist retention_period and expires_at; finite TTL; physically delete after expiry or terminal resolution plus the configured short retention. | Preview body is not an audit record; explicit approval is recorded in context_transfer_approval_receipt. | Tenant and actor/target-scope RLS; bounded owner procedures only. |
| context_transfer_snapshot | Work | Context Owner; minimized in-flight payload or reference-only envelope awaiting receiver acceptance. | Persist retention_period and expires_at; finite TTL; physically delete after receiver settlement/cancel and the configured short retention. | Store payload digest and receipt references; do not retain provider transcript or hidden reasoning. | Tenant and source/target-scope RLS; receiver cannot read before current grants/fences are verified. |
| context_transfer_approval_receipt | Transaction | Context Owner; append-only actor approval of one exact preview digest, purpose, target generation/revision and consent expiry. | Physical deletion prohibited; append-only. | Durable actor/session, created_at, consent-purpose and exact-digest evidence; approval cannot be edited or reused for a different preview, purpose, target or operation. | Tenant and actor/target-scope RLS; owner procedure verifies authenticated actor/session; app role cannot UPDATE/DELETE. |
| context_operation_coordination | Work | Context Owner; active operation lease, idempotency key, one-use grant/fence references, retry/drain state and owner-receipt references. This is coordination state, never canonical owner authorization or capacity. | Persist retention_period and expires_at; finite lease/TTL; physically delete after durable settlement and reconciliation. | Terminal settlement is written to append-only receipt/audit tables before cleanup. | Tenant and operation-scope RLS; only owner procedures may mutate; bounded lease and queue limits required. |
| context_cache_entry | Work | Context Owner; bounded derived assembly/cache material keyed by source revision, epoch and policy digest. | Persist retention_period and expires_at; finite TTL with physical cleanup; revoke, source change or epoch advance fences entries immediately. | Cache state is not an audit fact; any persisted outcome goes to a Transaction table. | Tenant and full source/target-scope RLS; no cross-tenant cache keys or shared unscoped reads. |
| context_transfer_receipt | Transaction | Context Owner; accepted/rejected/partial/unknown transfer outcome, exact source and target revisions, receiver durable receipt reference, digests and recovery status. | Physical deletion prohibited; append-only revisions/events. | Durable actor or trusted service principal, created_at, operation and owner-revision audit; no source body/prompt or secret. | Tenant and source/target-scope RLS; app role may INSERT through owner procedure and SELECT only after current authorization; UPDATE/DELETE denied. |
| context_owner_outbox_event | Transaction | Context Owner; versioned source-change and operation events emitted by the Context Owner's transaction. | Physical deletion prohibited for committed facts; delivery cursor/lease is separate Work state. | Append-only event identity, originating actor or owner service principal, created_at, owner revision, sequence, digest and correlation; no content payload. | Tenant RLS; app role cannot mutate/delete committed rows; delivery role receives only the minimum required grants. |
| context_owner_inbox_receipt | Transaction | Context Owner; idempotency and settlement receipt for inbound owner events/commands committed by Context Owner. | Physical deletion prohibited for committed dedupe/audit facts; transient claim lease is Work state. | Append-only owner, event, received_at, origin service principal, sequence, result and payload-digest evidence. | Tenant RLS and owner-procedure-only insert; no UPDATE/DELETE grant to app role. |

**Classification coverage:** the 10 proposed Context Owner tables classify as Master 1/10, Transaction 5/10, Work 4/10; all three classes are present. RLS mode is Yes (tenant_id required) for 10/10; tenant-owned rows carry non-null tenant_id and a canonical owner-scope key. Each per-table RLS/grants cell states the policy scope and allowed role path.

**Classification rules:** every Master row is non-deletable, SCD Type 2 (valid_from, valid_to, is_current) and RLS-protected; every Transaction row is append-only, audited, non-deletable and RLS-protected; every Work row stores an explicit retention_period and expiry/cleanup boundary (expires_at where applicable), and has verified physical cleanup. Mixed concerns are split into separate tables (for example Work lease/coordination versus Transaction receipt); no table receives two primary classes. Persisted owner facts include required creator/time audit fields; mutable records also include updater/time, while immutable append-only rows do not have update fields. The 10 rows above are the complete proposed Context Owner table set for this baseline. Persistent tables belonging to other owners are not deemed N/A: each must be reconciled against that owner's canonical table inventory before end-to-end data-design acceptance. Metrics/event rows are emitted via the Context Owner Outbox but stored only by the Metrics/Event Owner. All Context Owner tables are tenant/scope isolated; actor-global records use the immutable home-tenant anchor only as an RLS partition key plus actor identity, never as authorization. Role grants remain least-privilege and must be verified from the target database.

All queues, caches, leases, concurrent work and transfer buffers are bounded by versioned Profile and by the applicable Project, Worktree, Run, Agent and Plugin reservations. Each scope owner atomically reserves/settles only its own Work facts; Context Manager uses bounded per-scope queues and fair per-actor/per-target scheduling, and applies backpressure before source reads when any reservation or queue is unavailable. A request without a canonical scope identity may mark that dimension N/A only when the target/source owner proves it is not applicable; missing/unknown is not N/A. Cancellation/drain is fanned out to every reservation and transfer fence; unused capacity is released only after idempotent owner settlement receipts. Durable owners publish source changes through their own Outbox; consumers process through their own Inbox and idempotent transactions. Owner outage, gap, revoke or partial source inventory yields partial/unknown and blocks dependent Run dispatch.

## §8 Implementation evidence and gates

Required before enabling production: versioned Context Owner repository/auth/currentness/receipt API; canonical Task/Project/Canvas owner checks; Memory Owner source/default/target binding operations; reliable owner events and recovery; Host/Runtime Broker pairing, receiver identity and target commit receipt; versioned wire contract, idempotency, cancel/drain; physical W/T/M and RLS review; integration/E2E and target environment. This baseline has not closed any gate.

## §9 Trace to requirements and WBS proposal

| FR/AC | WBS proposal | This design |
|---|---|---|
| FR-CM-001 / AC-CM-01 | proposed 6.8.1 | §1, §8 |
| FR-CM-002 / AC-CM-02 | proposed 6.8.2–6.8.3 | §2, §7 |
| FR-CM-003 / AC-CM-03 | proposed 6.8.2 | §3 |
| FR-CM-004 / AC-CM-04 | proposed 6.8.3–6.8.4 | §3 |
| FR-CM-005 / AC-CM-05 | proposed 6.8.4–6.8.6; proposed linkage to existing Agent Harness rows 7.8.5–7.8.6 | §4 |
| FR-CM-006 / AC-CM-06 | proposed 6.8.3, 6.8.5 | §2, §4 |
| FR-CM-007 / AC-CM-07 | proposed 6.8.6; proposed linkage to existing Agent Harness row 7.8.6 | §4, §7 |
| FR-CM-008 / AC-CM-08 | proposed 6.8.7 / 8.5.4 | §5 |
| FR-CM-009 / AC-CM-09 | proposed 6.8.8 / new 8.7.12–8.7.13; proposed Context extension to existing Task Card Shared Memory row 8.7.9 | §6 |
| FR-CM-010 / AC-CM-10 | proposed 6.8.8 / 9.17 (WBS owner confirmation pending) | §7–§8 |
| FR-CM-011 / AC-CM-11 | proposed 6.8.5–6.8.6 (WBS owner confirmation pending) | §4, §8 |
| FR-CM-012 / AC-CM-12 | proposed 6.8.2 / 6.8.6 / 6.8.8 (WBS owner confirmation pending) | §2, §7–§8 |
| FR-CM-013 / AC-CM-13 | proposed 6.8.4–6.8.6 (WBS owner confirmation pending) | §3–§4, §8 |

Context rows 6.8.1–6.8.8 and new consumer rows 8.5.4, 8.7.12, 8.7.13 and 9.17 are proposals absent from the current WBS. Existing Agent Harness parent 7.8 (including 7.8.5–7.8.6) and Task Card Shared Memory row 8.7.9 remain present; proposed Context linkages to existing rows still require WBS-owner synchronization. These rows and links are not implementation proof.

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.1 | 2026-12-05 | 建立 Context Manager module/owner、assembly、actor-global default、Task Card exclusive selection、transfer receiver contract、Canvas typed ref、UI、W/T/M 与 recovery 基线；全部 AC OPEN / NOT_RUN。 |
| v0.2 | 2026-12-06 | 补充撤权线性化 fence、Project/Worktree/Run/Agent/Plugin 预算层级、Memory/Task binding saga 与物理表 W/T/M 前置门；AC-CM-01..13 全部 OPEN / NOT_RUN。 |
| v0.3 | 2026-12-06 | 细化 target binding revision CAS、分离 durable Memory promotion；拆分 Work reservation state 与 Transaction receipts/metrics，并明确 T 无物理删除、W TTL 清理规则；AC 继续 OPEN / NOT_RUN。 |
| v0.4 | 2026-12-06 | 增加 Context Owner 10 张候选物理表的逐表 W/T/M、retention、audit 与 RLS/grants inventory；Master 明确 SCD2/禁止删除；外部 canonical owner 表与目标库验收仍 OPEN。 |
