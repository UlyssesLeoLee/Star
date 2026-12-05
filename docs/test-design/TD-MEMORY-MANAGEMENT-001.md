# TD-MEMORY-MANAGEMENT-001 — 记忆范围与生命周期测试设计

> 版本：v0.4，2026-12-05；状态：测试计划 / 所有用例 NOT_RUN。
> 上游：[SRS-MEMORY-MANAGEMENT-001](../requirements/SRS-MEMORY-MANAGEMENT-001.md)、[BD-MEMORY-MANAGEMENT-001](../basic-design/BD-MEMORY-MANAGEMENT-001.md)、[DD-MEMORY-MANAGEMENT-001](../detailed-design/DD-MEMORY-MANAGEMENT-001.md)。
> 本文件定义执行计划，不是单测、PostgreSQL/Neon、UI、E2E、性能或生产结果。

## §0 测试范围与准入条件

验证 Memory Manager 的 source registry/adapter、Memory Owner consent/authorization/content/revision/RLS、source-origin lineage、capture 与 promotion 分离、scope 身份、Task Card/Canvas 隔离、candidate/conflict review、W/T/M retention、invalidation/forget、auth-first multi-method retrieval、citation/completeness、RunMemorySnapshot、cancel/drain、fairness/backpressure、benchmark 与管理 UI。任何 test double 只能验证 adapter/算法逻辑，不能证明 owner 当前授权、source-ingest consent、持久 Outbox/Inbox、数据库 RLS 或生产连接。Memory Manager 不得直接写 Memory Owner 表。

当前源码中 G.6 `ShortTermMemory`/`LongTermMemory` 和 REST `/api/v1/memory` 仍是 in-memory façade，memory route 源码含任意 JSON/agent ID 与 nil tenant placeholder；正式 router 有 `/api/v1/memory` 404 回归断言。本文将该旧 route 视为不得直连 Manager/Owner 的负向测试目标，不能凭源码存在或先前 404 断言推断新 Owner API/部署路由验收已完成。`MemoryKind`、`MemorySourceRefV1`、`MemoryRefV1`、candidate/revision/receipt/retrieval-bounds/Run snapshot 已有部分共享 DTO；source-origin metadata 与既有 owner lineage 的向后兼容版本演进是新测试前置条件。所有断言尚未在本轮运行。

下列依赖缺少时，对应集成/端到端用例记为 `BLOCKED / NOT_RUN`，不能改为 mock pass：

1. Project、Task Card、Canvas、Lane、Worktree、Context、Run 的 canonical owner identity 与版本化授权/current revision receipt；
2. Memory Owner 持久化事务、物理 schema/index、所有表的 W/T/M 分类、RLS/grants 与可丢弃的真实 PostgreSQL 环境；
3. Source Owner transactional Outbox 与 Memory/Run Owner durable Inbox/receipt、gap recovery 与幂等语义；
4. 已选 profile owner、版本/digest、预算/TTL/队列上限、加密/KMS/forget evidence；
5. Run Runtime、模型/工具 commit owner、UI 授权入口和受控 target environment。
6. Memory Owner versioned first-capture/ongoing-sync consent API and receipts, distinct promotion/review authorization, source adapter registry/contract lifecycle and retry/reconcile cursor owner;
7. `MemorySourceRefV1` v1 compatibility plus versioned source-origin sidecar extension in candidate/revision, Memory Owner content/RLS path and Memory Manager derived index/search contract;
8. global configurable app navigation / authorized scope selector, Task Card/Canvas consumer links, CLI/GUI/Runtime/Host source bindings and fixed Star benchmark fixture/workload/approved target policy.

## §1 证据格式与判定规则

每次执行保留：commit SHA、Rust toolchain/前端版本、测试 ID、命令、环境类别、迁移版本、fixtures 是否真实 owner-backed、输入 scope/actor/capability、owner receipt IDs/generation、运行时间与结果、失败/重试/取消结果、日志或测试报告位置。密钥、连接 URI、token、源正文、客户数据不进入报告或日志；目标环境变量只记录“已配置/未配置”和 secret-free locator。

每个 AC 仅当其完整正/负路径均在该层级要求的真实组件执行，且 receipt/数据库状态可独立核对时通过。单测通过不能代替 PostgreSQL/RLS；PG 测试不能代替 hosted/Neon 部署；组件 E2E 不能代替撤权、长时恢复或性能验收。

