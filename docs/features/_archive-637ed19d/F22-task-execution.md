# F22 任务执行：Multica 任务、自动驾驶与毒性任务

> 状态摘要: Run 范围内的 Task Card 生命周期（六态 + 独立 review_state）、评审命令、运行历史查询与 Schedule Rule 合同/REST 已接入后端与前端 live 模式；TaskExecutionRun 只落地非执行态的准入事实，执行器明确未启用，任务执行保持 fail closed。`star-task` crate 中的七态状态机、review gate、session poison 分类与 404 标记为纯逻辑，基线中无调用方。Multica autopilot 的 webhook 触发、Run now、execution_mode、60 秒 payload 去重与 session poison 派发/持久化在基线中未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 为 Task Card（canonical WorkItem）提供可审计的生命周期：认领（claim）、开始、提交评审、评审通过或驳回、取消与失败后重试。
- 所有执行路径按 fail closed 处理：缺少授权、Worktree/Task 绑定、Runtime 准入或容量事实时不启动执行。
- 定时派发的每次尝试以 Schedule Rule（版本化 revision）→ Occurrence（UTC 时隙）→ Run owner 准入 → TaskExecutionRun（非执行态）的链路落库。

### 1.2 范围

范围内：

- Task Card 生命周期状态、命令与评审门；Task 运行历史查询与 Task Card 内的运行历史面板。
- Schedule Rule、Occurrence 与 Run 准入合同，作为定时派发的承载模型。
- session poison 分类纯逻辑、404 观测与 stale dispatch 标记（纯逻辑，见 §5）。
- WbsTaskRow 到 SharedTask 的投影。

范围外：

- Runtime Registry 的探测、最低版本门与状态分类（本功能只作为准入依赖引用）。
- Multica collaboration 评论与 steering 指令；`crates/domain-agent/src/queue.rs:54-74` 注明 SRS-MULTICA-COLLABORATION 未交付，`queue.rs:349-357` 使用 no-op sink。
- Canvas、LangGraph L0 与 TMO 编排、BI 事件消费、远端 SCM 与 Pull Request。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 项目成员 / 开发者 | 在 Task Card 中认领、开始、提交评审、查看运行历史 |
| 评审者 | 对已提交评审的任务通过或驳回，驳回必须填写原因 |
| 自动化规则管理者 | 创建与修订 Schedule Rule，指定 cron、时区、重叠/错过/暂停策略与固定的 run-as 身份 |
| 运维与审计人员 | 查看 TaskExecutionRun 的准入状态与尝试次数 |
| Run owner（系统） | 在事务内重授权 Rule 目标、落库 admission 结果 |
| 执行者（Agent / CLI） | 在授权的 Run 内执行任务并回写证据；执行器在基线中未启用 |

主要用户故事：

- S1：开发者认领一个 pending 任务并开始执行（认领租约为 30 秒，超时回收仅在下一次命令到达时触发，见 §4.4.1）。
- S2：开发者提交评审，评审者在 Task Card 中通过或驳回；通过后任务进入 completed。
- S3：规则管理者为 Engineering Run 创建定时规则；到点后 Run owner 准入为非执行态 Run。
- S4：开发者在 Task Card 中查看该任务的 TaskExecutionRun 列表、准入状态与详情。
- S5：输出命中 Multica poison 标记后，系统标记 session 毒性并以 fresh session 再派发（分类逻辑存在，派发与持久化未接入）。

## 3. 需求

