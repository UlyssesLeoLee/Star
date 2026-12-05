# DD-MEMORY-MANAGEMENT-001 — 记忆范围与生命周期详细设计

> 版本：v0.6，2026-12-05；状态：设计基线候选（本次多来源设计须独立复核）；实施已获授权且仍进行中；AC-MM-01..12 与部署门尚未通过（OPEN / NOT_RUN）。
> 本文定义可实现的逻辑合同，不表示相关 owner API、数据库、索引、Memory Runtime、UI 或 provider 已接入。
> 上游：[SRS-MEMORY-MANAGEMENT-001](../requirements/SRS-MEMORY-MANAGEMENT-001.md)、[BD-MEMORY-MANAGEMENT-001](../basic-design/BD-MEMORY-MANAGEMENT-001.md)、[TD-MEMORY-MANAGEMENT-001](../test-design/TD-MEMORY-MANAGEMENT-001.md)。

## §0 目的、范围与证据边界

本文将记忆管理的 scope、source origin、owner、授权/consent、新鲜度、晋升、lineage、失效、forget、索引、Run snapshot、UI 与错误处理细化为版本化逻辑接口和 owner-local 状态机。Memory Manager 是来源 registry/adapter、ingestion、index projection/search、quality/performance orchestration 与管理 UI 模块；Memory Owner 是授权/consent receipt、持久内容/修订、RLS、commit/forget 与 owner-local receipts 的唯一 canonical owner。Memory Manager 不建立第二份权威 store 或自己的 authorization/RLS 决策；不直接写 Memory Owner 表，须通过 Memory Owner versioned API。旧 `/api/v1/memory`、`MemorySettingsPanel` 本地存储和 G.6 in-memory Store 均不是该模块实现。`ShortTermMemory` 目前是进程内 ring buffer、`LongTermMemory` 是进程内 HashMap；`routes/memory.rs` 仍构造 in-memory `MemoryStore` 并注明等待 PostgreSQL 接入。正式 router 对旧 `/api/v1/memory` 有 404 回归断言，旧路由不得接入 Memory Manager。现有 contracts 已定义 `MemoryKind`、`MemorySourceRefV1`、`MemoryRefV1`、candidate/revision/receipt/retrieval-bound/Run snapshot DTO；source adapter origin 只新增正交 metadata，必须复用 owner lineage/ref。当前 Memory Owner Postgres adapter 是窄的 actor-confirmed user-global append seam，迁移未应用，不代表一般 scope/source ingestion/retrieval 已实现。上述源代码证据不证明生产能力，测试执行仍为 NOT_RUN。

当 Project、Task Card、Canvas、Lane、Worktree、Context、Run 任一 canonical owner 无法提供本设计所需的身份、授权或 revision/fence 事实时，调用链必须返回 blocked/unknown 并关闭 memory read/write；适配器不能自行读取别的 owner 表补齐，也不能把 JWT/UI 快照转换成当前授权回执。

## §1 版本化身份与回执

### 1.1 资源身份

每个 scope 以 `{scope_kind, owner_id, resource_id}` 表示。持久 scope 为 Task Card、Canvas、Worktree、Lane、Project、user-global；RunMemorySnapshot 是 Run owner 下的一次性消费事实，不是第七种可继承 scope。解析 resource identity 时必须通过 canonical owner 返回的绑定；不得用名称、URL、本地路径、agent ID 或远端 Branch 猜测。

| scope | canonical owner 必须返回的绑定 | 初始授权策略 |
|---|---|---|
| Task Card | Task Card ID 与其实际 Branch 子项关系及当前 Worktree/Lane/Project 关系 | 只读当前卡；读取任一上层 scope 必须显式 allowlist。 |
| Canvas | Canvas ID、所属 Lane ID、可选且明确的 Worktree ID | 只读当前 Canvas；Worktree binding 为空时排除 Worktree scope。 |
| Worktree | Star Worktree identity 和当前获授权 checkout generation | 当前 Worktree；本地 checkout ref 不等于远端 Branch。 |
| Lane | Lane ID 及所属 Project ID | 当前 Lane；Project scope 需额外授权。 |
| Project | Project ID | 当前 Project；Project owner 当前 ACL 是唯一成员授权事实。 |
| user-global | 认证 actor ID | 只对本人开放；只允许通用个人偏好。 |

现有 Task Card/Canvas 的 owner 与产品目标语义有差异，Project canonical owner API 也未证实；Memory Owner 不持有这些对象的迁移权。相应 owner contract 及绑定迁移是启用前门禁。

### 1.2 OwnerAuthorizationReceipt

调用者请求 Source/Target Owner 对一个确切 actor、capability 和 resource identity 作授权/当前性判断。逻辑回执至少包含：

| 字段 | 约束 |
|---|---|
| `contract_version`, `receipt_id`, `request_id` | 版本化且可幂等查证；重复请求返回同一逻辑决定。 |
| `owner_kind`, `owner_id`, `resource_id` | 指明谁对哪项 owner-local 事实作出证明。 |
| `actor_id`, `capability`, `decision` | 区分 read/write/review/forget 等 capability；拒绝也是显式结果。 |
| `resource_revision` 或 `owner_fence` | 表示本次判断覆盖的资源/授权代际；单纯签发时间不能证明当前性。 |
| `policy_version` / `authorization_generation` | owner 可提供时必须记录；不支持当前性检测的 owner 不满足启用门。 |
| `issued_at`, `validity` 或 `revalidation_handle` | 采用 owner 明确承诺的 freshness 语义；过期或无法 revalidate 时拒绝。 |
| `integrity_reference` | 允许调用者核验回执属于声明的 owner；算法与传输由 owner contract 决定。 |

此结构是跨 owner 合同，不指定当前部署已有的签名算法或 HTTP API。Memory Owner 只保存回执引用/摘要，不复制源 owner ACL 表。Run owner 在首次模型派发前复验回执代际；工具目标 owner 在副作用 commit 前独立复验实时授权。

### 1.3 MemoryRef 与 RunMemorySnapshot

复用 `MemoryRefV1`，其字段固定 `memory_id + memory_revision + content_digest + scope + kind + lineage_digest`；它不含正文、ACL 或授权能力。复用 `MemorySourceRefV1` 保存 source owner/resource/revision/generation/digest/owner receipt，不在 adapter-origin DTO 中重复 source owner lineage。复用 `MemoryKind`、`MemoryCandidateV1`、`MemoryRevisionV1`、`MemoryOperationReceiptV1`、`MemoryRetrievalBoundsV1` 与 `RunMemorySnapshotV1`（以当前 `contracts.rs` 精确字段为准）；任何扩展须演进既有版本化 contract，不得创建互斥 `MemoryRef`/kind/scope DTO。`MemoryOperation` 当前枚举没有 capture-consent grant/revoke 操作；实施前须通过版本化 Owner API 合同新增 Memory Owner consent commands/receipts，不能借用读取授权、审批或 adapter 配置冒充 consent。`RunMemorySnapshot` 由 Run owner 保存，固定 exact memory refs、allowlist、owner receipts/fences、profile/digest/budget、generation 和 consumption/cancellation receipts。同一 snapshot 不得供另一 Run 复用。

### 1.4 Adapter source-origin metadata（新增正交合同）

`MemorySourceAdapterV1` 与 `MemorySourceRefV1` 是互补而非替代：前者说明“由哪个已登记 adapter、在什么 origin/session 下产生的输入以及其 cursor/consent”；后者说明“哪个 source owner 的什么 resource revision 由哪张 receipt 证明”。建议 source-origin record 至少固定：

