# SRS-CONTEXT-MANAGEMENT-001 — Context 管理与跨目标传递要件

> 版本：v0.4，2026-12-06；状态：Draft / 目标要件；AC-CM-01..13 全部 OPEN / NOT_RUN。本文件不表示 Context Manager、Memory Manager、持久化 owner API、Runtime provider 或 Canvas 新能力已接入。

## §0 目的与适用范围

定义 Context Manager 对短时上下文的配置、组装、来源追踪、授权、传递和故障恢复。Context 是为一次 Task Card、Run 或 Runtime 操作临时选取的有界材料；Durable Memory 是 Memory Owner 管理的长期事实。上下文组装不能自动保存或晋升为记忆。

Context Manager 是跨来源编排模块，不是 Project、Task Card、Canvas、Memory、Run、Runtime 或 Source 的 canonical owner。Memory Manager/Memory Owner、Context Owner、Run Owner、Task Owner、Canvas Owner、Source Owners 与 Host/Runtime Broker 各自保存自己的事实与回执。

本文与 [SRS-CHAT-CONTEXT-CONTROL-001](SRS-CHAT-CONTEXT-CONTROL-001.md) 共同适用：消息撤回和当前 Context 排除沿用该文档的源 owner、epoch/fence、依赖失效和有限保证，不在此重复定义消息 owner 行为。与 [SRS-MEMORY-MANAGEMENT-001](SRS-MEMORY-MANAGEMENT-001.md) 的新增交叉要求列于 §5，不代表原 Memory 文档已接受更新。

## §1 词汇与规则

| 术语 | 定义 |
|---|---|
| Context | 为一项当前操作收集的短时、有限、可追溯材料与 MemoryRef 集合。 |
| Context Profile | 版本化装配偏好、来源 allowlist、优先级、预算与隐私策略；不含来源正文或 ACL。 |
| Context Assembly | 单次授权、检索、裁剪和固定来源修订后生成的不可变短时快照及 receipt。 |
| Context Transfer | 经用户显式选择和授权，将固定快照中的允许项发送到另一个 Task Card 或 Runtime 的一次操作。 |
| Target Binding | 目标 owner 持久记录的 context/profile/reference 版本；不改变来源 owner 或来源 ACL。 |

核心规则：

- 默认逻辑 Context scope 是当前 actor 的 user_global MemoryRef。经过 Task Owner 与 Memory Owner 当前授权的同一 actor Task Card 可默认读取该 actor 自己的 user_global refs。
- user_global 的逻辑身份仍是 actor。不可变个人/home tenant 仅是 RLS anchor，不代表 team tenant、Project 或 Task Card 获得授权。
- Task Card private scope 的 refs 默认只属于原 Task Card；相邻/兄弟 Task Card 的 private refs 不得默认加入。显式共享须 source/target owner 分别授权并留有绑定或审批回执。
- team/project/Canvas/Worktree/消息/Runtime scope 逐项由各自 canonical owner 授权。GLOBAL chat、Canvas node、Task Card 所在关系和 UI 可见性都不构成 ACL。
- 用户选择子集并传递到 Task Card exclusive scope 时，创建新 target binding/revision 和 lineage；不重写源记忆 scope、不扩展来源 ACL，也不修改源 Task Card。
- 除经显式批准且经过最小化的 typed content 外，禁止转移完整 CLI/GUI/Runtime transcript、hidden reasoning、凭证、Cookie、token、provider-private memory 或无界屏幕/事件流。

## §2 功能要件

