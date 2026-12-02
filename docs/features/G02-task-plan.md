# G02 任务、看板与计划

> 状态摘要: 任务卡的服务端生命周期（six-state、乐观并发、幂等）与 Worktree 作用域的读写已接通，`/kanban`、`/sprint` 与 Group Workspace 可在已接入宿主且选中 Worktree 时读写服务端任务卡。Sprint 归属与生命周期、里程碑、甘特与日历写入，以及看板列与 WIP 配置仍以浏览器本地 Zustand store 为事实来源；服务端 Sprint、Milestone、Board 的持久化与 REST 端点未实现。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

- 提供任务卡（WorkItem）的生命周期管理：创建、领取、推进、提交与评审。写操作以服务端 WorkItem owner 为唯一权威事实源，看板列、Backlog 行与任务抽屉都是其读模型（`docs/adr/0029-defect-workitem-owner-boundary.md:32-34`）。
- 以三种视角组织任务：按状态分列的任务看板、按 IPA 技能阶段组织的流程视图、按 `.nema` 侧车文件开卡。
- 提供敏捷计划视图：Sprint 时间盒与生命周期、Backlog 池、甘特与日历排期、里程碑进度。规划结果与 WorkItem 的 `sprint_id`、`due_date`、`story_points` 保持同一份事实。

### 1.2 范围内 / 范围外

| 范围 | 内容 |
|---|---|
| 范围内 | `/kanban` 页及其看板、Sprint、IPA、文件、时间线、日历标签；`/sprint` 页与 `SprintBoardView`；`/planning` 页；`/projects` 的 timeline 与 backlog 标签；store 中的任务卡、看板列、Sprint、Milestone 动作；group API 任务卡端点；`frontend/src/app/(app)/kanban/unifiedWorkItems.ts`；`crates/domain-work-item` 的 RunTaskCard、`crates/domain-board`、`crates/domain-planning` 的类型与端口 |
| 范围外 | 燃尽图（`frontend/src/app/(app)/kanban/page.tsx:1179` 挂载 `Chart01Burndown`，归分析功能）；缺陷生命周期（`defect.*` 为独立 owner，见 ADR-0029）；CLI 会话与 Agent 运行时；画布与关系图；`/nema` 侧车编辑器；Group Workspace 页面本身（由 Worktree 功能承载，本文件只记录其任务、Backlog、Sprint、Board、任务生命周期应用中的证据） |

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 项目成员（developer） | 在看板新建任务卡、拖动改变状态、打开详情抽屉编辑字段 |
| Run 操作者 / Agent | 在 Run 作用域领取（claimed）、开始（in_progress）、完成（completed）、提交评审 |
| Worktree 使用者 | 在 Group Workspace 的 Backlog 与任务生命周期应用中迁移状态、提交与评审 |
| 项目管理者（project_admin） | 启动与完成 Sprint，配置看板列与 WIP（领域层角色常量见 `crates/domain-planning/src/lib.rs:98-110`） |

主要用户故事：

1. 项目成员在 `/kanban` 的创建栏输入标题、选择 IPA 流程、估点，点击"开卡"。已接入且选中 Worktree 时写入服务端；否则写入本地 store（FR-02-11）。
2. Run 操作者在 Run 的任务卡面板领取一张 pending 任务卡，完成后标记 completed（FR-02-07）。
3. Worktree 使用者在 Sprint 视图中把卡片拖到另一列，触发服务端 lifecycle 迁移（FR-02-13）。
4. 项目管理者创建 Sprint，拖入 Backlog 卡片，启动并完成 Sprint（FR-02-25 至 FR-02-27）。
5. 项目成员在日历中点击某日新建任务卡，截止日期预填（FR-02-22）。
6. 项目成员在甘特或日历中拖动里程碑或工作项，改写截止日期（FR-02-42）。

## 3. 需求

