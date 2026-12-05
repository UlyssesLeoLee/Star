# BD-MEMORY-MANAGEMENT-001 — 记忆范围与生命周期基本设计

> 版本：v0.6，2026-12-04；状态：Draft / 目标设计，实施已获用户授权且仍进行中；全部验收 NOT_RUN。本设计不表示 Memory Owner、数据库、索引或 provider 已实现。
> 上游：[记忆范围与生命周期要件](../requirements/SRS-MEMORY-MANAGEMENT-001.md)；下游：[记忆管理详细设计](../detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[记忆管理测试设计](../test-design/TD-MEMORY-MANAGEMENT-001.md)；关联：[聊天撤回与上下文控制要件](../requirements/SRS-CHAT-CONTEXT-CONTROL-001.md)、[聊天上下文控制基本设计](BD-CHAT-CONTEXT-CONTROL-001.md)、[Agent Runtime §13 MemoryRef](../requirements/SRS-STAR-AGENT-RUNTIME-001.md#13-ecs-component-memoryref-req-ecs-005)、[Agent Runtime §41 Memory Store](../requirements/SRS-STAR-AGENT-RUNTIME-001.md#41-memory-store-req-mem-001)、[仓库协作边界](../../AGENTS.md)。

## §0 目标、边界与复用

本设计把可持久记忆、短时候选、检索派生物和 Run 消费快照放在统一的授权与 lineage 合同下。Source Owner 继续对源事实、当前 revision 与 ACL 负责；提出的 Memory Owner 是上下文控制设计中通用“派生数据 owner”在记忆域的具体逻辑责任边界，只对记忆版本、记忆 scope、授权过滤后的派生索引、失效/忘记事实与自身回执负责。它不等于消息/其他源资源 owner、Context Owner 或 Run/Agent owner；是否与 Context Owner 共享进程、部署或物理存储尚未决定。各 owner 只在自己的事务内写入，不跨 owner 直接写表。

复用现有文档约束：聊天上下文设计要求源撤回/编辑沿派生 lineage 失效，并对不完整回执采用 partial/unknown 与执行阻断；Agent Runtime §41 定义 Semantic、Episodic、User、Workflow、Knowledge Reference 五种 kind，并提出 Agent 持有 MemoryRef、实际 Store 外置。两者均是相关设计约束，不代表 durable MemoryRef Store 或事件契约已落地。本设计不复制或改写其历史声明。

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
| 候选提议者 / 审批 actor | 提议者可为用户或 Agent；Agent 只能提议。具名、经认证的审批 actor 必须拥有当前来源读取权限及目标 scope 写权限；user-global 必须由该 actor 本人明确确认。 | 审批 actor 不能替代 owner authorization receipt；Memory Owner 服务身份不能冒充审批 actor。 |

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

Lineage 不完整的记录不能标为 clean/active 并正常送入新模型请求。若只缺少部分可重建证据，则隔离潜在受影响记忆和其检索投影，标记 partial/unknown，并由受权 owner 对账。不同版本间冲突保留来源修订、状态与冲突指针，不以时间戳决胜。旧的 Agent Runtime/G04 内存态能力至多作为 partial/ephemeral 行为记录；它不证明 scoped durable revision、owner ACL receipt、auth-first retrieval、provenance 或 Run snapshot。G04 原文件及 WBS 状态同步需在独立 lane 完成，本文件不代其改写或标记关闭。

## §5 Read Path 与受控 Retrieval

1. 收到 Agent 请求后，Run owner 解析当前 actor、Project/Lane/Worktree/当前 Task Card 或 Canvas 资源、可选显式上层 scopes、purpose 和 Run profile；未声明 scope 的请求不做全域搜索。
2. 对 allowlist 中每个 exact resource identity 向当前 source owner 核验读权限与 resource state，取得能关联当前 request、actor/capability、owner/resource identity 与 revision/fence 的 receipt 或等价 owner 权威事实。未核验的父级 scope、兄弟卡、其他 Canvas/Worktree、其他 actor global memory 直接排除；receipt freshness 语义未确认时 fail closed。
3. Memory Owner 只从已授权 scope、active 且未过期/未失效的 index partition 中检索。授权过滤发生在检索之前；不得先跨资源搜索再删掉不可见命中，不得通过命中数、摘要、计数或 cache side channel 透露无权数据。
4. 对返回 memory revision 做 lineage/status/expiry 校验，并向来源 owner 取得当前 revision 或可证明未漏失效的 owner waterline/receipt。源事实/当前 policy 优先；stale/conflict 需停止使用、显示原因并请求核对或按授权重建。
5. Memory Owner 返回固定到 `memory_id + memory_revision + content_digest + scope/resource identity + kind + lineage reference` 的只读 MemoryRef；MemoryRef 本身不是授权。Run owner 在预算内选取有界 refs，并创建不可变 `RunMemorySnapshot`，记录 snapshot/run identity、这些精确 refs、source owner receipt/fence、scope allowlist、profile/version/digest、context budget/retrieval bounds、实际消费和 fence generation。该 snapshot 由 Run owner 持有，不自动复用给其他 Run。
6. 在首次模型调用以及 fence/epoch 更新时校验 snapshot；撤权、失效或无法确认新鲜度时，Run owner cancel/drain 受影响输出与尚未提交步骤。所有工具动作还须在目标 owner commit 前重新校验实时身份、ACL、策略版本、命令身份与预算。旧 snapshot 不能授权新副作用。
7. retrieval 并发、结果数、context bytes/token、缓存和队列由版本化 profile 限定，使用公平调度、背压与取消。目标数值在明确部署 topology 后实测；无数据不设通过阈值。

## §6 Invalidation、Forget 与恢复

来源撤回、编辑产生新 revision、授权撤销、资源 archive/delete 或上游 memory invalidation 均由源 owner 的版本化事实触发。source owner 通过其 own durable event/outbox 或等价可核验接口通知 Memory Owner；Memory Owner 仅在自身 Inbox/transaction 内幂等处理并提高受影响记忆 generation/fence、将索引标为不可用、登记清理/重建 demand 和回执。不得跨 owner 写表或依赖进程内广播。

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

Work 采用短 TTL、到期和受控物理删除；Transaction 不物理删除业务事实，需审计、append-only/版本化和 AGENTS.md 要求的 13 类 RLS；Master 不物理删除、按 SCD Type 2 保存生效历史并满足 13 类 RLS。实际数据库设计还须按 AGENTS.md 对全部表 100% 分类：禁止用“混合”替代主分类；混合字段主分类单计，其未决项另列并经 DDD Review。物理 schema、索引形态、RLS 表达式和迁移暂不确定。

## §8 UI 入口与可见状态

- 不增加 Lane 顶层 App tab。Task Card 的管理入口置于 Backlog 的 Task Card 可关闭子窗口；Canvas 入口置于当前 Canvas 上下文；Worktree/Lane/Project 入口只能由已有授权的资源上下文发起。具体控件由 UI 详细设计和资源 owner 接口评审确定。
- user-global 入口属于该 actor 的个人偏好管理上下文，须有独立、可定位的个人 Memory Settings/Preferences 入口；不得将 GLOBAL chat 作为授权开关，也不得显示他人 global memory。若该入口尚无 owner-backed API/授权连接，应明确显示未接入并禁用读写。
- 审批/晋升界面显示当前与目标 scope、来源/修订、目标 owner、kind、过期策略、敏感信息检查、共享范围、提议者、审批 actor、源/目标 owner receipt 引用及可撤销影响。默认目标为当前 scope；跨 scope 必须重新选择并确认。
- 每条 memory 展示来源、revision、状态、有效期、提议/创建者、审批者、相关 owner receipt 状态，以及 stale/conflict/partial/unknown 的原因。查看来源本身也须重新授权，撤权后隐藏正文但可在权限允许时展示不泄密的状态回执。不能用 Memory Owner commit receipt 代替人的审批或源 owner 当前事实。
- 操作提供查看、修订、拒绝候选、禁止后续使用/forget、影响追踪。成功/部分失败/未知均使用 owner receipt 更新，不依赖 optimistic UI。对于第三方已收到输入的事实，使用有限保证文案。

## §9 Run/Agent 使用合同

Run 创建时由 Run owner 固定 actor、task/context identity、当前 policy profile/version/digest、有限 scope allowlist、context budget、retrieval bounds 和取消能力。每个 MemoryRef pin `memory_id + revision + content_digest + scope/resource identity + kind + lineage reference`；它不包含完整记忆，也不是授权凭据。Run owner 将这些 exact refs、auth/source owner receipt/fence、snapshot generation、profile/version/digest 与 budget 固定到不可变 `RunMemorySnapshot`，并记录实际消费/取消回执。Memory Owner 仅返回当前已授权且有效的 refs；Agent/子 Agent 不得扩大 scope，后续调用工具不从记忆继承授权，必须按实时 owner API 校验。

撤权、记忆失效或上下文 fence 改变时，Run owner 阻断新的模型/工具派发并 cancel/drain 在途动作；目标工具的提交 owner 对尚未 commit 的命令再校验当前权限/策略/预算。若送达/取消/外部副作用状态未知，Run 显示 unknown/partial 并对账，不自动重放，也不把 memory cleanup 当作供应商删除证明。

## §10 FR、AC、设计与证据映射

| SRS FR | SRS AC | 设计位置 | 验收时需核对的事实/证据 | 当前状态 |
|---|---|---|---|---|
| FR-MM-001 | AC-MM-01 | §1、§8、§9 | scope identity matrix、Task Card/Canvas sibling 及非共享 Run snapshot。 | NOT_RUN |
| FR-MM-002 | AC-MM-01/02 | §1、§2、§5、§8 | 显式继承 allowlist、owner 当前 ACL、撤权和跨 scope 负向用例。 | NOT_RUN |
| FR-MM-003 | AC-MM-03 | §1、§4、§5 | 五类 kind 与 scope 交叉、源事实优先、stale/conflict 保留。 | NOT_RUN |
| FR-MM-004 | AC-MM-04 | §3、§8 | candidate 与 durable 状态隔离、审批/拒绝 receipt。 | NOT_RUN |
| FR-MM-005 | AC-MM-05 | §3、§4、§8 | 六个目标 scope 含 Worktree；用户选定目标、目标 owner 授权、敏感审查与审批/owner provenance。 | NOT_RUN |
| FR-MM-006 | AC-MM-06 | §4、§7、§8 | durable identity/lineage/source-target owner receipts/提议者-审批者-commit receipts 完整性、缺项失败、授权 UI trace 及 100% W/T/M。 | NOT_RUN |
| FR-MM-007 | AC-MM-02/03 | §2、§5、§9 | 查询前授权过滤、源 owner 新鲜度、旧结果不可泄漏。 | NOT_RUN |
| FR-MM-008 | AC-MM-07 | §4、§6、§7 | 事件 gap/重放、Memory/Run owner receipt、未知时隔离阻断。 | NOT_RUN |
| FR-MM-009 | AC-MM-05/07 | §3、§6、§8 | 修订/forget 可见影响、失效状态与 provider 有限保证。 | NOT_RUN |
| FR-MM-010 | AC-MM-08 | §5、§6、§9 | 固定 profile/snapshot/budget、cancel/drain 及工具提交时实时授权。 | NOT_RUN |

## §11 开放项与实施门

开始实现前须审查并确认：Memory Owner 与 Context-control 派生数据 owner 的映射及与 Context Owner 是否分离；各 scope 的 canonical resource/ACL/revision receipt API；来源 Outbox/Inbox 和恢复 receipt；MemoryRef/RunMemorySnapshot 协议及存储/索引 owner；scope inheritance policy；retention/删除策略；profile/version/digest 与预算；owner capability/审批角色映射和敏感检查入口；目标运行中失效传播与 provider 限制。历史源码审计的基线为 `dev@e18d9138`（2026-12-03）；其中 Task Card/Canvas owner 与产品身份模型的差异、Project canonical owner API 尚未证实等发现属于该审计时点，详见[历史源码审计](../reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md)。当前已核对代码快照 `dev@e92ed619`（包含 `437d700c`）：Memory CRUD 不在 legacy 与 production router assembly 中挂载，`production_router` 源码含 GET/POST 404 回归断言；该证据仅覆盖测试路由组装，不证明 scoped durable Memory capability 或部署 ingress/proxy 路由安全已验收。历史审计对 handler 不安全的描述只表示重新挂载时的潜在风险，不表示当前存在可达端点。G04 的旧/部分内存态功能及其 WBS/索引状态不能代替本 WBS。owner、storage 或回执缺失时维持关闭或未接入，不以 mock、seed、preview 或内存数据补足证明。详细接口、逻辑 W/T/M、状态机、幂等/Outbox、错误和验证门见 [DD-MEMORY-MANAGEMENT-001](../detailed-design/DD-MEMORY-MANAGEMENT-001.md) 与 [TD-MEMORY-MANAGEMENT-001](../test-design/TD-MEMORY-MANAGEMENT-001.md)。

| 版本 | 日期 | 修订 | 触发 |
|---|---|---|---|
| v0.1 | 2026-12-03 | 定义 scope/kind、owner 与 auth-first retrieval、候选审批、lineage/失效、Run snapshot、W/T/M 和验收映射。 | memory-scope-20261203 brief |
| v0.2 | 2026-12-03 | 将 Memory Owner 明确为记忆派生数据 owner 边界；加入授权/currentness owner receipt、提议/审批/commit actor 区分、固定 MemoryRef 与 RunMemorySnapshot、user-global/provenance UI 以及 Worktree 晋升；列出 G04 状态对账依赖。 | 2026-12-03 独立设计审查与跨文档一致性修订 |
| v0.3 | 2026-12-04 | 明确共享 scope 禁止自批与 user-global 人工确认默认；为忘记定义先 tombstone/index suppression、W/T/M 与密钥擦除边界；链接详细设计和测试设计。FR/AC、真实 owners 与目标环境验收保持未完成。 | 2026-12-04 Phase 10 详细设计与测试设计 |
| v0.4 | 2026-12-04 | 将源码审计标为 `dev@e18d9138` 历史基线，补记 `dev@e92ed619` Memory CRUD 路由未挂载及 GET/POST 404 断言，并限定其不能证明 durable capability 或部署路由安全。 | Phase 10 独立复核修正 |
| v0.5 | 2026-12-04 | 记录用户选择的 user-global actor scope 与不可变 personal/home tenant RLS 锚点；强调锚点不是授权、team tenant context 必须逐次 actor 复验，并将实现状态订正为已授权/进行中但 AC 未验收。 | 用户明确选择；Mavis 接手审核 |
| v0.6 | 2026-12-04 | 按当前源码订正 Identity owner mapping resolver 已实现且 focused tests 7/7；区分未应用 migration/未验证数据库约束，与仍未实现的 Memory Owner authorization receipt/verifier；AC 仍 NOT_RUN。 | dev@e3204e55 源码与测试证据同步 |