| 字段 | 约束 |
|---|---|
| `contract_version`, `source_id` | source id 稳定 opaque；不能从显示名称/文件路径推导 ACL。 |
| `source_kind` | user input / Project document / Task Card / CLI / GUI / Runtime / connector 等有限 catalog。 |
| `provider_id`, `adapter_id`, `adapter_version`, `adapter_digest` | 精确固定实现与配置；升级通过新版本和 review 记录。 |
| `host_resource_id`, `host_generation`, `session_id`, `session_generation` | 对 host/runtime/session 来源按需提供；host/session identity 必须由当前 owner 解析，不能仅凭客户端声明授权。 |
| `run_id`, `worktree_id`, `task_card_id` | 对 CLI/GUI/Runtime 事件可作为 origin context。每次 ingest 仍重核 Run/Worktree/Task binding 与 owner authorization，bindings 只是来源事实而不是 ACL。 |
| `visibility`, `sensitivity`, `capture_field_allowlist`, `capture_policy_version/digest` | 明确可以采集的最小字段与敏感策略；缺失时拒绝。 |
| `consent_receipt_id`, `consent_generation`, `authorization_receipt_id` | 指向 Memory Owner 的 capture/sync consent receipt 和 source owner 当前授权 receipt；首 capture 与持续 sync 使用不同 consent。 |
| `cursor_generation`, `opaque_cursor`, `last_source_revision` | 游标只用于 adapter resume/reconcile；不得替代 `MemorySourceRefV1` 的 owner source revision/generation/receipt。 |

不要把 CLI stdout、GUI screenshot/DOM、Runtime event stream 或 provider session dump 整体作为 source payload。Adapter 返回有限 typed observation/fact/candidate 和 lineage ref；默认排除 transcript、环境、secret、provider-private memory 与 hidden reasoning。origin record 不写入 `MemoryRefV1` scope，也不扩大检索权限。

每个候选/已采纳 revision 还须保存 versioned source-origin sidecar ref，建议定义 `MemorySourceOriginRefV1 { source_origin_id, origin_digest, source_ref_digest }`，供 provenance/撤权/adapter-version 审计；Memory Owner 只保存引用和摘要，不复制 Manager registry 或 source owner ACL。`MemorySourceRefV1` v1 字段不变；现有 `MemoryCandidateV1`/`MemoryRevisionV1` 尚无 origin metadata 字段，需以兼容版 v2 candidate/revision 扩展 `source_origin_refs`，同时保持 v1 reader 对历史数据兼容。未带 origin ref 的 legacy V1 可显示 origin unavailable，但新 CLI/GUI/Runtime/connector source ingest 在 v2 owner contract 落地前不得启用。

## §2 Owner 接口与责任边界

这些是逻辑 operation contract 名称，不是已存在的 endpoint。每个 operation 必须有 contract version、owner scope、idempotency receipt 与明确定义的未知结果处理。

| Owner | 最小逻辑 operations | owner-local 权威事实 |
|---|---|---|
| Resource Owner | `resolve_scope_v1`, `authorize_v1`, `read_revision_v1`, `subscribe_changes_v1`, `get_receipt_v1` | resource identity、当前 ACL/capability、source revision、archive/delete/revoke 状态与该 owner 的 durable event/receipt。Project/Task Card/Canvas/Lane/Worktree 当前服务是否满足尚未证明。 |
| Memory Owner | `authorize_v1`, `grant_capture_consent_v1`, `grant_sync_consent_v1`, `revoke_capture_consent_v1`, `get_consent_receipt_v1`, `propose_v1`, `read_candidates_v1`, `approve_promote_v1`, `reject_v1`, `retrieve_v1`, `revise_v1`, `forget_v1`, `apply_source_event_v1`, `get_operation_receipt_v1` | 当前授权与 consent receipt、candidate/review/approval、memory revisions/payload、lineage、canonical retrieval partition/fence、RLS、最终 ref/content resolution、invalidation/forget 和 Owner receipt。Owner 可为确定授权分区签发有界、短时 query capability，并在返回前复验 refs；新增 consent operations 是目标契约，不表示当前 API 已存在。 |
| Run Owner | `pin_memory_snapshot_v1`, `record_consumption_v1`, `cancel_memory_use_v1`, `get_snapshot_receipt_v1` | 本次 Run 的不可变 refs/profile/budget/fence、实际消费和 cancel/drain 结果。Engineering Run 与执行 Run 必须映射到唯一且明确的 canonical owner。 |
| Context Owner | `resolve_context_fence_v1`, `exclude_source_v1`, `get_context_receipt_v1` | 当前 chat/context revision、排除规则和撤回状态；不代替 Memory Owner 或源消息 owner。 |
| Memory Manager | `register_source_adapter_v1`, `disable_source_v1`, `capture_once_v1`, `sync_source_v1`, `reconcile_source_v1`, `search_v1`, `get_source_health_v1`, `get_profile_metrics_v1` | 版本化 adapter/catalog config、管理 UI 状态、opaque cursor/checkpoint/reconcile 账本、ingest/retrieval 编排与可重建物理 projection/index 操作；只根据 Memory Owner 提供的有界 query capability 检索，并把候选 refs 交还 Owner 复验。不拥有 source ACL、Memory consent、candidate/review/approval facts、memory content/revision、授权/RLS 决定、commit/forget 或 Run snapshot。 |

各 Source Owner 的 durable Outbox event/envelope，以及各 consumer owner 的 Inbox dedupe、checkpoint/waterline 与 gap ledger 均为 Transaction，详见 §3 对应行。生产者在自身事实事务内提交 Outbox；消费者在自己的 owner-local 事务内原子提交业务效果、去重事实、checkpoint 与 receipt，仅在提交后确认事件。checkpoint 不构成当前授权证明。

### 2.1 跨 owner 调用顺序

1. 入口验证调用者身份与 Run/Worktree/Task binding；绑定只能由其 canonical owner 解析，不能从客户端 payload 取授权。
2. 调用者解析实际 scope identity，并把请求限制在本次显式 allowlist 与 purpose 中；source origin 与 memory target scope 分开解析。
3. Memory Owner 对本次 actor/source/target/scope 操作验证当前能力与 capture/sync consent receipt；每个 Source Owner 对 source read/capture 另行验证当前 ACL、resource revision/generation。缺失或失效任一事实即停止。
4. Memory Manager 核对 registry 中精确 adapter version/digest/capability、source generation 与 Run/session binding，按 allowlist 最小采集并写入本地 cursor/attempt facts；在校验前不得调用 adapter 拉取正文。
5. Memory Owner 只在自己的事务内记录 candidate/revision/consent/authorization/RLS facts；Memory Manager 只能通过版本化 Owner APIs 提交建议/请求与 receipt references，不能直写表。
6. 其他 owner 通过其 own Outbox/Inbox 接收通知，并各自在自己的事务内完成操作和 receipt。调用方汇总 owner-local receipts，不构造共享事务。

## §3 逻辑数据模型与 W/T/M

下表覆盖本设计所有持久或临时逻辑对象；物理表/集合与迁移仍需 DDD、owner 和目标 DB 评审。每个持久映射必须 100% 按 W/T/M 归类、执行 tenant/owner RLS 审查并满足 AGENTS.md 规定的完整 RLS 检查集。