| ID | 功能要件 | 优先级 |
|---|---|---|
| FR-CM-001 | 提供 Context Manager 版本化接口，统一编排 Profile、Assembly、Transfer、receipt 与恢复。它不能绕过 Context/Run/Memory/Task/Canvas/Source/Runtime owners 或直接写其表。 | P0 |
| FR-CM-002 | 对一次操作按目标、当前 actor、授权来源 allowlist、Profile、来源 revision 与 byte/token/time budget 组装有界 Context；每项保留 provenance/freshness/completeness，不在 assembly 中静默持久化 durable memory。 | P0 |
| FR-CM-003 | 为 actor 的受授权 Task Card 提供本人 user_global MemoryRefs 默认可用的读取路径；每次读取/组装都重新核验 actor 与 Memory Owner currentness。默认排除其他 Task Card private refs；team/project refs 独立授权。 | P0 |
| FR-CM-004 | 允许用户选择部分 MemoryRefs 或 Context items 绑定到一个 Task Card exclusive scope。必须经来源 read、目标 write/review owner receipt，创建新绑定/修订和精确 lineage；来源 ACL 与 source object 不变。 | P0 |
| FR-CM-005 | 允许将选定 MemoryRef/最小化 Context 从当前 Task Card 或 Runtime 传至另一个 Task Card/Runtime。提交前显示有界 preview，分别取得 source-read 与 target-write 当前授权、operation-specific consent/grant；接收方保存 exact target generation/revision/digest 和可查询的 durable receipt。最终本地检查不能代替 owner-issued commit fence；接收方必须消费 source 与 target owner generation-bound fence。 | P0 |
| FR-CM-006 | 对 Context items 与传输内容执行 provenance、sensitivity、visibility、retention 和 egress policy；拒绝 secret、Cookie/token、hidden reasoning、完整 provider transcript、未授权 attachment 与未知 provenance。 | P0 |
| FR-CM-007 | 来源修改、撤回、撤权、target generation 或 target binding revision 变化、事件 gap、Runtime 断联或 owner unknown 时，fence cache/assembly/transfer，并取消或 drain 在途任务；未知状态不得显示成功或继续不安全执行。 | P0 |
| FR-CM-008 | Canvas 中的 Task Card node 表示同一 canonical WorkItem 的 typed reference/placement。打开或读取前重新核验 Task Owner；placement、node ID 和 link receipt 不授予任务事实或 Context read/write 权限。 | P0 |
| FR-CM-009 | 在可配置的全局 App navigation（Lane tabs 外）提供 Context Manager 页面；Task Card 子窗口提供单独的 Context tab，显示当前 Profile、所选 refs、privacy markers、transfer preview/receipt，并链接全局管理页。Canvas 仅作 owner-authorized consumer/deep link。 | P1 |
| FR-CM-010 | 为 assembly、transfer、索引/缓存和并行消费者提供有界资源、deadline、取消/drain、可恢复回执与 Star 自有基准；公平调度与 Project/Worktree/Run/Agent/Plugin 预算层级由 FR-CM-012 定义，阈值须在 Star workload 测量后批准。 | P1 |
| FR-CM-011 | 对每个 source-read 与 target-write grant 使用一次性、owner-issued commit fence，绑定 actor/session generation、source revision 与授权 epoch、target generation **及 target binding revision**、policy/profile digest、preview/payload digest、operation identity 和过期时间。source/target owner 在自己的事务中将 fence acquisition 与 revoke/ACL generation advance 串行化；revoke 先完成则 fence 被拒绝，fence 先预留则 revoke 保持 pending，直到 receiver receipt 或 cancel/drain 被核实。Receiver 仅在 fence 有效且目标 generation、target binding revision 均与 preview 精确匹配并通过 CAS 时提交。 | P0 |
| FR-CM-012 | 每次适用的 assembly、Run dispatch、Agent/Plugin 消费与 transfer 都必须在 Project、Worktree、Run、Agent、Plugin 各层取得有限、带 generation 的资源预算 reservation；各 canonical owner 管理本层 reservation，Context Manager 只协调。任一适用层缺失、未知、超限或队列满时，在 source 内容检索/egress 前拒绝或背压；公平调度、有界队列、幂等释放与取消/drain 均须跨实例可验证。scope 只有在 canonical target/source 证明不适用时才标 N/A。 | P0 |
| FR-CM-013 | 将选定的 MemoryRef 或 Context items 绑定到 Task Card 时，Task Owner binding 与 Memory Owner target-reference binding 使用同一 operation identity 执行幂等 saga；该流程不执行 durable Memory promotion。任何 owner 部分成功或结果未知都显示 pending/partial/unknown，使用原 identity 查询/重试/补偿。准备态 Memory binding 在精确 Task Owner revision 与 Memory Owner activation 均核实前必须不可见且不可读取；不得由 binding 存在本身授予读取权限。Task CAS 冲突时撤销/过期准备态 Memory binding；若 Task revision 已提交而 Memory activation 明确失败，只能由 Task Owner 以 CAS 补偿/取代该精确 revision，且不得覆盖后续并发 revision。每次读取同时复验 Task Owner 和 Memory Owner 当前授权。Durable Memory promotion 是独立的 Memory Owner 操作，必须另行取得显式 promotion approval 与当前授权，不由 Context transfer/binding consent 推导。 | P0 |