优先级：P0 为核心闭环，P1 为重要，P2 为增强。状态取值仅为 ✅、🟡、⬜、🗑、❓。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-02-01 | 服务端任务卡创建（Worktree 作用域，`Idempotency-Key` 请求头） | P0 | ✅ | `crates/star-api-rest/src/group_api/work_items.rs:314-317`（路由）、`:352-360`（`create_work_item`，scope `work-item:write`）、`:1513`（`idempotency_key`）；前端 `frontend/src/lib/run/runDirectoryApi.ts:1053`（POST `/api/v1/worktrees/{id}/work-items`） |
| FR-02-02 | 服务端任务卡列表（按 Worktree） | P0 | ✅ | `work_items.rs:314-317`、`:399-406`（`list_work_items`）；`frontend/src/lib/group/worktreeGroupApi.ts:1001`；`frontend/src/app/(app)/kanban/unifiedWorkItems.ts:233`（`listUnifiedWorkItems`） |
| FR-02-03 | 服务端生命周期迁移（six-state、`expected_version`、幂等） | P0 | ✅ | `work_items.rs:673-681`（`transition_work_item`）、`:1571`（`validate_transition_body`）；状态机 `crates/domain-work-item/src/run_task_card.rs:212-222`；PG 校验 `crates/infrastructure/src/run_task_card_pg.rs:496`（版本比较）、`:529`（`allows`）；前端 `worktreeGroupApi.ts:1044` |
| FR-02-04 | 统一列到六态的单一映射与 `move` 端点 | P0 | 🟡 | 服务端映射 `work_items.rs:252-261`（`unified_column_status`）、`:726-734`（`move_work_item`）、路由 `:342-345`；前端映射 `unifiedWorkItems.ts:78-94`；前端移动经 `transitionUnifiedWorkItem` 调用 `/lifecycle`（`worktreeGroupApi.ts:1044`）。`/move` 路由无前端调用方（`git grep` 无命中） |
| FR-02-05 | 服务端 handoff（跨 Branch 显式转移任务卡） | P2 | 🟡 | 路由 `work_items.rs:346-349`，处理函数 `:817-825`；前端客户端 `worktreeGroupApi.ts:1063`；UI 调用点 ❓（基线中未定位） |
| FR-02-06 | 服务端评审（submit / accept / reject） | P1 | ✅ | `work_items.rs:1177-1185`（`review_work_item`）、`:1220-1228`（`review_run_work_item`）；`worktreeGroupApi.ts:1192`；Group Workspace 调用 `frontend/src/app/worktree/[id]/group/page.tsx:2334`，按钮 `:2503`、`:2509` |
| FR-02-07 | Run 作用域任务卡的领取、开始、完成与评审 | P0 | ✅ | `work_items.rs:1132-1140`（`transition_run_work_item`）、`:1220`（`review_run_work_item`）；前端 `frontend/src/lib/run/runDirectoryApi.ts:948`（lifecycle）、`:994`（review） |
| FR-02-08 | RunTaskCard 领域状态机（六态与允许迁移） | P0 | ✅ | `crates/domain-work-item/src/run_task_card.rs:183-195`（`RunTaskCardStatus`）、`:212-222`（`allows`：pending→claimed\|cancelled，claimed→in_progress\|cancelled，in_progress→completed\|failed\|cancelled，failed→pending） |
| FR-02-09 | 生命周期事件发布（Outbox） | P2 | ⬜ | `crates/infrastructure/src/run_task_card_pg.rs:4-5`（注释：适配器不发布 lifecycle Outbox 事件，当前迁移仅发出 metadata 事件） |
| FR-02-10 | 看板读取服务端任务卡 | P0 | 🟡 | `frontend/src/app/(app)/kanban/page.tsx:196-197`（`serverMode`）、`:207-224`（拉取 effect）、`:226-240`（`syncStoreCache` 把服务端结果水合进 store）。仅在宿主已接入且选中 Worktree 时生效；其余情形展示本地 store |
| FR-02-11 | 已接入宿主但未选中 Worktree 时，创建与移动不得写入本地 store | P0 | 🟡 | 门控 `kanban/page.tsx:198`（`createDisabled` 仅含 `unauthorized` 与 `!hostConnected`）；本地创建回退 `:336-366`（`addWorkItem`，写入当前 branch 绑定）；非服务端模式的拖动走 `frontend/src/lib/store.ts:530`（`transitionWorkItem`） |
| FR-02-12 | 未接入、未授权、空数据的诚实态与禁写提示 | P0 | ✅ | `kanban/page.tsx:181-183`（会话与宿主信号）、`:281-290`（禁写分支返回失败态）、`:940-950`（条件渲染的禁写提示）、`:1036-1046`（`unavailableState`） |
| FR-02-13 | 任务看板按状态分列，拖拽触发状态迁移 | P0 | 🟡 | 视图 `kanban/page.tsx:994`；服务端拖动 `:384-430`（`handleServerTransition`，乐观更新，`moveUnifiedWorkItem` `:414`）；"评审"列无服务端语义，拖入时提示（`:390-395`）；UI 列为五值闭集（`unifiedWorkItems.ts:78-85`），不含 `review` |
| FR-02-14 | 看板列增、删、改名、重排，兜底列不可删 | P1 | 🟡 | 本地动作 `frontend/src/lib/store.ts:1039`（addBoardColumn）、`:1055`（removeBoardColumn，兜底拒绝 `:1062`）、`:1080`（renameBoardColumn）、`:1089`（reorderBoardColumns）；服务端模式下禁用（`kanban/page.tsx:1036-1038`） |
| FR-02-15 | 看板列与 WIP 配置的服务端持久化与 REST | P1 | ⬜ | `crates/star-api-rest/src` 无 board 路径（`git grep -i board` 无业务路由命中）；`crates/infrastructure` 无 `BoardRepository` 实现（`git grep` 无命中）；`crates/domain-board/src/lib.rs` 含端口与内存实现 |
| FR-02-16 | WIP 限制为软告警，不阻止流转 | P2 | 🟡 | 领域层硬拒绝 `crates/domain-board/src/lib.rs:921-923`（`BoardError::WipLimitExceeded`，变体 `:421`）；spec 要求软告警 `docs/specs/domain-board-spec.md:57`（INV-B-05）与 `:175-188`；前端告警位置 ❓ |
| FR-02-17 | IPA 流程视图：按阶段展示 IPA 技能，技能可直接建卡并关联任务卡 | P1 | 🟡 | 页内 `kanban/page.tsx:1054-1069`（`IpaSkillWorkflowBoard`）；`frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.tsx:102-119`（store `addWorkItem`，写入 `ipa_skill_ids`，仅本地）；技能目录 `frontend/src/lib/ipa-skills/catalog.ts` 无 gate 字段（`git grep gate` 无命中） |
| FR-02-18 | 按文件开卡：列出 `.nema` 文件并开卡 | P1 | 🟡 | 页内 `kanban/page.tsx:1070-1141`（列表与"打开为任务"按钮）；`frontend/src/lib/nema/nemaStore.ts:327`（`openNemaAsStarTask` 调用 `addWorkItem`，仅本地）；批量勾选、初始状态、负责人、标签、配套 `.nema` 向导未见（⬜，见 FR-02-68） |
| FR-02-19 | 创建栏：标题、IPA 流程、工作流、关联文件、估点 | P0 | 🟡 | 服务端创建仅发送 `title`、`description`、`priority`（`kanban/page.tsx:292-306`）；IPA 流程、工作流、估点仅用于本地回退（`:336-366`，`draftIpaFlow`、`draftWorkflow`、`draftPoints`） |
| FR-02-20 | 任务卡详情抽屉：查看与新建 | P1 | 🟡 | `frontend/src/components/board/WorkItemDetailDrawer.tsx:164`（标签 `details`、`cli`、`comments`、`history`）、`:332`（`handleCreate`）、`:397`（新建仅 `addWorkItem`，本地） |
| FR-02-21 | 日历视图：点击日期新建任务卡并预填截止日期 | P2 | 🟡 | `kanban/page.tsx:1155-1178`（`CalendarView` `onDayClick`，派发 `kanban:setDueDate`）、`:171-173`（监听）、`:366`（`due_date` 写入本地创建）；写入仅本地 |
| FR-02-22 | 时间线视图挂载于看板（甘特，只读派生） | P2 | 🟡 | `kanban/page.tsx:1142-1154`（`GanttView` 接收 `board`、`workItems`、`identities`）；`frontend/src/components/gantt/GanttView.tsx:93-95` 未传入写回调 |
| FR-02-23 | 服务端任务卡的权限范围（`work-item:read` / `work-item:write`） | P0 | ✅ | `work_items.rs:360`、`:406`、`:648`、`:681`、`:734`、`:825`、`:1140`、`:1185`、`:1228`（`require_scope`） |
| FR-02-24 | Sprint 卡片展示名称、目标、状态、起止、容量与点数 | P0 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:231-242`（`SprintCard` 属性）、`:298`（active 指示）；数据模型 `frontend/src/types/ids.ts:904-916`（`Sprint`） |
| FR-02-25 | 创建 Sprint（名称、目标、起止、容量）写入 store | P0 | ✅ | `frontend/src/lib/store.ts:213`（接口）、`:891`（`createSprint`）；持久化仅本地（见 FR-02-58） |
| FR-02-26 | 启动 Sprint（planned 到 active），仅 project_admin，同 Project 仅一个 Active | P0 | 🟡 | 按钮 `SprintBoardView.tsx:336-337`（`sprint-start`）；store 仅检查 `planned` 并重算 `committed_points`（`store.ts:930-936`）；领域层角色检查 `crates/domain-planning/src/lib.rs:1046-1049`（`start_sprint`，`PermissionDenied`）；前端与 store 无角色判断；同 Project 单一 Active 规则未在代码中定位（`git grep` 无命中） |
| FR-02-27 | 完成 Sprint（active 到 completed），未完成卡片回 Backlog 或转入新 Sprint | P0 | ✅ | `frontend/src/lib/store.ts:954`（`completeSprint`）；`SprintBoardView.tsx:561`（store 绑定）、`:572`（`completeSprintId`） |
| FR-02-28 | 删除 Sprint，仅允许 planned 或 cancelled，关联卡片回 Backlog | P1 | ✅ | `SprintBoardView.tsx:351`（按钮显示条件）；`frontend/src/lib/store.ts:1010`（`deleteSprint`） |
| FR-02-29 | 取消 Sprint（planned 或 active 到 cancelled） | P1 | 🟡 | 领域端口 `crates/domain-planning/src/lib.rs:685`（`cancel_sprint`）；状态含 `cancelled`（`ids.ts:902`）；store 接口无取消动作（`store.ts:213-219`）；UI 无入口 |
| FR-02-30 | 重命名 Sprint 与编辑目标 | P2 | ✅ | `frontend/src/lib/store.ts:926`（`renameSprint`）；`SprintBoardView.tsx:324`（保存调用 `onRename`） |
| FR-02-31 | Sprint 时间盒：起止有序、同 Project 不重叠、时长 1 至 4 周 | P1 | 🟡 | 领域层 `crates/domain-planning/src/lib.rs:239-243`（end 早于 start 拒绝）、`:984-1031`（`check_sprint_overlap`）；1 至 4 周校验未在 `crates/domain-planning` 中定位；前端不调用领域层（`crates/domain-planning` 无调用方，见 FR-02-58） |
| FR-02-32 | Sprint 视图按选中 Project 过滤 | P1 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:525-529`（`projectId` 属性）、`:543`（`visibleSprints` 过滤）；`frontend/src/app/(app)/sprint/page.tsx:156`（依赖 `selectedProjectId`） |
| FR-02-33 | Backlog 池：未归入任何 Sprint 的工作项 | P0 | ✅ | `SprintBoardView.tsx:583`（`backlogItems = filtered.filter(!sprint_id)`） |
| FR-02-34 | Backlog 与 Sprint 之间拖放（归入与移出） | P0 | ✅ | `SprintBoardView.tsx:606`（`removeFromSprint`）、`:609`（`addToSprint`）；`frontend/src/lib/store.ts:1025`、`:1031` |
| FR-02-35 | 拖入 Sprint 时，Backlog 卡片转为 todo（原型行为） | P1 | 🟡 | 拖入仅调用 `addToSprint`（`SprintBoardView.tsx:609`，store `store.ts:1025`），不改 `status`；原型脚本在 active 冲刺内把 backlog 改为 todo（`docs/prototypes/1b · 任务 · IPA 看板-html/TasksIpa.dc.html:808-809`） |
| FR-02-36 | Backlog 手动排序并持久化排序序列（`work_item_order`） | P1 | ⬜ | `git grep` 在 `frontend/src` 与 `crates/domain-planning` 中无 `work_item_order` 命中；`frontend/src/types/ids.ts:241-273` 无排序字段 |
| FR-02-37 | Backlog 按状态与优先级自动排序 | P2 | ✅ | `frontend/src/app/(app)/projects/ProjectsClient.tsx:125`（导入 `sortBacklogItems`）、`:670`（调用） |
| FR-02-38 | Sprint 完成度（仅 active 显示）与容量超出标识 | P2 | ❓ | 进度与容量渲染位于 `SprintBoardView.tsx`，未逐行核对；需读取 `SprintCard` 渲染分支确认 |
| FR-02-39 | 日历月视图（7×6 网格，单日标注数量） | P0 | ✅ | `frontend/src/components/calendar/MonthView.tsx`；`MonthView.test.tsx`（网格与拖放测试）；`frontend/src/app/planning/page.tsx` 导入 `MonthView` |
| FR-02-40 | 日历周视图（7 列，事件逐行） | P0 | ✅ | `frontend/src/components/calendar/WeekView.tsx`；`WeekView.test.tsx`；`planning/page.tsx` 导入 `WeekView` |
| FR-02-41 | 日历月与周切换、前后翻页、回到今天 | P0 | ✅ | `frontend/src/app/planning/page.tsx:160`（calendar 标签）；`frontend/src/components/calendar/CalendarHeader.tsx`（导入于 `planning/page.tsx`） |
| FR-02-42 | 拖动工作项或里程碑改写 `due_date` | P0 | ✅ | `frontend/src/app/planning/page.tsx:70-71`（里程碑走 `transitionMilestone`）、`:72-73`（工作项直接 `useStore.setState`）；`frontend/src/app/(app)/projects/ProjectsClient.tsx:419`（`handleCalendarEventMove`）、`:621`（`onEventMove`）；`frontend/src/lib/store.ts:880`（`transitionMilestone`） |
| FR-02-43 | 拖动 Sprint 事件改写起止日期 | P2 | 🟡 | `planning/page.tsx:70-73` 只有 milestone 与 work_item 分支，无 sprint 分支；`frontend/src/lib/store.ts:884`（`transitionSprint`）存在但日历未调用 |
| FR-02-44 | 甘特缩放（week、month、quarter） | P0 | ✅ | `frontend/src/components/gantt/GanttChart.test.tsx:229-239`（quarter 缩放与 `data-zoom` 断言）；缩放按钮与状态位于 `GanttChart.tsx`；localStorage 持久化 ❓ |
| FR-02-45 | 甘特行：Sprint 条、Milestone 菱形、WorkItem 小条 | P0 | ✅ | `frontend/src/components/gantt/GanttBar.tsx:285`（`rotate(45deg)` 菱形）；`GanttChart.tsx` 行渲染 |
| FR-02-46 | 甘特关键路径标识 | P2 | 🟡 | `frontend/src/components/gantt/GanttChart.tsx:221`（进度低于 0.5 的里程碑集合），不基于依赖图计算 |
| FR-02-47 | 甘特拖动 Sprint 与 Milestone 条并写回 store | P1 | 🟡 | 写回调在 Timeline：`ProjectsClient.tsx:402-405`（`handleMilestoneUpdate`、`handleSprintUpdate`）、`GanttChart.tsx:636`、`:713`、`:915`、`:963`；`/kanban` 时间线无写回调（`GanttView.tsx:93-95`） |
| FR-02-48 | 拖动工作项到 Sprint 行或 Milestone 行改变归属 | P1 | 🟡 | 里程碑行 drop 调用 `onWorkItemMove(wiId, ms.id)`（`GanttChart.tsx:694`），Timeline 处理函数把该值写入 `sprint_id`（`ProjectsClient.tsx:408-412`），即把里程碑 id 当作 Sprint id，属数据缺陷 |
| FR-02-49 | 依赖关系渲染为甘特连线 | P1 | 🟡 | 连线渲染位于 `GanttChart.tsx`；`/kanban` 时间线的 `GanttView` 关系固定为空（`GanttView.tsx:76`） |
| FR-02-50 | 前置依赖冲突检测（拖动违反前置完成时拒绝写入） | P1 | 🟡 | 检测函数 `GanttChart.tsx:308`（`checkWorkItemConflict`）；工作项行 `onCheckConflict={undefined}`（`GanttChart.tsx:632`、`:913`），检测未接线 |
| FR-02-51 | 甘特条点击跳转到工作项列表 | P2 | ❓ | 跳转分支在 `GanttChart.tsx`，未逐行核对目标页查询参数处理 |
| FR-02-52 | 里程碑列表：名称、截止、进度、关联工作项数量 | P1 | ✅ | `frontend/src/app/planning/page.tsx:110-114`（milestones 标签）；数据模型 `frontend/src/types/ids.ts:918-926`（含 `progress`） |
| FR-02-53 | 里程碑逐项列出关联工作项，里程碑创建与达成或错过的迁移 | P1 | 🟡 | 领域层 `crates/domain-planning/src/lib.rs:393`（`achieve`）、`:405`（`mark_missed`）、端口 `:699`（`create_milestone`）、`:706`（`achieve_milestone`）；store 仅 `transitionMilestone`（`store.ts:880`）；UI 无创建与状态动作；逐项清单 ❓ |
| FR-02-54 | Roadmap：按时间线聚合里程碑的只读投影 | P2 | ⬜ | `git grep -i roadmap` 在 `frontend/src` 中无命中；`crates/domain-planning/src/lib.rs:7` 仅为文档注释引用，无实现 |
| FR-02-55 | 规划概览：Sprint、Milestone、排期计数 | P2 | ✅ | `frontend/src/app/planning/page.tsx:133`（overview 标签） |
| FR-02-56 | Agent 感知的规划辅助信息（适配度、可并行性、上下文成本） | P2 | ❓ | 需在 `frontend/src` 与 `crates/domain-planning` 中按字段名检索后确认 |
| FR-02-57 | 任务卡与规划数据在 PG 中的 W/T/M 分类与 RLS | P0 | 🟡 | 迁移 `db/migrations/2026-09-29-worktree-group-phase-2c.sql:3-5`（W/T/M 注释）；五张表均 `ENABLE ROW LEVEL SECURITY`（`:139`、`:153`、`:167`、`:174`、`:181`），策略见 `:142` 起。规划表无迁移（`git grep` 在 `db` 中无 planning 命中）。未核实：13 类必携 RLS 清单的比对与运行时执行 |
| FR-02-58 | Sprint、Backlog、Milestone 的服务端持久化与 REST 接口 | P0 | ⬜ | `crates/star-api-rest/src` 无 sprint、planning、milestone 路径；`crates/domain-planning` 无调用方（workspace 中仅根 `Cargo.toml:25` 声明）；store 仅写 localStorage（`frontend/src/lib/store.ts:1727-1730`） |
| FR-02-59 | 数据来源标识与未接入态，不把本地数据当作服务端事实 | P0 | 🟡 | `planning/page.tsx:90-96`（横幅称展示 seed 数据）与 `store.ts:432-434`（`sprints`、`milestones` 初始为空）不一致；Backlog 有未授权与未接入门控（`ProjectsClient.tsx:186-189`、`:639-645`）；Timeline 无门控（`:598-628`）；`/sprint` 仅按宿主状态切换服务端模式（`sprint/page.tsx:114-116`） |
| FR-02-60 | 按角色限制写操作（sprint:create、sprint:update、sprint:start、sprint:close、backlog:reorder） | P0 | 🟡 | 领域层 `crates/domain-planning/src/lib.rs:98-110`（角色常量）、`:1048`（启动检查）；前端动作直接绑定 store（`SprintBoardView.tsx:560-562`），无角色判断 |
| FR-02-61 | Sprint 状态迁移在数据层强制（迁移合法、终态不可迁出） | P0 | 🟡 | 领域层 `crates/domain-planning/src/lib.rs:145-160`（终态与允许迁移）、`:269`（`transition`）；store 仅检查 planned 到 active（`store.ts:933`） |
| FR-02-62 | Sprint 与 WorkItem 数据共享（同一份事实） | P1 | 🟡 | store 中 `workItems`（`store.ts:149`）与 `sprints`（`:173`）为同一来源；`/kanban` 时间线的 Sprint 行由 Board 列派生（`GanttView.tsx:43`，id 为 `sp-${status}`），与 store 的 Sprint 无关 |
| FR-02-63 | 服务端 Sprint 归属：任务卡投影携带 `sprint_id` | P1 | ⬜ | `star-api-rest` 中 `project_work_item` 投影（`work_items.rs:1610`）不含 sprint 字段（`git grep sprint` 在 `crates/star-api-rest/src` 仅命中注释）；归属只存在于 store |
| FR-02-64 | 看板与计划视图以 ADR-0029 的 owner 边界为准 | P1 | 🟡 | ADR-0029 裁决 1 与裁决 5（`docs/adr/0029-defect-workitem-owner-boundary.md:32-34`、`:58-59`）；`docs/implementation-plans/AUDIT-CLOSURE-20261127.md:24`（M4：四入口一致性与 `work_item_id` 链接列为 OPEN）；`kanban/page.tsx:196-198` 与 `:343` 的分支仍使本地写入可达 |
| FR-02-65 | 状态集合统一（UI、统一列、服务端六态、领域状态） | P1 | 🟡 | 前端 `WorkItemStatus` 六值含 `review`（`frontend/src/types/ids.ts:207-208`）；统一列五值（`unifiedWorkItems.ts:78-85`）；服务端六态（`run_task_card.rs:183-195`）；映射表存在但缺 `review` 对应 |
| FR-02-66 | 原型：卡片状态集合 backlog / todo / doing / review / done / archived | P1 | 🟡 | 原型状态 `TasksIpa.dc.html:642`；代码无 `archived` 任务状态（`git grep` 无 `archived` 任务状态命中）；其余映射见 FR-02-65 |
| FR-02-67 | 原型：卡片详情六标签（概览、文件、子任务、工作流、CLI、活动） | P1 | 🟡 | 原型 `TasksIpa.dc.html:901` 区域（标签数组）；代码四标签 `WorkItemDetailDrawer.tsx:164` |
| FR-02-68 | 原型：按文件开卡的批量勾选、批量模式、初始状态、负责人与标签 | P2 | ⬜ | 原型 `TasksIpa.dc.html:226-276`（批量区域）；代码 `kanban/page.tsx:1070-1141` 仅列出文件并支持单个"打开为任务" |
| FR-02-69 | 原型：CLI 会话、上下文、插入任务描述、附加文件、交接、中断 | P1 | 🟡 | CLI 标签与 `frontend/src/components/board/TaskCardCommand.tsx`（存在）；任务卡 CLI 会话 `frontend/src/app/worktree/[id]/group/page.tsx:2029`（启动）、`:2225`（取消）；"交接给另一个 CLI"与"插入任务描述"未在 `frontend/src` 非测试代码中命中 |
| FR-02-70 | 原型：IPA 流程按工程阶段分列（P1 至 P9，P6 含四个子阶段），阶段内标注闸门 | P2 | 🟡 | Group Workspace 工程看板 `frontend/src/app/worktree/[id]/group/page.tsx:653-668`（V 字模型阶段）、`:2787`（`group-vmodel-board`）；`/kanban` IPA 视图不按该阶段分列；闸门字段在 `catalog.ts` 中不存在（FR-02-17） |

