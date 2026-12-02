# F05 计划视图：Sprint、Backlog、甘特与日历

> 状态摘要: Sprint 看板（创建、启动、完成、删除、Backlog 与 Sprint 之间拖放）、日历月/周视图、甘特时间轴与里程碑列表已在前端实现，全部数据是浏览器内 Zustand store 的本地状态（localStorage 键 `star-store:v1`）。`domain-planning` crate 含 Sprint 状态机与 Milestone 实体，但没有任何调用方；REST 端点、服务端持久化与角色门控均未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19。

## 1. 目标与边界

### 1.1 目标

为 Project 提供敏捷规划的前端视图：在同一份 WorkItem 数据上管理 Sprint（时间盒、容量、生命周期），维护 Backlog 池，按日期查看排期（甘特与日历），查看里程碑进度。规划结果与 WorkItem 的 `sprint_id`、`due_date`、`story_points` 保持同一份事实，不建立独立子系统。依据：`docs/requirements.md` §9 REQ-PLAN-001、002、004、007；`docs/frontend/design/ui-detailed-design.md` §5.2；`docs/frontend/design/dynamic-interaction-design.md` §4、§5。

### 1.2 范围内 / 范围外

范围内：

- `/planning` 规划中心的 Sprints、Calendar、Milestones、Overview 四个标签（`frontend/src/app/planning/page.tsx`）。
- `/sprint` 页的 Sprint 视图（`frontend/src/components/sprint/SprintBoardView.tsx`）。
- `/projects` 的 Timeline 标签（甘特与日历）与 Backlog 标签（`frontend/src/app/(app)/projects/ProjectsClient.tsx`）。
- `/analytics` 的「甘特图」标签（只读入口）。
- 上述页面依赖的 store 动作、日历与甘特组件、`crates/domain-planning`。

范围外：

- 燃尽图、燃起图、速度、累计流图等图表及其数据投影，归 `docs/features/F16-analytics.md`。REQ-PLAN-005 的燃尽数据快照不在本文验收。
- `/kanban` 看板列与 WorkItem 详情。`/kanban` 也挂载 `CalendarView`（`frontend/src/app/(app)/kanban/page.tsx:61`、`:511`），其看板语义归 `docs/features/F04-task-board.md`。
- `/sprint` 的 List 与 Tree 视图，以及 New issue 表单（`frontend/src/app/(app)/sprint/page.tsx:369-435`、`:622`、`:258-282`）。
- Velocity、CFD、Control Chart（`docs/specs/domain-planning-spec.md` §1 列为 V1）。
- Agent 感知的规划辅助（REQ-PLAN-006），本文仅在第 3 节登记为 ⬜。

## 2. 用户与场景

角色取自 `docs/specs/domain-planning-spec.md` §7 与 `crates/domain-planning/src/lib.rs:98-110`（`roles` 模块）：`tenant_admin`、`project_admin`（启动与完成 Sprint）、`developer`（创建、拖放、排序）、`viewer`（只读）。当前前端按 Project 成员数推导角色（`frontend/src/app/(app)/projects/ProjectsClient.tsx:143-147`），不做门控，见第 4.5 节。

| 场景 | 说明 |
|---|---|
| S1 规划冲刺 | 在 Backlog 中挑选 WorkItem，拖入 Sprint，启动 Sprint。 |
| S2 结束冲刺 | 完成 Sprint，未完成卡片选择回 Backlog 或转入新建 Sprint。 |
| S3 调整排期 | 在日历或甘特中拖动 WorkItem 或 Milestone 改截止日期或起止日期。 |
| S4 查看依赖 | 在 Project 的 Timeline 中查看 Sprint、里程碑与依赖箭头。 |
| S5 里程碑进度 | 在 `/planning` 查看里程碑进度与关联工作项数量。 |
| S6 按 Project 过滤 | 选中 Project 后，Sprint 视图只显示该 Project 的冲刺与卡片。 |

## 3. 需求