状态标记仅使用：✅ 已实现、🟡 部分实现、⬜ 未实现、🗑 已退役、❓ 未核实。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-22-01 | 任务当前态为 pending / claimed / in_progress / completed / failed / cancelled，评审状态独立于生命周期状态 | P0 | ✅ | `crates/domain-work-item/src/run_task_card.rs:183-196`（`RunTaskCardStatus` 六态）；`:281-290`（`RunTaskCardReviewState` 四态）；持久化 `crates/infrastructure/src/run_task_card_pg.rs:534-541`；路由 `crates/star-api-rest/src/group_api/work_items.rs:265-266`；前端 `frontend/src/app/worktree/[id]/group/page.tsx:2448` 读取 `review_state`。另有 `crates/star-task/src/lib.rs:42-57` 的七态 `PendingReview` 副本，无调用方（见 FR-22-31 与 §6） |
| FR-22-02 | claim 之后 30 秒内必须 start，超时回到 pending | P0 | 🟡 | 租约写入 `crates/infrastructure/src/run_task_card_pg.rs:538`（`INTERVAL '30 seconds'`）；过期判定 `:949`；过期 claimed 回 pending 的转换 `:526-528`。缺少后台回收作业：全仓检索 `claim_expires_at` 仅命中该 PG 文件与读取投影（`crates/star-api-rest/src/group_api/work_items.rs:1123`） |
| FR-22-03 | failed 与 cancelled 区分；failed 可重试回到 pending | P0 | ✅ | `run_task_card.rs:192-195`（两终态变体）；`:212-223` `allows`（`Failed → Pending`，`Cancelled` 无出边）；前端按钮 `page.tsx:2460-2464` |
| FR-22-04 | WBS 状态迁移脚本 `wbs_migrate_v33.py` 迁移 41 个子项 | P0 | ⬜ | `scripts/automation/` 下无 `wbs_migrate` 命中 |
| FR-22-05 | `stale_dispatch` 标记 RPC 失败但报告 succeeded 的派发 | P0 | 🟡 | 字段 `crates/star-task/src/lib.rs:545-575`（`WbsTaskRow`）；方法 `lib.rs:629-633` `mark_stale_dispatch`；全仓无调用方 |
| FR-22-06 | 记录 workspace / task / runtime 不存在与 unauthorized 的观测时间 | P0 | 🟡 | `crates/star-task/src/lib.rs:134-180`（`NotFoundType`、`NotFoundDetector`）；`lib.rs:636-644` `mark_not_found`；全仓无调用方 |
| FR-22-07 | 标记 session poisoned 与 5 类原因 | P0 | 🟡 | `crates/star-task/src/lib.rs:187-210`（`FailureReason` 五变体）；`lib.rs:622-626` `mark_session_poisoned`；全仓无调用方 |
| FR-22-08 | 输出与错误的 poison 分类，整合为 `SessionPoisonDetector` | P0 | ✅ | `crates/star-task/src/lib.rs:216-248` `ClassifyPoisonedOutput`（长度上限 320，前缀匹配）；`lib.rs:251-288` `ClassifyPoisonedError`；`lib.rs:290-305` `SessionPoisonDetector::detect`；测试 `lib.rs:793-880` |
| FR-22-09 | Codex 专属原因只在 provider 为 codex 时命中 | P0 | ✅ | `crates/star-task/src/lib.rs:272-283`；测试 `lib.rs:846-865` |
| FR-22-10 | 被标记 session 的下次派发以 fresh session 启动，不 resume | P0 | ⬜ | `star-task` 无调用方；`scripts/automation/session_poison/` 不存在 |
| FR-22-11 | poison 检测与标记写入审计记录 | P0 | ⬜ | 全仓（含 `db/`）检索 `session_poison_audit` 仅命中设计文档 |
| FR-22-12 | review gate 三项校验：commit 存在、output 落档、artifact 落档 | P0 | 🟡 | 纯逻辑 `crates/star-task/src/lib.rs:313-360`（`ReviewCheck`、`ReviewGate::review`），测试 `lib.rs:885-900`；全仓无调用方。live 评审 `crates/infrastructure/src/run_task_card_pg.rs:584-650` 仅校验角色、版本、状态与 worktree，不含 commit/output/artifact 检查 |
| FR-22-13 | subagent 完成后进入 pending_review，通过进入 completed，驳回进入 failed 并写原因 | P0 | ✅ | 提交 `run_task_card_pg.rs:613-628`（`in_progress → pending_review`，仅 claimer）；通过 `:630-635`（`completed`，accepted）；驳回 `:636-641`（`failed`，rejected）；驳回原因必填 `crates/domain-work-item/src/run_task_card.rs:405-409`；后端入口 `crates/star-api-rest/src/group_api/work_items.rs:677-718`；前端 `page.tsx:2487-2518` |
| FR-22-14 | WBS row schema 升级，承载评审门、404 时间与 stale 字段 | P0 | 🟡 | 字段齐备于 `crates/star-task/src/lib.rs:545-575`；与 live 表 `multica.task_lifecycle_current`（`db/migrations/2026-09-29-worktree-group-phase-2c.sql:58`）的字段映射未核对，且 `star-task` 无调用方 |
| FR-22-15 | cron 触发：crontab 表达式与时区，默认 UTC | P0 | 🟡 | `crates/domain-automation/src/schedule.rs:345` `AutomationScheduleRuleRevisionV1`；`schedule.rs:1034` `validate_schedule_recurrence`；`schedule.rs:1130` `materialize_schedule_window`；默认 UTC 规则未在代码中核实（❓） |
| FR-22-16 | webhook 触发：HTTP POST 端点与 payload 解析 | P0 | ⬜ | 基线中无 autopilot webhook trigger 路由；`frontend/src/app/automation/page.tsx:23` 仅把 `call_webhook` 作为动作图标映射 |
| FR-22-17 | manual 触发："Run now" | P0 | ⬜ | 全仓无 Run now 控件或接口；`frontend/src/app/automation/page.tsx:51-104` 规则卡片只读 |
| FR-22-18 | create_issue 模式：触发时建 WBS row 并派发 | P0 | ⬜ | 基线中无 `execution_mode` 字段；`crates/star-workflow/src/lib.rs:458` 的 `create_issue` 为 Issue 创建，与此无关 |
| FR-22-19 | run_only 模式：runtime 离线即 `skipped`，写 `agent_runtime_offline` | P0 | ⬜ | `crates/domain-automation/src/schedule.rs:641-656` 的 `ScheduleAdmissionRejectionCodeV1` 七个码中无 runtime 离线码 |
| FR-22-20 | 执行模式在创建后不可修改 | P0 | ⬜ | 基线中没有对应字段或接口 |
| FR-22-21 | 同一规则版本与 UTC 时隙只产生一个 Occurrence | P0 | ✅ | `crates/domain-automation/src/schedule.rs:437-456` `AutomationOccurrenceKey::validate`；DDL 唯一约束 `db/migrations/2026-10-02-automation-schedule-occurrence.sql:174`（`UNIQUE (tenant_id, rule_id, rule_version, scheduled_for_utc)`） |
| FR-22-22 | 60 秒窗口内同 (trigger, source, payload_hash) 的重复触发返回 `idempotent_replay` | P0 | ⬜ | 全仓无 payload_hash 去重。`crates/domain-automation/src/lib.rs:836` 的 60 秒窗口是每规则的限流（INV-AUTO-06），语义不同 |
| FR-22-23 | 每次规则发布或编辑版本号加一，保存配置摘要快照，版本不可删除 | P0 | 🟡 | SCD2 revision 模型 `crates/domain-automation/src/schedule.rs:345`；PUT 路由 `crates/star-api-rest/src/group_api/schedule_rules.rs:344`，处理器 `revise_rule` `:492`，写入 `persist_revision` `:874`；配置摘要快照字段未核实（❓） |
| FR-22-24 | webhook 必须有 HMAC 验证，secret 不得打印 | P0 | ⬜ | `crates/star-api-rest/src/` 全目录无 hmac 命中 |
| FR-22-25 | TaskExecutionRun 持久身份由 Run owner 在事务内创建，初始为非执行态 | P0 | 🟡 | 表 DDL `db/migrations/2026-09-30-worktree-task-execution-run.sql:89`；范围校验 `crates/run-owner-runtime/src/outbox.rs:213-227`；容量需求写入 `outbox.rs:122-138`；`crates/domain-infrastructure/src/lib.rs:484-485` `task_execution_run_id`。`crates/run-owner-runtime/src/` 生产代码中未找到 `multica.task_execution_run` 的 INSERT（仅测试与 `crates/star-api-rest/src/group_api/cli_sessions.rs:1659` 的 CLI 路径写入） |
| FR-22-26 | executor 只能在容量、绑定、授权与 Runtime 复验之后启动 | P0 | ⬜ | `crates/run-owner-runtime/src/schedule_admission.rs:1` 写明 “No executor is enabled.”；`crates/infrastructure/src/native_demand_consumer.rs:91-92` 写明不启动 TaskExecutionRun executor |
| FR-22-27 | CLI Session 启动时关联 TaskExecutionRun 与运行事件 | P1 | 🟡 | `crates/star-api-rest/src/group_api/cli_sessions.rs:316` 注释；事件写入 `cli_sessions.rs:1439`（`multica.task_execution_run_event`）；TaskExecutionRun 写入 `cli_sessions.rs:1659` |
| FR-22-28 | Task Card 内按 Run 列表与详情查询，支持游标分页，需要 `work-item:read` 授权 | P0 | ✅ | 路由 `crates/star-api-rest/src/group_api/task_runs.rs:199-210`；处理器参数 `AuthenticatedUser` 与 `Query<TaskRunListQuery>` `:211-215`；合并 `crates/star-api-rest/src/group_api.rs:820`；客户端 `frontend/src/lib/group/worktreeGroupApi.ts:1025-1035`；挂载 `frontend/src/app/worktree/[id]/group/page.tsx:3114-3118` |
| FR-22-29 | 运行历史呈现 Schedule 准入状态：待确认、已确认等待执行、已补偿，以及尝试次数 | P1 | ✅ | `crates/star-api-rest/src/group_api/task_runs.rs:502-517` `schedule_admission_state`（`provisional` / `confirmed` / `compensated` / `started`）；文案 `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:186-207` |
| FR-22-30 | Schedule Rule 的列表、详情、创建与修订 REST 接口 | P0 | ✅ | 路由 `crates/star-api-rest/src/group_api/schedule_rules.rs:336-347`（GET/POST 集合，GET/PUT 单项）；处理器 `list_rules` `:350`、`get_rule` `:403`、`create_rule` `:418`、`revise_rule` `:492`；写入前角色检查 `require_schedule_writer` `:756`；合并 `group_api.rs:821`。前端无消费方（全仓检索 `schedule-rules` 仅命中后端与设计文档） |
| FR-22-31 | WbsTaskRow 投影为 SharedTask，状态从 7 态映射到 5 态 | P1 | 🟡 | `crates/star-task/src/lib.rs:654-660` `impl From<WbsTaskRow> for shared_task::SharedTask`；测试 `lib.rs:980-992`；同类实现 `crates/star-workflow/src/lib.rs:572`、`crates/star-scheduler/src/lib.rs:125`、`crates/star-canvas/src/lib.rs:306` |
| FR-22-32 | Jira、Miro、MS Project 三视图的字段映射与转换 UI | P2 | ⬜ | 基线中无三视图 UI；`frontend/src` 无对应路由 |

