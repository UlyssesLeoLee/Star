# F23 任务编排：LangGraph TMO 与子任务绑定

> 状态摘要: TMO 七个节点（M-N1..M-N7）与子任务绑定（spawn_subtask，M-N8 语义）以 Python 函数和进程内状态实现于 `scripts/automation/task_ops/`，经 `console_server.py` 挂载的 FastAPI 路由暴露，其中 summarize、reassign、spawn 无 HTTP 路由；代码未使用 LangGraph，1:1 独占守门与生命周期联动未接入调用路径，任务卡、底端聊天栏到 TMO 的前端入口均未接通。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 用户在底端聊天栏或任务卡上对多张任务卡做全局管理：合并、拆分、依赖编排（DAG）、批量操作、跨卡汇总、重新分配子代理类型、元数据编辑（TMO，F-19..F-25）。
- 在父任务卡下派生"1 派生 1"的绑定子任务，子卡独占一个 SA-XX 子代理，不可 reassign、merge、split，受父卡配额与子卡 token 预算约束（F-26..F-32）。
- 两组操作均由 L0 唯一协调，L1 任务卡子代理之间不直接通信（守门 #13 a）。

### 1.2 范围内 / 范围外

范围内:

- TMO 节点 M-N1..M-N7 及其 HTTP 与内部调用路径。
- spawn_subtask 绑定路径（M-N8 spawn 语义）及设计中的 C-23..C-30 组件。
- 与上述操作相关的前端入口、持久化（SQLite 元数据表、PostgreSQL 三表 DDL）。

范围外:

- 任务卡 CRUD 与看板，见 F04 任务看板（`docs/features/F04-task-board.md`）。
- M-N8 `create_node`（任务卡创建 + 自动 worktree + agent 接管），其设计来源为 ADR-0049，与本文 M-N8 同号冲突，见 §8 裁决 3。
- L1 子代理 SA-01..SA-09 的业务子图与 Agent 运行时。
- Rust 桌面端 UI。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 任务卡 Owner / 项目管理者 | 在聊天栏发令"合并任务 a 和 b"；在任务卡上对多张卡批量暂停；为卡设依赖；改名、标签、备注（UC-09..UC-13, S-06） |
| 父任务的执行者 | 在父卡上右键 "Spawn sub-task"，选择 SA-XX 类型派生子卡，子卡由专属子代理执行（UC-14, UC-15） |
| 租户管理员 | 配置每父卡子卡配额与每子卡 token 预算（UC-18，设计为 Master SCD Type 2） |
| L0 顶层代理 | 唯一的跨任务操作入口；接收聊天栏意图并路由到 TMO 节点（设计，02 §2.6） |

## 3. 需求