## 4. 设计

### 4.1 概念模型

- 任务卡（WorkItem）：服务端权威为 Worktree 作用域的 six-state 生命周期投影（`RunTaskCardStatus`，`crates/domain-work-item/src/run_task_card.rs:183-195`）加评审状态（`RunTaskCardReviewState`，`:285`）。前端 `WorkItem` 是读模型（`frontend/src/types/ids.ts:241`）。
- 统一列（Kanban 列的写入闭集）：`todo`、`in_progress`、`blocked`、`done`、`wontfix`，与六态中的五个状态对应（`unifiedWorkItems.ts:78-94`；`work_items.rs:252-261`；`claimed` 无对应列）。`review` 不属于闭集，评审由独立端点驱动。
- 看板（Board）：列集合与列内卡片；store 中的 `board`（`store.ts:176`）由 `reconcileBoard`（`store.ts:80`）保证与 `workItems[].status` 一致。领域层 `Board` 仅为内存实现（`crates/domain-board/src/lib.rs`）。
- Sprint：时间盒（`start_date`、`end_date`）加状态（`planned`、`active`、`completed`、`cancelled`），带容量与点数（`frontend/src/types/ids.ts:904-916`）。归属由 `WorkItem.sprint_id` 表示（`ids.ts:255`）。
- Backlog：`sprint_id` 为空的 WorkItem 派生视图（`SprintBoardView.tsx:583`），没有聚合实体，没有手动排序。
- Milestone：名称、截止日期、进度（0 至 1）、关联工作项 id 列表（`ids.ts:918-926`）。领域层另有 `Open`、`Achieved`、`Missed`（`crates/domain-planning/src/lib.rs:393-415`）。
- CalendarEvent 与 GanttRow：由 Sprint、Milestone 与带 `due_date` 的 WorkItem 投影得到，不持久化。
- 权威划分：任务状态以服务端 WorkItem owner 为准（ADR-0029 裁决 1）；Sprint 与 Milestone 目前没有服务端 owner，事实仅在 store。

### 4.2 数据模型

服务端 PG（迁移 `db/migrations/2026-09-29-worktree-group-phase-2c.sql`）：

| 表 | 用途 | 分类 | 证据 |
|---|---|---|---|
| `multica.task_metadata` | 任务卡元数据（标题、类型、优先级、标签、reporter） | Master（SCD2） | `:11`；分类注释 `:3-4` |
| `multica.work_item_worktree` | 任务卡与 Worktree 的关联 | Master（SCD2） | 同上迁移，分类注释 `:4` |
| `multica.task_lifecycle_current` | 当前生命周期投影（status、review_state、active_worktree_id、version、claimed_by） | Work | 分类注释 `:3` |
| `multica.task_command_idempotency` | 幂等回执（request_hash、response_body） | Work | 分类注释 `:3` |
| `multica.task_lifecycle_audit` | 生命周期审计（append-only） | Transaction | 分类注释 `:5`；表定义 `:106` |

前端 store（`frontend/src/lib/store.ts`）：`workItems`（`:149`）、`sprints`（`:173`）、`milestones`（`:174`）、`burndownSeries`（`:175`）、`board`（`:176`），初始值见 `:408`、`:432-434`。持久化键 `star-store:v1`，版本 2，启用 `migrate`（`:1727-1730`）。