## §3 权限、失败与可见性

- 拒绝必须在查询/发送前发生。未授权来源不得影响命中数、排序、计时、缓存命中或错误内容。
- source read 授权不包含 target write；Memory 来源采集 consent、Task Card transfer consent 与 Runtime egress consent 是不同用途的 grant。
- preview 后的本地 currentness check 只是准备步骤，不是提交授权线性化点。Receiver 提交前必须向 source 与 target canonical owners 获取并消费 generation-bound commit fence；各 owner 在本 owner 事务内将 fence acquisition 与 revoke/授权 epoch 变更排序。若 revoke 先提交，receiver 不得被调用或接收；若 fence 先预留，revoke 必须显示 revoke_pending，直到同一 operation 的 durable receiver receipt 或 cancel/drain 事实对账完成，不能提前报告撤权完成。
- 调用超时而接收方结果不明时返回 pending/unknown，并按原 operation/idempotency identity 查询；禁止换身份自动重复发送。对跨-owner binding 使用同一 saga identity，不能创建新 key 绕开部分结果。
- 用户可见状态至少区分 denied、pending、partial、unknown、commit_reserved、revoke_pending、accepted、cancel_requested 与 canceled。Context clean 仅指已声明且经回执验证的 Star Context 范围，不声称第三方 provider 忘记、外部副作用撤销或来源物理删除。
- 未接通的 Context Owner durable API、Memory Owner 授权/commit-fence、适用层级预算 owner、Runtime Broker 或 target owner 接收端必须显示未接入并关闭对应动作。

## §4 验收标准