优先级说明: 标 P0* 或 P1* 的子任务条目，seed 文档未标注优先级，本表按 `docs/architecture/2026-09-09-subtask-binding/02-basic-design.md:42` 的核心三件套（C-23..C-25）与 M-N8 主路径推定。TMO 条目的优先级取自 `docs/architecture/2026-09-03-langgraph/01-requirements.md:357-363`。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-23-01 | 任务卡合并（F-19 / UC-09 / M-N1）：a+b 生成 merged_task，原卡 stash checkpoint 后置为 superseded | P0 | 🟡 | `scripts/automation/task_ops/nodes/merge_node.py:122-133`（superseded_by、superseded_at 写入）；`scripts/automation/api/routes_tmo.py:98-148`（POST /merge）；`routes_tmo.py:112-120`（未知任务注入 SA-09 mock）。缺：状态在请求内的 manager 实例中，无持久化，无前端调用方。 |
| FR-23-02 | 任务卡拆分（F-20 / UC-10 / M-N2）：a 拆为 a1+a2，snapshot checkpoint，a 标记 superseded 并记录 split_into | P0 | 🟡 | `nodes/split_node.py:101-106`（_snapshot_target）、`163-166`（_mark_target_superseded_with_split_into）；`routes_tmo.py:240`（POST /split）。缺：同 FR-23-01。 |
| FR-23-03 | 依赖编排 DAG（F-21 / UC-11 / M-N3）：dep_set 增删边，提交前做环检测 | P0 | 🟡 | `task_ops/relationship_graph.py:77, 103`（TaskRelationshipGraph.add_task）；`task_ops/dag_validator.py:58-59`；`routes_tmo.py:307-308`（模块级 _GRAPH 与 _REORDER_NODE）、`337`（POST /dependencies）、`372`（DAGValidator 调用）、`435`（/dependencies/validate）、`459`（POST /reorder）、`481`（GET /graph）。缺：图为进程内模块变量。 |
| FR-23-04 | 批量操作（F-22 / UC-12 / M-N4）：N 张卡 asyncio.gather 执行 action，≥80% 成功，否则全部回滚 | P0 | 🟡 | `task_ops/bulk_queue.py:10-11, 68-69, 86, 209`；`routes_tmo.py:553`（POST /bulk）。缺：`nodes/bulk_node.py:27-28` 默认使用 mock card_action，未接任务卡真实动作。 |
| FR-23-05 | 跨任务汇总（F-23 / UC-13 / M-N5）：聚合 N 个 SubAgentState，LLM 表格化 | P1 | 🟡 | `nodes/summarize_node.py:56-58, 73`（mock LLM，注释称永不调用外部 API）；`manager.py:224-226`（dispatch 分支）。缺：无 HTTP 路由，`routes_tmo.py:5, 10` 标注 planned。 |
| FR-23-06 | 子代理重新分配（F-24 / M-N6）：SA-XX 类型切换，原 checkpoint 保留 | P1 | 🟡 | `nodes/reassign_node.py:99`（_preserve_checkpoint）、`174`（reassign_node）；`manager.py:227-229`。缺：无 HTTP 路由（`routes_tmo.py:5, 11` planned）；未调用 ExclusiveBindingGuard（见 FR-23-22）。 |
| FR-23-07 | 元数据编辑（F-25 / UC-13 / M-N7）：任务元数据写入 task_metadata，Master 数据必带 tenant_id 与 workspace_id | P1 | 🟡 | `routes_tmo.py:624-635`（SQLite 路径与 init_schema）、`638-644`（请求体必填 tenant_id、workspace_id）、`688`（POST /metadata）、`743, 776, 797`（GET 三个查询）；`nodes/metadata_node.py:240-264`；`task_ops/task_metadata_ddl.py:37`；`tests/integration/test_routes_tmo_metadata.py`。缺：无 RLS 的数据库侧实现。 |
| FR-23-08 | 血缘字段 parent_task_id、merged_from、split_into、superseded_by 100% 填且跨 session 可查（NFR-TMO-04） | P0（随 F-19、F-20、F-25） | 🟡 | `nodes/merge_node.py:130`（superseded_by）；`nodes/split_node.py:163`（split_into）；`task_ops/compat.py:46-47`（字段约定注释）。缺：血缘只存在于进程内 sub_pool，未写入 task_metadata 表。 |
| FR-23-09 | 合并原子性：部分失败时 a、b 状态还原（NFR-TMO-01） | P0（随 F-19） | ⬜ | `nodes/merge_node.py:167` 起的流程为顺序步骤（stash、dispatch、mark superseded）；`task_ops` 内 rollback、compensate 仅出现于 `bulk_queue.py`。 |
| FR-23-10 | 拆分可逆：可基于 split snapshot 重新派发（NFR-TMO-02） | P0（随 F-20） | 🟡 | `nodes/split_node.py:101-106`（snapshot 写入）。缺：无从 snapshot 恢复或重派的代码路径。 |
| FR-23-11 | 批量一致性：≥80% 成功视为 partial success，失败 >20% 全部回滚（NFR-TMO-03） | P0（随 F-22） | 🟡 | `task_ops/bulk_queue.py:68-69`（默认阈值 0.20）、`86`（ROLLED_BACK 状态）。缺：真实 card action 未接入（见 FR-23-04）。 |
| FR-23-12 | DAG 校验：提交前 O(V+E) 环检测，检测到环则拒绝并中断（NFR-TMO-05） | P0（随 F-21） | 🟡 | `task_ops/dag_validator.py:59`；`nodes/reorder_node.py:14, 22-24`（ReorderInterrupted 协议）。缺：中断如何被父图处理未接线。 |
| FR-23-13 | 守门 #13 a：跨任务操作只经 L0 唯一协调者 TaskOperationsManager | P0 | 🟡 | `task_ops/manager.py:177-184`（类定义与唯一入口注释）、`206-250`（dispatch）。缺：`routes_tmo.py:110, 155, 894` 每个请求新建 manager 实例，不是单例；`manager.py:61` 的 SubAgentPool 与 `compat.py:105` 的 SubAgentPool 是两套实现。 |
| FR-23-14 | L0 以 LangGraph StateGraph 编排 TMO 节点，checkpoint 与 interrupt 由 LangGraph 承载（ADR-0046；02 §2.6） | P0 | ⬜ | `scripts`、`tests`、`tools` 内无 `from langgraph` 或 `import langgraph` 或 `StateGraph` 调用；唯一命中为注释 `nodes/bulk_node.py:30`。`docs/reports/G-TMO-05-SDK-FINDINGS.md:4` 结论为"Star 仓用纯 Python 概念 interrupt，不依赖 LangGraph SDK"。见 §8 裁决 1。 |
| FR-23-15 | 底端聊天栏发令（UC-09..UC-13；S-06）：自然语言意图路由到 TMO 操作 | P0 | ⬜ | `frontend/src/components/chat/ChatPanel.tsx:252-266` 仅 POST `${BFF_BASE_URL}/v1/chat/send`，失败回落本地 stub；聊天组件内无 TMO 操作关键词。 |
| FR-23-16 | 任务卡上的 TMO 操作入口（合并、拆分、依赖、批量） | P1 | ⬜ | `frontend/src` 内无 `/api/tmo/` 的前端调用；`frontend/src/lib/store.ts:1642` 的 TMO 直连只在 `dispatchTmoCreate` 中，而其调用方 `createWorkItem`（`store.ts:732`）在 `frontend/src` 内无调用者。 |
| FR-23-17 | M-N8 任务卡创建、自动 worktree、agent 接管（ADR-0049 语义，与本文 M-N8 同号） | 随 ADR-0049 | 🟡 | `routes_tmo.py:872-936`（POST /create）；`manager.py:233-236`、`263`；`nodes/create_node.py:50, 164-180`（mock git worktree 子进程）；`frontend/src/lib/store.ts:732-757, 1617-1666`。缺：前端调用方缺失；worktree 为 mock。 |
| FR-23-18 | 父卡派生绑定子卡（F-26 / UC-14 / M-N8 spawn_subtask）：7 步原子化，子卡为 running，父卡状态不变 | P0* | 🟡 | `task_ops/spawn_subtask/spawn_subtask_node.py:101-193`（7 步）、`195-196`（5 类失败审计）；唯一调用方为 `spawn_subtask/cli.py:90`（subprocess 入口）。缺：无 HTTP 路由，`console_server.py:214-221` 挂载列表与 `routes_tmo.py` 中均无 spawn 路由。 |
| FR-23-19 | spawn 协议与模型（F-27）：请求与结果结构、入口标注、bound_by 约束 | P0* | 🟡 | `spawn_subtask/models.py:30-35`（SA 类型集合、spawned_via 集合、bound_by 正则）、`44`（SpawnSubtaskRequest）、`85-97`（SpawnSubtaskResult.to_dict）。 |
| FR-23-20 | 1:1 绑定字段（F-28）：exclusive_owner_task_id、bound_at、bound_by、bound_via 写入子卡 | P0* | 🟡 | `spawn_subtask/child_factory.py:10-13`（字段约定）、`23-27`（ChildSubAgentFactory.create）；状态存于进程内 `compat.py:57`。缺：write-once 未在代码中强制。 |
| FR-23-21 | 父子生命周期联动（F-29 / UC-16）：父 cancel、pause、resume、fail 联动子卡，延迟 ≤1s | P0* | 🟡 | `spawn_subtask/lifecycle_linkage.py:32-36`（LifecycleAction）、`39`（LifecycleLinkageManager）、`46`（on_parent_state_change）、`106`（on_child_fail）。缺：仓内无生产调用方；延迟指标无测试。 |
| FR-23-22 | 1:1 独占守门（F-30 / UC-17）：exclusive 子卡禁止 reassign、merge、split | P0* | 🟡 | `spawn_subtask/exclusive_guard.py:21-60`（check_reassign_allowed、check_merge_allowed、check_split_allowed）；`spawn_subtask/tests/test_m26_spawn_subtask_node.py:186-200`（测试中直接调用）。缺：`nodes/merge_node.py`、`nodes/split_node.py`、`nodes/reassign_node.py` 均未调用上述守门（grep 确认）。 |
| FR-23-23 | 子卡配额（F-31 / UC-18）：每父卡 ≤2 个子卡；每子卡默认 100K token | P0* | 🟡 | `spawn_subtask/quota_registry.py:25-26`（默认值）、`29-43`（query）、`46-59`（increment）；`spawn_subtask/token_budget.py:35-59`（record，生产代码无调用）；存储为 `compat.py:207`（QuotaConfigStore 内存版）。 |
| FR-23-24 | 父卡状态互斥（F-26 互斥表）：父卡不在 running 或 paused 时拒绝 spawn | P0* | 🟡 | `spawn_subtask/spawn_validator.py:31, 35-41`（ALLOWED_PARENT_STATES 为 running、paused）；`spawn_subtask_node.py:110-113`。 |
| FR-23-25 | 任务卡右键 "Spawn sub-task" 入口与 modal（F-32 / UC-14） | P1* | 🟡 | `frontend/src/app/tasks/components/SpawnSubtaskModal.tsx:56-133`（modal 与提交）；`frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts:21-43`（Next 代理）。缺：`frontend/src` 内无 modal 引用（grep 仅命中自身）；无右键菜单代码（grep `contextmenu` 无匹配）。 |
| FR-23-26 | 聊天栏 spawn（UC-15） | P1* | ⬜ | 同 FR-23-15；上游无 spawn 路由可调用。 |
| FR-23-27 | 子卡 token 预算超限时抛出 SubTaskTokenBudgetExhausted（NFR-SB-04） | P1* | 🟡 | `spawn_subtask/token_budget.py:59`；`spawn_subtask/exceptions.py:38`。缺：生产代码无调用方。 |
| FR-23-28 | 子卡数据分类（NFR-SB-05）：sub_task_binding 为 T（追加），sub_task_runtime 为 W（短 TTL），task_quota_config 为 M（SCD Type 2） | P0* | 🟡 | `db/migrations/001_sub_task_binding.sql:1-6, 19`（T）；`002_sub_task_runtime.sql:1-8, 13`（W）；`003_task_quota_config.sql:1-4, 16`（M）。分类已在 DDL 注释中标注；DDL 未被任何 runner 引用（见 FR-23-30）。 |
| FR-23-29 | spawn p95 ≤200ms（NFR-SB-01） | P1* | ❓ | 仓内无 E2E-14 命名的测试文件；`spawn_subtask/tests/test_m26_spawn_subtask_node.py:176-177` 仅有 E2E-15 语义的进程内用例。需在 HTTP 链路可用后做压测确认。 |
| FR-23-30 | 三张 PostgreSQL 表的持久化（sub_task_binding、sub_task_runtime、task_quota_config） | P0* | ⬜ | `db/migrations/001_sub_task_binding.sql:19`、`002_sub_task_runtime.sql:13`、`003_task_quota_config.sql:16` 存在 CREATE TABLE；scripts、.github、tools、tests 中无引用这三个文件的 runner（grep `db/migrations` 仅命中其他迁移）；crates 中无对应 adapter（grep 表名无匹配）。 |

