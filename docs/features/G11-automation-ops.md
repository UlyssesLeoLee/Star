# G11 自动化与运维

> 状态摘要: Run 级 Schedule Rule 的管理 REST（列表、读取、创建、修订，无删除）、PostgreSQL 持久化与 run-as 授权复验已在代码中实现并挂载到 star-api-rest；occurrence 物化、认领与准入的 owner 库实现已存在，但基线中没有无人值守触发、重试或恢复的生产调用者，执行链路保持关闭。事件式 Automation 规则只有 domain 内存实现，`/automation` 页面读取的 store 切片从未被写入。运维控制台 `/ops` 的 App 集群、运维数据与审计（文档列表）页签可见，但原子化发布、兼容性门禁、租户与用户权限多数为占位或静态展示；控制台前端的部分数据请求使用了基线中不存在处理路由的相对路径。发布轨道中，稳定版 tag 预检、dry_run 与 draft Release 编排已实现，Vercel 形态的环境契约与 Preview 隔离、Argo ApplicationSet、Argo Rollouts 与 App 级 Kargo 链路尚未实现。
> 代码基线: 68ac4b8f; 核对方法: git 基线读取（`git show 68ac4b8f:<path>`、`git grep -n 68ac4b8f -- <path>`、`git ls-tree -r --name-only 68ac4b8f <dir>`、`git cat-file -e`）; 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

- 让已授权的 Project 成员在一个 Engineering Run 之下，为该 Run 的 Worktree 与 Task Card 配置可版本化的周期性 Schedule Rule。每个修订固定 execution Profile、有效 HookSet、IANA 时区、DST 与重叠策略、重试与截止边界；每次无人值守的触发、重试与恢复都以创建者不可变的 run-as 主体重新复验 Project 与 Run 的写入授权。
- 提供仅平台管理员可用的运维控制台 `/ops`，集中展示原子化 App 的版本与健康、集群 release 的灰度与回滚、运维指标、日志 AI 分析与运维文档。
- 提供稳定版发布与部署的证据链：tag 预检、APPROVED 门禁、draft Release、SBOM 与 attestation，并保持本地 K3s 与 Multipass 测试轨道的实例上限与驱动钉死。
- 另保留一条事件式 Automation 规则模型（Rule、Trigger、Condition、Action、Execution）作为设计目标。

### 1.2 范围内 / 范围外

范围内:

- Schedule Rule 的 REST 管理接口与 PostgreSQL 持久化；occurrence 物化、认领、fence、准入与补偿的 owner 库实现；Infrastructure 容量与 readiness 契约。
- 事件式 Automation 规则的 domain 模型与内存执行器。
- 入口界面：`/automation` 页面、`/settings?tab=automation` 面板、Run 历史中的准入状态显示、`/ops` 运维控制台。
- 发布与部署资产：`frontend/vercel.json`、`.github/workflows/release.yml`、稳定构建与 Canvas 镜像工作流、`deploy/` 清单、`scripts/release/`、`scripts/ci/`、本地 Multipass 脚本。

范围外:

- Run 启动、executor、Runtime sandbox、原生 Hook 求值与独立验证。这些属于执行闭环，由执行域功能负责；本文仅标注其门禁状态。
- Host Infrastructure Manager 与 Multipass/K3s 生命周期 provider 的生产实现（仅记录只读对账与契约）。
- BI 与 Benchmark 指标。
- Task Card CLI 执行闭环。
- `scripts/automation/` 下的开发者调试脚本与 `/automation-debug` 调试页（开发者工具，不属于产品页面，仅在 FR-11-90 中记录其代理行为）。
- `crates/star-scheduler`（甘特与关键路径计算库，与本功能无关）。

## 2. 用户与场景

| 角色 | 与本功能的关系 | 主要场景 |
|---|---|---|
| Project 成员（tenant_admin、project_admin、developer） | 创建与修订 Schedule Rule | 为当前 Run 的 Worktree 与 Task 设置 cron 规则；通过修订停用规则 |
| Project 成员（viewer 或只读角色） | 读取规则 | 查看当前 Run 下的规则列表与单条规则（读取要求 `work-item:read`） |
| run-as 主体（规则创建者的不可变身份） | 无人值守触发的授权主体 | 创建者撤权后，触发、重试与恢复必须失败关闭 |
| 管理者 | 停用规则 | 创建者撤权后仍可通过修订停用规则 |
| 平台管理员（platform operator） | 使用 `/ops` 控制台 | 查看 App 版本、执行集群灰度与回滚、查看运维指标与日志分析、浏览运维文档 |
| Schedule owner、Run owner、Infrastructure owner | 物化 occurrence、准备与确认派生 Run、校验容量 | 库级组件已存在，基线中无生产组合 |
| 发布维护者 | 触发稳定版发布与审批 | 通过 tag 与 `release_confirmation == APPROVED` 启动发布编排，公开发布仍需人工点击 |

## 3. 需求