## §2 FR/AC 到测试层级矩阵

| FR / AC | 单元与性质测试 | Owner/PG 集成 | UI / E2E / 目标环境 | 当前状态 |
|---|---|---|---|---|
| FR-MM-001 / AC-MM-01 | ScopeRef 解析、Task Card 是 Branch 子项、Canvas 是 Lane sibling/可选 Worktree binding、六种 persistent scope 与 snapshot 非 scope 类型。 | 每种 owner 返回唯一 canonical ID；不存在、重复/错绑 ID 必须拒绝。 | 各入口显示当前 scope，真实 Task Card、Canvas、Worktree、Lane、Project 与个人 owner 分别创建/读取。 | NOT_RUN |
| FR-MM-002 / AC-MM-01/02 | Allowlist 仅包含显式资源；兄弟卡、Canvas、别的 actor global memory 永远被排除。 | 撤销 read/write 与 owner generation 变化后，原 receipt 立即过期/需 revalidate；跨 tenant/RLS 拒绝。 | 在资源切换、GLOBAL chat 与撤权期间检查 UI、结果、count、cache 均不泄漏。 | NOT_RUN |
| FR-MM-003 / AC-MM-03 | 五种 kind 与 scope 交叉；旧 source revision 标 stale/conflict，不 last-write-wins。 | source update、策略版本改变与过期之后，旧 index/ref 不得返回。 | 逐种 kind 展示正确状态/来源且不能覆盖当前 owner source fact。 | NOT_RUN |
| FR-MM-004 / AC-MM-04 | Agent 不可批准；共享 scope proposer≠approver；user-global actor 只显式确认本人通用偏好；同 key/different payload 冲突。 | 具名 actor、capability、有效 receipt、重复审批/超时未知情况下 owner receipt 一致且不双提交。 | 未审批 candidate 从 durable retrieval 消失；精确目标/正文可见且默认不自动晋升。 | NOT_RUN |
| FR-MM-005 / AC-MM-05 | 跨 scope 复制不扩大 ACL；缺 target、过宽 source、敏感/缺 receipt 时 fail closed。 | source read 与 target write 分别授权；真实 owner-local commit、CAS、Outbox 同事务。 | 六种 target scope 的晋升与拒绝流程，UI 反映 owner receipt。 | NOT_RUN |
| FR-MM-006 / AC-MM-06 | Durable revision 缺 scope/kind/source digest/approval/owner receipt/expiry 等字段时不能 active。 | 逐表 W/T/M、tenant isolation、RLS 与 lineage foreign reference 核验；交易回执 append-only。 | provenance 仅对当前可读 actor 可见；失权后不得展示来源正文。 | NOT_RUN |
| FR-MM-007 / AC-MM-02/03 | 检索 mock 验证 auth-first 顺序与侧信道结果固定；无权 partition 不进入 Retriever。 | 用真实 source owner ACL/currentness、Memory Owner PG partition + RLS，证明授权前后命中集合差异无泄漏。 | 浏览器与 API 观察禁止跨 scope 读取、count/cache timing side channel。 | NOT_RUN |
| FR-MM-008 / AC-MM-07 | Invalidation event 去重、乱序、generation gap、lineage closure 纯逻辑测试。 | Owner Outbox/Inbox 故障注入：duplicate/lost/reorder/restart/owner unavailable；索引 fence 先抑制再恢复。 | 撤回、编辑、撤权、archive/delete 后 Run 停止派发并展示 partial/unknown/receipt。 | NOT_RUN |
| FR-MM-009 / AC-MM-05/07 | Forget state machine：精确目标、重复请求、unknown 原 request query、不能误报完成。 | PG tombstone、generation suppression、payload/key erase evidence、owner receipt/finalizer reconciliation。 | 授权 UI 展示 impact list、已完成/待处理/unknown；无第三方模型忘记承诺。 | NOT_RUN |
| FR-MM-010 / AC-MM-08 | Snapshot 精确 refs/profile/budget/digest/hash；过期 fence、budget overflow、取消竞争。 | Run owner 持久 pin/consumption/cancel receipts；source owner revoke 后 cancel/drain；工具 commit owner 重新授权。 | 真实 Run/Agent 只消费固定快照；多 Agent 负载下公平、有界、背压与恢复。 | NOT_RUN |
| FR-MM-011 / AC-MM-09 | `MemorySourceAdapterV1`/origin sidecar version/provider/session identity; keep source identity orthogonal to memory scope/kind and reuse `MemorySourceRefV1`/`MemoryRefV1` contracts. | Registry/read/capture authorization receipt, Memory Owner currentness and Home Tenant anchor/RLS are distinct evidence; verify v1 read compatibility plus versioned origin metadata for new source captures. | Global Memory Manager enumerates only authorized sources/scopes; Task Card is a consumer view, not registry owner. | NOT_RUN |
| FR-MM-012 / AC-MM-09/10 | `capture_once` and `ongoing_sync` consent generation are independent; consent and source ACL are both required; source-ingest consent never grants target scope promotion. | Memory Owner consent command/receipt is durable/actor-fenced; source owner read/capture receipt current; promotion has separate Review and target-write receipt. | No implicit capture on connection/provider use; no promoted retrieval until explicit candidate approval and owner commit receipt. | NOT_RUN |
| FR-MM-013 / AC-MM-10 | Cursor replay/gap/version drift/revoke/archive/forget idempotence; exact duplicate/conflict revisions preserved with no LWW. | Owner Outbox/Inbox and Memory Owner consent/revision/reconcile receipts, queue suppression on unknown and owner restart recovery. | Review/history restore writes a new CAS revision; legacy `/api/v1/memory` remains 404 and is not reused. | NOT_RUN |
| FR-MM-014 / AC-MM-11 | Retrieval order is auth-first on exact allowlist; source weights alter rank only; lexical/semantic/typed link modes and citation/freshness/completeness envelope are fixed by profile. | Memory Owner authorization/RLS before index read; source/owner watermark, generation and MemoryRefs verified; no cross actor/scope/count/cache/timing leak. | Fixed cases cover retrieval ranking, answerability/abstention, citation support, partial index, unanswerable and stale source responses as separate measures. | NOT_RUN |
| FR-MM-015 / AC-MM-12 | UI state derives from current owner receipts; perf/quality events bounded and do not contain source bodies; profile and benchmark manifest hashes are reproducible. | Health/cursor/consent/review/forget impact and run receipts queried from canonical owners; budgets/fairness/queue/backpressure/cancel metrics independently observed. | Global configurable app nav (not Lane tab), scoped Task Card/Canvas links, connector/writer/date/history/review/rollback UI; full Star benchmark and resource profile. | NOT_RUN |