* 子任务条目（FR-23-18..FR-23-30）的优先级为推定值，见本节开头说明。

## 4. 设计

### 4.1 概念模型

- **L0 唯一协调者**：`TaskOperationsManager`（`scripts/automation/task_ops/manager.py:177-184`）是设计中唯一的跨任务操作入口（02 §2.6，C-16）。类与 `dispatch`（`manager.py:206-250`）存在；HTTP 层每个请求新建实例（`routes_tmo.py:110, 155, 894`）。
- **TMO 节点**：M-N1..M-N7 实现为独立的 async 函数（`nodes/merge_node.py:167`、`split_node.py:229`、`reassign_node.py:174`、`metadata_node.py:282`、`summarize_node.py`、`bulk_node.py:80`、`reorder_node.py:147`）。节点之间没有图边，路由是 `manager.py:218-236` 的 if/elif 分支。
- **子代理池与状态**：`manager.py:52-66` 的 SubAgentHandle 与 SubAgentPool 为请求内对象（含 checkpoints 列表，`manager.py:57`）；spawn 路径使用 `compat.py:105` 的 SubAgentPool，状态存于模块级字典 `compat.py:57`。两者并存（见 FR-23-13）。
- **依赖图**：`TaskRelationshipGraph`（`relationship_graph.py:77`）保存任务间的边，依赖图在 `routes_tmo.py:307` 为模块级变量。
- **子卡绑定**：spawn 相关模块位于 `scripts/automation/task_ops/spawn_subtask/`，包括 validator、quota、exclusive guard、lifecycle linkage、token budget、child factory、event bus 与 CLI。
- **子代理类型 SA-01..SA-10**：Python 侧以 `models.py:30` 的 `SA_TYPE_VALUES` 表示；SA-10 任务编排子代理为 `sub_agent/types/sa_10_task_orchestrator.py:48`（SA10TaskOrchestrator）。Rust 侧仅有枚举变体 `crates/star-context-tiering/src/lib.rs:50-51`（Sa10TaskOrchestrator）。
- **普通子任务（与绑定无关）**：`frontend/src/lib/store.ts:641-660`（addSubTask，写入 parent_id 与 "sub-task" 标签）由 `frontend/src/components/board/WorkItemDetailDrawer.tsx:738, 752` 调用；Rust 侧 `crates/domain-work-item/src/lib.rs:176-177` 有 Subtask 工作项类型。这些都是层级关系，不是 1:1 独占绑定，不计入 FR-23-18..FR-23-30。

### 4.2 数据模型

| 对象 | 字段或约定 | 存储 | 状态 | 证据 |
|---|---|---|---|---|
| SubAgentHandle（manager 内） | task_type、state、checkpoints 列表 | 请求内进程对象 | 🟡 | `manager.py:52-66`、`57` |
| SubAgentState（spawn 路径） | dict 子类，含绑定字段 | 进程内模块字典 | 🟡 | `compat.py:42-60`、`57` |
| 绑定字段（4 个） | exclusive_owner_task_id、bound_at、bound_by、bound_via | 同上 | 🟡 | `spawn_subtask/child_factory.py:10-13` |
| SpawnSubtaskRequest / SpawnSubtaskResult | 请求含 parent_task_id、child_sa_type、child_name、bound_by、spawned_via；结果含 child_task_id、status、quota_remaining | 无持久化，作为返回值 | 🟡 | `spawn_subtask/models.py:44, 85-97` |
| 任务关系边 | task_id、parent_task_id、status、metadata（edge_type = spawn_exclusive） | 模块级 _GRAPH | 🟡 | `relationship_graph.py:55, 77, 103`；`spawn_subtask_node.py:157-168` |
| 审计日志 | event_type、parent_task_id、child_task_id 等，append 语义 | 进程内列表 | 🟡 | `compat.py:143`；`manager.py:183`；`spawn_subtask_node.py:173-179` |
| 任务卡 superseded 状态 | status、superseded_by、superseded_at | 进程内 sub_pool | 🟡 | `merge_node.py:127-132` |
| task_metadata（及 _scd、_audit、_session） | 元数据当前行含 tenant_id、workspace_id、version、is_current | SQLite，默认 `data/task_metadata.sqlite`，可由 `STAR_TASK_METADATA_DB_PATH` 覆盖 | 🟡 | `task_metadata_ddl.py:37, 74, 92, 111`；`task_metadata_repo.py:39-53`；`routes_tmo.py:624-635` |
| sub_task_binding（T） | 子任务绑定事实 | PostgreSQL DDL | ⬜ | `db/migrations/001_sub_task_binding.sql:19` |
| sub_task_runtime（W） | 子任务运行时状态，24h TTL | PostgreSQL DDL | ⬜ | `db/migrations/002_sub_task_runtime.sql:13` |
| task_quota_config（M） | 父卡配额，SCD Type 2 | PostgreSQL DDL；代码使用内存版 | ⬜ | `db/migrations/003_task_quota_config.sql:16`；`compat.py:207` |