领域层：`crates/domain-planning/src/lib.rs`（1735 行）定义 Sprint、Milestone、Backlog 项、燃尽点与端口；无 PG 适配器，无调用方。`crates/domain-board/src/lib.rs` 定义 `BoardColumn`（默认三列）与 WIP 限制，仅内存实现。

规划类表（`planning.sprint`、`planning.backlog` 等）在仓内没有迁移文件（`git grep` 在 `db` 中无 planning 命中）。

### 4.3 接口

服务端 REST（挂载于 `crates/star-api-rest/src/group_api.rs:816`，`work_items::router()`，路由表 `work_items.rs:312-350`）：

| 方法与路径 | 处理函数 | 证据 | scope |
|---|---|---|---|
| GET、POST `/api/v1/worktrees/{worktree_id}/work-items` | `list_work_items`、`create_work_item` | `:314-317`、`:352`、`:399` | read、write |
| GET `/api/v1/worktrees/{worktree_id}/work-items/{work_item_id}` | `get_work_item` | `:330-333`、`:642-648` | read |
| POST `.../{work_item_id}/lifecycle` | `transition_work_item` | `:673-681` | write |
| POST `.../{work_item_id}/move` | `move_work_item` | `:342-345`、`:726-734` | write |
| POST `.../{work_item_id}/review` | `review_work_item` | `:338-341`、`:1177-1185` | write |
| POST `.../{work_item_id}/handoff` | `handoff_work_item` | `:346-349`、`:817-825` | write |
| POST `/api/v1/engineering-runs/{run_id}/work-items/{work_item_id}/lifecycle` | `transition_run_work_item` | `:322-325`、`:1132-1140` | write |
| POST `/api/v1/engineering-runs/{run_id}/work-items/{work_item_id}/review` | `review_run_work_item` | `:1220-1228` | write |

以上服务端路由中，`move` 与 `handoff` 的前端调用：`move` 无调用方（FR-02-04）；`handoff` 仅有客户端方法（`worktreeGroupApi.ts:1063`）。

前端客户端：`frontend/src/lib/group/worktreeGroupApi.ts:1000-1001`（列表）、`:1044`（lifecycle）、`:1063`（handoff）、`:1192`（review）、`:1371`（`/canvases/{id}/work-items`，对应服务端路由 ❓）；`frontend/src/lib/run/runDirectoryApi.ts:895`、`:948`、`:994`、`:1017`（`createLegacyRunTaskCard`）、`:1053`。统一访问函数 `frontend/src/app/(app)/kanban/unifiedWorkItems.ts:233`（list）、`:285`（create）、`:308`（move）。

store 动作（`frontend/src/lib/store.ts:203-226`）：`transitionWorkItem`、`transitionMilestone`、`transitionSprint`、`createSprint`、`renameSprint`、`startSprint`、`completeSprint`、`deleteSprint`、`addToSprint`、`removeFromSprint`、`addBoardColumn`、`removeBoardColumn`、`renameBoardColumn`、`reorderBoardColumns`。

领域端口：`crates/domain-planning/src/lib.rs:664-713`（`PlanningCommandPort`：`create_sprint`、`start_sprint`、`complete_sprint`、`cancel_sprint`、`add_to_backlog`、`create_milestone`、`achieve_milestone`、`append_burndown_point`）；`crates/domain-work-item` 的 `RunTaskCardCommandPort`（`create`、`transition`、`review`）。

### 4.4 状态机与关键流程

RunTaskCard 生命周期（`crates/domain-work-item/src/run_task_card.rs:212-222`）：

```
pending     -> claimed | cancelled
claimed     -> in_progress | cancelled
in_progress -> completed | failed | cancelled
failed      -> pending
```

PG 适配器在事务内校验 `expected_version`（`run_task_card_pg.rs:496`）与迁移允许（`:529`）。

看板服务端拖动（`kanban/page.tsx:384-430`）：仅当 `serverMode` 且 `serverItems` 存在时发起；目标列不在闭集时提示并退出；乐观更新后调用 `moveUnifiedWorkItem`（`unifiedWorkItems.ts:308-318`）。同列移动视为视图重排，不产生写入。冲突（409）提示刷新，越权（403）提示授权。

Sprint 迁移：

| 迁移 | 领域层（`crates/domain-planning/src/lib.rs`） | store（`frontend/src/lib/store.ts`） | UI |
|---|---|---|---|
| planned 到 active | 允许，需 project_admin（`:1046-1049`） | 仅检查 planned（`:930-933`），重算 committed（`:934-936`） | `sprint-start`（`SprintBoardView.tsx:336-337`） |
| active 到 completed | 允许（迁移表 `:145-160`） | 允许（`:954`） | 完成对话框（`SprintBoardView.tsx:561`、`:572`） |
| planned 或 active 到 cancelled | 允许（`:685`） | 无动作（FR-02-29） | 无入口 |
| 删除 | 不适用 | 允许 planned、cancelled（按钮条件 `SprintBoardView.tsx:351`；`store.ts:1010`） | 删除按钮 |

Milestone：领域层 Open 到 Achieved（`lib.rs:393`）或 Open 到 Missed（`:405`）；前端仅 `transitionMilestone`（`store.ts:880`）改写截止日期，不改状态。

规划拖动：Timeline 中的 Sprint 与 Milestone 条经 `handleSprintUpdate`、`handleMilestoneUpdate` 写 store（`ProjectsClient.tsx:402-405`）；Milestone 行 drop 写入 `sprint_id`（缺陷，`:408-412`）。日历中的工作项在 `/planning` 直接 `setState`（`planning/page.tsx:37-47`）。

### 4.5 权限与安全

| 机制 | 位置 | 状态 |
|---|---|---|
| 服务端 scope 校验 | `work_items.rs:360`、`:406`、`:648`、`:681`、`:734`、`:825`、`:1140`、`:1185`、`:1228` | ✅ |
| 幂等键 | `work_items.rs:1513`（请求头解析），迁移表 `task_command_idempotency` | ✅ |
| 乐观并发 | `run_task_card_pg.rs:496`；前端 `group/page.tsx:2269-2278`（`expected_version`） | ✅ |
| 宿主与会话门控（看板） | `kanban/page.tsx:181-183`、`:198` | 🟡（未选 Worktree 时可回退本地写入，FR-02-11） |
| 宿主与会话门控（Backlog） | `ProjectsClient.tsx:186-189`、`:639-645` | ✅（仅 Backlog 标签） |
| 角色判断（前端） | `SprintBoardView.tsx`、`store.ts` 无角色判断；`ProjectsClient.tsx:148`、`:868` 的 `deriveRole` 仅为 mock 展示，不门控 Sprint 动作 | ⬜ |
| 角色判断（领域） | `crates/domain-planning/src/lib.rs:1048`（start）、角色常量 `:98-110` | 🟡（仅启动动作，且前端未调用） |
| 本地持久化 | `star-store:v1` 为 localStorage（`store.ts:1727-1730`），未加密，不随服务端授权变化 | 🟡 |
| RLS | `db/migrations/2026-09-29-worktree-group-phase-2c.sql:139-181`（五张表启用 RLS 与策略） | 🟡（13 类必携清单与运行时执行未核实） |

### 4.6 依赖关系

- 服务端：`crates/star-api-rest`（group API）→ `crates/infrastructure`（`PgRunTaskCardAdapter`）→ `crates/domain-work-item`（RunTaskCard 领域）。
- 前端：`frontend/src/app/(app)/kanban/unifiedWorkItems.ts` 被 `kanban/page.tsx`、`sprint/page.tsx`、`SprintBoardView.tsx` 共用。Zustand store 为读模型缓存与本地写入面。
- Group Workspace（`frontend/src/app/worktree/[id]/group/page.tsx`）消费同一套 lifecycle 与 review 客户端，与 `/kanban` 并存（ADR-0029 四入口一致性待定，AUDIT-CLOSURE M4）。
- 规划：`crates/domain-planning` 无上游 crate 依赖它；前端规划视图不调用其端口。

### 4.7 页面设计

本功能拥有四个页面路由：`/kanban`、`/sprint`、`/planning`、`/projects`（timeline 与 backlog 标签）。`/analytics` 的甘特标签已迁出（`frontend/src/app/(app)/analytics/page.tsx:41`、`:45-46`），不属于本功能。

### 4.7.1 /kanban

- 文件：`frontend/src/app/(app)/kanban/page.tsx`（默认导出，`KanbanPage`）。
- 布局：
  - 顶栏：`frontend/src/components/AppShell.tsx:49`（`<AppHeader />`），由 `frontend/src/app/(app)/layout.tsx:51` 的 `AppShell` 包裹。
  - 侧栏：根布局 `frontend/src/app/layout.tsx:81`（`Sidebar`）。
  - 主区：`AppShell.tsx` 的 `main`；`/kanban` 位于 `frontend/src/app/(app)/layout.tsx:29` 的全高工作区前缀列表，去掉居中收窄。
  - 右侧栏：`AppShell.tsx:77`（`RightChatRail`）。
  - 底栏：本页无；窄屏导航为 `frontend/src/app/layout.tsx:102`（`MobileBottomNav`）。