优先级：P0 为规划视图的必需能力，P1 为常用能力，P2 为增强能力。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-05-01 | Sprint 卡片展示名称、目标、状态、起止日期、容量与已承诺、已完成点数 | P0 | ✅ | `frontend/src/app/planning/page.tsx:219-250`；`frontend/src/components/sprint/SprintBoardView.tsx:193-290` |
| FR-05-02 | 创建 Sprint（名称、目标、起止、容量）并写入 store | P0 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:372-427`、`:688-692`；`frontend/src/lib/store.ts:836-870` |
| FR-05-03 | Sprint 时间盒：start 早于 end、同 Project 日期不重叠、时长 1-4 周 | P1 | 🟡 | 领域层校验 end 晚于 start（`crates/domain-planning/src/lib.rs:243-251`）与重叠检查（`:983-1005`、`:1028-1030`）；store 与 UI 均无校验（`frontend/src/lib/store.ts:836-870`）；1-4 周校验 ⬜（`docs/specs/domain-planning-spec.md` §3 INV-PL-02、§8 PL-003） |
| FR-05-04 | 启动 Sprint（planned 到 active）；同 Project 仅允许一个 Active；启动需 project_admin | P0 | 🟡 | 按钮 `frontend/src/components/sprint/SprintBoardView.tsx:302-306`；store 只检查 planned（`frontend/src/lib/store.ts:875-884`）；领域层启动检查角色（`crates/domain-planning/src/lib.rs:1046-1049`）但前端未调用；同 Project 单一 Active 规则 ⬜ |
| FR-05-05 | 完成 Sprint（active 到 completed），未完成卡片回 Backlog 或转入新 Sprint | P0 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:307-311`、`:432-486`；`frontend/src/lib/store.ts:899-954` |
| FR-05-06 | 删除 Sprint，仅允许 planned 或 cancelled，关联卡片回 Backlog | P1 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:317-321`；`frontend/src/lib/store.ts:955-969` |
| FR-05-07 | 取消 Sprint（planned 或 active 到 cancelled）的动作 | P1 | 🟡 | 类型与分组已含 cancelled（`frontend/src/types/ids.ts:890`；`frontend/src/components/sprint/SprintBoardView.tsx:535`）；领域层有 `cancel_sprint`（`crates/domain-planning/src/lib.rs:685-691`、`:1103`）；store 与 UI 无取消动作（`frontend/src/lib/store.ts:211-217`） |
| FR-05-08 | 重命名 Sprint 与编辑目标（非 active、非 completed） | P2 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:246-298`、`:312-316`；`frontend/src/lib/store.ts:871-874` |
| FR-05-09 | Backlog 池为未归入任何 Sprint 的 WorkItem | P0 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:531`、`:602-608` |
| FR-05-10 | Backlog 按状态与优先级自动排序（p0 到 p3） | P2 | ✅ | `frontend/src/app/(app)/projects/ProjectsFilterBar.tsx:36-47`；`frontend/src/app/(app)/projects/ProjectsClient.tsx:666` |
| FR-05-11 | Backlog 手动排序并持久化排序序列（`work_item_order`） | P1 | ⬜ | `frontend/src/types/ids.ts:241-273` 无排序字段；`frontend/src/` 与 `crates/domain-planning/` 无 `work_item_order` 命中；设计见 `docs/data-design/ipa-detail/tables/planning_backlog.md` §2 |
| FR-05-12 | WorkItem 在 Backlog 与 Sprint 之间拖放（归入与移出） | P0 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:538`、`:541-561`；`frontend/src/lib/store.ts:970-981` |
| FR-05-13 | 拖入 Sprint 的某个状态列时，WorkItem 的 status 随之变化 | P1 | 🟡 | 列拖放只调用 `addToSprint`，不改 status（`frontend/src/components/sprint/SprintBoardView.tsx:551-559`）；列只作分组展示（`:351-362`） |
| FR-05-14 | Sprint 完成度（仅 active 显示）与容量占用（超出时变红） | P2 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:224-227`、`:281`、`:327-347` |
| FR-05-15 | 已承诺与已完成点数只有一个来源 | P2 | 🟡 | `/planning` 读 store 字段（`frontend/src/app/planning/page.tsx:224-237`）；store 只在启动与完成时写入（`frontend/src/lib/store.ts:884`、`:939`）；Sprint 看板运行时实时求和（`frontend/src/components/sprint/SprintBoardView.tsx:224-225`），两者在增删卡片后可不一致 |
| FR-05-16 | Sprint 视图按选中 Project 过滤 | P1 | ✅ | `frontend/src/app/(app)/sprint/page.tsx:84`、`:332`；`frontend/src/components/sprint/SprintBoardView.tsx:501-504` |
| FR-05-17 | Sprint 视图按 title 或 key 搜索 WorkItem | P2 | ✅ | `frontend/src/components/sprint/SprintBoardView.tsx:525-529`、`:576-582` |
| FR-05-18 | 日历月视图：7 x 6 网格，单日最多显示 3 条并标注数量 | P0 | ✅ | `frontend/src/components/calendar/MonthView.tsx:86-178`；`frontend/src/components/calendar/events.ts:96-109` |
| FR-05-19 | 日历周视图：7 列，每个事件单独一行 | P0 | ✅ | `frontend/src/components/calendar/WeekView.tsx:72-166` |
| FR-05-20 | 日历月与周切换、前后翻页、回到今天 | P0 | ✅ | `frontend/src/app/planning/page.tsx:160-196`；`frontend/src/components/calendar/CalendarHeader.tsx:8` |
| FR-05-21 | 拖动 WorkItem 或 Milestone 到其他日期，改写 due_date | P0 | ✅ | `frontend/src/app/planning/page.tsx:39-47`、`:66-75`；`frontend/src/lib/store.ts:825-828`；`frontend/src/components/calendar/MonthView.tsx:112-122`、`:152-160` |
| FR-05-22 | 拖动 Sprint 事件改写起止日期 | P2 | 🟡 | Sprint 事件可拖（`frontend/src/components/calendar/MonthView.tsx:152-160`，无 kind 过滤），但 `frontend/src/app/planning/page.tsx:66-75` 无 sprint 分支；`frontend/src/lib/store.ts:829-832` 的 `transitionSprint` 未被日历调用 |
| FR-05-23 | 日历显示时区（UTC 与用户时区） | P2 | 🟡 | 仅周视图显示（`frontend/src/components/calendar/WeekView.tsx:62-67`）；月视图无 |
| FR-05-24 | 甘特缩放 week、month、quarter，默认 week，选择写入 localStorage | P0 | ✅ | `frontend/src/components/gantt/GanttChart.tsx:66-72`、`:91`、`:108-118` |
| FR-05-25 | 甘特行：Sprint 条、Milestone 菱形、WorkItem 小条 | P0 | ✅ | `frontend/src/components/gantt/GanttChart.tsx:392-413`（Sprint 行与 WorkItem 小条，每行最多 4 条）、`:449-492`（Milestone 行）；`frontend/src/components/gantt/GanttBar.tsx:268`（菱形 `rotate(45deg)`） |
| FR-05-26 | 拖动 Sprint 条与 Milestone 条改日期，并写入 store | P1 | 🟡 | Timeline 标签已接入写回调（`frontend/src/app/(app)/projects/ProjectsClient.tsx:398-404`、`:604-606`；`frontend/src/components/gantt/GanttChart.tsx:409-411`、`:484-486`）；`/analytics` 甘特未传回调（`frontend/src/components/gantt/GanttView.tsx:91-97`） |
| FR-05-27 | 把 WorkItem 拖到 Sprint 行或 Milestone 行，改变其归属 | P1 | 🟡 | Milestone 行的 drop 把 `ms.id` 作为第二参数传给 `onWorkItemMove`（`frontend/src/components/gantt/GanttChart.tsx:462-468`），而 Timeline 的处理函数把该参数写入 `sprint_id`（`frontend/src/app/(app)/projects/ProjectsClient.tsx:404-411`），即把里程碑 id 当作 Sprint id；Sprint 行没有 drop 处理（`GanttChart.tsx:392-413`） |
| FR-05-28 | 依赖关系渲染为甘特连线 | P1 | 🟡 | 连线渲染（`frontend/src/components/gantt/GanttChart.tsx:177-205`、`:494`）；Timeline 传入项目内关系（`frontend/src/app/(app)/projects/ProjectsClient.tsx:340-350`）；`/analytics` 甘特的关系固定为空（`frontend/src/components/gantt/GanttView.tsx:76`） |
| FR-05-29 | 前置依赖冲突检测：拖动使 WorkItem 早于前置完成时拒绝写入并提示 | P1 | 🟡 | 检测函数存在（`frontend/src/components/gantt/GanttChart.tsx:212-236`），全文件无调用；Sprint 行显式传入 `onCheckConflict={undefined}`（`GanttChart.tsx:407`）；GanttBar 的冲突闪烁逻辑存在（`frontend/src/components/gantt/GanttBar.tsx:186-216`、`:260-267`） |
| FR-05-30 | 关键路径标识 | P2 | 🟡 | 只按进度阈值 `progress < 0.5` 标红（`frontend/src/components/gantt/GanttChart.tsx:127-129`），未基于依赖图计算 |
| FR-05-31 | 甘特条点击跳转到对应工作项列表 | P2 | 🟡 | 跳转发出（`frontend/src/components/gantt/GanttChart.tsx:249-260`）；目标页是否按 query 过滤 ❓（`/work-item` 页未在本文核对范围内） |
| FR-05-32 | 甘特展开为浮动全屏窗口，Esc 关闭 | P2 | ✅ | `frontend/src/components/gantt/GanttChart.tsx:96-107`、`:568` |
| FR-05-33 | 里程碑列表：名称、截止日期、进度条、关联工作项数量 | P1 | ✅ | `frontend/src/app/planning/page.tsx:110-131` |
| FR-05-34 | 里程碑逐项列出关联工作项 | P2 | 🟡 | 只显示数量（`frontend/src/app/planning/page.tsx:124`）；`docs/frontend/design/ui-detailed-design.md` §5.2 要求列出清单 |
| FR-05-35 | 里程碑创建，以及 Open 到 Achieved 或 Missed 的状态迁移 | P1 | 🟡 | 领域层有 `Milestone::achieve`、`mark_missed`（`crates/domain-planning/src/lib.rs:393-415`）；前端无创建或状态动作，store 只有 `transitionMilestone`（`frontend/src/lib/store.ts:825-828`） |
| FR-05-36 | Roadmap：按时间线聚合 Milestone 与进度的只读投影 | P2 | ⬜ | `roadmap` 在 `frontend/src/` 无命中；`docs/api-design.md:432`、`:689` 仅为设计 |
| FR-05-37 | Overview 概览：Sprints、Milestones、Scheduled 计数 | P2 | ✅ | `frontend/src/app/planning/page.tsx:133-158` |
| FR-05-38 | Agent 感知的规划辅助信息（Suitability、Parallelizable、Context Cost 等） | P2 | ⬜ | `docs/requirements.md:356`；`frontend/src/` 与 `crates/domain-planning/` 无对应字段或计算 |
| FR-05-39 | Sprint、Backlog、Milestone 的服务端持久化与 REST 接口 | P0 | ⬜ | 设计端点见 `docs/api-design.md:681-689`；`crates/star-api-rest/` 无 sprint 或 planning 路由；`domain-planning` 无调用方（仓内 `domain-planning` 只在根 `Cargo.toml` 与 `crates/domain-planning/Cargo.toml` 中声明，`domain_planning` 无引用）；store 只写 localStorage（`frontend/src/lib/store.ts:1669-1683`） |
| FR-05-40 | 数据来源标识；未授权与未接入态；不把本地预览数据当作服务端事实 | P0 | 🟡 | `/planning` 有预览横幅（`frontend/src/app/planning/page.tsx:90-97`），但文案称展示 seed 数据，而 store 的初始 `sprints` 与 `milestones` 为空（`frontend/src/lib/store.ts:429-430`）；`/projects` 的 Backlog 有未授权与未接入态（`frontend/src/app/(app)/projects/ProjectsClient.tsx:632-645`），Timeline、`/sprint`、`/planning`、`/analytics` 无门控 |
| FR-05-41 | 按角色限制写操作（sprint:create、sprint:update、sprint:start、sprint:close、backlog:reorder） | P0 | 🟡 | 领域层启动检查（`crates/domain-planning/src/lib.rs:1046-1049`）；前端与 store 无角色判断（`frontend/src/components/sprint/SprintBoardView.tsx`、`frontend/src/lib/store.ts:875-898`） |
| FR-05-42 | Sprint 状态迁移规则在数据层强制（迁移合法、终态不可再迁出） | P0 | 🟡 | 领域层迁移表（`crates/domain-planning/src/lib.rs:149-165`）与启动时终态检查（`:1063-1064`）；store 只检查 planned 到 active（`frontend/src/lib/store.ts:879`）与完成动作的 active 前置（`:902`），取消与非法迁移无校验 |
| FR-05-43 | Sprint 行与 WorkItem 数据与 Board 共享（REQ-PLAN-004） | P1 | 🟡 | 共享 WorkItem 数据（`frontend/src/lib/store.ts`）；`/analytics` 甘特的 Sprint 行由 Board 列派生（`frontend/src/components/gantt/GanttView.tsx:28-57`），其 id 为 `sp-<status>`，与 store 中的 Sprint 无关 |

## 4. 设计

### 4.1 概念模型

- **Sprint**：时间盒（`start_date`、`end_date`）加状态（`planned`、`active`、`completed`、`cancelled`），并带容量与点数。前端的成员关系由 `WorkItem.sprint_id` 表达（`frontend/src/types/ids.ts:255`）。
- **Backlog**：不是聚合，而是 `sprint_id` 为空的 WorkItem 的派生视图（`frontend/src/components/sprint/SprintBoardView.tsx:531`）。目前没有手动排序序列。
- **Milestone**：名称、截止日期 `due_date`、进度 `progress`（0 到 1）、`work_item_ids`（`frontend/src/types/ids.ts:906-914`）。
- **CalendarEvent**：由 Sprint、Milestone 与带 `due_date` 的 WorkItem 投影得到（`frontend/src/components/calendar/events.ts:9-54`）。
- **GanttRow**：Sprint 行、Milestone 行与 WorkItem 小条，由 props 传入（`frontend/src/components/gantt/GanttChart.tsx:54-63`），排期布局不持久化。
- **两套归属模型并存**：前端 store 以 `WorkItem.sprint_id` 表示归属；`domain-planning` 以 `Sprint.work_item_ids` 与独立的 `SprintBacklogItem` 表示（`crates/domain-planning/src/lib.rs:207-230`、`:309-320`）。两者未对齐，见第 6 节。

### 4.2 数据模型

| 概念 | 前端 store（`frontend/src/types/ids.ts`） | domain-planning（`crates/domain-planning/src/lib.rs`） | 数据设计（`docs/data-design/ipa-detail/tables/`） | 差异 |
|---|---|---|---|---|
| Sprint 标识与所属 | `id`、`tenant_id`、`project_id`（`:892-895`） | 同名字段（`:207-213`） | `planning.sprint` 主键、`tenant_id`、`project_id`（`planning_sprint.md` §2） | 一致 |
| 名称与目标 | `name`、`goal`（`:896-897`） | `name`、`goal`（`:214-216`） | `name` VARCHAR(200)，`goal` TEXT | 一致 |
| 起止 | `start_date`、`end_date`，ISO 字符串（`:899-900`） | `start_date`、`end_date`，`DateTime<Utc>`（`:219-221`） | `start_at`、`end_at`，TIMESTAMPTZ | 列名不同 |
| 状态 | `planned`、`active`、`completed`、`cancelled`（`:890`、`:898`） | `Planned`、`Active`、`Completed`、`Cancelled`（`:123-132`） | `PLANNING`、`ACTIVE`、`CLOSED`（`planning_sprint.md` §1 概要） | 三方枚举不一致 |
| 容量与点数 | `capacity_points`、`committed_points`、`completed_points`（`:901-903`） | 无 | 未列 | 只在 store 中存在 |
| 成员 | `WorkItem.sprint_id`（`ids.ts:255`） | `Sprint.work_item_ids`（`lib.rs:225`）与 `SprintBacklogItem`（`:309-320`） | 无明确归属表；`planning.backlog.work_item_order` 仅记录排序 | 两套归属模型 |
| Milestone | `id`、`tenant_id`、`project_id`、`name`、`due_date`、`work_item_ids`、`progress`（`ids.ts:906-914`） | `id`、`tenant_id`、`project_id`、`name`、`description`、`due_date`、`status`（Open、Achieved、Missed）、`work_item_ids`、`created_at`（`lib.rs:342-362`） | 未在本文核对范围内（❓） | store 有 `progress`，领域层无；领域层有 `status`，store 无 |
| Backlog 排序 | 无 | 无 | `planning.backlog.work_item_order UUID[]`（`planning_backlog.md` §2） | 设计有，代码无（FR-05-11） |
| 燃尽快照 | 无；`burndownSeries` 初始为空数组（`frontend/src/lib/store.ts:431`） | `BurndownPoint`（`lib.rs:492-520`） | `planning.burndown_snapshot`（`docs/specs/domain-planning-spec.md` §6） | 不在本文验收范围 |

### 4.3 接口（routes、APIs、ports）

UI 动作（store，声明在 `frontend/src/lib/store.ts:206-217`，实现在 `:825-981`）：

| 动作 | 实现位置 | 说明 |
|---|---|---|
| `transitionMilestone(id, newDueDate)` | `store.ts:825-828` | 改写 due_date |
| `transitionSprint(id, newStart, newEnd)` | `store.ts:829-832` | 改写起止日期；日历未调用 |
| `createSprint(input)` | `store.ts:836-870` | 生成本地 id，追加通知 |
| `renameSprint(id, name, goal)` | `store.ts:871-874` | |
| `startSprint(id)` | `store.ts:875-898` | 重算 `committed_points` |
| `completeSprint(id, move, newSprint?)` | `store.ts:899-954` | 未完成卡片回 Backlog 或转入新 Sprint |
| `deleteSprint(id)` | `store.ts:955-969` | 卡片回 Backlog |
| `addToSprint(sprintId, workItemId)` | `store.ts:970-975` | 只写 `sprint_id` |
| `removeFromSprint(workItemId)` | `store.ts:976-981` | 只清空 `sprint_id` |

领域端口（`crates/domain-planning/src/lib.rs`）：

| 端口 | 方法（行号） | 调用方 |
|---|---|---|
| `PlanningCommandPort` | `create_sprint`（`:664`）、`start_sprint`（`:671`）、`complete_sprint`（`:678`）、`cancel_sprint`（`:685`）、`add_to_backlog`（`:692`）、`create_milestone`（`:699`）、`achieve_milestone`（`:706`）、`append_burndown_point`（`:713`） | 无 |
| `PlanningQueryPort` | `get_sprint`（`:724`）、`list_active_sprints`（`:731`）、`get_burndown`（`:738`） | 无 |
| `PlanningRepository` | `:747-795`；仅有内存实现 `InMemoryPlanningRepository`（`:841-978`） | 无 |
| `InMemoryPlanningService` | `:797-830` | 无 |

REST（设计，未实现）：`docs/api-design.md:681-689` 定义 `GET`、`POST /v1/projects/{project_id}/sprints`，`GET`、`PATCH /v1/sprints/{sprint_id}`，`POST /v1/sprints/{sprint_id}:start`、`:close`，`GET /v1/projects/{project_id}/roadmap`。`crates/star-api-rest/` 中没有这些路径（⬜）。

MCP：`crates/star-mcp/src/handlers/planning.rs:26-31` 注册资源 `planning://{id}`，返回的是 mock 数据（注释 `Phase H mock — TODO`）。