### 4.3 接口

| 接口 | 处理位置 | 挂载与可达性 | 调用方 | 状态 |
|---|---|---|---|---|
| POST /api/tmo/merge | `routes_tmo.py:98` | `console_server.py:209-210` 挂载 | 仅测试与 e2e | 🟡 |
| GET /api/tmo/operations | `routes_tmo.py:151` | 挂载 | 无前端调用 | 🟡 |
| POST /api/tmo/split | `routes_tmo.py:240` | 挂载 | 无前端调用 | 🟡 |
| POST /api/tmo/dependencies；GET、DELETE 及 /dependencies/validate | `routes_tmo.py:337, 399, 410, 421, 435` | 挂载 | 无前端调用 | 🟡 |
| POST /api/tmo/reorder | `routes_tmo.py:459` | 挂载 | 无前端调用 | 🟡 |
| GET /api/tmo/graph | `routes_tmo.py:481` | 挂载 | 无前端调用 | 🟡 |
| POST /api/tmo/bulk；GET /api/tmo/bulk/health | `routes_tmo.py:553, 591` | 挂载 | 无前端调用 | 🟡 |
| GET /api/tmo/relationships | `routes_tmo.py:606` | 挂载 | 无前端调用 | 🟡 |
| POST /api/tmo/metadata；GET /metadata/_health、/metadata/{task_id}、/history、/audit | `routes_tmo.py:688, 730, 743, 776, 797` | 挂载 | 无前端调用 | 🟡 |
| POST /api/tmo/create | `routes_tmo.py:872` | 挂载（`console_server.py:220`） | `store.ts:1642` 直连，但无调用者 | 🟡 |
| POST /api/tmo/summarize | 无；`routes_tmo.py:5, 10` 标注 planned | 无 | 无 | ⬜ |
| POST /api/tmo/reassign | 无；`routes_tmo.py:5, 11` 标注 planned | 无 | 无 | ⬜ |
| POST /api/tmo/spawn_subtask | 无；`console_server.py:214-221` 挂载列表与 `routes_tmo.py` 均无 | 无 | Next 代理与 modal（见下） | ⬜ |
| Next 路由 /tasks/api/tmo/spawn_subtask | `frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts:21-43`，转发到 `FASTAPI_BASE`（默认 127.0.0.1:8080，`route.ts:19`） | Next App Router | `SpawnSubtaskModal.tsx:109` | 🟡（上游路由缺失） |
| CLI spawn_subtask | `spawn_subtask/cli.py:1-91`，`python -m ...cli spawn_subtask` | subprocess | 无调用方 | 🟡 |
| Next 重写规则 | `frontend/next.config.js:48-57` 仅把 /api/v1 代理到 star-api-rest | 无 /api/tmo 重写 | — | ⬜ |

注: `console_server.py:199-229` 为 TMO 路由挂载块，调试控制台的 CORS 允许 localhost:3000 与 localhost:3100（`console_server.py:173-176`），默认监听地址为 127.0.0.1（`console_server.py:391`）。

`crates/star-api-rest` 中无 TMO 路由，亦无子任务绑定路由（其中的 Subtask 仅是工作项类型，`routes/work_items.rs:198`，见 §5）。设计中的 `POST /api/tmo/*` 端点（`docs/architecture/2026-09-03-langgraph/02-basic-design.md:1009-1016`）以 console 进程为承载，不在 Rust 服务中。

### 4.4 状态机与关键流程

**任务卡状态（merge 与 split）**：merge 后源卡进入 superseded 终态，`superseded_by` 指向 merged_task（`merge_node.py:127-132`）；split 后源卡进入 superseded 并记录 split_into（`split_node.py:163-166`）。设计要求原记录保留、不删除（守门 #13 d）；代码以进程内对象实现，尚无持久化保证。

**merge 流程**：docstring 描述为 validate → stash_state → dispatch SA-10 → mark superseded → emit UI events（`routes_tmo.py:102-107`），对应 `merge_node.py:59`（_stash_states）、`75`（_dispatch_merged_task）、`122`（_mark_superseded）、`136`（_emit_ui_events）。

**spawn_subtask 7 步**（设计：`02-basic-design.md:123-137`；代码：`spawn_subtask_node.py:101-193`）：

| 步骤 | 设计要求 | 代码位置 | 状态 |
|---|---|---|---|
| 1 | 校验父卡状态（running 或 paused） | `spawn_subtask_node.py:110-113` | 🟡 |
| 2 | 校验 SA 类型，SA-10 不能自嵌套 | `spawn_subtask_node.py:115-116`（注释称 SA-10 在请求构造期已拒绝）；`spawn_validator.py:46` | 🟡 |
| 3 | 查询配额，≤2 | `spawn_subtask_node.py:119-126` | 🟡 |
| 4 | 生成 st- 前缀子卡 id，检查自指 | `spawn_subtask_node.py:130-131` | 🟡 |
| 4b | 父卡非 exclusive（防链式污染） | `spawn_subtask_node.py:134-136` | 🟡 |
| 5 | ChildSubAgentFactory.create，写入绑定字段 | `spawn_subtask_node.py:139-147` | 🟡 |
| 6 | SubAgentRegistry.spawn，子卡为 running | `spawn_subtask_node.py:150-154` | 🟡 |
| 7 | 挂边、配额自增、审计追加 | `spawn_subtask_node.py:157-179` | 🟡 |

父卡状态在 spawn 后保持不变（`spawn_subtask_node.py:181`，注释"不 supersede"）。失败的 5 类异常在 `spawn_subtask_node.py:195-196` 被捕获并审计，其余异常的处理路径未在本核对中逐行确认。

**生命周期联动**：LifecycleAction 为 cancel、pause、resume、fail（`lifecycle_linkage.py:32-36`）；设计规定父 cancel 后子卡进入 cancelling 再到 cancelled，延迟 ≤1s（`docs/architecture/2026-09-09-subtask-binding/01-requirements.md:235`，NFR-SB-03）。代码中的映射逻辑存在于 `on_parent_state_change`（`lifecycle_linkage.py:46`），但无调用方。