| ID | 验收标准 | 状态 |
|---|---|---|
| AC-CM-01 | 同一请求贯穿 Context Manager、Context/Run/Memory/Task/Canvas/Source/Runtime owner，证明没有 manager 直接写跨 owner 表；缺少 owner currentness 时 fail closed。 | OPEN / NOT_RUN |
| AC-CM-02 | 固定多来源及多代际输入后，assembly 只纳入授权 allowlist，预算内返回精确 provenance、source revision、freshness、completeness 与 content digest；组装不会自动新增 durable memory。 | OPEN / NOT_RUN |
| AC-CM-03 | 同一 actor 的每个当前获授权 Task Card 默认可消费其本人 user_global refs；改变 home-tenant anchor、切换 team context、换 actor 或撤权均不能扩大访问；兄弟 Task Card private refs 默认不可见。 | OPEN / NOT_RUN |
| AC-CM-04 | 选择子集绑定到目标 Task Card 时产生新 owner revision/binding 与 lineage receipt；target denial/revoke 不改变 source ACL/source revision/源卡；无目标授权时不写入。 | OPEN / NOT_RUN |
| AC-CM-05 | Task Card→Task Card、Task Card→Runtime 和 Runtime→Task Card transfer 均验证 source-read、target-write、operation consent、bounded preview、固定接收端 snapshot、从 canonical target owner 取得并绑定到 preview digest 的 target generation 与 expected target binding revision、source/target commit fence、持久 receipt、未知结果查询与 cancel/drain。审批后目标 generation 或 binding revision 任一变化都必须使旧 preview/fence 失效，并要求重新预览与审批。无有效 fence 或 receipt、或目标结果未知时不标 accepted。 | OPEN / NOT_RUN |
| AC-CM-06 | 注入 secret/token/cookie/hidden reasoning/full transcript/unknown source，验证 deny 或最小化流程、敏感标记与字段级 provenance；敏感内容不进入日志、通知或普通 metrics。 | OPEN / NOT_RUN |
| AC-CM-07 | 在预览后注入 source edit/revoke/recall、target generation 或 target binding revision 变化、失序/gap、缓存命中和 Runtime 断联，验证 fence、重新授权、cancel/drain 与 partial/unknown，不使用过期 assembly。 | OPEN / NOT_RUN |
| AC-CM-08 | Canvas 将既有 WorkItem 以 work_item_card/entity_ref 关联为节点；验证读取授权仍由 Task Owner 决定，拒绝/失效显示不泄露事实的 placeholder，且不会创建重复 WorkItem。 | OPEN / NOT_RUN |
| AC-CM-09 | 验收全局 Context Manager 位于可配置 App navigation 而非 Lane tabs；Task Card Context tab 展示 profile、refs、隐私、transfer preview/receipt 与全局链接；未接入功能明确 disabled。 | OPEN / NOT_RUN |
| AC-CM-10 | 固定数据集、版本、目标环境、provider、并发和预算进行可重现测试；分别报告 retrieval ranking、answerability/abstention、citation support/completeness、transfer correctness、source isolation、p50/p95/p99、资源占用与恢复；数字门槛在 Star baseline 后批准。 | OPEN / NOT_RUN |
| AC-CM-11 | 在 Manager 完成本地 recheck 后暂停 transfer，先让 source 或 target owner 的 revoke/generation advance 事务提交，再继续 receiver commit；generation-bound fence 必须被拒绝、receiver 不可收到 payload，状态不得为 accepted。反向排序中 fence reservation 先提交时，撤权响应必须是 revoke_pending 直到同一 operation 的 receiver receipt/cancel-drain 被核实。 | OPEN / NOT_RUN |
| AC-CM-12 | 对 Project、Worktree、Run、Agent、Plugin 五个适用层逐层施加并发与限额压力，证明各 owner reservation 有界、不可超额、可幂等结算；未知/缺失层级在内容检索前 fail closed，队列满时背压；公平性、跨实例恢复、取消与 drain 均有可核验 owner receipt。仅在 canonical target/source 证明某层不适用时允许 N/A。 | OPEN / NOT_RUN |
| AC-CM-13 | 对选定 refs/context 的 Memory target-reference binding 与 Task binding saga 注入 Memory prepare 后 Task Owner CAS 冲突，以及 Task Owner CAS 成功后 Memory activation 明确失败、冲突、撤权、超时/unknown。未完成两侧 owner 事实前精确 target revision 始终不可见且不可读；以相同 operation identity 查询/重试。Task CAS 冲突时撤销/过期 inert Memory binding；activation 明确失败时只允许 Task Owner CAS 补偿/取代该 saga 创建的精确 Task revision，不覆盖更高并发 revision；unknown 时先保持 unreadable 并查询，不盲目补偿。验证 source ACL/revision 不变。Durable Memory promotion 不属于此 saga，须单独按 Memory FR-MM-012 取得显式审批和当前授权。 | OPEN / NOT_RUN |

## §5 追踪、依赖与修订