| 逻辑对象 | 主类 | Owner | 主要键/约束与生命周期 |
|---|---|---|---|
| 候选正文、审批前比较内容、临时排序结果 | Work | Memory Owner | 有界数量/字节，policy profile 固定有限 TTL；到期物理删除；不可检索或作为授权证明。 |
| 记忆 revision 和 scope binding | Transaction | Memory Owner | `memory_id + revision`；不可变 revision、内容 digest、加密 payload reference、scope identity/kind/status/expiry-policy-version；当前 head 仅为 owner revision 投影。 |
| lineage edge 与 source reference | Transaction | Memory Owner | `memory_revision + source_owner/resource/revision/digest`；保存最小必要引用，不以未授权正文副本替代 source link。 |
| proposal/approval/commit/reject/forget receipt | Transaction | 各自事实的 owner | 显式 actor/service identity 与 request digest；owner-local、append-only 或版本化；服务 receipt 不伪造人类审批。 |
| Source Owner durable Outbox event/envelope；consumer Inbox dedupe/checkpoint/waterline/gap ledger | Transaction | Source Owner、Memory Owner、Run Owner 各自持有自己的事实 | Outbox 与源事实同一 owner-local 事务提交；Inbox 去重、已应用 checkpoint/waterline、gap ledger、业务效果和 receipt 在 consumer owner-local 事务中保持幂等且可恢复；仅事务提交后确认；持久保留并按 owner generation 对账。 |
| canonical retrieval authorization partition/fence、active memory ref/candidate/revision/content 与最终 ref resolution | Transaction | Memory Owner | Owner 在自己的事务中决定当前可读分区/代际并持有最终事实；向 Manager 签发的有界 query capability 只代表该次精确 partition 查询许可，不转让 ACL、RLS 或内容所有权。 |
| RunMemorySnapshot、消费、cancel/drain receipt | Transaction | Run Owner | `run_id + snapshot_id + generation`；不可变 exact refs/profile/allowlist；不授权后续 Run。 |
| lifecycle/security/audit facts | Transaction | 写事实的 owner | Append-only、可归因；禁止普通日志写入源正文或 secrets。 |
| scope/kind catalog、状态机与可用 scope 关系 | Master | Policy Owner | 版本化、SCD Type 2；历史版本不可物理删除；使用者固定实际 policy version/digest。 |
| retention、敏感检查与晋升 policy/profile | Master | Policy Owner | policy revision/version/digest；候选 TTL、预算、cache limit 缺值时能力不可启用。 |
| query cache、worker lease、rebuild staging 与 retry buffer | Work | Memory/Run Owner | 明确容量、TTL、取消、drain 与物理清理；失效后立即从查询面屏蔽。 |
| `MemorySourceAdapterV1` provider/adapter catalog、version/digest、capabilities、source kind schema、origin visibility/sensitivity catalog 与 retrieval/index profile | Master | Memory Manager / profile-policy owner | 版本化且保留可追溯历史；不包含用户采集同意或 source authorization。 |
| source registry binding、`origin_ref_id/digest` 与 memory candidate/revision association | Transaction | Memory Manager 保存 registry/origin facts；Memory Owner revision 只保存 opaque origin ref/digest 与 `MemorySourceRefV1`，各写各 owner-local receipt | stable identity、adapter/session generation、resource origin 与 consent generation 可审计；不把 adapter identity 当授权事实。 |
| capture-once consent / ongoing-sync consent grant/revoke 和 Memory Owner receipt | Transaction | Memory Owner | 每个 purpose/source/actor/field allowlist 独立 generation；Manager 只缓存 owner receipt ID/status，不得直接写 owner table。 |
| Memory Manager opaque cursor/checkpoint/waterline/reconcile/idempotency records、adapter enable/disable/connection status | Transaction | Memory Manager | Owner-local cursor 只支持 resume/reconcile；source currentness 由 Source Owner receipt证明；每次 disable/revoke 都可 fence。 |
| 单次 adapter poll、field projection/extraction buffer、review preview、query candidates、rerank buffer、bounded async queue | Work | Memory Manager | 最大字节/项目/并发/TTL；owner 未接纳前不可成为 active memory，且到期物理清理。 |
| persisted lexical/vector/typed-link features and physical search projection | Work | Memory Manager | 仅为可重建的派生索引，行含精确 owner/scope partition、generation、source/revision digests 与 opaque `MemoryRef`；不得保存可独立呈现的 canonical memory 正文、candidate/review/approval、ACL/consent 或 owner receipt。短 TTL/容量有界，重建后可淘汰；revoke/forget 先立即 fence，再按 owner receipt 对账并物理清理。仅以 Memory Owner 当前签发的 bounded query capability 访问指定 partition；Owner 最终解析 ref、复验 fence/授权并读取 canonical content。Manager 通过消费 Owner Outbox 与自身事务写索引，不跨 owner 写表。 |
| bounded aggregate source health/retrieval quality/performance/benchmark and index-generation receipts | Transaction | Memory Manager | 只记录 opaque IDs、version/digest、metrics、watermark 与 outcome；不存 source正文、secret、完整 prompt 或物理特征；不声称 source authorization/currentness；具体 retention/profile OPEN。 |

### 3.1 持久与临时内容处理

Transaction/Master 不物理删除；Work 必须有有限 TTL 并在时限到期后受控物理删除。Forget 对 durable memory 追加不可变 tombstone/invalidation receipt、立即撤下当前 retrieval generation，并使该 revision/payload 不可再被后续读取。若产品/法律政策要求移除 payload，详细实现须使用经批准且可证明的密钥销毁/等价不可逆抑制；目标 KMS、索引加密和恢复备份流程尚未选定前，结果只能为 partial/unknown，不能宣称 forget 完成。审计只保留最小必要的 actor、时间、目标 digest 与状态，不保留被忘记正文。

### 3.2 查询与 owner 分区索引要求

候选、retrieval projection 与 key 至少按 tenant、owner/resource scope、memory kind、current generation 分区。查询必须先得到 owner 授权集合，再访问授权分区；分区过滤、结果数量、计数与缓存 key 都必须包含 actor authorization generation/scope fence。逻辑索引需求如下，实际 SQL/向量索引类型不在此文中虚构：

- active revision lookup：`tenant + scope_kind + owner_id + resource_id + status + revision`；
- lineage invalidation lookup：`source_owner + source_resource_id + source_revision/generation`；
- expiry worker：仅 Work candidate/cache 的 `expires_at`；
- receipt/dedupe lookup：owner identity + idempotency identity；
- Run snapshot lookup：`run_id + snapshot_id + generation`，限 Run owner。

### 3.3 user-global 人工通用偏好首片：物理模型提案（OPEN）

本节只提出待评审的 Memory Owner 物理数据模型，不是 SQL migration、已选数据库/部署拓扑或已接入能力。下列 `memory.*` 是建议表名；PostgreSQL schema 名、目标数据库版本、owner service identity、grants 和实际 migration 顺序均为 OPEN。首片只处理 actor 本人亲自输入并逐项确认的通用偏好；不接收 Agent 生成内容、消息/客户/项目事实，也不将偏好送入 Agent/模型上下文。user-global 的逻辑 identity 仍是 `actor_id`；物理行的 `tenant_id` 必须由 Identity Owner 的不可变 personal/home-tenant mapping receipt 解析为该 actor 的 home tenant。mapping receipt 只证明 actor→home-tenant 绑定，不授予读取或写入权限。每次 retrieve/propose/approve_promote（绑定逐项人工确认）/revise/reject/forget 均另取 capability-specific actor authorization receipt；在 team tenant context 下也逐次核验，team context 只作请求上下文记录，绝不作物理 anchor。缺少或无法复验任一 receipt 时拒绝操作。