## §3 必须实现的测试集合

### 3.1 单元与契约测试

| Test ID | 断言 | 层级 |
|---|---|---|
| UT-MM-001 | ScopeRef 每种身份规范化；Branch 不被当作独立 memory scope；Run snapshot 不能进入 persistent scope 枚举。 | 单元 |
| UT-MM-002 | 六类 scope 与五类 kind 轴正交；User kind 不自动成为 user-global。Identity home-tenant anchor 仅验证同一 actor 的 UserGlobal scope；错误 actor、错误 generation、team tenant 代替 home tenant 均失败关闭。 | 单元 |
| UT-MM-003 | task-card siblings、Task Card/Canvas、两个 Canvas、两个 Worktree 与两个 Project 的索引 partition 不交叉。 | 单元/性质 |
| UT-MM-004 | Retriever 只能收到已授权的 exact partition allowlist；授权未知、owner timeout、receipt stale/generation mismatch 发生在查询前。 | 单元/契约 |
| UT-MM-005 | Agent 不能 approve/promote/forget；共享 scope proposer=approver 被拒；只有显式个人 user-global 通用偏好确认按 policy 例外。 | 单元 |
| UT-MM-006 | Idempotency digest 覆盖 operation、完整 DTO、scope/target、expected revision、receipt references 与 policy digest；同 key 不同命令冲突；同 key 同命令返回 exact typed receipt。 | 单元 |
| UT-MM-007 | candidate TTL/字节/数量、retrieval hits/tokens/context bytes/queue 并发超限失败闭合；缺 profile 上限不得启用。 | 单元 |
| UT-MM-008 | stale/conflict/partial/unknown 状态不会进入 active retrieval；last-write-wins 禁止。 | 单元/性质 |
| UT-MM-009 | Snapshot 固定 ref revision/digest、allowlist、owner fence、profile digest、预算；新 Run 不得复用已 pin 的 snapshot。 | 单元 |
| UT-MM-010 | Source event duplicate idempotent；乱序/gap 进入 reconcile；Memory owner receipt incomplete 时保留 retrieval suppression。 | 单元 |
| UT-MM-011 | source origin metadata/version digest 和 host/session/run/worktree/task generation 经 adapter DTO 规范化；它不修改现有 `MemorySourceRefV1` owner/resource/revision/generation/digest/receipt 语义，也不改变 `PersistentMemoryScope`/`MemoryKind`/`MemoryRefV1`。旧 V1 可读但标 `origin unavailable`；新来源输入需版本化 candidate/revision 扩展。 | 单元/契约 |
| UT-MM-012 | Capture-once、ongoing-sync、source-owner ACL/read、Memory Owner capture consent、target-review/promotion 是不同 capability/receipt；任何一项过期/revoked 都不能被另一项替代；user-global 仍绑定 actor + Identity home-tenant anchor。 | 单元/性质 |
| UT-MM-013 | 未解析或已变化的 CLI/GUI/Runtime host/session/Run/Worktree/Task binding 不调用 adapter；任意 shell/output、full transcript、GUI screenshot/DOM、secret、cookie、provider-private memory 和 hidden reasoning 由 capture allowlist拒绝。 | 单元/契约 |
| UT-MM-014 | source cursor/generation/idempotency 在 retry/restart/reorder/gap/outage 后不跳过 owner receipts；source archive/revoke/consent revoke 立即 fence manager queues/projections；owner receipts 闭合前只允许 partial/unknown。 | 单元/故障 |
| UT-MM-015 | Ranking source label/weight 只影响 authorized partition order；attempted weight/metadata cross-tenant scope manipulation 不扩大 allowlist、不触发 hidden count/cache side channel。 | 单元/性质 |
| UT-MM-016 | Exact citation、source revision/digest、lineage/origin ref 和 index generation 与 returned MemoryRef 对应；incomplete cursor/rebuild/unknown auth 产生 partial/unknown，不能解释为无记忆。 | 单元/契约 |

