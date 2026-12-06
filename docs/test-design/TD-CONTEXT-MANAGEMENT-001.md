# TD-CONTEXT-MANAGEMENT-001 — Context 管理测试设计

> 版本：v0.5，2026-12-06；状态：测试计划；AC-CM-01..13 全部 OPEN / NOT_RUN。本文没有产品测试执行结果。

## §0 测试范围和准入

验证 Context assembly、actor-global defaults、Task Card private binding、Task Card/Runtime transfer、Canvas WorkItem references、owner fencing、provenance、budgets、recovery 与 UI 消费。任何端到端或数据库用例缺少真实 canonical owner、目标 Runtime、授权会话、durable receipt、PostgreSQL/RLS 或目标 provider 时标为 BLOCKED / NOT_RUN；mock pass 不得替代 owner contract、cross-tenant/RLS 或 receiver persistence 证据。

CodeGraph 本任务直接核验的 evidence paths 为 generation/coverage UNKNOWN；提交测试结论前对 source commits、owner contracts 和目标部署再次取证。

## §1 证据与执行规则

每个结果必须绑定 source/target identity 与 revision/generation、actor/session、profile/policy/version/digests、operation/idempotency id、预算、环境/build/provider、owner receipt refs、测试数据 hashes、时间及状态。敏感正文不得放入 test logs。拒绝必须验证无泄漏，包括 count/timing/cache effects。All AC status stays OPEN until all required environment evidence is accepted.

## §2 FR/AC trace matrix

| FR / AC | Assertions | Evidence | State |
|---|---|---|---|
| FR-CM-001 / AC-CM-01 | Manager orchestrates only; owners retain canonical facts; no cross-owner write or manager-owned ACL. | Owner API contract tests, currentness/receipt audit, cross-owner write scan and transaction ownership review. | OPEN / NOT_RUN |
| FR-CM-002 / AC-CM-02 | Bounded allowlist assembly has exact provenance/freshness/completeness and content digest; assembly does not persist memory. | Unit/property tests, fixture digests, Owner + Memory integration receipts and durable-store observation. | OPEN / NOT_RUN |
| FR-CM-003 / AC-CM-03 | Same actor's user_global refs are available to authorized Task Cards; sibling task_card/private refs, another actor, team scope and revoked refs remain inaccessible. | Two actors, two cards, home/team tenant switches, RLS and cache/side-channel negatives; owner receipts on each request. | OPEN / NOT_RUN |
| FR-CM-004 / AC-CM-04 | Subset binds only to intended target revision; source scope/content/ACL unchanged; target denial or stale revision causes no binding write. | CAS race tests, source/target owner receipts and before/after exact source digests. | OPEN / NOT_RUN |
| FR-CM-005 / AC-CM-05 | Transfer preview and receiver commit bind exact payload, target generation and expected target binding revision in the canonical preview digest; source-read and target-write/consent are distinct; source/target fence refs required; unknown result/cancel queries the same identity. | Task→Task, Task→Runtime, Runtime→Task with real receiver durable receipt; mutate only target binding revision after preview/approval while keeping target generation stable, then prove the old digest/fence is rejected before receiver invocation. | OPEN / NOT_RUN |
| FR-CM-006 / AC-CM-06 | Provenance and privacy rules reject secrets, hidden reasoning, cookies/tokens, transcripts, private provider memory and unknown origin; approved minimizer produces a new digest and preview. | Classifier corpus, DLP/redaction checks, audit/event/prompt/log scans and explicit consent receipts. | OPEN / NOT_RUN |
| FR-CM-007 / AC-CM-07 | Revoke/source revision/target generation/target binding revision/gap event fences caches and in-flight operations; partial/unknown blocks dependent Run; no success claim without receipts. | Outbox/Inbox duplicate/lost/reorder/gap/restart/revoke; change target binding revision without changing generation between preview and commit; race at assembly→model/transfer→receiver commit; cancel/drain recovery. | OPEN / NOT_RUN |
| FR-CM-008 / AC-CM-08 | Canvas node references existing WorkItem identity; it never clones task or grants ACL; unauthorized/stale reference is non-disclosing. | Existing link path versus create-new endpoint, current worktree link checks, actor revoke after placement and reopen. | OPEN / NOT_RUN |
| FR-CM-009 / AC-CM-09 | Global Manager appears in configurable global navigation outside Lane tabs; Task Card Context tab shows owner-backed profile/refs/privacy/preview/receipt and global link. | UI route/navigation tests, per-owner denied/unknown/disabled states and keyboard/accessibility flows with real contract fixtures. | OPEN / NOT_RUN |
| FR-CM-010 / AC-CM-10 | Star-only reproducible workload measures ranking separately from answerability/abstention, citations, transfer correctness, isolation, p50/p95/p99, resource use and recovery. | Pinned benchmark manifest/results, dataset hashes, hardware/provider/index/profile identity, cost logs and missed-case report. | OPEN / NOT_RUN |
| FR-CM-011 / AC-CM-11 | Commit fence acquisition binds source/target generation and target binding revision and is serialized with source/target revoke; revoke winner prevents receiver invocation; fence winner keeps revoke pending until receipt or drain. | Deterministic barrier after Manager recheck; advance only the target binding revision and assert stale preview/fence rejection; revoke source/target owner first, then resume commit and assert no receiver payload/acceptance; reverse order fence-first, verify revoke pending then exact receipt/drain settles. | OPEN / NOT_RUN |
| FR-CM-012 / AC-CM-12 | Project/Worktree/Run/Agent/Plugin reservations are finite, generation-bound, no-overcommit, fairly scheduled and released only with owner settlement; unknown/missing applicable scope blocks before source lookup. | Per-scope and cross-scope concurrent load tests, two service instances, queue saturation/backpressure, idempotent reserve/release replay, cancellation/drain and outage recovery receipts. | OPEN / NOT_RUN |
| FR-CM-013 / AC-CM-13 | The saga binds selected MemoryRefs/Context to a Task revision only; durable Memory promotion is separate and independently approved. Incomplete owner facts remain unreadable; only the exact saga-created Task revision can be CAS-compensated after definitive Memory activation failure. | Inject Memory prepare then Task CAS conflict; assert prepared binding is revoked/expired. Inject Task CAS success then definitive Memory activation failure; assert target remains unreadable and Task Owner compensates/supersedes only that exact revision, preserving any later revision and source ACL/revision. For timeout/unknown, hold unreadable and query/retry the same identity without premature compensation. | OPEN / NOT_RUN |

