# G04 Agent 运行与编排

> 状态摘要: Agent 运行时内核（Rust 与 Python 两套）、任务卡生命周期与评审、定时规则准入、TMO 编排与子任务绑定、Agent 画布与关系图均已有代码，但跨层链路大多未接通: `/agents` 展示服务端内存样例，ARG 路由未挂载且存储为 stub，TMO 与子任务绑定只在 Python 进程内运行且无前端入口，定时规则的执行器未启用，派发与执行尚未构成闭环。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (git show, git grep -n, git ls-tree); 核对日期 2026-12-01。

## 1. 目标与边界

### 1.1 目标

- 为 Agent 提供运行时内核: 逻辑 Agent 与资源解耦，派发经限流、反压、优先级与租户公平份额控制，失败有界重试并进入死信。
- 任务卡（WorkItem）在 Worktree 内具备可审计的生命周期（claim、start、提交评审、通过或驳回、取消、失败后重试），评审状态独立于生命周期；所有执行路径 fail closed。
- 定时规则经 Run owner 事务准入后只产生非执行态 TaskExecutionRun，执行器在容量、绑定、授权与 Runtime 复验通过后才可启动。
- TMO 与子任务绑定由 L0 唯一协调者统一跨任务操作，L1 子代理之间不直接通信。
- Agent 画布与关系图呈现 Agent、Worktree、WorkItem 与 Agent 间关系边。
- 任务状态权威归 WorkItem owner，缺陷生命周期归 Defect owner，二者以显式映射关联（docs/adr/0029-defect-workitem-owner-boundary.md 裁决 1、2）。Agent 执行纵向切片以 docs/architecture/2026-11-27-agent-core-crate-owner-map.md §3 的 7 步为目标规格，全部标注为未执行。

### 1.2 范围

范围内:

- Agent 运行时内核（状态、生命周期、模式、调度、反压、限流、重试、事件、派发、检查点、配额、记忆、上下文分层、计量）及 Python 门面与子进程池。
- 任务卡生命周期、评审门、运行历史查询与面板。
- Schedule Rule 合同、REST 与 Occurrence、准入结果模型。
- TMO 节点 M-N1..M-N7、spawn_subtask 绑定路径及其前端入口。
- Agent 画布（`/canvas/[id]` 的 Agent 画布标签）、关系图标签、`/agent-relationships` 占位页、ARG 后端与前端客户端。
- 页面: `/agents`、`/automation`、`/worktree/[id]/group`（仅生命周期、评审与运行历史区域）、`/canvas/[id]`（仅 Agent 画布与关系图标签）、`/agent-relationships`。

范围外:

- Runtime Registry 的探测与版本门（作为准入依赖引用，见 4.6）。
- Hook 判定、Agent 会话与 Local Runtime 心跳。
- 通用白板画布元素（`frontend/src/components/CanvasView.tsx`）。
- LLM 真实调用、跨组织联邦、远端 SCM 与 Pull Request、Physis 物理引擎。
- Worktree 页面外壳（顶栏、侧栏、Group 工作区其他区域）由其他功能承担。

## 2. 用户与场景

| 角色 | 主要场景 | 对应能力 |
|---|---|---|
| 平台开发者 | 在运行时内核或 Python 门面上接入派发、调度与生命周期策略 | 4.3 接口, FR-04-01..FR-04-40 |
| 项目成员 / 开发者 | 在任务卡中认领、开始、提交评审，查看运行历史 | FR-04-41..FR-04-50 |
| 评审者 | 对已提交评审的任务通过或驳回，驳回必须填写原因 | FR-04-44 |
| 规则管理者 | 创建与修订定时规则（cron、时区、重叠与暂停策略、run-as 身份） | FR-04-51..FR-04-57 |
| 运维与审计人员 | 查看 TaskExecutionRun 的准入状态与尝试次数 | FR-04-47 |
| 项目管理者 | 对多张任务卡做合并、拆分、依赖、批量操作、汇总 | FR-04-67..FR-04-80 |
| 父任务执行者 | 派生独占的子任务卡，由专属子代理执行 | FR-04-81..FR-04-89 |
| 产品使用者 | 在 Canvas 中查看 Agent 与其 Worktree、WorkItem，并维护注释 | FR-04-90..FR-04-100 |

## 3. 需求