**批量流程**：flush 通过 asyncio.gather 执行，失败率超过阈值时进入 ROLLED_BACK（`bulk_queue.py:68-69, 86, 209`）。

### 4.5 权限与安全

| 项 | 设计要求 | 代码现状 | 状态 |
|---|---|---|---|
| 租户与工作区隔离 | Master 数据必带 tenant_id 与 workspace_id（守门 #13 c） | 元数据接口要求这两个字段（`routes_tmo.py:640-642`）；create 要求 tenant_id（`routes_tmo.py:841`）；SQLite 表含字段（`task_metadata_repo.py:43-45`），但无行级隔离 | 🟡 |
| 调用者身份 | bound_by 由创建者固化（守门 #10） | 仅做字符串形态校验，允许 Ulysses、Mavis 或 `*-subagent`（`spawn_subtask/models.py:35`） | 🟡 |
| 接口鉴权 | 设计未规定 TMO 接口的身份校验；守门 #22 仅要求调试控制台不进入 main 编译链 | console_server 中未见认证中间件（grep 无 Depends、auth、token 命中）；CORS 仅允许 localhost:3000 与 localhost:3100（`console_server.py:173-176`） | ⬜ |
| Next 代理 | 浏览器经 Next 转发（守门 #24 v2） | `route.ts:21-27` 无鉴权，将请求体原样转发 | 🟡 |
| 1:1 独占不可绕过（NFR-SB-02） | 编译期字段 + 运行期守门 | 守门函数存在（`exclusive_guard.py:21-60`），未接入 merge、split、reassign（见 FR-23-22） | 🟡 |
| mock 不作生产证明 | 仓库约束（AGENTS.md:14） | TMO 节点、SA-10、LLM 摘要、worktree、card action 均为 mock 或进程内实现（见 §5） | 🟡 |
| 执行核心语言 | 产品执行核心以 Rust 实现（AGENTS.md:40） | TMO 与 spawn 实现为 Python（`scripts/automation`），定位为自动化工具层 | 🟡 |

### 4.6 依赖关系

- 上游: console_server 进程（`console_server.py:199-229`）挂载 `routes_tmo.py`，后者调用 `manager.py`，manager 调用 `nodes/*.py`。
- 进程内依赖: `compat.py`（SubAgentPool、SubAgentRegistry、AuditLog、TokenTelemetry、QuotaConfigStore 均为内存实现，`compat.py:1-25` 注释说明生产接入时替换）。
- 持久化依赖: `task_metadata_repo.py` 与 `task_metadata_ddl.py` 使用标准库 sqlite3；PostgreSQL DDL 无接入。
- 前端依赖: `ChatPanel.tsx` 走 BFF `/v1/chat/send`（非 TMO）；`store.ts` 的 createWorkItem 直连 8080（无调用者）；`route.ts` 代理到 8080 的 spawn 路由（缺失）。
- Rust 侧: `crates/arg-bridge/src/langgraph_updater.rs:1-21, 39-51` 为进程内 Reducer 契约，`PyO3 binding` 未实现；`crates/star-dispatcher/proto/langgraph_cross_repo.proto:1-12` 为 V2 gRPC 定义，仓内无 tonic 构建。
- 相关功能文档: `docs/features/F04-task-board.md`（任务卡入口）；`docs/features/F21-agent-runtime.md`（子代理运行时，本文未逐条核对其内容）。