| BD §7 W/T/M inventory / CM-UT-011, CM-PG-010 | The proposed Context Owner physical-table set has exact 10/10 coverage and one primary W/T/M class per table. | Static unique-name/count and class completeness check, followed by deployed-schema exact table-set, RLS/grants, SCD Type 2, append-only audit and Work retention/physical-cleanup verification; external owner table mapping remains separately tracked. | OPEN / NOT_RUN |

## §3 Test sets

### 3.1 Unit and contract

- CM-UT-001: versioned request/profile/assembly/snapshot schemas reject missing owner generation, digest, scope, receipt or finite bounds.
- CM-UT-002: same actor user_global default and sibling Task Card exclusion under target profile variations.
- CM-UT-003: deterministic assembly digest, provenance ordering, bounded truncation and partial-completeness semantics.
- CM-UT-004: source/target consent, one-use operation grant and exact preview digest binding.
- CM-UT-005: same operation key/same digest replay returns original typed receipt; same key/different digest is conflict.
- CM-UT-006: partial/unknown status ordering never upgrades to accepted/canceled without receiver/current owner receipt.
- CM-UT-007: privacy minimizer, secret rejection and structured event/log field allowlist.
- CM-UT-008: cache key binds actor/target/owner generation/source revisions/policy/profile and revalidates on every hit.
- CM-UT-009: ContextBudgetV1 rejects missing/unbounded limits, stale scope generations, overcommit and silent N/A; hierarchical scope identity ordering is deterministic.
- CM-UT-010: canonical ContextTransferPreviewV1 digest includes target identity, generation and expected target binding revision; changing only that revision produces a different digest and invalidates the prior approval/grant.
- CM-UT-011: the proposed Context Owner physical-table inventory contains exactly 10 unique table identities, every table appears once, and each row has one W/T/M primary class, canonical owner, transaction boundary, retention/deletion rule, audit contract and RLS/grants contract; no row is omitted, duplicated or silently classified N/A.

### 3.2 Owner/database integration and Canvas