| FR | AC | Proposed WBS trace | 设计证据 |
|---|---|---|---|
| FR-CM-001 | AC-CM-01 | proposed 6.8.1 | Module/interface 和 owner matrix；BD §1，DD §1-§3。 |
| FR-CM-002 | AC-CM-02 | proposed 6.8.2–6.8.3 (WBS owner confirmation pending) | profile、allowlist、provenance、budget；BD §2，DD §1.2、§2、§8。 |
| FR-CM-003 | AC-CM-03 | proposed 6.8.2 (WBS owner confirmation pending) | actor-global 默认和 scope 负向；BD §3，DD §2–§3。 |
| FR-CM-004 | AC-CM-04 | proposed 6.8.3–6.8.4 (WBS owner confirmation pending) | target Task Owner binding + Memory Owner follow-up；BD §3，DD §3、§5.2。 |
| FR-CM-005 | AC-CM-05 | proposed 6.8.4–6.8.6; proposed Context linkage to existing Agent Harness rows 7.8.5–7.8.6 (WBS owner confirmation pending) | operation grant/preview with target binding revision/receiver receipt/cancel/commit fence；DD §1、§5、§7。 |
| FR-CM-006 | AC-CM-06 | proposed 6.8.3 / 6.8.5 (WBS owner confirmation pending) | privacy labels/minimization/provenance；DD §4–§5。 |
| FR-CM-007 | AC-CM-07 | proposed 6.8.6; proposed linkage to existing Agent Harness row 7.8.6 (WBS owner confirmation pending) | epoch/fence, source events, partial/unknown；DD §7、§9。 |
| FR-CM-008 | AC-CM-08 | proposed 6.8.7 / 8.5.4 (WBS owner confirmation pending) | Canvas typed reference to same WorkItem, owner authorization unchanged；BD §5，DD §6。 |
| FR-CM-009 | AC-CM-09 | proposed 6.8.8 / new rows 8.7.12–8.7.13; proposed Context extension to existing Task Card row 8.7.9 (WBS owner confirmation pending) | Global Context Manager and Task Card Context consumer UIs；BD §6，DD §1.4、§6。 |
| FR-CM-010 | AC-CM-10 | proposed 6.8.8 / 9.17 (WBS owner confirmation pending) | workload, resource, recovery and independent validation；TD §3-§4。 |
| FR-CM-011 | AC-CM-11 | proposed 6.8.5–6.8.6 (WBS owner confirmation pending) | source/target fence binds generation and target binding revision, revoke serialization and receiver commit point; DD §1, §5, §7, TD §3.2–3.3。 |
| FR-CM-012 | AC-CM-12 | proposed 6.8.2 / 6.8.6 / 6.8.8 (WBS owner confirmation pending) | five-level budgets/reservations, admission, fairness, backpressure, cancel/drain; BD §7, DD §1, §8, TD §3.1–3.3。 |
| FR-CM-013 | AC-CM-13 | proposed 6.8.4–6.8.6 (WBS owner confirmation pending) | Task/Memory reference-binding-only saga, inert preparation, exact-revision CAS compensation and idempotent recovery; durable Memory promotion remains a separately approved Memory Owner operation; BD §3–§4, DD §1, §5, TD §3.2–3.3。 |

Memory cross-document changes proposed for the Memory document owner: FR-MM-016 / AC-MM-13 for actor-global refs as an authorized Task Card default while sibling private scopes remain excluded; FR-MM-017 / AC-MM-14 for explicit target Task Card binding/transfer with source/target receipts and immutable lineage. These IDs are proposals until Memory SRS/BD/DD/TD and WBS are synchronized.

Implementation gates: Context Owner persistent repository/currentness API; Identity Owner home-tenant mapping receipt; Memory Owner read/target binding/commit-fence contracts; Task Owner profile binding/canonical WorkItem auth; source/target fence linearization and revoke/drain; Project/Worktree/Run/Agent/Plugin budget owners/reservations; Task/Memory binding saga and recovery; Canvas Owner link freshness; Host/Runtime Broker pair/target receive; event/receipt recovery; approval and implementation of the 10-table Context Owner W/T/M inventory, cross-owner table-set reconciliation, target PostgreSQL/RLS/grants; benchmark baseline. All remain OPEN.

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.1 | 2026-12-05 | 初建 Context Manager 要件：owner contracts、actor-global default、task-private isolation、transfer, Canvas WorkItem projection、UI 与可复现验收；全部 AC OPEN / NOT_RUN。 |
| v0.2 | 2026-12-06 | 补充 source/target commit fence 与撤权排序、五层资源预算、Memory/Task target binding saga 和对应 AC/验证；所有 AC 继续 OPEN / NOT_RUN。 |
| v0.3 | 2026-12-06 | 将 target binding revision 纳入 preview/digest/invalidation；将 Memory promotion 与 Task binding saga 分离并补足精确 Task revision 补偿验收；所有 AC 继续 OPEN / NOT_RUN。 |
| v0.4 | 2026-12-06 | 明确 FR-CM-011 同时绑定 target generation 与 target binding revision；补充 10 张 Context Owner 候选表的 W/T/M 追踪验收；所有 AC 继续 OPEN / NOT_RUN。 |