## 4. 设计

### 4.1 概念模型

```mermaid
flowchart LR
  Rule[Schedule Rule revision] --> Occ[Occurrence: rule + revision + UTC slot]
  Occ --> Adm[Run-owner admission]
  Adm -->|Accepted| Run[TaskExecutionRun 非执行态]
  Adm -->|Rejected| Code[稳定拒绝码]
  Run -. 执行器未启用 .-> Exec[执行]
  Task[Task Card / canonical WorkItem] --> Life[生命周期六态]
  Life --> Rev[review_state 独立]
  Run --> Hist[Task Card 运行历史]
```

- Task Card 的 canonical owner 是 tenant + Project + Engineering Run；Worktree 是绑定的执行焦点（`crates/domain-work-item/src/run_task_card.rs:355-363` 命令携带的 work item 身份与版本）。
- TaskExecutionRun 是一次尝试的事实，表 `multica.task_execution_run` 由迁移定义（`db/migrations/2026-09-30-worktree-task-execution-run.sql:89`），并带 `WRITE` 禁止的 trigger（同文件 `:293-299`）。
- Schedule Rule 是版本化 SCD2 记录，revision 固定 run-as 身份、时区、重叠/错过/暂停策略与目标快照（`crates/domain-automation/src/schedule.rs:345-353`）。
- 基线未实现 Multica autopilot 的 execution_mode、webhook 与 manual 触发、60 秒去重；定时派发仅通过 Schedule 模型承载（见 §8）。
- session pair 与 poison 标记是执行健康数据，不改变 Task Card 身份。

### 4.2 数据模型

| 逻辑数据集 | W/T/M 分类（设计） | 基线中的证据 | 状态 |
|---|---|---|---|
| `multica.task_lifecycle_current` | Work（短 TTL，可重建） | DDL `db/migrations/2026-09-29-worktree-group-phase-2c.sql:58`；读写 `crates/infrastructure/src/run_task_card_pg.rs:416`、`:534`、`:650` | ✅ |
| `multica.task_lifecycle_audit` | Transaction（append-only） | DDL `db/migrations/2026-09-29-worktree-group-phase-2c.sql:106`；写入 `run_task_card_pg.rs:1059` | ✅ |
| `multica.task_metadata` | Master（SCD2） | DDL `db/migrations/2026-09-29-worktree-group-phase-2c.sql:11`；当前行唯一索引 `:31-32` | ✅ |
| `automation.schedule_rule_revision` | Master（SCD2） | DDL `db/migrations/2026-10-02-automation-schedule-occurrence.sql:34`；契约 `crates/domain-automation/src/schedule.rs:345`；写入 `crates/star-api-rest/src/group_api/schedule_rules.rs:874` | ✅ |
| `automation.occurrence` | Transaction（append-only） | DDL `db/migrations/2026-10-02-automation-schedule-occurrence.sql:153`，唯一约束 `:174`；契约 `schedule.rs:437-461` | ✅ |
| `automation.occurrence_dispatch` | Work（带 TTL） | DDL `db/migrations/2026-10-02-automation-schedule-occurrence.sql:187`；租约 fence `schedule.rs:506` | ✅ |
| `automation.occurrence_event` | Transaction | DDL `db/migrations/2026-10-02-automation-schedule-occurrence.sql:233` | ✅ |
| `multica.task_execution_run` | Transaction（append-only 尝试事实） | DDL `db/migrations/2026-09-30-worktree-task-execution-run.sql:89`；不可变 trigger `:293-299` | ✅ |
| `multica.task_execution_run_event` | Transaction | DDL `db/migrations/2026-09-30-worktree-task-execution-run.sql:148`；写入 `crates/star-api-rest/src/group_api/cli_sessions.rs:1439` | ✅ |
| `multica.schedule_admission_inbox` / `multica.schedule_admission_result_outbox` | Transaction | DDL `db/migrations/2026-10-10-run-owner-schedule-admission.sql:23`、`:51` | ✅ |
| `multica.project_execution_resource_reservation` | Work | DDL `db/migrations/2026-10-01-multica-run-resource-reservations.sql:303` | ✅ |
| `automation.schedule_rule_outbox`（不在本功能 W/T/M 表内，列出作为发布路径依赖） | Transaction | DDL `db/migrations/2026-10-03-automation-schedule-rule-api.sql:44` | ✅ |
| `multica.task_session_health` | Transaction | 全仓（含 `db/`）无命中；session 健康字段仅存在于纯逻辑 `crates/star-task/src/lib.rs:551-553` | ⬜ |
| `session_poison_audit` | Transaction | 全仓无代码或 DDL 命中，仅设计文档 DD-POISON §6.2 | ⬜ |
| `autopilot`、`autopilot_run`、`autopilot_rule_version` | Master / Transaction / Master | 全仓无命中（DD-AUTOPILOT §7） | ⬜ |

`multica.task_execution_run` 的唯一索引为 `uq_task_execution_run_schedule_occurrence`，列 `(tenant_id, automation_occurrence_id)`，`WHERE automation_occurrence_id IS NOT NULL`（`db/migrations/2026-09-30-worktree-task-execution-run.sql:144-146`）。同表 CHECK 要求 `automation_rule_id`、`automation_rule_version`、`automation_occurrence_id` 三者同时非空（同文件 `:137`）。

### 4.3 接口

#### 4.3.1 REST 路由