- 组件树（页内顶层）：视图标签（`page.tsx:117-126`，`VIEW_TABS` 七项）→ 禁写提示（`:940-950`）→ 生命周期条与 `board.columns`（`:1036-1046` 的 `KanbanBoard` 属性）→ 视图分支：Sprint（`:977-993`，`SprintBoardView`）、任务看板（`:994`，`KanbanBoard`）、IPA 流程图（`:1054-1069`，`IpaSkillWorkflowBoard`）、按文件开卡（`:1070-1141`，`IdeFileWorkspace` 与 nema 列表）、时间线（`:1142-1154`，`GanttView`）、日历（`:1155-1178`，`CalendarView`）、燃尽图（`:1179`，`Chart01Burndown`）→ 详情抽屉 `WorkItemDetailDrawer`（导入于 `:82-84`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `serverMode` 为真（宿主已接入、运行上下文存在、选中 Worktree，`page.tsx:196-197`） | 服务端任务卡水合进 store 后渲染看板 | 🟡（FR-02-10） |
| 正常（本地） | 宿主未接入或未选 Worktree | 本地 store 任务卡渲染；写入回退本地 | 🟡（FR-02-11） |
| 加载 | 服务端拉取中 | 未见加载指示变量 | ❓ |
| 空 | 服务端与本地均无卡（`:1043-1046`） | `unavailableState="empty"` | ✅（FR-02-12） |
| 错误 | `serverError` 非空（`:191`、`:1036-1046`） | 显示为空态，提示经 toast | 🟡 |
| 未授权 | `groupSession.status === "invalidated"`（`:182`） | 创建与移动禁用（`:198`、`:281-290`） | ✅（FR-02-12） |
| 未接入 | `groupApi === null`（`:180`） | 禁写提示（`:941-948`），创建回退本地（`:343-366`） | 🟡（FR-02-11） |
| 禁用 | `createDisabled` 为真 | 创建返回失败态，不写 store（`:281-290`） | ✅ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换视图标签 | 无 | 切换 `activeView`（`:117-126`，默认"任务看板"） | 页面状态 | ✅ |
| 创建任务卡（服务端） | `serverMode`，标题非空 | `createUnifiedWorkItem`（`:292-321`）→ 刷新 | `POST /api/v1/worktrees/{id}/work-items` | ✅（仅 title、description、priority 被提交，FR-02-19） |
| 创建任务卡（本地） | `!serverMode`，`!createDisabled` | `addWorkItem` 写入 store（`:343-366`） | localStorage | 🟡（FR-02-11） |
| 拖动卡片到其他列（服务端） | `serverMode` | `moveUnifiedWorkItem`（`:384-430`） | `POST .../lifecycle` | 🟡（FR-02-13） |
| 拖动卡片到其他列（本地） | 非服务端模式 | `transitionWorkItem`（`store.ts:530`） | store | 🟡 |
| 列增、删、改名、重排 | 非服务端模式（`:1036-1038`） | store 动作 `store.ts:1039-1089` | store | 🟡（FR-02-14） |
| 打开详情抽屉 | 点击卡片或列内按钮 | `WorkItemDetailDrawer` | store | 🟡（FR-02-20） |
| 文件开卡 | 文件无关联卡 | `openNemaAsStarTask`（`nemaStore.ts:327`），打开抽屉 | store | 🟡（FR-02-18） |
| IPA 技能建卡 | 无 | `addWorkItem` 写 `ipa_skill_ids`（`IpaSkillWorkflowBoard.tsx:108-119`） | store | 🟡（FR-02-17） |
| 日历点击日期 | 无 | 抽屉新建模式，预填截止日期（`:1155-1178`、`:171-173`） | store | 🟡（FR-02-21） |

数据：store（`page.tsx:483-501`：`workItems`、`sprints`、`milestones`、`identities`、`board`、`projects`、`lanes`、`worktrees`）；服务端列表 `listUnifiedWorkItems`（`:211`）经 `syncStoreCache`（`:226-240`）写入 store 缓存；导航上下文 `selectedWorktreeId`、`selectedBranch`（`:189-190`）；`.nema` 任务 `useNemaStore`（`:553`）。

原型对照（原型文件：`docs/prototypes/1b · 任务 · IPA 看板-html/TasksIpa.dc.html`；页面注释声明布局依据该原型，`kanban/page.tsx:31-33`）：

| 原型元素 | 原型位置 | 代码状态 | 证据 |
|---|---|---|---|
| Branch 功能顶栏（任务、画布、协同、沙盒、原型） | `TasksIpa.dc.html:29-34` | 缺失（页内无该导航，由全局顶栏承担，不在本功能） | 无页内对应 |
| 左侧树 Physis / LANE / Worktree / Branch | `:52-56` | 部分（Worktree 与 Branch 通过导航 store 选择，树由全局 Sidebar 提供） | `kanban/page.tsx:189-190`；`layout.tsx:81` |
| Sprint 冲刺卡与"完成冲刺"、"启动冲刺" | `:85`、`:89` | 一致（SprintBoardView 按钮） | `SprintBoardView.tsx:336-337`；`store.ts:954` |
| Sprint 下方"从下方 Backlog 把卡移进来"提示 | `:104` | 缺失（无该提示文案） | `git grep` 无命中 |
| Backlog 区与"从 IPA 流程建卡"、"按文件开卡"按钮 | `:111-115` | 部分（按文件开卡存在；IPA 建卡在 IPA 视图内） | `kanban/page.tsx:1070`；`IpaSkillWorkflowBoard.tsx:108` |
| Backlog 快速创建栏（标题、IPA、工作流、文件、估点、开卡） | `:117-124` | 部分（控件存在；服务端仅提交标题与描述） | `kanban/page.tsx:292-306`、`:336-366` |
| "只看已建卡"与"显示横断工程"开关 | `:146-147` | 缺失 | `git grep` 无命中 |
| IPA 流程阶段列（P1 至 P9，闸门标记） | `:167-197` | 部分（IPA 视图存在，无阶段列与闸门） | `kanban/page.tsx:1054-1069`；`catalog.ts` 无 gate |
| 阶段筛选 chips 与"显示归档" | `:193`、`:197` | 缺失 | `git grep` 无 `显示归档` 命中 |
| 卡片"开启 → 待执行"按钮 | `:214` | 缺失（backlog 到 todo 的快捷按钮） | `git grep` 无命中 |
| 按文件开卡：勾选、批量模式、初始状态、负责人、标签 | `:226-276` | 缺失（仅单个"打开为任务"） | `kanban/page.tsx:1100-1141` |
| 文件 `.nema` 面板（任务卡、5W1H、子任务、关系图、源文件） | `:297-356` | 缺失（`/nema` 为独立页） | `git grep` 无"为此文件配套"命中 |
| 卡片详情标题、状态、阶段、冲刺与点数、协作者 | `:318-323`、`:384-387` | 部分（抽屉字段待逐项核对） | `WorkItemDetailDrawer.tsx:164` |
| 卡片详情标签：概览、文件、子任务、工作流、CLI、活动 | `:901`（标签数组） | 部分（四标签：details、cli、comments、history） | `WorkItemDetailDrawer.tsx:164` |
| 依赖 →、被测 ← 关系 | `:352-356` | 缺失（❓ 抽屉与关系图未核实） | 基线中未定位 |
| 归档按钮 | `:400` | 缺失 | `git grep` 无命中 |
| 描述与验收标准 | `:415`、`:419` | ❓（抽屉字段未逐行核对） | `WorkItemDetailDrawer.tsx` |
| 在协同中打开、保存检查点、查看 .nema 规约、与 dev 对比 | `:478-488` | 缺失 | `git grep` 无命中 |
| CLI 标签：新会话、上下文、发送、插入任务描述、附加文件、交接、中断 | `:551-586` | 部分（CLI 标签与会话启动、取消存在；交接与插入描述缺失） | `WorkItemDetailDrawer.tsx:164`；`group/page.tsx:2029`、`:2225` |
| 流转记录 | `:537` | 部分（history 标签） | `WorkItemDetailDrawer.tsx:164` |
| 聊天与 Team 右侧栏 | `:598-601` | 部分（聊天存在，Team 标签 ❓） | `AppShell.tsx:77` |
| 时间线与日历（原型为占位："下一轮细化"） | 原型 `isOtherView` 分支 | 超出原型（代码已实现） | `kanban/page.tsx:1142-1178` |

与文档设计的差距：

- 创建与移动在已接入但未选 Worktree 时写入本地 store（FR-02-11；ADR-0029 裁决 1）。
- 列与 WIP 配置无服务端持久化（FR-02-15）。
- 页内"评审"列不映射（FR-02-13、FR-02-65）。
- 创建栏字段仅部分上送（FR-02-19）。
- 状态集合与原型不同（FR-02-66）。

### 4.7.2 /sprint

- 文件：`frontend/src/app/(app)/sprint/page.tsx`（`IssuesPage`，内部 `IssuesPageInner`）。
- 布局：`AppShell`（`frontend/src/app/(app)/layout.tsx:51`）；顶栏 `AppShell.tsx:49`；右侧栏 `AppShell.tsx:77`；侧栏 `layout.tsx:81`；无底栏；主区为默认宽度（`(app)/layout.tsx` 中 `/sprint` 不在全高与宽屏前缀中）。
- 组件树：`IssuesPage` → `IssuesPageInner` → 视图区 Sprint 分支 `SprintBoardView`（`frontend/src/components/sprint/SprintBoardView.tsx:525`）→ 子组件：`SprintCard`（`:231`）、Backlog 区（`:583`）、完成对话框（`:561`、`:572`）、创建 Sprint 与卡片创建（`:678`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（服务端） | `serverMode`（`sprint/page.tsx:114-115`） | 服务端任务卡水合后渲染 | 🟡 |
| 正常（本地） | 无宿主或未选 Worktree | store 数据直接渲染，无未接入提示文案 | ⬜ |
| 加载 | 拉取中 | 无加载指示变量 | ❓ |
| 空（无 Sprint） | `visibleSprints` 为空 | 空态与创建入口 | ❓（未逐行核对文案） |
| 错误 | 拉取失败（`sprint/page.tsx:121-156` 的 catch 分支） | `serverError` 状态 | 🟡 |
| 未授权 | `unauthorized`（`:116`） | 服务端写入被禁，toast 提示越权 | 🟡 |
| 禁用 | 按 Sprint 状态 | 按钮条件渲染（启动仅 planned，删除仅 planned 或 cancelled） | ✅（隐藏而非禁用，`SprintBoardView.tsx:336`、`:351`） |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 创建 Sprint | 名称非空 | 追加 Sprint（`store.ts:891`） | store | ✅（FR-02-25） |
| 重命名 Sprint | 非 active、非 completed | `renameSprint`（`store.ts:926`） | store | ✅（FR-02-30） |
| 启动 Sprint | planned | `startSprint`（`store.ts:930`） | store | 🟡（FR-02-26） |
| 完成 Sprint | active | 对话框选择未完成卡去向（`store.ts:954`） | store | ✅（FR-02-27） |
| 删除 Sprint | planned 或 cancelled | `deleteSprint`（`store.ts:1010`） | store | ✅（FR-02-28） |
| 拖到 Sprint 列 | 目标与原 Sprint 不同（`SprintBoardView.tsx:609`） | `addToSprint`（`store.ts:1025`） | store | 🟡（FR-02-35） |
| 拖到 Backlog | 原属某 Sprint（`:606`） | `removeFromSprint`（`store.ts:1031`） | store | ✅ |
| 改变卡片状态（详情侧栏或列表） | `serverMode` | `handleServerTransition`（`sprint/page.tsx:160-202`） | `POST .../lifecycle` | ✅（乐观更新，失败回滚） |
| 在 Sprint 中新建卡 | 服务端模式 | `createUnifiedWorkItem`（`SprintBoardView.tsx:678`） | `POST /api/v1/worktrees/{id}/work-items` | ✅ |