### 4.7 页面设计: 本功能无独立页面，入口见 F04 任务看板.

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| TaskOperationsManager（L0 协调） | `scripts/automation/task_ops/manager.py` | 🟡 | `manager.py:177-250` |
| M-N1 merge | `scripts/automation/task_ops/nodes/merge_node.py` | 🟡 | `merge_node.py:122-133, 167` |
| M-N2 split | `nodes/split_node.py` | 🟡 | `split_node.py:101-106, 163-166, 229` |
| M-N3 reorder 与 DAG | `nodes/reorder_node.py`；`dag_validator.py`；`relationship_graph.py` | 🟡 | `reorder_node.py:14, 147`；`dag_validator.py:58-59`；`relationship_graph.py:77` |
| M-N4 bulk | `nodes/bulk_node.py`；`bulk_queue.py` | 🟡 | `bulk_queue.py:10-11, 68-69`；`bulk_node.py:27-28, 80` |
| M-N5 summarize | `nodes/summarize_node.py` | 🟡 | `summarize_node.py:56-58, 73`（mock） |
| M-N6 reassign | `nodes/reassign_node.py` | 🟡 | `reassign_node.py:99, 174` |
| M-N7 metadata | `nodes/metadata_node.py`；`task_metadata_repo.py`；`task_metadata_ddl.py` | 🟡 | `metadata_node.py:240-264, 282`；`task_metadata_repo.py:58, 75-76`；`task_metadata_ddl.py:143` |
| M-N8 create（ADR-0049 语义） | `nodes/create_node.py` | 🟡 | `create_node.py:50, 164-180`（mock worktree） |
| SA-10 任务编排子代理 | `scripts/automation/sub_agent/types/sa_10_task_orchestrator.py` | 🟡 | `sa_10_task_orchestrator.py:35, 48`；`merge_node.py:83-89`（不可用时回落到 mock，`merge_node.py:105`） |
| HTTP 路由（TMO） | `scripts/automation/api/routes_tmo.py`；`console_server.py` | 🟡 | `routes_tmo.py:98-936`；`console_server.py:199-229` |
| spawn_subtask 节点 | `spawn_subtask/spawn_subtask_node.py` | 🟡 | `spawn_subtask_node.py:101-196` |
| spawn 协议模型 | `spawn_subtask/models.py` | 🟡 | `models.py:30-97` |
| spawn 校验 | `spawn_subtask/spawn_validator.py` | 🟡 | `spawn_validator.py:28-69` |
| 子卡工厂与绑定字段 | `spawn_subtask/child_factory.py` | 🟡 | `child_factory.py:10-27` |
| 1:1 独占守门 | `spawn_subtask/exclusive_guard.py` | 🟡 | `exclusive_guard.py:21-60`（未接线） |
| 配额注册 | `spawn_subtask/quota_registry.py` | 🟡 | `quota_registry.py:22-59` |
| 生命周期联动 | `spawn_subtask/lifecycle_linkage.py` | 🟡 | `lifecycle_linkage.py:32-106`（无调用方） |
| 事件总线 | `spawn_subtask/event_bus.py` | 🟡 | `event_bus.py:18-28` |
| Token 预算 | `spawn_subtask/token_budget.py` | 🟡 | `token_budget.py:35-59`（无生产调用） |
| spawn CLI | `spawn_subtask/cli.py` | 🟡 | `cli.py:1-91` |
| 进程内存储 stub | `scripts/automation/task_ops/compat.py` | 🟡 | `compat.py:1-25, 57, 105, 143, 176, 207` |
| Next spawn 代理 | `frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts` | 🟡 | `route.ts:19-43`（上游路由缺失） |
| SpawnSubtaskModal | `frontend/src/app/tasks/components/SpawnSubtaskModal.tsx` | 🟡 | `SpawnSubtaskModal.tsx:56-133`（无引用） |
| 任务卡 createWorkItem（TMO create 路径） | `frontend/src/lib/store.ts` | 🟡 | `store.ts:732-757, 1617-1666`（无调用者） |
| 普通子任务层级 | `frontend/src/lib/store.ts`；`frontend/src/components/board/WorkItemDetailDrawer.tsx` | ✅ | `store.ts:641-660`；`WorkItemDetailDrawer.tsx:738, 752` |
| Rust Subtask 工作项类型 | `crates/domain-work-item/src/lib.rs` | ✅ | `lib.rs:176-177`（类型枚举，与绑定无关）；`crates/star-api-rest/src/routes/work_items.rs:198`（REST 解析） |
| LangGraph 运行时 | 无 | ⬜ | 见 FR-23-14 |
| 底端聊天栏到 TMO | `frontend/src/components/chat/ChatPanel.tsx` | ⬜ | `ChatPanel.tsx:252-266` |
| Rust 侧 Reducer 契约 | `crates/arg-bridge/src/langgraph_updater.rs` | 🟡 | `langgraph_updater.rs:1-21, 39-51`；`tests/langgraph_test.rs:1-8` |
| Rust 侧 SA-10 枚举 | `crates/star-context-tiering/src/lib.rs` | 🟡 | `lib.rs:50-51` |
| Rust 侧跨仓 RPC 定义 | `crates/star-dispatcher/proto/langgraph_cross_repo.proto` | ⬜ | `proto:1-12`（V2 gRPC，未实现） |
| PostgreSQL 三表 DDL | `db/migrations/001_sub_task_binding.sql`、`002_sub_task_runtime.sql`、`003_task_quota_config.sql` | ⬜ | `001:19`、`002:13`、`003:16`（无 runner） |
| star-api-rest TMO 路由 | `crates/star-api-rest` | ⬜ | grep 无匹配 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| LangGraph 未接入，设计与代码的实现路线未裁决（FR-23-14） | checkpoint、interrupt、human-in-the-loop 无实现；ADR-0046 的图结构与代码的 dispatch 结构不一致 | 写 ADR 裁决保留 LangGraph 还是采用 Rust 状态机；若保留，接入 SDK 并替换 manager 的 if/elif 分支 |
| 执行核心语言为 Python（AGENTS.md:40 要求 Rust）；mock、stub 与内存状态不作生产证明（AGENTS.md:14） | TMO 与 spawn 能力目前只能算受控原型，不能作为产品执行核心 | 决定 Rust 实现的 crate 归属，或将 Python 定为受控 adapter 并加 fail-closed 门禁；未达门禁前在 UI 标注未接入 |
| 状态不持久：manager 每请求新建（`routes_tmo.py:110, 155, 894`），spawn 状态与审计在进程内（`compat.py:57, 143`） | 重启丢失，多请求之间不共享；血缘与 quota 不可跨 session 查询 | 接入 PostgreSQL 三表（001-003）并加 migration runner；manager 改为单例或 owner 进程 |
| PostgreSQL 三表无 runner、无 adapter（FR-23-30） | NFR-SB-05 的 W/T/M 分类只存在于注释 | 增加 migration 执行与 repo 实现，并加入 CI |
| spawn 无 HTTP 路由，Next 代理指向不存在的上游路由（`route.ts:24`） | 子卡派生从 UI 与聊天栏均不可用（FR-23-18、FR-23-25） | 在 `routes_tmo.py` 增加 `/spawn_subtask` 并加入 `console_server.py:214-221` 的挂载列表，接通 modal |
| ExclusiveBindingGuard 未接入 merge、split、reassign（FR-23-22） | 1:1 独占不可绕过（NFR-SB-02）未满足 | 在三个节点入口调用 check_*_allowed，并补 E2E-15 |
| LifecycleLinkage、TokenBudget 无生产调用（FR-23-21、FR-23-27） | 父卡操作不联动子卡，子卡预算不计量 | 接入 SubAgentPool 状态变更事件与 TokenTelemetry |
| summarize 与 reassign 无 HTTP 路由（FR-23-05、FR-23-06） | 02 §5.2 承诺的端点不可达 | 增加路由与合同测试 |
| 前端入口未接通（FR-23-15、FR-23-16、FR-23-25、FR-23-26） | UC-09..UC-15 的用户路径全部不可用 | 任务卡增加 TMO 操作菜单与右键 spawn；聊天栏增加意图到 TMO 的路由；挂载 SpawnSubtaskModal |
| M-N8 编号冲突：spawn（本文）与 create（ADR-0049）同号 | 文档与路由对编号的理解不一致 | 统一编号，例如将 spawn 改为 M-N9，并同步 02、03 与路由注释 |
| 两套 SubAgentPool 与双重 L0 实例（FR-23-13） | 单一协调者不成立，同一子卡状态可能分裂 | 合并为一个 pool 实现，manager 单例化 |
| 元数据 SQLite 路径两套：`metadata_node.py:261` 用 cwd，`routes_tmo.py:624-627` 用环境变量与默认路径 | 同一元数据可能写入两个库 | 统一路径来源 |
| 批量 card_action 为 mock（`bulk_node.py:27-28`） | 批量操作不改变真实任务卡 | 接入任务卡动作接口 |
| 合并无回滚（FR-23-09） | 部分失败后 a、b 状态可能不一致 | 为 merge 增加补偿步骤，并加测试 |
| 认证与来源控制缺失（§4.5） | 本地 console 暴露的 TMO 写接口无身份校验 | 与 star-api-rest 鉴权统一，或由 Rust 承接 |
| 前端 e2e 弱断言（`tmo-merge-task-flow.spec.ts:76-88` 接受 404 或 501），且不在 CI（`p1e-integration.yml:171-176`） | 当前 e2e 无法证明功能 | 改为真实合同断言，并纳入 CI |
| 设计文档与报告的状态表述超前于代码（§8 裁决 8） | 读者会误判实现进度 | 以本文状态表为准，报告补充代码证据后再标记完成 |

## 7. 验收与测试