优先级采用 P0/P1/P2；标 `P0*` 的子任务条目为推定优先级。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-04-01 | Agent 由 AgentIdentity、AgentState、LifecycleState 与引用组件构成，组件只存 ID 引用 | P0 | ✅ | crates/star-agent-runtime/src/identity.rs:16; crates/star-agent-runtime/src/agent_state.rs:48 |
| FR-04-02 | AgentState 12 状态与合法转换表，非法转换返回 false 且不改状态 | P0 | ✅ | crates/star-agent-runtime/src/agent_state.rs:19; crates/star-agent-runtime/src/agent_state.rs:130 |
| FR-04-03 | LifecycleState 为 HOT/WARM/COLD，空闲超时降级，restore 自 COLD 回 WARM | P0 | ✅ | crates/star-agent-runtime/src/lifecycle.rs:91; crates/star-agent-runtime/src/lifecycle.rs:107 |
| FR-04-04 | LifecycleManager 状态持久化与崩溃恢复 | P1 | 🟡 | crates/star-agent-runtime/src/lifecycle.rs:219（persist 只检查对象存在）; 持久化未实现，见 docs/architecture/2026-11-27-agent-core-crate-owner-map.md §2 |
| FR-04-05 | Runtime 双模式（Lightweight 与 ECS）按 Agent 数量与迟滞区切换 | P0 | ✅ | crates/star-agent-runtime/src/runtime_mode.rs:90; crates/star-agent-runtime/src/runtime_mode.rs:139 |
| FR-04-06 | 小于 10 个 Agent 禁止启用完整 ECS（SRS §3.2 硬约束） | P0 | 🟡 | crates/star-agent-runtime/src/runtime_mode.rs:77 为 validate 入口；10 的下限检查 ❓（需逐行核对 :77-88） |
| FR-04-07 | ECS World 按 Agent 存取组件，按原型标识分类 | P1 | 🟡 | crates/star-agent-runtime/src/ecs.rs:54（每类组件一个 HashMap，无 archetype 表） |
| FR-04-08 | ECS System 批量调度 | P1 | ⬜ | crates/star-agent-runtime/src 中无 `trait System` 或 `run_systems` 命中 |
| FR-04-09 | Ready 队列按优先级与入队序出队，HOT 槽位上限，满则保留等待 | P0 | ✅ | crates/star-agent-runtime/src/scheduler.rs:78; crates/star-agent-runtime/src/scheduler.rs:111; crates/star-agent-runtime/src/scheduler.rs:181 |
| FR-04-10 | 租户公平份额（Normal/Low/Background 轮转，Critical/High 旁路） | P0 | ❓ | crates/star-agent-runtime/src/scheduler.rs:181 为 schedule 入口；份额分支需逐行核对 |
| FR-04-11 | 反压：有界队列，溢出策略 Reject/Delay/DropLow/Persist/Throttle | P0 | 🟡 | crates/star-agent-runtime/src/backpressure.rs:93; crates/star-agent-runtime/src/backpressure.rs:123（await_slot 返回决策；Persist 与 DropLow 的执行路径未确认） |
| FR-04-12 | 租户维度令牌桶限流，按租户隔离 | P0 | ✅ | crates/star-agent-runtime/src/rate_limiter.rs:86 |
| FR-04-13 | 有界重试：最大次数、指数退避、可重试判定 | P0 | ✅ | crates/star-agent-runtime/src/retry.rs:38 |
| FR-04-14 | 任务失败回到 Pending，超过上限进入 Dead | P0 | ✅ | crates/star-agent-runtime/src/task.rs:16; crates/star-agent-runtime/src/task.rs:86 |
| FR-04-15 | 派发的执行超时、取消与幂等键 | P1 | ⬜ | crates/star-dispatcher/src/lib.rs:223 的 dispatch 路径未见超时或取消包装（逐行核对 :223-270 ❓） |
| FR-04-16 | Rust 侧死信队列（DLQ）持久化 | P1 | ⬜ | crates/star-taskqueue/src 中 `dead` 仅命中 `allow(dead_code)`（crates/star-taskqueue/src/sqlite_backend.rs:8） |
| FR-04-17 | Python 侧死信队列与保留期清理 | P1 | ✅ | scripts/automation/agent_runtime/task_queue.py:60; scripts/automation/agent_runtime/task_queue.py:249; scripts/automation/agent_runtime/task_queue.py:270 |
| FR-04-18 | 事件总线：按目标路由、有界 mailbox、取消订阅 | P0 | 🟡 | crates/star-agent-runtime/src/event.rs:173（InMemoryEventBus，进程内，超限静默丢弃最旧消息） |
| FR-04-19 | Mailbox 三种投递语义（at-most-once、at-least-once、exactly-once） | P1 | 🟡 | crates/star-eventbus/src/mailbox.rs 存在；crates/star-agent-runtime/Cargo.toml 无 star-eventbus 依赖 |
| FR-04-20 | 大 Payload 外置引用 | P1 | ❓ | crates/star-agent-runtime/src/event.rs 的 PayloadRef 定义存在，外部存储未核对 |
| FR-04-21 | L0 派发状态流转 Pending→Dispatched→Running→Completed/Failed/Aborted | P0 | 🟡 | crates/star-dispatcher/src/lib.rs:223 |
| FR-04-22 | 派发持久化：SQLite WAL 任务队列 | P0 | 🟡 | crates/star-taskqueue/src/lib.rs:146; crates/star-taskqueue/src/lib.rs:156-158（journal_mode WAL、synchronous NORMAL）; 无上层调用方 |
| FR-04-23 | 单任务领取的原子性（事务或 RETURNING） | P0 | ⬜ | crates/star-taskqueue/src/sqlite_backend.rs:66（dequeue_pending）；crate 内无 BEGIN IMMEDIATE 与 RETURNING 命中 |
| FR-04-24 | 子代理池并发上限（默认 50）与原型注册 | P1 | 🟡 | crates/star-dispatcher/src/lib.rs:1082; crates/star-dispatcher/src/lib.rs:1099; crates/star-dispatcher/src/lib.rs:1118（spawn 的检查与递增是否原子 ❓） |
| FR-04-25 | 检查点保存与按任务查询，支持恢复 | P1 | 🟡 | crates/star-dispatcher/src/lib.rs:901（CheckpointStore，进程内，无恢复入口） |
| FR-04-26 | 租户配额在派发路径生效（并发、排队、每分钟任务数） | P0 | ⬜ | crates/star-dispatcher/src/lib.rs:520（TenantQuotaTracker 存在）；dispatch（:223 起）未调用 check，check 仅在测试 :1915-1974 调用 |
| FR-04-27 | 共享资源池（LLM、HTTP、MCP、RAG）有上限获取与释放 | P1 | 🟡 | crates/star-dispatcher/src/lib.rs:683（SharedPool，仅计数，无真实连接池） |
| FR-04-28 | legacy Agent 记忆短期与长期分层、进程内读写删除（不代表新 Memory SRS 的 owner-backed scope） | P2 | 🟡 | crates/star-memory/src/lib.rs:32-49,71-117; crates/star-memory/src/short_term.rs; crates/star-memory/src/long_term.rs; crates/star-api-rest/src/routes/memory.rs:52-100,168-208 |
| FR-04-29 | 上下文分层 L0 全局、L1 子代理、L2 共享池 | P2 | 🟡 | crates/star-context-tiering/src/lib.rs:28; crates/star-context-tiering/src/lib.rs:92（内存态，无 lazy load 与压缩） |
| FR-04-30 | Token 计量与 Prometheus 导出 | P2 | 🟡 | crates/star-telemetry/src/meter.rs:48; crates/star-telemetry/src/exporter.rs:20 |
| FR-04-31 | TokenBudget 在调度或调用路径中扣减 | P2 | ❓ | crates/star-agent-runtime/src/components.rs（TokenBudget 字段）；扣减调用点需 grep 运行时路径确认 |
| FR-04-32 | 运行时指标：延迟百分位、计数与快照 | P1 | 🟡 | crates/star-agent-runtime/src/metrics.rs:12; crates/star-agent-runtime/src/metrics.rs:24 |
| FR-04-33 | Python 门面 API：创建、删除、查询、事件、挂起、恢复、取消、派发、tick、指标 | P0 | ✅ | scripts/automation/agent_runtime/runtime.py:51; scripts/automation/agent_runtime/runtime.py:86; scripts/automation/agent_runtime/runtime.py:124; scripts/automation/agent_runtime/runtime.py:139; scripts/automation/agent_runtime/runtime.py:201 |
| FR-04-34 | Python 派发路径：限流→反压→入队→调度→子进程执行 | P0 | ✅ | scripts/automation/agent_runtime/runtime.py:149; scripts/automation/agent_runtime/process_pool.py:52; scripts/automation/agent_runtime/process_pool.py:68 |
| FR-04-35 | Python ECS 模式判定随 Agent 数量在 tick 中更新 | P0 | ✅ | scripts/automation/agent_runtime/runtime.py:188; scripts/automation/agent_runtime/runtime_mode.py:72 |
| FR-04-36 | 配置 fail-safe：非法配置拒绝，不得无界 | P0 | 🟡 | crates/star-agent-runtime/src/config.rs:95（validate）；RuntimeConfig 字段是否被运行时读取 ❓ |
| FR-04-37 | 运行时内核不使用 unsafe | P0 | ✅ | crates/star-agent-runtime/src/lib.rs:33 |
| FR-04-38 | 多租户隔离：派发、限流、公平份额按 TenantId 区分 | P0 | 🟡 | crates/star-agent-runtime/src/rate_limiter.rs:86；无 RLS 或 ACL 校验（权限引用仅为 ID） |
| FR-04-39 | `/api/v1/agents` 返回真实 Agent 运行状态 | P1 | 🟡 | crates/star-api-rest/src/routes/agents.rs:29（sample_agents 三条内存样例）; crates/star-api-rest/src/routes/agents.rs:83; crates/star-api-rest/src/routes/agents.rs:90（note 字段声明为内存样例） |
| FR-04-40 | 1M 逻辑 Agent 与 100K WARM 的基准与压测 | P2 | ❓ | 需 grep `[[bench]]` 于 crates/star-agent-runtime、star-dispatcher、star-taskqueue 的 Cargo.toml 确认 |
| FR-04-41 | 任务卡生命周期 pending、claimed、in_progress、completed、failed、cancelled，评审状态独立 | P0 | ✅ | crates/domain-work-item/src/run_task_card.rs:183; crates/domain-work-item/src/run_task_card.rs:281 |
| FR-04-42 | 生命周期转换表（Failed→Pending；Cancelled 无出边） | P0 | ✅ | crates/domain-work-item/src/run_task_card.rs:212 |
| FR-04-43 | claim 后 30 秒内必须 start，超时回到 pending | P0 | 🟡 | crates/infrastructure/src/run_task_card_pg.rs:538（租约写入 30 秒）; crates/infrastructure/src/run_task_card_pg.rs:949（过期判定）; 无后台回收作业，仅在后续命令到达时惰性回收 |
| FR-04-44 | 提交评审后通过或驳回；驳回必须填写原因 | P0 | ✅ | crates/infrastructure/src/run_task_card_pg.rs:584（review_on_connection）; crates/star-api-rest/src/group_api/work_items.rs:1177 |
| FR-04-45 | 评审门校验三项证据：commit 存在、output 落档、artifact 落档 | P0 | 🟡 | crates/star-task/src/lib.rs:353（ReviewGate，无调用方）；live 评审路径 crates/infrastructure/src/run_task_card_pg.rs:584 不含三项检查 |
| FR-04-46 | 任务卡运行历史列表与详情，游标分页，需 work-item:read 授权 | P0 | ✅ | crates/star-api-rest/src/group_api/task_runs.rs:201; crates/star-api-rest/src/group_api/task_runs.rs:211; crates/star-api-rest/src/group_api/task_runs.rs:321 |
| FR-04-47 | 运行历史呈现准入状态 provisional、confirmed、compensated、started 与尝试次数 | P1 | ✅ | crates/star-api-rest/src/group_api/task_runs.rs:502; frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:186-207 |
| FR-04-48 | 任务卡生命周期与评审控件（live 模式） | P0 | ✅ | frontend/src/app/worktree/[id]/group/page.tsx:2451; frontend/src/app/worktree/[id]/group/page.tsx:2490; frontend/src/app/worktree/[id]/group/page.tsx:2520 |
| FR-04-49 | 任务卡 lifecycle 与 review REST（Worktree 范围） | P0 | ✅ | crates/star-api-rest/src/group_api/work_items.rs:335; crates/star-api-rest/src/group_api/work_items.rs:339; crates/star-api-rest/src/group_api/work_items.rs:673 |
| FR-04-50 | Lane 范围的 lifecycle 与 review REST | P1 | 🟡 | crates/star-api-rest/src/group_api/work_items.rs:323; crates/star-api-rest/src/group_api/work_items.rs:327（前端调用方 ❓） |
| FR-04-51 | 定时规则 REST：列表、详情、创建、修订（SCD2 版本） | P0 | ✅ | crates/star-api-rest/src/group_api/schedule_rules.rs:338; crates/star-api-rest/src/group_api/schedule_rules.rs:350; crates/star-api-rest/src/group_api/schedule_rules.rs:418; crates/star-api-rest/src/group_api/schedule_rules.rs:492 |
| FR-04-52 | 规则写入角色检查与 run-as 身份复验 | P0 | 🟡 | crates/star-api-rest/src/group_api/schedule_rules.rs:756（require_schedule_writer）; crates/star-api-rest/src/group_api/schedule_rules.rs:667（authorize_run_principal）; 触发时复验的执行器未找到 |
| FR-04-53 | 同一规则版本与 UTC 时隙只产生一个 Occurrence | P0 | ✅ | db/migrations/2026-10-02-automation-schedule-occurrence.sql:174 |
| FR-04-54 | cron 与时区物化为 UTC 时隙窗口 | P0 | 🟡 | crates/domain-automation/src/schedule.rs:1034; crates/domain-automation/src/schedule.rs:1130（纯函数；生产调用方 ❓） |
| FR-04-55 | 准入结果只能为 Accepted（附非执行态 TaskExecutionRun）或 Rejected（附稳定拒绝码） | P0 | 🟡 | crates/domain-automation/src/schedule.rs:641（拒绝码枚举）; crates/run-owner-runtime/src/schedule_admission.rs:1（"No executor is enabled."） |
| FR-04-56 | TaskExecutionRun 追加式事实表，不可变触发器，occurrence 唯一索引 | P0 | ✅ | db/migrations/2026-09-30-worktree-task-execution-run.sql:89; db/migrations/2026-09-30-worktree-task-execution-run.sql:144; db/migrations/2026-09-30-worktree-task-execution-run.sql:287 |
| FR-04-57 | executor 只能在容量、绑定、授权与 Runtime 复验通过后启动 | P0 | ⬜ | crates/run-owner-runtime/src/schedule_admission.rs:1; crates/infrastructure/src/native_demand_consumer.rs:92（均声明不启动 executor） |
| FR-04-58 | 定时规则的 execution_mode、Run now、webhook 触发、HMAC 验证与 payload 去重 | P0 | ⬜ | crates/star-api-rest/src、frontend/src、scripts、db 中 `execution_mode`、`Run now`、`payload_hash`、`hmac` 均无命中 |
| FR-04-59 | run_only 模式在 runtime 离线时以 skipped 结束并写入离线原因 | P0 | ⬜ | crates/domain-automation/src/schedule.rs:641（拒绝码枚举中无 runtime 离线码） |
| FR-04-60 | Session 毒性分类：输出、错误、Codex 专属原因 | P0 | ✅ | crates/star-task/src/lib.rs:216; crates/star-task/src/lib.rs:251; crates/star-task/src/lib.rs:290; 分类测试 crates/star-task/src/lib.rs:796-862 |
| FR-04-61 | 标记 session 毒性、以 fresh session 再派发、写入审计 | P0 | ⬜ | crates/star-task/src/lib.rs:622（mark_session_poisoned）无调用方；无 session_poison_audit DDL |
| FR-04-62 | stale dispatch 与 404 类观测标记 | P0 | 🟡 | crates/star-task/src/lib.rs:629（mark_stale_dispatch）; crates/star-task/src/lib.rs:636（mark_not_found）；无生产调用方 |
| FR-04-63 | WbsTaskRow 投影为 SharedTask，状态从 7 态映射到 5 态 | P1 | 🟡 | crates/star-task/src/lib.rs:545; crates/star-task/src/lib.rs:654 |
| FR-04-64 | 看板、时间线、列表三视图的字段映射与转换界面 | P2 | ⬜ | frontend/src 中无对应路由 |
| FR-04-65 | 定时规则页面展示规则列表与统计 | P1 | 🟡 | frontend/src/app/automation/page.tsx:27; frontend/src/app/automation/page.tsx:29; frontend/src/app/automation/page.tsx:55（数据来自 store；frontend/src/lib/store.ts:450 初始为空数组，seed 数据在 frontend/src/lib/seed.ts:521） |
| FR-04-66 | 定时规则页面的创建、修订、启停与 Run now | P1 | ⬜ | frontend/src 中无 `schedule-rules` 调用方；页面只读（frontend/src/app/automation/page.tsx:27-108） |
| FR-04-67 | TMO 合并（M-N1）：a+b 生成 merged_task，源卡置为 superseded | P0 | 🟡 | scripts/automation/task_ops/nodes/merge_node.py:167; scripts/automation/api/routes_tmo.py:98（POST /merge）; 状态仅在进程内 |
| FR-04-68 | TMO 拆分（M-N2）：a 拆为 a1 与 a2，快照后置为 superseded | P0 | 🟡 | scripts/automation/task_ops/nodes/split_node.py:229; scripts/automation/api/routes_tmo.py:240（POST /split） |
| FR-04-69 | 依赖 DAG（M-N3）：增删边，提交前环检测 | P0 | 🟡 | scripts/automation/api/routes_tmo.py:337（POST /dependencies）; scripts/automation/api/routes_tmo.py:435（/dependencies/validate）; scripts/automation/api/routes_tmo.py:459（POST /reorder）; 图为模块级变量 |
| FR-04-70 | 批量操作（M-N4）：多卡并发执行，失败率超过 20% 整批回滚 | P0 | 🟡 | scripts/automation/api/routes_tmo.py:553（POST /bulk）; scripts/automation/task_ops/nodes/bulk_node.py:94（默认 card_action 为 mock，❓ 逐行核对） |
| FR-04-71 | 跨任务汇总（M-N5）经 HTTP 暴露 | P1 | ⬜ | scripts/automation/task_ops/nodes/summarize_node.py:201（节点存在）；routes_tmo.py 装饰器中无 summarize 路由 |
| FR-04-72 | 子代理类型重新分配（M-N6）经 HTTP 暴露 | P1 | ⬜ | scripts/automation/task_ops/nodes/reassign_node.py:174；routes_tmo.py 装饰器中无 reassign 路由 |
| FR-04-73 | 元数据编辑与 SQLite 持久化（M-N7），写入要求 tenant_id 与 workspace_id | P1 | 🟡 | scripts/automation/api/routes_tmo.py:688（POST /metadata）; scripts/automation/api/routes_tmo.py:743; scripts/automation/api/routes_tmo.py:624（SQLite 路径） |
| FR-04-74 | 合并与拆分的原子性、失败回滚与拆分可逆 | P0 | ⬜ | scripts/automation/task_ops/nodes/merge_node.py:167（顺序步骤）；rollback 仅见于批量队列 |
| FR-04-75 | L0 唯一协调者 TaskOperationsManager，进程内单例 | P0 | 🟡 | scripts/automation/task_ops/manager.py:177（类定义）; 每请求新建实例 ❓（逐行核对 scripts/automation/api/routes_tmo.py 中构造处） |
| FR-04-76 | 以 LangGraph StateGraph 编排 TMO 节点，由 LangGraph 承载 checkpoint 与 interrupt | P0 | ⬜ | scripts/automation/task_ops/manager.py:177；scripts/automation、tests、tools 中无 `StateGraph` 调用 |
| FR-04-77 | 底端聊天栏发令路由到 TMO 操作 | P0 | ⬜ | frontend/src/components/chat/ChatPanel.tsx:265（仅 POST `/v1/chat/send`） |
| FR-04-78 | 任务卡上的 TMO 操作入口（合并、拆分、依赖、批量） | P1 | ⬜ | frontend/src 中无 `/api/tmo/` 的前端调用 |
| FR-04-79 | 任务卡创建经 TMO 直连（M-N8 create，ADR-0049 语义） | P1 | 🟡 | frontend/src/lib/store.ts:787（createWorkItem）; frontend/src/lib/store.ts:800（dispatchTmoCreate）; frontend/src 中无 createWorkItem 调用方；scripts/automation/api/routes_tmo.py:872（POST /create） |
| FR-04-80 | 工作项与 Agent 的 worktree 自动创建 | P1 | 🟡 | scripts/automation/task_ops/nodes/create_node.py:50（git worktree 为 mock 子进程，❓ 逐行核对 :164-180） |
| FR-04-81 | 父卡派生绑定子卡（spawn_subtask，7 步原子化），父卡状态不变 | P0* | 🟡 | scripts/automation/task_ops/spawn_subtask/spawn_subtask_node.py:101; scripts/automation/task_ops/spawn_subtask/spawn_subtask_node.py:181（不 supersede）; 唯一调用方为 CLI 子进程入口 |
| FR-04-82 | 父卡状态互斥：仅 running 或 paused 可派生 | P0* | 🟡 | scripts/automation/task_ops/spawn_subtask/spawn_validator.py:31; scripts/automation/task_ops/spawn_subtask/spawn_validator.py:37 |
| FR-04-83 | 绑定字段 exclusive_owner_task_id、bound_at、bound_by、bound_via 写入子卡 | P0* | 🟡 | scripts/automation/task_ops/spawn_subtask/child_factory.py（字段约定，行号 ❓）; 状态存于进程内 compat.py（行号 ❓） |
| FR-04-84 | 1:1 独占守门：exclusive 子卡禁止 reassign、merge、split | P0* | 🟡 | scripts/automation/task_ops/spawn_subtask/exclusive_guard.py:33; scripts/automation/task_ops/spawn_subtask/exclusive_guard.py:47; scripts/automation/task_ops/spawn_subtask/exclusive_guard.py:56；merge、split、reassign 节点未调用（逐行 ❓） |
| FR-04-85 | 父子生命周期联动（cancel、pause、resume、fail），延迟不超过 1 秒 | P0* | 🟡 | scripts/automation/task_ops/spawn_subtask/lifecycle_linkage.py:46; scripts/automation/task_ops/spawn_subtask/lifecycle_linkage.py:106（无生产调用方） |
| FR-04-86 | 子卡配额（每父卡 2 个）与子卡 token 预算（默认 100K） | P0* | 🟡 | scripts/automation/task_ops/spawn_subtask/quota_registry.py（默认值，行号 ❓）; token_budget.py 无生产调用 |
| FR-04-87 | 任务卡右键 Spawn 与 modal 入口 | P1* | ⬜ | frontend/src/app/tasks/components/SpawnSubtaskModal.tsx（frontend/src 中无 import，仅命中自身）；右键菜单代码未找到 |
| FR-04-88 | spawn 的 HTTP 路由 POST /api/tmo/spawn_subtask | P0* | ⬜ | scripts/automation/api/routes_tmo.py 装饰器中无 spawn 路由；frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts:24 转发到不存在的上游 |
| FR-04-89 | 子卡三张 PostgreSQL 表（sub_task_binding T、sub_task_runtime W、task_quota_config M）的持久化 | P0* | ⬜ | 三张表 DDL 位置与 runner 引用 ❓（需 `git grep -n sub_task_binding 68ac4b8f` 确认）；crate 中无对应 adapter |
| FR-04-90 | Canvas 详情页的「Agent 画布」「关系图」标签与 `?tab=` 深链 | P0 | ✅ | frontend/src/app/canvas/[id]/page.tsx:84; frontend/src/app/canvas/[id]/page.tsx:164 |
| FR-04-91 | 默认选择最近启动的 active Agent，`?agent=` 覆盖并写回 URL | P0 | ✅ | frontend/src/lib/agent-view/selectors.ts:21（ACTIVE_STATUSES）; frontend/src/lib/agent-view/selectors.ts:46（pickDefaultAgent） |
| FR-04-92 | 派生自由布局（agent 居中、worktree 与 work item 环绕）与 fit-to-content 视口 | P0 | ✅ | frontend/src/lib/agent-view/layout.ts:62; frontend/src/lib/agent-view/layout.ts:202 |
| FR-04-93 | Agent、Worktree、WorkItem 节点渲染与 bezier 连线 | P0 | 🟡 | frontend/src/components/agent-view/AgentCanvasView.tsx（渲染函数，行号 ❓）；Agent 节点只显示 kind、id、current_step、status，无 token、cost、role 字段 |
| FR-04-94 | 键盘快捷键：V 选择、H 平移、1 复位，缩放与平移 | P0 | ✅ | frontend/src/components/agent-view/AgentCanvasView.tsx:153; frontend/src/components/agent-view/AgentCanvasView.tsx:154; frontend/src/components/agent-view/AgentCanvasView.tsx:159 |
| FR-04-95 | 用户注释（sticky、text、shape、path、connector）与撤销重做，历史上限 50 | P0 | ✅ | frontend/src/lib/agent-view/annotationHistory.ts:42（MAX_HISTORY = 50）; frontend/src/lib/agent-view/annotationHistory.ts:72 |
| FR-04-96 | 注释按 agent 维度存入 localStorage，键前缀 `star-agent-view-annotations:` | P0 | ✅ | frontend/src/lib/agent-view/annotationApi.ts:14; frontend/src/lib/agent-view/annotationApi.ts:29; frontend/src/lib/agent-view/annotationApi.ts:54 |
| FR-04-97 | 框选、Shift 加选与批量删除 | P0 | ✅ | frontend/src/components/agent-view/AgentCanvasView.tsx:97; frontend/src/components/agent-view/AgentCanvasView.tsx:98; frontend/src/components/agent-view/AgentCanvasView.tsx:335 |
| FR-04-98 | 派生视图只读：节点不可拖动，不写入 store | P0 | ❓ | 只读订阅与 mouseDown 选中语义（frontend/src/components/agent-view/AgentViewPage.tsx、frontend/src/components/agent-view/AgentCanvasView.tsx，行号 ❓） |
| FR-04-99 | 关系图渲染 10 类关系边（颜色、权重决定线宽、归档虚线）与节点详情 | P0 | 🟡 | frontend/src/app/(app)/agent-relationships/view/RelationshipView.tsx:60；仅经 `/canvas/[id]?tab=relation` 与 Agent 画布的关系模式挂载 |
| FR-04-100 | 关系图 WebSocket 状态（connecting、connected、disconnected、mock）与 mock 回退 | P1 | 🟡 | frontend/src/lib/arg/ws.ts:185; frontend/src/lib/arg/ws.ts:186; frontend/src/lib/arg/ws.ts:198; frontend/src/lib/arg/ws.ts:204（重连超过 3 次进入 mock 事件流） |
| FR-04-101 | 拖拽建边与关系编辑器 | P0 | ⬜ | frontend/src/app/(app)/agent-relationships/editor/RelationshipEditor.tsx:66（组件无 importer） |
| FR-04-102 | 10 类关系类型定义与类型选择器 | P0 | 🟡 | crates/arg/src/models/edge.rs:26（RelationshipType 枚举）; 选择器仅被无 importer 的编辑器引用 |
| FR-04-103 | 5 个团队模板一键实例化 | P1 | ⬜ | frontend/src/app/(app)/agent-relationships/templates/TemplateGallery.tsx:44（无 importer）；crates/api/src/arg/controller.rs:347（路由未挂载） |
| FR-04-104 | 成就墙（20 项，3 维度）与成就解锁 | P1 | 🟡 | frontend/src/app/(app)/agent-relationships/achievements/AchievementWall.tsx:42；crates/api/src/arg/controller.rs:429（评估返回空集） |
| FR-04-105 | 成就解锁 SSE 推送 | P2 | ⬜ | crates/api/src/arg/controller.rs:429（评估返回空集）；成就事件无生产端 |
| FR-04-106 | ARG 路由挂载到应用 router | P0 | ⬜ | crates/api/src/arg/mod.rs（build_router 无调用方，crates 内无命中）; crates/api/src/lib.rs:37（pub mod arg） |
| FR-04-107 | ARG 关系 CRUD REST 契约（agents、edges、graph、templates、achievements） | P0 | 🟡 | crates/api/src/arg/controller.rs:69; crates/api/src/arg/controller.rs:71; crates/api/src/arg/controller.rs:76（路由注册，未挂载） |
| FR-04-108 | Memgraph 写入与读取（Bolt 连接，1 事务加 audit 双写） | P0 | ⬜ | crates/arg/src/client/memgraph.rs:35（BoltConnectionPool 空 stub）; crates/arg/src/client/memgraph.rs:167（execute_write 返回 ARGError::Other） |
| FR-04-109 | 关系图查询 GET /api/arg/graph 返回真实图 | P0 | ⬜ | crates/api/src/arg/controller.rs:325; crates/api/src/arg/controller.rs:337（G-1 stub，固定空图） |
| FR-04-110 | 关系边写入经 v2 sink，读取经 v2 sink 并回退 V1 | P0 | 🟡 | crates/arg/src/ops/edge_ops.rs:54; crates/arg/src/ops/edge_ops.rs:112-117（写路径）; crates/arg/src/ops/edge_ops.rs:142-159（读路径，V1 为 stub） |
| FR-04-111 | 4 维协作影响：dispatch 路由、上下文注入、信任度、产出评估 | P0 | 🟡 | crates/arg-effect/src/dispatch_router.rs:6（读路径为 stub）; crates/arg-effect/src/context_injector.rs:72（ContextProvider）; crates/arg-effect/src/context_injector.rs:84（内存 mock）; crates/arg-effect/src/output_evaluator.rs:39；无运行时依赖者 |
| FR-04-112 | ARG 同步桥：Memgraph 事件与 LangGraph 状态更新（PyO3 绑定） | P1 | ⬜ | crates/arg-bridge/src/langgraph_updater.rs:18（PyO3 绑定未实现）; crates/arg-bridge/src/langgraph_updater.rs:135（进程内 update_state） |
| FR-04-113 | A12 多人协作的 BFF 接口（元素、评论、光标、Follow、权限、audit） | P0 | ❓ | bff/src/collaboration/controller.rs（路由存在，handler 返回占位；行号 ❓） |
| FR-04-114 | Agent 域 REST（handoff、topology、parent、pipeline、state、worktree、work-items、start、stop） | P0 | ⬜ | crates/api/src/agent/controller.rs:67（agent_routes）; crates/api/src/agent/controller.rs:124（four_guard_and_placeholder 占位） |
| FR-04-115 | `/agents` 页面展示真实运行状态 | P1 | 🟡 | frontend/src/app/(app)/agents/page.tsx:81; crates/star-api-rest/src/routes/agents.rs:83 |
| FR-04-116 | `/agents` 手动 SYNC 与 VERIFY（健康检查） | P1 | ✅ | frontend/src/app/(app)/agents/page.tsx:147（runSync）; frontend/src/lib/agents/agentsApi.ts:171（pingRuntimeHealth） |
| FR-04-117 | `/agents` 调度模式拨盘与派发接口联动 | P1 | ⬜ | frontend/src/app/(app)/agents/page.tsx:103（dispatchMode 仅为本地 state） |
| FR-04-118 | `/agent-view` 独立路由 | P2 | 🗑 | frontend/src/app/(app)/agent-view 目录已删除，移除提交 7ac1465f（功能并入 canvas 关系图） |