Memory Owner 只调用 Identity Owner 的版本化操作并保存外部 receipt ID/digest/fence；不跨 owner 读写 `star_identity` 表、不建跨 owner FK，也不复制 ACL。状态变更由 Memory Owner 本地事务提交候选结果、revision 与本 owner operation/commit receipt；retrieve 同样逐请求核验 actor capability 并生成只读 receipt。客户端不得指定 `tenant_id`；事务 RLS 上下文只能来自已核验 mapping receipt。actor 级 scope 与 physical tenant anchor 是两个不同字段/事实。

下表分类遵循 [W/T/M 横展规则](../data-design/ipa-detail/00-CLASSIFICATION-RULES.md) 与 [W/T/M 索引设计标准](../data-design/ipa-detail/00-CLASSIFICATION-W-T-M.md)：W 有明确有限 retention 与物理清理；T 事实/回执 append-only、可审计且不物理删除；M lookup/policy 版本化、SCD Type 2 且不物理删除。表名、字段和键是建议，不代表 migration 已批准。

| 建议表（实际 schema 名 OPEN） | W/T/M 与主键/关系 | 行内容、生命周期、审计与删除边界 | RLS / 索引建议 |
|---|---|---|---|
| `memory.user_global_candidate` | **W**；PK `(tenant_id, candidate_id)`。`actor_id` 是 logical owner。`memory_kind_id` 弱引用独立 lookup；不 FK 到 Identity Owner。 | 仅 pending 的人工输入候选；typed columns：`payload_reference`、`content_digest`、`payload_bytes`、`retention_period`、`expires_at`、`created_by`、`created_at`。无 mutable status 列：候选存在即 pending；确认前必须先得到 T revision 可达的 Memory-owned immutable payload ref 和 commit receipt，未知结果不得删除唯一 payload。确认/拒绝后由 Memory Owner 记录结果并安排清理，过期由其受控 TTL cleanup physical delete。TTL、最大 bytes、cleanup cadence 均 **OPEN**，缺有限值时关闭写入。 | `tenant_id` 必须是 home tenant，另按 `actor_id` fence；`ENABLE + FORCE ROW LEVEL SECURITY`。建议 BTREE `(tenant_id, actor_id, expires_at)`；候选 id 在同 tenant 唯一。跨 owner 身份无 FK。 |
| `memory.user_global_preference_revision` | **T**；PK `(tenant_id, actor_id, memory_id, revision)`；同 memory 的 revision 单调递增，写入使用 `expected_revision` CAS。`commit_request_id` FK 到本 owner operation receipt；kind/policy FK 到本 owner M 表，均 `ON DELETE RESTRICT`。 | 只保存已确认的 `UserGlobal` / `User` revision：`content_digest`、Memory Owner 加密 payload reference、来源 candidate ID（弱引用）、policy version、`created_by`、`created_at`。revision append-only；当前有效状态由对应 operation/lifecycle receipts 推导，不原地覆盖、不物理删除、不存原文 JSONB/`bytea`。payload 位置、KMS 与密钥策略 **OPEN**。 | `tenant_id` + `actor_id` 双 fence，`ENABLE + FORCE RLS`。建议 BTREE `(tenant_id, actor_id, memory_id, revision DESC)` 与 actor 最近 revision 查询索引。对本地 receipt/lookup FK 使用 `RESTRICT`；不连 Identity 表。 |
| `memory.user_global_operation_receipt` | **T**；PK `(tenant_id, receipt_id)`；`UNIQUE (tenant_id, request_id)`；revision 可按 `(tenant_id, commit_request_id)` 引用。 | Append-only，记录 `request_id/digest`、operation code、actor、expected/result revision、result digest、`home_tenant_mapping_receipt_id/digest/generation`、该请求的 actor authorization receipt ID/digest/generation、可空 `context_tenant_id`、policy version/digest、时间；confirm 还绑定被确认的 candidate ID、payload digest、actor 与确认时间。相同 request+digest 回放原 receipt；同 key 异 digest 返回 conflict。只存外部 receipt 引用，不存 ACL/候选正文。T retention/审计保留期 **OPEN**；无批准 retention 前不物理删除。 | `tenant_id` + `actor_id` 双 fence，`ENABLE + FORCE RLS`。唯一幂等键索引及 BTREE `(tenant_id, actor_id, created_at DESC)`。不允许跨 owner FK；所有本地 FK `ON DELETE RESTRICT`。 |
| `memory.user_global_policy_version` | **M**；建议键 `(policy_id, version)`；若按 tenant 分区则键含 `tenant_id`。 | 只存显式确认、允许 kind、候选有限 TTL/bytes、保留与读取策略的 typed versioned fields；`valid_from`、`valid_to`、`is_current`、`created_by/created_at/updated_by/updated_at`。SCD Type 2；物理删除禁止。对本地引用 `ON DELETE RESTRICT`。每项数值、owner、平台级或 per-home-tenant scope **OPEN**，不放入自由 JSONB。 | **OPEN**：若配置按个人 tenant 作用，`tenant_id = home tenant` 且 `ENABLE + FORCE RLS`；若是平台级公开 policy master，须由 policy/security owner 单独定 scope/grants，不混入用户数据表。未定前不得据此启用 Memory。 |
| `memory.lookup_memory_kind` | **M**；建议键 `(kind_code, version)`，当前值用受控 current index。 | 独立版本化 kind lookup（首片仅允许 `User`）；SCD Type 2、变更审计、物理删除禁止；revision FK `ON DELETE RESTRICT`。不使用 PostgreSQL ENUM。 | 仅在确认是无 actor 内容的全局 lookup 后可不设 tenant RLS；若改为 tenant-specific 必须带 home-tenant anchor 并启用/强制 RLS。范围仍待 schema review。 |
| `memory.lookup_user_global_operation` | **M**；建议键 `(operation_code, version)`。 | 独立的 user-global 操作词典（propose/retrieve/approve_promote/reject/revise/forget）；SCD Type 2、`valid_from/valid_to/is_current`、变更审计、物理删除禁止；operation receipt FK `ON DELETE RESTRICT`。不与其他模块共用通用 event/policy 表，不使用 PostgreSQL ENUM。 | 仅全局非用户数据 lookup 可免 tenant RLS；确认该假设及最小读取 grants 为 OPEN。若按 tenant 配置，使用 home-tenant anchor + `ENABLE + FORCE RLS`。 |

**RLS 与 13 类对象覆盖审查。** 候选、revision、operation receipt 三张用户数据表均须同时绑定 `tenant_id = Identity receipt 的 home_tenant_id` 与已认证 `actor_id`；建议 policy 的 `USING`、`WITH CHECK` 同时匹配两者并 `ENABLE + FORCE ROW LEVEL SECURITY`。team `claims.tenant_id` 或 team membership 不得进入此 predicate。RLS GUC 名、owner/app/cleanup role 的名称与 grants 未定；任何运行 role 不得有 `BYPASSRLS`，cleanup 只能通过 Memory Owner 的限范围路径物理删除到期 Work。RLS 只提供行隔离，不验证 Identity receipt；服务端必须先验证 mapping 与每请求 capability receipt。按 [basic-design.md §6.1](../basic-design.md) 的 13 类必带 tenant_id 对象清单，本首片逐项审查如下；它们均不是此人工偏好首片的实体，因此不建立对应资源绑定。该结论不免除本节 Memory 表的 home-tenant RLS：

