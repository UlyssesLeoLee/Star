# SRS-MEMORY-MANAGEMENT-001 — 记忆范围与生命周期要件

> 版本：v0.1，2026-12-03；状态：Draft / 全部验收 NOT_RUN。本文件定义目标行为，不证明实现、存储接入或生产验收。
> 设计：[记忆范围与生命周期基本设计](../basic-design/BD-MEMORY-MANAGEMENT-001.md)。关联：[聊天撤回与上下文控制](SRS-CHAT-CONTEXT-CONTROL-001.md)、[Agent Runtime §41 Memory Store](SRS-STAR-AGENT-RUNTIME-001.md#41-memory-store-req-mem-001)。

## §0 目的与适用边界

定义 Star 中可被 Agent 检索的持久记忆、临时候选和一次 Run 使用的上下文快照如何隔离、授权、采集、晋升、失效、遗忘和验收。本文把 **scope（存放与授权边界）** 和 **kind（记忆语义类型）** 作为两条独立轴；一条记忆同时有一个 scope 和一个 kind，改变 kind 不会扩大 scope。

记忆是由源事实派生的可撤销、可过期数据，不是 Project、Lane、Worktree、Task Card、Canvas、消息或策略的权威事实，也不能充当授权证明。源 owner 的当前事实和 ACL 始终优先。本文不定义物理 schema、具体 API 或数据库，也不宣称当前已有 Memory Owner、持久 MemoryRef Store、可靠失效事件或模型供应商遗忘能力。

## §1 词汇与范围模型

### 1.1 Scope 轴

| Scope | 资源身份与归属 | 默认读取边界 |
|---|---|---|
| Task Card | Task Card identity；该卡是 Branch 的子项，身份须绑定其实际 owner 记录，不据同名或客户端路由推断。 | 仅当前卡内记忆；不读兄弟 Task Card，也不自动读取 Canvas。 |
| Canvas | Canvas identity 与所属 Lane；可选绑定一个明确的 Worktree identity。 | 仅当前 Canvas；没有明确 Worktree binding 时不读取某个 Worktree 的记忆。 |
| Worktree | 当前获授权的本地 checkout identity。 | 当前 Worktree 内的记忆；其他 Worktree 需要单独显式许可。 |
| Lane | Lane identity。 | 当前 Lane 内的记忆；成员权限由相应资源 owner 当前核验。 |
| Project | Project identity。 | 当前 Project 内的记忆；使用 Project owner 的当前授权事实。 |
| user-global | 单一 actor identity。 | 仅该 actor 的通用偏好。不得默认写入或读取项目、客户、源消息或共享工作事实。 |
| Run/Agent 快照 | Run/Agent 与本次 context snapshot identity。 | 仅本次执行的固定消费集合；是派生快照，不是可共享或自动继承的持久 scope。 |

Task Card 与 Canvas 是同一 Lane 工作空间里的兄弟资源，不互相包含。Canvas 的可选 Worktree 绑定只提供显式、可复验的上下文候选，不将 Canvas 变成 Worktree 子资源。Project、Lane、Worktree、Task Card 与 Canvas 之间的父子关系只用于解析可能的目标资源；不能取代相应 owner 的当前授权核验。Run/Agent 是执行消费者，不增加共享持久化层级。

### 1.2 Kind 轴

兼容 Agent Runtime §41 的五类：Semantic、Episodic、User、Workflow、Knowledge Reference。kind 描述记忆内容的用途，不决定读者或 scope。User kind 不等于 user-global scope；例如一条 User kind 记忆仍须归属于获授权的 Task Card、Canvas、Worktree、Lane、Project 或特定 actor。

## §2 功能要件

| ID | 要件 | 优先级 | 状态 |
|---|---|---|---|
| FR-MM-001 | 系统必须支持 Task Card、Canvas、Worktree、Lane、Project 与 user-global 六种持久 scope，并将 Run/Agent 使用表示为一次执行的固定快照。每项 scope 必须有可验证的资源身份；Task Card 是 Branch 子项，Canvas 属于 Lane 且可选绑定明确 Worktree。 | P0 | Draft |
| FR-MM-002 | Task Card 与 Canvas 必须彼此隔离；Task Card 不自动读取兄弟卡。上层 Worktree/Lane/Project 记忆只可在显式允许的 scope 集合中读取，并逐次经相应 owner 当前授权过滤。user-global 只属于其 actor；不得默认为项目或共享上下文。 | P0 | Draft |
| FR-MM-003 | scope 与 Semantic/Episodic/User/Workflow/Knowledge Reference kind 必须独立表达。记忆不得成为授权凭据或权威当前事实；检测到源事实修订、过期或互相冲突时标为 stale/conflict 并要求核对，不以最新写入覆盖冲突。 | P0 | Draft |
| FR-MM-004 | Agent 只能提出有来源范围的候选记忆，不能自行将候选写成 durable memory。只有用户或目标 scope owner 在有权范围内显式确认后，记忆才能被采纳并进入持久版本。 | P0 | Draft |
| FR-MM-005 | 跨 scope 晋升必须由有权 actor 显式选择目标 scope，并由目标 owner 校验写入授权；保留来源血缘并检查敏感内容。禁止自动晋升；任何授权不得因复制、摘要、kind 转换或 Agent 调用而扩大。 | P0 | Draft |
| FR-MM-006 | 每项持久记忆及其修订必须记录 scope/resource identity、kind、全部已知来源 identity/revision/digest、产生时授权范围、创建者与审核/确认者、版本、状态、expiry/retention 与可追踪 lineage。缺少必要血缘或审核事实时不得标为已采纳。 | P0 | Draft |
| FR-MM-007 | 每次读取必须先基于当前 actor、目标资源和显式 scope allowlist 完成授权过滤，再从授权且有效的记忆集合中检索。源 owner 的当前事实和策略优先于记忆；权限未知、已撤销或新鲜度无法证明时，不得把受影响记忆送入模型上下文。 | P0 | Draft |
| FR-MM-008 | 来源消息撤回、源事实修改、授权撤销、资源归档或删除必须触发依赖记忆与检索派生物的失效/重建流程，并留下可核实回执。血缘、依赖清单或 owner receipt 不完整时须标记 partial/unknown、隔离受影响数据并阻断不安全继续；不得宣称第三方模型已经遗忘。 | P0 | Draft |
| FR-MM-009 | 获授权用户须能查看记忆及其来源、修订、scope 和影响，显式修订、拒绝候选、禁止后续使用或请求 forget。状态变更不得静默覆盖冲突；forget 的完成范围须以 Memory Owner 与相关源 owner 的实际回执说明。 | P1 | Draft |
| FR-MM-010 | 每次 Run/Agent 执行须有显式 scope allowlist、授权过滤结果、固定 profile/version/digest 的 context snapshot、可配置 context budget 和有界 retrieval。执行中遇到撤权、源失效或 snapshot fence 过期时必须 cancel/drain；工具调用仍须在提交点实时复验授权、策略及预算。 | P0 | Draft |

## §3 权限、隐私与错误处理

- 用户发起的读取、候选审批、scope 晋升、修订和 forget 均按目标资源 owner 当前事实授权。快照中的历史授权只作审计来源，不替代读取时授权。
- GLOBAL chat scope 与 user-global memory 是不同概念。进入 GLOBAL chat 不表示可读任何项目记忆；切换 Worktree/Lane/Project 也不得使 user-global 变成共享记忆。
- 候选与已采纳记忆只能保留其声明且实际可读的源范围。源授权已撤销时，先拒绝该范围访问并触发相应 owner 的失效流程；不可把授权目录快照当作当前允许。
- 撤回或删除源消息后，Star 可停止后续检索和模型请求中的使用，并对其自有派生物按回执执行清理；无法证明的第三方保留或既已传输数据显示 unknown/partial，不保证外部模型遗忘。
- 统一状态至少区分 candidate、active、stale、conflict、invalidation_pending、partial、unknown、forgotten、expired、rejected。具体状态迁移和回执由基本设计/详细设计版本化；状态呈现不得把 pending/unknown 显示为完成。
- 当前 owner API、持久 Outbox/Inbox、存储和索引契约未确认前，记忆读取、写入与 Run 使用均保持未接入或关闭，不能以 seed、UI、mock 或内存缓存替代。

## §4 非功能与验收原则

检索、索引、缓存、候选、失效和重建必须按 Project/Run/actor 分区且有界，支持背压、取消和 drain。所有读取/写入均可归因且不在普通日志泄露源正文。性能阈值、数据规模和部署拓扑待详细设计及目标环境测量后确定；没有实测不得标记通过。

所有 FR 与 AC 均为 Draft/NOT_RUN。设计映射不代表实现验收。

| 验收 ID | 场景与通过条件 | 状态 |
|---|---|---|
| AC-MM-01 | 分别在 Task Card、Canvas、Worktree、Lane、Project 与 user-global 创建候选/读取记忆；验证 Task Card 与 Canvas 互不读取、Task Card 不读兄弟卡，Canvas 无明确 Worktree binding 时不读 Worktree 记忆；Run/Agent 只取得单次快照。 | NOT_RUN |
| AC-MM-02 | 多 actor、多角色以及撤权/资源切换期间验证父 scope 读取、scope allowlist 和 GLOBAL 边界；未授权资源在检索前即被排除，不能通过结果、计数或缓存侧信道泄露。 | NOT_RUN |
| AC-MM-03 | 覆盖五类 kind 与多个 scope 组合；源事实更新、版本冲突、过期和授权策略改变时源 owner 事实优先，旧记忆标 stale/conflict，不按最新记忆写入覆盖。 | NOT_RUN |
| AC-MM-04 | Agent 生成候选、用户/目标 owner 批准、拒绝、超时和重复确认；未获显式确认的候选不能出现在 durable memory 或后续 Run 检索中。 | NOT_RUN |
| AC-MM-05 | 对 user-global 与 Task Card/Canvas/Lane/Project 目标执行晋升；无显式目标、目标无授权、来源范围超限或敏感检查未完成时失败关闭，成功时来源血缘与审批者可审计。 | NOT_RUN |
| AC-MM-06 | 对每一条持久版本核对身份、scope、kind、来源 revision/digest、授权来源、创建者/审核者、版本、状态、expiry、lineage；必需字段缺失时无法采纳；逻辑事实逐类落入 W/T/M。 | NOT_RUN |
| AC-MM-07 | 对来源编辑、消息撤回、撤权、归档和删除注入事件丢失、重复、乱序、owner 不可用及血缘缺失；受影响记忆被隔离并返回 partial/unknown，安全执行被阻断，完整恢复仅在相关 owner 回执闭合后报告。 | NOT_RUN |
| AC-MM-08 | 验证 Run 的显式 scope allowlist、auth-first 过滤、固定 profile/version/digest、context budget 与 retrieval 上限；注入运行中撤权/失效以验证 cancel/drain；工具操作在提交点重新授权；检查消费 snapshot 与 UI 回执不越权、不虚报供应商遗忘。 | NOT_RUN |

## §5 FR 到验收与设计的追踪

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

实施前仍须由各资源 owner 明确权威授权/当前 revision API、资源身份映射、可靠事件与 receipt、Memory Owner 的版本化写入/失效契约、profile/version/digest 规则、预算和物理存储。具体 UI 入口须嵌入既有 Lane、Task Card 和 Canvas 上下文，不新增未经审查的 Lane 顶层 App tab。

本文件与 [聊天撤回与上下文控制要件](SRS-CHAT-CONTEXT-CONTROL-001.md) 共用源撤回、派生 lineage、未知状态和 Run 安全边界；与 Agent Runtime §41 的五种 kind 和外置 MemoryRef 概念兼容。本文不改写上述来源的历史，也不把其目标设计视为已接入能力。

| 版本 | 日期 | 修订 | 触发 |
|---|---|---|---|
| v0.1 | 2026-12-03 | 建立记忆 scope/kind 双轴、授权、候选晋升、lineage、失效、Run snapshot 与验收追踪。 | memory-scope-20261203 brief |