数据：`groupApi` 与 `runDirectory`（`sprint/page.tsx:108-115`）；`listUnifiedWorkItems` 拉取（`:121-156`，依赖 `selectedProjectId`）；store 的 `sprints`、`workItems`、`identities`、`board` 与动作（`SprintBoardView.tsx:560-562`）；`selectedProjectId` 与 `projectId`（`:525-543`）过滤 Sprint。

原型对照（原型 Sprint 视图 `TasksIpa.dc.html:85-124`，`:258-276`）：

| 原型元素 | 原型位置 | 代码状态 | 证据 |
|---|---|---|---|
| Sprint 头部：名称、状态、日期、卡数、点数、目标 | `:85-95` | 部分（状态与卡数、点数渲染；目标与日期字段 ❓） | `SprintBoardView.tsx:231-242` |
| 完成冲刺、启动冲刺按钮 | `:85`、`:89` | 一致 | `SprintBoardView.tsx:336-337`；完成对话框 `:561` |
| 冲刺卡行：编号、标题、IPA、文件、点数、状态、移动按钮 | `:104` 附近 | 部分（卡行在 SprintBoardView 内；"→ Backlog"移动按钮 ❓） | `SprintBoardView.tsx:583-609` |
| Backlog 区与快速创建栏 | `:111-124` | 部分（Backlog 列表有；快速创建栏字段有限） | `SprintBoardView.tsx:583`、`:678` |
| 原型"进入 active 冲刺时 backlog 变 todo" | `:808-809`（脚本） | 缺失（见 FR-02-35） | `SprintBoardView.tsx:609` |

与文档设计的差距：

- Sprint 生命周期与归属仅存在于 store（FR-02-58、FR-02-63）。
- 时间盒与权限未接线（FR-02-26、FR-02-31、FR-02-60）。
- 取消动作缺失（FR-02-29）。
- 状态迁移未在数据层强制（FR-02-61）。

### 4.7.3 /planning

- 文件：`frontend/src/app/planning/page.tsx`（`PlanningPage`）。
- 布局：该路由位于 `(app)` 分组之外，不经过 `AppShell`（页面文件中无 `AppShell` 引用）。侧栏由根布局提供（`frontend/src/app/layout.tsx:81`），主区为根布局 `children`（`:96`），窄屏导航 `layout.tsx:102`。无顶栏、无右侧聊天栏、无底栏。
- 组件树：页首 `PageHeader`（`planning/page.tsx:87` 的统计文案）→ 数据来源横幅（`:90-96`）→ `Tabs`（`:99-108`，标签 `sprints`、`calendar`、`milestones`、`overview`）→ 标签内容：Sprints（`:219`）、Calendar（`:160`，`CalendarHeader`、`MonthView`、`WeekView`、`CalendarLegend`）、Milestones（`:110`）、Overview（`:133`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有 Sprint 或 Milestone | 卡片、日历事件、里程碑进度 | ✅ |
| 加载 | 无异步加载（store 同步读取） | 无加载态 | ⬜ |
| 空 | Sprint 为空 | 未逐行核对空态文案 | ❓ |
| 错误 | 无错误分支 | 无 | ⬜ |
| 未授权 | 无门控 | 无 | ⬜ |
| 未接入 | 无宿主数据通道 | 横幅称展示本地 seed 数据（`:96`），与 store 初始为空不一致 | 🟡（FR-02-59） |
| 禁用 | 无禁用态 | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换标签 | 无 | 切换 `tab`（`:49`、`:99-108`） | 页面状态 | ✅ |
| 切换月或周视图、翻页、回到今天 | 无 | 改变视图与游标（`:160`） | 页面状态 | ✅（FR-02-41） |
| 拖动里程碑到日期 | 事件 `kind === "milestone"` | `transitionMilestone`（`:70-71`） | store | ✅（FR-02-42） |
| 拖动工作项到日期 | 事件 `kind === "work_item"` | 直接 `setState` 改 `due_date`（`:72-73`、`:37-47`），绕过 store 动作 | store | 🟡 |
| 拖动 Sprint 事件 | `kind === "sprint"` | 无分支，无效果（`:70-73`） | 无 | 🟡（FR-02-43） |
| 点击事件跳转 | 事件带 href | 路由跳转 | 路由 | ❓ |
| Sprint 启动、完成、删除 | 无 | 无按钮（只读，操作见 `/sprint`） | 无 | ⬜ |

数据：`useStore` 读取 `sprints`、`milestones`、`workItems`（`planning/page.tsx:30-33`），`buildEvents(sprints, milestones, workItems)`（`:62-63`）。Sprint 字段 `name`、`goal`、`status`、`capacity_points`、`committed_points`、`completed_points`；里程碑 `name`、`due_date`、`progress`、`work_item_ids`。无 REST 数据源。

原型对照：本页面不在原型覆盖范围内。原型"Sprint 视图"与日历占位（`TasksIpa.dc.html:85-124`、`isOtherView` 分支）的对应实现见 §4.7.2 与 §4.7.1。

与文档设计的差距：

- 横幅文案与 store 初始值不一致（FR-02-59）。
- Sprint 事件不可改起止（FR-02-43）。
- 里程碑逐项清单与 Roadmap 缺失（FR-02-53、FR-02-54）。
- 规划数据无服务端持久化（FR-02-58）。

### 4.7.4 /projects（?tab=timeline，?tab=backlog）

- 文件：`frontend/src/app/(app)/projects/ProjectsClient.tsx`（客户端实现），由 `frontend/src/app/(app)/projects/page.tsx` 渲染。
- 布局：`AppShell`（`frontend/src/app/(app)/layout.tsx:51`）；`/projects` 位于宽屏前缀（`layout.tsx:43`），去掉居中收窄；顶栏 `AppShell.tsx:49`；右侧栏 `AppShell.tsx:77`；无底栏。
- 组件树：标签（`ProjectsClient.tsx:137-138`，`timeline`、`backlog`）→ timeline 分支（`:598-628`：`GanttChart`（`:602-608`）、`CalendarView`（`:617-621`））→ backlog 分支（`:629-686`：门控提示 `:639-645`、表格与 `sortBacklogItems`（`:670`））。

状态矩阵（Timeline）：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 所选 Project 有 Sprint 或 Milestone | 甘特与日历 | ✅ |
| 空 | 无 Sprint 与 Milestone | 日期范围默认今天起 60 天（`ProjectsClient.tsx:378-383`）；无空态文案 | 🟡 |
| 未授权与未接入 | — | 无门控（`:598-628` 无宿主信号判断） | ⬜（FR-02-59） |

状态矩阵（Backlog）：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 宿主会话已接入，有 WorkItem | 表格 | ✅ |
| 未授权 | `groupSession.status === "invalidated"`（`:188`） | 文案"未授权 — Backlog 数据不可用"（`:639`） | ✅ |
| 未接入 | `groupApi === null`（`:189`） | 文案"未接入 — Backlog 数据通道不可用"（`:645`） | ✅ |
| 空 | 筛选后无 WorkItem | 空态 | ❓ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 拖动 Sprint 或 Milestone 条 | 无 | `handleSprintUpdate`、`handleMilestoneUpdate`（`:402-405`） | store | ✅（FR-02-47） |
| 拖动工作项到 Milestone 行 | 无 | `handleWorkItemMove` 写入 `sprint_id`（`:408-412`） | store | 🟡（FR-02-48，数据缺陷） |
| 日历事件拖动 | 无 | `handleCalendarEventMove`（`:419`） | store | ✅（里程碑与工作项；Sprint 无效） |
| 切换 Backlog 筛选 | 无 | 筛选写入 URL（`:275`） | URL | ✅ |
| Backlog 排序 | 无 | 自动排序（`:670`） | 无 | ✅（FR-02-37） |

数据：`workItems`、`sprints`、`milestones`、`relations`、`identities`、`worktrees`（store），按 `selectedProjectId` 过滤；`groupApi` 与 `groupSession`（`:186-189`）。

原型对照：原型 Backlog 区位于任务看板页（`TasksIpa.dc.html:111-124`），本路由的 Backlog 表格不是原型元素，记为"无对应原型"。原型"时间线"与"日历"为占位（`isOtherView`），代码已实现，记为"超出原型"。

与文档设计的差距：