错误码：领域层输出 `PLANNING_*`（`crates/domain-planning/src/lib.rs:555-562`）。规格中的 PL-001 至 PL-007（`docs/specs/domain-planning-spec.md` §8）未实现。

### 4.4 状态机与关键流程

Sprint 迁移：

| 迁移 | 领域层（`lib.rs:149-165`） | 前端 store | UI 入口 |
|---|---|---|---|
| planned 到 active | 允许 | 允许（`store.ts:875-884`，只检查 planned） | `SprintBoardView.tsx:302-306` |
| active 到 completed | 允许 | 允许（`store.ts:899-939`，只检查 active） | `SprintBoardView.tsx:307-311`，对话框 `:432-486` |
| planned 或 active 到 cancelled | 允许 | 无动作 | 无（FR-05-07） |
| completed、cancelled 为终态 | 不可迁出（`lib.rs:1063-1064`） | 无终态保护；删除只拒绝 active 与 completed（`store.ts:960`） | 按状态隐藏按钮（`SprintBoardView.tsx:302-321`） |

Milestone 迁移（领域层）：Open 到 Achieved（`lib.rs:393-403`）或 Open 到 Missed（`:405-415`）。前端无状态字段。

关键流程：

- **F1 拖放归属**（`SprintBoardView.tsx:541-561`）：指针移动超过 4px 才开始拖动（`:538`）。放到 Backlog 调用 `removeFromSprint`；放到 Sprint 列且目标与原 Sprint 不同则调用 `addToSprint`。store 不检查 Sprint 是否已终态，领域层 `add_to_backlog` 会拒绝终态（`lib.rs:1158-1162`）。
- **F2 完成 Sprint**（`SprintBoardView.tsx:697-699` 到 `store.ts:899-954`）：对话框选择回 Backlog 或新建 Sprint（新建默认 14 天、容量 40，`SprintBoardView.tsx:474`）；未完成卡片的 `sprint_id` 被置空或指向新 Sprint（`store.ts:930-937`）；追加通知（`store.ts:941-952`）。
- **F3 日历拖动**（`frontend/src/app/planning/page.tsx:66-75`）：Milestone 走 `transitionMilestone`，时间为 `YYYY-MM-DDT00:00:00.000Z`；WorkItem 直接 `useStore.setState` 改 `due_date`（`:39-47`）；Sprint 无分支。
- **F4 甘特拖动**（`frontend/src/app/(app)/projects/ProjectsClient.tsx:398-411`）：Sprint 与 Milestone 走 store 动作；WorkItem 到 Milestone 行的 drop 把里程碑 id 写入 `sprint_id`（缺陷，FR-05-27）。
- **F5 依赖冲突**：`checkWorkItemConflict` 定义于 `GanttChart.tsx:212-236`，未接入任何 GanttBar（FR-05-29）。

