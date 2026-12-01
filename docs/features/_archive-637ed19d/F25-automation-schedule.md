# F25 自动化与调度 API

> 状态摘要: Run 级 Schedule Rule 管理 REST（list、get、create、revise，无删除）已挂载到生产 REST 二进制，并带 PostgreSQL 持久化与 run-as 授权查询；物化、认领、准入、Infrastructure 容量与原生传输均以库级实现或契约存在，尚无生产 worker 或消费者组合，执行链路保持关闭。事件式 Automation 规则仅有 domain 内存实现，`/automation` 页面读取从未被写入的 store 切片。
> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

让已授权的 Project 成员在一个 Engineering Run 之下，为该 Run 的当前 Worktree 与 Task Card 配置可版本化的周期性自动化规则（Schedule Rule）。每个规则修订固定 execution Profile、有效 HookSet、IANA 时区、DST 与重试策略；每次无人值守的触发、重试与恢复都要求 run-as 主体在当时仍具备 Project 与 Run 的写入授权。另有一条独立的事件式 Automation 规则模型（触发器、条件、动作），作为设计目标保留。

### 1.2 范围内 / 范围外

范围内:

- Schedule Rule 的 REST 管理接口与 PostgreSQL 持久化（`automation.schedule_rule_*`）。
- Occurrence 物化、认领、租约与 fence、Run 准备、确认与补偿的 owner 事务。
- Infrastructure 容量需求的 v2 契约，以及 Infrastructure owner 侧的准入与 outbox 状态机。
- 事件式 Automation 规则的 domain 模型与内存执行器。
- 入口界面: `/automation` 页面、`/settings?tab=automation` 面板、Run 历史中的准入状态显示。

范围外:

- Run 启动、executor、Runtime sandbox、原生 Hook 求值与独立验证。这些属于执行闭环，由 F25 之外的功能负责，本文仅标注其门禁状态。
- Multipass 与 K3s 生命周期、Host Infrastructure Manager。
- BI 与 Benchmark 指标。
- Task Card CLI 执行闭环。
- `crates/star-scheduler`（甘特与 CPM 计算库，与本功能无关，见第 8 节）。

## 2. 用户与场景

| 角色 | 与本功能的关系 | 主要场景 |
|---|---|---|
| Project 成员（tenant_admin、project_admin、developer） | 创建与修订 Schedule Rule | 为当前 Run 的 Worktree 与 Task 设置 cron 规则；通过修订停用规则 |
| Project 成员（viewer 或只读角色） | 读取规则 | 查看当前 Run 下的规则列表与单条规则 |
| run-as 主体（规则创建者的不可变身份） | 未来无人值守触发的授权主体 | 创建者撤权后，触发、重试与恢复必须失败关闭 |
| 管理者 | 停用规则 | 创建者撤权后仍可停用规则（SCHED-API-014） |
| Schedule owner | 物化 occurrence、认领租约、写入准入请求 | 尚无生产组合 |
| Run 所有者 | 准备、确认、补偿派生的 Run | 尚无生产组合 |
| Infrastructure owner | 校验并预留 Host 与 cluster 容量 | 尚无生产组合 |
| 操作者 | 在 worktree 的 Run 历史中看到准入状态 | 查看 provisional、confirmed、compensated、started |
| 产品用户 | 在 `/automation` 查看事件式规则 | 当前页面为空 |

## 3. 需求