| # | 13 类对象 | 本首片是否持久化 | 范围说明 |
|---|---|---|---|
| 1 | Repository Credential | 否 | 不保存连接器凭据。 |
| 2 | Local Runtime | 否 | 不保存 runtime 或执行资源状态。 |
| 3 | Worktree | 否 | 不绑定 Worktree。 |
| 4 | AgentSession | 否 | 不接收 Agent 来源或 session 内容。 |
| 5 | ContextPacket | 否 | 不消费/保存 Context packet。 |
| 6 | Feedback | 否 | 不保存反馈资源。 |
| 7 | AI Prompt | 否 | 不存模型 prompt；首片只保存人工偏好。 |
| 8 | AI Response | 否 | 不存模型输出或 Agent 生成候选。 |
| 9 | Diff | 否 | 不存差异/代码内容。 |
| 10 | Build Log | 否 | 不存 build log。 |
| 11 | Test Log | 否 | 不存 test log。 |
| 12 | PR Content | 否 | 不存 PR 内容。 |
| 13 | Symbol Index | 否 | 不建代码索引。 |

RLS 之外仍须完成各表的低权限 grants、transaction-local home-anchor 注入/清理、拒绝缺失/伪造 actor 与 cross-tenant 请求的真实 PostgreSQL 测试。候选 Work 的有限 TTL、精确 retention 列表示与 cleanup receipt 需由 Policy/Memory Owner 定值；T 事实要求 append-only、审计、无物理删除，M 需 SCD2/变更审计/`ON DELETE RESTRICT`。无候选原文落日志、无跨 owner transaction；超大时序表的分区阈值按容量评审，当前不推定分区。只提出 BTREE 逻辑访问路径，不指定 vector engine、扩展或索引类型；首片未设计向量索引。

**未决/实施门。** Identity Owner 的 home-tenant mapping receipt 与 generation/fence 是一项独立身份事实，不等于 per-request read/write/review/forget capability receipt；后者及可验证格式/新鲜度尚待 Owner contract。candidate TTL/bytes、profile owner/version/digest、Memory Owner adapter、schema owner/目标 PostgreSQL 或 Neon、migration/grants/RLS、KMS/key erase/backup、cleanup worker 身份、policy scope、vector engine 和外部 owner 连接全部 **OPEN/需决策**。当前 Codebase Memory graph transport unavailable、CodeGraph 搜索宽泛，本节仅以直接读取 SRS/BD/DD/TD、W/T/M 规则、Memory contracts 与 Identity owner brief/source 作范围内核对；W/T/M 索引 [D14.2](../data-design/ipa-detail/00-CLASSIFICATION-W-T-M.md) 明确其 100 表设计宇宙不代表生产表覆盖。本段不声称任一 owner adapter、DDL、RLS、grant、KMS、DB 或验收已经实现；实施虽已授权且进行中，AC-MM-01..08 与部署/安全门仍 OPEN/NOT_RUN。

## §4 审批、提交与冲突状态机

### 4.1 设计默认审批策略

采用 fail-closed 默认：Agent 不得批准、晋升、forget 或自行写入 durable memory。对 Task Card、Canvas、Worktree、Lane、Project 的共享 scope，candidate proposer 与 approver 必须为不同 actor；approver 必须有该 source read 与目标 scope write/review capability。user-global 只由对应 actor 管理。该 actor 可对自己亲自输入或逐项审阅的通用偏好显式确认；Agent 生成的内容必须由 actor 逐项查看后确认。owner 服务只提交有权决定，不能代签人类审批。本规则是 2026-12-04 Mavis 的保守设计默认，未宣称此前有 Ulysses 产品裁决；下游 policy owner 只能采用更严格版本，放宽须有明确版本化安全评审。

### 4.2 Candidate 与 Memory 状态

```mermaid
stateDiagram-v2
  [*] --> candidate
  candidate --> rejected: approver rejects
  candidate --> expired: candidate TTL reached
  candidate --> approved_pending_commit: valid approval receipt
  approved_pending_commit --> active: Memory Owner transaction commits
  approved_pending_commit --> conflict: expected revision differs
  active --> stale: source revision changes
  active --> invalidation_pending: revoke / recall / delete event
  active --> conflict: competing incompatible revision
  stale --> candidate: authorized rebuild proposal
  invalidation_pending --> forgotten: tombstone and suppression receipt
  invalidation_pending --> partial: owner receipt incomplete
  invalidation_pending --> unknown: outcome cannot be proven
  conflict --> active: explicit authorized resolution commit
```

`unknown` 与 `partial` 是阻断状态，不可由 retry timer 或 optimistic UI 自行改成 active/forgotten。每次 transition 都写 owner-local receipt，并用 `expected_memory_revision`/owner CAS 防止静默 last-write-wins。

### 4.3 幂等与并发

每项写命令包含 `idempotency_key`, operation version, canonical scope/target, expected owner revision, content/request digest, policy/profile digest，以及 source/target receipt references。摘要覆盖所有命令语义字段并排除幂等键本身；同键同摘要返回最初的 typed receipt/response body，同键不同摘要返回 key conflict。owner 只在自身事务内保存命令事实与 Outbox；0-row CAS 或活动键不可覆盖时返回 conflict。未知网络结果先按稳定 request ID 查询原 owner receipt，不换 key、不跨 owner 重放、不重复触发外部 side effect。

## §5 Read、Capture 与 Promotion 流程

### 5.1 Auth-first retrieval

1. Run owner 解析当前 actor、Run 绑定、source context identity、purpose、profile/version/digest、预算与显式 scope allowlist；scope 未声明时只用当前 scope。
2. 每个 allowlist scope 向其 canonical Resource Owner 核验当前 read capability 与资源 generation；user-global 仅查认证 actor 自己的 owner。读 Canvas 不隐式读 Worktree；读 Task Card 不隐式读兄弟卡、Canvas 或 Branch-wide memory。
3. Memory Owner 根据已授权的精确 resource identities 形成 allowlist 分区并签发短时、有界、绑定 actor/Run/profile/generation 的 query capability；Memory Manager 只用它查询对应物理派生索引 partition，不得先跨 partition 搜索再过滤，也不得自行推导 ACL。无 receipt/currentness、capability 过期或 generation mismatch 时不执行检索。索引存储的 partition/generation 检查是纵深保护，不是新的授权事实或 Memory Owner RLS 替代品。
4. 过滤 active、未过期且 source revision/fence current 的 revisions；检查 lineage/expiry/index generation。存在 conflict、stale、revoked、unknown 时从模型结果中排除。
5. Manager 只返回有界 `MemoryRefV1` 候选及 citation/source-origin provenance、索引代际与 completeness；Memory Owner 再对每个 ref 复验当前 ACL/consent/source lineage/fence，并从 canonical owner 内容中读取最终结果。Manager 不向 Run 提供可绕过 Owner 的正文副本。不得回传无权 scope 的 hit count/cache 差异。
6. Run owner 在单一 owner 事务中 pin exact refs 到不可变 snapshot。首次模型调用前复验 snapshot generation 和 source authorization currentness；任何错误则不派发模型请求。

### 5.2 Capture、Approval 与 Promotion

