# SRS-MEMORY-MANAGEMENT-001 — 记忆范围与生命周期要件

> 版本：v0.4，2026-12-04；状态：Draft / requirement baseline candidate；用户已授权实施，当前仍进行中；全部验收 NOT_RUN。本文件定义目标行为，不证明实现、存储接入或生产验收。
> 设计：[记忆范围与生命周期基本设计](../basic-design/BD-MEMORY-MANAGEMENT-001.md)、[详细设计](../detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[测试设计](../test-design/TD-MEMORY-MANAGEMENT-001.md)。关联：[聊天撤回与上下文控制](SRS-CHAT-CONTEXT-CONTROL-001.md)、[Agent Runtime §13 MemoryRef](SRS-STAR-AGENT-RUNTIME-001.md#13-ecs-component-memoryref-req-ecs-005)、[Agent Runtime §41 Memory Store](SRS-STAR-AGENT-RUNTIME-001.md#41-memory-store-req-mem-001)。

## §0 目的与适用边界

定义 Star 中可被 Agent 检索的持久记忆、临时候选和一次 Run 使用的上下文快照如何隔离、授权、采集、晋升、失效、遗忘和验收。本文把 **scope（存放与授权边界）** 和 **kind（记忆语义类型）** 作为两条独立轴；一条记忆同时有一个 scope 和一个 kind，改变 kind 不会扩大 scope。

记忆是由源事实派生的可撤销、可过期数据，不是 Project、Lane、Worktree、Task Card、Canvas、消息或策略的权威事实，也不能充当授权证明。源资源 owner 的当前事实、revision 与 ACL 始终优先。Memory Owner 是目标逻辑 owner，负责记忆自身的版本、scope binding、provenance、检索派生物、生命周期和 owner-local receipts；它不取代源资源 owner。与上下文控制设计中的通用“派生数据 owner”相对应，Memory Owner 是记忆这一派生数据的专属责任边界；它不等于 Context Owner，也不决定 Context Owner 与 Memory Owner 是否由同一服务承载。本文不定义物理 schema、具体 API 或数据库，也不宣称当前已有 Memory Owner、持久 MemoryRef Store、可靠失效事件或模型供应商遗忘能力。

## §1 词汇与范围模型

### 1.1 Scope 轴

| Scope | 资源身份与归属 | 默认读取边界 |
|---|---|---|
| Task Card | Task Card identity；该卡是 Branch 的子项，身份须绑定其实际 owner 记录，不据同名或客户端路由推断。 | 仅当前卡内记忆；不读兄弟 Task Card，也不自动读取 Canvas。 |
| Canvas | Canvas identity 与所属 Lane；可选绑定一个明确的 Worktree identity。 | 仅当前 Canvas；没有明确 Worktree binding 时不读取某个 Worktree 的记忆。 |
| Worktree | 当前获授权的本地 checkout identity。 | 当前 Worktree 内的记忆；其他 Worktree 需要单独显式许可。 |
| Lane | Lane identity。 | 当前 Lane 内的记忆；成员权限由相应资源 owner 当前核验。 |
| Project | Project identity。 | 当前 Project 内的记忆；使用 Project owner 的当前授权事实。 |
| user-global | 单一 actor identity。 | 仅该 actor 的通用偏好。持久化 `tenant_id` 使用 Identity owner 提供的不可变 personal/home tenant 作为 RLS 分区锚点；逻辑 scope 仍是 actor。团队 tenant、当前 membership 或 JWT tenant claim 不得改变此锚点或单独授权访问；在 team context 中每次操作仍需校验 actor-specific capability/currentness receipt。不得默认写入或读取项目、客户、源消息或共享工作事实。 |
| Run/Agent 快照 | Run/Agent 与本次 context snapshot identity。 | 仅本次执行的固定消费集合；是派生快照，不是可共享或自动继承的持久 scope。 |

Task Card 与 Canvas 是同一 Lane 工作空间里的兄弟资源，不互相包含。Canvas 的可选 Worktree 绑定只提供显式、可复验的上下文候选，不将 Canvas 变成 Worktree 子资源。Project、Lane、Worktree、Task Card 与 Canvas 之间的父子关系只用于解析可能的目标资源；不能取代相应 owner 的当前授权核验。Run/Agent 是执行消费者，不增加共享持久化层级。

### 1.2 Kind 轴

兼容 Agent Runtime §41 的五类：Semantic、Episodic、User、Workflow、Knowledge Reference。kind 描述记忆内容的用途，不决定读者或 scope。User kind 不等于 user-global scope；例如一条 User kind 记忆仍须归属于获授权的 Task Card、Canvas、Worktree、Lane、Project 或特定 actor。

## §2 功能要件

| ID | 要件 | 优先级 | 状态 |
|---|---|---|---|
| FR-MM-001 | 系统必须支持 Task Card、Canvas、Worktree、Lane、Project 与 user-global 六种持久 scope，并将 Run/Agent 使用表示为一次执行的固定快照。每项 scope 必须有可验证的资源身份；Task Card 是 Branch 子项，Canvas 属于 Lane 且可选绑定明确 Worktree。user-global 的逻辑 owner 是 actor，物理 tenant 锚点必须由 Identity owner 解析为不可变 personal/home tenant。 | P0 | Draft |
| FR-MM-002 | Task Card 与 Canvas 必须彼此隔离；Task Card 不自动读取兄弟卡。上层 Worktree/Lane/Project 记忆只可在显式允许的 scope 集合中读取，并逐次经相应 owner 当前授权过滤。user-global 只属于其 actor；团队 tenant membership 与 JWT tenant claim 不能替代每次 actor authorization，也不能改变 home-tenant 存储锚点；不得默认为项目或共享上下文。 | P0 | Draft |
| FR-MM-003 | scope 与 Semantic/Episodic/User/Workflow/Knowledge Reference kind 必须独立表达。记忆不得成为授权凭据或权威当前事实；检测到源事实修订、过期或互相冲突时标为 stale/conflict 并要求核对，不以最新写入覆盖冲突。 | P0 | Draft |
| FR-MM-004 | Agent 只能提出带来源范围的候选记忆，不能批准或自行将其写成 durable memory。共享 Task Card、Canvas、Worktree、Lane、Project scope 的 candidate 必须由不同于提议者的具名 actor 审批；user-global 仅允许该 actor 对本人亲自输入或逐项审阅的通用偏好作显式确认，Agent 生成内容仍须逐项由该 actor 确认。目标 owner 另行核验授权并提交 owner receipt，owner 服务提交本身不构成 actor 审批。 | P0 | Draft |
| FR-MM-005 | 晋升必须由具名、有权 actor 显式选择目标 scope（Task Card、Canvas、Worktree、Lane、Project 或 user-global）；目标 owner 按当前授权校验写入。保留来源血缘并检查敏感内容。禁止自动晋升；任何授权不得因复制、摘要、kind 转换或 Agent 调用而扩大。 | P0 | Draft |
| FR-MM-006 | 每项持久记忆及其修订必须记录 scope/resource identity、kind、全部已知来源 identity/revision/digest、源及目标 owner 的授权/当前性 receipt 引用、提议者、审批 actor、Memory Owner commit receipt、版本、状态、expiry/retention 与可追踪 lineage。写命令须绑定稳定 request identity、完整语义 digest 和 expected owner revision；缺少必要血缘、授权或审批事实时不得标为已采纳。 | P0 | Draft |
| FR-MM-007 | 每次读取必须先基于当前 actor、目标资源和显式 scope allowlist 完成授权过滤，再从授权且有效的记忆集合中检索。源 owner 的当前事实和策略优先于记忆；权限未知、已撤销或新鲜度无法证明时，不得把受影响记忆送入模型上下文。 | P0 | Draft |
| FR-MM-008 | 来源消息撤回、源事实修改、授权撤销、资源归档或删除必须通过 source owner 的 durable event/receipt 触发依赖记忆与检索派生物的失效/重建流程。Memory/Run/source/tool 各 owner 只提交本 owner 事务并给出独立回执。血缘、依赖清单、owner receipt 或事件水位不完整时须标记 partial/unknown、先隔离受影响 retrieval 并阻断不安全继续；不得宣称第三方模型已经遗忘。 | P0 | Draft |
| FR-MM-009 | 获授权用户须能查看记忆及其来源、修订、scope 和影响，显式修订、拒绝候选、禁止后续使用或请求 forget。状态变更不得静默覆盖冲突；forget 必须先停止后续 retrieval 并显示 owner receipt、受影响的 index/Run/provider 范围，完成声明只限已核验的 Memory Owner 与相关 owner 事实，不保证外部模型遗忘。 | P1 | Draft |
| FR-MM-010 | 每次 Run/Agent 执行须有显式 scope allowlist、授权过滤结果、固定 profile/version/digest 的 context snapshot、可配置 context budget 和有界 retrieval。执行中遇到撤权、源失效或 snapshot fence 过期时必须 cancel/drain；工具调用仍须在提交点实时复验授权、策略及预算。 | P0 | Draft |

## §3 权限、隐私与错误处理

- 用户发起的读取、候选审批、scope 晋升、修订和 forget 均按目标资源 owner 当前事实授权。快照中的历史授权只作审计来源，不替代读取时授权。
- GLOBAL chat scope 与 user-global memory 是不同概念。进入 GLOBAL chat 不表示可读任何项目记忆；切换 Worktree/Lane/Project 也不得使 user-global 变成共享记忆。
- 候选与已采纳记忆只能保留其声明且实际可读的源范围。源授权已撤销时，先拒绝该范围访问并触发相应 owner 的失效流程；不可把授权目录快照当作当前允许。
- 撤回或删除源消息后，Star 可停止后续检索和模型请求中的使用，并对其自有派生物按回执执行清理；无法证明的第三方保留或既已传输数据显示 unknown/partial，不保证外部模型遗忘。
- 统一状态至少区分 candidate、active、stale、conflict、invalidation_pending、partial、unknown、forgotten、expired、rejected。具体状态迁移和回执由基本设计/详细设计版本化；状态呈现不得把 pending/unknown 显示为完成。
- 审批默认策略见 §3.1：Agent 永远不能批准；共享 scope 禁止提议者与审批者为同一 actor；user-global 仅允许其 actor 明确确认本人通用偏好。此为 2026-12-04 Mavis 的保守设计默认，非此前 Ulysses 拍板；owner policy 可收紧，放宽须经显式版本化安全评审。
- 当前 owner API、持久 Outbox/Inbox、存储和索引契约未确认前，记忆读取、写入与 Run 使用均保持未接入或关闭，不能以 seed、UI、mock 或内存缓存替代。

### 3.1 Candidate 审批与 owner 权限默认

审批角色通过目标 scope owner 版本化 capability contract 决定；只在已认证 actor 的 source-read、target-write/review 当前授权都通过时才允许审批。Agent 和 Memory Owner service identity 不可作为审批 actor。共享 scope 的提议者与审批者必须分离。user-global 只属于该 actor；actor 可对本人亲自输入或逐项审阅的通用偏好作明确确认，但 Agent 生成的 candidate 必须由该 actor 逐项查看并明确确认。

上述策略是本版设计默认，不把候选审查 UI 或 policy contract 记作已经实现。实际每个 owner 的角色映射、审批授权 receipt 与同一策略版本仍是实施依赖；owner 缺失时保持关闭。

## §4 非功能与验收原则

检索、索引、缓存、候选、失效和重建必须按 Project/Run/actor 分区且有界，支持背压、取消和 drain。所有读取/写入均可归因且不在普通日志泄露源正文。性能阈值、数据规模和部署拓扑待详细设计及目标环境测量后确定；没有实测不得标记通过。

所有 FR 与 AC 均为 Draft/NOT_RUN。设计映射不代表实现验收。

| 验收 ID | 场景与通过条件 | 状态 |
|---|---|---|
| AC-MM-01 | 分别在 Task Card、Canvas、Worktree、Lane、Project 与 user-global 创建候选/读取记忆；验证 Task Card 与 Canvas 互不读取、Task Card 不读兄弟卡，Canvas 无明确 Worktree binding 时不读 Worktree 记忆；Run/Agent 只取得单次快照。 | NOT_RUN |
| AC-MM-02 | 多 actor、多角色以及撤权/资源切换期间验证父 scope 读取、scope allowlist 和 GLOBAL 边界；未授权资源在检索前即被排除，不能通过结果、计数或缓存侧信道泄露。 | NOT_RUN |
| AC-MM-03 | 覆盖五类 kind 与多个 scope 组合；源事实更新、版本冲突、过期和授权策略改变时源 owner 事实优先，旧记忆标 stale/conflict，不按最新记忆写入覆盖。 | NOT_RUN |
| AC-MM-04 | 覆盖共享 scope 的 proposer=approver 拒绝、Agent/service 禁止审批、actor 对本人 user-global 通用偏好逐项确认、Agent 候选未确认时不能检索、授权超时/重复确认和 owner receipt 回放。 | NOT_RUN |
| AC-MM-05 | 对 user-global 与 Task Card/Canvas/Worktree/Lane/Project 目标执行晋升；无显式目标、目标无授权、来源范围超限、actor 自批共享 candidate 或敏感检查未完成时失败关闭；成功时核对提议者、审批 actor、源/目标 owner receipts 与 Memory Owner commit receipt。 | NOT_RUN |
| AC-MM-06 | 对每一条持久版本核对身份、scope、kind、来源 revision/digest、源/目标 owner authorization/currentness receipt、提议者/审批 actor/Memory Owner commit receipt、版本、状态、expiry、lineage；缺字段时无法采纳；授权 UI 只展示其 actor 可见的 provenance，逻辑事实逐类落入 W/T/M。 | NOT_RUN |
| AC-MM-07 | 对来源编辑、消息撤回、撤权、归档和删除注入事件丢失、重复、乱序、owner 不可用及血缘缺失；受影响记忆先被 generation fence 隔离，forget 状态经 tombstone/owner receipt 对账，返回 partial/unknown 时安全执行被阻断，完整恢复仅在相关 owner 回执闭合后报告。 | NOT_RUN |
| AC-MM-08 | 验证 Run 的显式 scope allowlist、auth-first 过滤、固定 profile/version/digest、context budget 与 retrieval 上限；注入运行中撤权/失效以验证 snapshot fence、cancel/drain；工具操作在提交点重新授权；检查消费 snapshot 与 UI 回执不越权、不虚报供应商遗忘。 | NOT_RUN |

## §5 FR 到验收与设计的追踪

本节保留 FR→AC→基本设计证据映射；完整 FR→AC→DD→TD→实施证据映射见 [DD §10](../detailed-design/DD-MEMORY-MANAGEMENT-001.md#10-frac-到详细设计追踪) 与 [TD §2/§4](../test-design/TD-MEMORY-MANAGEMENT-001.md)。两者是设计/执行计划，不改变当前验收状态。

| FR | 验收 | 基本设计位置 | 需要取得的验收证据 |
|---|---|---|---|
| FR-MM-001 | AC-MM-01 | BD §1、§8、§9 | 六类 scope 身份矩阵、Task Card/Canvas/Run 边界用例与界面上下文核对。 |
| FR-MM-002 | AC-MM-01、AC-MM-02 | BD §2、§5、§8 | 兄弟隔离、继承来源 allowlist、owner 当前授权和撤权反例。 |
| FR-MM-003 | AC-MM-03 | BD §1、§4、§5 | 五类 kind × scope 组合、源版本冲突与 stale/conflict 证据。 |
| FR-MM-004 | AC-MM-04 | BD §3、§8 | Agent 候选审批门、未批准拒绝/重放测试与 durable 状态审计。 |
| FR-MM-005 | AC-MM-05 | BD §3、§4、§8 | 显式目标 scope、目标 owner 授权、来源血缘及敏感检查回执。 |
| FR-MM-006 | AC-MM-06 | BD §4、§7 | 每项持久事实字段覆盖、缺字段拒绝、W/T/M 完整逻辑分类。 |
| FR-MM-007 | AC-MM-02、AC-MM-03 | BD §2、§5、§9 | 查询前授权过滤、未知权限阻断、无侧信道和当前源事实优先证据。 |
| FR-MM-008 | AC-MM-07 | BD §4、§6、§7 | 各源 owner 事件/receipt、派生索引隔离、失效重建及未知状态演练。 |
| FR-MM-009 | AC-MM-05、AC-MM-07 | BD §3、§6、§8 | 修订/forget 授权回执、影响列表、索引抑制与有限保证文案。 |
| FR-MM-010 | AC-MM-08 | BD §5、§6、§9 | 固定 snapshot/profile/digest、预算上限、撤权 cancel/drain 与工具实时复验。 |

## §6 依赖、未决与修订历史

实施前仍须确认：Memory Owner 如何映射到上下文控制设计的派生数据 owner、是否与 Context Owner 分离；各资源 owner 的规范身份及授权/当前 revision receipt 契约；可靠事件与恢复；Memory Owner 的版本化写入/失效契约；profile/version/digest、预算及物理存储。审批 actor 默认与 Agent/owner 服务隔离的保守规则已定义于 §3.1；各 owner 的 capability/角色映射、策略版本与执行 receipts 仍未接入。UI 入口须嵌入既有 Lane、Task Card 和 Canvas 上下文，并为 user-global 提供独立个人设置入口；不得把 GLOBAL chat 当授权，也不新增未经审查的 Lane 顶层 App tab。

本文件与 [聊天撤回与上下文控制要件](SRS-CHAT-CONTEXT-CONTROL-001.md) 共用源撤回、派生 lineage、未知状态和 Run 安全边界；与 Agent Runtime §13/§41 的外置 MemoryRef 与五种 kind 概念兼容。MemoryRef 必须指向固定 revision/digest，并由 Run owner 的不可变 snapshot 固定本次消费集合；裸 `memory_id` 不能作为内容固定或授权证明。本文不改写上述来源的历史，也不把其目标设计视为已接入能力。

| 版本 | 日期 | 修订 | 触发 |
|---|---|---|---|
| v0.1 | 2026-12-03 | 建立记忆 scope/kind 双轴、授权、候选晋升、lineage、失效、Run snapshot 与验收追踪。 | memory-scope-20261203 brief |
| v0.2 | 2026-12-03 | 明确 Memory Owner 与源资源/Context/Run owner 的责任分界及 receipt 语义；澄清审批 actor 与 owner commit 的区别；将 Worktree 晋升、provenance/UI 与固定 MemoryRef snapshot 纳入追踪。所有 FR 仍为 Draft，所有 AC 仍 NOT_RUN。 | 2026-12-03 独立设计审查与跨文档一致性修订 |
| v0.3 | 2026-12-04 | 增加共享 scope 禁止自批、user-global 显式人工确认默认；补充完整请求摘要/receipt、source durable event、forget 范围与 FR→DD→TD 映射。文档设计被细化不改变 FR Draft、AC NOT_RUN 或实施关闭状态。 | 2026-12-04 Phase 10 详细设计与测试设计 |
| v0.4 | 2026-12-04 | 记录用户确认的 user-global actor scope + 不可变 personal/home tenant RLS anchor；明确 team context 不授予读取权且每次操作需 actor currentness receipt；实施已授权进行中，全部 FR 仍 Draft、AC 仍 NOT_RUN。 | 用户明确选择；Mavis 接手审核 |