## 4. 设计

### 4.1 概念模型

- Agent 运行时: `AgentIdentity`（identity.rs:16）、`AgentState`（agent_state.rs:48）、`LifecycleState`（lifecycle.rs）、引用组件（components.rs）、`Task`（task.rs:31）；调度器、模式管理器、反压、限流、重试、事件总线与生命周期管理器并列于 crates/star-agent-runtime/src。
- L0 派发（star-dispatcher、star-taskqueue）与 Python 门面（scripts/automation/agent_runtime）是两套并存实现，概念对应但未互相引用。Rust 运行时与 Python 门面之间没有共享契约。
- 任务卡: WorkItem 的 canonical owner 为 tenant、Project 与 Lane；Worktree 为绑定的执行焦点（crates/domain-work-item/src/run_task_card.rs:183）。review_state 独立于生命周期状态。
- TaskExecutionRun 是一次尝试的事实，由 Run owner 在事务内创建，初始为非执行态。
- Schedule Rule 是版本化 SCD2 记录，固定 run-as 身份、时区、重叠与暂停策略及目标快照（crates/domain-automation/src/schedule.rs）。Occurrence 为规则版本与 UTC 时隙的组合。
- TMO: 七个节点 M-N1..M-N7 为独立 async 函数，节点之间没有图边，路由为 manager 中的分支（scripts/automation/task_ops/manager.py:177）。
- 子卡绑定: 父子之间的 1:1 独占绑定与普通层级子任务是两件事。普通层级子任务（frontend/src/lib/store.ts 的 addSubTask）不计入绑定。
- Agent 画布: 派生视图，不入 store，由 Agent、Worktree、WorkItem 计算；注释为本地状态。
- ARG 图: Agent 节点与 10 类关系边（crates/arg/src/models/edge.rs:26），模板与成就为模型定义。