### 3.2 Owner contract 与 PostgreSQL 集成

| Test ID | 真实依赖/故障注入 | 通过条件 |
|---|---|---|
| IT-MM-001 | 每个 Resource Owner 独立身份和当前 actor ACL API | receipt 对 actor/capability/resource revision 绑定；owner 当前授权结果可在撤权后重新核验；无 owner 的 scope 未接入。 |
| PG-MM-001 | disposable PostgreSQL 的 migration/version + 全 Memory Owner relations | 迁移顺序/回滚边界明确，所有实际表有主类、owner、retention、RLS/grants，越租户读写拒绝。 |
| PG-MM-002 | T/M tables 以低权限 app role + 13 类 RLS 测试矩阵执行 | 各 tenant/resource owner 范围只读写自身；owner/admin 例外有明确 identity/capability；user-global 使用 Identity owner 的 immutable personal/home tenant 作 RLS anchor，team context 不改变 anchor 且每次访问需 actor receipt；绕过 role 不可服务于 Agent。 |
| PG-MM-003 | Memory revision CAS + 两个并发 approver/不同 digest | 只有一个 expected revision commit；另一个 conflict 保留可对账来源；Outbox 和业务事实同一 owner transaction。 |
| PG-MM-004 | idempotency duplicate/different payload/expired key/response replay | 重复请求不产生第二条业务事实；相同 key 不同摘要不可覆盖；回放响应与原始 receipt 精确一致。 |
| PG-MM-005 | source event Outbox → memory Inbox duplicate/gap/outage | receiver commit 前不 ACK；幂等、gap recovery、generation fence 和 restart 后可重放；unknown 状态不解封 index。 |
| PG-MM-006 | real vector/search index with authorization partitions | authorization filter 发生在 retrieval 前，不能通过 candidate count、index cache、排序位置泄漏无权资源。 |
| PG-MM-007 | forget + encryption/KMS test key + backup/index reconstruction | durable facts保留 tombstone；当前代际不可检索；如宣称 payload/key erase complete，须有独立可复验 key/backup/index receipts。 |
| PG-MM-008 | Memory Owner capture/sync consent tables/commands + origin sidecar v2 candidate/revision migration + Identity home-tenant mapping receipt | owner-local grant/revoke receipt is CAS/idempotent and binds actor/source/purpose/field allowlist/generation; request tenant cannot override immutable home tenant; team tenant context cannot bypass actor auth/RLS; v1 records remain readable while new adapters require exact source-origin ref/digest; Manager never writes Owner tables. |
| PG-MM-009 | persisted index projection/service under owner-controlled RLS and exact scope partitions | index rebuild/partial failure cannot create a parallel content/authorization owner; Memory Owner current ACL, consent, source revisions and RLS gate final refs/content; revoked or incomplete partitions stay suppressed. |