- Backlog 门控使用 worktree group 会话信号，而非 WorkItem 数据通道；宿主未接入时即使本地有 WorkItem 也显示未接入（`ProjectsClient.tsx:639-645`）。
- Timeline 无未授权与未接入门控（FR-02-59）。
- 甘特拖动到里程碑行的数据错误（FR-02-48）。
- 依赖冲突检测未接线（FR-02-50）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| /kanban 页 | `frontend/src/app/(app)/kanban/page.tsx` | 🟡 | `:117-126`、`:196-240`、`:292-366`、`:384-430`、`:940-950`、`:994-1179` |
| 统一任务卡客户端 | `frontend/src/app/(app)/kanban/unifiedWorkItems.ts` | ✅ | `:78-94`、`:233`、`:285`、`:308-318` |
| 看板组件 | `frontend/src/components/board/KanbanBoard.tsx` | ✅ | 页面导入 `kanban/page.tsx:74`；测试 `KanbanBoard.test.tsx`（11 个用例） |
| 任务卡详情抽屉 | `frontend/src/components/board/WorkItemDetailDrawer.tsx` | 🟡 | `:164`、`:332`、`:397` |
| 任务卡命令组件 | `frontend/src/components/board/TaskCardCommand.tsx` | ❓ | 文件存在；调用点未逐行核对 |
| Sprint 看板 | `frontend/src/components/sprint/SprintBoardView.tsx` | 🟡 | `:231-242`、`:336-337`、`:351`、`:525-543`、`:560-562`、`:583`、`:606-609`、`:678` |
| /sprint 页 | `frontend/src/app/(app)/sprint/page.tsx` | 🟡 | `:108-116`、`:121-156`、`:160-202` |
| /planning 页 | `frontend/src/app/planning/page.tsx` | 🟡 | `:37-47`、`:70-73`、`:90-96`、`:99-108`、`:110-160`、`:219`、`:133` |
| 甘特主组件 | `frontend/src/components/gantt/GanttChart.tsx` | 🟡 | `:221`、`:308`、`:632`、`:636`、`:694`、`:713`、`:915`、`:963` |
| 甘特条 | `frontend/src/components/gantt/GanttBar.tsx` | 🟡 | `:285`（菱形）；冲突路径未接线 |
| 甘特派生视图（kanban 时间线） | `frontend/src/components/gantt/GanttView.tsx` | 🟡 | `:26`、`:43`、`:76`、`:93-95` |
| 日历组件 | `frontend/src/components/calendar/`（`CalendarView.tsx`、`MonthView.tsx`、`WeekView.tsx`、`CalendarHeader.tsx`、`events.ts`） | ✅ | 文件存在；由 `planning/page.tsx`、`kanban/page.tsx:1155`、`ProjectsClient.tsx:617` 使用 |
| Projects 的 Timeline 与 Backlog | `frontend/src/app/(app)/projects/ProjectsClient.tsx` | 🟡 | `:137-138`、`:186-189`、`:402-412`、`:598-645`、`:670` |
| Store | `frontend/src/lib/store.ts` | 🟡 | `:80`、`:149-176`、`:203-226`、`:432-434`、`:530`、`:583`、`:880-1089`、`:1727-1730` |
| group API 任务卡端点 | `crates/star-api-rest/src/group_api/work_items.rs` | ✅ | `:252-261`、`:312-350`、`:352-1228` |
| group API 挂载 | `crates/star-api-rest/src/group_api.rs` | ✅ | `:816` |
| RunTaskCard 领域 | `crates/domain-work-item/src/run_task_card.rs` | ✅ | `:183-195`、`:212-222`、`:285` |
| RunTaskCard PG 适配器 | `crates/infrastructure/src/run_task_card_pg.rs` | ✅ | `:4-5`、`:496`、`:529` |
| 看板领域 | `crates/domain-board/src/lib.rs` | 🟡 | `:21`、`:421`、`:921-923`（内存实现，无 PG，无 REST） |
| 规划领域 | `crates/domain-planning/src/lib.rs` | 🟡 | `:98-110`、`:145-160`、`:239-243`、`:269`、`:393`、`:405`、`:664-713`、`:984-1031`、`:1046-1049`（14 个 `#[tokio::test]`；无调用方） |
| 任务卡迁移 | `db/migrations/2026-09-29-worktree-group-phase-2c.sql` | ✅ | `:3-4`、`:11` |
| 规划迁移 | `db/` | ⬜ | 无 planning 相关命中 |
| Group Workspace 任务应用 | `frontend/src/app/worktree/[id]/group/page.tsx` | ✅ | `:634-637`（应用注册）、`:653-668`（V 字模型）、`:2710`、`:2733`、`:2775`、`:2787`、`:2269-2278`、`:2334` |
| /analytics 甘特标签 | `frontend/src/app/(app)/analytics/page.tsx` | 🗑 | `:41`、`:45-46`（甘特与燃尽图迁往 /kanban 的注释）、`:47-52`（`ANALYTICS_TABS` 无 gantt 或甘特项） |
| 旧 /work-item 页 | `frontend/src/app/work-item/page.tsx` | ❓ | 文件存在（1410 字节）；重定向目标未逐行核对 |
| 旧 /board 页与 useBoardSync | `frontend/src/app/board/page.tsx`、`frontend/src/hooks/useBoardSync.ts` | ❓ | 文件存在；退役状态未逐行核对 |
| IPA 流程组件 | `frontend/src/components/ipa-skills/IpaSkillWorkflowBoard.tsx` | 🟡 | `:102-119` |
| nema 文件即任务 | `frontend/src/lib/nema/nemaStore.ts` | 🟡 | `:327`（本地 addWorkItem） |
| MCP 规划资源 | `crates/star-mcp/src/handlers/planning.rs` | ❓ | 未读取 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 已接入宿主但未选 Worktree 时，看板创建与拖动回退本地 store（`kanban/page.tsx:198`、`:343-366`；FR-02-11；ADR-0029 裁决 1；AUDIT-CLOSURE M4 为 OPEN） | 任务卡不进入服务端真源，跨设备不可见，与服务端同名卡可能不一致 | 在 `serverMode` 为假且宿主已接入时禁写并提示选择 Worktree；删除该分支的本地写入 |
| 服务端 `move` 端点无前端调用方，前端走 `lifecycle`（`work_items.rs:342-345` 与 `worktreeGroupApi.ts:1044`；FR-02-04） | 两条写路径语义重复，列映射变更需改两处 | 选定一条写路径：推荐 `move`（列语义在服务端收口），前端改调 `move` 并让 `lifecycle` 仅服务 Group Workspace |
| 看板"评审"列不映射（`kanban/page.tsx:390-395`；FR-02-13） | 看板无法表达评审中的卡片 | 为 `review` 定义只读列或调用 `review` 端点的入口 |
| 状态集合四层不统一（`ids.ts:207-208`、`unifiedWorkItems.ts:78-85`、`run_task_card.rs:183-195`；FR-02-65） | 迁移结果无法在看板上一一回显 | 以服务端六态为权威，`unifiedWorkItems.ts:78-94` 作为唯一映射常量并补 `review` |
| 看板列与 WIP 无服务端持久化、无 REST（FR-02-15） | 列配置仅存在于浏览器 | 为 `BoardRepository` 增加 PG 适配器，并在 group API 挂载路由 |
| WIP 硬拒绝与 spec 软告警相反（`crates/domain-board/src/lib.rs:921-923` 与 `docs/specs/domain-board-spec.md:57`；FR-02-16） | 行为与规格不一致；spec 自身列为待定（`:194`） | 产品裁决：软告警或硬拒绝，二者择一并同步 spec 与代码 |
| Sprint、Milestone 无服务端 owner、无 REST，领域层无调用方（FR-02-58） | 规划数据不共享、不审计，刷新后只在浏览器可见 | 为 `PlanningCommandPort` 增加 PG 适配器与 REST 路由，前端改调 REST |
| 任务卡投影不含 `sprint_id`（`work_items.rs:1610`；FR-02-63） | 服务端模式下 Sprint 归属无法回显 | 在任务卡投影加入 sprint 关联，Sprint 归属写入服务端 |
| 时长 1 至 4 周与同 Project 单一 Active 未实现（FR-02-26、FR-02-31） | 可创建不合规的 Sprint，并可同时存在多个 Active | 在领域层增加校验并在 REST 层强制 |
| 前端无角色门控（FR-02-60） | 任意可打开页面的用户可执行启动、删除动作 | 接入 `ActorContext` 角色，前端按角色隐藏或禁用动作，服务端强制 |
| 甘特里程碑行 drop 写入 `sprint_id`（`GanttChart.tsx:694`、`ProjectsClient.tsx:408-412`；FR-02-48） | 工作项从 Backlog 消失且不属于任何 Sprint | 删除该映射；里程碑归属另设字段；Sprint 行仅接受 WorkItem 投放 |
| 依赖冲突检测未接线（`GanttChart.tsx:308`、`:632`、`:913`；FR-02-50） | 违反依赖的拖动可以写入 | 把 `checkWorkItemConflict` 传给工作项条并补测试 |
| Sprint 事件拖动无效（`planning/page.tsx:70-73`；FR-02-43） | 用户误以为已保存 | 实现 sprint 分支，或在 Sprint 事件上取消拖动 |
| /planning 横幅称展示 seed 数据，store 初始为空（`planning/page.tsx:96`、`store.ts:432-434`；FR-02-59） | 数据来源表述与事实不一致 | 修正文案；统一数据来源组件，按门控显示 |
| Backlog 无手动排序（FR-02-36） | 无法表达优先级之外的排序 | 增加排序字段并持久化 |
| Roadmap 与里程碑清单、创建缺失（FR-02-53、FR-02-54） | 里程碑规划能力不完整 | 增加里程碑创建动作，补清单，按时间线渲染只读 Roadmap |
| 甘特关键路径为进度启发式（`GanttChart.tsx:221`；FR-02-46） | 关键路径不反映依赖 | 基于依赖图计算关键路径 |
| `/kanban` 时间线为 Board 派生数据，与 store 的 Sprint 不一致（`GanttView.tsx:26`、`:43`；FR-02-62） | 同一排期在两处显示不同 | 改用 store 的 `sprints` 与 `milestones`，或仅做只读投影并标注来源 |
| 甘特 localStorage 缩放持久化未核实（FR-02-44） | 缩放选择可能不被记住 | 核对并补测试 |
| RLS 策略与 13 类必携清单未比对（FR-02-57） | 多租户隔离的完整性未经验证 | 读取迁移 `:139-181` 的策略并与 13 类表清单比对，并在运行时验证 |
| 原型差异：状态集合含 `archived`，代码无（FR-02-66） | 原型的归档视图无法实现 | 增加归档语义，定义与 `done` 的关系 |
| 原型差异：拖入活动冲刺时 backlog 转 todo，代码只写归属（FR-02-35） | 冲刺内卡片状态与原型不一致 | 在 `addToSprint` 中按冲刺状态决定是否改 `status`，并经服务端迁移 |
| 原型差异：只看已建卡、显示横断工程、显示归档、"开启 → 待执行"、"增加任务卡（进 Backlog）"、"从下方 Backlog 把卡移进来"均缺失（FR-02-66 相关） | 原型的快捷操作不可用 | 按原型补齐；每项作为独立交互验收 |
| 原型差异：按文件开卡的批量模式、初始状态、负责人、标签、配套 `.nema` 向导缺失（FR-02-68） | 文件开卡只能单个创建 | 补齐批量表单，服务端写入 |
| 原型差异：详情抽屉仅四标签，缺概览、文件、子任务、工作流、活动（FR-02-67） | 任务详情信息不完整 | 按原型补齐标签与内容 |
| 原型差异：依赖与被测关系、保存检查点、与 dev 对比、在协同中打开、查看 .nema 规约缺失（FR-02-69 相关） | 任务与文件的关系无法在卡片内查看 | 作为后续迭代，依赖关系图与 `.nema` 联动另立需求 |
| 原型差异：CLI 的"交接给另一个 CLI"与"插入任务描述"缺失（FR-02-69） | 跨 CLI 交接不可用 | 在 CLI 标签内补齐交接与插入入口 |
| 原型差异：IPA 视图无 P1 至 P9 阶段列与闸门（FR-02-70） | 与工程阶段模型不对齐 | 复用 Group Workspace 的 V 字模型阶段定义，并为技能目录补 gate 字段 |
| 原型差异：时间线与日历在原型中为占位，代码已实现 | 不构成差距，属超出原型 | 无 |
| 双入口：`/kanban` 与 Group Workspace 的任务与 Backlog 同时存在（ADR-0029 四入口一致性待定） | 同一任务在两处的状态与写路径可能分叉 | 按 AUDIT-CLOSURE M4 完成四入口一致性验收，并裁决 `/kanban` 的定位 |