1. Agent 仅能基于本次允许的 source refs 提案；Memory Owner 记录 proposer、source identities/revisions/digests、suggested kind、候选内容 digest、policy version 与有限 expiry；candidate 保持 Work，不进入 durable retrieval。
2. UI 展示精确内容、来源/范围、潜在敏感项、目标 scope、继承范围、期限和当前审批者 capability；不能只有摘要/自动勾选。
3. 人类 approver 明确接受/拒绝并选择精确目标 scope；target owner 与 source owner 分别出具当前 receipt。跨 scope 要求 source read 与 target write 的独立授权，不因有 source read 自动获得 target write。
4. Memory Owner 验证 approver identity/policy、candidate 尚未过期、source receipts freshness、target owner receipt、expected revision 与幂等摘要；同一 Memory Owner owner-local 事务写新 revision、provenance、commit receipt 和 durable Outbox。
5. Memory Owner 在自身事务提交 canonical revision、receipt 与 durable Outbox；Memory Manager 在自己的 consumer 事务中消费该事件并刷新可重建 projection。projection 的完成/失败由 Manager 的 generation/watermark 记录；Owner 仅在必要时通过版本化 API 接受其摘要状态，不共享事务。Owner fence 尚未授权当前代际或 projection 无法证明覆盖已确认的 source waterline 时，search 返回 pending/partial，不把 revision 提供给模型，也不回滚/伪造其他 owner 的事务。

### 5.3 多来源 Capture、Index 与 Search Orchestration

1. 用户选择 source 后，Memory Manager 先查询来源注册表和 source owner 的 canonical binding，不以“已连接”推断可采集。Memory Owner 分别保存 `capture_once` 与 `ongoing_sync` consent grant/revoke operation 和 owner-local receipt；二者均绑定 actor、source/origin ID、scope/Run binding、purpose、field allowlist、visibility/sensitivity、adapter digest、policy version/digest 与 generation。Source Owner 每次另外签发当前 read/capture authorization receipt。
2. CLI/GUI/Runtime adapter 调用必须带有 Host/Worktree/Run/Task Card/session generation。每次 capture 前分别复验 owner authorization、consent generation、session currentness、策略/profile digest 与 budget；能力缺失时 fail closed。Adapter 只返回受控 typed observation、revision/cursor 和原 source owner receipts，不得提供任意 shell、hidden reasoning、cookie、secret、完整 transcript、屏幕全量录制或 provider-private memory。
3. 归一化/提取在 Memory Manager bounded Work buffer 内运行。自动抽取只形成 candidate；每条候选带现有 `MemorySourceRefV1` 列表和 source-origin sidecar ref/digest、内容 digest、敏感分类与短 TTL。dedupe/entity-link 只生成候选关系；不能自动把多个来源并为一个已批准事实。
4. Memory Owner 持久保存 candidate/revision 与既有 source-ref lineage；contract 升级后同时保存 source-origin sidecar reference/digest。旧来源撤回、cursor gap、adapter version drift 或授权 revoke 时，Memory Manager 停止采集并 fence 自身队列/derived query state，向 Memory Owner 提交事件/失效/reconcile request；Owner receipt 未闭合时仅返回 partial/unknown。
5. Memory Manager 以 versioned profile 编排 lexical/exact、semantic/vector 与可选 typed-relationship retrieval，并可选受限 rerank/synthesis；方法、数据量、provider/model/embedding/digest、scope generation、bounds 与 rank decisions 都写入 search receipt。Source label/weight 只能在 Owner 已授权且有效候选内调序。查询缺证据、完整性不确定、结果重复超限或预算耗尽时，返回显式 partial/unknown，不生成无来源回答。
6. 搜索返回 `MemoryRefV1`、citation/source-origin metadata 和 completeness envelope；Owner 在向模型交付正文前再核对 `MemoryRefV1` revision/state/ACL/consent/source lineage 与 profile budget。citation 固定 exact revision/digest/lineage；如果无法建立源引用、索引正在重建或 source cursor 不完整，空结果不能转译为“无记忆”。
7. Scheduled index upkeep 可以整理和重建 Memory Manager 所有的 derived index，不能延迟 Source Owner revoke/Memory Owner forget fence、替代 Outbox/Inbox 或重写 Memory Owner revision。index rebuild 由 Owner 授权的 generation 和 source waterline 驱动，有限分片、可取消、可重放；Manager 保存 before/after digest、watermark 与 completeness receipt，Owner receipt 仍只由 Owner API 签发。

## §6 Source invalidation、forget 与运行中撤权

### 6.1 Durable source events

Source Owner 在其本地事实事务内产生 versioned Outbox event/envelope，携带 `event_id, contract_version, owner/resource identity, event_kind, source_revision, owner_generation, source_digest/reference, occurred_at`；这类 durable Outbox 属 §3 的 Transaction 分类。Memory Owner Inbox 以 `(source_owner,event_id)` 幂等，并在同一 consumer owner-local 事务内更新去重事实、应用结果、checkpoint/waterline 和 receipt；只有事务提交后才能确认事件。重复不重复作用，乱序按 owner generation 处理，发现 gap 时按 source owner 当前 receipt/waterline 对账。consumer checkpoint 与 gap ledger 也是 §3 的 Transaction 对象，不代表当前授权。owner 不可用、generation 不单调、lineage 不完整或回执未知时，把相关 memory/index refs 立刻置为不可检索并返回 partial/unknown。

Memory Owner 只在自身事务内追加 invalidation fact、提高 generation/fence、抑制索引与缓存并发布本 owner Outbox。Run Owner 只通过自己的 Inbox/command 接收影响，取消受影响 snapshot 派发并执行 cancel/drain；目标工具 owner 在副作用 commit 前做实时 reauthorization。所有 owner receipts 都可核验前，系统不汇总为“完成”。

### 6.2 Forget

Forget 命令目标必须含精确 `memory_id + revision(s)` 或完整 scope selector；selector 不确定或未授权时拒绝执行。Memory Owner 先持久化 `forget_requested` receipt 并屏蔽 retrieval，再创建 owner-local invalidation/crypto-erasure demand；source owner 的原始资源是否删除是独立操作。Run owner 回报取消、送达和已提交副作用的各自结果；不自动重放未知的工具/模型请求。

Memory Owner 最终状态：

| 状态 | 进入条件 | UI 语义 |
|---|---|---|
| `forgotten` | Memory Owner tombstone、generation suppression、要求的不可逆 payload/key 抑制均有 receipt，依赖的 owner state 达到 policy 完成条件。 | 仅显示已证明处理范围；不声称外部模型忘记已收到内容。 |
| `partial` | 至少一个 owner/索引/密钥/Run receipt 缺失或失败。 | 显示已完成与剩余依赖；维持 retrieval suppression。 |
| `unknown` | 操作超时、commit 结果不明或 owner 无法核验。 | 禁止重用同一 scope 内受影响版本；先查询/对账原 request receipt。 |

### 6.3 Run snapshot 状态机

Run snapshot 最小状态为 `assembling → pinned → consuming → cancel_requested → draining → cancelled/complete/partial/unknown`。`assembling` 失败不得产生可消费 snapshot；`pinned` 不等于当前授权；消费前和每个需要新派发的模型阶段重新校验 owner generation/fence。失效发生时先禁止新派发，cancel/drain 在途内容并等 Run owner receipt。工具 side effect 在提交 owner 的 live check 通过前不得 commit。

## §7 UI / API 可见行为