| 方法 / 路径 | 处理器 | 状态 | 证据 |
|---|---|---|---|
| `GET /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/runs` | `list_task_runs` | ✅ | `crates/star-api-rest/src/group_api/task_runs.rs:199-210`，`:211` |
| `GET /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/runs/{run_id}` | `get_task_run_detail` | ✅ | `task_runs.rs:199-210` |
| `POST /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/lifecycle` | `transition_work_item` | ✅ | 路由 `crates/star-api-rest/src/group_api/work_items.rs:264-267`；处理器 `work_items.rs:589`；端口 `work_items.rs:312`；客户端 `frontend/src/lib/group/worktreeGroupApi.ts:1042-1051` |
| `POST /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/review` | `review_work_item` | ✅ | 路由 `work_items.rs:268-270`；处理器 `work_items.rs:677-718`；客户端 `worktreeGroupApi.ts:1171-1182` |
| `POST /api/v1/engineering-runs/{run_id}/work-items/{work_item_id}/lifecycle` 与 `/review` | `transition_run_work_item`（`work_items.rs:632`）、`review_run_work_item`（`work_items.rs:720`） | 🟡 | 路由 `work_items.rs:253-259`；前端未见调用（全仓检索无命中） |
| `GET` / `POST /api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules` | `list_rules`、`create_rule` | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:336-347`；合并 `group_api.rs:821` |
| `GET` / `PUT /api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules/{rule_id}` | `get_rule`、`revise_rule` | ✅ | `schedule_rules.rs:336-347` |
| `/api/v1/group/tasks` | — | ❓ | 仅出现在 `crates/star-api-rest/src/auth/oauth/middleware.rs:338-346` 的测试路径，未找到对应处理器 |
| `/api/autopilot/*`、`/api/session-poison/*` | — | ⬜ | 全仓无对应路由 |

lifecycle 与 review 路由的方法均为 POST（`work_items.rs:266`、`:270`）；Schedule Rule 修订使用 PUT（`schedule_rules.rs:344`）。

#### 4.3.2 Rust 领域接口

| 接口 | 位置 | 状态 |
|---|---|---|
| `RunTaskCardStatus::allows`（live 生命周期转换表） | `crates/domain-work-item/src/run_task_card.rs:212-223` | ✅ |
| `RunTaskCardCommandPort`（create / transition / review） | `crates/domain-work-item/src/run_task_card.rs:513-534`；实现 `crates/infrastructure/src/run_task_card_pg.rs:313-335`；注入 `crates/star-api-rest/src/group_api.rs:387-394` | ✅ |
| `TaskStateMachine::validate` / `legal_next` | `crates/star-task/src/lib.rs:105-130` | 🟡（无调用方） |
| `ClassifyPoisonedOutput::classify`、`ClassifyPoisonedError::classify`、`SessionPoisonDetector::detect` | `crates/star-task/src/lib.rs:235`、`:255`、`:294` | 🟡（无调用方） |
| `ReviewGate::review` | `crates/star-task/src/lib.rs:360` | 🟡（无调用方） |
| `WbsTaskRow::transition`、`mark_session_poisoned`、`mark_stale_dispatch`、`mark_not_found` | `crates/star-task/src/lib.rs:598`、`:622`、`:629`、`:636` | 🟡（无调用方） |
| `materialize_schedule_window`、`validate_schedule_recurrence` | `crates/domain-automation/src/schedule.rs:1130`、`:1034` | 🟡（无生产调用，仅 `schedule_rules.rs:865` 的 `prepare_rule` 路径校验） |
| `ScheduleRunAdmissionCommandV1` / `ScheduleRunAdmissionResultV1::validate_for_command` | `schedule.rs:556`、`:715` | ✅（合同类型与校验） |
| `LoopRunBinding` | `crates/domain-agent/src/engineering_loop.rs:101-116` | 🟡（仅类型，执行循环未接入） |
| Multica CLI 调用构造 | `crates/argo-core/src/model.rs:194-210` 校验、`:285-302` 调用构造 | 🟡（`model.rs:301-302` 注释写明远端执行异步） |

#### 4.3.3 外部接口

- Multica 作为外部 CLI 的集成点在 `crates/argo-core/src/model.rs:12`（`SUPPORTED` 列表含 `multica`）、`:169-170`、`:285-302` 出现。
- `crates/agent-bridge/src/lib.rs:5` 的文档注释声称有 Multica adapter 与 AgentSession 状态同步；全仓未找到对应实现，状态 ❓。
- autopilot 的 webhook 入口与 `task_lifecycle` 类 Python 模块在基线中不存在（⬜）。

### 4.4 状态机与关键流程

#### 4.4.1 Task Card 生命周期（代码现状）

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Claimed
  Pending --> Cancelled
  Claimed --> InProgress: 同一 actor 且租约未过期
  Claimed --> Pending: 租约过期（仅在后续命令到达时惰性触发）
  Claimed --> Cancelled
  InProgress --> Completed: review_state 非 pending_review
  InProgress --> Failed
  InProgress --> Cancelled
  Failed --> Pending
  Completed --> [*]
  Cancelled --> [*]
```

该图来自 `crates/domain-work-item/src/run_task_card.rs:212-223` 与 `crates/infrastructure/src/run_task_card_pg.rs:499-531`。

评审状态（`review_state`，`run_task_card_pg.rs:618-641`）独立于生命周期：

| 当前 review_state | 命令 | 前置条件 | 结果 |
|---|---|---|---|
| none / rejected | submit | lifecycle 为 in_progress；actor 为 claimer；租约未过期 | review_state = pending_review |
| pending_review | accept | actor 不是 claimer | lifecycle = completed，review_state = accepted |
| pending_review | reject | actor 不是 claimer；reason 非空 | lifecycle = failed，review_state = rejected |

`pending_review` 状态下 `Completed` 转换被拒绝，错误码 `review_required`（`run_task_card_pg.rs:513-517`）。`star-task` 的 `PendingReview` 为第七个生命周期状态，不参与 live 路径（§6）。

#### 4.4.2 Schedule 准入流程（代码现状）

1. Rule revision 由 REST 创建或修订；写入前检查 schedule writer 角色（`require_schedule_writer`，`crates/star-api-rest/src/group_api/schedule_rules.rs:756`）并经 `authorize_run_principal`（`:667`）复验 run-as 身份。
2. 物化器 `materialize_schedule_window`（`crates/domain-automation/src/schedule.rs:1130`）为纯函数入口；生产代码中未找到调用方，Occurrence 的生成路径为 ❓。
3. Run owner 在独立事务中重授权目标，提交 `ScheduleRunAdmissionResultV1`；结果只能是 `Accepted`（附非执行态 TaskExecutionRun）或 `Rejected`（附稳定拒绝码，`schedule.rs:631-656`）。
4. 拒绝码为 `RunAsUnauthorized`、`TargetUnavailable`、`QuotaExceeded`、`PolicyRejected`、`BindingUnavailable`、`OccurrenceExpired`、`OccurrenceCancelled`（`schedule.rs:641-656`）。
5. 准入成功后，`crates/run-owner-runtime/src/schedule_admission.rs:1` 标注没有启用 executor；`schedule_admission.rs:587` 的 `Accepted` 分支仅提交 Run owner 事实。

#### 4.4.3 评审流程（代码现状）

1. 执行者提交完成（前端 “提交评审”，`page.tsx:2511-2518`）→ 后端 submit（`run_task_card_pg.rs:618-628`）→ `review_state = pending_review`。
2. 评审者通过（`page.tsx:2497-2503`）或驳回（`page.tsx:2504-2508`）；驳回原因在 UI 与后端均必填（`page.tsx:2489-2496`；`run_task_card.rs:405-409`）。
3. 通过后任务进入 completed；驳回后任务进入 failed，可通过 “重试” 回到 pending。
4. 后端不校验 commit、output、artifact 三项证据（见 FR-22-12）；评审门的三项检查只存在于 `star-task` 纯逻辑中。

### 4.5 权限与安全

| 项 | 设计要求 | 基线现状 |
|---|---|---|
| 身份 | 所有读写使用 Bearer Actor | 运行历史与规则接口以 `AuthenticatedUser(actor)` 入口（`task_runs.rs:211-215`、`schedule_rules.rs:350-355`）✅ |
| 授权范围 | Run 查询以 Worktree 与 WorkItem 为路径范围，不接受客户端 Project ID 作为授权事实 | 路径参数形式 ✅（`task_runs.rs:199-210`）；Schedule 写入使用 `authorize_run`（`schedule_rules.rs:624`）；Task Card 写入使用 `authorize_run_task_scope`（`run_task_card_pg.rs:716`）✅ |
| run-as 固定 | Schedule Rule 创建时固化不可变的 `run_as_actor_id`，触发时复验 | 字段 `crates/domain-automation/src/schedule.rs:353`；撤权拒绝码 `RunAsUnauthorized`（`schedule.rs:643`）✅；触发时复验的执行路径 ❓（无 trigger 执行器） |
| 响应缓存 | 授权查询响应 `Cache-Control: no-store` | `task_runs.rs:661-666` `no_store` 用于 `:309`、`:447` 的响应 ✅；Schedule 响应 `schedule_rules.rs:1164-1168` 使用 `private, no-store` ✅ |
| 证据正文 | 读取层不序列化任意 Event details、文件正文、prompt 或完整 transcript | ❓ 未核对投影字段 |
| Webhook | HMAC 验证，secret 不打印 | ⬜（`crates/star-api-rest/src/` 无 hmac 命中） |
| 守门 #5 | 不把 secret 写入日志与审计 | ❓ 未核对 Schedule 与 Task 审计写入路径 |

### 4.6 依赖关系

| 依赖 | 作用 | 基线状态 |
|---|---|---|
| Runtime Registry（SRS-MULTICA-RUNTIME） | run_only 的 admission 需要 runtime 在线事实 | 🟡 基线仅有 `scripts/automation/registry/*_v0_legacy.py` 与 `scripts/automation/registry/__init__.py`；`scan`、`probe`、`min_version` 的非 legacy 模块不存在（⬜） |
| Run owner（`run-owner-runtime`） | Schedule 准入与容量需求的事务事实 | 🟡（`crates/run-owner-runtime/src/outbox.rs`、`capacity_result.rs`） |
| Infrastructure readiness（`domain-infrastructure`） | Host 与集群容量预留，TaskExecutionRun 的 readiness 等待 | 🟡（`crates/domain-infrastructure/src/readiness.rs:140-143`、`:212-215`） |
| Hook 与执行 Profile（`BeforeRunAdmission`） | 准入前的策略评估 | ❓ |
| Worktree 授权与 CLI Session（`cli_sessions.rs`） | Task Card 内 CLI 的启动与 Run 关联 | 🟡 |
| `shared-task` crate | 共享 Task 投影 | 🟡（`crates/shared-task/src/lib.rs`） |
| Multica 外部 CLI（`argo-core`） | 外部 Multica Issue 的创建与发现 | 🟡（`crates/argo-core/src/model.rs`） |

### 4.7 页面设计

本功能拥有两个页面入口：`/automation`（规则列表）与 `/worktree/[id]/group`（Task Card 内的生命周期、评审与运行历史）。

### 4.7.1 /automation

- 文件: `frontend/src/app/automation/page.tsx`
- 布局: 该页面位于 `frontend/src/app/automation/`，不在 `(app)` 路由组下，不经过 `frontend/src/app/(app)/layout.tsx:49` 的 `AppShell`。侧栏由根布局提供（`frontend/src/app/layout.tsx:78` `<Sidebar />`）。顶栏与右侧栏在该路由下未提供，状态 ❓。
- 组件树:
  - `AutomationPage`（`page.tsx:27`）
    - `PageHeader`（`page.tsx:35-41`，导入自 `@/components/PageHeader`）
    - 四个统计卡 `Stat`（`page.tsx:43-48`）：Rules、Enabled、Disabled、Fired (24h)
    - `SectionTitle`（`page.tsx:50`）与规则卡片列表（`page.tsx:51-104`）；卡片展示 trigger 图标、Condition 与 Actions

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中存在规则 | 统计与卡片 | 🟡（数据来自 `useStore((s) => s.automationRules)`，`page.tsx:29`；store 字段 `frontend/src/lib/store.ts:180`，初始值为空数组 `store.ts:437`，seed 数据 `frontend/src/lib/seed.ts:521-528`） |
| 加载 | 数据请求中 | — | ⬜（无加载分支） |
| 空 | 规则数组为空 | 统计为 0，列表为空 | ⬜（无空态文案） |
| 错误 | 请求失败 | — | ⬜（无错误分支） |
| 未授权 | 无权限 | — | ❓（页面未调用授权接口） |
| 未接入 | 后端未接通 | — | ⬜（无未接入标识；seed 数据与真实数据不区分） |
| 禁用 | 规则 `enabled=false` | 卡片 `opacity-60`，Disabled 计数 | 🟡（`page.tsx:55`；`page.tsx:46`） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看规则卡片 | 有规则 | 只读展示 | store | 🟡 |
| 启用或禁用规则 | — | — | 无 | ⬜ |
| 创建或修订规则 | — | — | 后端 `schedule_rules.rs:418`、`:492` 存在，前端无调用 | ⬜ |
| 立即运行（Run now） | — | — | 无 | ⬜ |

数据: store 字段 `automationRules`，类型 `AutomationRule`；触发类型枚举 `frontend/src/types/ids.ts:986-989`（含 `schedule_cron`）。页面读取的字段包括 `enabled`、`trigger_kind`、`trigger_filter`、`condition_expr`、`actions`、`execution_count_24h`、`last_fired_at`。数据全部来自 seed，未标注为示例。

与文档设计的差距:
- 与 FR-22-15、FR-22-23 的 cron 与时区字段不对应：页面以 `trigger_kind` 展示，未读取 Schedule Rule revision。
- 与 FR-22-17 的 Run now 缺失。
- 与 FR-22-30 的规则 REST 接口未接入（后端已实现，见 FR-22-30）。
- seed 示例（如 `frontend/src/lib/seed.ts:527` 的 “Nightly audit export (cron 02:00)”）未标注为示例数据。

### 4.7.2 /worktree/[id]/group

- 文件: `frontend/src/app/worktree/[id]/group/page.tsx`；运行历史组件 `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx`。
- 布局: `frontend/src/app/worktree/layout.tsx:18` 以 `AppShell` 包裹全部 `/worktree` 子路由。顶栏、侧栏与右侧栏的细分区域由 AppShell 提供，未逐行核对（❓）。
- 组件树:
  - Worktree Group 页面组件（`page.tsx`）
    - `getTaskDisplayStatus`（`page.tsx:2447-2450`）：live 模式下 `review_state === "pending_review"` 显示为 review
    - `renderLifecycleActions`（`page.tsx:2452-2525`）：按 `lifecycle_status` 生成操作按钮，渲染评审控件与错误提示
    - `TaskRunHistoryPanel`（导入 `page.tsx:470`，挂载 `page.tsx:3114-3118`，`api` 仅在 live 模式非空）
      - `TaskRunHistoryPanel.tsx`：调用 `api.listTaskRuns`（`:92`、`:122`）与 `api.getTaskRunDetail`（`:146`），客户端 `frontend/src/lib/group/worktreeGroupApi.ts:1025-1035`；准入状态文案 `TaskRunHistoryPanel.tsx:186-207`

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（live） | `groupProjection.mode === "live"` | 生命周期按钮、评审控件、运行历史 | ✅（`page.tsx:2452-2525`；挂载 `page.tsx:3114-3118`） |
| 模拟（mock） | `groupProjection.mode !== "live"` | 生命周期与评审按钮不渲染（`page.tsx:2453` 返回 null）；运行历史 `api={null}` | 🟡（mock 模式只读） |
| 加载 | 提交生命周期命令 | 按钮文案 “提交中…”，相关按钮禁用 | ✅（`page.tsx:2480`、`:2484`，`pendingLifecycleWorkItemId`） |
| 空 | 任务没有运行 | 运行历史为空 | ❓（未核对 `TaskRunHistoryPanel.tsx` 的空态分支） |
| 错误 | 命令失败 | 行内错误提示并刷新任务状态 | ✅（`page.tsx:2522-2524`，`role="alert"`，`lifecycleError`） |
| 未授权 | 无 `work-item:read` | — | ❓（未在页面核对授权分支） |
| 未接入 | runs 在另一个 Worktree 执行 | 警告 “任务当前由另一个 Worktree 执行”，按钮禁用 | ✅（`page.tsx:2519-2521`；判定 `page.tsx:2468-2471`） |
| 禁用 | 命令进行中或跨 Worktree | 按钮 `disabled` | ✅（`page.tsx:2480`、`:2499`、`:2505`、`:2514`） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 认领（pending → claimed） | live；未跨 Worktree | lifecycle 变为 claimed | `POST` lifecycle（`worktreeGroupApi.ts:1044`）→ `transition_work_item`（`work_items.rs:589`）→ `run_task_card_command_port`（`work_items.rs:312`） | ✅ |
| 开始（claimed → in_progress） | 同上；租约未过期且为 claimer | 进入 in_progress | 同上 | ✅ |
| 取消 | 状态允许 | cancelled | 同上 | ✅ |
| 失败 | in_progress | failed | 同上 | ✅ |
| 重试（failed → pending） | failed | pending | 同上 | ✅ |
| 完成 | in_progress 且 `review_state !== pending_review` | completed | 同上 | ✅（pending_review 时后端亦拒绝，`run_task_card_pg.rs:513-517`） |
| 提交评审 | in_progress 且未 pending_review | `pending_review` | `POST` review（`worktreeGroupApi.ts:1171-1182`）→ `review_work_item`（`work_items.rs:677`） | ✅ |
| 通过评审 | pending_review；actor 非 claimer | completed | 同上 | ✅ |
| 驳回评审 | pending_review；actor 非 claimer；原因非空 | failed | 同上 | ✅ |
| 查看运行历史 | 选中任务 | 列表与详情 | `GET runs`（`worktreeGroupApi.ts:1025-1029`）、`GET runs/{run_id}`（`:1031-1035`）→ `task_runs.rs:199-210` | ✅ |

数据: `groupProjection`（mode、`projectWorkItems`）；每个 work item 字段包括 `lifecycle_status`、`lifecycle_version`、`review_state`、`active_worktree_id`、`status`、`key`、`id`，后端投影 `claim_expires_at` 见 `crates/star-api-rest/src/group_api/work_items.rs:1123`。`TaskRunSummary` 字段包括 `admission_state`（`provisional` / `confirmed` / `compensated` / `started`）、`admission_attempt`、`created_at`、`started_at`（`worktreeGroupApi.ts:699-703`）。

与文档设计的差距:
- 与 FR-22-02 的 30 秒认领超时回收缺失后台作业；只在后续命令时惰性回收（FR-22-02）。
- 与 FR-22-12 的后端三项证据校验缺失（FR-22-12）。
- 与 FR-22-11 的 poison 审计缺失（FR-22-11）。
- 与 FR-22-07、FR-22-10 的 poison 标记与 fresh session 无 UI 与派发集成（SRS-MULTICA-TASK TK-3 FR-15 的 poisoned 徽标缺失）。
- 与 FR-22-03 的 failed 与 cancelled 区分：后端以不同终态持久化（`run_task_card.rs:192-195`），UI 以不同按钮呈现，两者一致。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Task Card 生命周期（live 六态与评审） | `crates/domain-work-item/src/run_task_card.rs` | ✅ | 状态 `:183-196`；转换 `:212-223`；评审状态 `:281-290`；命令校验 `:353-416` |
| Task Card 生命周期持久化（live） | `crates/infrastructure/src/run_task_card_pg.rs` | ✅ | 转换 `:467-560`；评审 `:584-650`；惰性租约回收 `:526-528`；审计 `:1035-1080` |
| lifecycle 与 review REST | `crates/star-api-rest/src/group_api/work_items.rs` | ✅ | 路由 `:253-270`；处理器 `:589`、`:632`、`:677`、`:720`；校验 `:1089`；合并 `crates/star-api-rest/src/group_api.rs:816` |
| 生命周期与评审前端 | `frontend/src/app/worktree/[id]/group/page.tsx` | ✅ | `:2447-2525`（live 模式） |
| 运行历史 REST | `crates/star-api-rest/src/group_api/task_runs.rs` | ✅ | `:199-215`、`:502-517`、`:661-666`；测试 `:690-698` |
| 运行历史面板 | `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx` | ✅ | `:92`、`:122`、`:146`、`:186-207` |
| Schedule Rule REST | `crates/star-api-rest/src/group_api/schedule_rules.rs` | ✅ | 路由 `:336-347`；处理器 `:350`、`:403`、`:418`、`:492`；写入角色 `:756`；合并 `group_api.rs:821`；无前端消费方 |
| Schedule 合同与物化纯函数 | `crates/domain-automation/src/schedule.rs` | 🟡 | 类型 `:202-506`；准入 `:556-661`；物化 `:1034`、`:1130`；文件头声明不含内存调度器（`:4-5`） |
| 准入持久化（Run owner） | `crates/run-owner-runtime/src/schedule_admission.rs`、`outbox.rs` | 🟡 | `schedule_admission.rs:1` “No executor is enabled.”；`schedule_admission.rs:587`；`outbox.rs:122-138`、`:213-227` |
| 容量需求与准入结果 | `crates/run-owner-runtime/src/capacity_result.rs` | 🟡 | 写入 `:542-560`；校验 `:589-592` 起 |
| 原生需求消费者 | `crates/infrastructure/src/native_demand_consumer.rs` | 🟡 | `:91-92` 明确不启动 executor |
| TaskExecutionRun 身份与 DDL | `crates/domain-infrastructure/src/lib.rs`；`db/migrations/2026-09-30-worktree-task-execution-run.sql` | 🟡 | `lib.rs:484-485`；DDL `:89`、`:144-146`；生产 INSERT 未在 run-owner 中找到 |
| LoopRunBinding 类型 | `crates/domain-agent/src/engineering_loop.rs` | 🟡 | `:101-116`；执行循环未接入 |
| CLI Session 与 Run 关联 | `crates/star-api-rest/src/group_api/cli_sessions.rs` | 🟡 | `:316`、`:1439`、`:1659`、路由 `:458` |
| Multica 外部 CLI 调用 | `crates/argo-core/src/model.rs` | 🟡 | `:12`、`:194-210`、`:285-302` |
| Multica adapter 声明 | `crates/agent-bridge/src/lib.rs` | ❓ | `:5` 文档注释；全仓未找到实现 |
| 任务生命周期纯逻辑（副本） | `crates/star-task/src/lib.rs` | 🟡 | 七态 `:42-57`；转换 `:66-77`；无调用方 |
| 404 标记、poison 分类、review gate 纯逻辑 | `crates/star-task/src/lib.rs` | 🟡 | `:134-180`、`:187-305`、`:313-360`、`:636-651`；无调用方 |
| WbsTaskRow 与 SharedTask 转换 | `crates/star-task/src/lib.rs`、`crates/shared-task/src/lib.rs` | 🟡 | `:654-660` |
| 自动化规则页 | `frontend/src/app/automation/page.tsx` | 🟡 | 只读，数据来自 store；见 §4.7.1 |
| autopilot 模块与表 | `scripts/automation/autopilot/`、`/api/autopilot/*` | ⬜ | 路径与符号检索无命中 |
| session poison 派发与持久化 | `scripts/automation/session_poison/`、`session_poison_audit` | ⬜ | 路径与符号检索无命中 |
| Python 任务生命周期模块 | `scripts/automation/task_lifecycle/`、`wbs_migrate_v33.py` | ⬜ | 路径检索无命中 |
| webhook 触发与 HMAC | — | ⬜ | 无对应代码 |
| Runtime Registry（依赖） | `scripts/automation/registry/` | 🟡 | 仅 `*_v0_legacy.py` 与 `__init__.py`（`scripts/automation/registry/__init__.py`），设计模块不存在 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| `star-task` 七态状态机与 live 六态实现并存，`star-task` 无调用方（FR-22-01、FR-22-12） | 生命周期规则存在两份，`PendingReview` 为第七态，行为可能分叉 | 删除 `star-task` 中与 live 重复的生命周期与 review gate 逻辑，或将 `ReviewGate` 接入 `review_on_connection`（`run_task_card_pg.rs:584`） |
| 评审三项证据（commit、output、artifact）未在 live 评审路径执行（FR-22-12） | 无证据的完成可被放行 | 在 `review_on_connection` 的 accept 分支前调用证据校验，缺证据时返回拒绝码 |
| 认领租约无后台回收作业，仅惰性回收（FR-22-02） | 认领后未开始的任务在无后续命令时持续占用 claim | 增加周期性回收作业，回收事件写入 `multica.task_lifecycle_audit` |
| session poison 分类未接入派发与持久化（FR-22-07、FR-22-10、FR-22-11） | 坏 session 仍可能被 resume | 在 Runtime 启动 session 前调用 `SessionPoisonDetector`，标记后走 fresh session；按 DD-POISON §6.2 新建 `session_poison_audit` |
| stale dispatch 与 404 标记无生产写入方（FR-22-05、FR-22-06） | 派发结果不可信时无法拦截 | 在 verify 回调或 collect_output 之后写入标记并阻止自动重派 |
| TaskExecutionRun 的生产创建路径未在 run-owner 中定位（FR-22-25） | 准入后的非执行态 Run 来源不可核实 | 核对 `schedule_admission.rs` 的 Accepted 分支是否经 SQL 函数写入，补齐或引用其 INSERT |
| autopilot 的 execution_mode、Run now、60 秒去重未实现（FR-22-17、FR-22-18、FR-22-20、FR-22-22） | 定时任务无法选择 create_issue 或 run_only，重复触发可能产生多个 Run | 在 Schedule Rule 上补 execution_mode 与 Run now；60 秒去重需明确是否保留，或以时隙唯一键替代并在 SRS 中裁定 |
| runtime 离线没有准入拒绝码（FR-22-19） | run_only 语义无法表达 | 在 `ScheduleAdmissionRejectionCodeV1` 增加 runtime 离线码，并同步 Run owner 与版本号 |
| webhook 触发与 HMAC 未实现（FR-22-16、FR-22-24） | 外部事件无法触发派发 | 设计 secret 存储（SRS-AUTOPILOT §8 #6），实现端点与 HMAC 校验 |
| Schedule Rule 无前端消费方，`/automation` 为 seed 只读（FR-22-30、§4.7.1） | 规则不可在界面创建或管理，页面数据可能被误认为真实 | 接入 `schedule-rules` REST 与前端表单，或在页面明确标注示例数据 |
| TaskExecutionRun 执行器未启用（FR-22-26） | 准入后的任务无法执行 | 在容量、绑定、授权与 Runtime 复验后启用 executor，属于执行域的独立里程碑 |
| Runtime Registry 仅有 legacy 脚本（§4.6） | admission 的 runtime 在线事实无可用来源 | 在 Runtime 相关功能中落地 scan 与 probe，并在此引用 |
| 设计文档引用的部分 DDL 与唯一索引仅在迁移中存在，与运行时调用未逐一对应（FR-22-14、FR-22-23） | 表结构与代码的对应关系未完整证实 | 对照 `db/migrations/` 中 `automation.*`、`multica.*` 表与对应 Rust 写入路径逐表核对 |
| DD-SHARED-TASK §7 称 R9 阶段 1 不实装，但基线中存在 `shared-task` crate 与转换实现（FR-22-31） | 文档与代码状态不一致 | 修订 DD-SHARED-TASK 的状态段，以代码为准 |

## 7. 验收与测试

| 测试 | 位置 | 验证内容 | 基线中的状态 |
|---|---|---|---|
| star-task 单元测试 | `crates/star-task/src/lib.rs:720-1019`（`#[cfg(test)] mod tests` 自 `:720`） | 状态转换合法性、404 四类检测、poison 分类与 320 字符上限、Codex 专属原因、review gate 检查、WbsTaskRow 标记与映射 | 存在；未运行 |
| domain-work-item 生命周期测试 | `crates/domain-work-item/src/run_task_card.rs` 的测试模块（❓，未逐行核对） | live 命令校验与转换 | ❓ |
| task_runs 单元测试 | `crates/star-api-rest/src/group_api/task_runs.rs:690-698` | `schedule_admission_state` 的确认事件判定 | 存在；未运行 |
| Schedule 路由测试 | `crates/star-api-rest/src/group_api/schedule_rules.rs:1836-1840`、`:1894-1895`、`:1964-1967` | 集合路径、规则读写路由 | 存在；未运行。`unimplemented!` 位于 `:1278`、`:1319` 的测试辅助中，不属于生产路径 |
| 准入 PostgreSQL 测试 | `crates/run-owner-runtime/tests/schedule_admission_pg.rs` | 准入事务、补偿、TaskExecutionRun 计数 | 需要 PostgreSQL，未运行 |
| 容量结果 JetStream 测试 | `crates/run-owner-runtime/tests/capacity_result_jetstream_pg.rs` | 容量需求与结果的一致性 | 需要 PostgreSQL 与 JetStream，未运行 |
| domain-automation 合同测试 | `crates/domain-automation/src/schedule.rs` 的测试模块（`:1898` 起） | 版本、时隙、租约 fence、`validate_for_command` | 存在；未运行 |
| 前端 worktree group API 测试 | `frontend/src/lib/group/__tests__/worktreeGroupApi.test.ts:620-643` | `listTaskRuns` 参数与限制 | 存在；未运行 |
| 前端页面测试 | `frontend/src/app/automation/`、`TaskRunHistoryPanel.tsx` | 页面渲染与运行历史展示 | ❓（全仓未检索到对应测试文件） |

已核实：

- star-task 纯逻辑存在且有单元测试覆盖（代码与测试位置见上表）；其调用方在全仓（`crates/`、`frontend/src`、`scripts/`）中为零。
- live 生命周期与评审的转换、租约、评审互斥规则存在于 `run_task_card.rs` 与 `run_task_card_pg.rs`（§4.4.1）。
- lifecycle、review、运行历史与 Schedule Rule 的 REST 路由已注册；运行历史与评审的前端客户端已调用。
- Schedule 准入的 executor 未启用，有源码注释与文件头声明为证据。

未核实或未覆盖：

- 核对只读取源码与 SQL 迁移，没有运行任何测试，所有测试的通过状态均未确认。
- 认领超时回收的后台作业、poison 派发、stale dispatch 写入、webhook、autopilot 模式与 Run now 均无测试。
- TaskExecutionRun 在 Accepted 分支中的生产写入路径未定位（FR-22-25）。
- `domain-work-item` 生命周期测试与前端页面测试的存在性未逐一核对。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/requirements/SRS-MULTICA-TASK-001.md` | 生命周期状态、claim 与 30 秒超时、404 分类、poison 标记、review gate、WBS schema、9F4I 状态（BI 消费与任务执行 fail closed） | 与 `star-task` 的第七态 `PendingReview` 不一致；与 live 实现（独立 review_state）一致 | 生命周期语义以独立 `review_state` 为准（FR-22-01）；`star-task` 的第七态视为待收敛的副本 |
| `docs/design/BD-MULTICA-TASK-001.md` | 组件边界、命令表、W/T/M 分类、poison 与 404 流程、Schedule 数据模型与 9F3 状态文本 | 9F3 文本称没有生产 Rule 写 API、producer capability 不可用；代码中存在 `create_rule` 与 `revise_rule`，并有 `require_schedule_writer` 角色检查 | 代码中的路由与角色检查为事实（FR-22-30）；producer capability 的门控未核实（❓） |
| `docs/design/DD-MULTICA-TASK-001.md`（读取 §0、§3 标题、§14.7 及其子节） | TaskExecutionRun 追加式事实、`run_origin`、occurrence 唯一索引、Run 查询路径、准入快照 | §3 的 Python 类设计在基线中不存在；§8 至 §13 的 API 与 DDL 仅读取标题 | 以 Rust 实现与 SQL 迁移为事实；Python 设计标为 ⬜；§8 至 §13 视为未完整核对 |
| `docs/requirements/SRS-MULTICA-AUTOPILOT-001.md` | AP-1 至 AP-5 的需求，NFR，已知缺口 | 基线中没有 autopilot 实体，只有 Schedule 模型 | 保留需求并逐项标注状态；以 Schedule 模型承载（§4.1） |
| `docs/design/DD-MULTICA-AUTOPILOT-001.md` | 模块布局、类、状态机、表、API | 模块与路由在基线中不存在；表 DDL 未在 `db/migrations/` 中出现 | 标为 ⬜；定时规则的 REST 以 `schedule-rules` 为准 |
| `docs/requirements/SRS-MULTICA-POISON-001.md` | PS-1 至 PS-3，需求，分类规则 | 分类逻辑与代码一致；派发、持久化、审计未接入 | 分类为 ✅，派发与持久化为 ⬜ |
| `docs/design/DD-MULTICA-POISON-001.md` | 分类类、`PoisonDetector`、`session_poison_audit` DDL、两个 API | 实现为 Rust `star-task`；`session_poison_audit` 与 `/api/session-poison` 未找到 | 实现以 Rust 为准；DDL 与 API 标为 ⬜ |
| `docs/requirements/SRS-MULTICA-RUNTIME-001.md` | 未深入读取，仅通过 SRS-AUTOPILOT 与 DD-RUNTIME 的引用确认其为准入依赖 | — | 排除在本功能之外，作为依赖在 §4.6 引用，列入 §6 |
| `docs/design/DD-MULTICA-RUNTIME-001.md` | 仅读取头部元数据与章节结构 | 基线中 Runtime 设计模块仅有 legacy | 排除在本功能之外，作为依赖引用 |
| `docs/design/DD-SHARED-TASK-001.md` | 共享 schema、5 态、三视图映射、§7 已知缺口 | §7 称 R9 阶段 1 不实装，但基线中存在 `shared-task` crate 与转换实现 | 以代码为准记录投影已存在（FR-22-31）；三视图 UI 标为 ⬜（FR-22-32） |
| `docs/adr/0026-multica-patterns-borrow.md` | 设计来源 | 未作为功能事实读取 | 排除；不作为事实来源 |
| `docs/automation-design.md` | 自动化脚本范式 | 未作为功能事实读取 | 排除；不作为事实来源 |
| `crates/star-task/src/lib.rs` | 状态机、分类、review gate、WbsTaskRow、SharedTask 转换 | 无调用方 | 作为纯逻辑事实来源，标 🟡 |
| `crates/domain-work-item/src/run_task_card.rs`、`crates/infrastructure/src/run_task_card_pg.rs` | live 生命周期六态、review_state、租约、评审互斥 | — | 作为 live 生命周期的事实来源 |
| `crates/domain-automation/src/schedule.rs`、`crates/domain-automation/src/lib.rs` | Schedule 合同类型、准入命令与结果、拒绝码、物化函数；`lib.rs:836` 为每规则限流 | 文件头声明不含内存调度器与 worker；`lib.rs:836` 与 FR-22-22 的去重窗口语义不同 | 作为合同事实来源 |
| `crates/run-owner-runtime/src/schedule_admission.rs`、`outbox.rs`、`capacity_result.rs` | 准入与容量持久化、TaskExecutionRun 范围校验 | 文件头声明没有启用 executor；生产 INSERT 未定位 | 作为事实来源 |
| `crates/infrastructure/src/native_demand_consumer.rs` | 需求消费与 fail-closed 说明 | 无 | 作为事实来源 |
| `db/migrations/2026-09-29-worktree-group-phase-2c.sql`、`2026-09-30-worktree-task-execution-run.sql`、`2026-10-01-multica-run-resource-reservations.sql`、`2026-10-02-automation-schedule-occurrence.sql`、`2026-10-03-automation-schedule-rule-api.sql`、`2026-10-10-run-owner-schedule-admission.sql` | 表 DDL、唯一索引、不可变 trigger | 未逐列核对与 Rust 写入的一致性 | 作为 DDL 事实来源 |
| `crates/star-api-rest/src/group_api/task_runs.rs`、`schedule_rules.rs`、`work_items.rs`、`cli_sessions.rs`、`group_api.rs` | 路由、处理器、合并、CLI 关联、no-store 响应 | 路由表方法绑定已逐条核对 | 作为事实来源 |
| `crates/argo-core/src/model.rs`、`crates/agent-bridge/src/lib.rs`、`crates/domain-agent/src/engineering_loop.rs` | Multica CLI 调用构造、Multica adapter 声明、LoopRunBinding | agent-bridge 的声明无实现 | argo-core 为事实；agent-bridge 标为 ❓ |
| `frontend/src/app/worktree/[id]/group/page.tsx`、`TaskRunHistoryPanel.tsx`、`frontend/src/lib/group/worktreeGroupApi.ts` | 生命周期与评审控件、运行历史面板与客户端 | 仅 live 模式可用 | 作为事实来源 |
| `frontend/src/app/automation/page.tsx`、`frontend/src/lib/store.ts`、`frontend/src/lib/seed.ts`、`frontend/src/types/ids.ts` | 规则页、seed 数据、触发类型 | 数据为 seed，未标注 | 页面为 🟡；seed 不作为真实数据证明 |
| `frontend/src/app/tasks/components/SpawnSubtaskModal.tsx`、`frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts` | TMO 子任务派生入口 | 属于 LangGraph TMO 功能，不在本功能页面范围 | 排除，不纳入 §5 |
| 含 “poisoned” 字样的 `crates/bi-owner-runtime`、`crates/domain-agent/src/queue.rs`、`crates/domain-local-runtime` 等 | 锁中毒（lock poisoned）与任务事件隔离（quarantine） | 与 session 毒性无关 | 排除 |