| 测试 | 位置 | 覆盖内容 | 执行状态 |
|---|---|---|---|
| UT-27..UT-33（spawn 子模块） | `scripts/automation/task_ops/spawn_subtask/tests/test_ut_27..33_*.py` | 校验器、独占守门、配额、子卡工厂、生命周期联动、token 预算、模型 | ❓ 未执行 |
| spawn 节点 | `spawn_subtask/tests/test_m26_spawn_subtask_node.py:55, 119, 176` | 正常路径、失败模式、守门集成（进程内） | ❓ 未执行 |
| spawn CLI | `spawn_subtask/tests/test_cli.py` | 命令行入口 | ❓ 未执行 |
| TMO 单元 | `tests/unit/test_task_ops/test_{merge,split,reorder,bulk}_node.py`、`test_dag_validator.py` | 各节点与 DAG 校验 | ❓ 未执行 |
| TMO 集成 | `tests/integration/test_tmo_merge.py`、`test_tmo_split.py`、`test_tmo_bulk_dag.py`、`test_tmo_05_06_07.py`、`test_tmo_skeleton_4nodes.py` | 节点与路由行为 | ❓ 未执行 |
| 元数据路由 | `tests/integration/test_routes_tmo_metadata.py` | M-N7 路由与 SQLite 持久化 | ❓ 未执行；`docs/reports/G-TMO-04c-ROUTES-IMPL-REPORT.md:50` 报告 11/11 通过 |
| Playwright TMO 规范 | `frontend/e2e/tmo-merge-task-flow.spec.ts` | 端点可达与响应形状 | 🟡 断言弱（接受 404、501）；不在 CI 中运行 |
| Rust Reducer 契约 | `crates/arg-bridge/tests/langgraph_test.rs` | 五个 Reducer 语义（进程内） | ❓ 未执行 |
| 前端 modal 与代理 | 无 | — | ⬜ 无测试 |
| 进程内 spawn 与绑定端到端（E2E-14..E2E-18） | 无独立文件 | — | ⬜ 无测试 |

执行状态说明：本核对只读取了 pin 上的文件，未运行任何测试。标 ❓ 的测试可用 `python -m pytest <上表路径>` 确认，Rust 契约测试可用 `cargo test -p arg-bridge` 确认。CI 工作流未引用 `tests/unit`、`tests/integration` 或 `task_ops`（grep `.github` 无匹配），`tools/star-flash-mock/scripts/regression-test-langgraph.sh:2` 是本地回归脚本，也不在 CI 中。

已核实（静态）: 节点函数、路由装饰器、守门函数、校验常量均在上文所列行号处存在。
未核实: 任一测试的通过情况；spawn 与 TMO 路由在运行时的行为；W/T/M 分类在数据库中的实际约束；性能指标。

## 8. 来源与裁决