| 页面上下文 | scope 显示 | 未接 owner/API 时 |
|---|---|---|
| Backlog Task Card 子窗口 | Task Card identity、Branch parent、允许继承的 owner scopes；Canvas 为 sibling。 | 明示未接入，读/写/晋升禁用。 |
| 当前 Canvas | Canvas ID、Lane owner、可选 Worktree binding 及各自 receipt 状态。 | 无 Lane/Worktree owner receipt 时只展示连接状态，不展示 seed memory。 |
| Worktree/Lane/Project | 当前资源 ID、scope、显式 allowlist、可见来源与审批/失效状态。 | owner currentness 未证明时不触发 retrieval 或写入。 |
| 个人 Preferences | actor 私有 user-global 项。 | 账户 owner/API 未接入时 disabled；不可把 `GLOBAL` chat 当作入口授权。 |
| Run details | pinned snapshot ID、exact ref 摘要、profile/digest/budget、消费/cancel receipt。 | 不显示“使用了 memory”或“已遗忘”等未经 owner 证明的成功状态。 |
| Memory Manager / sources | 从左侧导航右缘可配置全局 App 导航进入，跨 Project 但需 scope selector 逐次重授权；不占 Lane tabs，也不以 Task Card 作为全局 registry owner。显示 source/provider/adapter/version、连接状态、Owner ACL 与首次/ongoing consent 分离、范围/sensitivity、host/session generation、cursor/freshness/health、最近成功写入、索引代际与故障状态；可 pause/disable/reconnect/re-authorize/disconnect。 | Owner consent/currentness 或 adapter contract 未接入时明确未接入并关闭 capture/sync；不显示 connected=authorized。 |
| Task Card / Canvas Shared Memory | Backlog Task Card 子窗口和当前 Canvas 可链接当前 scope 的 memory consumer view。 | 只显示当前 resource owner 已授权的引用/候选/receipt，不管理跨 scope source registry 或其他 actor 的 user-global 记忆。 |
| Review / history | candidate/duplicate/entity/conflict 队列显示双方 exact source refs/revisions/digests、writer/source/date provenance、可选差异、当前 owner receipts 与 Keep-new/Keep-old/Both/Merge/Keep-both/Reject 等受权选择。source-ingest consent 仅授权来源采集；promotion review 另行选择 target scope、显示目标 owner 并验证 Memory Owner review + target Owner write receipt。读取历史并恢复旧 revision 时展示即将恢复内容，提交 CAS 新 revision，保留现有/旧版本历史；source concurrently changed 时拒绝并要求重新选择。 | 不允许自动 settle/LWW；每项 explicit actor review 和 Owner receipt。 |
| Search profile / metrics | retrieval profile version/digest、lexical/semantic/relationship/rerank steps、budget、citation/completeness、per-workload quality and p50/p95/p99, throughput/index lag, queue, CPU/RSS/bytes/provider cost、fence/cancel/rebuild status；可将获授权结果显式 Send to another scope。 | 未有 Star benchmark baseline 时只显示 `OPEN / NOT_RUN`，不填入参考项目分数；跨 scope 发送重新由 source/target owners 授权。 |

所有状态更新采用 owner receipt；pending/unknown 不使用 optimistic success。来源正文的查看也要重新授权，失权后只呈现允许泄漏的最小状态。日志/遥测只记录 opaque IDs、revision/digest、状态与 timing，不记录源正文、候选全文、access tokens 或 secret。

## §8 资源、安全与恢复

每个版本化 profile 必须定义且 Run 固定：最大 scope 数、最大 retrieved refs、单项/总 context bytes 或 tokens、最大 retrieval 并发、缓存容量/TTL、candidate TTL/字节上限、队列容量、deadline、重试上限、cancel/drain 行为。数值由已选部署拓扑和 owner capacity baseline 定义；profile 缺任一上限、版本或 digest 时 fail closed，本文不编造性能指标。

所有 queue/cache/connection/retry/invalidation backlog 有界；支持背压、取消和 owner restart 后 durable replay。不得用进程内广播替代 Outbox/Inbox。Tenant、scope owner 与 Run 三层分别核算容量和 fairness；单一 Project/Run 的 flood 不得耗尽其他 tenant 的保留预算。RLS/授权需要在每一个映射 T/M 表审查，Work 临时表也不得变成跨租户共享 query cache。

Star retrieval/answerability/performance evaluation 必须固定 and publish corpus/fixtures 和 hashes、question/answerability/qrels、source/scope/ACL cases、adapter/index/profile/version/digest、provider/model/embedding/reranker、hardware/runtime/DB, concurrency, cache, seed, timeout and token/byte/cost budget。检索排序指标 (recall@k/precision@k/MRR/nDCG, paired query gains/losses) 与 answerability/abstention、citation correctness/completeness、write-back fidelity、cross-session continuity、source isolation 负向和 performance/resource gates 分离。记录每次实际执行的 feature/fallback/receipt，跳过、缺失 receipt、unknown source gap、provider fallback 不能通过。测量 p50/p95/p99、ingest throughput/index lag、queue/backpressure/cancel/recovery、CPU/RSS/disk/network/provider bytes/cost、quality/citation/auth failures。基线和批准目标未建立前，只能报告测量与开放差距，相关 AC 与 Star SLO 均 OPEN/NOT_RUN；不得从 GBrain 公开成绩、不同 corpus 或不同 runner 推导数值门槛。

## §9 错误与恢复合同

| 错误 | 写入/读取行为 | 恢复要求 |
|---|---|---|
| `OWNER_NOT_FOUND` / identity ambiguous | 拒绝且不触碰 memory payload。 | canonical owner 修复绑定后由新命令重试。 |
| `AUTH_DENIED` / `AUTH_CURRENTNESS_UNKNOWN` | 不检索、不晋升、不提交工具副作用。 | 获取 source/target owner 的当前授权 receipt；历史 receipt 不足以恢复。 |
| `RECEIPT_STALE` / `FENCE_MISMATCH` | 排除相关 refs 并禁止创建 snapshot。 | owner 重新签发/核验 receipt 后重新组装。 |
| `IDEMPOTENCY_KEY_USED` | 同 key 不同 digest 返回 conflict，不覆盖 receipt。 | 使用新 request ID 表示新意图；原结果先按 receipt query。 |
| `REVISION_CONFLICT` | 保存双方 revision/receipt，不 last-write-wins。 | 经当前授权的 actor 显式解决并 CAS 新 revision。 |
| `LINEAGE_GAP` / `SOURCE_OWNER_UNAVAILABLE` | 抑制受影响 index，输出 partial/unknown。 | 通过 owner waterline/authoritative read 补齐；不可猜测。 |
| `BUDGET_EXCEEDED` / `QUEUE_FULL` | 拒绝或返回 bounded partial；不扩容到无界。 | profile 允许时调度新 attempt，保留公平性。 |
| `CANCEL_OUTCOME_UNKNOWN` / `ERASURE_UNVERIFIED` | 禁止标记 complete/forgotten。 | 查询原 request ID 与各 owner receipts，执行对账。 |

## §10 FR/AC 到详细设计追踪