## 7. 验收与测试

已存在的测试（仅记录存在性与用例计数，未运行）：

| 测试 | 位置 | 覆盖 | 未覆盖 |
|---|---|---|---|
| 看板页 | `frontend/src/app/(app)/kanban/page.test.tsx`（5 个用例） | 页面渲染与视图（范围待逐项核对） | 服务端写入、禁写态的完整分支 |
| 看板组件 | `frontend/src/components/board/KanbanBoard.test.tsx`（11 个） | 列渲染与未接入态 | 服务端拖动 |
| 任务卡 | `frontend/src/components/board/KanbanCard.test.tsx` | 卡片渲染 | 拖拽后的服务端状态 |
| 详情抽屉 | `frontend/src/components/board/WorkItemDetailDrawer.test.tsx` | 抽屉渲染 | 服务端创建 |
| 筛选 | `frontend/src/components/board/KanbanFilters.test.tsx` | 筛选函数 | 页面挂载 |
| 任务卡命令 | `frontend/src/components/board/TaskCardCommand.test.tsx` | 命令组件 | CLI 会话端到端 |
| Sprint 页 | `frontend/src/app/(app)/sprint/page.test.tsx`（16 个） | Sprint 视图、视图切换、搜索、详情 | 看板动作与服务端移动 |
| Projects 页 | `frontend/src/app/(app)/projects/page.test.tsx`（16 个） | Timeline 渲染甘特与日历；Backlog 行；无宿主的未接入态 | 甘特拖动写回与里程碑映射 |
| Projects 筛选 | `frontend/src/app/(app)/projects/ProjectsFilterBar.test.tsx` | 筛选与排序 | 拖动 |
| 月视图 | `frontend/src/components/calendar/MonthView.test.tsx` | 网格、跨月、拖放回调 | 跨组件写回 |
| 周视图 | `frontend/src/components/calendar/WeekView.test.tsx` | 七列、拖放、事件归日 | 时区显示全部分支 |
| 甘特主组件 | `frontend/src/components/gantt/GanttChart.test.tsx`（7 个） | 日期运算、行、缩放（含 quarter）、回调 | 依赖冲突、里程碑 drop |
| 甘特条 | `frontend/src/components/gantt/GanttBar.test.tsx` | 拖动与颜色 | 冲突闪烁的实际接线 |
| 甘特右键菜单 | `frontend/src/components/gantt/GanttContextMenu.test.tsx` | 菜单 | 写回 |
| 工作流守卫 | `frontend/src/lib/workitem-guard.test.ts`（13 个） | 守卫规则函数 | 生产接线（`git grep` 显示守卫未在页面调用） |
| 看板 mock | `frontend/src/mocks/__tests__/kanban.test.ts` | 列数据 | 页面集成 |
| Store | `frontend/src/lib/store.test.ts:159-175` | `transitionMilestone`、`transitionSprint` | `createSprint`、`startSprint`、`completeSprint`、`deleteSprint`、`addToSprint`、`removeFromSprint`、列动作 |
| 规划领域 | `crates/domain-planning/src/lib.rs`（14 个 `#[tokio::test]`） | 创建、状态机、启动权限、取消、终态、加入 Backlog、重叠、跨租户、里程碑达成与错过、燃尽点 | 与 REST 和持久化的集成 |
| 任务卡领域 | `crates/domain-work-item/src/run_task_card.rs` | 基线中未定位测试 | 直接单元测试 |
| 服务端任务卡 | `crates/star-api-rest/src/group_api/work_items.rs` 内测试 | 基线中未定位测试 | 完整 PG 集成路径 |

已核实为无测试：

- `frontend/src/app/planning/` 下仅 `page.tsx`，无页面测试。
- `frontend/src/app/(app)/kanban/unifiedWorkItems.ts` 无专门测试文件（`git ls-tree` 核对）。
- `/kanban` 的 e2e 用例基线中未定位（❓）。

未验证：页面运行时行为（拖放、水合、持久化）；服务端与前端的端到端一致性；`crates/domain-planning` 的 14 个测试是否通过；RLS；视觉与无障碍。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F04-task-board.md（代码基线 637ed19d 版本） | 视图清单、创建栏控件、看板动作、状态模型描述、接口清单、页面状态矩阵的结构 | 基线 68ac4b8f 已变化：`/kanban` 增加服务端读写（`kanban/page.tsx:196-240`、`:384-430`）；视图为七个（`:117-126`）；时间线挂载于页内（`:1142-1154`）；横幅改为条件显示（`:940-950`） | 以 68ac4b8f 代码为准重新判定全部状态；结构与需求语义采纳 |
| F05-planning-views.md（代码基线 637ed19d 版本） | Sprint 生命周期、日历、甘特、里程碑的需求语义，角色与权限矩阵，页面状态矩阵的结构 | `/analytics` 甘特标签已迁出（`analytics/page.tsx:41`、`:45-46`），不再是本功能页面；甘特与 Sprint 行号已变化 | 以代码为准；`/analytics` 不计入本文件页面 |
| README-637ed19d（索引元信息，代码基线 637ed19d 版本） | 功能文档索引与核对状态 | 索引自述 F04 为"未逐行核对"，F05 为"已核对"，二者均基于 637ed19d | 仅作元信息，不作事实来源 |
| F04-task-board.md（68ac4b8f 中的版本，代码基线 1643559f 快照） | 需求表与上列 637ed19d 版本基本相同；头部"2026-11-27 复核"说明本文件不是现状总览，现状以 ADR-0029 与 AUDIT-CLOSURE M4 为准 | 文件自身声明为快照 | 作为对照源；不采纳为现状事实 |
| `docs/adr/0029-defect-workitem-owner-boundary.md`（状态 Accepted） | 裁决 1（任务与看板状态以 WorkItem owner 为唯一权威）、裁决 2（缺陷为独立 owner）、裁决 3（1:1 链接）、裁决 4（各自幂等，无隐式跨域事务）、裁决 5（读路径按 owner 拆分）、裁决 6（`defect.*` 表保留） | 代码中 `/kanban` 仍存在本地写入可达分支（`kanban/page.tsx:343-366`），与裁决 1 的执行未闭合 | 采纳为设计意图（owner 边界） |
| `docs/implementation-plans/AUDIT-CLOSURE-20261127.md`（M4 行，`:24`） | M4 未关闭项：`serverMode` 与 `createDisabled` 不一致、`work_item_id`、`work_item_revision` 链接列、四入口一致性、本地 store 下线 | 与代码一致（`kanban/page.tsx:198`、`:343`） | 作为 §6 差距依据 |
| `docs/specs/domain-board-spec.md`（`:57`、`:175-188`、`:194`） | WIP 软告警（INV-B-05）、Board 与 Sprint、Gantt 共享数据模型的描述 | 领域层硬拒绝（`crates/domain-board/src/lib.rs:921-923`）；spec 在 `:194` 列为待定 | 设计意图采用软告警；代码差异列入 §6；产品裁决未定 |
| `docs/prototypes/1b · 任务 · IPA 看板-html/README.md` | 原型为参考 mockup，值以 HTML 内联样式为准 | 无 | 说明性材料，不作事实来源 |
| `docs/prototypes/1b · 任务 · IPA 看板-html/TasksIpa.dc.html`（105191 字节） | 布局（Branch 顶栏 `:29-34`、左侧树 `:52-56`、六视图 `VIEWS` `:647`、卡片详情六标签 `:901`）、状态集合 `ST` `:642`、阶段 `PH` `:636-641`、卡片操作（`:808-809` 等） | 状态与标签与代码不同（FR-02-65、FR-02-66、FR-02-67）；多个快捷操作缺失（§4.7.1） | 视觉与结构采纳为设计意图；状态以代码为准；差异列入 §6 |
| `docs/prototypes/1b · 任务 · IPA 看板-html/support.js`、`vendor/react.js`、`vendor/react-dom.js` | 无（运行时） | 无 | 排除：README 说明其不属于设计 |
| `frontend/src/app/(app)/kanban/page.tsx` 文件头注释（`:30-50`） | 页面意图：任务看板为唯一任务管理中心，六视图（注释未含燃尽图）；布局依据原型 | `:446-448` 注释中"Sprint 视图收敛到 /sprint"与实际嵌入 `SprintBoardView`（`:977-993`）不一致 | 以代码为准 |
| `docs/requirements.md`、`docs/specs/domain-planning-spec.md`、`docs/frontend/design/ui-detailed-design.md`、`docs/api-design.md`、`docs/data-design/ipa-detail/tables/planning_*.md` | 未读取。F05-planning-views.md 引用其中的规划需求编号与端点、数据设计 | 未逐行核对 | 排除：本文件未采纳其编号与条目为事实；规划端点与表结构以代码缺失为准（FR-02-58） |
| F16-analytics.md（燃尽图归属） | 未读取 | 未逐行核对 | 排除：燃尽图归属仅依据 `kanban/page.tsx:1179` |
| 基线 `AGENTS.md`（Group Workspace 作为规范入口的表述） | 未读取基线版本 | 未逐行核对 | 排除：不作为事实来源 |

### 8.1 未决项

1. 看板与 Group Workspace 的双入口由谁裁决为主写入口（AUDIT-CLOSURE M4）。
2. WIP 行为以 spec 软告警还是代码硬拒绝为准（FR-02-16）。
3. Sprint 与 Milestone 的服务端 owner 归属与表结构（FR-02-58、FR-02-63）。
4. `/kanban` 是否保留为 Project 级看板，还是并入 Group Workspace 的 Backlog 与 Board（ADR-0029 四入口一致性）。
5. `frontend/src/app/work-item/page.tsx` 与 `frontend/src/app/board/page.tsx` 的退役状态，以及 `useBoardSync` 的保留或删除（❓）。