真实 PostgreSQL 连接未配置或目标 schema owner 尚不存在时，上述 `PG-MM-*` 都必须报告 `NOT_RUN/BLOCKED`；不能将 repository mock、SQLite 或 in-memory router 标记为 PG/RLS pass。

### 3.3 E2E、恢复与性能

| Test ID | 场景 | 通过条件 |
|---|---|---|
| E2E-MM-001 | 经真实登录在 Backlog Task Card、Canvas、Worktree、Lane、Project、个人 user-global UI 执行 read/propose/approve/reject/forget；选择 team tenant 后验证 actor-global anchor 不变。 | 各 owner 身份/授权精确匹配；home tenant 锚点来自 Identity owner；team membership 不替代 actor authorization；错误 scope 未调用；未接入 owner 时所有读写关闭且显示准确状态。 |
| E2E-MM-002 | Task Card 与 Canvas sibling、不同 Branch/Worktree/Project、GLOBAL chat 切换与 localStorage 数据残留攻击。 | 无数据跨越，客户端/seed/localStorage 不能伪造 owner memory 或 ACL。 |
| E2E-MM-003 | source message edit/recall、Project/Run member revoke、Canvas archive、Worktree detach/delete。 | Source owner durable fact 触发 Memory/Run owner inbox；新 retrieval 立即被 fence，Run cancel/drain receipt 闭合后报告完整/部分状态。 |
| E2E-MM-004 | 多 owner 请求超时发生在不同 commit 点后恢复。 | 每个 owner 以原 request ID 查询事实，不跨 owner 补写；任何 unknown 阻断安全继续。 |
| E2E-MM-005 | 通过全局可配置 App 导航打开 Memory Manager；验证它不占 Lane tabs/Task Card，不同 scope selector 逐次 reauth；在 Task Card/Canvas 仅打开当前 context consumer view。建立 CLI/GUI/Runtime source，分别确认 one-time capture/sync，review duplicate/conflict/revision-history，恢复旧版本为新 CAS revision，显式将 candidate 发到另一 target scope。 | lane/tab/TaskCard boundaries match AGENTS IA; capture and sync consents separate from target promotion; Memory Owner/source/target receipts and UI versions/provenance match each action; connected/authorized/current/complete statuses not conflated; unknown/outage state blocks and displays truthful impact. |
| PERF-MM-001 | Star-owned immutable corpus and workload manifest; fixed exact/keyword, paraphrase/semantic, multi-evidence/temporal, typed-relationship, conflict/dedupe/source ranking, answerable/unanswerable, citation, source-isolation/ACL-negative, partial-index and stale-source cases; pin dataset/query/qrels hashes, software/adapter/index/profile generations, provider/model/embedding/reranker, hardware/DB/runtime, tenant/scope mix, cache, concurrency, retries, timeout, cost/token/byte budget and seed. Measure retrieval ranking metrics (recall@k, precision@k, MRR/nDCG and paired gains/losses) separately from answerability/abstention, supported answer, citation precision/completeness, write-back fidelity, cross-session continuity and ACL isolation; record p50/p95/p99, ingest throughput/index lag, queue/backpressure/cancel/recovery, CPU/RSS/disk/network/provider bytes/cost, quality and authorization errors. | Owner/product must approve numeric thresholds after a Star baseline is measured; until then record reproducible baseline and open gaps only, with no pass/SLA claim. An unexecuted/skipped cell, missing receipt/manifest, provider fallback, incomplete cursor, unobserved requested feature, or unaccounted cost is NOT_RUN/BLOCKED, not pass. |
| STAB-MM-001 | 多 Run 长时间压力、慢消费者、provider timeout、反复撤权、进程重启。 | queues/cache bounded，公平性/背压有效，取消/drain 与 Outbox/Inbox recovery 达到经批准的 SLO；未验证环境不能关闭 WBS。 |

