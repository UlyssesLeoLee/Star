# BD-MEMORY-MANAGEMENT-001 — 记忆范围与生命周期基本设计

> 版本：v0.7，2026-12-05；状态：Draft / 目标设计，实施已获用户授权且仍进行中；全部验收 NOT_RUN。本设计不表示 Memory Manager、Memory Owner、数据库、索引或 provider 已实现。
> 上游：[记忆范围与生命周期要件](../requirements/SRS-MEMORY-MANAGEMENT-001.md)；下游：[记忆管理详细设计](../detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[记忆管理测试设计](../test-design/TD-MEMORY-MANAGEMENT-001.md)；关联：[聊天撤回与上下文控制要件](../requirements/SRS-CHAT-CONTEXT-CONTROL-001.md)、[聊天上下文控制基本设计](BD-CHAT-CONTEXT-CONTROL-001.md)、[Agent Runtime §13 MemoryRef](../requirements/SRS-STAR-AGENT-RUNTIME-001.md#13-ecs-component-memoryref-req-ecs-005)、[Agent Runtime §41 Memory Store](../requirements/SRS-STAR-AGENT-RUNTIME-001.md#41-memory-store-req-mem-001)、[仓库协作边界](../../AGENTS.md)。

## §0 目标、边界与复用

本设计把可持久记忆、多来源 ingest、短时候选、检索派生物和 Run 消费快照放在统一的授权与 lineage 合同下。Source Owner 继续对源事实、当前 revision 与 ACL 负责；Memory Owner 是记忆持久事实、授权/当前性、forget 与 owner-local receipts 的唯一 canonical owner。新增 Memory Manager 是独立逻辑模块，负责来源登记/适配器编排、consent state、capture/normalization、candidate/review、duplicate/conflict/entity links、search/index profiles、source health/freshness、质量与性能指标、管理 UI。Memory Manager 的索引/缓存是可重建的衍生投影，不是第二份权威记忆库；所有记忆 revision 写入、授权终态和 forget 均走 Memory Owner 版本化 API。模块不能取代 source resource owner、Context Owner 或 Run/Agent owner；是否由同一进程/部署承载仍未决定。各 owner 只在自己的事务内写入，不跨 owner 直接写表。

复用现有文档约束：聊天上下文设计要求源撤回/编辑沿派生 lineage 失效，并对不完整回执采用 partial/unknown 与执行阻断；Agent Runtime §41 定义 Semantic、Episodic、User、Workflow、Knowledge Reference 五种 kind，并提出 Agent 持有 MemoryRef、实际 Store 外置。两者均是相关设计约束，不代表 durable MemoryRef Store 或事件契约已落地。本设计不复制或改写其历史声明。

GBrain 只作为设计研究样本：其来源与逻辑 brain 分离、可引用的混合检索、typed relationship、gap/completeness 报告、可读 revision history/rollback、duplicate/conflict review 与固定 workload eval 可用于提出 Star 的验收方法；Star 不复用 GBrain 代码、运行时、数据库/schema 或分数，也不把该产品当作已集成 provider。研究事实与适用限制见[来源管理研究记录](../research/agent-memory-source-management-gbrain-20261205.md)。

当前源码复核表明，`star-memory` G.6 `ShortTermMemory`/`LongTermMemory` 是进程内 ring buffer/HashMap，REST `routes/memory.rs` 也构造内存 `MemoryStore` 并注明等待 PostgreSQL 接入；正式 router 对 `/api/v1/memory` 有 404 回归断言。旧路由不得直接接入 Manager/Owner，也不得成为生产 ingress。现有 `MemoryKind`、`MemorySourceRefV1` 和 `MemoryRefV1` 是可复用的版本化合同：`MemorySourceRefV1` 已保存 source owner/resource/revision/generation/digest/receipt，新增 adapter origin metadata 应与之正交；`MemoryRefV1` 固定 memory id/revision/digest/scope/kind/lineage digest。保持 `MemorySourceRefV1` v1 source-owner lineage fields 不变，另建 versioned `MemorySourceOriginRefV1` sidecar 并以其 opaque ID/digest 与 source ref 关联；只有 versioned candidate/revision extension (v2) 持久记录该关联。老 v1 记录保留读取兼容但没有 adapter-origin provenance；多来源新写入在 v2 contract/owner API 落地前关闭。candidate/revision/receipt/MemoryRetrievalBounds/RunMemorySnapshot 等其他 DTO 也应沿既有版本演进，避免重复建立 owner lineage 或 scope/kind/ref model。Memory Owner Postgres adapter 当前仅为 actor-confirmed user-global append 的内部 seam，使用 opaque owner/human proof、home-tenant/generation fencing、owner-local transaction/CAS/replay；其 migration 未应用，范围尚未覆盖多 scope/multi-source index。以上均不证明已有多来源注册、capture、检索或生产连接；详细证据路径及边界见研究记录。

## §1 领域模型：Scope 与 Kind 分离

### 1.1 Scope identity

| 逻辑 scope | 必须绑定的身份 | 所属边界与使用规则 |
|---|---|---|
| Task Card | Task Card identity；解析其真实 Branch/Worktree/Lane/Project 关系 | Task Card 是 Branch 子项。记忆只属于当前卡；不读取兄弟卡。Branch 只是卡片的父级导航事实，不额外引入 Branch memory scope。 |
| Canvas | Canvas identity、Lane identity；可选且显式的 Worktree identity | Canvas 是 Lane app 资源，与 Task Card 为兄弟。没有明确 Worktree binding 时不加载 Worktree memory。 |
| Worktree | 当前本地 checkout identity | 只作为本地 Worktree scope；本地 checkout ref/state 不冒充远端 Branch 身份。 |
| Lane | Lane identity | 独立 Lane scope；每次读取向对应 owner 复验当前 actor 和资源授权。 |
| Project | Project identity | Project scope；成员及能力以 Project owner 当前事实为准，不用 UI 快照代替。 |
| user-global | actor identity | 仅该 actor 私有；默认只含经其明确确认的通用偏好，不含项目、客户、源消息或共享工作内容。物理 RLS `tenant_id` 锚定 Identity owner 提供的不可变 personal/home tenant；team tenant、membership 与 JWT claim 不得更改锚点或单独授予访问。 |
| Run/Agent snapshot | Run/Agent 与一次 snapshot identity | 执行时选择的固定引用集合；不作为共享、继承或自动晋升的持久 scope。 |

继承只表示可作为读取候选的上层资源关系，不代表读权限。默认检索仅当前 scope；调用者必须携带有限的显式 scope allowlist。读取 Task Card、Canvas、Worktree、Lane 或 Project 的上层记忆前，先解析确切资源 identity，再由对应 owner 当前授权。Canvas 到 Worktree 的关系必须是可核对的显式 binding。task card 和 Canvas 互不读取，卡片之间互不读取。user-global 不经显式批准进入任一工作 scope。

GLOBAL chat 是聊天上下文选项；user-global memory 是 actor 私有偏好存储。两者没有隐式授权或自动数据同步关系。

**user-global 存储锚点**：scope 身份和逻辑 owner 保持 actor；Memory Owner 的物理 `tenant_id` 从 Identity owner 的不可变 personal/home tenant mapping 获取。切换到 team tenant 不迁移或重锚个人记忆；在 team context 中访问仍需每次取得 actor-specific、capability-specific current authorization receipt。home-tenant anchor 只用于 RLS 分区，不是读、写、审批或 forget 授权。Identity owner mapping resolver 已有源码，focused tests 7/7；但迁移仅完成静态预检、尚未应用到目标数据库，因此线上 mapping/generation/catalog 约束与 RLS 未验证。Memory Owner 的可信 per-request authorization receipt/verifier 仍未实现；Memory endpoint 必须保持关闭。

### 1.2 Kind identity

| Kind | 语义示例 | Scope 关系 |
|---|---|---|
| Semantic | 经确认的稳定概念或事实摘要 | 仍受该记录的目标 scope 与 source revision 限制。 |
| Episodic | 由获授权交互归纳的事件或经历 | 不代表源 owner 事实已变更。 |
| User | 用户偏好或个体习惯 | 可属于 user-global 或其他经授权 scope；kind 本身不决定共享性。 |
| Workflow | 步骤习惯或流程提示 | 不可覆盖当前版本化 policy 或工作流事实。 |
| Knowledge Reference | 可追溯的参考知识/资源引用 | 引用解析和访问仍向来源 owner 实时授权。 |

## §2 Owner 与授权边界

| Owner/角色 | 责任 | 明确不拥有 |
|---|---|---|
| 源资源 owner | 源内容/修订、当前资源 identity、成员和 ACL、编辑/撤回/归档/删除事实及其权威 receipt。 | Memory index、其他 owner 数据和 Agent 授权决定。 |
| Memory Owner（目标逻辑 owner，待接口审查） | Durable memory revision、目标 scope、提议/审批 provenance、memory lineage、生命周期状态、授权过滤后的派生索引版本、forget/失效事实和本 owner receipt。 | 源内容权威性、其他 owner ACL、Project membership、Context revision/fence、Run 执行决定及第三方模型保留。 |
| Context Owner | 聊天/Agent 上下文 revision、排除规则与 context epoch/fence；按当前 Context-control 设计处理撤回后的上下文失效。 | Memory revision/index、消息事实及 Run 执行决定。是否与 Memory Owner 共用实现未决定。 |
| Run/Agent owner | 固定本次 snapshot/profile/budget，记录实际消费；对在途执行 cancel/drain；每个工具提交点复验当前授权、policy 和预算。 | 读取时刻之后的持久 scope 或工具目标 owner 权威事实。 |
| Memory Manager | 维护版本化 source registry/adapter catalog、来源连接与适配能力、consent 请求编排（只消费 Memory Owner receipt）、自身同步 cursor/checkpoint 与 attempt 状态、normalize/extract 和受限 candidate/review 流程、可重建的授权分区 index 与 retrieval profiles、source health/freshness、性能/质量 telemetry 及管理 UI；按 owner API 与 Run/Memory Owner 协作。 | Memory revision/forget/授权/consent/RLS 终态、source ACL、Project membership、源事实、Run snapshot/工具授权及完整原始 transcript；不得直写 Memory Owner/source owner DB。 |
| 候选提议者 / 审批 actor | 提议者可为用户或 Agent；Agent 只能提议。具名、经认证的审批 actor 必须拥有当前来源读取权限及目标 scope 写权限；user-global 必须由该 actor 本人明确确认。 | 审批 actor 不能替代 owner authorization receipt；Memory Owner 服务身份不能冒充审批 actor。 |

Memory Owner 是 capture consent 和授权事实的 canonical owner，并持久化首次 capture、ongoing sync 与 revoke receipt；Memory Manager 只发起 consent 命令、缓存 receipt 引用/状态并据此启停 capture。每次 capture 仍须同时获得 Source Owner 当前 read/capture capability。首次 capture consent 与 ongoing sync consent 是两个独立、可撤回的授权事实，连接 adapter、Agent 使用 provider 或能访问文件都不能推导 capture consent。来源 grant/revoke、目录/范围变化及 capture consent revoke 都要通过版本化 receipt 重查与 fence。

源/目标 owner receipt 的逻辑最小事实为：owner 与资源 identity、被检查 actor/capability、决策结果、授权或 resource revision/fence、请求/receipt identity，以及可证明的当前性/水位。来源是否提供 digest、策略版本、有效期或其他 freshness 机制由该 owner 的正式契约决定；具体 API、签名格式、传输与物理 schema 未定。无法取得可验证的当前授权或 resource revision receipt 时拒绝/隔离读取与写入，不能用旧快照、客户端缓存或 Memory Owner 自述代替。

每次请求先由调用者身份解析授权 actor、目的和目标资源，然后逐个 owner 验证 scope。Memory Store 保存的 capture-time 授权依据仅供 provenance 与审计，不是之后的许可。ACL 无法核实、已撤权、owner 超时或资源 identity 不明确时，拒绝读取/写入并返回 blocked、partial 或 unknown 状态；不得用 client state、缓存或旧 token 猜测授权。

## §3 Capture、审批与跨 Scope 晋升

1. **生成候选**：Agent 只能对其本次获授权上下文中的来源提出候选，并携带 scope identity 与来源 revision/digest。候选设短 TTL、字节与数量上限；候选属于 Work，未确认前不可供其他 Run 检索。
2. **检查候选**：呈现候选原文/摘要、来源范围、可能敏感内容、kind、拟写入 scope、期限和影响。缺少 provenance、来源权限不明或内容疑似包含客户/机密/原消息正文时，禁止静默提升并请求人工处置。
3. **显式审批**：单独记录提议者与具名审批 actor。审批 actor 必须有来源读取授权和目标 scope 写/review 授权，并明确选择“接受/拒绝”和精确目标。Agent 提议、自动总结、复制/粘贴、kind 转换、仅拥有来源读取权或 owner 服务提交都不等同于持久化确认。保守默认是：Agent 不得批准任何 candidate；共享 Task Card/Canvas/Worktree/Lane/Project scope 禁止提议者自批；user-global actor 可对本人亲自输入或逐项审阅的通用偏好显式确认，Agent 生成内容须由 actor 逐项确认。此默认记录为 2026-12-04 Mavis 的设计选择，不伪称既有 Ulysses 拍板；策略放宽须版本化并经安全评审。
4. **Owner commit**：Memory Owner 在自身事务内核对请求幂等键、源 owner 的当前版本/授权 receipt、目标 scope 的当前授权 receipt、具名审批 actor 与版本化 policy；然后提交一个新 memory revision、provenance、approval/owner receipts 与 durable Outbox。Memory Owner 只执行授权后的提交，不能代替审批者或源/目标 owner。任何核验失败都不生成 active memory。
5. **跨 scope 晋升**：来源和目标分别取得其 owner 当前授权 receipt。允许的目标 scope 为 Task Card、Canvas、Worktree、Lane、Project 与 user-global；Branch 不是独立 memory scope。晋升到 user-global 必须由该 actor 明确确认，且只允许通用个人偏好；不得将项目、客户、Task Card、Canvas、Worktree 或消息内容自动沉淀为个人全局记忆。跨工作资源写入还要经过目标 owner 的授权和敏感检查。
6. **修订与冲突**：批准后的修改形成新 revision，基于当前 owner revision/CAS。若源 revision 改变、双人并发或旧版本依赖不同，标 conflict/stale，保留双方提案并要求核对；不执行 last-write-wins。
7. **拒绝与 forget**：拒绝候选使候选不能检索；forget 由 Memory Owner 提交授权的停止使用/失效事实、抑制索引并发回执。源 owner 的源内容是否删除、审计保留多久及第三方 provider 能否清除分别由相应 owner/合同决定，Memory Owner 不伪造确认。

### 3.1 多来源 Source Registry 与 Capture Consent

每个 CLI、GUI、Runtime、用户输入、Project 文档或后续 connector 通过显式登记的 `MemorySourceAdapterV1` 对外提供最小采集能力；适配器只回传获准的事件/字段与不可解读 cursor，不允许 Memory Manager 得到 arbitrary shell、浏览器 cookie、provider 私有数据库/hidden context 或完整 transcript。registry 将 provider/adapter/version/digest、能力集合、来源 owner/resource、稳定 source identity、host/session generation、当前 consent 状态和运行健康分开记录；允许更新 adapter 时，新版本必须形成可审计的 source contract change。

用户在连接来源后，分别明确确认“一次性 capture”与“持续同步”；每份 source-ingest consent 由 Memory Owner 记录 actor、source identity/owner/resource、purpose、字段/范围 allowlist、敏感等级、模式、策略版本/摘要、时间与可撤销的 receipt。ingest consent 只授权 Star 的指定来源采集，不扩张 Source Owner ACL、不选择 memory target、不自动批准 candidate/Promotion、共享读取或 provider 外传。Capture 生成 candidate 后，promotion 是独立动作：人类审批者逐项看见候选及 provenance，显式选择目标 scope，并由 Memory Owner 核验 review capability 与相应 target Resource Owner 的 write receipt；未获 promotion approval 的候选不可被 retrieval。两份 ingest receipt 任一失效，Memory Manager 停止读取来源；ongoing sync revoke 不自动删除已批准 memory，但向 Memory Owner 发起对应 lineage reconciliation/forget 选择流程，并立即 fence 后续 capture/索引读取。

默认过滤 transcript、屏幕录制、工具调用原文、环境变量、cookies/tokens、secret、hidden reasoning/CoT、provider 私有记忆和未分类大块内容。可以输出最小 fact/candidate/MemoryRef 时才进入 review；否则记录拒绝计数与原因类别，不保存正文。Agent/CLI/GUI/Runtime 仅为 source adapter consumers/producers，不拥有独立 Star memory store；它们可用同一管理模块的检索/管理能力，但每次交互都绑定 actor、scope 与当前 owner authorization。

## §4 Durable Memory 与 Provenance

每个被采纳的 memory revision 必须有以下逻辑字段；实际数据库列和 API 字段在详细设计确定：

| 逻辑字段 | 含义与校验 |
|---|---|
| Scope identity | Scope kind + resource identity；若是 user-global 必含唯一 actor identity。还保存 capture 时的 scope allowlist/provenance。 |
| Memory kind | 五种版本化 kind 之一，与 scope 独立。 |
| Source lineage | 每个来源的 owner/resource identity、source revision 与 digest；包括作为来源的既有 memory revision。完整依赖链须可追踪，不复制未授权源数据替代链接。 |
| Authorization provenance | 捕获/审批时的 actor、source/target scope、授权来源与策略版本；仅供解释历史决策，不替代当前权限。 |
| Creator/reviewer | 提议者/创建者与明确审批者 identity；候选未审批状态不写作 durable memory。 |
| Owner receipts | 源/目标 owner 的授权与当前性回执引用，以及 Memory Owner 自身的 commit/lifecycle receipt；分别证明不同 owner 只对自己负责的事实作结论。 |
| Memory revision | owner revision、内容 digest、创建时间/事件 identity；修订产生新版本，不静默覆盖。 |
| Status/expiry | 生命周期状态以及策略版本、过期时点或 retention 依据；读取时重新核对当前策略。 |
| Lineage/control receipts | 上游失效引用、父记忆关系、审批/拒绝、失效、forget、重建和删除影响的 owner receipt；按允许的最小审计事实保存。 |
| Source identity | `source_id`、provider/adapter/version/digest、source owner/resource、source kind、host/session generation、visibility/sensitivity/capture capability、源 revision/digest/cursor 以及 owner auth receipt 引用；与 target memory scope 分开记录。 |
| Capture consent | Memory Owner 签发且持久化的首次 capture/ongoing sync 分离的 actor consent receipt、purpose/field allowlist、policy version/digest、grant/revoke generation 与有效状态；Memory Manager 只持 receipt reference/status。它不得覆盖 Source Owner ACL。 |
| Capture cursor / sync checkpoint | 由 Memory Manager 持有的 adapter generation、opaque cursor、source revision、source authorization/consent waterline、last reconcile state 与幂等 request/event identity；checkpoint 用于继续/对账，不代表来源可读。 |
| Retrieval provenance | 固定 profile/version/digest、授权 partition generation、method (lexical/semantic/typed relationship/optional rerank)、返回的 exact MemoryRefs/source revision、citation 与 freshness/completeness/partial reason。 |

Lineage 不完整的记录不能标为 clean/active 并正常送入新模型请求。若只缺少部分可重建证据，则隔离潜在受影响记忆和其检索投影，标记 partial/unknown，并由受权 owner 对账。不同版本间冲突保留来源修订、状态与冲突指针，不以时间戳决胜。旧的 Agent Runtime/G04 内存态能力至多作为 partial/ephemeral 行为记录；它不证明 scoped durable revision、owner ACL receipt、auth-first retrieval、provenance 或 Run snapshot。G04 原文件及 WBS 状态同步需在独立 lane 完成，本文件不代其改写或标记关闭。

## §5 Read Path 与受控 Retrieval

1. 收到 Agent 请求后，Run owner 解析当前 actor、Project/Lane/Worktree/当前 Task Card 或 Canvas 资源、可选显式上层 scopes、purpose 和 Run profile；未声明 scope 的请求不做全域搜索。
2. 对 allowlist 中每个 exact resource identity 向当前 source owner 核验读权限与 resource state，取得能关联当前 request、actor/capability、owner/resource identity 与 revision/fence 的 receipt 或等价 owner 权威事实。未核验的父级 scope、兄弟卡、其他 Canvas/Worktree、其他 actor global memory 直接排除；receipt freshness 语义未确认时 fail closed。
3. Memory Owner 只从已授权 scope、active 且未过期/未失效的 index partition 中检索。授权过滤发生在检索之前；不得先跨资源搜索再删掉不可见命中，不得通过命中数、摘要、计数或 cache side channel 透露无权数据。
4. 对返回 memory revision 做 lineage/status/expiry 校验，并向来源 owner 取得当前 revision 或可证明未漏失效的 owner waterline/receipt。源事实/当前 policy 优先；stale/conflict 需停止使用、显示原因并请求核对或按授权重建。
5. Memory Owner 返回固定到 `memory_id + memory_revision + content_digest + scope/resource identity + kind + lineage reference` 的只读 MemoryRef；MemoryRef 本身不是授权。Run owner 在预算内选取有界 refs，并创建不可变 `RunMemorySnapshot`，记录 snapshot/run identity、这些精确 refs、source owner receipt/fence、scope allowlist、profile/version/digest、context budget/retrieval bounds、实际消费和 fence generation。该 snapshot 由 Run owner 持有，不自动复用给其他 Run。
6. 在首次模型调用以及 fence/epoch 更新时校验 snapshot；撤权、失效或无法确认新鲜度时，Run owner cancel/drain 受影响输出与尚未提交步骤。所有工具动作还须在目标 owner commit 前重新校验实时身份、ACL、策略版本、命令身份与预算。旧 snapshot 不能授权新副作用。
7. retrieval 并发、结果数、context bytes/token、缓存和队列由版本化 profile 限定，使用公平调度、背压与取消。目标数值在明确部署 topology 后实测；无数据不设通过阈值。

8. Memory Manager 在 authorized exact partitions 内提供由版本化 profile 选择的 lexical/exact、semantic/vector 与 typed relationship/graph 阶段；可选 rerank/synthesis 必须单独启用、固定 provider/profile/model/digest 与预算，并能在资源超限时返回有界 partial。检索结果必须保留候选顺序、MemoryRef 和来源 revision/digest citation、index generation/freshness 与 completeness。Source label/weight 仅在已授权候选之间影响排序；它不能改变 source ACL、tenant fence、scope allowlist、敏感级别或 profile 权限。索引重建、adapter outage、cursor gap 或 owner waterline 未闭合时，空结果须标 partial/unknown，不能表示没有记忆。

## §6 Invalidation、Forget 与恢复

来源撤回、编辑产生新 revision、授权撤销、资源 archive/delete 或上游 memory invalidation 均由源 owner 的版本化事实触发。source owner 通过其 own durable event/outbox 或等价可核验接口通知 Memory Owner；Memory Owner 仅在自身 Inbox/transaction 内幂等处理并提高受影响记忆 generation/fence、将索引标为不可用、登记清理/重建 demand 和回执。不得跨 owner 写表或依赖进程内广播。

Memory Manager 另对自身 capture/sync facts 维护 adapter generation、opaque source cursor、capture consent generation 与 reconciliation ledger。owner receipt 或 consent revoke 到达后，其自己的 owner-local transaction fence 来源读取、排队及本模块 index/cache，并以稳定 request identity 向 Memory Owner 提交 lineage invalidation/forget command；无法取得对账回执时保留 suppression、`partial/unknown` 状态与原 cursor。adapter cursor 不得被当作 Source Owner 的权威 revision 水位，不能越过 owner receipts 伪造 source currentness。

### 6.1 失效流程

1. 校验源 owner identity、事件版本、scope、稳定 event/request identity 和授权范围；重复/乱序请求幂等处理，发现 gap 时先从 owner receipt/权威读取补齐。
2. Memory Owner 在自身事务内找出 lineage 明确包含来源的 memory revisions、嵌入/检索投影、缓存和待处理候选，将它们标为 invalidation_pending 并禁止后续检索；保存 source revision、digest 与 receipt identity。
3. 每个 owner 处理自己的依赖：Run owner 对受影响在途 snapshot 取消、drain 并返回执行回执；工具 owner 在副作用提交时重新验证 live authorization。Memory Owner 不替其他 owner 声称停止或撤销。
4. 在获授权来源仍可读且完整 lineage 可核验时，基于最新有效 source revision 创建新候选/新记忆版本并走显式 review；不自动把旧 summary 覆盖成“新事实”。清理/重建 receipt 缺项时维持 partial/unknown。
5. 聚合状态只有在所有声明范围的相关 owner receipts 已核验且索引不可被旧版本读取时才可报告完成。不能保证外部模型删除已经收到的输入或消除已发生的副作用。

### 6.2 撤权与 forget 的有限语义

资源 ACL 撤销首先在源 owner 生效；Memory Owner 收到事实后立即禁止该 actor 从受影响 scope 检索，并处理与既有 Run snapshot 的 fence。若资源仍获授权给其他成员，不擅自删除其他人可用的共享记忆；由 owner policy 决定需要全局失效还是仅移除该 actor 的读权。

Forget 是 Memory Owner 范围的“立即停止后续 retrieval 并处理受控衍生物”的请求，必须先写 tombstone/invalidation receipt、屏蔽当前 index generation，并显示目标、依赖与各 owner 回执。Transaction/Master 事实不物理删除；若获批 policy 要求从加密 payload/embedding 失去内容访问，必须由可核验的 key/erase 与备份收敛证据证明。目标 KMS 和 erase 方案未确认时只能返回 partial/unknown，不承诺“彻底删除”或“模型已遗忘”。外部 provider 的保留由其合同与 receipt 独立证明。

## §7 逻辑数据分类（W/T/M）

下表覆盖本设计中的全部逻辑事实。其分类不等待物理 schema；后续每张表/集合/持久索引必须 100% 归入 Work、Transaction 或 Master，再按 owner 逐项审核。

| 逻辑事实 | 主分类 | Owner 与生命周期/安全规则 |
|---|---|---|
| Agent 生成的临时候选草稿、审批前的比较文本、短期检索排序暂存、query/result cache、工作队列 lease 与重建执行暂存 | Work | 对应 Memory/Run owner；有界数量/字节与明确短 TTL，到期物理删除；不可作为 durable memory 或授权证明。 |
| 已采纳记忆内容及每个 revision/digest、scope-resource binding、kind、expiry/status 转换 | Transaction | Memory Owner；版本化业务事实与审计，持久状态不得由缓存覆盖。 |
| 记忆源 lineage、父记忆引用、capture-time 授权/owner version、创建者/审核者和批准/拒绝 receipt | Transaction | Memory Owner 保存最小必要 provenance；源 owner ACL 仍由源 owner 持有。 |
| source edit/recall/revoke/archive/delete 导致的失效、forget、重建需求及结果、owner receipts、审计与 idempotency facts | Transaction | 每个 owner 在本 owner 事务写其事实；append-only/版本化，未知结果不伪装成功。 |
| 持久检索/embedding 投影的资源 identity、索引 revision/digest、来源版本和 invalidation/rebuild receipt | Transaction | Memory Owner；是可重建派生事实，查询仍受授权及失效 fence 限制。 |
| Run 消费的 scope allowlist、memory refs/revisions/digests、profile/version/digest、context budget、snapshot identity 与消费/取消回执 | Transaction | Run owner；用于解释一次执行，不是下一次执行的授权或默认可读 scope。 |
| 版本化 scope 类型与可允许的 scope 关系、kind catalogue、候选/审批状态定义、授权过滤规则 | Master | 配置 owner；版本管理，不物理删除历史版本；适用 RLS。 |
| 版本化 retention/expiry、敏感信息校验、晋升限制、读取/retrieval budget、profile 和 cache policy | Master | 对应 policy owner；配置变更有版本，Run 固定实际使用的 profile/version/digest。 |
| Project/Lane/Worktree/Task Card/Canvas 成员、资源 ACL 与当前 owner 事实 | Transaction（由各 source owner 分类） | 不复制进 Memory Owner 的 Master policy；每次授权读取调用 owner 当前事实。 |
| MemorySourceAdapterV1 contract、adapter/provider catalog、source kind、受支持的字段/capabilities、retrieval profile 与 ranking/quality policy 版本 | Master | Memory Manager/policy owner；采用 SCD Type 2 保留历史 digest/version，source weight 只用于排序。 |
| 用户 capture/sync consent grant/revoke 及授权 receipt | Transaction | Memory Owner 在本 owner 事务记录 append-only consent facts；source ACL 仍由 Source Owner 持有。 |
| adapter 注册/连接/disable、source registry 变更、scope/field allowlist 配置引用、cursor consumer mapping | Master | Memory Manager catalog/config owner；配置/版本历史 SCD Type 2；这些数据不是授权 receipt。 |
| Source adapter generation/cursor/checkpoint/waterline/reconciliation ledger、capture/import 请求幂等事实与 source-gap/fence receipts | Transaction | Memory Manager owner-local durable sync facts；opaque cursor 不能取代 Source Owner revision/receipt。 |
| 单次 adapter poll、parse/extract temporary payload、candidate preview、rerank buffer、query result cache、queue lease 与指标批次暂存 | Work | Memory Manager/Run owner；有限 TTL/bytes/concurrency；最小化后物理删除，绝不作为可检索记忆或授权事实。 |
| Aggregate retrieval quality/performance/health event and bounded operational counters | Transaction | Memory Manager 留存必要的可审计聚合事实/receipt；不记录 source plaintext、secret 或原始 prompt，保留策略须版本化且有界并接受 W/T/M 分类审查。 |

Work 采用短 TTL、到期和受控物理删除；Transaction 不物理删除业务事实，需审计、append-only/版本化和 AGENTS.md 要求的 13 类 RLS；Master 不物理删除、按 SCD Type 2 保存生效历史并满足 13 类 RLS。实际数据库设计还须按 AGENTS.md 对全部表 100% 分类：禁止用“混合”替代主分类；混合字段主分类单计，其未决项另列并经 DDD Review。物理 schema、索引形态、RLS 表达式和迁移暂不确定。

## §8 UI 入口与可见状态

- Memory Manager 跨 scope 管理页作为项目外的全局应用入口，放在左侧 Project 导航右边缘触发的可配置全局 App 导航中（并支持 hover、键盘与触屏激活）；它不占 Lane 固定 tabs（Backlog/Sprint、Canvas、Workflow、BI/Benchmark、Plugins），也不以 Task Card 为 registry owner。scope selector 默认为无选择；每次切换 scope 均逐 owner 解析 identity 与授权。
- Backlog Task Card 可关闭子窗口和 Canvas 当前上下文可以显示该资源范围的 Shared Memory consumer view/deep link；它只显示当前 owner 授权可见的候选/引用/状态，不显示或管理其他来源的全局 registry。Worktree/Lane/Project 入口只可从明确的资源上下文取得其当前 owner授权。
- user-global 入口属于该 actor 的个人偏好管理上下文，须有独立、可定位的个人 Memory Settings/Preferences 入口；不得将 GLOBAL chat 作为授权开关，也不得显示他人 global memory。若该入口尚无 owner-backed API/授权连接，应明确显示未接入并禁用读写。
- source-ingest consent UI 显示连接来源、可采集目的/字段/敏感等级/首次 capture 或持续同步、source owner 当前 ACL 状态和 Memory Owner consent receipt；它不能选择或批准 durable target。
- candidate promotion UI 显示当前与目标 scope、来源/修订、目标 owner、kind、过期策略、敏感信息检查、共享范围、提议者、审批 actor、源/目标 owner receipt 引用及可撤销影响。默认目标为当前 scope；跨 scope 必须重新选择、向目标 owner 重查授权并确认。
- 每条 memory 展示来源、revision、状态、有效期、提议/创建者、审批者、相关 owner receipt 状态，以及 stale/conflict/partial/unknown 的原因。查看来源本身也须重新授权，撤权后隐藏正文但可在权限允许时展示不泄密的状态回执。不能用 Memory Owner commit receipt 代替人的审批或源 owner 当前事实。
- 操作提供查看、修订、拒绝候选、禁止后续使用/forget、影响追踪。成功/部分失败/未知均使用 owner receipt 更新，不依赖 optimistic UI。对于第三方已收到输入的事实，使用有限保证文案。
- 全局 Memory 管理区显示来源 provider/adapter/version/digest、连接与 Owner ACL/Memory Owner consent 分开状态、首次 capture 与 ongoing sync 各自 ingest consent、可采集范围/sensitivity、cursor/last revision/freshness、health/outage/gap、最近写入与 reconcile；用户可 pause/disable/re-authorize/disconnect，并看到它对 existing lineage、retrieval 和 forget 的影响。来源正文点击查看时重新取 Source Owner authorization receipt。
- duplicate/entity link/conflict 队列应展示双方 exact revision/digest、来源引用和依赖差异，提供人工合并/保留/拒绝 action；冲突未解决前双方都不能作为一个无冲突 active fact。检索 profile 页显示方法/version/provider/model/rerank 与预算上限，以及 workload-specific recall/precision/nDCG/citation/completeness、p50/p95/p99、索引 lag、throughput、CPU/RSS/bytes/cost/error、backlog/cancel/recovery。仪表板显示所用测试 dataset/hardware/provider/profile 版本和样本数量；无基线则标 OPEN。

## §9 Run/Agent 使用合同

Run 创建时由 Run owner 固定 actor、task/context identity、当前 policy profile/version/digest、有限 scope allowlist、context budget、retrieval bounds 和取消能力。每个 MemoryRef pin `memory_id + revision + content_digest + scope/resource identity + kind + lineage reference`；它不包含完整记忆，也不是授权凭据。Run owner 将这些 exact refs、auth/source owner receipt/fence、snapshot generation、profile/version/digest 与 budget 固定到不可变 `RunMemorySnapshot`，并记录实际消费/取消回执。Memory Owner 仅返回当前已授权且有效的 refs；Agent/子 Agent 不得扩大 scope，后续调用工具不从记忆继承授权，必须按实时 owner API 校验。

撤权、记忆失效或上下文 fence 改变时，Run owner 阻断新的模型/工具派发并 cancel/drain 在途动作；目标工具的提交 owner 对尚未 commit 的命令再校验当前权限/策略/预算。若送达/取消/外部副作用状态未知，Run 显示 unknown/partial 并对账，不自动重放，也不把 memory cleanup 当作供应商删除证明。

## §10 FR、AC、设计与证据映射

| SRS FR | SRS AC | WBS | 设计位置 | 验收时需核对的事实/证据 | 当前状态 |
|---|---|---|---|---|---|
| FR-MM-001 | AC-MM-01 | 6.7.1、6.7.8 | §1、§8、§9 | scope identity matrix、Task Card/Canvas sibling 及非共享 Run snapshot。 | NOT_RUN |
| FR-MM-002 | AC-MM-01/02 | 6.7.1、6.7.5 | §1、§2、§5、§8 | 显式继承 allowlist、owner 当前 ACL、撤权和跨 scope 负向用例。 | NOT_RUN |
| FR-MM-003 | AC-MM-03 | 6.7.8 | §1、§4、§5 | 复用 `MemoryKind` 与 scope 轴独立；源事实优先、stale/conflict 保留。 | NOT_RUN |
| FR-MM-004 | AC-MM-04 | 6.7.7、6.7.8 | §3、§8 | candidate 与 durable 状态隔离、审批/拒绝 receipt。 | NOT_RUN |
| FR-MM-005 | AC-MM-05 | 6.7.1、6.7.8 | §3、§4、§8 | 六个目标 scope 含 Worktree；用户选定目标、目标 owner 授权、敏感审查与审批/owner provenance。 | NOT_RUN |
| FR-MM-006 | AC-MM-06 | 6.7.1、6.7.3、6.7.4、6.7.8 | §4、§7、§8 | durable identity/lineage/source-target owner receipts/提议者-审批者-commit receipts 完整性、缺项失败、授权 UI trace 及 100% W/T/M。 | NOT_RUN |
| FR-MM-007 | AC-MM-02/03 | 6.7.1、6.7.5 | §2、§5、§9 | 查询前授权过滤、源 owner 新鲜度、旧结果不可泄漏。 | NOT_RUN |
| FR-MM-008 | AC-MM-07 | 6.7.4、6.7.8 | §4、§6、§7 | 事件 gap/重放、Memory/Run owner receipt、未知时隔离阻断。 | NOT_RUN |
| FR-MM-009 | AC-MM-05/07 | 6.7.7、6.7.8 | §3、§6、§8 | 修订/forget 可见影响、失效状态与 provider 有限保证。 | NOT_RUN |
| FR-MM-010 | AC-MM-08 | 6.7.1、6.7.8 | §5、§6、§9 | 固定 snapshot/profile/budget、cancel/drain 及工具提交时实时授权。 | NOT_RUN |
| FR-MM-011 | AC-MM-09 | 6.7.2、6.7.3 | §0、§2、§3.1、§4、§8 | 独立 Memory Manager/source registry 与版本化 adapter identity；memory scope/source origin 分轴；复用 `MemoryKind`、`MemorySourceRefV1`、`MemoryRefV1`；v2 candidate/revision 保存 origin sidecar ref。 | NOT_RUN |
| FR-MM-012 | AC-MM-09/10 | 6.7.1、6.7.4、6.7.8 | §2、§3.1、§4、§8 | Memory Owner 首 capture/ongoing sync ingest consent；与 candidate target/promotion approval 分开；Memory Manager 消费 owner receipt；source ACL 同时复验，隐私 allowlist 与 transcript/secret 默认拒绝。 | NOT_RUN |
| FR-MM-013 | AC-MM-10 | 6.7.4、6.7.8 | §3.1、§4、§6 | cursor/generation/idempotency/reconcile，source receipts 驱动 fence，冲突精确 revision 人工处置。 | NOT_RUN |
| FR-MM-014 | AC-MM-11 | 6.7.5、6.7.6 | §5、§8、§9 | auth-first lexical/semantic/typed retrieval、citations、freshness/completeness 与 partial-empty 语义；ranking 不能授权。 | NOT_RUN |
| FR-MM-015 | AC-MM-12 | 6.7.2、6.7.6、6.7.7 | §8、§10、§11 | source registry/operations UI、可撤回版本恢复、telemetry/resource budget/fairness/bounded queues 与 Star 可复现 benchmark；接入消费者依赖 7.8、9.16。 | NOT_RUN |

## §11 开放项与实施门

开始实现前须审查并确认：Memory Manager、Memory Owner 与 Context-control 派生数据 owner 的映射及部署/事务边界；各 scope/source 的 canonical resource/ACL/revision receipt API；MemorySourceAdapterV1 registry/version lifecycle、capture purpose/field allowlist、首次/ongoing consent receipt 与 revoke contract；来源 Outbox/Inbox 和恢复 receipt；复用的 MemoryRef/RunMemorySnapshot/MemorySourceRef 协议及分离的 origin metadata；scope inheritance policy；retention/删除策略；retrieval profile/version/digest/预算；quality/performance baseline 的数据集/硬件/provider/并发 profile 与批准 target；owner capability/审批角色映射和敏感检查入口；目标运行中失效传播与 provider 限制。历史源码审计的基线为 `dev@e18d9138`（2026-12-03）；其中 Task Card/Canvas owner 与产品身份模型的差异、Project canonical owner API 尚未证实等发现属于该审计时点，详见[历史源码审计](../reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md)。当前已核对代码快照 `dev@e92ed619`（包含 `437d700c`）：正式 router 对 `/api/v1/memory` 有 404 断言；旧 `routes/memory.rs` 仍是内存态 `MemoryStore` 门面，不得直接挂入 Manager。当前源码中 `ShortTermMemory` 是 ring buffer、`LongTermMemory` 是进程内 HashMap；`InMemorySearchService` 仅提供 tenant equality/query validation 后委派 in-memory repo；`PgMemoryOwnerRepository` 只有窄的 actor-confirmed user-global preference append seam，迁移未应用且没有通用 source ingestion/retrieval；ExecutionProfile 定义 memory disable/provider/scope/item/byte/token/source-age/provenance bounds，但不管理来源；SandTree `/resources` 是描述性 in-memory topology facade。这些源码线索均不代表多来源 Memory Manager。CodeGraph coverage 仍 UNKNOWN，以上是已直接读取路径的有界证据，不作全库缺失证明；详见[来源管理研究记录](../research/agent-memory-source-management-gbrain-20261205.md)。G04 的旧/部分内存态功能及其 WBS/索引状态不能代替本 WBS。owner、storage 或回执缺失时维持关闭或未接入，不以 mock、seed、preview 或内存数据补足证明。详细接口、逻辑 W/T/M、状态机、幂等/Outbox、错误和验证门见 [DD-MEMORY-MANAGEMENT-001](../detailed-design/DD-MEMORY-MANAGEMENT-001.md) 与 [TD-MEMORY-MANAGEMENT-001](../test-design/TD-MEMORY-MANAGEMENT-001.md)。

| 版本 | 日期 | 修订 | 触发 |
|---|---|---|---|
| v0.1 | 2026-12-03 | 定义 scope/kind、owner 与 auth-first retrieval、候选审批、lineage/失效、Run snapshot、W/T/M 和验收映射。 | memory-scope-20261203 brief |
| v0.2 | 2026-12-03 | 将 Memory Owner 明确为记忆派生数据 owner 边界；加入授权/currentness owner receipt、提议/审批/commit actor 区分、固定 MemoryRef 与 RunMemorySnapshot、user-global/provenance UI 以及 Worktree 晋升；列出 G04 状态对账依赖。 | 2026-12-03 独立设计审查与跨文档一致性修订 |
| v0.3 | 2026-12-04 | 明确共享 scope 禁止自批与 user-global 人工确认默认；为忘记定义先 tombstone/index suppression、W/T/M 与密钥擦除边界；链接详细设计和测试设计。FR/AC、真实 owners 与目标环境验收保持未完成。 | 2026-12-04 Phase 10 详细设计与测试设计 |
| v0.4 | 2026-12-04 | 将源码审计标为 `dev@e18d9138` 历史基线，补记 `dev@e92ed619` Memory CRUD 路由未挂载及 GET/POST 404 断言，并限定其不能证明 durable capability 或部署路由安全。 | Phase 10 独立复核修正 |
| v0.5 | 2026-12-04 | 记录用户选择的 user-global actor scope 与不可变 personal/home tenant RLS 锚点；强调锚点不是授权、team tenant context 必须逐次 actor 复验，并将实现状态订正为已授权/进行中但 AC 未验收。 | 用户明确选择；Mavis 接手审核 |
| v0.6 | 2026-12-04 | 按当前源码订正 Identity owner mapping resolver 已实现且 focused tests 7/7；区分未应用 migration/未验证数据库约束，与仍未实现的 Memory Owner authorization receipt/verifier；AC 仍 NOT_RUN。 | dev@e3204e55 源码与测试证据同步 |
| v0.7 | 2026-12-05 | 将 Memory Manager 定义为 Memory Owner 的独立多来源管理/检索模块；新增 source registry、`MemorySourceAdapterV1`、capture/sync 双 ingest consent 与独立 target promotion approval、最小化采集、cursor/generation/idempotency/reconcile、混合与 typed retrieval、citation/freshness/completeness、全局可配置 App 导航的管理 UI 与可复现 Star workload 评估。标注现有 contract 重用与 source-origin v2 sidecar 演进、代码缺口及 GBrain research-only 参考；验收仍 NOT_RUN。 | 用户新增多来源记忆管理要求；Mavis 接手审核 |