### 4.5 权限与安全

- 前端：`/planning`、`/sprint`、`SprintBoardView`、`/analytics`、`GanttChart` 均无角色或权限判断（对上述文件搜索 `has_role`、`permission`、`viewer`、`project_admin` 无命中）。`ProjectsClient` 的角色来自成员数推导（`frontend/src/app/(app)/projects/ProjectsClient.tsx:143-147`，注释称为 mock）。因此任何可打开页面的用户都能执行全部写动作。
- store：不做角色或租户校验。创建 Sprint 时 `tenant_id` 缺省为 `"tenant-default"`（`frontend/src/lib/store.ts:844`），`project_id` 缺省回落到第一个 Project 或 `"project-default"`（`:845`），可能把 Sprint 归到错误 Project。
- 领域层：`start_sprint` 要求 `project_admin` 或平台管理员（`crates/domain-planning/src/lib.rs:1046-1049`）；`create_sprint`（`:1011-1019`）与 `add_to_backlog`（`:1137-1151`）检查租户一致；`list_active_sprints` 检查租户（`:1300-1310`）。以上均未被前端调用。
- 项目范围：Sprint 看板按 `project_id` 过滤（`SprintBoardView.tsx:501-504`）。
- 数据落地：整个 store（含 sprints、milestones、workItems）以 `star-store:v1` 写入 localStorage（`frontend/src/lib/store.ts:1669-1683`），未加密，且不随服务端授权变化。
- RLS：规格要求五张 planning 表全部启用 RLS（`docs/specs/domain-planning-spec.md` §6），无迁移文件（⬜）。

### 4.6 依赖关系

- 前端库：`@dnd-kit/core` ^6.3.1 用于 Sprint 看板拖放（`frontend/package.json:18`；`SprintBoardView.tsx:22-32`）；`zustand` ^5.1.0 为 store（`frontend/package.json:48`）；甘特拖动为自定义 mousedown 实现（`frontend/src/components/gantt/GanttBar.tsx:6`）。
- 共享类型：`WorkItem`（F04，`frontend/src/types/ids.ts:241-273`）、`Board`（`GanttView` 输入）、`Relation`（甘特依赖，`GanttChart.tsx:59`）、`Identity`。
- 领域：`domain-planning` 依赖 `star-context`（`crates/domain-planning/src/lib.rs:35`），无 crate 依赖它；规格列出的上游 `domain-tenant`、`domain-project`、`domain-work-item`（`docs/specs/domain-planning-spec.md` 附录 B）在代码中未接线。
- 功能边界：F16（分析页与燃尽图）、F04（看板与 WorkItem 详情）、F01（导航与 Lane）。

### 4.7 页面设计

### 4.7.1 /planning

文件：`frontend/src/app/planning/page.tsx`（组件 `PlanningPage`，`:28`）。

布局：该路由位于 `(app)` 分组之外（`frontend/src/app/planning/` 目录只含 `page.tsx`），因此不经过 `AppShell`，`grep AppShell` 在该文件中为 0 命中。

- 顶栏：无。页内 `PageHeader` 替代（`frontend/src/app/planning/page.tsx:82-88`）。
- 侧栏：根布局的 `Sidebar`（`frontend/src/app/layout.tsx:78`）。
- 主区：根布局列直接渲染 `children`（`frontend/src/app/layout.tsx:93`），页面根容器 `max-w-7xl`（`frontend/src/app/planning/page.tsx:81`）。
- 右侧栏：无。`RightChatRail` 仅在 `AppShell` 中挂载（`frontend/src/components/AppShell.tsx:77`）。
- 底栏：无。窄屏底部导航由根布局提供（`frontend/src/app/layout.tsx:96` 注释区）。

组件树：`PlanningPage`（`frontend/src/app/planning/page.tsx:28`）→ `PageHeader`（`:82`）→ 数据来源横幅（`:91-97`）→ `Tabs`（`:99-108`）→ 标签内容：Sprints（`:219-250`）、Calendar（`:160-217`，含 `CalendarHeader` `CalendarHeader.tsx:8`、`MonthView` `MonthView.tsx:25`、`WeekView` `WeekView.tsx:24`、`CalendarLegend` `CalendarLegend.tsx:15`）、Milestones（`:110-131`）、Overview（`:133-158`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有 Sprint 或 Milestone | 卡片、日历事件、里程碑进度 | ✅ |
| 加载 | 无异步加载 | 不适用，store 同步读取 | ⬜ 无加载态 |
| 空 | Sprint 为空 | Sprints 标签无内容，无空态文案（`frontend/src/app/planning/page.tsx:219-250`） | ⬜ 无空态 |
| 错误 | 无 | 无错误分支 | ⬜ |
| 未授权 | 无会话 | 无门控 | ⬜ |
| 未接入 | 无宿主数据通道 | 横幅说明为预览数据（`:90-97`） | 🟡 文案称展示 seed，但 store 初始为空（FR-05-40） |
| 禁用 | 无 | 无禁用态 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换标签 | 无 | 显示对应标签内容（`frontend/src/app/planning/page.tsx:49`、`:99-108`） | 组件状态 | ✅ |
| 切换月或周视图 | 无 | 切换 `view`（`:50`、`:194`） | 组件状态 | ✅ |
| 前后翻页、回到今天 | 无 | 改变 `cursor` 或 `weekStart`（`:167-193`） | 组件状态 | ✅ |
| 拖动 Milestone 到日期 | 拖动事件带 id | `transitionMilestone`（`:70-71`） | store 本地 | ✅ |
| 拖动 WorkItem 到日期 | 同上 | `useStore.setState` 改 `due_date`（`:73`、`:39-47`），绕过动作 | store 本地 | 🟡 |
| 拖动 Sprint 事件 | 同上 | 无效果（`:66-75` 无分支） | 无 | 🟡 |
| 点击事件 | 事件带 `href` | 跳转（`MonthView.tsx:164-166`；`events.ts:36`、`:50`） | 路由 | ✅ 工作项与里程碑；Sprint 无 `href` |
| Sprint 卡片启动、完成、删除 | 无 | 无按钮 | 无 | ⬜ 只读，见 `/sprint` |