| SRS FR | AC | WBS | 本 DD | 核心实施对象 | 状态 |
|---|---|---|---|---|---|
| FR-MM-001 | AC-MM-01 | 6.7.1、6.7.8 | §1、§2.1、§1.3 | canonical scope resolver、snapshot 与 owner fence | OPEN |
| FR-MM-002 | AC-MM-01/02 | 6.7.1、6.7.5 | §1、§2.1、§5.1 | OwnerAuthorizationReceipt、scope allowlist | OPEN |
| FR-MM-003 | AC-MM-03 | 6.7.8 | §3、§4、§6 | 复用 MemoryKind、source revision/fence、conflict state | OPEN |
| FR-MM-004 | AC-MM-04 | 6.7.7、6.7.8 | §4、§5.2 | candidate/review actor/CAS command | OPEN |
| FR-MM-005 | AC-MM-05 | 6.7.1、6.7.8 | §2、§5.2 | per-source/target receipts、memory revision/outbox | OPEN |
| FR-MM-006 | AC-MM-06 | 6.7.1、6.7.3、6.7.4、6.7.8 | §1.2、§3 | lineage/receipt/audit objects, W/T/M | OPEN |
| FR-MM-007 | AC-MM-02/03 | 6.7.1、6.7.5 | §5.1、§9 | owner auth-first partitioned retrieval | OPEN |
| FR-MM-008 | AC-MM-07 | 6.7.4、6.7.8 | §6.1、§6.2 | owner outbox/inbox/gap/fence receipts | OPEN |
| FR-MM-009 | AC-MM-05/07 | 6.7.7、6.7.8 | §6.2、§7 | forget request/tombstone/UI impact state | OPEN |
| FR-MM-010 | AC-MM-08 | 6.7.1、6.7.8 | §1.3、§6.3、§8 | RunMemorySnapshot/profile/live authorization | OPEN |
| FR-MM-011 | AC-MM-09 | 6.7.2、6.7.3 | §1.3、§1.4、§2、§3、§5.3 | MemorySourceAdapterV1 plus orthogonal source-origin metadata; reuse MemorySourceRefV1/MemoryRefV1/MemoryKind | OPEN |
| FR-MM-012 | AC-MM-09/10 | 6.7.1、6.7.4、6.7.8 | §1.4、§2、§5.3、§6 | Memory Owner capture/sync consent receipt + Source Owner current ACL, minimized capture | OPEN |
| FR-MM-013 | AC-MM-10 | 6.7.4、6.7.8 | §1.4、§3、§5.3、§6、§9 | bounded cursor/replay/reconcile/fence and exact-revision human conflict resolution | OPEN |
| FR-MM-014 | AC-MM-11 | 6.7.5、6.7.6 | §3.2、§5.1、§5.3、§8、§9 | auth-first owner-controlled lexical/semantic/typed retrieval with citations and completeness | OPEN |
| FR-MM-015 | AC-MM-12 | 6.7.2、6.7.6、6.7.7; consumers 7.8/9.16 | §7、§8、§11 | source/history/review UI, bounded operations and reproducible workload benchmark; targets OPEN | OPEN |

## §11 未关闭的实施门

1. 解决 Project canonical owner/API、Task Card 的 Branch 子项与当前 Project+Engineering Run owner 的映射、Canvas Lane owner 与现有 tenant+Worktree owner 的映射、Worktree/Lane resource authorization/currentness 的真实 receipt。
2. 由 Memory/Context/Run/Source owners 确认部署/事务 topology、versioned operation contracts、Outbox/Inbox/recovery 与 owner service identity；不得跨 owner 写表。
3. 物理 schema、索引/向量实现、完整 W/T/M 逐表分类、每表 RLS/grants、目标 PostgreSQL/Neon migration 与 RLS 验收仍需独立 DD/data review；本逻辑数据模型不是实际迁移证明。
4. 选择/接入授权 profile owner、每项预算值、有限 TTL、加密/KMS/备份与不可逆 erase 证明；未配置时关闭 memory。
5. 将 RunMemorySnapshot 与 Agent Runtime、模型 provider、工具提交 owner 和 durable cancellation 贯通；UI 只在真实授权 API 接入后启用。
6. 由 WBS 6.7.1–6.7.8 实施 Memory Owner authorization/capture-consent/source adapters/index/retrieval/quality gates/UI and lifecycle closure；同 Phase 10 existing 10.1–10.7 测试追踪对齐。Memory Manager and Task Card/CLI/GUI/Runtime consumers link WBS 7.8 and 9.16。按 [TD-MEMORY-MANAGEMENT-001](../test-design/TD-MEMORY-MANAGEMENT-001.md) 执行 AC-MM-01..12 与目标环境 gates。所有这些验收仍 NOT_RUN；无已核验 PG/Neon、多来源 E2E、Star performance/quality baseline、production 或 provider-forgetting 验收证据。具体 Star quality/latency/throughput SLO 目标保持 OPEN，需先固定 workload 并完成实测/批准。

| 版本 | 日期 | 修订内容 | 审核 |
|---|---|---|---|
| v0.1 | 2026-12-04 | 首次建立逻辑 owner API/receipt、数据分类、状态机、idempotency、auth-first retrieval、forget、Run snapshot、错误恢复与实施门；审批策略采用保守默认，未声称用户既有裁决。 | 架构师 (Mavis 接手 agent per DEC-008) — 待主代理独立复核 |
| v0.2 | 2026-12-04 | 明确历史源码审计与当前路由证据的时点边界；将 durable Outbox、consumer checkpoint/waterline 与 gap ledger 明确列为 Transaction 并补充 owner-local commit/ACK 语义；实现保持关闭且未授权。 | Phase 10 独立复核修正 |
| v0.3 | 2026-12-04 | 记录父代理与独立 agent 完成 P1/P2 复核并接受本 DD 作为设计基线候选。canonical owner/API、物理 schema/RLS、profile/KMS、Runtime/UI、目标 DB/部署与 AC-MM-01..08 仍 OPEN/NOT_RUN；不授权产品实现。 | 父代理及独立 agent 复核 |
| v0.4 | 2026-12-04 | 记录实施已授权且进行中；新增 user-global 人工通用偏好首片的 W/T/M 物理模型提案、13 类对象覆盖审查、home-tenant RLS fence、幂等/receipt/索引/生命周期约束与 OPEN 决策。未新增 DDL，也未关闭任何 AC/部署门。 | Phase 10.7.2 physical schema review |
| v0.5 | 2026-12-05 | 新增 Memory Manager/Memory Owner 边界、多来源 adapter-origin contract、source consent/cursor/idempotency/reconcile/fence、auth-first index/retrieval/citation/completeness、history/conflict/rollback 与管理 UI/metrics；复用现有 MemoryKind/MemorySourceRefV1/MemoryRefV1/candidate/revision/RetrievalBounds/Run snapshot DTO，明确旧 `/api/v1/memory` 404 与内存态实现不可复用；FR-MM-011..015 / AC-MM-09..12 映射 WBS 6.7.1..8 和 consumers 7.8/9.16。未新增 DDL/API/test execution；AC 与 Star benchmark targets 仍 OPEN/NOT_RUN。 | 多来源 Memory 管理研究与需求更新 |
| v0.6 | 2026-12-05 | 明确 W/T/M 中的责任拆分：Memory Owner 独占 canonical 授权分区/fence、candidate/review、内容/修订与最终 ref 校验；Memory Manager 独占可重建物理派生索引/检索流水线，其有 TTL 的索引特征属 Work，事务表仅保留不含特征正文的 generation/watermark/metrics receipt。Manager 仅消费 Owner Outbox 并按短时 bounded query capability 搜索，不跨 owner 写表或形成第二份事实。 | 父代理一致性审查 |