### 4.2 数据模型

| 逻辑数据集 | W/T/M 分类 | 证据 | 状态 |
|---|---|---|---|
| `multica.task_lifecycle_current` | Work（短 TTL，可重建） | 写入 crates/infrastructure/src/run_task_card_pg.rs:538 | ✅ |
| `multica.task_lifecycle_audit` | Transaction（append-only） | 写入位置 ❓（需逐行核对 crates/infrastructure/src/run_task_card_pg.rs 审计段） | ❓ |
| `multica.task_metadata` | Master（SCD2） | DDL 位置 ❓（db/migrations/2026-09-29-worktree-group-phase-2c.sql） | ❓ |
| `automation.schedule_rule_revision` | Master（SCD2） | 修订入口 crates/star-api-rest/src/group_api/schedule_rules.rs:492 | 🟡 |
| `automation.occurrence` | Transaction（append-only） | db/migrations/2026-10-02-automation-schedule-occurrence.sql:174 | ✅ |
| `multica.task_execution_run` | Transaction（追加式尝试事实） | db/migrations/2026-09-30-worktree-task-execution-run.sql:89；不可变触发器 :287-298 | ✅ |
| `multica.task_execution_run_event` | Transaction | db/migrations/2026-09-30-worktree-task-execution-run.sql:148 | ✅ |
| `multica.task_execution_run_idempotency` | 分类 ❓ | db/migrations/2026-09-30-worktree-task-execution-run.sql:268 | 🟡 |
| `session_poison_audit`、`multica.task_session_health` | — | 全仓无 DDL 或代码命中 | ⬜ |
| Python `task_queue`、`dead_letter_queue` | 分类未标注（表注释标 W 类） | scripts/automation/agent_runtime/task_queue.py:60-62 | ✅ |
| Rust 任务队列 SQLite 表 | 分类未标注 | crates/star-taskqueue/src/sqlite_backend.rs:66（dequeue_pending） | 🟡 |
| TMO 元数据 SQLite（task_metadata 对应） | Master | scripts/automation/api/routes_tmo.py:624 | 🟡 |
| TMO 子卡三表（PostgreSQL） | T、W、M 三类见 FR-04-89 | 见 FR-04-89 | ⬜ |
| ARG Agent 与 Edge（Memgraph） | 设计为 Master（SCD2） | crates/arg/src/client/memgraph.rs:35（空 stub） | ⬜ |
| 注释数据 | 客户端 localStorage | frontend/src/lib/agent-view/annotationApi.ts:14 | ✅ |

W/T/M 分类在 Rust 运行时与 Python 运行时的表中均未显式标注；分类标注留待 DDL 评审。

### 4.3 接口

REST（`crates/star-api-rest` 与 `crates/api`）:

| 方法与路径 | 处理位置 | 挂载状态 | 现状 |
|---|---|---|---|
| GET `/api/v1/agents` | crates/star-api-rest/src/routes/agents.rs:83 | 已挂载（crates/star-api-rest/src/lib.rs:174） | 🟡 内存样例 |
| GET、POST `/api/v1/memory`，GET `/agent/{agent_id}`，DELETE `/record/{record_id}` | crates/star-api-rest/src/routes/memory.rs:97-100；legacy/production router assembly 已移除此挂载（2026-12-03 fail-closed 修订） | 未挂载于 build_router、supplemental、production 与 OAuth router | 🟡 legacy handler 仍在源码并由直接 state router 测试；MemoryApiState 使用 Mutex/OnceLock，create_record 将 tenant_id 设为 Uuid::nil()；没有 owner ACL、持久化或新 scope contract。生产路由回归测试因 group_api/worktrees.rs 未解析 StatusCode 而 NOT_RUN。 |
| GET `/api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/runs` | crates/star-api-rest/src/group_api/task_runs.rs:201 | 已注册 | ✅ |
| GET `/api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/runs/{run_id}` | crates/star-api-rest/src/group_api/task_runs.rs:206 | 已注册 | ✅ |
| POST `/api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/lifecycle` | crates/star-api-rest/src/group_api/work_items.rs:335，处理器 :673 | 已注册 | ✅ |
| POST `/api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/review` | crates/star-api-rest/src/group_api/work_items.rs:339，处理器 :1177 | 已注册 | ✅ |
| POST `/api/v1/engineering-runs/{run_id}/work-items/{work_item_id}/lifecycle` 与 `/review` | crates/star-api-rest/src/group_api/work_items.rs:323; :327 | 已注册 | 🟡 |
| GET、POST `/api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules` | crates/star-api-rest/src/group_api/schedule_rules.rs:338 | 已注册 | ✅ |
| GET、PUT `/api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules/{rule_id}` | crates/star-api-rest/src/group_api/schedule_rules.rs:343 | 已注册 | ✅ |
| `/api/autopilot/*`、`/api/session-poison/*`、webhook 触发端点 | 无 | 无路由 | ⬜ |
| POST `/api/arg/agents`、`/api/arg/edges`、GET `/api/arg/graph`、`/api/arg/templates/instantiate`、`/api/arg/achievements`、`/api/arg/achievements/me`、`/api/arg/achievements/evaluate`、WS `/ws/arg/events` | crates/api/src/arg/controller.rs:69-84 | 未挂载（crates/api/src/arg/mod.rs 无调用方） | ⬜ |
| `/api/v1/agents/{id}/handoff`、`/topology`、`/parent`、`/pipeline`、`/state`、`/worktree`、`/work-items`、`/start`、`/stop` | crates/api/src/agent/controller.rs:69-85（占位） | 未挂载 | ⬜ |
| POST `/api/tmo/merge`、`/split`、`/dependencies`、`/reorder`、`/bulk`、`/metadata`、`/create` 等 | scripts/automation/api/routes_tmo.py:98-872 | 经 console_server 挂载（scripts/automation/console_server.py:199-227） | 🟡 |
| POST `/api/tmo/summarize`、`/reassign`、`/spawn_subtask` | 无 | 无路由 | ⬜ |

Rust 公开接口: `AgentState::transition`（agent_state.rs:130）、`LifecycleManager`（lifecycle.rs:138）、`RuntimeModeManager::decide`（runtime_mode.rs:139）、`Scheduler::enqueue_ready` 与 `schedule`（scheduler.rs:111、181）、`Backpressure::await_slot`（backpressure.rs:123）、`RetryPolicy`（retry.rs:38）、`Dispatcher::dispatch`（star-dispatcher/src/lib.rs:223）、`TaskQueue`（star-taskqueue/src/lib.rs:122）、`CheckpointStore`（star-dispatcher/src/lib.rs:901）。

Python 门面: `AgentRuntime`（scripts/automation/agent_runtime/runtime.py:51）及其方法 `create_agent`（:86）、`send_event`（:124）、`cancel_agent`（:139）、`dispatch`（:149）、`tick`（:188）、`get_runtime_metrics`（:201）。

### 4.4 状态机与关键流程

Agent 状态机（12 状态）: Idle→Ready→Scheduled→Planning→{WaitingLlm | WaitingTool | WaitingEvent}→Processing→Completed→Idle；Failed→Ready（重试）；Suspended→Scheduled（恢复）；非终态→Cancelled（终态）。证据 crates/star-agent-runtime/src/agent_state.rs:130。

Lifecycle: Hot→Warm（空闲超过 hot 超时）、Warm→Cold（超过 warm 超时）、Cold→Warm（restore）。InMemoryLifecycleManager 的合法集合不含 Hot→Cold（crates/star-agent-runtime/src/lifecycle.rs:195）。

Runtime 模式: Lightweight 在计数达到 12 时开始计时，持续 30 秒切入 ECS；ECS 在计数降至阈值以下持续 300 秒切回 Lightweight；迟滞区保持当前模式（crates/star-agent-runtime/src/runtime_mode.rs:139）。

派发流程（Python）: 限流 acquire → 反压 await_slot → 入队 → 出队调度 → 未调度者 requeue → 子进程执行（scripts/automation/agent_runtime/runtime.py:149）。派发流程（Rust）: Pending→Dispatched→Running→执行器→Completed/Aborted/Failed（star-dispatcher/src/lib.rs:223）；执行器无超时包装，dispatch 不调用配额检查（FR-04-26）。

失败与死信（Rust）: `mark_failed(retry)` 递增重试计数，未达上限回到 Pending，否则进入 Dead（crates/star-agent-runtime/src/task.rs:86）。Dead 任务没有写入任何死信表（FR-04-16）。

任务卡生命周期（live）:

- Pending→Claimed（claim，写入 30 秒租约）；Claimed→InProgress（同一 actor 且租约未过期）；Claimed→Pending（租约过期，仅在后续命令到达时惰性触发）；InProgress→Completed（review_state 非 pending_review）；InProgress→Failed；Failed→Pending（重试）；Pending、Claimed、InProgress→Cancelled。证据 crates/domain-work-item/src/run_task_card.rs:212；crates/infrastructure/src/run_task_card_pg.rs:538。

评审（review_state 独立）:

| 当前 review_state | 命令 | 前置条件 | 结果 |
|---|---|---|---|
| none、rejected | submit | in_progress；actor 为 claimer；租约未过期 | pending_review |
| pending_review | accept | actor 不是 claimer | completed，accepted |
| pending_review | reject | actor 不是 claimer；reason 非空 | failed，rejected |

pending_review 状态下的 Completed 转换被拒绝，错误码 review_required（crates/infrastructure/src/run_task_card_pg.rs:516）。提交的写入位于 crates/infrastructure/src/run_task_card_pg.rs:627。评审前提的 commit、output、artifact 三项证据在 live 路径中不校验（FR-04-45）。

定时规则准入:

1. 规则 revision 通过 REST 创建或修订；写入前检查 schedule writer 角色（crates/star-api-rest/src/group_api/schedule_rules.rs:756）并经 authorize_run_principal 复验 run-as（:667）。
2. 物化函数 materialize_schedule_window 为纯函数，生产调用方未确认（FR-04-54）。
3. Run owner 在独立事务中重授权目标，提交 ScheduleRunAdmissionResultV1，结果只能是 Accepted（附非执行态 TaskExecutionRun）或 Rejected（附拒绝码，crates/domain-automation/src/schedule.rs:641）。
4. 拒绝码为 RunAsUnauthorized、TargetUnavailable、QuotaExceeded、PolicyRejected、BindingUnavailable、OccurrenceExpired、OccurrenceCancelled。
5. 准入成功后不启动 executor（crates/run-owner-runtime/src/schedule_admission.rs:1）。

TMO 合并（merge，M-N1）: 验证、暂存状态、派发 SA-10、将源卡置为 superseded 并记录 superseded_by、发出 UI 事件（scripts/automation/task_ops/nodes/merge_node.py:167）。流程为顺序步骤，没有补偿（FR-04-74）。

spawn_subtask 七步（scripts/automation/task_ops/spawn_subtask/spawn_subtask_node.py:101）: 校验父卡状态（spawn_validator.py:31）、校验 SA 类型、查询配额、生成子卡 ID、检查父卡非 exclusive、ChildSubAgentFactory.create 写入绑定字段、SubAgentRegistry.spawn、挂边与审计追加。失败的五类异常被捕获并审计。

ARG 注释与画布派生: 默认选择 active Agent（FR-04-91）；派生布局（FR-04-92）；撤销重做历史上限 50（annotationHistory.ts:42）。

### 4.5 权限与安全

- 身份: 运行历史与规则接口以 AuthenticatedUser 入口（crates/star-api-rest/src/group_api/task_runs.rs:211；crates/star-api-rest/src/group_api/schedule_rules.rs:350）。
- 授权范围: Run 查询以 Worktree 与 WorkItem 路径为范围；Schedule 写入使用 authorize_run（crates/star-api-rest/src/group_api/schedule_rules.rs:363）；Task Card 写入使用 authorize_run_task_scope（crates/infrastructure/src/run_task_card_pg.rs，行号 ❓）。
- 响应缓存: 授权查询响应使用 `no-store`（crates/star-api-rest/src/group_api/task_runs.rs:661）。
- run-as 固定: 规则创建时固化 run_as_actor_id（crates/domain-automation/src/schedule.rs，字段行号 ❓）；撤权拒绝码 RunAsUnauthorized（crates/domain-automation/src/schedule.rs:641）；触发时复验的执行器未找到（FR-04-52）。
- 租户隔离: 运行时内核只在调度、限流与份额键上区分 TenantId，无 RLS 或 ACL 校验（FR-04-38）。
- 工具与 MCP 权限: 派发与执行未做工具或 MCP 权限校验；ToolPolicyRef 与 McpPolicyRef 仅为 ID（crates/star-agent-runtime/src/components.rs）。
- Python 子进程: 直接运行调用方提供的命令列表（scripts/automation/agent_runtime/process_pool.py:68）；命令白名单、工作目录约束与超时未确认。
- Webhook 与 HMAC: 未实现（FR-04-58）。
- ARG: 后端守门结构 ARGPermission 存在（crates/api/src/arg/mod.rs，行号 ❓），handler 是否逐一调用未核对；路由未挂载。前端 ARG 请求附带 X-Tenant-Id。
- 注释数据仅在浏览器 localStorage，无服务端鉴权（annotationApi.ts:14）。
- TMO 接口: console_server 中无认证中间件，CORS 仅允许 localhost:3000 与 localhost:3100（scripts/automation/console_server.py）；子卡 bound_by 仅做字符串形态校验。
- 守门 #5: 运行时与 TMO 中未找到 secret 字段；Bolt 凭据不输出（crates/arg/src/client/memgraph.rs，行号 ❓）。

### 4.6 依赖关系

- Runtime Registry（SRS-MULTICA-RUNTIME）: run_only 准入所需的 runtime 在线事实；基线只有 legacy 脚本，非 legacy 模块未找到。
- Run owner（crates/run-owner-runtime）: Schedule 准入与容量需求的事务事实。
- Infrastructure readiness（crates/domain-infrastructure）: Host 与集群容量预留，TaskExecutionRun 的 readiness 等待（crates/domain-infrastructure/src/lib.rs:485）。
- Worktree 授权与 CLI Session（crates/star-api-rest/src/group_api/cli_sessions.rs:1659）。
- shared-task crate（crates/shared-task/src/lib.rs）。
- crates/star-agent-runtime 无 Cargo 依赖于 star-dispatcher、star-taskqueue、star-eventbus；star-api-rest 依赖 star-memory 与 agent-domain。
- crates/arg-effect 依赖 crates/arg-bridge；arg-bridge 与 arg-effect 无生产调用方（crates/api/src、frontend/src、bff/src 中无引用）。
- bff 对 ARG crate 只有注释与锁文件引用（bff/src 无引用）。
- 前端依赖: `/agents` 依赖 `listAgents`（frontend/src/lib/agents/agentsApi.ts:144）；Worktree 任务面板依赖 frontend/src/lib/group/worktreeGroupApi.ts；ARG 客户端依赖 `/api/arg/*`，Next 代理仅覆盖 edges（frontend/src/app/api/arg/edges/route.ts）。
- W/T/M 分类（守门 #13）、Python 子进程约束（守门 #24）与环境变量安全（守门 #5）为约束依赖，列于 AGENTS.md。

### 4.7 页面设计

本文件所列页面的原型对照未逐项核对，各页面的原型对照行标注为"不适用"，原型差异统一记入 §6。

### 4.7.1 /agents

- 文件: frontend/src/app/(app)/agents/page.tsx（555 行）。
- 布局: 由 (app) 路由组布局提供 AppShell，顶栏、主区与右侧聊天栏由 AppShell 渲染（frontend/src/app/(app)/layout.tsx，行号 ❓）。本页不渲染侧栏。
- 组件树: `AgentsPage`（frontend/src/app/(app)/agents/page.tsx:81）→ 状态提示 StatusNotice（frontend/src/app/(app)/agents/page.tsx:269）→ 统计卡与表格 → 数据说明 `agents-data-note`（frontend/src/app/(app)/agents/page.tsx:259）→ Argo CLI 不可用提示 `agents-argo-unavailable`（frontend/src/app/(app)/agents/page.tsx:213）→ 动作区（SYNC、VERIFY，frontend/src/app/(app)/agents/page.tsx:519-533）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | phase 为 ready 且有行 | 统计卡与花名册 | 🟡 数据为服务端样例（FR-04-39） |
| 加载 | phase 为 loading（frontend/src/app/(app)/agents/page.tsx:185） | StatusNotice loading | ✅ |
| 空 | phase ready 且行数为零 | StatusNotice empty | ❓（逐行核对 frontend/src/app/(app)/agents/page.tsx:196-197） |
| 错误 | phase 为 error（frontend/src/app/(app)/agents/page.tsx:187） | 按错误归类；重试按钮 `agents-retry`（frontend/src/app/(app)/agents/page.tsx:273） | ✅ |
| 未授权 | 请求返回 401 或 403 | StatusNotice unauthorized | ❓（依赖后端返回码） |
| 未接入 | Argo CLI 列表请求失败 | `agents-argo-unavailable` 显示 disconnected（frontend/src/app/(app)/agents/page.tsx:213） | ✅ |
| 禁用 | actionsReachable 为假（frontend/src/app/(app)/agents/page.tsx:200） | SYNC、VERIFY 按钮 disabled（frontend/src/app/(app)/agents/page.tsx:519、528） | ✅ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 重试加载 | 错误态 | 重新调用 loadAgents | GET `/api/v1/agents`（agentsApi.ts:144） | ✅ |
| SYNC | phase 为 ready 且非忙碌 | 重新拉取并显示计数（frontend/src/app/(app)/agents/page.tsx:147） | 同上 | ✅（数据仍为样例） |
| VERIFY | 同上 | 健康检查（agentsApi.ts:171） | GET `/api/v1/health` | ✅ |
| 切换 AutoSagaGuard、IdempotentLock、CEL 调色板 | 任意 | 仅前端本地状态 | 无 | 🟡 与后端行为无关联 |
| 调度模式拨盘 | 任意 | 仅本地 state（frontend/src/app/(app)/agents/page.tsx:103） | 无 | ⬜ 未调用派发接口（FR-04-117） |

数据: listAgents 返回 `{ total, agents, note }`（agentsApi.ts:38）；服务端 note 固定为"内存样例, 宿主运行时接入后替换 (无 DB)"（crates/star-api-rest/src/routes/agents.rs:90）。

原型对照: 原型对照: 不适用（本页未引用对应原型文件）。

与文档设计的差距:
- 展示真实运行状态的要求（FR-04-39）未满足，页面"正常"状态展示的是三条样例 Agent（crates/star-api-rest/src/routes/agents.rs:29）。
- 派发与生命周期操作没有对应的前端入口或 REST 端点（FR-04-33 的派发路径未暴露为 HTTP，FR-04-117）。
- SRS §8 描述的 ModelRef、TokenBudget、Priority、LifecycleState 未展示。

### 4.7.2 /automation

- 文件: frontend/src/app/automation/page.tsx（108 行）。
- 布局: 位于 `frontend/src/app/automation/`，不在 `(app)` 路由组下，不经过 (app) 布局的 AppShell。侧栏由根布局的 `<Sidebar />` 提供（frontend/src/app/layout.tsx，行号 ❓）；顶栏与右侧栏在该路由下是否提供未确认（❓）。
- 组件树: `AutomationPage`（frontend/src/app/automation/page.tsx:27）→ PageHeader → 四个 Stat（frontend/src/app/automation/page.tsx:44-47：Rules、Enabled、Disabled、Fired (24h)）→ SectionTitle（frontend/src/app/automation/page.tsx:50）→ 规则卡片列表（frontend/src/app/automation/page.tsx:55，禁用时 `opacity-60`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有规则 | 统计与卡片 | 🟡 数据来自 seed |
| 加载 | 数据请求中 | 无加载分支 | ⬜ |
| 空 | 规则数组为空 | 统计为 0，列表为空，无空态文案 | ⬜ |
| 错误 | 请求失败 | 无错误分支 | ⬜ |
| 未授权 | 无权限 | 页面未调用授权接口 | ❓ |
| 未接入 | 后端未接通 | 无未接入标识；seed 与真实数据不区分 | ⬜ |
| 禁用 | rule.enabled 为假 | 卡片透明度降低 | ✅ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看规则卡片 | 有规则 | 只读展示 | store.automationRules（frontend/src/lib/store.ts:180） | 🟡 |
| 启用或禁用规则 | — | — | 无 | ⬜ |
| 创建或修订规则 | — | — | 后端 schedule_rules.rs 已注册，前端无调用 | ⬜ |
| 立即运行（Run now） | — | — | 无 | ⬜ |