数据：`useStore` 读取 `sprints`、`milestones`、`workItems`（`frontend/src/app/planning/page.tsx:30-32`）。Sprint 字段：`name`、`goal`、`status`、`capacity_points`、`committed_points`、`completed_points`、`start_date`、`end_date`（`:224-243`）。Milestone 字段：`name`、`due_date`、`progress`、`work_item_ids`（`:114-125`）。无 REST 数据源。

与文档设计的差距：

- `docs/frontend/design/ui-detailed-design.md` §5.2 要求 Sprint 卡片可管理，代码仅只读展示（FR-05-01 与 `/sprint` 的分工，第 8 节裁决）。
- §5.2 要求里程碑列出关联工作项清单，代码只显示数量（FR-05-34）。
- §5.2 要求日历拖动调整 due_date，Sprint 事件无效（FR-05-22）。
- §5.2 要求日历时区显示，月视图无（FR-05-23）。
- REQ-PLAN-007 要求的 Roadmap 不存在（FR-05-36）。
- 横幅文案与 store 初始值不一致（FR-05-40）。

### 4.7.2 /sprint

文件：`frontend/src/app/(app)/sprint/page.tsx`（默认导出 `IssuesPage`，`:722`；内部 `IssuesPageInner`，`:71`）。Sprint 看板组件：`frontend/src/components/sprint/SprintBoardView.tsx`（`:491`）。

布局：`frontend/src/app/(app)/layout.tsx:43-49` 使用 `AppShell`（`frontend/src/components/AppShell.tsx:31`）。

- 顶栏：`AppHeader`（`AppShell.tsx:49`）。
- 侧栏：根布局 `Sidebar`（`frontend/src/app/layout.tsx:78`）。
- 主区：`main`，默认宽度 `max-w-[1440px]`（`AppShell.tsx:61-69`）。
- 右侧栏：页内详情侧栏 `aside`，320px（`frontend/src/app/(app)/sprint/page.tsx:347-360`）；全局 `RightChatRail`（`AppShell.tsx:77`）。
- 底栏：无。

组件树：`IssuesPage`（`frontend/src/app/(app)/sprint/page.tsx:722`）→ `Suspense`（`:725`）→ `IssuesPageInner`（`:71`）→ `PageHeader`（`:180-185`）→ 视图标签组（`:188-233`）、New issue 与 Search 按钮（`:236-253`）→ New issue 横幅（`:258-292`）→ 搜索条（`:295-312`）→ 视图区：Sprint 视图为 `SprintBoardView`（`:328-333`），List 与 Tree 视图不属本文（`:317-327`）→ 详情侧栏（`:347-360`，内含 `IssuesDetailSidebar`，`:632`）。

`SprintBoardView`（`SprintBoardView.tsx:491`）的子组件：`DraggableWorkItemCard`（`:57`）、`DroppableSprintColumn`（`:116`）、`BacklogDropZone`（`:164`）、`SprintCard`（`:193`）、`CreateSprintDialog`（`:372`，挂载于 `:688-692`）、`CompleteSprintDialog`（`:432`，挂载于 `:693-700`）、`DragOverlay`（`:703-710`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有 Sprint 与 WorkItem | Backlog 列与 Sprint 栈 | ✅ |
| 加载 | 水合阶段 | `Suspense` 回退文案「加载 Issues 主面板...」（`frontend/src/app/(app)/sprint/page.tsx:725-730`） | ✅ 仅水合，无数据加载态 |
| 空（无 Sprint） | `visibleSprints.length === 0` | 「尚無 Sprint」与创建按钮（`SprintBoardView.tsx:674-683`） | ✅ |
| 空（Backlog） | 无未归属卡片 | 「无 Backlog 卡片」（`:603-605`） | ✅ |
| 空（列表） | 无 WorkItem | 「无 work-item」（`frontend/src/app/(app)/sprint/page.tsx:400-404`） | ✅ 列表视图，不属本文 |
| 错误 | 无 | 无错误分支 | ⬜ |
| 未授权 | 无会话 | 无门控（对比 `/projects` 的 Backlog，`ProjectsClient.tsx:632-637`） | ⬜ |
| 未接入 | 无宿主通道 | 无提示，store 数据直接展示 | ⬜ |
| 禁用 | 按 Sprint 状态 | 启动仅 planned、完成仅 active、删除仅 planned 或 cancelled、重命名非 active 非 completed，均以条件渲染隐藏（`SprintBoardView.tsx:302-321`） | 🟡 隐藏而非禁用 |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换视图 | 无 | 改写 `?view=`（`frontend/src/app/(app)/sprint/page.tsx:124-131`） | URL | ✅ |
| 创建 Sprint | 名称非空（`SprintBoardView.tsx:415`） | 追加 Sprint 与通知（`store.ts:836-870`） | store 本地 | ✅ 无日期与重叠校验（FR-05-03） |
| 重命名 Sprint | 非 active、非 completed | 改 name 与 goal（`store.ts:871-874`） | store 本地 | ✅ |
| 启动 Sprint | planned | `startSprint`（`store.ts:875-898`） | store 本地 | 🟡 无角色、无单一 Active 校验 |
| 完成 Sprint | active | 对话框选择未完成卡片去向（`store.ts:899-954`） | store 本地 | ✅ |
| 删除 Sprint | planned 或 cancelled | 卡片回 Backlog（`store.ts:955-969`） | store 本地 | ✅ |
| 拖 WorkItem 到 Sprint 列 | 目标 Sprint 与原 Sprint 不同 | `addToSprint`（`SprintBoardView.tsx:557-558`） | store 本地 | 🟡 不改 status（FR-05-13），不检查 Sprint 状态 |
| 拖 WorkItem 到 Backlog | 原本属于某 Sprint | `removeFromSprint`（`:552-554`） | store 本地 | ✅ |
| 点击卡片 | 无 | 选中，打开详情侧栏（`:76`、`frontend/src/app/(app)/sprint/page.tsx:347`） | 组件状态 | ✅ |
| 详情中切换状态 | 无 | `transitionWorkItem` 并同步 `board.columns`（`frontend/src/app/(app)/sprint/page.tsx:141-167`） | store 本地 | 🟡 不经状态机校验（`frontend/src/app/(app)/sprint/page.tsx:29` 已记为缺口） |
| New issue 提交 | `?new=true` | 只关闭横幅，不写 store（`frontend/src/app/(app)/sprint/page.tsx:266-282`） | 无 | ⬜ 表单为 stub |
| 搜索 | 搜索条打开 | 过滤 `workItems`（`frontend/src/app/(app)/sprint/page.tsx:103-112`） | 组件状态 | ✅ |

数据：`workItems`、`identities`、`board`、`sprints`、`transitionWorkItem`（`frontend/src/app/(app)/sprint/page.tsx:78-82`）；`selectedProjectId`（`:84`，来自 `useNavStore`）。SprintBoardView 读取 `sprints`、`workItems`、`identities` 与 store 动作（`SprintBoardView.tsx:497-516`）。字段包括 `WorkItem.sprint_id`、`story_points`、`priority`、`key`、`title`、`status`，以及 Sprint 的 `status`、`start_date`、`end_date`、`capacity_points`。

与文档设计的差距：

- 规格 INV-PL-02、INV-PL-03、INV-PL-05 与 PL-002、PL-003（FR-05-03、FR-05-04、FR-05-41）。
- REQ-PLAN-002 时间盒（FR-05-03）。
- 列拖放不改 status（FR-05-13）。
- 完成的状态名为 `completed`，规格为 `Closed`（第 8 节裁决）。
- 没有取消动作（FR-05-07）。
- New issue 为 stub（`frontend/src/app/(app)/sprint/page.tsx:266-282`），不属本文但在同页。

### 4.7.3 /projects（?tab=timeline，?tab=backlog）

文件：`frontend/src/app/(app)/projects/page.tsx`（服务端组件，读取 cookie 与 `initialTab`，`:5-7`，渲染 `ProjectsClient`，`:20`）；客户端实现 `frontend/src/app/(app)/projects/ProjectsClient.tsx`。

布局：`frontend/src/app/(app)/layout.tsx:41` 将 `/projects` 放入宽屏前缀，`AppShell` 主区去掉居中限制（`frontend/src/components/AppShell.tsx:67-68`）。