| 源 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/architecture/2026-09-03-langgraph/01-requirements.md` | UC-09..UC-13（:271-321）、F-19..F-25（:357-363）、NFR-TMO-01..05（:440-444）、S-06（:552） | 设计要求 LangGraph 编排；代码无 LangGraph 调用 | 需求保留；FR-23-14 状态按代码记为 ⬜ |
| `docs/architecture/2026-09-03-langgraph/02-basic-design.md` | C-16..C-22（:170-176）、M-N3 与协议（:538-550）、守门 #13 a（:607）、端点（:1009-1016） | summarize、reassign 端点设计存在，代码为 planned | 设计保留，端点状态记 ⬜ |
| `docs/architecture/2026-09-03-langgraph/03-detailed-design.md` | 章节结构与节点、状态图的组织方式（:744、:829、:1667） | 详细设计中的节点与代码函数名大体对应；状态图以 ASCII 描述 | 仅用于对照模块划分，未逐段核对 |
| `docs/architecture/2026-09-03-langgraph/04-state-schema-v1-migration.md` | State schema v0 到 v1 迁移（§2.2 SchemaMigrationRegistry，:109） | 代码中无 SchemaMigrationRegistry（grep 无匹配） | 不纳入 F23 需求；列为 ⬜ 不做展开 |
| `docs/architecture/2026-09-09-subtask-binding/01-requirements.md` | UC-14..UC-18（:41、:78、:94、:114、:136）、F-26..F-32（:161、:176、:205、:229、:247、:278、:313）、NFR-SB-01..05（:337-341）、G-SB-1..7（:379-385） | seed 未标优先级 | 需求保留；优先级按 §3 说明推定 |
| `docs/architecture/2026-09-09-subtask-binding/02-basic-design.md` | C-23..C-30（:31-38）、核心三件套（:42）、M-N8 §2.7.1（:123-137）、spawn 协议（:187） | 代码中 spawn 无 HTTP 路由（见 §4.3） | 设计保留，路由记 ⬜ |
| `docs/architecture/2026-09-09-subtask-binding/03-detailed-design.md` | 模块映射 M-26..M-33（:62-69）、7 步实现（:111）、组件章节（:325-737）、UT 与 E2E 表（:909-1036） | E2E-14..E2E-18 无独立测试文件 | 模块映射与 UT 名称用于对照；E2E 记 ⬜ |
| `docs/architecture/2026-08-26-upgrade/adr/0046-langgraph-task-management-operations.md` | 决策状态（:3 为 Accepted v1.0）与 TMO 决策 | Accepted 决策要求 LangGraph；代码不一致 | 见 §8 裁决 1 |
| `docs/architecture/2026-08-26-upgrade/adr/0052-subtask-binding.md` | 决策状态（:3 为 Accepted v1.0）与绑定路径 | 同上 | 决策保留 |
| `docs/architecture/2026-08-26-upgrade/adr/0049-task-card-auto-worktree-agent.md` | 仅核对存在性；routes 与 create_node 的注释引用它 | 未读正文 | 作为 M-N8 create 的归属来源，不展开 |
| `docs/reports/G-TMO-05-SDK-FINDINGS.md` | 结论（:4）：不依赖 LangGraph SDK | 与 ADR-0046 的 LangGraph 要求冲突 | 作为当前实现路线的依据，见裁决 1 |
| `docs/reports/PHASE-LANGGRAPH-TMO-IMPL-REPORT.md` | 自述 TMO 7/7 节点落地与 88/88 pytest（:18）；节点实装表（:30） | summarize、reassign 无路由，报告自述与代码不符 | 报告为自述，状态以代码为准，见裁决 8 |
| `docs/reports/PHASE-SUBTASK-BINDING-IMPL-REPORT.md` | 文档落档状态与待办项（:3、:36-55） | 报告将 spawn 实装列为待办，与代码的已有模块部分一致 | 作为进度线索，不作为完成证据 |
| `docs/reports/G-TMO-04c-ROUTES-IMPL-REPORT.md` | 报告 11/11 通过（:50） | 未在本核对中运行 | 只作为声明记录，状态记 ❓ |
| `docs/reports/G-TMO-04`、`04b`、`04d` 系列报告 | 仅 grep 命中（SQLite DDL、repo、节点持久化的说明） | 未逐条读取 | 仅用于确认 SQLite 方向，不作证据 |
| `docs/briefs/wt-sb-01-subtask-binding-impl.md` | 实装任务书状态为 Active（:3） | 工作指令，不是实现证据 | 不纳入需求 |
| `docs/briefs/p-auto-wt-01-console-server.md`；`docs/automation-design.md` | 自述 routes_tmo 端点集合与 M-N8 create（`automation-design.md:666, 1672`） | 与 routes_tmo 实际端点一致，但 spawn 未列 | 不作为证据 |
| `db/migrations/001_sub_task_binding.sql`、`002_sub_task_runtime.sql`、`003_task_quota_config.sql` | 表名、分类注释、CREATE TABLE 行 | 无 runner、无 adapter | 状态记 ⬜ |
| `AGENTS.md`（pin 上，第 14 行与第 40 行） | mock、stub、内存队列不作生产证明；产品执行核心以 Rust 实现 | 与 Python 实现的定位冲突 | 作为 §4.5 与 §6 的约束依据 |
| `scripts/automation/task_ops/**`、`scripts/automation/api/routes_tmo.py`、`scripts/automation/console_server.py` | 全部实现证据 | — | 作为 ✅ 与 🟡 的主要依据 |
| `frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts`、`frontend/src/app/tasks/components/SpawnSubtaskModal.tsx` | 代理与 modal 实现 | 上游路由缺失；无引用 | 状态记 🟡 |
| `frontend/src/lib/store.ts` | createWorkItem 的 TMO 直连（:732-757、:1617-1666）；addSubTask（:641-660） | `store.ts:275-276` 注释称调用方为 sprint 与 board 页面，代码中无调用者 | 以代码为准，见裁决 9 |
| `frontend/src/components/chat/ChatPanel.tsx` | 聊天栏发送路径（:252-266） | 无 TMO 意图路由 | 状态记 ⬜ |
| `frontend/src/components/board/WorkItemDetailDrawer.tsx` | addSubTask 调用（:119、:738、:752） | — | 普通子任务层级 ✅ |
| `frontend/next.config.js` | rewrites 仅覆盖 /api/v1（:48-57） | — | 说明代理路径 |
| `frontend/e2e/tmo-merge-task-flow.spec.ts` | 端点测试与弱断言（:1-88） | 不在 CI 中运行（`.github/workflows/p1e-integration.yml:171-176`） | 状态记 🟡，见 §7 |
| `frontend/e2e/collaboration-5d-lead-coordination.spec.ts`、`frontend/e2e/uat-100pct-coverage-assertion.spec.ts` | 仅 grep 命中对 /api/tmo 的引用 | 未读正文 | 不纳入证据 |
| `crates/arg-bridge/src/langgraph_updater.rs`、`crates/arg-bridge/tests/langgraph_test.rs` | 进程内 Reducer 契约与 PyO3 未实现的说明 | 设计中的 PyO3 绑定未落地 | 状态记 🟡 |
| `crates/star-dispatcher/proto/langgraph_cross_repo.proto` | V2 gRPC 路线 | 仓内无构建 | 状态记 ⬜ |
| `crates/star-context-tiering/src/lib.rs`；`crates/domain-work-item/src/lib.rs` | SA-10 枚举变体（:50-51）；Subtask 工作项类型（:176-177） | 与绑定无关 | 分别记 🟡 与 ✅ |
| `crates/star-api-rest` | 仅 grep（TMO、subtask、langgraph 无匹配） | — | 状态记 ⬜ |
| `tools/star-flash-mock` fixtures 与 `regression-test-langgraph.sh` | 测试数据与回归脚本（仅 grep） | 不是实现 | 不作证据 |
| `docs/features/F04-task-board.md`；`docs/features/F21-agent-runtime.md` | 仅核对存在性 | 未读正文 | 作为相关功能文档引用 |

裁决记录:

1. **LangGraph 的状态**。ADR-0046 为 Accepted，要求以 LangGraph 实现 L0 图、checkpoint 与 interrupt；G-TMO-05 报告结论为不依赖 SDK，但未形成替代 ADR。两者冲突。裁决: 设计意图（节点、协议、守门）保留为需求；LangGraph 相关条目按代码记为 ⬜；是否保留 LangGraph 由 §6 第 1 项的 ADR 决定。理由: 报告是关闭结论，不是经接受的替代设计，且代码与报告一致。
2. **实现语言与定位**。AGENTS.md 要求产品执行核心以 Rust 实现，且 mock、stub、内存状态不作生产证明。当前 TMO 与 spawn 均为 Python 自动化包，并以内存 stub 承载状态。裁决: 所有 TMO 与 spawn 条目最高记 🟡，并在 §6 列为决策项；不记为生产能力。理由: 约束明确，代码现状不满足。
3. **M-N8 编号**。seed 的 M-N8 为 spawn_subtask；代码与 ADR-0049 的 M-N8 为 create（`routes_tmo.py:872`，`manager.py:233-236`）。裁决: 本文 FR-23-18 的 M-N8 指 spawn；create 归 ADR-0049，只在 FR-23-17 中列出；编号冲突进入 §6。理由: 两者语义不同，且 spawn 来源为更新的 2026-09-09 设计。
4. **功能编号**。seed 的 F-23 是 TMO 的 summarize，与本功能编号 F23 无关。裁决: 本文需求编号统一使用 FR-23-NN，并在括号中保留 seed 的原编号。
5. **子任务优先级**。subtask seed 未标注优先级。裁决: 按 02 §1.1 的核心三件套推定 P0，其余 P1，在 §3 标注 *。理由: 不引入 seed 之外的优先级。
6. **summarize、reassign 端点**。02 §5.2 列为端点；routes_tmo 标注 planned，代码无路由。裁决: 设计保留，状态记 ⬜。
7. **状态存储**。seed 设计为 PostgreSQL 三表；代码为内存 stub（`compat.py:1-25`）与 SQLite（仅元数据）。裁决: PG 记 ⬜；内存实现记 🟡；SQLite 元数据持久化记 🟡 并注明已接线。
8. **报告的自述**。PHASE-LANGGRAPH 报告自述 7/7 节点落地与 88/88 pytest；代码缺 summarize、reassign 路由。裁决: 报告数字不计入状态，状态以代码与可复现测试为准。
9. **createWorkItem 的调用方**。store.ts 注释称 sprint 与 board 页面调用，代码无调用者。裁决: 以代码为准，记为 🟡（无调用者）。
10. **e2e 断言**。tmo-merge-task-flow.spec.ts 接受 404 与 501，不能证明端点行为，也不在 CI 中运行。裁决: 不计为验收证据。
11. **普通子任务与绑定子任务**。store 的 addSubTask 与 Rust 的 Subtask 类型是层级关系，不是 1:1 绑定。裁决: 分开记录；FR-23-18..FR-23-30 只统计绑定路径。