数据: store 字段 automationRules 初始为空数组（frontend/src/lib/store.ts:450），seed 数据在 frontend/src/lib/seed.ts:521。触发类型枚举含 schedule_cron（frontend/src/types/ids.ts:1000）。

原型对照: 原型对照: 不适用（本页未引用对应原型文件）。

与文档设计的差距:
- 页面以 trigger_kind 展示，未读取 Schedule Rule revision 的 cron 与时区（FR-04-54、FR-04-65）。
- Run now 与规则 REST 未接入（FR-04-66）。
- seed 示例数据未标注为示例。

### 4.7.3 /worktree/[id]/group（任务卡生命周期、评审与运行历史区域）

- 文件: frontend/src/app/worktree/[id]/group/page.tsx；运行历史面板 frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx。
- 布局: frontend/src/app/worktree/layout.tsx 以 AppShell 包裹 `/worktree` 子路由。页面外壳属于其他功能，本节只覆盖下列区域。
- 组件树: 生命周期与评审控件 `renderLifecycleActions`（动作映射自 frontend/src/app/worktree/[id]/group/page.tsx:2462 起）→ `getTaskDisplayStatus`（frontend/src/app/worktree/[id]/group/page.tsx:2450）→ 运行历史 `TaskRunHistoryPanel`（frontend/src/app/worktree/[id]/group/page.tsx 挂载于 :3092，文件 frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（live） | groupProjection.mode 为 live | 生命周期按钮、评审控件、运行历史 | ✅（frontend/src/app/worktree/[id]/group/page.tsx:2451、:2490） |
| 模拟（mock） | mode 不为 live | 生命周期与评审按钮不渲染；运行历史 api 为 null | 🟡 只读 |
| 加载 | 提交生命周期命令 | 按钮文案"提交中…"，相关按钮禁用（frontend/src/app/worktree/[id]/group/page.tsx:2487） | ✅ |
| 空 | 任务没有运行 | 运行历史为空 | ❓（逐行核对 frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx） |
| 错误 | 命令失败 | 行内 role="alert" 错误提示并刷新（frontend/src/app/worktree/[id]/group/page.tsx:2525-2526） | ✅ |
| 未授权 | 无 work-item:read | — | ❓ |
| 未接入 | 任务正由另一个 Worktree 执行 | 警告"任务当前由另一个 Worktree 执行"，按钮禁用（frontend/src/app/worktree/[id]/group/page.tsx:2523） | ✅ |
| 禁用 | 命令进行中或跨 Worktree | 按钮 disabled | ✅ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 认领、开始、取消、失败、重试 | live；未跨 Worktree | 生命周期转换 | POST lifecycle（frontend/src/lib/group/worktreeGroupApi.ts:1037）→ transition_work_item（work_items.rs:673） | ✅（frontend/src/app/worktree/[id]/group/page.tsx:2462-2467） |
| 完成 | in_progress 且非 pending_review | completed | 同上；pending_review 时后端亦拒绝（run_task_card_pg.rs:516） | ✅ |
| 提交评审 | in_progress 且非 pending_review | pending_review | POST review → review_work_item（work_items.rs:1177） | ✅（frontend/src/app/worktree/[id]/group/page.tsx:2520） |
| 通过评审 | pending_review；actor 非 claimer | completed | 同上 | ✅ |
| 驳回评审 | pending_review；actor 非 claimer；reason 非空 | failed | 同上 | ✅ |
| 查看运行历史 | 选中任务 | 列表与详情 | GET runs（worktreeGroupApi.ts:1004、:1027）；GET runs/{run_id}（:1031-1033） | ✅（frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:92、:122、:146） |

数据: 每个 work item 含 lifecycle_status、review_state、active_worktree_id、status；后端投影 claim_expires_at（crates/star-api-rest/src/group_api/work_items.rs:302）。TaskRunSummary 含 admission_state、admission_attempt、created_at、started_at（worktreeGroupApi.ts 运行历史类型段，行号 ❓）。

原型对照: 原型对照: 不适用（本页未引用对应原型文件）。

与文档设计的差距:
- 认领超时仅惰性回收，无后台作业（FR-04-43）。
- 评审证据三项未校验（FR-04-45）。
- Poison 标记与 fresh session 无 UI 与派发集成（FR-04-61）。

### 4.7.4 /canvas/[id]（Agent 画布与关系图标签）

- 文件: frontend/src/app/canvas/[id]/page.tsx。
- 布局: frontend/src/app/canvas/layout.tsx 以 AppShell fullBleed 挂载；顶栏、侧栏与右侧栏由 AppShell 与根布局提供（行号 ❓）。
- 组件树: 子标签 `CANVAS_SUB_TABS`（frontend/src/app/canvas/[id]/page.tsx:84，包括"Agent 画布"与"关系图"）→ 标签映射（frontend/src/app/canvas/[id]/page.tsx:164，`?tab=agent` 与 `?tab=relation` 深链）→ 主区：`AgentViewPage variant="canvas-only"`（frontend/src/app/canvas/[id]/page.tsx:688）、`RelationshipView tenantId`（frontend/src/app/canvas/[id]/page.tsx:703）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 存在可解析的 agent | 渲染 Agent 画布 | ✅ |
| 空 | agents 为空 | 无 agent 提示，链接 /agents | ✅（frontend/src/components/agent-view/AgentViewPage.tsx 空态分支，行号 ❓） |
| 无可解析 Agent | resolution 为空 | 无可解析提示 | ✅（行号 ❓） |
| 加载 | 数据读取 | 无独立加载态，直接读取 store | ⬜ |
| 错误 | ARG 请求失败 | store 写入 agentsError、edgesError；画布标签无错误展示 | 🟡 |
| 未授权 | 无服务端鉴权 | 前端只附带 X-Tenant-Id；后端路由未挂载 | ⬜ |
| 未接入 | 画布 ID 找不到 | 页面注释声明未接入态（frontend/src/app/canvas/[id]/page.tsx 注释，行号 ❓） | 🟡 |
| 禁用 | 非编辑模式 | readOnly 为假时只读（frontend/src/components/agent-view/AgentViewPage.tsx，行号 ❓） | ✅ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换 Agent 画布与关系图标签 | 页面已加载 | 切换主区内容（frontend/src/app/canvas/[id]/page.tsx:214 起映射） | 本地状态 | ✅ |
| `?tab=agent`、`?tab=relation` 深链 | URL 含 tab | 设置初始标签（frontend/src/app/canvas/[id]/page.tsx:164） | URL 查询串 | ✅ |
| 切换 `?agent=` | 多个 agent | 更新 URL 查询串 | URL | ✅ |
| 画布内注释创建、拖拽、删除 | 非只读 | 更新本地 annotations | localStorage（annotationApi.ts:14） | ✅ |
| 关系图加载 | 进入关系图标签 | 调用 loadAgents、loadEdges、subscribeEvents | ARG REST 与 WS | 🟡（REST 无后端挂载，见 FR-04-106） |

数据: Agent 画布读取 Zustand store 的 agentSessions（初始为空数组，frontend/src/lib/store.ts:412），以及 worktrees、workItems、projects。关系图读取 ARG store 的 agents、edges、argEvents、wsStatus（frontend/src/lib/arg/store.ts:79）。

原型对照: 原型对照: 不适用（本页未引用对应原型文件）。

与文档设计的差距:
- 默认无数据时显示空态（FR-04-91，agentSessions 无写入路径）。
- 关系图的 WebSocket 与 mock 回退不符合生产行为（FR-04-100）。
- 关系图的模板实例化在页面中不可达（FR-04-103）。

### 4.7.5 /agent-relationships

- 文件: frontend/src/app/(app)/agent-relationships/page.tsx。
- 布局: (app) 路由组布局提供，页面自身渲染 header 与 main。
- 组件树: `AgentRelationshipsPage`（frontend/src/app/(app)/agent-relationships/page.tsx:17）→ 占位块（frontend/src/app/(app)/agent-relationships/page.tsx:31："Agent 拓扑图 (待实装: Agent 关联 worktree / work-items)"；frontend/src/app/(app)/agent-relationships/page.tsx:32 指向 /agent-view）。页面 import 仅有 lucide-react 与 i18n（frontend/src/app/(app)/agent-relationships/page.tsx:14-15），未挂载 RelationshipView。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面加载 | 占位块 | 🟡 仅占位 |
| 加载、空、错误、未授权、禁用 | — | 无对应渲染 | ⬜ |
| 未接入 | 后端未接入 | 占位文案"待实装" | 🟡 |

交互: 无可交互控件。导航项指向 /agent-relationships（frontend/src/lib/nav/registry.ts:371-374）。

数据: 无数据源，静态占位。

原型对照: 原型对照: 不适用（本页未引用对应原型文件）。