编号按功能分段: FR-11-01..41 为 Schedule Rule 与事件式自动化，FR-11-42..82 为运维控制台，FR-11-83..122 为发布、部署与测试轨道。优先级 P0 为门禁与核心契约，P1 为主要功能，P2 为扩展与观测，P3 为低优先级。状态以基线代码为准。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-11-01 | Schedule Rule 路由嵌套于 Project 与 Engineering Run 之下，提供列表、创建、读取与修订，每个请求执行 Run 授权 | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:338-345`（路由）；`:363`、`:412`、`:431`、`:506`（`authorize_run`） |
| FR-11-02 | 读取要求 `work-item:read`，写入要求 `work-item:write`，写入角色限于 tenant_admin、project_admin、developer | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:604-606`（scope 字符串）；`:710-711`（`require_schedule_writer`）；`:756`（角色判断函数） |
| FR-11-03 | 创建与修订在同一事务内解析未归档 Worktree、Run 绑定、Task 与 Worktree 链接，并解析当前 Profile 与 HookSet | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:775-796`（目标查询，`FOR SHARE OF w,p,b,m,l`，`:796`）；`:818`（`execution_catalogs::load_current_execution_admission_snapshot`） |
| FR-11-04 | 每个修订固定 parser 与 tzdb 版本，提交前校验 cron 与时区 | P0 | ✅ | `crates/domain-automation/src/schedule.rs:191`（`SCHEDULE_PARSER_VERSION`）、`:193`（`SCHEDULE_TZDB_VERSION`）、`:229`（`ScheduleTargetV1::validate`）、`:1034`（`validate_schedule_recurrence`）；`crates/star-api-rest/src/group_api/schedule_rules.rs:860`、`:869` |
| FR-11-05 | 修订使用 `expected_current_version` 做 CAS，关闭旧版本并插入后继版本，不提供删除 | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:522-524`（`FOR UPDATE`）、`:534-535`（版本比较，冲突返回 `schedule_rule_version_conflict`）、`:564-566`（`valid_to=now()`）；`:338-345`（无 DELETE 路由） |
| FR-11-06 | 创建与修订必须携带 `Idempotency-Key`，同一 actor 与 scope 精确重放，同键异体返回 409 | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:1128`（头部读取）、`:1086`（`idempotency_key_reused` 冲突） |
| FR-11-07 | 规则 Master、审计事实与 Outbox 事件在同一事务提交，审计与 Outbox 表启用 FORCE RLS | P0 | 🟡 | 同事务：`crates/star-api-rest/src/group_api/schedule_rules.rs:874`（`persist_revision`）、`:916`（`record_rule_event`）；FORCE RLS 语句的逐条核对 ❓（需检查 `db/migrations/2026-10-02-automation-schedule-occurrence.sql` 与 `2026-10-03-automation-schedule-rule-api.sql` 中的 `FORCE ROW LEVEL SECURITY` 与 append-only 守卫） |
| FR-11-08 | 分页与请求体有显式上限，认证响应为 `private, no-store` | P1 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:273`（`MAX_RULE_PAGE = 100`）、`:346`（`DefaultBodyLimit::max(16 * 1024)`）、`:1164-1177`（`private_response` 与中间件） |
| FR-11-09 | 幂等记录保留 24 小时；过期清理每次最多 64 行 | P1 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:274`（`IDEMPOTENCY_RETENTION_HOURS = 24`）、`:1058`（`LIMIT 64`） |
| FR-11-10 | 禁用规则持久化但不产生 occurrence，也不授权 worker 执行 | P1 | 🟡 | 持久化见 `crates/star-api-rest/src/group_api/schedule_rules.rs:874-914`；生产物化调用者缺失（见 FR-11-21） |
| FR-11-11 | 创建者派生不可变 `run_as_actor_id`，请求体不接受该字段；修订沿用锁定行的主体 | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:292-295`（`RuleWriteBody` 使用 `deny_unknown_fields` 且无 run-as 字段）；`:521-523`（修订读取锁定行的 `run_as_actor_id`）；`:891`、`:911`（INSERT 同时写 `run_as_actor_id` 与 `changed_by`） |
| FR-11-12 | 每次无人值守 trigger、retry 与 resume 都按固定 run-as 主体复验 Project、Run 与任务归属，撤权或事实不可用时失败关闭且不创建 TaskExecutionRun | P0 | 🟡 | 复验链：`crates/run-owner-runtime/src/schedule_admission.rs:601`（`revalidate_project_capacity`）、`:611`（`revalidate_execution_catalogs`）、`:619`（`revalidate_profile_and_hooks`）、`:627`（`revalidate_task_binding`）、`:657`（`revalidate_directory_and_binding`）；无触发、重试或恢复调用者（见 FR-11-22） |
| FR-11-13 | 启用或修订为启用状态时，同一事务内复验 run-as 主体的 Project 与 Run writer 授权；Run 带远端 Branch 时才复验 Branch | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:648-665`（`authorize_schedule_run_as`）、`:710-711`（writer 角色）、`:752-753`（`r.branch_id IS NULL OR (...)`） |
| FR-11-14 | Project、Branch、Run 的 ACL 变更与规则授权复验共享 tenant+Project 事务锁 | P0 | 🟡 | 锁调用：`crates/star-api-rest/src/group_api/schedule_rules.rs:682`（`SELECT multica.lock_schedule_run_as_authorization(...)`）；函数定义迁移 `db/migrations/2026-10-05-schedule-run-as-acl-lock.sql` 的存在性与内容 ❓；ACL 变更触发器未核对 ❓ |
| FR-11-15 | Run 无远端 Branch 时规则可配置并校验；Branch 只能来自已授权的 Run 范围，不由 Worktree 推断 | P0 | ✅ | `crates/star-api-rest/src/group_api/schedule_rules.rs:829`（`branch_id: run_scope.branch_id`）；`:752`（Branch 可为空） |
| FR-11-16 | 准入命令、结果与决议为带 schema 版本的严格 JSON 合同，未知字段与版本不符失败关闭 | P1 | 🟡 | `crates/domain-automation/src/schedule.rs:542`（`SCHEDULE_ADMISSION_SCHEMA_VERSION = 1`）、`:575-576`（版本校验）、`:688`（`validate`）；16 KiB 上限的位置 ❓ |
| FR-11-17 | Run 的准入尝试序号、provisional 与 started 投影，以及稳定游标 | P1 | ✅ | `crates/star-api-rest/src/group_api/task_runs.rs:135`（`admission_attempt`）、`:259`、`:363`（`automation_admission_attempt AS admission_attempt`）、`:502-515`（`schedule_admission_state`） |
| FR-11-18 | Run 所有者的准备（非执行态 TaskExecutionRun、pending reservation、Outbox）、确认与补偿 | P0 | 🟡 | `crates/run-owner-runtime/src/schedule_admission.rs:211`（`confirm_admission`）、`:356`（`compensate_admission`）、`:502`（`prepare_and_commit`）；非测试代码中无 `prepare_and_commit` 调用者 |
| FR-11-19 | Schedule owner 写入准入请求、接收结果、写 link 与 confirmation | P0 | 🟡 | `crates/star-pg-adapter/src/repository/automation_schedule.rs:168`（`persist_admission_request`）、`:212`（`resolve_admission_result`）；生产 producer 组合未见 |
| FR-11-20 | 按 occurrence 认领、续租、fence、重试与终态推进，并保留终态记录 | P0 | 🟡 | `crates/star-pg-adapter/src/repository/automation_schedule.rs:385`（`claim_due_occurrences`）、`:470`（`heartbeat`）、`:518`（`record_failure`）、`:646`（`finish`）、`:706`（`purge_expired_dispatch_rows`）；非测试代码无调用者 |
| FR-11-21 | 按 cron、时区、DST 与 misfire 策略确定性物化 UTC occurrence（含无远端 Branch 的快照） | P0 | 🟡 | `crates/domain-automation/src/schedule.rs:1130`（`materialize_schedule_window`）；`crates/star-pg-adapter/src/repository/automation_schedule.rs:287`（`persist_materialization_batch`）；调用者仅见 schedule.rs 测试块（`:1502` 起）；无分支快照迁移的存在性核对 ❓ |
| FR-11-22 | 无人值守 trigger、retry 与 resume 的 worker 循环 | P0 | ⬜ | `crates/domain-automation/src/schedule.rs:4`（"intentionally contains no in-memory scheduler or worker"）；非测试代码未见定时循环调用认领或物化 |
| FR-11-23 | 准入前校验 Profile、HookSet、Provider、Skill 与 Grant 目录的当前版本与摘要，并核对 Project 同一配额的当前占用 | P0 | 🟡 | `crates/run-owner-runtime/src/schedule_admission.rs:601-627`（配额与目录复验）；模块声明 `crates/run-owner-runtime/src/lib.rs:110-113`；无生产调用者 |
| FR-11-24 | Infrastructure v2 binding、demand 与 capacity 契约：精确 cluster ID 与 generation、双容量维度、DNS label、预算与截止 | P0 | 🟡 | `crates/domain-infrastructure/src/lib.rs:197`（`pub use capacity`）、`:203`（`pub use readiness`）；`crates/domain-infrastructure/src/capacity.rs` 存在；生产 producer 未见 |
| FR-11-25 | Infrastructure readiness 证据校验：绑定 demand、Host 与 cluster 预留、K3s、CRI、sandbox 与 30 秒新鲜度 | P0 | 🟡 | `crates/domain-infrastructure/src/readiness.rs` 存在；证据生产者未见 |
| FR-11-26 | Infrastructure owner 的 Inbox 接收、双容量原子准入、outbox 投递与保留 | P0 | 🟡 | `crates/infrastructure/src/infrastructure_owner_admission.rs:4`（`PostgresInfrastructureOwnerAdmission`）；无生产组合 |
| FR-11-27 | Reservation 过期事件由 Run owner 幂等消费，且不得隐式重试或恢复 occurrence | P1 | 🟡 | `crates/run-owner-runtime/src/capacity_result.rs` 中 `capacity_expired` 分支存在；消费者未组合进运行进程；具体行号 ❓ |
| FR-11-28 | 派生 Run 只能在 Schedule 确认之后发布 Infrastructure demand | P0 | 🟡 | 确认 API：`crates/run-owner-runtime/src/schedule_admission.rs:211`；确认 inbox 迁移 `db/migrations/2026-10-10-run-owner-schedule-confirmation.sql` 的存在性 ❓；demand 发布无生产调用者 |
| FR-11-29 | 原生 Infrastructure 到 Run 的结果发布、消费与 poison 隔离，以 Term 确认收尾 | P1 | 🟡 | `crates/platform-messaging-runtime/src/admission_delivery.rs` 存在；`admission_receive.rs`、`admission_quarantine_pg.rs` 与 JetStream 适配模块存在；无生产组合 |
| FR-11-30 | 原生 Rust 消息服务器与 mTLS 接收，替代 NATS 过渡传输 | P2 | 🟡 | `crates/platform-messaging-runtime/src/native_grpc.rs` 与 `native_grpc_server.rs` 存在；`crates/run-owner-runtime/Cargo.toml` 中 `native-grpc-adapter` 为非默认 feature（行号 ❓） |
| FR-11-31 | BeforeRunAdmission 原生 Hook 在准入前求值 | P0 | 🟡 | `crates/domain-hook/src/lib.rs:98`（`HookPhase::BeforeRunAdmission` 定义）；Schedule 准入路径未调用该求值，run-owner 仅做策略文档校验 |
| FR-11-32 | Multipass 与 K3s 生命周期 provider 及 Host Infrastructure Manager | P0 | ⬜ | 仅只读对账：`crates/infrastructure/src/infrastructure_multipass_inventory_reconciliation.rs`（文件存在，声明不注册实例、不回收目录行、不证明容量）；无生产 provider 代码 |
| FR-11-33 | 本地测试实例上限为 2（计入 Stopped 与 Deleted 记录），inventory 无效或达上限失败关闭，不自动 purge；Multipass 驱动钉死为 hcs | P0 | 🟡 | `scripts/automation/multipass_k3s_gitops.ps1:25`（上限说明）、`:77`（`MaxTestPhaseInstances` 值为 2）、`:170`（`ExpectedDriver = 'hcs'`）；计数与拒绝分支的行号 ❓ |
| FR-11-34 | 事件式 Automation 规则模型：Rule、Trigger、Condition、Action、Execution 与 `AutomationCommandPort`、`AutomationQueryPort`、`RuleExecutor` | P1 | 🟡 | `crates/domain-automation/src/lib.rs:132`（`TriggerType`）、`:190`（`ActionType`）、`:295`（`AutomationTrigger`）、`:394`（`AutomationRule`）、`:4-6`（`InMemoryAutomationService`） |
| FR-11-35 | 事件规则的受保护动作拒绝（INV-AUTO-05）与频率限流（INV-AUTO-06） | P1 | 🟡 | 不变量声明 `crates/domain-automation/src/lib.rs:32-33`；仅内存执行器实现，限流与拒绝分支的行号 ❓ |
| FR-11-36 | 事件规则 REST 接口 `/v1/automations/rules`、持久化表 `automation.rule` 与 `rule_execution_history`，以及 AU-004 循环检测 | P1 | ⬜ | 全仓无 `/v1/automations` 匹配；`db/migrations` 中无 `automation.rule` 建表；AU 码仅为错误变体 `crates/domain-automation/src/lib.rs:242-258` |
| FR-11-37 | Run 级 Automation 应用页面，在 Run 内配置 Schedule Rule | P1 | ⬜ | `frontend/src` 中无 `schedule-rules` 调用（基线 grep）；无 Run 级 Automation 路由 |
| FR-11-38 | `/automation` 页面展示事件规则列表与统计 | P2 | 🟡 | `frontend/src/app/automation/page.tsx:27-52`（读取 `automationRules` 并渲染）；`frontend/src/lib/store.ts:180`（类型）、`:450`（初始为空数组）；基线中无写入方法 |
| FR-11-39 | 设置中的「自动化触发」面板以未接入状态呈现，不以示例数据冒充执行结果 | P2 | 🟡 | `frontend/src/components/settings/IntegrationPanels.tsx:264-282`（禁用的「新建触发器」按钮与未接入提示）、`:109-113`（静态预览数据）；挂载 `frontend/src/app/(app)/settings/page.tsx:238-240` |
| FR-11-40 | Run 历史显示 Schedule 准入状态（provisional、confirmed、compensated、started） | P2 | ✅ | `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:170-172`（错误与空态）、`:187-203`（状态标签与说明）；挂载 `frontend/src/app/worktree/[id]/group/page.tsx:3092` |
| FR-11-41 | Schedule 与自动化的 BI、Benchmark 指标与规模性能验收 | P2 | ⬜ | 基线中未检索到相关指标产出 |
| FR-11-42 | 用户菜单提供「运维」入口，链接到 `/ops` | P0 | ✅ | `frontend/src/components/UserMenu.tsx:242-253`（`href="/ops"`，`data-testid="user-menu-ops"`） |
| FR-11-43 | 入口与页面仅对平台管理员可见，服务端按角色返回 403 | P0 | ⬜ | `frontend/src/components/UserMenu.tsx:243-253` 无角色条件；`frontend/src/app/ops/layout.tsx:18` 仅挂载 AppShell；`crates/star-ops/src/ops_api.rs:94-112` 路由无鉴权层；`crates/star-ops/Cargo.toml` 不依赖 star-context（`:45-46` 注释） |
| FR-11-44 | 页头显示「仅管理员」标识 | P1 | ✅ | `frontend/src/app/ops/page.tsx:175` |
| FR-11-45 | 环境切换（staging 等） | P2 | 🟡 | `frontend/src/app/ops/page.tsx:198-200`（静态文本 `staging`，无处理函数） |
| FR-11-46 | 五个页签：运维数据、App 集群、租户、用户与权限、审计 | P1 | 🟡 | `frontend/src/app/ops/page.tsx:26`（`OPS_TABS`）、`:179-194`（切换按钮）、`:163`（默认 App 集群）、`:223-224`（租户与用户权限为占位）、`:222`（审计渲染文档列表） |
| FR-11-47 | 集群 release 列表、灰度、回滚与状态查询（FR-OP-001 集群部分） | P1 | 🟡 | 前端：`frontend/src/app/ops/components/ClusterTab.tsx:65-68`（列表）、`:90-111`（灰度）、`:113-133`（回滚）、`:76-88`（状态）；后端：`crates/star-ops/src/ops_api.rs:116-150`、`:152-178`、`:180-201`、`:212-259`；领域：`crates/star-ops/src/ops_domain/cluster.rs:137-149`、`:152-175`、`:178-195`（经 `run_helm_mock` 调用脚本，返回单条记录） |
| FR-11-48 | 集群节点列表（FR-OP-001 节点部分） | P2 | ⬜ | `crates/star-ops/src/ops_api.rs:94-112`（路由表无节点端点） |
| FR-11-49 | 灰度权重 0-100，服务端校验范围 | P1 | 🟡 | `frontend/src/app/ops/components/ClusterTab.tsx:172-180`（滑块 `min={0}` `max={100}`）；`crates/star-ops/src/ops_domain/cluster.rs:45-46`（`canary_weight: u8`，注释 "0-100"，无范围校验） |
| FR-11-50 | 集群状态失败时的降级返回 | P2 | 🟡 | `crates/star-ops/src/ops_api.rs:212-213`（release 名固定为 `star-mcp`）、`:242`、`:255`（失败时 `phase` 为 `Unknown`） |
| FR-11-51 | 原子化 App 表：每个 App 的当前版本、可升级版本、契约与健康（FR-OP-002） | P1 | 🟡 | `frontend/src/app/ops/page.tsx:28-46`（`APPS` 静态常量）、`:64-100`（表格）；无数据接口 |
| FR-11-52 | 按 App 单独更新与回滚（按 App 的晋级） | P1 | ⬜ | `frontend/src/app/ops/page.tsx:92-93`（按钮无处理函数）；`deploy/gitops/kargo/kargo-dev-staging.yaml:24-26`（单一 Warehouse `star-services`） |
| FR-11-53 | 兼容性检查结果展示（FR-OP-003） | P1 | 🟡 | `frontend/src/app/ops/page.tsx:48-54`（静态清单）、`:102-117`（渲染），不由任何检查计算 |
| FR-11-54 | 兼容性门禁自动计算，失败阻断晋级 | P1 | ⬜ | 无计算实现；`frontend/src/app/ops/page.tsx:48-54` 为静态数据 |
| FR-11-55 | 晋级路径 dev → staging → prod，prod 需审批 | P1 | ⬜ | `frontend/src/app/ops/page.tsx:119-126`（静态文本）、`:138-141`（发布按钮无处理函数） |
| FR-11-56 | 渐进发布 10/30/60/100，分析门禁失败自动回滚（FR-OP-004） | P1 | ⬜ | `frontend/src/app/ops/page.tsx:128-136`（静态文本）；`deploy/` 中无 `kind: Rollout` 与 `AnalysisTemplate`（基线 grep 无匹配） |
| FR-11-57 | 每个 App 独立构建并输出镜像摘要 | P1 | 🟡 | `.github/workflows/publish-star-canvas-services.yml:110-113`（三镜像矩阵 `canvas-engine`、`domain-canvas`、`canvas-realtime`）、`:426-429`（digest 校验）；`star-api-rest` 与 `star-bff` 未纳入该矩阵 |
| FR-11-58 | App 清单 `deploy/apps/<app>/app.yaml` | P1 | ⬜ | 基线中不存在 `deploy/apps` 路径 |
| FR-11-59 | Kargo 按 App 独立 Warehouse 与 Stage 链 | P1 | ⬜ | `deploy/gitops/kargo/kargo-dev-staging.yaml:24`（`kind: Warehouse`）、`:26`（`name: star-services`）；仅一个 Warehouse |
| FR-11-60 | Argo CD ApplicationSet 按 App × 环境生成 | P2 | ⬜ | 基线中无 `ApplicationSet` 匹配；`deploy/gitops/argocd/argocd-applications.yaml` 为按环境的 Application |
| FR-11-61 | Argo Rollouts 每 App 的 Rollout 与 AnalysisTemplate | P2 | ⬜ | 基线中无 `kind: Rollout` 与 `AnalysisTemplate` 匹配 |
| FR-11-62 | 数据库迁移标注 owner_schema，支持 expand/contract | P2 | ⬜ | `db/migrations` 中无 `owner_schema` 匹配 |
| FR-11-63 | 运维数据五个 KPI（cpu_avg、mem_avg、active_tasks、mcp_qps、llm_token_daily） | P1 | 🟡 | `frontend/src/app/ops/components/MetricsTab.tsx:81-127`（KPI 卡片）；`crates/star-ops/src/ops_api.rs:394-414`；`crates/star-ops/src/ops_domain/metrics.rs:142-143`（`cpu_avg`、`mem_avg` 为 mock 常量比值）；前端请求路径见 FR-11-67 |
| FR-11-64 | 运维数据趋势图 | P3 | ⬜ | `frontend/src/app/ops/components/MetricsTab.tsx:131-139`（占位文本） |
| FR-11-65 | 在线用户、运行中 Run、API 错误率、事件积压 | P2 | ⬜ | 基线中无对应数据源；仅出现在原型（见 4.7.1） |
| FR-11-66 | 告警列表（FR-OP-005） | P1 | ⬜ | `frontend/src/app/ops/components/MetricsTab.tsx:68-73`（仅显示查询错误，无告警列表） |
| FR-11-67 | 日志上传，content 上限 1 MiB | P1 | 🟡 | 后端：`crates/star-ops/src/ops_api.rs:265`（`LOG_UPLOAD_MAX_BODY_BYTES`）、`:284-341`（上传处理，`:290` 校验）；前端：`frontend/src/lib/ops-api.ts:16`（`OPS_API_BASE = "/api/ops"`），基线中无 `frontend/src/app/api/ops` 路由，也无 `/api/ops` rewrite（`frontend/next.config.js:52-56` 仅 `/api/v1`） |
| FR-11-68 | 按 log_id 查询 AI 分析结果 | P1 | 🟡 | `crates/star-ops/src/ops_api.rs:369-381`（`log_analysis` 对任意 id 返回 `LogAnalysis::stub_for`）；`crates/star-ops/src/ops_domain/log.rs:83-95`（mock 输出）；`crates/star-ops/src/ops_api.rs:318`（上传时的分析结果仅取 `is_ok()` 后丢弃） |
| FR-11-69 | AI 通道 Fallback Ladder，真实通道优先，mock 兜底 | P1 | 🟡 | `crates/star-ops/src/ops_ai/mod.rs:43-50`（Gemini > OpenAI > Anthropic > MiniMax > mock）；`ops_ai/gemini.rs:200-202`（`is_enabled` 依赖 `api_key`，默认 None）；`ops_ai/mock.rs:28-30`、`:46-50`；`ops_ai/ladder.rs:64-67`（非可重试错误直接返回） |
| FR-11-70 | 置信度低于 0.5 时标记需人工复核 | P1 | ✅ | `crates/star-ops/src/ops_api.rs:372`（`needs_review = confidence < 0.5`）；`frontend/src/app/ops/components/LogAITab.tsx:72-76` |
| FR-11-71 | 文档列表，扫描 docs 下四类子目录（F-04） | P2 | ✅ | `crates/star-ops/src/ops_api.rs:421-450`；`crates/star-ops/src/ops_domain/docs.rs:133-138`（扫描目录列表）；`frontend/src/app/ops/components/DocsTab.tsx:103-132` |
| FR-11-72 | 文档链接可打开 | P3 | ❓ | `frontend/src/app/ops/components/DocsTab.tsx:175-177`（href 为 `/${d.path}`）；`frontend/src/app` 下无 docs 路由；需在浏览器中点击确认 |
| FR-11-73 | 租户页签：租户列表、成员与 Project 数、配额、停用 | P2 | ⬜ | `frontend/src/app/ops/page.tsx:223`（`StubPanel`，文案"面板待接入"） |
| FR-11-74 | 用户与权限页签：平台角色、租户角色、吊销、最后一名管理员保护 | P2 | ⬜ | `frontend/src/app/ops/page.tsx:224`（`StubPanel`） |
| FR-11-75 | 审计页签：控制台操作与自动回滚记录（WORM） | P1 | ⬜ | `frontend/src/app/ops/page.tsx:222`（审计页签渲染文档列表）；`db/migrations/2026-09-08-ops-cluster.sql:62`（`ops_cluster_action_log`）在生产代码中无写入调用者（仅 `crates/infrastructure/src/registry_real_pg.rs:680` 的仓储接线测试） |
| FR-11-76 | 平台管理员引导（`STAR_PLATFORM_BOOTSTRAP_ADMIN`）与最后一名管理员保护 | P2 | ⬜ | 基线中无该变量名匹配 |
| FR-11-77 | 控制台 API 前缀 `/ops/v1/*`（apps、promote、rollback、tenants、users、audit） | P1 | ⬜ | 路由仅有 `/api/ops/*`（`crates/star-ops/src/ops_api.rs:97-109`） |
| FR-11-78 | 运维 W/T/M 六张表 DDL 与 RLS | P1 | 🟡 | `db/migrations/2026-09-08-ops-cluster.sql:12`、`:55-56`；`db/migrations/2026-09-08-ops-metrics.sql:12`、`:40-41`；`db/migrations/2026-09-08-ops-log.sql:14`、`:79-80`、`:91`、`:132-133`、`:145`、`:185-186` |
| FR-11-79 | 运行时持久化接入 star-pg-adapter 的 ops 仓储 | P1 | ⬜ | `crates/star-ops/Cargo.toml` 不依赖 `star-pg-adapter`（基线 grep 无匹配）；`crates/star-pg-adapter/src/repository/mod.rs:44-49` 声明仓储但无调用方 |
| FR-11-80 | 健康检查与 6 字段错误模型 | P1 | ✅ | `crates/star-ops/src/ops_api.rs:454-460`（`healthz`、`readyz`）；`crates/star-ops/src/error.rs:76-82`（错误体映射） |
| FR-11-81 | 请求体大小限制覆盖全部路由 | P2 | 🟡 | `crates/star-ops/src/ops_api.rs:155`（注释提到 `RequestBodyLimitLayer`）；路由层未应用（`:94-112`）；仅日志 content 手动校验（`:290`） |
| FR-11-82 | 界面文案三语（zh-CN、en、ja） | P2 | 🟡 | `frontend/src/app/ops/page.tsx:26`、`:174-175`（中文硬编码）；`frontend/src/app/ops/components/ClusterTab.tsx:149`、`:160`、`:171`（英文硬编码）；`frontend/src/lib/i18n/zh-CN.ts` 存在 `userMenu.ops` 键 |
| FR-11-83 | Vercel 的 Web 呈现面可独立构建与部署：以 frontend 为根，使用 `npm ci` 与 `npm run build` | P1 | 🟡 | `frontend/vercel.json:3-5`（`framework`、`installCommand`、`buildCommand`）；平台项目根目录设置与部署记录在平台侧（❓） |
| FR-11-84 | 类型门禁阻塞：CI 的 TypeScript 检查阻塞合入；平台构建不以忽略类型错误放行 | P0 | 🟡 | CI：`.github/workflows/ci.yml:383-384`（`npx tsc --noEmit`，无 `continue-on-error`）；平台构建：`frontend/next.config.js:38`（`typescript: { ignoreBuildErrors: true }`） |
| FR-11-85 | build-time 环境契约：构建须声明 NEXT_PUBLIC_BFF_URL、NEXT_PUBLIC_API_BASE_URL、NEXT_PUBLIC_USE_REAL_API，缺失即构建失败 | P1 | ⬜ | `frontend/vercel.json:6-8`（仅声明 `NEXT_PUBLIC_API_BASE` 为空字符串，无 BFF 变量，无校验）；`frontend/src/mocks/real-mode.ts:39`、`:44`、`:49`（运行期回落，默认关闭） |
| FR-11-86 | 后端地址仅服务端注入，客户端包不含后端主机地址 | P1 | 🟡 | 服务端：`frontend/src/app/api/group/[...path]/route.ts:126`（`GROUP_API_BASE_URL`）、`frontend/next.config.js:50`（`STAR_API_BACKEND_ORIGIN`）；客户端仍读取 `NEXT_PUBLIC_API_BASE_URL`（`frontend/src/mocks/real-mode.ts:44`） |
| FR-11-87 | 同源 Group BFF 安全约束：方法白名单、同源 Origin 检查、生产 HTTPS 上游、请求体 2,000,000 字节上限、剥离 set-cookie、拒绝重定向 | P1 | 🟡 | `frontend/src/app/api/group/[...path]/route.ts:64`（剥离 `set-cookie`）、`:66`（`MAX_REQUEST_BODY_BYTES = 2_000_000`）、`:141`（非 https 上游拒绝）、`:177`（Bearer 注入）、`:202-206`（`redirect: "manual"` 与 502 拒绝）；针对该路由的测试未检索到 ❓ |
| FR-11-88 | 通用同源 `/api/*` 代理覆盖全部后端路径 | P2 | ⬜ | `frontend/next.config.js:52-56`（仅 `/api/v1/:path*` 改写） |
| FR-11-89 | 凭据仅在服务端使用，不进入浏览器 JS、URL 或日志 | P1 | 🟡 | 服务端附加 Bearer：`frontend/src/app/api/group/[...path]/route.ts:177`；但 `frontend/src/mocks/real-mode.ts:45` 把 `NEXT_PUBLIC_API_KEY` 写入客户端对象，不满足该要求 |
| FR-11-90 | 本地能力在 Vercel 形态下明示不可用，不以假成功替代；自动化调试代理的生产行为 | P1 | 🟡 | 未接入文案：`frontend/src/lib/notifications/notificationsApi.ts:75-79`；`frontend/src/app/automation-debug/api/scripts/route.ts:10`（默认代理到 `http://127.0.0.1:8080`，未见生产禁用分支） |
| FR-11-91 | 定时唤醒仅为 best-effort，不承载调度事实 | P1 | ⬜ | `frontend/vercel.json` 全文（1-8 行）无 `crons` 字段；基线中无 `crons` 配置匹配 |
| FR-11-92 | 授权不依赖出口 IP；平台形态下 IP 白名单策略标注失效 | P1 | ⬜ | 基线中无 `ip-list.json` 匹配 |
| FR-11-93 | Preview 与 Production 隔离：Preview 不持有生产凭据、数据或 Schedule 触发权 | P1 | ⬜ | `frontend/vercel.json` 的 `env` 块不区分环境；`.github/workflows/star-stable-web.yml:52`（`environment: star-stable-release`）仅作用于稳定构建 |
| FR-11-94 | 可观测与成本：Vercel 侧 OTLP 外送与成本告警 | P2 | ⬜ | 基线中 `frontend`、`deploy`、`.github`、`scripts` 内无 OTLP 匹配 |
| FR-11-95 | Rust 控制面构建根为带 `[[bin]]` 的 package manifest，并按函数声明入口 | P2 | ⬜ | 根 `Cargo.toml` 无 `[package]` 段（基线 grep 无匹配） |
| FR-11-96 | Rust 产物 release 构建配置沿用 `[profile.release]` 并新增 strip | P2 | 🟡 | `Cargo.toml:320-321`（`lto = "thin"`、`codegen-units = 1`）；无 `strip` 设置（基线 grep 无匹配） |
| FR-11-97 | 控制面无状态，Owner 持久化于托管 PG，RLS 事务上下文与连接预算 | P2 | ⬜ | 基线中无 Vercel 侧数据库或迁移配置 |
| FR-11-98 | Vercel 轨道的文档基线：ADR、BD、DD、TD 与 SRS 一致并获批准 | P1 | ❓ | 文件 `docs/adr/vercel/ADR-STAR-VERCEL-DEPLOY-001.md` 存在；其余三个 vercel 设计目录的存在性与各文件的批准状态字段未核对 |
| FR-11-99 | 稳定版版本源：Git tag（vMAJOR.MINOR.PATCH）为唯一版本源 | P0 | 🟡 | `scripts/release/resolve_star_version.py:2`（解析说明）、`:52`（无法安全解析 tag 的错误类）；产品版本仍为 `0.1.0`：`crates/star-desktop/src-tauri/tauri.conf.json:4`；Cargo 与前端的版本行号 ❓ |
| FR-11-100 | 许可统一为 MIT：Cargo workspace 元数据与 LICENSE 一致，并覆盖发布目标 | P0 | ⬜ | `Cargo.toml:215`（`license = "Apache-2.0"`）；`LICENSE:1`（`MIT License`） |
| FR-11-101 | 发布预检：tag 语法、tag 提交位于 main、CI gate 与 License 检查为 success | P0 | ✅ | `.github/workflows/release.yml:64-66`（tag 语法校验）、`:89-97`（main 祖先检查）、`:99`（CI gate 与 license gate 检查步骤）；预检脚本 `scripts/ci/release_preflight.py` 存在 |
| FR-11-102 | 发布编排：默认 dry_run；仅 APPROVED 时派发三条构建并以 draft 创建 GitHub Release，公开发布仍需人工 | P0 | ✅ | `.github/workflows/release.yml:37`（`dry_run` 输入）、`:123`（`!inputs.dry_run && inputs.release_confirmation == 'APPROVED'`）、`:137-141`（派发 `scripts/ci/dispatch_release_workflows.sh`）、`:151-152`（`gh release create --draft --verify-tag`） |
| FR-11-103 | 保护环境与人工批准：稳定构建仅在 `refs/tags/v*` 且 APPROVED 时运行，并绑定 environment `star-stable-release` | P0 | 🟡 | `.github/workflows/release.yml:123`、`:126`（`environment: star-stable-release`）；`.github/workflows/star-stable-web.yml:52`（同一 environment）；环境审批人与分支限制在仓库设置中（❓） |
| FR-11-104 | 稳定 Web 证据包：npm 测试与构建、SPDX 2.3 SBOM、打包与 attestation，不部署 Vercel | P0 | 🟡 | `.github/workflows/star-stable-web.yml:102`（Node `24.22.2`）；其余步骤的逐行核对 ❓；托管运行结果 ❓ |
| FR-11-105 | 稳定 Desktop 构建：Rust 1.99.1、`tauri build --locked`，产出 Linux、Windows、macOS 产物 | P0 | 🟡 | `rust-toolchain.toml:4`（`channel = "1.99.1"`）；Desktop 工作流的逐行核对 ❓；托管运行结果 ❓ |
| FR-11-106 | Desktop 自动更新与代码签名 | P1 | ⬜ | `crates/star-desktop/src-tauri/tauri.conf.json:32`（`createUpdaterArtifacts: false`），文件内无 `plugins.updater` 段 |
| FR-11-107 | 第三方 Actions 引用固定到完整 commit SHA | P1 | ✅ | `.github/workflows/release.yml:132`（`actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`） |
| FR-11-108 | CI gate 聚合阻塞：main 规则集要求该检查，dev 规则集无必需检查 | P0 | 🟡 | `.github/workflows/ci.yml:498-514`（`ci-gate` 的 `needs` 列表）、`:526`（`scripts/ci/gate.py`）；`.github/rulesets/main.json:25-29`（`required_status_checks`）；`.github/rulesets/dev.json` 基线中无 `required_status_checks` |
| FR-11-109 | 前端锁文件唯一，并以 frozen 方式安装 | P1 | 🟡 | `frontend/package-lock.json` 与 `frontend/pnpm-lock.yaml` 同时存在；`.github/workflows/ci.yml:378-379`（`npm ci`） |
| FR-11-110 | Node 运行时统一 | P1 | 🟡 | `.github/workflows/ci.yml:374`（`node-version: "22"`）；`.github/workflows/star-stable-web.yml:102`（`24.22.2`） |
| FR-11-111 | Rust 1.99.1 基线贯通 | P0 | ✅ | `rust-toolchain.toml:4`；`Cargo.toml:213`（`rust-version = "1.99.1"`） |
| FR-11-112 | 独立消费者验证：按 release 绑定的 tag、source commit 与摘要校验 GitHub attestation | P0 | 🟡 | `scripts/release/verify_attested_release.py` 存在；调用位置与 Buildx SBOM 验证缺口 ❓（逐行未核对） |
| FR-11-113 | Canvas 镜像上下文仅含三服务闭包，拒绝 game 与 legacy 路径 | P0 | 🟡 | `.github/workflows/publish-star-canvas-services.yml:110-113`（三服务矩阵）；上下文装配与禁词扫描的逐行核对 ❓ |
| FR-11-114 | Canvas 基础镜像与 Envoy 镜像按摘要固定 | P0 | ❓ | `deploy/star-canvas-services-k3s.yaml` 中的摘要固定位置与 Dockerfile 的基础镜像引用需逐行核对 |
| FR-11-115 | 部署清单未渲染时不得应用 | P0 | 🟡 | `deploy/star-canvas-services-k3s.yaml:1-3`（模板声明未渲染前不可部署）；`scripts/start-star-backend.ps1:82-90`（应用前仅检查文件存在，未检查占位符） |
| FR-11-116 | 已有 K3s 的部署入口：应用清单并等待 rollout | P1 | 🟡 | `scripts/start-star-backend.ps1:82-90`（`kubectl apply -f $Manifest`）；集群运行证据 ❓ |
| FR-11-117 | 部署后健康检查：三个 Canvas 后端 `/healthz` | P1 | 🟡 | `scripts/verify-star-services.sh:46-48`（服务与端口映射 `canvas-engine`、`domain-canvas`、`canvas-realtime` 对应 `/healthz`） |
| FR-11-118 | 本地测试实例上限与 hcs 驱动（见 FR-11-33） | P0 | 🟡 | 见 FR-11-33 证据 |
| FR-11-119 | 两实例 K3s 运行验收：就绪、容量、升级与恢复证据 | P0 | ❓ | 脚本存在于 `scripts/automation/multipass_k3s_gitops.ps1`；基线中无 inventory 或 K3s ready 的运行输出 |
| FR-11-120 | 测试基础设施不以 Docker Desktop 为前置 | P1 | ✅ | 基线 `git grep -i "docker desktop"` 在 `scripts`、`deploy`、`.github` 中无匹配 |
| FR-11-121 | 既有 K8s、Helm、GitOps 轨道与 Vercel 轨道并存，既有资产不被删除 | P2 | 🟡 | `deploy/gitops/argocd/argocd-applications.yaml` 存在；dev 自动同步仍指向遗留路径（行号 ❓） |
| FR-11-122 | Helm 发布路径（`deploy/helm/star`） | P2 | ⬜ | `deploy/helm/star/Chart.yaml` 存在，模板仅含 Secret 与 NOTES |

## 4. 设计

### 4.1 概念模型

- **Schedule Rule（规则）**：一个 Run 下的周期性触发配置。每个修订（revision）是不可变事实，固定 `schedule_parser_version`、`schedule_tzdb_version`、时区、DST 与重叠策略、重试与截止边界、execution Profile 与 HookSet 摘要。修订通过 `valid_from`、`valid_to` 形成版本链，新修订关闭旧修订。规则的 `run_as_actor_id` 在创建时固化，修订沿用该值（`crates/star-api-rest/src/group_api/schedule_rules.rs:521-523`）。
- **Occurrence（触发实例）**：由 cron、时区与 misfire 策略确定性物化出的 UTC 时间点，由 Schedule owner 持久化并认领（`crates/domain-automation/src/schedule.rs:1130`；`crates/star-pg-adapter/src/repository/automation_schedule.rs:385`）。
- **Admission（准入）**：Schedule owner 将 occurrence 转为准入请求，Run owner 在自身事务中复验 run-as 主体、目录与绑定、配额，准备非执行态 TaskExecutionRun 与 pending reservation，确认或补偿派生 Run（`crates/run-owner-runtime/src/schedule_admission.rs:211`、`:356`、`:502`）。
- **Infrastructure demand（基础设施需求）**：确认之后由 Run owner 发布，Infrastructure owner 校验并预留 Host 与目标 cluster 容量（`crates/domain-infrastructure/src/lib.rs:197-203`）。该链路的生产组合未见。
- **Automation Rule（事件式规则）**：Trigger、Condition、Action 与 Execution 的内存模型，供事件驱动的自动化使用（`crates/domain-automation/src/lib.rs:132`、`:190`、`:295`、`:394`）。
- **Ops 控制台（运维）**：平台管理员使用的单页控制台，由 App 清单（静态）、集群 release（经 star-ops 调用本地 helm mock 脚本）、指标（mock 比值）、日志 AI 分析（mock 通道）与文档扫描组成（`crates/star-ops/src/ops_api.rs:94-112`）。
- **发布编排**：稳定版由 Git tag 驱动，`release.yml` 先做 tag 语法与 main 祖先预检，再在 APPROVED 时派发构建并创建 draft Release（`.github/workflows/release.yml:64-97`、`:123`、`:137-152`）。

### 4.2 数据模型

Schedule（`automation` schema，W/T/M 分类以 `db/migrations` 中的表为准）：

| 表或对象 | 类别 | 用途 | 证据 |
|---|---|---|---|
| `automation.schedule_rule_revision` | M（SCD2，`valid_from`/`valid_to`） | 规则修订，含 `run_as_actor_id`、`changed_by` | `crates/star-api-rest/src/group_api/schedule_rules.rs:521-523`、`:891`、`:911`、`:564-566` |
| 规则事件与审计事实 | T（append-only，FORCE RLS） | 修订与事件同事务写入 | `crates/star-api-rest/src/group_api/schedule_rules.rs:916`（`record_rule_event`）；迁移细节 ❓ |
| `automation.schedule_rule_command_idempotency` | W（24 小时保留，批量清理 64 行） | 幂等记录 | `crates/star-api-rest/src/group_api/schedule_rules.rs:274`、`:1042`、`:1058` |
| 目标查询涉及的 `Worktree`、`Run 绑定`、`Task` 与 `Branch` 表 | M | 解析目标 | `crates/star-api-rest/src/group_api/schedule_rules.rs:775-796` |
| Occurrence 与认领状态（`automation_schedule.rs` 仓储） | W（租约）与 T（终态记录） | 认领、心跳、失败与完成 | `crates/star-pg-adapter/src/repository/automation_schedule.rs:385-706` |
| `ops_helm_release_state`、`ops_cluster_action_log` | M 与 T | 集群 release 状态与操作日志 | `db/migrations/2026-09-08-ops-cluster.sql:12`、`:62` |
| `ops_metrics_config` | M | 指标配置 | `db/migrations/2026-09-08-ops-metrics.sql:12` |
| `ops_log_query_log`、`ops_log_entry`、`ops_log_analysis` | T 与 W | 日志查询、日志条目与分析结果 | `db/migrations/2026-09-08-ops-log.sql:14`、`:91`、`:145` |

事件式 Automation 的表 `automation.rule` 与 `rule_execution_history` 未在基线迁移中建表（FR-11-36）。

### 4.3 接口 routes、APIs、ports

REST（star-api-rest，挂载于 Group API）：

| 方法 | 路径 | 说明 | 证据 |
|---|---|---|---|
| GET、POST | `/api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules` | 列表（分页，最多 100）与创建（需 `Idempotency-Key`） | `crates/star-api-rest/src/group_api/schedule_rules.rs:338-341` |
| GET、PUT | `/api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules/{rule_id}` | 读取与修订（CAS，需 `expected_current_version`），无 DELETE | `crates/star-api-rest/src/group_api/schedule_rules.rs:342-345` |

Ops（star-ops，默认 `:8090`，`STAR_OPS_PORT` 覆盖；`crates/star-ops/src/main.rs:4`、`:15-18`）：

| 方法 | 路径 | 说明 | 证据 |
|---|---|---|---|
| GET | `/api/ops/cluster/releases` | release 列表 | `crates/star-ops/src/ops_api.rs:97` |
| POST | `/api/ops/cluster/canary` | 灰度（`canary_weight`） | `crates/star-ops/src/ops_api.rs:98` |
| POST | `/api/ops/cluster/rollback` | 回滚到 `target_revision` | `crates/star-ops/src/ops_api.rs:99` |
| GET | `/api/ops/cluster/status` | 状态（release 固定 `star-mcp`） | `crates/star-ops/src/ops_api.rs:100`、`:213` |
| POST | `/api/ops/log/upload` | 日志上传（1 MiB） | `crates/star-ops/src/ops_api.rs:102`、`:265` |
| GET | `/api/ops/log/analysis/{id}` | 分析结果（stub） | `crates/star-ops/src/ops_api.rs:103`、`:369-371` |
| GET | `/api/ops/metrics/summary` | 五个 KPI | `crates/star-ops/src/ops_api.rs:105` |
| GET | `/api/ops/docs` | 文档列表 | `crates/star-ops/src/ops_api.rs:107` |
| GET | `/healthz`、`/readyz` | 健康检查 | `crates/star-ops/src/ops_api.rs:109-110` |

Ports（domain 层）：`AutomationCommandPort`、`AutomationQueryPort`、`RuleExecutor` 的声明与内存实现位于 `crates/domain-automation/src/lib.rs`（FR-11-34）。

### 4.4 状态机与关键流程

**准入状态（Run 历史投影）**：`schedule_admission_state` 按以下顺序判定（`crates/star-api-rest/src/group_api/task_runs.rs:502-515`）：

| 条件 | 状态 |
|---|---|
| `run_origin != "schedule"` 或已开始执行 | `started` |
| 已补偿 | `compensated` |
| 已确认 | `confirmed` |
| 其他 | `provisional` |

前端标签对应：`provisional` 显示"待 Schedule 确认"，`confirmed` 显示"已确认，待启动"，`compensated` 显示"已补偿"（`frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx:187-193`）。

**规则修订流程**：创建或修订在一个事务内读取锁定行并比较版本（`crates/star-api-rest/src/group_api/schedule_rules.rs:521-535`），复验目标与 run-as 授权（`:648-665`），校验规则（`:860`、`:869`），关闭旧修订（`:564-566`），写入新修订与事件（`:874`、`:916`），然后提交（`:488`、`:591`）。

**无人值守准入流程（设计目标，基线中未组合）**：occurrence 认领 → 准入请求持久化 → Run owner 准备（非执行态 TaskExecutionRun 与 pending reservation）→ 复验 catalog、Profile、HookSet、任务绑定、目录与 Project 配额（`crates/run-owner-runtime/src/schedule_admission.rs:601-657`）→ 确认或补偿（`:211`、`:356`）→ 发布 Infrastructure demand → 容量预留与 readiness 证据校验。基线中认领、准备与确认均无生产调用者（FR-11-18 至 FR-11-23）。

**集群灰度与回滚流程**：页面调用 ClusterTab 的 POST，star-ops 调用 `run_helm_mock` 脚本，返回动作 ID 与状态（`crates/star-ops/src/ops_domain/cluster.rs:152-175`、`:178-195`）。

**发布流程**：`release.yml` 的 dry_run 默认开启，仅预检；APPROVED 时派发三条稳定构建，创建 draft Release，公开发布为人工点击（`.github/workflows/release.yml:37`、`:123`、`:151-152`）。

### 4.5 权限与安全

- Schedule Rule 读取要求 `work-item:read`，写入要求 `work-item:write` 且角色为 tenant_admin、project_admin 或 developer（`crates/star-api-rest/src/group_api/schedule_rules.rs:604-606`、`:756`）。
- run-as 主体在启用与修订为启用时复验 Project 与 Run writer 角色；ACL 变更与复验通过 `multica.lock_schedule_run_as_authorization` 共享事务锁（`crates/star-api-rest/src/group_api/schedule_rules.rs:648-665`、`:682`）。无人值守触发的复验为设计要求，基线未组合（FR-11-12）。
- 请求体上限 16 KiB、列表上限 100、认证响应 `private, no-store` 与 `Vary`（`crates/star-api-rest/src/group_api/schedule_rules.rs:273`、`:346`、`:1164-1177`）。
- Ops 控制台：页面与路由无角色限制（FR-11-43）；Ops 路由未引入鉴权层（`crates/star-ops/src/ops_api.rs:94-112`）；Ops 的 `star-ops` crate 未依赖 star-context，未复用 ActorContext（`crates/star-ops/Cargo.toml:45-46`）。这是本功能与设计目标之间的主要安全差距。
- 日志上传的 content 上限 1 MiB（`crates/star-ops/src/ops_api.rs:265`、`:290`）。
- 前端 BFF：`frontend/src/app/api/group/[...path]/route.ts:64`、`:66`、`:141`、`:177`、`:202-206` 限定 set-cookie、请求体、https 上游、Bearer 注入与重定向。
- 客户端环境变量：`frontend/src/mocks/real-mode.ts:45` 把 `NEXT_PUBLIC_API_KEY` 写入客户端对象，与"secret 不进入 NEXT_PUBLIC"的要求冲突（FR-11-89）。

### 4.6 依赖关系

- `schedule_rules.rs` 依赖 `domain-automation`（校验与版本常量）、`execution_catalogs`（当前执行快照）、数据库中的 `multica` 授权锁函数。
- Run owner 的准入模块依赖 `domain-automation`、`domain-infrastructure`、`run-owner-runtime` 内部的 catalog、capacity 与 policy 模块（`crates/run-owner-runtime/src/lib.rs:110-113`）。
- Schedule owner 仓储 `crates/star-pg-adapter/src/repository/automation_schedule.rs` 依赖 `domain-automation`；`star-pg-adapter` 的 ops 仓储无调用方（`crates/star-pg-adapter/src/repository/mod.rs:44-49`）。
- `star-ops` 依赖本地 helm mock 脚本与 AI 通道；不依赖 `star-pg-adapter`、`star-context`、`domain-tenant` 或 `star-quota`（`crates/star-ops/Cargo.toml`）。
- 前端 `/ops` 页面依赖 `@tanstack/react-query`、`frontend/src/lib/ops-api.ts`（相对路径）与 `NEXT_PUBLIC_OPS_URL`（默认 `http://localhost:8090`，`frontend/src/app/ops/components/ClusterTab.tsx:47`）。
- 发布工作流依赖 GitHub environment `star-stable-release`、`scripts/ci/dispatch_release_workflows.sh` 与 `scripts/release/resolve_star_version.py`。

### 4.7 页面设计

本功能的页面路由为 `/ops`、`/automation`，以及设置页 `/settings?tab=automation` 中的自动化面板。开发者调试页 `/automation-debug` 不属于产品页面（见 1.2）。Run 历史中的准入状态属于 Worktree 组页面，由该页面功能负责，本文仅在 FR-11-40 中记录。

### 4.7.1 /ops

- **文件**：`frontend/src/app/ops/page.tsx`（页面，`OpsPage` 位于 `:162`）；`frontend/src/app/ops/layout.tsx`（布局）；`frontend/src/app/ops/components/ClusterTab.tsx`、`MetricsTab.tsx`、`LogAITab.tsx`、`DocsTab.tsx`。
- **布局**：`frontend/src/app/ops/layout.tsx:15-18` 以 `<AppShell fullBleed>` 包裹页面，顶栏与侧栏由 AppShell 提供。页面自身有页头（`frontend/src/app/ops/page.tsx:168-203`，含标题、页签、环境按钮与用户标识）和主区（`:206-225`）。无右侧栏、无底栏。
- **组件树**：
  - `OpsPage`（`frontend/src/app/ops/page.tsx:162`）
    - 页头（`:168-203`）：页签按钮（`:179-194`）、环境按钮（`:198-200`）、用户标识（`:201-202`）
    - 主区（`:206-225`）
      - 页签「App 集群」：`AppClusterPanel`（`:56-152`）、`ClusterTab`（`:212`，文件 `components/ClusterTab.tsx:49`）
      - 页签「运维数据」：`MetricsTab`（`:218`，文件 `components/MetricsTab.tsx:37`）、`LogAITab`（`:219`）
      - 页签「审计」：`DocsTab`（`:222`，文件 `components/DocsTab.tsx:29`）
      - 页签「租户」「用户与权限」：`StubPanel`（`:154-160`，`:223-224`）
- **状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 进入页面 | 默认页签「App 集群」（`frontend/src/app/ops/page.tsx:163`） | ✅ |
| 加载 | 列表或状态请求进行中 | 卡片 `loading` 标记（`frontend/src/app/ops/components/ClusterTab.tsx:55-57`、`:146`、`:169`）；指标请求中显示旋转图标（`frontend/src/app/ops/components/MetricsTab.tsx:63-65`） | ✅ |
| 空 | 无 release、无状态、无文档 | "No releases"（`frontend/src/app/ops/components/ClusterTab.tsx:149`）、"No status"（`:243`）、"暂无"提示（`frontend/src/app/ops/components/DocsTab.tsx:170-171`）；指标为空时显示加载文案（`frontend/src/app/ops/components/MetricsTab.tsx:75-77`） | 🟡（指标空态复用加载文案） |
| 错误 | 请求失败 | 错误横幅（`frontend/src/app/ops/components/ClusterTab.tsx:251-256`）、指标错误（`frontend/src/app/ops/components/MetricsTab.tsx:68-73`）、文档错误（`frontend/src/app/ops/components/DocsTab.tsx:94-101`）、日志错误（`frontend/src/app/ops/components/LogAITab.tsx:151-153`） | ✅ |
| 未授权 | 非平台管理员访问 | 无处理；页面与路由均不检查角色 | ⬜（FR-11-43） |
| 未接入 | 租户、用户与权限页签 | `StubPanel` 文案"面板待接入"（`frontend/src/app/ops/page.tsx:157`） | 🟡（仅占位，不区分后端状态） |
| 禁用 | 无 | 无禁用态；灰度与回滚按钮仅在请求中禁用（`frontend/src/app/ops/components/ClusterTab.tsx:183`、`:207`） | 🟡 |

- **交互**：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换页签 | 无 | 渲染对应面板（`frontend/src/app/ops/page.tsx:184-185`） | 前端本地状态 | ✅ |
| 环境按钮 | 无 | 仅显示静态文本 `staging`（`frontend/src/app/ops/page.tsx:198-200`） | 无 | 🟡（无切换） |
| 每行"单独更新"、"回滚" | 无 | 无 | 无处理函数（`frontend/src/app/ops/page.tsx:92-93`） | ⬜（FR-11-52） |
| "先发布扩展迁移，再更新"、"暂停"、"查看发布记录" | 无 | 无 | 无处理函数（`frontend/src/app/ops/page.tsx:139-146`） | ⬜（FR-11-55） |
| 集群刷新 | 无 | 重新拉取 release 列表与状态 | `GET ${OPS_API_URL}/api/ops/cluster/releases`、`/status`（`frontend/src/app/ops/components/ClusterTab.tsx:65`、`:79`，`OPS_API_URL` 默认 `http://localhost:8090`，`:47`） | 🟡（跨源直连，见 6） |
| 触发灰度 | `canary_weight` 0-100 | 显示 `lastAction` 或错误 | `POST /api/ops/cluster/canary`（`frontend/src/app/ops/components/ClusterTab.tsx:94-102`） | 🟡（服务端不校验范围，FR-11-49） |
| 回滚 | `target_revision` 有值 | 同上 | `POST /api/ops/cluster/rollback`（`frontend/src/app/ops/components/ClusterTab.tsx:117-124`） | 🟡 |
| 上传日志 | content 非空 | 显示 `log_id` | `uploadLog` → `/api/ops/log/upload`（`frontend/src/lib/ops-api.ts:240`，基路径 `:16`） | 🟡（基线无该相对路径的路由） |
| 查看分析结果 | 有 `log_id` | 展示摘要、异常、建议与置信度 | `getAnalysis` → `/api/ops/log/analysis/{id}`（`frontend/src/lib/ops-api.ts:252`） | 🟡（同上） |
| 点击文档链接 | 无 | 打开 `/${path}` | 浏览器跳转（`frontend/src/app/ops/components/DocsTab.tsx:175-177`） | ❓ |

- **数据**：
  - 静态：原子化 App 行（`frontend/src/app/ops/page.tsx:38-46`：app、kind、current、upgrade、contract、health）；兼容性检查清单（`:48-54`）；环境文本（`:199`）；发布路径与渐进步骤文本（`:119-136`）。
  - 后端 REST（`OPS_API_URL`，直连）：release（name、revision、status、canary_weight）、集群状态（release_name、phase、revision、canary_weight、mock）、动作回执（action_id、status、detail）。
  - 后端 REST（`ops-api.ts`，相对路径）：KPI（name、value、trend、unit）、文档（path、title、category、updated_at）、日志分析（summary、anomalies、suggestions、confidence、generated_by）。
  - 无 store 与 zustand 切片。
- **原型对照**（原型文件：`docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html`）：

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 头部「仅管理员」红色徽章 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:25` | 部分（文字存在，无徽章样式） | `frontend/src/app/ops/page.tsx:175` |
| 五个页签 | `Ops.dc.html` 脚本 `T` 数组 | 一致（标签相同） | `frontend/src/app/ops/page.tsx:26`、`:179-194` |
| 环境下拉 `staging ▾` | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:33` | 部分（无下拉） | `frontend/src/app/ops/page.tsx:198-200` |
| 头部用户资料 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:35` | 部分（代码硬编码个人邮箱字符串，`frontend/src/app/ops/page.tsx:202`） | `frontend/src/app/ops/page.tsx:202` |
| 运维数据四个 KPI 卡（在线用户、运行中 Run、API 错误率、事件积压） | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:181` | 缺失（代码为五个不同 KPI） | `frontend/src/app/ops/components/MetricsTab.tsx:81-127` |
| 「集群与节点」面板 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:49` | 缺失（运维数据页签无该面板） | 无 |
| 「告警」面板 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:55` | 缺失 | `frontend/src/app/ops/components/MetricsTab.tsx:68-73` |
| App 列表六列表格 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:66` | 一致（列相同） | `frontend/src/app/ops/page.tsx:64-100` |
| 点击行选中 App 并联动右侧发布详情 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:80` | 缺失（发布卡片固定为 domain-canvas） | `frontend/src/app/ops/page.tsx:103-148` |
| "发布中 · 10% 流量" 状态与阶段高亮 | `Ops.dc.html` 脚本 `updating` 与 `stages` | 缺失 | `frontend/src/app/ops/page.tsx:119-136` 为静态文本 |
| 「租户」表格与「+ 新建租户」 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:116-127` | 缺失（占位） | `frontend/src/app/ops/page.tsx:223` |
| 「用户与权限」表格与平台管理员提示 | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:129-140` | 缺失（占位） | `frontend/src/app/ops/page.tsx:224` |
| 「审计」表格（时间、操作者、操作、范围） | `docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:143-150` | 缺失（渲染的是文档列表） | `frontend/src/app/ops/page.tsx:222`、`frontend/src/app/ops/components/DocsTab.tsx:103-132` |

- **与文档设计的差距**：
  - FR-11-43：页面与路由无角色门禁（平台管理员限定缺失）。
  - FR-11-47、FR-11-49：集群操作可用，但灰度范围无服务端校验。
  - FR-11-52、FR-11-54、FR-11-55、FR-11-56：按 App 更新、兼容性门禁、晋级与渐进发布均为静态展示。
  - FR-11-63、FR-11-65、FR-11-66：指标与告警未达设计的指标集合与告警列表。
  - FR-11-67、FR-11-68：日志上传与分析的前端请求路径指向基线中不存在处理路由的相对路径。
  - FR-11-73、FR-11-74、FR-11-75：租户、用户与权限、审计页签未实现。

### 4.7.2 /automation

- **文件**：`frontend/src/app/automation/page.tsx`（`AutomationPage` 位于 `:27`）。该目录基线中仅有 `frontend/src/app/automation/page.tsx`，布局由上级布局提供（基线中无 `layout` 文件）。
- **布局**：页面内为标题区（`PageHeader`，`:35-41`）、统计区（四个 `Stat`，`:43-48`）、规则列表（`:50-105`）。
- **组件树**：`AutomationPage`（`:27`）→ `PageHeader`（`:35`，导入自 `@/components/PageHeader`）→ `Stat` 网格（`:43-48`）→ `SectionTitle`（`:50`）→ 规则卡片列表（`:52-104`，每条含触发器图标、ID、名称、启用状态、24 小时触发次数、触发器、条件、动作）。图标映射 `TRIGGER_ICON`、`ACTION_ICON`（`:9-25`）。
- **状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `automationRules` 非空 | 统计与规则卡片 | 🟡（store 切片基线中从未写入，实际始终为空） |
| 加载 | 无异步加载 | 无 | ⬜ |
| 空 | `automationRules` 为空数组 | 统计显示 0，规则列表为空，无空态提示 | ⬜（缺少空态文案与未接入说明） |
| 错误 | 无数据源错误路径 | 无 | ⬜ |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 事件式执行后端未接入 | 无提示；页头副标题称"6 INV 保证可观测、可禁用、可审计" | ⬜ |
| 禁用 | 单条规则 `enabled = false` | 卡片降低不透明度，标签显示 disabled（`:55`、`:64-68`） | ✅（仅在数据存在时） |

- **交互**：页面无按钮或表单。创建、启用、禁用与删除均无入口。现状 ⬜（FR-11-36、FR-11-38）。
- **数据**：`useStore((s) => s.automationRules)`（`:29`），字段包括 `id`、`name`、`enabled`、`trigger_kind`、`trigger_filter`、`condition_expr`、`actions[].kind`、`actions[].config`、`execution_count_24h`、`last_fired_at`（`:52-104`）。类型定义 `frontend/src/lib/store.ts:180`，初始值 `:450`（空数组）。基线中无写入方法。
- **原型对照**：基线原型目录中无自动化页原型（原型索引中仅见运维控制台对应 `/ops`）。该项记为❓：需在 `docs/prototypes/INDEX.md` 全表中确认。
- **与文档设计的差距**：
  - FR-11-38：页面展示的是事件式规则，与 Schedule Rule 无关；数据源从未写入。
  - FR-11-36：REST 与持久化未实现，页面没有未接入说明。
  - FR-11-37：Run 级配置入口未实现。

### 4.7.3 /settings?tab=automation

- **文件**：`frontend/src/app/(app)/settings/page.tsx`（设置页，`?tab=` 解析于 `:167-174`，导航项 `:88`，面板挂载于 `:238-240`）；面板组件 `frontend/src/components/settings/IntegrationPanels.tsx`（`AutomationPanel` 位于 `:264`）。
- **布局**：设置页的左侧导航列表（`frontend/src/app/(app)/settings/page.tsx:187-191`）与右侧主区（`:220-240`），顶栏由上级布局提供。
- **组件树**：`SettingsPage`（`frontend/src/app/(app)/settings/page.tsx`）→ 导航项"自动化触发"（`:88`）→ `IntegrationPanels`（`frontend/src/app/(app)/settings/page.tsx:240`，`frontend/src/components/settings/IntegrationPanels.tsx:540`）→ 标签 `PANEL_TABS`（`:514-522`）→ `AutomationPanel`（`:264`）→ 说明（`PanelIntro`，`:267`）、新建按钮（`:270-277`）、未接入徽标（`:278`）、未接入原因（`:279-281`）、触发器列表（`:284`起，数据 `AUTOMATION_TRIGGERS`，`:109-113`）。
- **状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 进入"自动化触发"标签 | 三条触发器预览（`:109-113`） | 🟡（数据为本地预览，标题与说明已声明） |
| 加载 | 无 | 无 | ⬜ |
| 空 | 无触发器 | 无空态文案 | ⬜ |
| 错误 | 无 | 无 | ⬜ |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 后端未接入 | 徽标 `NotConnectedBadge`（`:278`）与原因文案"触发器执行后端未接入 — 接入后启用新建/编辑"（`:279-281`） | ✅ |
| 禁用 | 新建按钮 | 按钮 `disabled`（`:270-274`），显示未接入原因 | ✅ |

- **交互**：唯一的交互是"新建触发器"按钮，已禁用（`:270-274`）。触发器列表项的启用状态仅为展示（`:285` 起）。现状：未接入，符合 FR-11-39 的呈现要求。
- **数据**：`AUTOMATION_TRIGGERS`（`frontend/src/components/settings/IntegrationPanels.tsx:109-113`），字段 `id`、`name`、`event`、`action`、`enabled`。无接口。
- **原型对照**：无对应原型。
- **与文档设计的差距**：
  - FR-11-39：呈现已符合未接入要求；差距在于数据为事件触发器而非 Schedule Rule。
  - FR-11-37：Run 级 Schedule Rule 的配置界面未实现，设置页不承载该功能。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Schedule Rule REST 管理 | `crates/star-api-rest/src/group_api/schedule_rules.rs` | ✅ 管理面可用（列表、读取、创建、修订） | `:338-345`（路由）、`:522-535`（CAS）、`:1086`、`:1128` |
| Schedule 领域契约与物化器 | `crates/domain-automation/src/schedule.rs` | ✅ 契约与校验；物化器仅测试调用 | `:191`、`:193`、`:229`、`:1034`、`:1130`、`:4`（无 worker 声明） |
| Schedule 持久化仓储 | `crates/star-pg-adapter/src/repository/automation_schedule.rs` | 🟡 库级实现，无生产调用者 | `:168`、`:212`、`:287`、`:385`、`:470`、`:518`、`:646`、`:706` |
| Run owner 准入与补偿 | `crates/run-owner-runtime/src/schedule_admission.rs` | 🟡 库级实现，无生产组合 | `:211`、`:356`、`:502`、`:601-657` |
| 准入投影（Run 历史） | `crates/star-api-rest/src/group_api/task_runs.rs` | ✅ | `:135`、`:259`、`:363`、`:502-515` |
| Run 历史准入显示 | `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx` | ✅ | `:170-172`、`:187-203`；挂载 `frontend/src/app/worktree/[id]/group/page.tsx:3092` |
| Infrastructure 契约与 readiness | `crates/domain-infrastructure/src/lib.rs`、`capacity.rs`、`readiness.rs` | 🟡 契约已定义，无生产 producer | `crates/domain-infrastructure/src/lib.rs:197`、`:203` |
| Infrastructure owner 准入 | `crates/infrastructure/src/infrastructure_owner_admission.rs` | 🟡 库级 | `:4` |
| Multipass 只读对账 | `crates/infrastructure/src/infrastructure_multipass_inventory_reconciliation.rs` | 🟡 只读，不注册实例 | 文件声明（`:1-4`） |
| 消息传输与准入投递 | `crates/platform-messaging-runtime/src/admission_delivery.rs` 等 | 🟡 库级，feature 门控 | 文件存在；`crates/run-owner-runtime/Cargo.toml` feature 声明 |
| 事件式 Automation domain | `crates/domain-automation/src/lib.rs` | 🟡 内存实现 | `:4-6`、`:132`、`:190`、`:295`、`:394`、`:242-258` |
| 事件式 Automation REST 与持久化 | — | ⬜ | 基线 grep 无 `/v1/automations`、无 `automation.rule` 建表 |
| `/automation` 页面 | `frontend/src/app/automation/page.tsx` | 🟡 页面存在，数据源从不写入 | `:27-52`；`frontend/src/lib/store.ts:180`、`:450` |
| 设置「自动化触发」面板 | `frontend/src/components/settings/IntegrationPanels.tsx` | ✅ 未接入呈现 | `:109-113`、`:264-282` |
| 运维控制台后端 | `crates/star-ops/src/ops_api.rs`、`ops_domain/`、`ops_ai/` | 🟡 mock 与 stub | `:94-112`（路由）、`crates/star-ops/src/ops_domain/cluster.rs:137-195`、`crates/star-ops/src/ops_domain/metrics.rs:142-143`、`crates/star-ops/src/ops_domain/log.rs:83-95` |
| 运维控制台前端 | `frontend/src/app/ops/`（`frontend/src/app/ops/page.tsx`、`components/`） | 🟡 部分页签可用，其余静态或占位 | `frontend/src/app/ops/page.tsx:162-225`；`frontend/src/app/ops/components/ClusterTab.tsx:47`、`frontend/src/lib/ops-api.ts:16` |
| 运维入口 | `frontend/src/components/UserMenu.tsx` | ✅ 入口存在，无角色门禁 | `:242-253` |
| 运维数据库 DDL | `db/migrations/2026-09-08-ops-cluster.sql`、`ops-metrics.sql`、`ops-log.sql` | 🟡 DDL 与 RLS 已定义，运行时未接入 | 见 FR-11-78 |
| star-ops 与 star-pg-adapter 接线 | `crates/star-ops/Cargo.toml` | ⬜ 未依赖 | `:45-46` 注释；基线 grep 无 `star-pg-adapter` |
| 稳定版发布编排 | `.github/workflows/release.yml` | ✅ 预检、dry_run、draft Release | `:37`、`:64-97`、`:123`、`:137-152` |
| 稳定构建工作流 | `.github/workflows/star-stable-web.yml`、`star-stable-desktop.yml`、`publish-star-canvas-services.yml` | 🟡 存在，托管运行结果 ❓ | `.github/workflows/star-stable-web.yml:52`、`:102`；`.github/workflows/publish-star-canvas-services.yml:110-113`、`:426-429` |
| CI gate 与规则集 | `.github/workflows/ci.yml`、`.github/rulesets/` | ✅ main 要求检查，dev 无 | `.github/workflows/ci.yml:383-384`、`:498-526`；`.github/rulesets/main.json:25-29` |
| Vercel 配置 | `frontend/vercel.json` | 🟡 构建命令与占位 env | `:3-8` |
| Desktop 发布配置 | `crates/star-desktop/src-tauri/tauri.conf.json` | 🟡 版本 `0.1.0`，updater 未启用 | `:4`、`:32` |
| 版本解析 | `scripts/release/resolve_star_version.py` | ✅ | `:2`、`:52` |
| Multipass 测试实例门禁 | `scripts/automation/multipass_k3s_gitops.ps1` | ✅ 上限与驱动钉死 | `:25`、`:77`、`:170` |
| Canvas K3s 清单模板 | `deploy/star-canvas-services-k3s.yaml` | 🟡 未渲染前不可部署，启动脚本未检查占位符 | `:1-3`；`scripts/start-star-backend.ps1:82-90` |
| 健康检查脚本 | `scripts/verify-star-services.sh` | ✅ 三服务映射 | `:46-48` |
| Kargo 与 Argo CD | `deploy/gitops/kargo/kargo-dev-staging.yaml`、`deploy/gitops/argocd/argocd-applications.yaml` | 🟡 单 Warehouse，按环境 Application | `deploy/gitops/kargo/kargo-dev-staging.yaml:24-26` |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 无人值守触发、重试与恢复的循环与调用者未组合（FR-11-22） | Schedule Rule 只能配置，不会按时执行 | 在 Schedule owner 中实现定时认领与物化循环，并接入 Run owner 准入与补偿；每次触发复验 run-as 授权 |
| 准入、认领与物化的库级实现无生产组合（FR-11-18、FR-11-19、FR-11-20、FR-11-21） | 契约测试通过，但端到端路径不存在 | 组合 Schedule owner、Run owner 与 Infrastructure owner 的进程入口，并补充跨 owner 集成测试 |
| 事件式 Automation 的 REST、持久化与执行器未接入（FR-11-36） | `/automation` 页面与设置面板只能展示本地数据 | 决定事件式规则是否保留；保留则建表、实现 REST 与执行器，否则在页面标注未接入 |
| `/automation` 页面无空态与未接入说明（4.7.2） | 用户看到空统计与空列表，无法区分未接入与无数据 | 增加空态与未接入提示，并与 FR-11-36 的状态一致 |
| `/ops` 无平台管理员门禁（FR-11-43） | 任何登录用户可见入口与页面；服务端不校验角色 | 在 star-ops 增加鉴权层，依赖 star-context 的 ActorContext，并在页面与菜单按角色显示 |
| 运维前端的 metrics、docs、log 请求使用相对路径 `/api/ops/*`（FR-11-67、FR-11-63），基线无处理路由 | 指标、文档与日志上传在 Next 源上会失败 | 统一为 `NEXT_PUBLIC_OPS_URL` 基址，或在 Next 中增加 rewrite；ClusterTab 当前为直连，应一并统一 |
| 运维前端默认直连 `http://localhost:8090`（frontend/src/app/ops/components/ClusterTab.tsx:47） | 非本机部署无法使用集群操作 | 在部署配置中注入 `NEXT_PUBLIC_OPS_URL` 并核对 CORS |
| 页头硬编码个人邮箱字符串（`frontend/src/app/ops/page.tsx:202`） | 个人数据进入前端包与界面 | 改为从会话读取，移除硬编码 |
| 集群灰度权重无服务端范围校验（FR-11-49） | 非法值只在脚本侧暴露 | 在 `ops_domain/cluster.rs` 的请求解析中校验 0-100 |
| 原子化发布、兼容性门禁、晋级与渐进发布为静态展示（FR-11-52 至 FR-11-56） | 页面可能被理解为可用的发布能力 | 实现 App 清单与 Kargo 按 App Warehouse，或在页面标注未接入 |
| 审计页签渲染文档列表，`ops_cluster_action_log` 无写入（FR-11-75） | 无操作审计事实 | 在集群操作路径写入审计表，并实现审计查询接口 |
| `star-ops` 未接入 star-pg-adapter 与 RLS 运行时（FR-11-79） | 运维数据库表无运行时使用 | 接入 ops 仓储，并在请求中设置租户上下文 |
| 请求体上限未在路由层应用（FR-11-81） | 仅日志 content 有上限，其他路由无上限 | 在 `ops_api.rs` 路由层应用 `RequestBodyLimitLayer` 并删除误导性注释 |
| Vercel 形态的环境契约、Preview 隔离与 Production 发布隔离未实现（FR-11-85、FR-11-93） | 平台构建可能缺少后端配置或误用生产凭据 | 在 `vercel.json` 与构建脚本中按环境声明变量并校验；Preview 不注入生产 secret |
| 客户端包含 `NEXT_PUBLIC_API_KEY` 读取（FR-11-89） | secret 可能进入浏览器包 | 移除 `NEXT_PUBLIC_API_KEY` 读取，凭据只在 BFF 服务端注入 |
| 稳定版版本与 Desktop 产品版本仍为 `0.1.0`（FR-11-99） | 版本源与产品版本不一致 | 由 tag 派生各产品版本，并在构建中写入 |
| 许可仍为 Apache-2.0（FR-11-100） | 与 MIT 发布门禁和 LICENSE 不一致 | 统一 Cargo 元数据为 MIT 并核对发布门禁 |
| 无 Argo ApplicationSet、Argo Rollouts 与 App 级 Kargo 链（FR-11-58 至 FR-11-61） | 无法按 App 独立构建、晋级与渐进回滚 | 为各 App 建立清单、Warehouse、Stage 与 Rollout，并补充分析模板 |
| Canvas 清单模板未渲染即存在于仓库（FR-11-115） | 手工误应用未渲染清单的风险 | 在启动脚本中检查占位符，并在 CI 中验证渲染结果 |
| K3s 两实例运行验收无运行证据（FR-11-119） | 本地测试轨道的容量与恢复结论未经证实 | 运行脚本并保存 inventory 与 K3s ready 输出作为证据 |
| 文档页 `/${path}` 链接无对应路由（FR-11-72） | 文档链接可能打不开 | 在浏览器中确认；如不可用则提供文档查看路由或改为外链 |
| 原型差异：运维数据页签的 KPI 为五个不同指标，原型为四个业务 KPI（`docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:181`） | 视觉与指标定义不一致 | 以设计文档确定指标集合，并同步原型或代码 |
| 原型差异：缺少「集群与节点」「告警」面板（`docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:49`、`:55`） | 运维总览信息不完整 | 增加节点与告警数据接口，按 FR-11-48、FR-11-66 实现 |
| 原型差异：App 列表无行选中与联动详情，无"发布中"状态（`docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:80`） | 发布操作的状态反馈缺失 | 增加选中状态与发布状态机，与 FR-11-52 同步实现 |
| 原型差异：租户、用户与权限、审计页签为占位或文档列表（`docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:116-150`） | 页面与原型的核心管理能力未实现 | 按 FR-11-73 至 FR-11-75 实现对应接口与表格 |
| 原型差异：环境下拉与头部红色徽章未实现（`docs/prototypes/7 · 运维控制台（仅管理员）-html/Ops.dc.html:25`、`:33`） | 视觉与交互不一致 | 实现环境切换与徽章样式，环境列表来自配置 |

## 7. 验收与测试

| 范围 | 现有测试与位置 | 验证内容 | 未验证内容 |
|---|---|---|---|
| Schedule Rule 路由与授权 | `crates/star-api-rest/src/group_api/schedule_rules.rs` 测试块（`:1905-1950`，`work-item:read`、`work-item:write` 令牌） | 路由的 scope 与拒绝路径 | 修订 CAS 冲突与幂等重放的完整路径 ❓；托管 PostgreSQL 行为 |
| Schedule 领域契约 | `crates/domain-automation/src/schedule.rs` 测试块（物化用例位于 `:1502` 起） | 版本常量、DST、misfire、物化输出 | 与 PostgreSQL 的一致性 |
| 准入 PostgreSQL 集成 | `crates/run-owner-runtime/tests/schedule_admission_pg.rs`（文件存在） | 准入与补偿的库级路径 | 生产组合（无调用者） |
| 准入投影 | `crates/star-api-rest/src/group_api/task_runs.rs` 内 `schedule_admission_state` | 投影判定顺序 | 历史数据的游标稳定性 ❓ |
| 运维后端 | `crates/star-ops/tests/it_cluster_update.rs`、`it_cross_module.rs`、`it_db_integration.rs`、`it_docs_list.rs`、`it_log_ai.rs`、`it_metrics_summary.rs`；`ops_api.rs` 测试块（`:470` 起，覆盖 release 列表、5 KPI、1 MiB 超限、健康检查） | 路由行为与 mock 返回 | 角色门禁（不存在）；真实 PostgreSQL 运行时（未接入） |
| 设置自动化面板 | `frontend/src/components/settings/IntegrationPanels.test.tsx:84-94` | 未接入状态与新建按钮禁用 | 与 Schedule 的一致性（不适用） |
| 运维前端 | `frontend/src/app/ops/` 下无测试文件（基线 `ls-tree` 可核对） | 无 | 页签切换、集群操作、相对路径请求的端到端行为 |
| `/automation` 页面 | 基线中无测试文件 | 无 | 空态、未接入 |
| Run 历史准入显示 | `TaskRunHistoryPanel.tsx` 相关测试 ❓（未检索） | ❓ | ❓ |
| 发布预检与编排 | `.github/workflows/release.yml` 自身门禁（tag 语法、main 祖先、CI gate） | 预检逻辑 | 托管运行结果 ❓ |
| 版本解析 | `scripts/release/resolve_star_version.py`（测试 ❓） | 解析与错误类 | ❓ |
| Multipass 门禁 | `scripts/automation/multipass_k3s_gitops.ps1`（实例上限与 hcs 驱动） | 门禁脚本内的检查 | 两实例 K3s 运行验收（FR-11-119） |
| CI gate 聚合 | `.github/workflows/ci.yml:498-526` 与 `scripts/ci/gate.py` | 必需检查聚合 | ❓（逐行未核对） |

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F25-automation-schedule.md | Schedule Rule 的 REST、契约、准入与物化需求；事件式 Automation 模型；`/automation` 与设置面板的页面要求 | 多处行号与基线不一致：`revalidate_project_capacity` 位于 `crates/run-owner-runtime/src/schedule_admission.rs:601` 而非 `:512`；Run 历史挂载位于 `frontend/src/app/worktree/[id]/group/page.tsx:3092` 而非 `:3114`；store 初始值位于 `frontend/src/lib/store.ts:450`；`require_scope` 的名称在基线中不存在，scope 判断内联于 `crates/star-api-rest/src/group_api/schedule_rules.rs:604-606` | 以基线行号为准；FR-11-36 与 FR-11-37 判为 ⬜；FR-11-23 的分支快照并入 FR-11-21 |
| F26-ops-console.md | 运维控制台的页签、集群操作、指标、日志分析、文档、数据库与三语要求 | 大部分行号与基线一致；`ops_api` 路由为 `/api/ops/*` 而非 `/ops/v1/*`；前端请求路径为相对路径且基线无处理路由 | 以基线为准；FR-11-77 判为 ⬜；FR-11-67 与 FR-11-68 增补相对路径缺口 |
| F44-deploy-release.md | Vercel 形态、BFF 安全、稳定发布、SBOM 与 attestation、Canvas 镜像与 K3s、Multipass 门禁 | `frontend/vercel.json` 基线新增 `env` 块，与源文档所述"无环境配置字段"不同；`Cargo.toml` 的 rust-version 与 license 行号为 213 与 215；`publish` 与稳定构建工作流的部分行号未逐行核对 | `vercel.json` 以基线为准，FR-11-85 与 FR-11-93 判为 ⬜；Cargo 行号以基线为准；未核对项保留 ❓ |
| 原型目录"7 · 运维控制台（仅管理员）-html"（`Ops.dc.html`、`README.md`） | 运维控制台的头部、五个页签、总览、App 表与发布详情、租户、用户与权限、审计布局 | 原型包含告警、节点、租户配额、用户列表与审计表，代码未实现；原型的 KPI 与代码的指标不同 | 原型作为设计来源；代码为现状；差异记入 6 与 4.7.1 |
| docs/prototypes/INDEX.md | 原型与页面映射中的运维条目 | 索引仅列出运维控制台对应 `/ops` | 用于确认 `/ops` 的原型对应关系；自动化页无对应原型（❓） |
| 设计文档引用（SRS-OPS-CONSOLE-001、OPS-BASIC-DESIGN-001 等） | 源文档引用的运维需求编号（FR-OP-001 至 FR-OP-005）与设计条目 | 未逐一打开；编号仅作为需求标签保留 | 不作为现状依据；现状以代码基线为准 |
| 开发者调试脚本与页面（`scripts/automation/`、`/automation-debug`） | 调试控制台与脚本清单 | 与产品功能无直接关系 | 不纳入产品页面；FR-11-90 仅记录其代理行为 |
| `crates/star-scheduler` | 甘特与关键路径计算库 | 与 Schedule Rule 无关 | 排除在本功能之外 |