- CM-PG-001: Context Owner CAS, durable assembly/transfer receipt, RLS, Outbox/Inbox and restart recovery.
- CM-PG-002: Memory Owner actor-home-tenant anchor with per-call actor/source/target authorization; no team tenant grant; sibling Task Card negative.
- CM-PG-003: Task Owner creates target profile/ref-binding revision with source and target receipts; failure leaves prior binding intact.
- CM-PG-004: Canvas Owner creates typed entity_ref to existing WorkItem, current Worktree association validation, idempotency and non-disclosing denied resolution.
- CM-PG-005: no owner table is written outside its adapter/transaction; Context Manager contains no independently authoritative ACL/content tables.
- CM-PG-006: source/target owners serialize one-use fence reservation and revocation/ACL epoch advance in their own transactions; verify idempotent fence replay, stale-generation rejection, and revoke-pending settlement without cross-owner writes.
- CM-PG-007: Project/Worktree/Run/Agent/Plugin owners reserve/settle finite capacity with no overcommit across concurrent instances; partial reservation failures release prior reservations idempotently.
- CM-PG-008: Selected MemoryRef/Context target binding prepare/activation plus Task Owner CAS saga is crash/retry safe; prepared binding is not readable, exact Task receipt is required for activation, Task conflict triggers revoke/expiry, and definitive activation failure permits CAS compensation only of the exact saga-created Task revision under the same operation key. Durable Memory promotion is outside this test.
- CM-PG-009: change only the Task target binding revision after preview/approval while target generation remains constant; the old preview/fence is rejected and receiver is not called until a new preview and approval bind the new revision.
- CM-PG-010: reconcile the approved Context Owner inventory against deployed schema with an exact table-set comparison; verify every Master table is RLS-protected, non-deletable and SCD Type 2; every Transaction table is RLS-protected, append-only, audited and non-deletable; every Work table has finite TTL, bounded storage and verified physical expiry cleanup. Verify least-privilege role grants on the target PostgreSQL/Neon deployment and fail on any missing/extra/unclassified table.

All PG/RLS cases remain BLOCKED / NOT_RUN until actual deployment schema and owner credentials are available.

### 3.3 End-to-end, recovery and performance

- CM-E2E-001: create/use a Task Card as the same actor; confirm user_global refs appear by default, task-private refs stay scoped, and revoking current access blocks next assembly/Run.
- CM-E2E-002: select exact refs into another Task Card; validate preview; revoke target or edit source before send; verify no commit. Repeat with accepted receiver snapshot and inspect target revision/lineage.
- CM-E2E-003: Task Card→Runtime and Runtime→Task Card through real paired Runtime Broker; simulate target disconnect before and after durable commit; verify same-key receipt reconciliation and cancel/drain.
- CM-E2E-004: link existing WorkItem to Canvas; mutate/revoke task/worktree relation; open node; verify no duplicate Task Card and no unauthorized title/context leakage.
- CM-E2E-005: verify global Context Manager navigation outside Lane tabs and Task Card Context tab as a consumer; verify route/action disabled until real owners are wired.
- CM-E2E-006: recall/edit/revoke a source while a Run is assembling or transfer is in flight; confirm Context epoch/fence, cancel/drain and truthful partial/unknown result.
- CM-E2E-007: pause after Manager recheck and before fence reservation; commit revoke/target-generation advance; resume transfer and prove fence denial, receiver not invoked, and no accepted result. Reverse the owner transaction order and verify revoke_pending until same-operation receiver receipt/cancel-drain.
- CM-E2E-008: create a prepared Memory Owner reference binding and force Task Owner CAS conflict; assert the prepared binding is invisible/unreadable, then verify idempotent revoke/expiry and source immutability. Force Task Owner CAS success followed by definitive Memory activation failure; keep the target unreadable, CAS-compensate/supersede only the exact created Task revision, and prove a later concurrent Task revision is not overwritten. For unknown activation outcome, keep the reference unreadable and reconcile using the same operation identity without premature compensation. Durable Memory promotion is tested separately under Memory requirements and is not part of this saga.
- CM-E2E-009: saturate each applicable Project/Worktree/Run/Agent/Plugin budget with concurrent work across two instances; assert no overcommit, bounded queues/backpressure, per-scope fairness, cancel/drain, idempotent reservation settlement and no source lookup for rejected work.
- CM-E2E-010: approve a transfer preview, advance only the target binding revision while preserving target generation, then commit; assert the stale preview/fence is rejected before receiver invocation and the user must review a new preview digest.

PERF-CM-001 fixes Star-owned corpus/query/answerability labels and hashes, source/scope/ACL mix, provider/model/index/profile/runtime/DB versions, hardware, concurrency/cache/retries/seed/deadlines and byte/token/cost budgets. It reports retrieval precision/recall/MRR/nDCG separately from answerability/abstention, citation support/completeness, cross-session continuity, transfer fidelity, ACL isolation, p50/p95/p99, build/transfer latency, throughput/index lag, CPU/RSS/storage/network/provider cost, queue/backpressure/cancel/recovery. Numeric targets remain OPEN until Star baseline measurement and owner approval; skip/fallback/partial cursor/missing receipt is NOT_RUN/BLOCKED, never pass. No GBrain score is copied.

## §4 WBS evidence map