优先级由本文按 SRS 的阶段顺序划分: P0 为规则管理与执行门禁，P1 为下游 owner 消费与事件式规则，P2 为界面与观测。状态以代码为准，依据为 file:line（以 `637ed19d` 为基线）。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-25-01 | 规则路由嵌套于 Project 与 Engineering Run 之下，每个请求都执行 Run 授权（SCHED-API-001） | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:336-347`（路由）；`:350-416`、`:418-490`、`:492-593` 各 handler 调用 `authorize_run`；`:667-724` 查询 Project 角色绑定与 Run 角色绑定 |
| FR-25-02 | 读取要求 `work-item:read`，写入要求 `work-item:write`，且写入角色限于 tenant_admin、project_admin、developer（SCHED-API-002） | P0 | ✅ | `schedule_rules.rs:595-621`（`require_scope` 于 `:601`）；`:756-761`（`require_schedule_writer`） |
| FR-25-03 | 创建与修订在同一事务内解析当前未归档 Worktree、Run 绑定、Task 与 Worktree 的链接，以及 Profile 与 HookSet（SCHED-API-003） | P0 | ✅ | `schedule_rules.rs:763-862`（目标查询使用 `FOR SHARE OF w,p,b,m,l`）；调用 `group_api/execution_catalogs.rs` 的当前执行快照 |
| FR-25-04 | 每个修订固定 parser 与 tzdb 版本、DST 与重叠策略、重试与截止边界，并在提交前校验 cron 与时区（SCHED-API-004） | P0 | ✅ | `crates/domain-automation/src/schedule.rs:191-193`（版本常量）；`:202-229`（`ScheduleTargetV1::validate`）；`:345-386`（修订类型与校验）；`:1034-1044`（`validate_schedule_recurrence`）；`schedule_rules.rs:464`、`:562`（提交前调用） |
| FR-25-05 | 修订使用 `expected_current_version` 做 CAS，关闭旧版本并插入后继版本，不提供删除（SCHED-API-005） | P0 | ✅ | `schedule_rules.rs:521-535`（`FOR UPDATE` 与版本比较，冲突返回 `schedule_rule_version_conflict`）；`:564-575`（`valid_to=now()` 关闭旧版本）；`:336-347` 无 DELETE 路由 |
| FR-25-06 | 创建与修订必须携带 `Idempotency-Key`，同一 actor 与 scope 的请求精确重放，同键异体返回 409（SCHED-API-006） | P0 | ✅ | `schedule_rules.rs:1126-1139`（头部校验）；`:1010-1031`（事务级 advisory lock）；`:1033-1087`（重放与 `idempotency_key_reused`，`:1086`）；`:1103-1124`（保存） |
| FR-25-07 | 规则 Master、审计事实与 Outbox 事件同事务提交；审计与 Outbox 表启用 FORCE RLS（SCHED-API-007） | P0 | 🟡 | 同事务提交：`schedule_rules.rs:874-914`（`persist_revision`）、`:916-981`（`record_rule_event`）、`:488`、`:591`（commit）；FORCE RLS：`db/migrations/2026-10-02-automation-schedule-occurrence.sql:401-437`、`2026-10-03-automation-schedule-rule-api.sql:98,129`。append-only 与 SCD2 守卫的迁移位置未逐行核对（❓） |
| FR-25-08 | 分页与请求体有显式上限，认证响应为 `private, no-store` 并 `Vary: Authorization`（SCHED-API-008） | P1 | ✅ | `schedule_rules.rs:273`（`MAX_RULE_PAGE=100`）、`:359-360`（页参数校验）、`:346`（16 KiB 请求体上限）、`:1164-1172`（`private_response`）、`:1175-1177` |
| FR-25-09 | 幂等记录 24 小时过期；匹配的过期键先删除，无关过期记录每次最多清理 64 行（SCHED-API-009） | P1 | ✅ | `schedule_rules.rs:274`（保留 24 小时）；`:1040-1052`（精确键删除）；`:1055-1066`（`LIMIT 64`，`:1058`）；`:1121`（写入过期时间） |
| FR-25-10 | 禁用规则持久化，但不产生 occurrence，也不授权 worker 执行（SCHED-API-010） | P1 | 🟡 | 持久化：`schedule_rules.rs:874-914`；禁用时跳过 run-as 复验：`:447`、`:537`；“禁用规则不可物化”由 `schedule.rs:1644` 的测试覆盖；生产物化调用者缺失（见 FR-25-20） |
| FR-25-11 | 创建者派生不可变 `run_as_actor_id`，请求体不接受该字段；初始修订与 `changed_by` 一致；修订沿用锁定行的主体（SCHED-API-011） | P0 | ✅ | `schedule_rules.rs:292-307`（`RuleWriteBody` 使用 `deny_unknown_fields`，无 run-as 字段）；`:459`（创建时取 `actor.user_id`）；`:521-523`（修订读取锁定行的 `run_as_actor_id`）；`:891`、`:911`（INSERT 同时写 `run_as_actor_id` 与 `changed_by`）。DB 守卫见 `db/migrations/2026-10-04-schedule-run-as-actor.sql`（守卫细节 ❓） |
| FR-25-12 | 每次无人值守触发、重试与恢复都按固定 run-as 主体复验当前 Project、Run 与任务归属，撤权或事实不可用时失败关闭，且不创建 TaskExecutionRun（SCHED-API-012, 024, 034, 035） | P0 | 🟡 | 复验链存在：`crates/run-owner-runtime/src/schedule_admission.rs:600-660`（依次复验 catalog、Profile 与 HookSet、任务绑定、目录与绑定），`:622-627` 为任务归属；REST 侧 `schedule_rules.rs:648-665` 与 `:726-754`。无触发、重试或恢复调用者（见 FR-25-22） |
| FR-25-13 | 启用或修订为启用状态时，在同一事务内复验 run-as 主体的 Project 与 Run writer 授权；Run 带远端 Branch 时才复验 Branch（SCHED-API-014） | P0 | ✅ | `schedule_rules.rs:447-449`、`:537-545`（启用时调用 `authorize_schedule_run_as`）；`:648-665`；`:726-754`（SQL 中 `r.branch_id IS NULL OR (...)`）；`db/migrations/2026-10-21-schedule-hostless-run-authorization.sql` |
| FR-25-14 | Project、Branch、Run 的 ACL 变更与规则授权复验共享 tenant+Project 事务锁（SCHED-API-015） | P0 | 🟡 | 锁调用：`schedule_rules.rs:678-697`（`SELECT multica.lock_schedule_run_as_authorization`，`:682`）；函数定义：`db/migrations/2026-10-05-schedule-run-as-acl-lock.sql`。ACL 变更触发器与运行时角色只读权限未逐行核对（❓） |
| FR-25-15 | Run 无远端 Branch 时，规则可配置并校验；Branch 只能来自已授权的 Run 范围，不由 Worktree 推断（SCHED-API-046） | P0 | ✅ | `schedule_rules.rs:829`（`branch_id: run_scope.branch_id`）；`:726-754`（Branch 可为空）；`crates/domain-automation/src/schedule.rs:1434-1488` 的测试覆盖无 Branch 的目标 |
| FR-25-16 | Schedule 准入的命令、结果与决议为带 schema 版本的严格 JSON 合同，上限 16 KiB，未知字段与超限失败关闭（SCHED-API-029） | P1 | 🟡 | `crates/domain-automation/src/schedule.rs:542-545`（schema 版本与 16 KiB 上限）、`:556-640`（命令）、`:661-748`（结果）、`:774-860`（决议）、`:899-917`（有界编解码）；消费者见 FR-25-19 |
| FR-25-17 | Run 的准入尝试序号、provisional 与 started 投影，以及稳定游标（SCHED-API-031） | P1 | ✅ | `crates/star-api-rest/src/group_api/task_runs.rs:135`（`admission_attempt`）；`:259`、`:363`（SQL 别名 `automation_admission_attempt AS admission_attempt`）；`:268-275`、`:372-375`（`COALESCE(started_at, created_at)` 游标）；`:502-515`（`schedule_admission_state`）；`:201-208`（路由） |
| FR-25-18 | Run 所有者的准备（非执行态 TaskExecutionRun、pending reservation、Outbox）、确认与补偿，并在确认后发布 Infrastructure demand（SCHED-API-013, 039, 040, 041, 016） | P0 | 🟡 | `crates/run-owner-runtime/src/schedule_admission.rs:175-215`（store）、`:194-198`（`ScheduleAdmissionTransaction`）、`:211`（确认）、`:356`（补偿）、`:502`（`prepare_and_commit`）、`:512`（`revalidate_project_capacity`）；`crates/run-owner-runtime/src/admission_receive.rs:45-61`；`crates/run-owner-runtime/src/lib.rs:126-131` 导出。无生产调用者 |
| FR-25-19 | Schedule owner 写入请求、接收结果、写 link 与 confirmation，并与 Run 结果消费协议对接（SCHED-API-013, 042, 043） | P0 | 🟡 | `crates/star-pg-adapter/src/repository/automation_schedule.rs:168`（`persist_admission_request`）、`:212`（`resolve_admission_result`）；接收调用 `crates/star-pg-adapter/src/repository/admission_receive.rs:32`。无生产 producer 组合 |
| FR-25-20 | 按 occurrence 认领、续租、fence、重试与终态推进 dispatch，并保留终态记录（SCHED-API-012, 042） | P0 | 🟡 | `automation_schedule.rs:385`（`claim_due_occurrences`）、`:470`（`heartbeat`）、`:518`（`record_failure`）、`:646`（`finish`）、`:706`（`purge_expired_dispatch_rows`）；非测试代码无调用者 |
| FR-25-21 | 按 cron、时区、DST 与 misfire 策略确定性物化 UTC occurrence（SCHED-API-004, 047 的物化部分） | P0 | 🟡 | `crates/domain-automation/src/schedule.rs:1130`（`materialize_schedule_window`）、`:1211-1300`（DST 与 gap 处理）；`automation_schedule.rs:287`（`persist_materialization_batch`）。调用者仅见测试（`crates/star-pg-adapter/tests/schedule_postgres.rs:340`） |
| FR-25-22 | 无人值守 trigger、retry 与 resume 的 worker 循环 | P0 | ⬜ | 非测试代码中未见定时循环调用 `claim_due_occurrences` 或 `materialize_schedule_window`；`crates/domain-automation/src/schedule.rs:1-5` 明确声明不含 in-memory scheduler 或 worker |
| FR-25-23 | 无远端 Branch 的 occurrence 快照确定性物化，并幂等持久化（SCHED-API-047） | P1 | 🟡 | 测试：`crates/domain-automation/src/schedule.rs:1489-1518`；快照迁移：`db/migrations/2026-10-24-schedule-branchless-occurrence.sql`；物化器无生产调用者 |
| FR-25-24 | 准入前校验 Profile、HookSet、Provider/Skill/Grant 目录的当前版本与摘要，并核对 Project 同一配额的当前占用（SCHED-API-036, 037, 038） | P0 | 🟡 | `crates/run-owner-runtime/src/schedule_admission.rs:512`（`revalidate_project_capacity`）、`:604-619`（catalog 与 Profile/HookSet 复验）；`crates/run-owner-runtime/src/schedule_policy.rs:32`、`schedule_capacity.rs`、`schedule_catalog.rs`（模块已声明于 `lib.rs:110-113`）。无生产调用者 |
| FR-25-25 | Infrastructure v2 binding、demand 与 capacity 契约：精确 cluster ID 与 generation、双容量维度、DNS label、预算与截止（SCHED-API-017） | P0 | 🟡 | `crates/domain-infrastructure/src/lib.rs:3-8`（类型索引：`ProviderKind`、`ClusterPlacementPolicyV1`、`KubernetesDnsLabel`、`ExecutionResourceBudgetV1`、`RunInfrastructureBindingSnapshotV2`、`HostInfrastructureDemandV2`）；`crates/domain-infrastructure/src/capacity.rs`（`evaluate_infrastructure_capacity_candidate`，类型索引见 `lib.rs:16-25`）。无生产 producer |
| FR-25-26 | Infrastructure readiness 证据校验：绑定 demand、Host 与 cluster 预留、K3s、CRI、sandbox 与 30 秒新鲜度（SCHED-API-018） | P0 | 🟡 | `crates/domain-infrastructure/src/readiness.rs`（`validate_infrastructure_execution_readiness`，声明见 `lib.rs:9-15`）。证据生产者未见实现（见 FR-25-35） |
| FR-25-27 | Infrastructure owner 的最小权限与 Provider Profile 持久化：NOLOGIN 权限组、Profile 修订不可变并由 owner 复验摘要，容量请求由 Profile 派生（SCHED-API-019, 022） | P0 | 🟡 | `db/migrations/2026-10-08-infrastructure-owner-runtime-grants.sql`；`db/migrations/2026-10-07-infrastructure-capacity-owner-schema.sql`；`crates/domain-infrastructure/src/capacity.rs`（`InfrastructureProviderProfileRevisionV1`）。目标库部署与应用身份（❓） |
| FR-25-28 | Infrastructure owner 的 Inbox 接收、双容量原子准入、outbox 投递与保留（SCHED-API-020, 021, 024） | P0 | 🟡 | `crates/infrastructure/src/infrastructure_owner_admission.rs:4-8`（`PostgresInfrastructureOwnerAdmission`）、测试门 `:857`；`infrastructure_owner_inbox.rs`、`infrastructure_owner_outbox_delivery.rs`（模块见 `crates/infrastructure/src/lib.rs:407-415`）。无生产组合 |
| FR-25-29 | Reservation 过期事件由 Run owner 幂等消费，且不得隐式重试或恢复 occurrence（SCHED-API-023） | P1 | 🟡 | `crates/run-owner-runtime/src/capacity_result.rs:807`、`:855`、`:940`（`capacity_expired` 分支）；`infrastructure_owner_admission.rs:8`（过期释放的存储入口）。消费者未组合进运行进程 |
| FR-25-30 | 派生 Run 只能在 Schedule 确认之后发布 Infrastructure demand（SCHED-API-016） | P0 | 🟡 | 确认 API：`crates/run-owner-runtime/src/schedule_admission.rs:211`；确认 inbox 表：`db/migrations/2026-10-10-run-owner-schedule-confirmation.sql:22-34`。demand 发布仅经 Run owner 事务，无生产调用者 |
| FR-25-31 | 原生 Infrastructure→Run 结果发布、Run 结果消费与 poison 隔离，并以 Term 确认收尾（SCHED-API-025, 026, 027, 028） | P1 | 🟡 | `crates/platform-messaging-runtime/src/admission_delivery.rs`、`admission_receive.rs`、`admission_receive_jetstream.rs`、`admission_quarantine_pg.rs`；`crates/infrastructure/src/infrastructure_owner_jetstream_publisher.rs`、`infrastructure_owner_native_result_publisher.rs`（feature 门控 `lib.rs:411-412`）。无生产组合 |
| FR-25-32 | 原生 Rust 消息服务器与 mTLS 接收，替代 NATS 过渡传输（SCHED-API-025 相关，transport profile 合同） | P2 | 🟡 | `crates/platform-messaging-runtime/src/native_grpc.rs`、`native_grpc_server.rs`、`transport_profile.rs`、`transport_profile_pg.rs`；`crates/run-owner-runtime/Cargo.toml:11-13`（`native-grpc-adapter` 为非默认 feature）；`crates/run-owner-runtime/src/lib.rs:106-107`、`:142-145`（门控） |
| FR-25-33 | BeforeRunAdmission 原生 Hook 在准入前求值（DD §4，执行门禁） | P0 | ⬜ | `crates/domain-hook/src/lib.rs:98`（`HookPhase::BeforeRunAdmission` 定义）、`:588`（求值分支）；run-owner 仅引用策略文档校验（`crates/run-owner-runtime/src/schedule_policy.rs:32`），无 Schedule 路径求值 |
| FR-25-34 | Multipass 与 K3s 生命周期 provider 及 Host Infrastructure Manager（SCHED-API-016 中的 VM 与 K3s 部分） | P0 | ⬜ | 无生产代码。只读对账：`crates/infrastructure/src/infrastructure_multipass_inventory_reconciliation.rs:1-4`，其声明不注册实例、不回收目录行、不证明容量 |
| FR-25-35 | 事件式 Automation 规则模型：Rule、Trigger、Condition、Action、Execution，以及 `AutomationCommandPort`、`AutomationQueryPort`、`RuleExecutor` | P1 | 🟡 | `crates/domain-automation/src/lib.rs:132-230`（枚举）、`:295-500`（聚合与实体）、`:724-790`（端口）、`:790-1217`（`InMemoryAutomationService`）。持久化与生产组合见 FR-25-37 |
| FR-25-36 | 事件规则的受保护动作拒绝（INV-AUTO-05）与每分钟限流（INV-AUTO-06） | P1 | 🟡 | `crates/domain-automation/src/lib.rs:537-560`（不变量检查，限流仅校验为正数）、`:832-852`（`check_rate_limit`）、`:1153-1165`（`ProtectedRejected`）、`:1176-1190`（限流跳过）。仅内存执行器 |
| FR-25-37 | 事件规则的 REST 接口 `/v1/automations/rules`、持久化表 `automation.rule` 与 `rule_execution_history`，以及 AU-001..AU-005 的 HTTP 映射与循环检测（AU-004） | P1 | ⬜ | 全仓检索 `/v1/automations` 无命中，`group_api.rs:821` 的自动化相关挂载仅 `schedule_rules`；`db/migrations` 中无 `automation.rule` 建表；AU 码仅为 `AutomationError` 的变体（`lib.rs:244-258`），无循环检测实现 |
| FR-25-38 | Run 级 Automation 应用页面，在 Run 内配置 Schedule Rule | P1 | ⬜ | 前端 `frontend/src` 无 `schedule-rules` 调用，无 Run 级 Automation 路由 |
| FR-25-39 | `/automation` 页面展示规则列表与统计 | P2 | 🟡 | `frontend/src/app/automation/page.tsx:27-52`；`frontend/src/lib/store.ts:437`（初始为空数组，无写入方法）。详见 4.7.1 |
| FR-25-40 | 设置中的「自动化触发」面板以未接入状态呈现，不以示例数据冒充执行结果 | P2 | 🟡 | `frontend/src/components/settings/IntegrationPanels.tsx:264-282`（新建按钮禁用，未接入提示）、`:109-113`（静态预览数据）。执行后端未接入。详见 4.7.2 |
| FR-25-41 | Run 历史显示 Schedule 准入状态（provisional、confirmed、compensated、started） | P2 | ✅ | `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:61-66`（状态）、`:171-172`（错误与空态）、`:187-205`（标签）；挂载于 `frontend/src/app/worktree/[id]/group/page.tsx:3114` |
| FR-25-42 | Schedule 与自动化的 BI、Benchmark 指标与规模性能验收 | P2 | ⬜ | 无代码。SRS 将其列为未关闭门禁，代码中未见相关指标产出 |

## 4. 设计

### 4.1 概念模型

- **Rule 修订（Schedule Rule Revision）**: 不可变的 SCD2 版本。当前修订满足 `valid_from <= now()` 且 `valid_to IS NULL`。修订包含显示名、`enabled`、cron 表达式、IANA 时区、解析器与 tzdb 版本、DST 缺口与重复策略、重叠与 misfire 策略、暂停策略、重试策略、截止秒数，以及目标。`AutomationScheduleRuleRevisionV1` 是其 domain 类型（`crates/domain-automation/src/schedule.rs:345`）。
- **目标（ScheduleTargetV1）**: 绑定 Project、可选 Branch（仅来自已授权 Run 范围）、Engineering Run、Repository、Worktree、Work Item（Task）、执行 Profile（ID、版本、摘要）以及 HookSet（版本与摘要）。目标在数据库中 pin 为不可变字段（`schedule.rs:202`）。
- **Occurrence**: 由修订按 UTC 槽位确定性生成。键为 `AutomationOccurrenceKey`（`schedule.rs:437`），快照为 `AutomationOccurrenceSnapshotV1`（`schedule.rs:461`），携带 run-as 身份，并与被引用的修订版本逐字段相等。
- **Lease fence**: `AutomationOccurrenceLeaseFenceV1`（`schedule.rs:506`）绑定 owner、generation 与截止时间；所有终态写入都需要当前 fence。
- **准入合同（owner 消息）**: `ScheduleRunAdmissionCommandV1`（`schedule.rs:556`）、`ScheduleRunAdmissionResultV1`（`:661`）与 `ScheduleRunAdmissionResolutionV1`（`:774`）。三者都有 16 KiB 上限（`:545`）。
- **Run 准入状态投影**: `provisional`、`confirmed`、`compensated`、`started`，由 Run 事件与 `run_origin` 推导（`task_runs.rs:502-515`）。
- **事件式 Automation 规则**: `AutomationRule`（`crates/domain-automation/src/lib.rs:394`），由 `AutomationTrigger`（`:295`）、`AutomationCondition`（`:317`）、`AutomationAction`（`:374`）与 `AutomationExecution`（`:459`）组成。该模型与 cron 型 Schedule Rule 是两个聚合，不共享表或端口。

### 4.2 数据模型

| 表（schema.name） | 类别 | 用途 | 证据 |
|---|---|---|---|
| `automation.schedule_rule_revision` | M | 规则修订，SCD2 只允许关闭 `valid_to` | `db/migrations/2026-10-02-automation-schedule-occurrence.sql:34`，`:401`（FORCE RLS），`:446`（注释） |
| `automation.schedule_rule_audit` | T | 创建与取代的审计事实 | 同文件 `:107`，`:410`，`:448` |
| `automation.schedule_rule_outbox` | T | 规则事件，与修订同事务写入 | `db/migrations/2026-10-03-automation-schedule-rule-api.sql:44`，`:98`，`:140` |
| `automation.schedule_rule_command_idempotency` | W | 幂等重放记录，24 小时保留 | `2026-10-03-automation-schedule-rule-api.sql:106`，`:129`，`:142` |
| `automation.occurrence` | T | 物化的 UTC 槽位与不可变快照 | `2026-10-02-automation-schedule-occurrence.sql:153`，`:419`，`:450` |
| `automation.occurrence_dispatch` | W | 派发状态、租约与 fence | 同文件 `:187`，`:428`，`:452` |
| `automation.occurrence_event` | T | 物化、租约、重试、准入与终态事实 | 同文件 `:233`，`:437`，`:454` |
| `automation.schedule_run_outbox` | T | Schedule 到 Run 的准入事实，append-only | `db/migrations/2026-10-04-schedule-run-admission.sql:153`，`:199`，`:242`，`:252` |
| `automation.run_admission_request_outbox`、`run_admission_result_inbox`、`run_admission_resolution_outbox` | ❓ | Schedule owner 的请求、结果与决议消息 | `db/migrations/2026-10-10-schedule-owner-admission-handoff.sql:26`，`:36`，`:45`，`:59`（FORCE 循环）；类别以迁移注释为准（未逐表核对） |
| `multica.schedule_admission_inbox`、`multica.schedule_admission_result_outbox` | ❓ | Run owner 的准入 inbox 与结果 outbox | `db/migrations/2026-10-10-run-owner-schedule-admission.sql:23`，`:51`，`:156` |
| `multica.schedule_compensation_inbox` | ❓ | Run owner 补偿决议 | `db/migrations/2026-10-10-run-owner-schedule-compensation.sql:25`，`:36` |
| `multica.schedule_confirmation_inbox` | ❓ | Run owner 确认决议 | `db/migrations/2026-10-10-run-owner-schedule-confirmation.sql:22`，`:34` |
| Infrastructure owner 容量、Profile、outbox 表 | ❓ | 容量预留、Provider Profile、事件与投递状态 | `db/migrations/2026-10-07-infrastructure-capacity-owner-schema.sql`（append-only 守卫 `:281`）；其他 Infrastructure 迁移文件见 `db/migrations` |
| 事件规则表 `automation.rule`、`automation.rule_execution_history` | ⬜ | 事件式规则持久化 | 迁移中无建表 |

`automation.schedule_rule_revision` 的 run-as 列、`changed_by` 与 DB 守卫由 `db/migrations/2026-10-04-schedule-run-as-actor.sql` 添加；该文件在 `:31` 与 `:109` 临时关闭 FORCE，在 `:55` 与 `:127` 重新开启。

### 4.3 接口

REST 路由（挂载于 `build_group_router`，`crates/star-api-rest/src/group_api.rs:806` 与 `:821`，由 `crates/star-api-rest/src/main.rs:155` 组合）:

| 方法与路径 | Handler | 作用域 | 行为 |
|---|---|---|---|
| `GET /api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules` | `list_rules`（`schedule_rules.rs:350`） | `work-item:read` | 当前修订的 keyset 分页，`limit` 默认 50、上限 100；响应含 `rules`、`limit`、`next_after_rule_id` |
| 同上 `POST` | `create_rule`（`:418`） | `work-item:write` | 创建版本 1，需要 `Idempotency-Key`，返回 201 |
| `GET .../schedule-rules/{rule_id}` | `get_rule`（`:403`） | `work-item:read` | 读取当前修订 |
| `PUT .../schedule-rules/{rule_id}` | `revise_rule`（`:492`） | `work-item:write` | CAS 后继修订，需要 `expected_current_version` 与 `Idempotency-Key` |
| `GET /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/runs` 与 `/runs/{run_id}` | `task_runs.rs` 的 `list_task_runs`、`get_task_run_detail` | 读取 | Run 投影，含 `admission_state` 与 `admission_attempt`（`task_runs.rs:201-208`） |

没有 DELETE 路由。停用通过 `enabled=false` 的新修订完成。

错误映射（`schedule_rules.rs` 内的 `GroupApiError` 构造，`crates/star-api-rest/src/group_api.rs:585-647`）:

| 错误码（字符串） | HTTP | 来源 |
|---|---|---|
| `idempotency_key_required` | 422 | `schedule_rules.rs:1126-1139`（`invalid_request`，`group_api.rs:637-639`） |
| `invalid_schedule_rule`、`invalid_schedule_recurrence`、`invalid_schedule_rule_page` | 422 | `:1191-1212`、`:865-872`、`:359-360` |
| `schedule_rule_version_conflict`、`idempotency_key_reused`、`engineering_run_not_active` | 409 | `:535`、`:1086`、`:697` |
| 缺失或越界 Project、Run、Worktree、Task、Rule（不泄露跨 scope 存在性） | 404 | `:704`、`:806`、`:533` |
| 缺少 scope 或角色 | 403 | `:601-606`、`:756-761` |
| 非法 UUID 或 nil UUID | 400 | `:1179-1189` |
| 数据库失败 | 500 | 多处 `GroupApiError::internal()` |

领域端口（domain 层 trait）:

- Schedule 合同没有 trait 端口。规则校验与物化是纯函数（`schedule.rs:1034`、`:1130`）；持久化端口是 `PgAutomationScheduleRepository`（`crates/star-pg-adapter/src/repository/automation_schedule.rs:160`）。
- 事件式规则：`AutomationCommandPort`（`crates/domain-automation/src/lib.rs:724`）、`AutomationQueryPort`（`:753`）、`RuleExecutor`（`:776`）。仅有 `InMemoryAutomationService` 实现（`:868`、`:1034`、`:1100`）。

原生能力（经 owner 事务调用的 SQL 函数）:

- `multica.lock_schedule_run_as_authorization`（`schedule_rules.rs:682`；定义于 `db/migrations/2026-10-05-schedule-run-as-acl-lock.sql`）。
- Run owner 的其他复验与准入函数由 `crates/run-owner-runtime/src/schedule_admission.rs:600-660` 调用。具体函数名与签名未在本文中逐一核对（❓）。

### 4.4 状态机与关键流程

规则修订:

```
create  -> v1 (valid_to IS NULL)
revise  -> CAS(expected_current_version) -> close v(n).valid_to = now(); insert v(n+1)
disable -> revise with enabled=false（无删除，无专门的 disable 路由）
```

Occurrence dispatch（SQL 中出现的状态值）: `pending`、`leased`、`retry_wait`、`failed`、`succeeded`、`cancelled`。`leased -> admitted` 通过写入 `admitted_run_id` 完成（`db/migrations/2026-10-04-schedule-run-admission.sql`）。终态只由 `OccurrenceTerminalOutcome`（`automation_schedule.rs:110-116`）与 `ScheduleDispatchResult`（`:119-128`）表达。

Run 准入状态投影（`task_runs.rs:502-515`）:

| 条件 | admission_state |
|---|---|
| `run_origin != 'schedule'` 或已 `run_started` | `started` |
| 存在 `schedule_admission_compensated` 事件 | `compensated` |
| 存在 `schedule_admission_confirmed` 事件 | `confirmed` |
| 其他 | `provisional` |

设计中的 Schedule 准入序列（SRS 与 DD 描述，实现状态见第 5 节）:

1. Schedule owner 认领 occurrence 并写入 `run_admission_request_outbox`。
2. Run owner 消费请求，在同一事务内复验授权、绑定、策略、目录与容量，创建非执行态 TaskExecutionRun，写入 pending reservation 与 RunEvent，并写入结果 outbox。
3. Schedule owner 消费结果，复验 lease 与截止时间，写入 `admitted_run_id` 与 occurrence 事件，并产生确认决议。
4. Run owner 消费确认决议，复验后在同一事务内写入 `schedule_admission_confirmed` 与 Infrastructure demand。
5. Infrastructure owner 在自己的事务中预留 Host 与 cluster 容量。
6. 原生 Hook、readiness、sandbox 与独立验证通过后才允许执行。第 5 节显示其中第 2 至 4 步有库级实现但无生产组合，第 5、6 步之后的执行门禁未实现。

### 4.5 权限与安全

- 写入需要 `work-item:write` scope 与 `tenant_admin`、`project_admin` 或 `developer` 角色（`schedule_rules.rs:601-606`、`:756-761`）。读取需要 `work-item:read`。
- 每个请求先 `set_tenant`，设置 `app.actor_id`，并设 `statement_timeout` 与 `lock_timeout`（`schedule_rules.rs:595-621`）。
- 规则请求体拒绝未知字段，不接受 `run_as_actor_id`（`:292-307`）。
- 启用的创建或修订在同一事务内复验 run-as 主体的 Project 与 Run 授权；停用不要求 run-as 主体仍有授权（`:447`、`:537`）。
- 幂等键经 SHA-256 哈希后存储，并以 `(tenant, project, actor, operation)` 隔离（`:1010-1031`、`:1126-1139`）。
- 所有认证响应为 `Cache-Control: private, no-store`，并带 `Vary: Authorization`（`:1164-1172`）。
- 请求体上限 16 KiB（`:346`）。
- 复验 SQL 使用 `SECURITY DEFINER` 与固定 `search_path` 的说明见 SRS 与 DD；函数 owner、目标库 RLS 与运行时角色的实际配置（❓）未在本文核对。
- 事件式规则的受保护动作（`pr:merge` 等）在内存执行器中被拒绝（`crates/domain-automation/src/lib.rs:1153-1165`）。

### 4.6 依赖关系

- `star-api-rest`：路由与 handler（`crates/star-api-rest/src/group_api/schedule_rules.rs`）；依赖 `domain-automation`、`infrastructure`、`platform-messaging-runtime`（`crates/star-api-rest/Cargo.toml:69`、`:93`、`:95`）。
- `domain-automation`：Schedule 合同与物化纯函数（`schedule.rs`）；事件式规则与内存执行器（`lib.rs`）；治理类型（`governance.rs`，`lib.rs:1546`）。
- `star-pg-adapter`：`PgAutomationScheduleRepository`（`automation_schedule.rs`）与接收适配（`admission_receive.rs`）。
- `run-owner-runtime`：准备、确认、补偿、复验与容量结果消费（`schedule_admission.rs`、`capacity_result.rs`、`admission_receive.rs`）。原生消费者以 `native-grpc-adapter` 门控（`crates/run-owner-runtime/Cargo.toml:11-13`，`src/lib.rs:106-107`）。
- `domain-infrastructure` 与 `infrastructure`：容量与 readiness 契约（`domain-infrastructure/src/*`），owner 准入与投递（`infrastructure/src/infrastructure_owner_*.rs`）。
- `platform-messaging-runtime`：admission 传输、quarantine 与 transport profile。
- `domain-hook`：HookSet 策略文档（`run-owner-runtime/src/schedule_policy.rs:32`）；`BeforeRunAdmission` 阶段（`domain-hook/src/lib.rs:98`）仅定义，Schedule 路径未调用。
- 任务、Worktree、Project 与 Run 的当前事实来自 `multica.*` 与 `worktree_canvas_worktree` 等表，由 `prepare_rule` 的 SQL 读取（`schedule_rules.rs:769-797`）。

### 4.7 页面设计

本功能有两个页面入口。Run 级配置页面不存在（见第 6 节）。

### 4.7.1 /automation

文件: `frontend/src/app/automation/page.tsx`（108 行）。该路由目录下只有此文件，没有 `layout.tsx`。

布局: 本页不引用 `AppShell`（`page.tsx` 中无 `AppShell` 引用）。根布局 `frontend/src/app/layout.tsx` 提供侧栏（`:78` `<Sidebar />`）、移动端顶栏（`:92` `<MobileHeader />`）与主内容（`:93` `{children}`）。桌面端顶栏与 `(app)` 组的 `AppShell`（`frontend/src/app/(app)/layout.tsx:43-49`）不适用于本页。导航入口见 `frontend/src/lib/nav/registry.ts:500-509`（`href: "/automation"`，`:504`）。`/automation` 不在 `LEGACY_REDIRECTS` 中（`frontend/src/lib/redirects.ts:49` 起），旧跳转已在 `:99-104` 注释中说明移除。

组件树:

- `AutomationPage`（`page.tsx:27`）
  - `PageHeader`（`:35-41`，标题来自 `t.pageTitles['/automation']`，副标题为硬编码文案）
  - 统计区（`:43-48`）：`Stat` 四项
  - `SectionTitle`（`:50`）
  - 规则卡片列表（`:51-106`）：`TRIGGER_ICON` 映射（`:9-16`）、`ACTION_ICON` 映射（`:18-25`）、`StatusPill` 导入但在本页未渲染

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `rules.length > 0` | 统计卡与规则卡片，显示名称、启停徽标、Trigger、Condition、Actions | 🟡 代码存在；数据源 store 无写入方（`store.ts:437`），当前不可达 |
| 加载 | 进入页面 | 无加载指示 | ⬜ 同步读取 store，无加载态 |
| 空 | `rules` 为空 | 统计为 0，列表区无文案 | 🟡 呈现 0 值（`page.tsx:43-50`），无空态文案，也无未接入说明 |
| 错误 | — | 无 API 调用，无错误态 | ⬜ |
| 未授权 | — | 页面无授权检查，无 API 调用 | ⬜ |
| 未接入 | 后端未接入 | 应显示未接入状态 | ⬜ 本页无未接入提示，与设置面板的做法不一致 |
| 禁用 | 规则 `enabled=false` | 卡片降低透明度，显示 `disabled` | 🟡 `page.tsx:52-62` 的样式分支存在，但数据不可达 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看规则 | 无 | 只读展示 | store `automationRules` | ⬜ 无数据源 |
| 新建、编辑、启停、删除规则 | — | 本页无控件 | 无 | ⬜ 未实现 |

数据: 来源为 zustand store 切片 `automationRules`（`page.tsx:29`，类型 `store.ts:180`）。使用的字段为 `id`、`name`、`enabled`、`trigger_kind`、`trigger_filter`、`condition_expr`、`actions[].kind`、`actions[].config`、`execution_count_24h`、`last_fired_at`（`page.tsx:52-100`）。`store.ts:394` 的注释说明未接入数据以空数组呈现，不再喂 seed；`frontend/src/lib/seed.ts:521` 导出的 `automationRules` 样本未被 store 读取。

与文档设计的差距:

- 副标题写明 `Condition(CEL)`（`page.tsx:37`），与 domain 的 `ConditionOperator`（`crates/domain-automation/src/lib.rs:165-185`，枚举为 equals、not_equals、contains、greater_than、less_than、in）不一致；事件规则设计的条件为 field、operator、value（`docs/specs/domain-automation-spec.md` §2）。
- `TRIGGER_ICON` 的键（如 `workitem_status_changed`、`pr_status_changed`、`schedule_cron`）与 domain 的 `TriggerType`（`lib.rs:132-160`，`feedback_created`、`validation_failed`、`worktree_status_changed`、`custom`）不一致；设计中的事件名为 `feedback:created` 等（spec §2）。
- `ACTION_ICON` 的键（`assign_user`、`set_label`、`create_worktree`、`call_webhook`、`dispatch_agent`）与 domain 的 `ActionType`（`lib.rs:190-220`，`send_notification`、`create_feedback`、`assign_agent`、`update_status`、`invoke_webhook`）不一致。
- 设计要求 Run 级 Automation 应用可配置 Schedule Rule（DD 与 BD §1），本页并非该应用，也未调用 `/schedule-rules` 接口。
- 设计要求未接入状态可见（仓库界面约束，`AGENTS.md:22`），本页缺失。

### 4.7.2 /settings?tab=automation

文件: `frontend/src/app/(app)/settings/page.tsx`（标签选择）与 `frontend/src/components/settings/IntegrationPanels.tsx`（面板）。

布局: `(app)` 组，由 `frontend/src/app/(app)/layout.tsx:43-49` 包裹 `AppShell`；侧栏来自根布局 `layout.tsx:78`。设置页自带的标签导航生成 `href={/settings?tab=...}`（`settings/page.tsx:183`）。

路由选择: `?tab=` 在客户端解析（`settings/page.tsx:15`、`:163-170`），`activeId === "automation"` 时渲染 `<IntegrationPanels active={activeId} />`（`:234-236`），再映射到 `AutomationPanel`（`IntegrationPanels.tsx:516-526`）。

组件树:

- `SettingsPage`（`settings/page.tsx`）
  - 标签导航
  - `IntegrationPanels`（`IntegrationPanels.tsx`）
    - `AutomationPanel`（`:264`）
      - `PanelIntro`（说明文字：当前触发器列表为本地预览数据）
      - 新建触发器按钮（`:270-277`，`disabled`）
      - `NotConnectedBadge`（`:278`）与禁用原因文案（`:279-281`）
      - 触发器列表（`:285` 起），数据来自静态数组 `AUTOMATION_TRIGGERS`（`:109-113`）

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 进入 automation 标签 | 3 条本地预览触发器，标注已启用或未启用 | 🟡 静态数据，不来自 API（`IntegrationPanels.tsx:285-294`）|
| 加载 | — | 无 | ⬜ |
| 空 | — | 无空态（静态数组恒非空） | ⬜ |
| 错误 | — | 无 | ⬜ |
| 未授权 | — | 无授权检查 | ⬜ |
| 未接入 | 始终 | 新建按钮禁用，显示「触发器执行后端未接入」 | ✅ `IntegrationPanels.tsx:270-281` |
| 禁用 | 新建按钮 | `disabled`，不可点击 | ✅ `:270-277` |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 新建触发器 | 执行后端已接入 | 按钮禁用 | 无 | ⬜ 后端未接入 |
| 查看预览列表 | 无 | 只读 | 静态数组（`IntegrationPanels.tsx:109-113`） | 🟡 |

数据: 静态数组，字段为 `id`、`name`、`event`、`action`、`enabled`（`IntegrationPanels.tsx:109-113`），事件形如 `pull_request.opened`、`worktree.archived`、`cron.daily_09:00`。这些事件名与 domain 的 `TriggerType` 不对应。

与文档设计的差距:

- 面板列表是本地预览，不是规则的权威数据（设计要求规则来自 `/api/v1/...` 的权威接口，SRS SCHED-API-001 与 DD §1 的规则 API 未在本面板调用）。
- 事件名与 domain 不一致（`lib.rs:132-160`）。
- 执行后端未接入（FR-25-37）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Schedule Rule REST handler | `crates/star-api-rest/src/group_api/schedule_rules.rs` | ✅ | 路由 `:336-347`；handler `:350-593`；挂载 `group_api.rs:217`、`:821`；REST 二进制组合 `main.rs:155` |
| 请求与响应、幂等、授权 SQL | 同上 | ✅ | `:595-1212` |
| 规则目标解析与当前 Profile/HookSet 快照 | 同上、`group_api/execution_catalogs.rs` | ✅ | `:763-862`；`execution_catalogs.rs` 存在并被调用 |
| Run 任务绑定与准入投影 | `crates/star-api-rest/src/group_api/task_runs.rs` | ✅ | `:201-208`、`:502-515`；单元测试 `task_runs.rs:691` 起 |
| Schedule 合同（规则、目标、occurrence、准入合同） | `crates/domain-automation/src/schedule.rs` | 🟡 | 校验由 REST 路径调用（`schedule_rules.rs:464`、`:562`）；物化器与准入合同无生产调用者 |
| 事件式 Automation 模型与内存执行器 | `crates/domain-automation/src/lib.rs` | 🟡 | `:132-1217`；仅内存实现，无持久化与 REST |
| 治理类型 | `crates/domain-automation/src/governance.rs` | ❓ | 类型与内存服务存在（`:23-414`）；生产调用方未核实 |
| Schedule PostgreSQL 仓储 | `crates/star-pg-adapter/src/repository/automation_schedule.rs` | 🟡 | `:168`、`:212`、`:287`、`:385-706`；非测试代码无调用者 |
| Schedule 接收适配 | `crates/star-pg-adapter/src/repository/admission_receive.rs` | 🟡 | `:19-32` |
| Run owner 准入、确认、补偿、复验 | `crates/run-owner-runtime/src/schedule_admission.rs` | 🟡 | `:175-215`、`:502`、`:600-660`；仅测试与库内调用 |
| Run owner 接收与确认 | `crates/run-owner-runtime/src/admission_receive.rs` | 🟡 | `:24-61` |
| 原生 Schedule 准入消费者 | `crates/run-owner-runtime/src/native_schedule_admission_consumer.rs` | 🟡 | `:87-124`；测试门 `:134`；feature 门控 `lib.rs:106-107` |
| Run owner 容量结果（含 capacity_expired） | `crates/run-owner-runtime/src/capacity_result.rs` | 🟡 | `:309`、`:807`、`:855`、`:940` |
| Run owner 派生策略快照 | `crates/run-owner-runtime/src/schedule_policy.rs` | 🟡 | `:32` 引用 `domain_hook` 策略文档 |
| Infrastructure v2 契约 | `crates/domain-infrastructure/src/{lib,capacity,readiness}.rs` | 🟡 | `lib.rs:3-8`（类型索引）、`capacity.rs`（索引见 `lib.rs:16-25`）、`readiness.rs`（索引见 `lib.rs:9-15`） |
| Infrastructure owner 准入与投递 | `crates/infrastructure/src/infrastructure_owner_*.rs` | 🟡 | `infrastructure_owner_admission.rs:4-8`；模块见 `infrastructure/src/lib.rs:407-415` |
| Infrastructure 原生需求消费者 | `crates/infrastructure/src/native_demand_consumer.rs` | 🟡 | `lib.rs:416-417` 门控；文件头 `:1-12` |
| Multipass 只读对账 | `crates/infrastructure/src/infrastructure_multipass_inventory_reconciliation.rs` | 🟡 | `:1-4`（只读，不注册不回收） |
| 平台消息传输与 quarantine | `crates/platform-messaging-runtime/src/` | 🟡 | `admission_delivery.rs`、`admission_receive*.rs`、`admission_quarantine_pg.rs`、`native_grpc*.rs`、`transport_profile*.rs` |
| Hook 阶段定义 | `crates/domain-hook/src/lib.rs` | 🟡 | `:98` 定义，`:588` 求值分支；Schedule 路径未调用 |
| 规则相关迁移 | `db/migrations/2026-10-02-*` 至 `2026-10-24-*`（schedule、run-owner-schedule、infrastructure） | ✅ | 迁移文件存在，见第 4.2 节；目标库部署未核实（❓） |
| `/automation` 页面 | `frontend/src/app/automation/page.tsx` | 🟡 | `:27-106`；数据源 `store.ts:437` 为空 |
| 设置中的自动化触发面板 | `frontend/src/components/settings/IntegrationPanels.tsx` | 🟡 | `:109-113`、`:264-282`；静态预览 |
| Run 历史准入状态面板 | `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx` | ✅ | `:61-66`、`:171-205`；挂载 `page.tsx:3114` |
| 旧 Agent 中心跳转到 `/automation` 的 307 | `frontend/src/lib/redirects.ts` | 🗑 | `:99-104` 注释说明旧跳转已删除；`/automation` 现由 `app/automation/page.tsx` 直接承载 |
| 事件规则 REST 与持久化 | — | ⬜ | 全仓无 `/v1/automations` 路由，无 `automation.rule` 表 |
| Run 级 Automation 应用 | — | ⬜ | 无页面 |
| Schedule worker 与物化循环 | — | ⬜ | 无调用者（见 FR-25-22） |
| BeforeRunAdmission 原生 Hook 求值（Schedule 路径） | — | ⬜ | 见 FR-25-33 |
| Multipass 与 K3s 生命周期 | — | ⬜ | 见 FR-25-34 |
| BI 与 Benchmark | — | ⬜ | 见 FR-25-42 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 无 Schedule worker 与物化循环（FR-25-22） | 已保存的规则不会产生 occurrence，也不会触发任何 Run | 实现进程内 scheduler 调用 `materialize_schedule_window` 与 `claim_due_occurrences`，并以 `PgAutomationScheduleRepository` 持久化；每次触发前调用 run-as 复验 |
| Schedule owner 的请求 producer 与结果、确认 consumer 未组合（FR-25-19） | 准入协议无法跨 owner 完成 | 在 `star-api-rest` 或独立进程中组合 `persist_admission_request`、`resolve_admission_result` 与对应 inbox 消费者，使用可信 service 身份 |
| Run owner 准入与确认未组合为运行进程（FR-25-18, 30） | 准备与确认在生产中不可达，provisional 状态永久保持 | 组合 `AdmissionReceiver` 与 `ScheduleAdmissionTransaction` 到 run-owner 服务，并通过原生消费者或 JetStream 适配接收 |
| 原生消费者以 `native-grpc-adapter` feature 门控且无调用者（FR-25-31, 32） | 传输与 poison 处理只存在于库与测试中 | 在部署 profile 中启用 feature，组合 consumer 循环，并补齐 quarantine 与 replay |
| Infrastructure readiness 证据无生产者（FR-25-26） | 即使 demand 被接受，也无法证明 Host、cluster 与 sandbox 就绪 | 实现 readiness 证据 producer，并绑定 binding、generation 与预留 ID |
| 原生 BeforeRunAdmission Hook 未在 Schedule 路径求值（FR-25-33） | 设计要求的执行前 Hook 门禁缺失 | 在 Run 准入事务内调用 `domain-hook` 的 `BeforeRunAdmission` 求值，并将结果写入 Run 事件 |
| Multipass 与 K3s provider 与 Manager 缺失（FR-25-34） | 无法为 demand 提供计算资源 | 在可信 Manager 中实现受限 Multipass adapter，并以 cluster identity 绑定 |
| `/automation` 数据源为空（FR-25-39） | 页面永远显示 0，无法反映真实规则 | 以事件式规则的 REST 接口或 Schedule 规则接口填充 store，并补充空态、加载态与未接入态 |
| 事件规则的 REST、持久化与循环检测缺失（FR-25-37） | 设计中的触发器-条件-动作规则不可配置，AU-004 无法触发 | 设计迁移 `automation.rule` 与 `rule_execution_history`，实现 `/v1/automations/rules` 与 AU 码映射，并实现循环检测 |
| 事件式规则与前端 kind 名称不一致（4.7.1） | 前端无法渲染 domain 数据 | 统一 trigger、condition、action 的名称，以 domain 枚举为准 |
| spec 定义的 `automation:*` 权限在代码中未出现，Schedule 使用 `work-item:*`（第 8 节） | 事件规则缺少权限定义，授权语义不统一 | 在 spec 中裁定事件规则的 scope，并在 REST 层实现 |
| Run 级 Automation 应用页面缺失（FR-25-38） | 用户无法在 Run 内配置 Schedule Rule | 在 Run 详情中增加 Automation 入口，调用 `schedule-rules` 接口，并呈现 `admission_state` |
| 设置面板为静态预览（FR-25-40） | 面板与真实规则无关 | 接入规则接口后替换静态数组，未接入时保持禁用提示 |
| 分页边界、并发 CAS、幂等并发与跨租户路由测试缺失（第 7 节） | 设计中的验收条件未被自动化验证 | 为 `schedule_rules.rs` 补充数据库测试，并在 PostgreSQL 运行器中启用 |
| 运行次数与验收结论未在核对中复跑（❓） | 文档引用的运行证据无法在本文复现 | 以 `scripts/automation/phase9f3_schedule.py`、`phase9f4d_run_owner_consumer.py` 与 `phase9f4d_infrastructure_*` 运行器为准复跑 |
| BI 与 Benchmark 指标（FR-25-42） | 无法观测调度吞吐与延迟 | 在 owner API 或版本化事件上产出指标，不直接跨 owner 读表 |

## 7. 验收与测试

已存在且默认运行（非 `#[ignore]`）的测试:

- `crates/domain-automation/src/schedule.rs:1346` 起的测试模块，共 14 个 `#[test]`。主要用例: `:1411` `schedule_revision_requires_pinned_target_and_bounded_policies`；`:1434` `hostless_target_allows_missing_branch_but_rejects_nil_local_identity`；`:1489` `hostless_rule_materializes_occurrence_and_branch_bound_admission_fails_closed`；`:1519` `occurrence_key_and_snapshot_bind_exact_rule_revision_and_utc_slot`；`:1568` `occurrence_fence_rejects_expired_or_over_deadline_lease`；`:1601` `materializer_pins_parser_and_tzdb_and_emits_bounded_utc_slots`；`:1644` `disabled_rule_cannot_be_materialized`；`:1661`、`:1700`、`:1740`、`:1764` 的 DST 与 misfire 用例；`:1852` `admission_command_round_trips_and_pins_canonical_binding_scope`；`:1882` `admission_result_and_resolution_must_match_the_same_request_and_binding`；`:1953` `admission_wire_rejects_unknown_fields_and_oversized_payloads`。
- `crates/star-api-rest/src/group_api/schedule_rules.rs` 测试模块（`:1255` 起）: `:1379` `schedule_rule_request_cannot_select_run_as_actor`；`:1387` `overlap_and_misfire_policies_map_to_database_columns`；`:1401` `task_execution_rules_do_not_grant_agent_role_schedule_authority`；`:1797` `schedule_rule_responses_are_private`；`:1820` `schedule_rule_routes_are_mounted_and_require_authentication`；`:1875` `schedule_rule_routes_reject_missing_scopes_before_database_access`；`:1941` `schedule_rule_write_body_limit_is_enforced`。
- `crates/star-api-rest/src/group_api/task_runs.rs` 测试 `schedule_admission_state_requires_confirmation_event`（`:691` 起）。
- `crates/domain-automation/src/lib.rs:1217` 起的测试模块（内存执行器与服务），以及 `crates/domain-automation/src/governance.rs` 的 8 个 `#[test]`。
- `frontend/src/components/settings/IntegrationPanels.test.tsx:84-97`，覆盖 `AutomationPanel` 渲染与禁用态。

被 `#[ignore]` 门控的数据库测试（需要对应的 disposable PostgreSQL 运行器）:

| 测试 | 位置 | 门控说明 |
|---|---|---|
| `schedule_run_as_authorization_rechecks_canonical_directory_grants` | `schedule_rules.rs:1411-1412` | 需要 `phase9f3_schedule.py` 的目录 ACL fixture |
| `schedule_rule_run_as_actor_cannot_change_between_revisions` | `crates/star-pg-adapter/tests/schedule_postgres.rs:238-239` | 同上 |
| `materialization_is_idempotent_and_tenant_scoped` | 同文件 `:325-326` | 同上 |
| `hostless_occurrence_materialization_is_durable_and_idempotent` | 同文件 `:414-415` | 同上 |
| `concurrent_claims_and_fencing_are_database_authoritative` | 同文件 `:485-486` | 同上 |
| `retry_terminal_ttl_and_expired_lease_reclaim_are_durable` | 同文件 `:545-546` | 同上 |
| `expired_deadlines_and_exhausted_leases_are_terminalized` | 同文件 `:658-659` | 同上 |
| `admission_receipt_replay_conflict_rollback_and_scope` | `crates/run-owner-runtime/tests/schedule_admission_pg.rs:188-189` | 需要 `phase9f4d_run_owner_consumer.py --schema-only --admission-tests` |

运行器脚本在基线中存在: `scripts/automation/phase9f2_schedule_occurrence.py`、`phase9f3_schedule.py`、`phase9f4d_run_owner_consumer.py`、`phase9f4d_infrastructure_contract.py`、`phase9f4d_infrastructure_owner_schema.py`。

已验证（由代码与测试位置支持，核对中未运行）:

- 规则请求的 scope、角色、幂等、body 上限与 private 响应的路由层测试存在（`schedule_rules.rs:1797-1975`）。
- domain 层的 cron、DST、misfire、hostless 与准入 wire 合同测试存在（`schedule.rs:1346-1800`）。
- 事件式规则的 domain 行为测试存在（`lib.rs:1217` 起）。

未覆盖或未核实:

- 路由到数据库的完整角色矩阵、跨 Project 与跨 Run 路由测试、目标归属与版本冲突的数据库测试（SRS 与 DD §5 列为待补）。
- 分页边界测试（SCHED-API-008 的页面边界部分）。
- 并发 CAS 与并发幂等重放的数据库测试（DD §5）。
- append-only 拒绝测试与 RLS 对 `schedule_rule_*` 的数据库验证（仅在 ignored 运行器中出现）。
- 原生 Schedule 准入消费者与 JetStream 适配的端到端测试（均在 feature 门控或 ignored 中）。
- 循环检测（AU-004）与持久化规则的限流（无实现）。
- 事件式规则的 REST 测试（无路由）。
- 目标库部署、生产运行时角色与应用身份（❓）。
- SRS 与 DD 所引用的运行次数与审计路径（❓；以运行器输出为准，本文不复述）。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/requirements/SRS-AUTOMATION-SCHEDULE-API-001.md`（全文读取） | SCHED-API-001..047 的需求与验收条件（SCHED-API-030 不存在）；Run 级 Schedule Rule 的边界；owner-local 事务与门禁 | SRS 自述的 🟡 状态与运行次数是项目记录，不是代码事实；部分需求的代码状态与 SRS 自述不同（例如 SRS 称“不存在生产 admission service”，代码与之一致） | 采用需求与语义；状态以代码 file:line 为准；运行次数只作 ❓ 指针，不复述 |
| `docs/design/BD-AUTOMATION-SCHEDULE-API-001.md`（§1–§6 与标题） | 放置与边界（§1）、组件与事务（§2）、W/T/M 分类（§3）、fail-closed 门（§4）、owner 协议（§5–§6） | §1 称规则可从 Run 的 Automation 应用配置，但代码中不存在该页面；§2 的 REST 与持久化描述与代码一致 | 采用设计；“Run 的 Automation 应用”标 ⬜（FR-25-38） |
| `docs/design/DD-AUTOMATION-SCHEDULE-API-001.md`（§1–§4 与标题） | 路由表（§1）、写入合同（§2）、事务步骤（§3）、错误与执行边界（§4） | DD §2 中 `422` 错误码与代码 `invalid_request` 的 422 映射一致；DD 对 run-as 复验的描述与代码一致；DD 称有 SECURITY DEFINER 函数，目标库中未核实 | 采用；函数 owner 与目标库配置标 ❓ |
| `docs/specs/domain-automation-spec.md`（全文读取） | 事件式 Rule、Trigger、Condition、Action、Execution 实体；INV-AU-01..06；AU-001..005；Port 与事件 | 权限字符串 `automation:*` 与代码 Schedule 的 `work-item:*` 不同；路由 `/v1/automations/rules` 无代码；trigger、action、operator 名称与 domain 代码不同（`feedback:created` 与 `feedback_created`）；spec 的 Condition 为声明式，前端写 CEL；spec 的执行历史 `automation.rule_execution_history` 在代码中仅为内存的 `AutomationExecution` | 事件式模型保留为设计：domain 部分 🟡，REST 与持久化 ⬜；Schedule 的权限采用代码中的 `work-item:*`；spec 名称待统一（第 6 节） |
| `crates/star-api-rest/src/group_api/schedule_rules.rs` | 路由、handler、授权与事务、错误码、幂等、测试 | — | 主要代码依据 |
| `crates/star-api-rest/src/group_api.rs`、`crates/star-api-rest/src/main.rs`、`crates/star-api-rest/Cargo.toml`、`group_api/task_runs.rs`、`group_api/execution_catalogs.rs`（存在性） | 挂载、二进制组合、依赖与 Run 投影 | — | 采用 |
| `crates/domain-automation/src/schedule.rs`、`lib.rs`、`governance.rs` | 合同、校验、物化纯函数、事件式模型与内存执行器 | `schedule.rs:1-5` 明确不含 worker，与 BD 的 worker 设计一致 | 采用为 🟡 或 ✅，按生产可达性裁决 |
| `crates/star-pg-adapter/src/repository/automation_schedule.rs`、`admission_receive.rs` | 仓储与接收适配 | 无非测试调用者 | 🟡 |
| `crates/run-owner-runtime/src/{lib,schedule_admission,native_schedule_admission_consumer,capacity_result,admission_receive,schedule_policy}.rs` | Run owner 准备、确认、补偿与消费 | 原生消费者 feature 门控且无调用者 | 🟡 |
| `crates/domain-infrastructure/src/*`、`crates/infrastructure/src/*`、`crates/platform-messaging-runtime/src/*`、`crates/domain-hook/src/lib.rs` | Infrastructure 契约与 owner、传输与 quarantine、Hook 阶段 | BeforeRunAdmission 无 Schedule 路径调用；Multipass 仅只读 | 按第 3 节标记 |
| `db/migrations/2026-10-02` 至 `2026-10-24`（schedule、run-owner-schedule、infrastructure 相关文件） | 表、FORCE RLS 语句、分类注释、函数名 | 仅读取到 grep 层面，未逐句核对守卫与 grant | 表与 RLS 语句采用；守卫细节 ❓ |
| `frontend/src/app/automation/page.tsx`、`frontend/src/lib/store.ts`、`frontend/src/lib/seed.ts`（`:521`）、`frontend/src/lib/nav/registry.ts`、`frontend/src/lib/redirects.ts`、`frontend/src/app/layout.tsx`、`frontend/src/app/(app)/layout.tsx`、`frontend/src/app/(app)/settings/page.tsx`、`frontend/src/components/settings/IntegrationPanels.tsx`、`frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx` 与 `page.tsx` 的挂载行 | 页面布局、状态、数据源与入口 | store 初始为空且无写入；`/automation` 不经 AppShell | 采用；以现状为准 |
| `AGENTS.md`（第 22 行的界面约束） | 未接入状态须可见 | 该约束为仓库规则，不是功能需求 | 作为界面要求的依据，不计入功能状态 |
| `crates/star-scheduler/` | 仅名称与头部检索 | 该 crate 为甘特与 CPM 计算库，与 Schedule Rule 无关 | 排除，不计入本功能 |
| `crates/star-agent-runtime/src/scheduler.rs` | 仅头部检索 | 该文件为 agent 就绪队列，与 Schedule Rule 无关 | 排除 |
| `frontend/src/app/automation-debug/` 与 `scripts/automation/*.py` | 仅路径检索 | 开发者调试控制台与脚本运行器，不是产品功能 | 排除；只作为运行器路径引用（第 7 节） |