与文档设计的差距:
- 关系图未在本页挂载；关系图仅经 `/canvas/[id]?tab=relation` 可达（FR-04-99）。
- 关系编辑器、成就墙与模板画廊组件存在但无页面引用（FR-04-101、FR-04-103、FR-04-104）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Rust 运行时内核 | crates/star-agent-runtime/src | 🟡 | crates/star-agent-runtime/src/lib.rs:33 |
| Rust ECS 占位存储 | crates/star-agent-runtime/src/ecs.rs | 🟡 | crates/star-agent-runtime/src/ecs.rs:54 |
| Python 运行时门面 | scripts/automation/agent_runtime/runtime.py | ✅ | scripts/automation/agent_runtime/runtime.py:51 |
| Python 任务队列与死信 | scripts/automation/agent_runtime/task_queue.py | ✅ | scripts/automation/agent_runtime/task_queue.py:60 |
| Python 子进程池 | scripts/automation/agent_runtime/process_pool.py | ✅ | scripts/automation/agent_runtime/process_pool.py:52 |
| L0 内存派发器与子代理池 | crates/star-dispatcher/src/lib.rs | 🟡 | crates/star-dispatcher/src/lib.rs:223; crates/star-dispatcher/src/lib.rs:1082 |
| SQLite WAL 任务队列 | crates/star-taskqueue/src | 🟡 | crates/star-taskqueue/src/lib.rs:146 |
| 租户配额（独立 crate） | crates/star-quota/src/lib.rs | 🟡 | crates/star-quota/src/lib.rs:54（used 字段）; crates/star-quota/src/lib.rs:98（increment_used） |
| Legacy Agent 记忆存储 | crates/star-memory/src/lib.rs、short_term.rs、long_term.rs | 🟡 | 当前仅为进程内 short-term ring buffer 与 long-term HashMap；MemoryRecord 仅含 record/tenant/agent/kind/content/time/weight，不含新 SRS scope/resource identity、source lineage/revision、审批或生命周期 receipt |
| 上下文分层 | crates/star-context-tiering/src/lib.rs | 🟡 | crates/star-context-tiering/src/lib.rs:28 |
| 计量与导出 | crates/star-telemetry/src | 🟡 | crates/star-telemetry/src/meter.rs:48 |
| 运行时指标 | crates/star-agent-runtime/src/metrics.rs | 🟡 | crates/star-agent-runtime/src/metrics.rs:24 |
| 任务卡生命周期（live） | crates/domain-work-item/src/run_task_card.rs | ✅ | crates/domain-work-item/src/run_task_card.rs:183; crates/domain-work-item/src/run_task_card.rs:212 |
| 任务卡生命周期持久化 | crates/infrastructure/src/run_task_card_pg.rs | ✅ | crates/infrastructure/src/run_task_card_pg.rs:538; crates/infrastructure/src/run_task_card_pg.rs:584 |
| 生命周期与评审 REST | crates/star-api-rest/src/group_api/work_items.rs | ✅ | crates/star-api-rest/src/group_api/work_items.rs:335; crates/star-api-rest/src/group_api/work_items.rs:1177 |
| 运行历史 REST | crates/star-api-rest/src/group_api/task_runs.rs | ✅ | crates/star-api-rest/src/group_api/task_runs.rs:201; crates/star-api-rest/src/group_api/task_runs.rs:502 |
| Schedule Rule REST | crates/star-api-rest/src/group_api/schedule_rules.rs | ✅ | crates/star-api-rest/src/group_api/schedule_rules.rs:338; crates/star-api-rest/src/group_api/schedule_rules.rs:492 |
| Schedule 合同与物化 | crates/domain-automation/src/schedule.rs | 🟡 | crates/domain-automation/src/schedule.rs:641; crates/domain-automation/src/schedule.rs:1130 |
| 准入持久化（Run owner） | crates/run-owner-runtime/src/schedule_admission.rs | 🟡 | crates/run-owner-runtime/src/schedule_admission.rs:1 |
| TaskExecutionRun DDL | db/migrations/2026-09-30-worktree-task-execution-run.sql | ✅ | db/migrations/2026-09-30-worktree-task-execution-run.sql:89; :144 |
| 原生需求消费者 | crates/infrastructure/src/native_demand_consumer.rs | 🟡 | crates/infrastructure/src/native_demand_consumer.rs:92 |
| 任务纯逻辑副本（七态、毒性分类、评审门） | crates/star-task/src/lib.rs | 🟡 | crates/star-task/src/lib.rs:105; crates/star-task/src/lib.rs:216; crates/star-task/src/lib.rs:353（无调用方） |
| 定时规则页 | frontend/src/app/automation/page.tsx | 🟡 | frontend/src/app/automation/page.tsx:27 |
| 任务卡生命周期与评审前端 | frontend/src/app/worktree/[id]/group/page.tsx | ✅ | frontend/src/app/worktree/[id]/group/page.tsx:2451 |
| 运行历史面板 | frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx | ✅ | frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:92; :186-207 |
| Worktree Group 客户端 | frontend/src/lib/group/worktreeGroupApi.ts | ✅ | frontend/src/lib/group/worktreeGroupApi.ts:1004; :1037 |
| TMO 节点与路由 | scripts/automation/task_ops; scripts/automation/api/routes_tmo.py | 🟡 | scripts/automation/task_ops/manager.py:177; scripts/automation/api/routes_tmo.py:98 |
| 子任务绑定（spawn） | scripts/automation/task_ops/spawn_subtask | 🟡 | scripts/automation/task_ops/spawn_subtask/spawn_subtask_node.py:101 |
| Canvas Agent 派生视图 | frontend/src/components/agent-view; frontend/src/lib/agent-view | ✅ | frontend/src/lib/agent-view/layout.ts:62; frontend/src/lib/agent-view/selectors.ts:46 |
| 注释持久化与历史 | frontend/src/lib/agent-view/annotationApi.ts; annotationHistory.ts | ✅ | frontend/src/lib/agent-view/annotationApi.ts:14; frontend/src/lib/agent-view/annotationHistory.ts:42 |
| 关系图组件 | frontend/src/app/(app)/agent-relationships/view/RelationshipView.tsx | 🟡 | frontend/src/app/(app)/agent-relationships/view/RelationshipView.tsx:60 |
| 关系编辑器、模板画廊 | frontend/src/app/(app)/agent-relationships/editor、templates | ⬜ | frontend/src/app/(app)/agent-relationships/editor/RelationshipEditor.tsx:66（无 importer） |
| 成就墙 | frontend/src/app/(app)/agent-relationships/achievements/AchievementWall.tsx | 🟡 | frontend/src/app/(app)/agent-relationships/achievements/AchievementWall.tsx:42 |
| ARG 前端 store 与 WS | frontend/src/lib/arg/store.ts; frontend/src/lib/arg/ws.ts | 🟡 | frontend/src/lib/arg/ws.ts:185; frontend/src/lib/arg/store.ts:79 |
| Next ARG 占位路由 | frontend/src/app/api/arg/edges/route.ts | 🟡 | frontend/src/app/api/arg/edges/route.ts:14; frontend/src/app/api/arg/edges/route.ts:18 |
| ARG REST 路由 | crates/api/src/arg/controller.rs | 🟡 | crates/api/src/arg/controller.rs:69; crates/api/src/arg/controller.rs:325（未挂载） |
| ARG 数据层 | crates/arg/src | 🟡 | crates/arg/src/client/memgraph.rs:35（stub）; crates/arg/src/ops/edge_ops.rs:54 |
| ARG 效应层 | crates/arg-effect/src | 🟡 | crates/arg-effect/src/dispatch_router.rs:6 |
| ARG 桥接层 | crates/arg-bridge/src | 🟡 | crates/arg-bridge/src/langgraph_updater.rs:18 |
| Agent 域 REST | crates/api/src/agent/controller.rs | ⬜ | crates/api/src/agent/controller.rs:124（占位，未挂载） |
| 内存 Agent 列表 | crates/star-api-rest/src/routes/agents.rs | 🟡 | crates/star-api-rest/src/routes/agents.rs:29; :83 |
| Agent 页面 | frontend/src/app/(app)/agents/page.tsx | 🟡 | frontend/src/app/(app)/agents/page.tsx:81 |
| 任务派发相关 LangGraph 运行时 | 无 | ⬜ | 全 scripts、tests、tools 无 StateGraph 调用 |
| 底端聊天栏 | frontend/src/components/chat/ChatPanel.tsx | ⬜ | frontend/src/components/chat/ChatPanel.tsx:265（仅 /v1/chat/send） |
| 子任务 modal 与 spawn 代理 | frontend/src/app/tasks/components/SpawnSubtaskModal.tsx; frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts | 🟡 | frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts:24（上游路由缺失）; SpawnSubtaskModal 无 importer |
| Python 派发与 TMO 测试 | scripts/automation/agent_runtime/tests; tests/ | ❓ | 执行状态未核对（见 §7） |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| Rust 运行时与 Python 运行时是两套实现，无共享契约（FR-04-33、FR-04-01） | 派发语义可能分叉，守门要求不一致 | 确定 Rust 为执行内核、Python 为适配层，并以共享测试向量覆盖状态机与模式切换 |
| star-taskqueue、star-dispatcher、star-quota、star-context-tiering、star-telemetry 未接入 Agent Runtime；star-memory 只有 legacy REST handler（FR-04-22、FR-04-26、FR-04-28 至 FR-04-30） | Agent Runtime 无法消费这些组件；REST 侧 memory handler 已从生产 router assembly 移除，仍是进程内 CRUD 且 tenant_id 为占位值，不构成可用的 scoped/durable Memory Owner。新目标由 [Memory SRS](../requirements/SRS-MEMORY-MANAGEMENT-001.md) 与 [Memory BD](../basic-design/BD-MEMORY-MANAGEMENT-001.md) 定义，包括六类 owner-backed scope、auth-first 授权、lineage/forget receipt 与不可变 Run snapshot。 | legacy 基础设施接入仍需单独完成；新分级记忆能力保持 Phase 10.1–10.7 OPEN/NOT_RUN，直至 owner/profile/storage API、详细设计及验收证据闭合。 |
| 派发与执行无超时、无取消（FR-04-15） | 失控任务占用 HOT 槽位 | 在 Dispatcher::dispatch 增加超时与取消令牌，并接入 Cancelled 状态 |
| 配额未接入派发（FR-04-26） | 超额派发不会被拒绝 | 在 Dispatcher::dispatch 调用 TenantQuotaTracker::check，并让 QuotaChecker::reserve 写入 used |
| 任务队列领取无事务（FR-04-23） | 多消费者可能重复领取 | 使用 BEGIN IMMEDIATE 或单条 UPDATE ... RETURNING |
| Rust 侧无 DLQ（FR-04-16） | Dead 任务不可查询与重放 | 为 star-taskqueue 增加 dead-letter 表，对齐 Python 侧 dead_letter_queue |
| 持久化与崩溃恢复未实现（FR-04-04、FR-04-25） | 重启后 Agent 与检查点丢失 | 为 LifecycleManager.persist、restore 接入 SQLite，并补恢复测试 |
| 无 ECS System 调度（FR-04-08） | ECS 模式仍逐个处理 | 选型 bevy_ecs 或 flecs，或在现有 World 上补调度 |
| `/api/v1/agents` 为样例（FR-04-39） | 页面"正常"状态展示样例 | 接入 agent-domain 或运行时的真实查询，样例仅留作测试夹具 |
| 定时规则执行器未启用（FR-04-57） | 准入后的任务无法执行 | 在容量、绑定、授权与 Runtime 复验后启用 executor，作为执行域独立里程碑 |
| 认领租约仅惰性回收（FR-04-43） | 认领后未开始的任务持续占用 claim | 增加周期性回收作业，写入 multica.task_lifecycle_audit |
| 评审三项证据未在 live 路径校验（FR-04-45） | 无证据的完成可被放行 | 在 review_on_connection 的 accept 分支前调用证据校验 |
| Schedule Rule 无前端消费方（FR-04-66） | 规则不可在界面创建或管理 | 接入 schedule-rules REST 与前端表单 |
| execution_mode、Run now、webhook、HMAC 与去重未实现（FR-04-58） | 定时派发的触发方式与重复触发无保护 | 以 ADR 确定 execution_mode 语义与去重方式，再实现端点与 HMAC 校验 |
| run_only 无 runtime 离线拒绝码（FR-04-59） | run_only 语义无法表达 | 在 ScheduleAdmissionRejectionCodeV1 增加离线码，同步 Run owner 与版本号 |
| Session 毒性分类未接入派发与持久化（FR-04-61） | 坏 session 仍可能被 resume | 在 Runtime 启动 session 前调用 SessionPoisonDetector，标记后走 fresh session，并新建 session_poison_audit |
| TMO 节点状态在进程内，manager 每请求新建（FR-04-75） | 重启丢失，血缘与配额不可跨 session 查询 | manager 改为单例，状态接入 SQLite 或 PostgreSQL |
| TMO 与子任务绑定 Python 实现，执行核心语言要求为 Rust（AGENTS.md） | TMO 能力只能算受控原型 | 决定 Rust 实现的 crate 归属，或将 Python 定为受控适配层并加 fail-closed 门禁 |
| LangGraph 未接入（FR-04-76） | checkpoint、interrupt、人在环路无实现；ADR 与代码路线不一致 | 以 ADR 裁决保留 LangGraph 或采用 Rust 状态机，并同步 manager |
| summarize 与 reassign 无 HTTP 路由（FR-04-71、FR-04-72） | 设计端点不可达 | 增加路由与合同测试 |
| 子任务绑定各项未接线（FR-04-84、FR-04-85、FR-04-86） | 1:1 独占与父子联动未生效 | 在 merge、split、reassign 入口调用 exclusive_guard；接入生命周期事件与 token 计量 |
| spawn 无 HTTP 路由，前端代理指向不存在的上游（FR-04-88） | 子卡派生不可用 | 增加 /spawn_subtask 路由并接通 modal |
| 两套 SubAgentPool 与双重 L0 实例（FR-04-75） | 子卡状态可能分裂 | 统一为一个 pool 实现，manager 单例化 |
| 元数据 SQLite 路径两套（scripts/automation/task_ops/nodes/metadata_node.py:260 与 scripts/automation/api/routes_tmo.py:624） | 同一元数据可能写入两个库 | 统一路径来源 |
| 底端聊天栏与任务卡无 TMO 入口（FR-04-77、FR-04-78） | UC 级操作的用户路径不可用 | 聊天栏增加意图到 TMO 的路由；任务卡增加操作菜单 |
| ARG 路由未挂载（FR-04-106） | 前端即使调用后端也不可达 | 在应用 router 中挂载 build_router(state)，启动处构造 ARGState |
| Memgraph 客户端为空 stub（FR-04-108） | 关系与 Agent 不落库，跨 session 无法成立 | 接入真实 Bolt driver，替换 execute_write 与 execute |
| 图查询返回空图（FR-04-109） | 图谱视图无数据 | 实现图查询与 EdgeOps 读取路径 |
| 页面占位，组件未挂载（FR-04-99 至 FR-04-104） | 关系编辑、成就、模板不可用 | 在 `/agent-relationships/page.tsx` 挂载关系图、编辑器、成就墙与模板画廊 |
| WebSocket 回退 mock（FR-04-100） | 后端缺席时显示伪事件 | 生产环境关闭 mock 回退，仅开发模式启用 |
| Next 代理仅覆盖 edges（FR-04-107） | agents、graph、templates 的前端调用无代理 | 补齐 Next 路由，或让 NEXT_PUBLIC_ARG_API_BASE 指向后端 |
| 4 维效应层与同步桥无生产调用方（FR-04-111、FR-04-112） | 关系对协作的影响不生效 | 在 agent 执行路径接入 dispatch_router 与 context_injector |
| Agent 域 REST 为占位（FR-04-114） | 13 个端点返回空默认值 | 实装 handler，或从路由表移除 |
| 纵向切片未执行（§1.1） | Agent 执行的端到端证明缺失 | 按 docs/architecture/2026-11-27-agent-core-crate-owner-map.md §3 的 7 步实现并记录回执 |
| 原型差异 | 原型元素未在本文件中逐项核对 | 逐元素核对原型与页面代码，结果记入本节 |