| Context WBS item / consumer mapping | FR / AC | Required evidence | State |
|---|---|---|---|
| 6.8.1 Context Manager and Context Owner contract | FR-CM-001 / AC-CM-01 | owner/interface matrix and cross-owner write exclusion | OPEN / NOT_RUN |
| 6.8.2 bounded assembly and privacy | FR-CM-002, FR-CM-006 / AC-CM-02, AC-CM-06 | provenance, scope, budgets, source-currentness and minimization | OPEN / NOT_RUN |
| 6.8.3 global defaults and authorization | FR-CM-002, FR-CM-003 / AC-CM-02, AC-CM-03 | actor-global, home-tenant RLS anchor, sibling/task/team negatives | OPEN / NOT_RUN |
| 6.8.4 Task Card target binding and saga | FR-CM-004, FR-CM-013 / AC-CM-04, AC-CM-13; proposed FR-MM-017/AC-MM-14 | source/target owner receipts, CAS target revision, immutable lineage and recovery | OPEN / NOT_RUN |
| 6.8.5 Task/Runtime transfer and commit fences | FR-CM-005, FR-CM-006, FR-CM-011, FR-CM-013 / AC-CM-05, AC-CM-06, AC-CM-11, AC-CM-13; Context integration 7.8.5–7.8.6、7.8.11 | operation grant, source/target fence, exact receiver snapshot/revision, target receipt, cancel/drain and saga recovery | OPEN / NOT_RUN |
| 6.8.6 invalidation, recovery and budgets | FR-CM-005, FR-CM-007, FR-CM-010, FR-CM-011, FR-CM-012, FR-CM-013 / AC-CM-05, AC-CM-07, AC-CM-10–13 | event gap/revoke fencing, partial/unknown, five-level fairness/backpressure/restart, saga compensation | OPEN / NOT_RUN |
| 6.8.7 Canvas WorkItem projection | FR-CM-008 / AC-CM-08; consumer 8.5.4 | existing WorkItem link, no duplicate task, no ACL inheritance | OPEN / NOT_RUN |
| 6.8.8 global UI, performance and integrated validation | FR-CM-009, FR-CM-010, FR-CM-012 / AC-CM-09, AC-CM-10, AC-CM-12; Task Card consumer integration 8.7.9、8.7.12、8.7.13; 9.17 | global nav, Task Card Context tab, reproducible workload, hierarchical resource limits and independent review | OPEN / NOT_RUN |

The Context phase rows 6.8.1–6.8.8 and consumer rows 8.5.4, 8.7.12, 8.7.13 and 9.17 are recorded in the project WBS. Agent Harness rows 7.8.5–7.8.6 and 7.8.11 plus Task Card Shared Memory row 8.7.9 are cross-workstream integration points; they do not transfer ownership or authorization to Context Manager. All associated acceptance criteria remain OPEN / NOT_RUN.

## §5 Execution state and gaps

All AC-CM-01..13, CM-UT/PG/E2E/PERF suites are OPEN / NOT_RUN. The current Context repository is in-memory; no durable Context Owner evidence was found in the bounded source search. Runtime pairing and receiver durable acceptance, source/target fence owners, hierarchical resource-budget owners, Memory target-binding saga, Canvas target owner freshness, approval and implementation of the 10-table Context Owner inventory, cross-owner table-set reconciliation, target PostgreSQL/RLS/grants, user-global Task Card default, UI, and benchmark baseline remain unverified.

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.1 | 2026-12-05 | 建立 FR-CM-001..010 / AC-CM-01..10、source/target receipts、Task Card/Runtime transfer 与 Canvas owner testing；全部 OPEN / NOT_RUN。 |
| v0.2 | 2026-12-06 | 加入撤权/receiver commit 竞态、五层预算压力与 Memory/Task binding saga failure-injection；所有 AC 继续 OPEN / NOT_RUN。 |
| v0.3 | 2026-12-06 | 增加 target binding revision-only preview invalidation 与精确 Task revision saga compensation cases；更正 7.8/8.7.9 已有行与新 WBS linkage proposal 的区别；所有 AC 继续 OPEN / NOT_RUN。 |
| v0.4 | 2026-12-06 | 增加 10 张候选表的完整性/W/T/M/RLS/grants 验收用例，并将 AC 状态保持 OPEN / NOT_RUN。 |
| v0.5 | 2026-12-06 | 将 FR-CM-001..013 / AC-CM-01..13 同步到项目 WBS 6.8.1–6.8.8、8.5.4、8.7.12–8.7.13 与 9.17；所有验收仍 OPEN / NOT_RUN。 |