## §4 WBS Phase 10 证据映射

Memory Manager implementation 与已有 Memory Phase 10 同步追踪，使用主 WBS 已分配的 6.7 IDs；Task Card 与 CLI/GUI/Runtime 等 consumers 只作为 7.8/9.16 dependencies，不新建 Memory phase：

| WBS | FR / AC | 设计与验证证据 | 当前状态 |
|---|---|---|---|
| 6.7.1 Memory Owner request-time auth/currentness/API/RLS | FR-MM-001/002/005/007/012/014; AC-MM-01/02/05/09/10/11 | Memory Owner source/target/actor/consent receipt, RLS/home-tenant anchor, auth-first exact partition search, revocation negatives; SRS §2/§3/§4, DD §1/§2/§5 | OPEN / NOT_RUN |
| 6.7.2 canonical Memory Management module/manager contract/workflow | FR-MM-011/015; AC-MM-09/12 | Manager vs Owner/module boundaries, owner APIs, bounded lifecycle/workflows, global nav/consumer placement; SRS §0/§2, BD §0/§2/§8, DD §0/§2/§7 | OPEN / NOT_RUN |
| 6.7.3 source registry origin kind/adapter/provider/runtime/session identity/version/capability/provenance | FR-MM-006/011/012; AC-MM-06/09 | origin sidecar + existing `MemorySourceRefV1`, provider/adapter/session digests, source facts vs scope; v1 read compatibility / v2 new write contract | OPEN / NOT_RUN |
| 6.7.4 source adapters/import-export through Manager + Owner | FR-MM-008/011/012/013; AC-MM-07/09/10 | source ACL + ingest consent, minimization, adapter replay/cursor/gap/reconcile/receipt/fence and exact revision conflict review; no direct Owner table writes | OPEN / NOT_RUN |
| 6.7.5 retrieval/query/index/bounded cache/queue/currentness | FR-MM-007/014/015; AC-MM-02/11/12 | lexical/semantic/typed link ranking on owner-authorized partition; exact citations/freshness/completeness; cache/bounds/backpressure/current source checks | OPEN / NOT_RUN |
| 6.7.6 retrieval quality/performance/isolation/backpressure benchmark gates | FR-MM-014/015; AC-MM-11/12; PERF-MM-001 | Star corpus/workload manifest, ranking vs answerability/citation/continuity/isolation metrics, p50/p95/p99 and resource/cost budgets; thresholds OPEN until measured | OPEN / NOT_RUN |
| 6.7.7 UI consumers + CLI/GUI/Runtime integrations | FR-MM-004/009/011/015; AC-MM-04/05/09/12; E2E-MM-005 | global configurable App nav separate from Lane tabs/Task Card; scope reauth, Shared Memory consumer links, source/review/history/health UI; consumer rows 7.8 and 9.16 | OPEN / NOT_RUN |
| 6.7.8 lifecycle/Run snapshot/forget/candidate review/conflict/receipts/independent validation | FR-MM-003/004/005/008/009/010/013/015; AC-MM-03..08/10/12 | generation fence, receipts, CAS conflict/restore, forget, candidate approval distinct from ingest consent, Run snapshot/cancel/drain and source incident recovery | OPEN / NOT_RUN |
| 7.8 and 9.16 consumer dependencies | FR-MM-010/011/015; AC-MM-08/09/12; E2E-MM-005 | Task Card Shared Memory and CLI/GUI/Runtime consumers use same Manager/Memory Owner; no consumer-local authority/store; per-call source/scope reauthorization | OPEN / NOT_RUN |

Existing Phase 10 remains the Memory acceptance stage. Its evidence crosswalk is:

| WBS | 设计证据 | 执行证据与关闭条件 |
|---|---|---|
| 10.1 | SRS §1/FR-MM-001/011，BD §1/§2，DD §1/§2 | 所有 scope/source identity 的 canonical owner/ID/receipt 已由 owner API integration 证明；Task Card/Canvas、source origin/scope 差异完成映射；home-tenant anchor unchanged。 |
| 10.2 | SRS §3/§4/FR-MM-002/007/014，BD §2/§5，DD §1/§5 | owner currentness/RLS/auth-first 的正负 PG/E2E 用例通过，scope sibling/source isolation 无侧信道；source weight cannot authorize. |
| 10.3 | SRS FR-MM-004/005/009/012，BD §3/§8，DD §4/§5.2/§7 | capture consent 与 target promotion approval 分离；审批权限、不可自批、user-global confirmation、跨 scope 晋升、forget receipt 在真实 owner 上通过。 |
| 10.4 | SRS FR-MM-003/006/008/011/013/AC-MM-03/06/07/09/10，BD §4/§6/§7，DD §3/§5.3/§6 | W/T/M + RLS；source outbox/inbox lost/duplicate/gap/revoke/archive/delete/version drift/cursor recovery 实测。 |
| 10.5 | SRS FR-MM-010/014/015 / AC-MM-08/11/12，BD §5/§9，DD §1.3/§5.1/§5.3/§6.3/§8 | Run owner snapshot pin、budget/profile digest、owner-controlled retrieval/citations、撤权 cancel/drain 与工具提交点复验实测；Star workload performance target review. |
| 10.6 | SRS FR-MM-001/002/004/005/006/009/011/012/015; AC-MM-01/02/04/05/06/09/10/12；BD §8，DD §7 | 全局可配置 Memory Manager app nav、不占 Lane tabs；Task Card/Canvas 仅当前 owner-backed consumer view；真实 receipts、scope hints、review/history,失权后隐藏 source body 与 actor-global 独立设置。 |
| 10.7 | 本矩阵；FR-MM-001..015 / AC-MM-01..12 | 独立设计审查；AC-01..12 全量证据；实际目标环境、安全/性能/恢复/回滚发布门全通过后关闭。Star benchmark manifest/target 必须有自身测量，不得移植 GBrain 分数。 |

## §5 执行状态与缺口

截至 2026-12-05，本文件只是可执行测试计划；AC-MM-01..12、UT/PG/E2E/PERF/STAB 用例均 `NOT_RUN`，不表示产品 owner 已接受默认审批策略、schema、adapter contract 或预算。Memory Owner capture/sync consent API、source-origin v2 candidate/revision contract、canonical source/target owner receipts、Memory Manager persistence/search projection、Run snapshot、KMS、PostgreSQL/Neon、global Memory app nav/consumer UI 与真实 CLI/GUI/Runtime adapters 尚未通过本计划验收。正式 router 的 `/api/v1/memory` 404 断言仅是旧内存 route 的负向屏障，不代表新 API 已接入。部署与性能 thresholds 待 Star workload baseline、owner profile 和硬件/provider 目标获批后设定；未定量的 Star quality/SLO target 均 `OPEN`，不得采用 GBrain 数值。任何 missing/partial/unknown 证据保持 Phase 10 与 WBS 6.7 OPEN。

| 版本 | 日期 | 修订内容 | 审核 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 建立 FR/AC/WBS 到 UT/owner/PG/RLS/E2E/性能目标门的测试映射，列明真实依赖、通过证据和 NOT_RUN 规则。 | 架构师 (Mavis 接手 agent per DEC-008) — 待主代理独立复核 |
| v0.2 | 2026-12-04 | 标明历史审计与当前路由证据的基线边界；按 WBS 修正 10.4、10.6 的完整 FR/AC 覆盖映射；全部测试仍 NOT_RUN。 | Phase 10 独立复核修正 |
| v0.3 | 2026-12-04 | 为 user-global home-tenant RLS anchor 增加 actor mismatch、team context、current authorization receipt 的单元/PG/E2E 验收；全部仍 NOT_RUN。 | 用户明确选择；Mavis 接手审核 |
| v0.4 | 2026-12-05 | 新增 FR-MM-011..015 / AC-MM-09..12 测试矩阵，覆盖 source registry/origin v2 compatibility、双 source-ingest consent 与 target-promotion authorization 分离、旧 memory route 404、cursor/reconcile/conflict/fence、auth-first 多路 retrieval/citation/partial、global App nav/Task Card consumer UI 与 Star-only reproducible quality/performance workload。WBS 6.7.1..6.7.8 及 consumers 7.8/9.16 与现有 Phase 10 10.1..10.7 trace；全量仍 NOT_RUN，所有具体 Star benchmark thresholds OPEN。 | 多来源 Memory 管理需求与 WBS trace sync |