## 7. 验收与测试

测试存在性已核对，通过状态未确认。本核对未运行任何测试。

| 测试 | 位置 | 覆盖内容 | 执行状态 |
|---|---|---|---|
| Rust 运行时集成测试 | crates/star-agent-runtime/tests/integration.rs | 状态机、模式、调度、限流、重试、死信 | ❓（`cargo test -p star-agent-runtime` 确认） |
| Python 运行时测试 | scripts/automation/agent_runtime/tests/ | 反压、配置、事件、进程池、门面、调度、任务队列 | ❓（`python -I -m pytest scripts/automation/agent_runtime/tests` 确认） |
| star-task 分类测试 | crates/star-task/src/lib.rs:796-862 | 输出与错误毒性分类、Codex 专属原因 | ❓（`cargo test -p star-task` 确认） |
| 运行历史单元测试 | crates/star-api-rest/src/group_api/task_runs.rs:691 | schedule_admission_state 确认事件判定 | ❓（`cargo test -p star-api-rest` 确认） |
| 准入 PostgreSQL 测试 | crates/run-owner-runtime/tests/schedule_admission_pg.rs | 准入事务、补偿、计数 | ❓（需 PostgreSQL） |
| 前端 Group API 测试 | frontend/src/lib/group/__tests__/worktreeGroupApi.test.ts:521 | createWorkItemOnCanvas 请求 | ❓（`pnpm vitest` 确认） |
| TMO 元数据路由测试 | tests/integration/test_routes_tmo_metadata.py | M-N7 路由与 SQLite 持久化 | ❓（`python -m pytest` 确认） |
| TMO 其他单元与集成测试 | tests/unit/test_task_ops、tests/integration/test_tmo_*.py | 各节点、DAG、批量 | ❓（CI 引用情况未核对） |
| spawn 子模块测试 | scripts/automation/task_ops/spawn_subtask/tests/ | 校验器、独占守门、配额、子卡工厂、生命周期联动 | ❓ |
| Playwright TMO 规范 | frontend/e2e/tmo-merge-task-flow.spec.ts | 端点可达性（断言接受 404 与 501） | ❓；断言弱，不在 CI 运行 |
| ARG 关系 E2E | frontend/e2e/arg-relationships.spec.ts | 关系页交互 | ❓；期望的 testid 在源码中未确认 |
| 页面渲染测试 | frontend/src/app/automation、TaskRunHistoryPanel | 规则页与运行历史展示 | ❓（未找到对应测试文件） |

已核对的内容（静态）: 上表测试文件的存在与关键断言行号；生命周期转换表、评审前置条件、REST 路由注册与挂载状态、DDL 唯一约束与不可变触发器、TMO 路由装饰器清单、spawn 相关守门函数定义、ARG 路由与 stub 位置。

未核对的内容:

- 任何测试的通过情况与覆盖率。
- 认领超时回收、毒性派发、stale 写入、webhook、执行器启动的运行时行为（均无代码路径，见 FR-04-43、FR-04-57、FR-04-58、FR-04-61）。
- TaskExecutionRun 在 Accepted 分支的生产写入路径（需逐行核对 crates/run-owner-runtime 的 INSERT 位置）。
- 与真实 Memgraph、PostgreSQL、Argo 的集成。
- `/agents` 的空态与未授权分支的行号。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F21-agent-runtime.md | Agent 运行时的需求、概念模型、派发与生命周期、`/agents` 页面、测试清单 | 行号与测试数量以 68ac4b8f 为准 | 需求与状态以 68ac4b8f 代码为准；测试数量以代码与执行结果为准 |
| F22-task-execution.md | 任务卡生命周期、评审、运行历史、Schedule Rule、准入、`/automation` 与 `/worktree/[id]/group` 页面 | 同上 | 同上 |
| F23-task-orchestration.md | TMO 节点、spawn 绑定、守门、前端入口与持久化 | 同上 | 同上；TMO 为 Python 受控原型，最高标 🟡 |
| F08-agent-graph-canvas.md | Canvas Agent 画布、注释层、关系图标签、ARG 契约与 `/agent-relationships` | AgentViewTab 挂载与不可达的结论与 F48 不同 | 以 68ac4b8f 代码为准：AgentViewTab 在 frontend/src/components/agent-view/AgentViewPage.tsx:397-399 挂载，但 viewMode 无入口设为 relationships，不可达 |
| F48-arg-relations.md | ARG 数据模型、REST、WS、前端 store、关系页与 stub 状况 | 与 F08 大量重叠；AgentViewTab 渲染状态为 ❓ | ARG 相关需求集中于 FR-04-99 至 FR-04-114；AgentViewTab 结论以代码为准 |
| docs/adr/0029-defect-workitem-owner-boundary.md | 任务状态权威归 WorkItem owner，缺陷生命周期归 Defect owner | 无冲突；任务卡与 WorkItem 的权威归属与之一致 | 采纳裁决 1 与 2 作为任务状态设计依据 |
| docs/architecture/2026-11-27-agent-core-crate-owner-map.md | Agent 核心的 12 个设计角色映射、7 步纵向切片规格、验收条件 | 与 F21 "双运行时并存" 的描述一致；切片全部 NOT_RUN | 采纳 §3 的 7 步作为 Agent 执行的目标规格；执行状态标 ⬜ |
| [SRS-MEMORY-MANAGEMENT-001](../requirements/SRS-MEMORY-MANAGEMENT-001.md) 与 [BD-MEMORY-MANAGEMENT-001](../basic-design/BD-MEMORY-MANAGEMENT-001.md) | 六类持久 scope、auth-first retrieval、candidate/promotion/forget、lineage/invalidation 与 Run snapshot 的目标合同 | 两份文档均 Draft；AC-MM-01～08 为 NOT_RUN；Memory Owner、物理 schema/provider 与 owner API 尚未证明已实现 | 作为新 memory 目标设计引用；不将 FR-04-28 的 legacy in-memory CRUD 视为这些能力的实施证据 |
| docs/implementation-plans/AUDIT-CLOSURE-20261127.md | M6 Agent 核心可执行性、M7 调度与基础设施 的 NOT_RUN 状态 | 无冲突 | 采纳其 NOT_RUN 结论作为执行闭环的状态依据 |
| docs/prototypes/INDEX.md 与 docs/prototypes/ 下文件夹 | 页面原型索引 | 未逐一对应到本文件所列路由 | 原型对照记为不适用，差异未逐项核对 |
| 其他设计文档（LangGraph、agent-runtime 2026-09-03、subtask-binding 等，经来源文档引用） | 设计意图 | 来源文档的完成标注与代码不一致（如 summarize、reassign 端点） | 不作为现状证据；状态以代码为准，设计意图保留为需求 |

裁决记录:

1. 任务状态权威: 采纳 docs/adr/0029-defect-workitem-owner-boundary.md 的裁决。WorkItem owner 为任务与看板的唯一权威，Defect owner 独立维护缺陷生命周期。
2. Agent 执行目标: 采纳 docs/architecture/2026-11-27-agent-core-crate-owner-map.md §3 的 7 步切片作为目标规格。切片未执行，相关条目均标 ⬜ 或 🟡。
3. 运行时实现路线: Rust 运行时与 Python 门面并存，二者无共享契约。裁决未定，标为 ❓，以代码为准，列入 §6。
4. LangGraph 路线: 设计要求以 LangGraph 编排 TMO，代码未使用。设计意图保留为需求（FR-04-76），状态标 ⬜，路线决策列入 §6。
5. 执行核心语言: 产品执行核心以 Rust 实现的要求与 TMO、spawn 的 Python 实现存在差异。TMO 与 spawn 最高标 🟡，不计为生产能力。
6. 页面原型: 原型对照记为不适用，原型差异未在本文件中逐项核对。
7. AgentViewTab 可达性: 以代码为准，不可达（FR-04-99 与 4.7.4）。
8. `/agent-view` 路由: 已由提交 7ac1465f 删除，状态标 🗑，导航入口指向 `/canvas/canvas-001?tab=agent`（frontend/src/lib/nav/registry.ts:342、:396）。
9. 普通子任务与绑定子任务分开: 层级关系（addSubTask）与 1:1 独占绑定不计入 FR-04-81 至 FR-04-89。
10. 当前记忆能力对照（源码审计基线 `dev@e18d913`）：`star-memory` 的 MemoryRecord 仅含 legacy 字段，short/long store 为进程内结构；`/api/v1/memory` handler 使用进程内 MemoryApiState，create_record 写入 tenant_id 占位值。上述 legacy 能力不满足 Memory SRS/BD 的 owner-backed scope、授权、provenance、forget receipt 或 Run snapshot 要求；详见[源码审计](../reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md)。
11. fail-closed 路由更新（2026-12-03，commit `437d700c`）：从 legacy、supplemental/production 与 OAuth router assembly 移除 Memory CRUD 路由；仅保留直接 state router 供 legacy tests 使用。生产 router 回归测试未执行，原因是未修改的 `crates/star-api-rest/src/group_api/worktrees.rs` 缺 `StatusCode` import 并使本 crate 编译失败；不得把静态路由移除标为运行时验收。Memory SRS/BD 保持 Draft，AC-MM-01～08 为 NOT_RUN，Lane WBS Phase 10.1–10.7 保持 OPEN/NOT_RUN。