- 顶栏：`AppHeader`（`AppShell.tsx:49`）。
- 侧栏：根布局 `Sidebar`（`frontend/src/app/layout.tsx:78`）。
- 主区：`main`，宽屏（`AppShell.tsx:67-68`）。
- 右侧栏：全局 `RightChatRail`（`AppShell.tsx:77`）。
- 底栏：无。

组件树：`ProjectsClient`（`ProjectsClient.tsx`）→ 预览横幅（`:530-536`）→ 标签栏（`:565`）→ `ProjectsFilterBar`（`ProjectsFilterBar.tsx:132-141`，Timeline 子标签见 `:199`）→ Timeline（`ProjectsClient.tsx:594-625`：`GanttChart` `:598-606`、`CalendarView` `:611-621`）或 Backlog（`:625-686`）。

状态矩阵（Timeline）：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 所选 Project 有 Sprint 或 Milestone | 甘特与日历 | ✅ |
| 空 | 无 Sprint 与 Milestone | 日期范围默认今天起 60 天（`ProjectsClient.tsx:378-383`） | ✅ 无空态文案 |
| 加载 | 无 | 无 | ⬜ |
| 错误 | 无 | 无 | ⬜ |
| 未授权 | 无 | 无门控 | ⬜ |
| 未接入 | 无宿主会话 | 横幅说明预览数据（`:530-536`） | 🟡 |
| 禁用 | 无 | 无 | ⬜ |

状态矩阵（Backlog）：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有宿主会话且有 WorkItem | 表格：Key、Title、Status、Priority、Assignee、Updated（`:646-684`） | ✅ |
| 未授权 | `groupSession.status === "invalidated"`（`:184`） | 「未授权 — Backlog 数据不可用」（`:632-637`） | ✅ |
| 未接入 | `groupApi === null`（`:185`） | 「未接入 — Backlog 数据通道不可用」（`:638-645`） | ✅ |
| 空 | 筛选后无 WorkItem | 「暂无任务」（`:650-656`） | ✅ |
| 错误 | 无 | 无 | ⬜ |
| 禁用 | 无 | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 拖动 Milestone 或 Sprint 条 | 无 | `handleMilestoneUpdate`、`handleSprintUpdate`（`ProjectsClient.tsx:398-404`） | store 本地 | ✅ |
| 拖动 WorkItem 到 Milestone 行 | 无 | `handleWorkItemMove` 把里程碑 id 写入 `sprint_id`（`:404-411`） | store 本地 | 🟡 数据错误（FR-05-27） |
| 日历拖动 | 无 | `handleCalendarEventMove`（`:415-`） | store 本地 | ✅ 里程碑与 WorkItem；Sprint 无效 |
| 缩放与展开 | 无 | `GanttChart` 内部（`GanttChart.tsx:265-318`） | localStorage `star.gantt.zoom` | ✅ |
| 切换日历月或周 | 无 | `setCalendarView`（`ProjectsClient.tsx:246`） | 组件状态 | ✅ |
| 切换 Backlog 筛选 | 无 | 筛选写入 URL（`:271-285`） | URL | ✅ |
| Backlog 排序 | 无 | 自动排序（`sortBacklogItems`，`ProjectsFilterBar.tsx:36-47`） | 无 | ✅ 无手动排序（FR-05-11） |

数据：`workItems`、`sprints`、`milestones`、`relations`、`identities`、`worktrees`（`ProjectsClient.tsx:154-163`）；按 `selectedProjectId` 过滤（`:307-318`）；依赖关系过滤（`:340-350`）；`groupApi` 与 `groupSession`（`:183-185`）。

与文档设计的差距：

- Backlog 门控使用 worktree group 会话信号（`ProjectsClient.tsx:183-185`），而非 WorkItem 数据通道。在无宿主会话时，即使 store 中有本地 WorkItem，Backlog 也恒为未接入态（`:638-645`），与 REQ-PLAN-001 的待办池不一致。
- Timeline 没有未授权与未接入门控（FR-05-40）。
- 甘特拖动到里程碑行的数据错误（FR-05-27）。
- 依赖冲突检测未接入（FR-05-29）。
- `ui-detailed-design.md` §5.1 要求甘特展示 Sprint 条、Milestone 菱形、WorkItem 依赖，Timeline 已具备，但依赖仅在有关系数据时出现。

### 4.7.4 /analytics（甘特图标签）

文件：`frontend/src/app/(app)/analytics/page.tsx`（组件 `AnalyticsPage`，`:54`）。甘特标签定义于 `ANALYTICS_TABS`（`:38-43`），内容于 `:214-222`。

布局：`frontend/src/app/(app)/layout.tsx:35` 将 `/analytics` 放入全高前缀，`AppShell` 使用 `fullBleed`（`frontend/src/components/AppShell.tsx:65-66`）。

- 顶栏：`AppHeader`（`AppShell.tsx:49`）。
- 侧栏：根布局 `Sidebar`（`frontend/src/app/layout.tsx:78`）。
- 主区：`main`，`overflow-y-hidden`（`AppShell.tsx:65-66`）。
- 右侧栏：全局 `RightChatRail`（`AppShell.tsx:77`）。
- 底栏：无。

组件树：`AnalyticsPage`（`frontend/src/app/(app)/analytics/page.tsx:54`）→ 预览横幅（`:82-88`）→ 标签栏（`:132-140`）→ 甘特图标签（`:214-222`）→ `ChartFrame`（`frontend/src/components/charts/shared/ChartFrame.tsx`，导入于 `:19`）→ `GanttView`（`frontend/src/components/gantt/GanttView.tsx:28`）→ `GanttChart`（`GanttView.tsx:91`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | Board 有列 | Sprint 行由每个 Board 列派生，名称为列名，key 为 `SP-n`（`GanttView.tsx:39-56`）；Milestone 行由 p0 与 p1 卡片派生（`:60-74`） | 🟡 派生数据，不是 store 的 Sprint |
| 加载 | 懒加载 | 「Loading Gantt...」（`frontend/src/app/(app)/analytics/page.tsx:218`） | ✅ |
| 空 | 无 Board 列或无卡片 | 日期范围回退为 `2026-11-01` 至 `2026-12-15`（`GanttView.tsx:85`） | 🟡 固定回退值 |
| 错误 | 无 | 无 | ⬜ |
| 未授权与未接入 | 无 | 预览横幅（`frontend/src/app/(app)/analytics/page.tsx:82-88`） | 🟡 |
| 禁用 | 无 | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 缩放、展开 | 无 | 同 `GanttChart` | localStorage | ✅ |
| 点击 Sprint 行 | 无 | 跳转 `/work-item?sprint=sp-<status>`（`GanttChart.tsx:249-254`，`sp-` 为派生 id） | 路由 | 🟡 目标为派生 id |
| 拖动 Sprint 或 Milestone 条 | 无 | 光标变化（`GanttBar.tsx:260`），无回调（`GanttView.tsx:91-97`） | 无 | ⬜ 不持久化 |
| 依赖连线 | 无 | 关系固定为空（`GanttView.tsx:76`） | 无 | ⬜ |

数据：`board`、`workItems`、`identities`（`frontend/src/app/(app)/analytics/page.tsx:58-62`）；`GanttView` 由 Board 列派生 Sprint 行（`GanttView.tsx:32-57`），Milestone 行由 p0 与 p1 卡片派生（`:60-74`），与 store 的 `sprints`、`milestones` 无关。

与文档设计的差距：

- `ui-detailed-design.md` §5.1 要求甘特展示真实 Sprint 条与 Milestone 菱形（FR-05-25 在 Timeline 满足，在此标签为派生）。
- REQ-PLAN-004 要求甘特与 Board 共享数据，此处通过派生满足但与 store 的 Sprint 不一致（FR-05-43）。
- 拖动与依赖在此标签不可用（FR-05-26、FR-05-28）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 规划中心页 | `frontend/src/app/planning/page.tsx` | 🟡 | 四个标签；Sprint 与里程碑只读；日历可拖动（`:99-217`） |
| Sprint 页 | `frontend/src/app/(app)/sprint/page.tsx` | 🟡 | 视图切换与 Sprint 看板；New issue 为 stub（`:266-282`） |
| Sprint 看板 | `frontend/src/components/sprint/SprintBoardView.tsx` | 🟡 | 生命周期、拖放、对话框齐全；列拖放不改 status（`:551-559`）；无测试文件 |
| Store 中的 Sprint、Milestone 动作 | `frontend/src/lib/store.ts:825-981` | 🟡 | 动作齐全；只有部分状态检查；无角色检查；无取消 |
| 日历事件投影 | `frontend/src/components/calendar/events.ts:9-125` | ✅ | 投影、按日分组、月与周网格 |
| 月视图 | `frontend/src/components/calendar/MonthView.tsx:25-186` | ✅ | 7 x 6 网格、拖放回调 |
| 周视图 | `frontend/src/components/calendar/WeekView.tsx:24-169` | ✅ | 7 列、时区标注 |
| 日历容器（Projects 与 Kanban 共用） | `frontend/src/components/calendar/CalendarView.tsx:42-126` | ✅ | 容器与受控视图 |
| 甘特主组件 | `frontend/src/components/gantt/GanttChart.tsx:83-745` | 🟡 | 行、缩放、连线、浮动窗口；冲突检测未接入；里程碑行 drop 映射错误 |
| 甘特条 | `frontend/src/components/gantt/GanttBar.tsx` | 🟡 | 自定义拖动、菱形、冲突闪烁；冲突路径未被调用 |
| 甘特派生视图（/analytics） | `frontend/src/components/gantt/GanttView.tsx:28-99` | 🟡 | 由 Board 与 p0、p1 卡片派生；无回调；无关系 |
| 甘特 action 存根 | `frontend/src/components/gantt/ganttActions.ts:24-99` | 🟡 | 存根，经 `index.ts` 导出，UI 未调用 |
| 甘特日期工具 | `frontend/src/lib/gantt/dateUtils.ts:18-51` | ✅ | UTC 日期运算 |
| Projects Timeline 与 Backlog | `frontend/src/app/(app)/projects/ProjectsClient.tsx:594-686` | 🟡 | Timeline 写回调；Backlog 门控；里程碑 drop 映射错误 |
| Backlog 排序 | `frontend/src/app/(app)/projects/ProjectsFilterBar.tsx:36-47` | ✅ | 状态与优先级排序纯函数 |
| 分析页甘特标签 | `frontend/src/app/(app)/analytics/page.tsx:214-222` | 🟡 | 派生数据，只读 |
| 领域规划 crate | `crates/domain-planning/src/lib.rs`（1735 行） | 🟡 | 状态机、Milestone、端口、内存实现与 14 个单元测试；无调用方、无 PG 适配 |
| REST 路由 | `crates/star-api-rest/` | ⬜ | 无 sprint 或 planning 路由 |
| MCP 资源 | `crates/star-mcp/src/handlers/planning.rs:1-50` | 🟡 | 返回 mock，注释 `Phase H mock` |
| 持久化 | `frontend/src/lib/store.ts:1669-1683` | 🟡 | 仅浏览器 localStorage，键 `star-store:v1` |
| 数据库迁移 | `migrations/`、`crates/star-pg-adapter/` | ⬜ | 无 planning 相关命中 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 无服务端持久化与 REST（FR-05-39） | 规划数据不共享、不审计，刷新后只在本浏览器可见 | 在 `star-api-rest` 挂载 `docs/api-design.md` §3.8 的端点，接入 `PlanningCommandPort`；按 `docs/data-design/ipa-detail/tables/planning_*.md` 建表；store 改为调用 REST（`ui-detailed-design.md` §7 已标注该缺口） |
| Sprint 状态名与数据设计、规格不一致（`Planned` 对 `PLANNING`，`Completed` 对 `CLOSED`） | 接入数据库时状态语义错位 | 以代码为准统一枚举，并更新数据设计与规格；在 spec 中记录裁决 |
| 领域规则未接线（INV-PL-02、INV-PL-03、INV-PL-05，1-4 周时长，FR-05-03、FR-05-04、FR-05-41） | 前端可创建重叠的 Sprint、同时多个 Active，且无角色限制 | store 动作前置调用领域校验，或在 REST 层强制；UI 增加权限门控 |
| 甘特把 WorkItem 拖到里程碑行时写入里程碑 id 到 `sprint_id`（FR-05-27，`GanttChart.tsx:462-468`，`ProjectsClient.tsx:404-411`） | WorkItem 从 Backlog 消失且不属于任何 Sprint | 删除该映射，或给里程碑归属设独立字段；Sprint 行加 drop 处理，并限定可投放目标 |
| 依赖冲突检测未接入（FR-05-29） | 违反依赖的拖动可以写入 | 把 `checkWorkItemConflict` 传给 WorkItem 类型的 GanttBar，并补测试 |
| Sprint 拖动在日历与甘特中无效（FR-05-22） | 用户误以为已保存 | 实现 Sprint 分支，或在 Sprint 事件上取消拖动手柄 |
| 列拖放不改 status（FR-05-13） | 看板列与状态不一致 | 拖入列时按列 status 更新 WorkItem，或让列只读 |
| 数据来源态不统一（FR-05-40） | `/planning` 横幅文案与 store 初始值不一致；`/sprint` 与 `/planning` 无未接入态 | 抽取统一的数据来源组件；修正横幅文案 |
| Backlog 门控信号与数据源不对应（第 4.7.3 节） | 无宿主会话时 Backlog 恒为未接入，即使本地有 WorkItem | 门控改为 WorkItem 数据通道的可用性 |
| Backlog 无手动排序（FR-05-11） | 无法表达优先级之外的排序 | 增加 `work_item_order` 字段并持久化 |
| 里程碑无创建与达成动作（FR-05-35）；关联清单缺失（FR-05-34）；Roadmap 缺失（FR-05-36） | REQ-PLAN-007 不满足 | 接入 `create_milestone`、`achieve_milestone`；补清单；按 Milestone 时间线渲染只读 Roadmap |
| 分析页甘特使用派生 Sprint（FR-05-43） | 以 Board 列名显示虚拟冲刺，与 store 中的真实 Sprint 不一致 | 改用 store 的 `sprints` 与 `milestones`，或只读展示真实投影 |
| 已承诺与已完成点数两个来源（FR-05-15） | 同一 Sprint 数字不一致 | 以卡片求和为准，并在卡片变化时同步写入 |
| 取消 Sprint 缺动作（FR-05-07） | 无法结束计划中的冲刺 | 增加 `cancelSprint`，接入 `cancel_sprint` |
| 甘特关系与关键路径（FR-05-28、FR-05-30） | 关键路径是进度启发式，不是依赖计算 | 基于依赖图计算关键路径 |
| Agent 规划辅助缺失（FR-05-38） | REQ-PLAN-006 不满足 | 规划辅助另立需求后实现 |
| 测试缺口（第 7 节） | 规划动作的回归无保障 | 为 store 动作、SprintBoardView 与甘特里程碑映射补测试 |

## 7. 验收与测试

已存在的测试（仅记录存在性，本文未运行）：

| 测试 | 位置 | 覆盖 |
|---|---|---|
| Sprint 页视图 | `frontend/src/app/(app)/sprint/page.test.tsx:100-230` | 默认 Sprint 视图、三个视图标签、列表、树、搜索、详情侧栏、New issue 横幅；不覆盖看板动作 |
| 月视图 | `frontend/src/components/calendar/MonthView.test.tsx:27-80` | 7 x 6 网格、跨月灰显、拖放回调、事件徽标 |
| 周视图 | `frontend/src/components/calendar/WeekView.test.tsx:23-70` | 7 天、时区横幅、拖放回调、事件归日 |
| 甘特主组件 | `frontend/src/components/gantt/GanttChart.test.tsx:147-300` | UTC 日期运算、Sprint 与 Milestone 行、关键路径、缩放列宽、Milestone 与 Sprint 拖动回调、Milestone 点击跳转 |
| 甘特条 | `frontend/src/components/gantt/GanttBar.test.tsx:17-140` | 颜色、关键路径覆盖、拖动实时更新、零位移不回调、无 onDragEnd 时点击 |
| Projects 页 | `frontend/src/app/(app)/projects/page.test.tsx:75-250` | Timeline 渲染甘特与日历（`:117-122`）、Backlog 行（`:124-129`）、无宿主会话的 Backlog 未接入态（`:239-`） |
| Store | `frontend/src/lib/store.test.ts:160-189` | `transitionMilestone`、`transitionSprint` |
| 领域层 | `crates/domain-planning/src/lib.rs:1387-1708` | 14 个 `#[tokio::test]`：创建、状态机、启动权限、取消、终态、加入 Backlog、重叠、跨租户、里程碑达成与错过、燃尽点、活动 Sprint 过滤 |

已核实为无测试（⬜）：

- `/planning` 页面无测试文件（`frontend/src/app/planning/` 下仅 `page.tsx`）。
- `SprintBoardView` 无组件测试（`frontend/src/components/sprint/` 下仅源文件）。
- store 的 `createSprint`、`startSprint`、`completeSprint`、`deleteSprint`、`addToSprint`、`removeFromSprint`、`renameSprint` 无测试（`store.test.ts` 仅覆盖 `transitionMilestone` 与 `transitionSprint`）。
- 甘特 WorkItem 拖放与里程碑行的映射无测试；依赖冲突检测无测试。
- 规划视图的 e2e 无专门用例。`frontend/e2e/cross-domain-5b.spec.ts:39-57` 期望 Backlog 中出现 `backlog-item`，与无宿主会话时的未接入态是否相容 ❓ 未核实。

本文未验证：`crates/domain-planning` 的 14 个测试是否通过；所有运行时行为（拖放、持久化、水合）；视觉与无障碍。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-planning-spec.md`（种子） | 职责边界（§1）、实体（§2）、INV-PL-01 至 06（§3）、端口（§4）、事件（§5）、RLS 与索引（§6）、角色（§7）、错误码（§8）、验收场景（§10）、协作接触面（§15） | 状态名 `Planning/Active/Closed`（§3、§4）与代码 `Planned/Active/Completed/Cancelled`（`lib.rs:123-132`）不同；INV 编号与代码注释不同（`lib.rs:21-25`）；NATS 事件未实现；PL-00x 错误码未实现（代码为 `PLANNING_*`，`lib.rs:555-562`） | 当前状态以代码为准；规格语义（INV-PL-02、03、05，PL-003）作为目标，在 FR 中标 🟡 或 ⬜；状态命名对齐列入第 6 节 |
| `docs/frontend/design/ui-detailed-design.md`（种子） | §5.1 甘特功能清单；§5.2 `/planning` 标签与日历规格；§7 已知缺口 | §5.2 把可交互的 Sprint 卡放在 `/planning`；代码的可交互 Sprint 看板在 `/sprint`，代码注释记录的 2026-09-05 决定（`frontend/src/app/(app)/sprint/page.tsx:9-12`、`:48`、`:87`）更新。§5.1 把甘特放在 `/analytics`；代码同时在 `/projects` Timeline 提供（`ProjectsClient.tsx:598`），导航 "Timeline & Gantt" 指向 `/projects?tab=timeline`（`frontend/src/lib/nav/registry.ts:278-287`） | Sprint 交互以 `/sprint` 为准，`/planning` 保留只读摘要；可写甘特归 `/projects` Timeline（唯一接入写回调的入口，`ProjectsClient.tsx:604-606`），`/analytics` 甘特保留只读入口 |
| `docs/frontend/design/dynamic-interaction-design.md` §4（`:86-110`）、§5（`:111-130`） | 甘特与日历的验收条目；拖动 due_date 与 Sprint 起止；store 动作 `transitionMilestone`、`transitionSprint` | 设计写甘特用 HTML5 draggable 拖放；实现中 GanttBar 用 mousedown 自定义拖动（`GanttBar.tsx:6`），WorkItem 小条用 HTML5（`GanttChart.tsx:419-422`） | 以代码为准（混合方式）；设计中的两个 store 动作已存在（`store.ts:825-832`） |
| `docs/requirements.md` §9，REQ-PLAN-001 至 007（`:348-357`） | 需求 ID、优先级与描述（第 3 节） | REQ-PLAN-007 声明 `crates/domain-planning/src/lib.rs:335-346` 已实现 Milestone，且 `docs/api-design.md:429` 的 REST 已暴露；代码中 Milestone 位于 `lib.rs:342-362`，REST 路由不存在 | 实体按 🟡（存在，无 REST）记录；行号以 637ed19d 为准 |
| `docs/basic-design.md` §4.9.4（`:1932-1950`）、契约表（`:632-633`） | Backlog、Sprint、Gantt、Burndown 的关系；甘特是 Board 的排期变体 | `/analytics` 甘特由 Board 列派生（`GanttView.tsx:28-57`），`/projects` 甘特使用 store 的 `sprints`（`ProjectsClient.tsx:311-313`） | store 的 `sprints` 为 Sprint 行的权威来源（写入路径所在）；Board 派生只作只读展示，记入 FR-05-43 |
| `docs/api-design.md` §3.8（`:428-432`）与端点表（`:681-689`） | REST 路径与方法 | 无实现 | ⬜ |
| `docs/data-design/ipa-detail/tables/planning_sprint.md`、`planning_backlog.md`、`planning_sprint_state.md`（§1、§2） | 表结构、RLS 要求、`work_item_order` | 状态为 `PLANNING/ACTIVE/CLOSED`；列名 `start_at`、`end_at` 与代码不同；仓内无迁移 | 数据设计作为 ⬜ 的目标结构；差异列入第 4.2 节与第 6 节 |
| `docs/features/F16-analytics.md`（边界） | 分析页与燃尽图归属；其状态摘要确认 `/analytics` 数据来自 store 派生与字面量 | F16 的代码基线为 HEAD 1643559f，本文以 637ed19d 为准 | 与 F16 冲突处以 637ed19d 的代码为准 |
| `docs/features/F04-task-board.md`（边界） | 看板与 WorkItem 的归属 | 无直接冲突 | 作为范围外依据 |
| `docs/specs/domain-board-spec.md:17`（grep 读取） | Board 与 Sprint、Gantt 共享数据模型 | 与 `/analytics` 派生方式一致，与 store 的 Sprint 不一致 | 同 `docs/basic-design.md` 的裁决 |
| `frontend/src/lib/seed.ts:429-441`（读取） | 种子 Sprint 与 Milestone 数据 | store 初始 `sprints`、`milestones` 为空（`store.ts:429-430`）；仓内 `@/lib/seed` 仅被 `frontend/src/lib/chat/dmStore.ts` 与 `frontend/src/lib/search/globalSearch.ts` 引用，未发现写入 store 的路径 | 视为示例数据，不是 Sprint 事实；横幅文案需修正（FR-05-40） |
| `docs/design/charts/c01-burndown.md` 与 `crates/domain-report/src/domain/c01_burndown.rs`（grep 命中） | 燃尽图设计与实现 | 属 F16 范围 | 本文不采用 |
| `docs/kanban-vmodel-jp/SPRINT-VIEW-P1..P3` 报告与 `docs/briefs/kanban-sprint-view-001.md`（grep 命中） | 历史阶段记录 | 历史记录，与当前代码有差异 | 不作为事实来源；当前事实以代码为准 |
| `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md`（grep 命中） | Lane 工作区任务 | 与规划视图无直接需求关系 | 未采用 |
| `frontend/e2e/cross-domain-5b.spec.ts:39-57`（读取） | `gantt-bar`、`backlog-item` 测试标识 | 与 Backlog 无宿主会话的未接入态是否相容未核实 | ❓，列入第 7 节 |
| 代码直接读取：`frontend/src/app/planning/`、`frontend/src/app/(app)/sprint/`、`frontend/src/app/(app)/projects/`、`frontend/src/app/(app)/analytics/`、`frontend/src/components/{sprint,calendar,gantt}/`、`frontend/src/lib/store.ts、frontend/src/lib/gantt/dateUtils.ts、frontend/src/lib/nav/registry.ts`、`frontend/src/types/ids.ts`、`crates/domain-planning/src/lib.rs`、`crates/star-mcp/src/handlers/planning.rs`、`crates/star-api-rest/`（grep 无命中） | 全部 ✅、🟡、⬜ 的证据 | 无 | 代码为当前状态的权威 |
