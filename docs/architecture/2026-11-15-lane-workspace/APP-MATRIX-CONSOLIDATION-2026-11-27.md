# APP MATRIX 入口精简与后续收敛方案

> 2026-11-27。本文区分本次矩阵入口精简与后续产品能力建设；入口存在、局部页面可访问或本地数据可展示，均不等于生产闭环已验收。

## 本次范围

APP MATRIX 的“全部模块”由原注册表中的 45 个入口收敛为 11 个职责不同的入口，并以六组展示；组内入口可直接打开。设置仍包含 Skills、Hooks、MCP、Plugins 等现有选项卡；Project → Lane → Worktree → Branch 仍由项目导航承载。矩阵的搜索保留对部分已有子视图名称的查找。

本次收敛矩阵目录和其分组，`ALL_MODULES` 和旧路由保留；随后已补齐导航存储 v10 升级兼容迁移（保留现有 `sidebarItemIds`/`pinnedViewIds`/`headerTabIds` 与 `shortcutButtons` 顺序及有效项）、快捷入口三语言 `navModules` 文案、共享宿主 generation 失效、BI 宿主会话接线与 `/workflow` 只读 Schedule 规则读取。下文仍标为“目标”的后端 owner 合并或执行闭环尚未完成，不能视为数据已迁移或生产后端已接通；已被旧 v9 迁移清理的历史本地状态亦无法凭空还原。新增入口仍须按当前 Project/Lane/Worktree 授权范围工作；未接入时显示真实状态，不能以 seed 或示例数据冒充。

高级设置中的 Plugins 负责扩展配置，不能替代 Lane 级 Plugins App；后者仍需在 Lane 的授权上下文内单独接通和验收。

## 保留的 11 个入口

| 入口 | 独特价值与边界 | 后续完成标准 |
|---|---|---|
| 项目 `projects` | 管理 Project 及其 Lane、Repository 关联；现有项目页承载 Timeline、Backlog 子视图。Worktree 的管理入口仍在项目树。 | 使用 Project owner 的当前成员授权和关联事实；无远端 Branch 时仍可管理 Lane；切换或撤权后不显示旧范围数据。 |
| 看板 `kanban` | 管理任务与 Sprint 的计划、状态和可关闭任务卡窗口；不是 Project 管理或画布。现有页面内嵌 Sprint 视图。 | Backlog、Sprint 和看板共享 WorkItem 的任务 ID、revision 和授权；缺陷保留独立 Defect ID 与生命周期，通过版本化 `work_item_id` / `work_item_revision` 关联，分别返回 owner 回执。冲突、部分失败和刷新可验证；未建立链接时明确显示 `unlinked`。 |
| 画布 `canvas` | 为 Lane/Worktree 提供可独立访问的画布及资源关系；不替代任务 owner。 | 画布、任务及 Agent 引用同一授权上下文；在线冲突保留双方草稿，支持断线恢复和授权推送。 |
| 文件协作 `nema` | 面向文件及其 `.nema` 协作记录；与空间画布职责不同。当前页面仍标明实时协作未接入。 | 接通获授权文件及任务绑定、owner revision、冲突保护和恢复；未连接时只显示真实本地/未接入状态。 |
| 工作流 `workflow` | 定义流程、状态、转换和守卫；触发计划属于流程的关联能力而非第二套任务事实。当前已接入经宿主授权的只读 Schedule 规则列表视图，并显式标注执行已禁用；流程定义视图仍为本地 store，不证明编排或触发可执行。 | 版本化模板/策略，接入 Lane 授权；Schedule 固定 run-as，每次触发、重试和恢复复验授权与预算，并须另有调度与基础设施执行闭环证据。 |
| 分析 `analytics` | 提供当前授权范围的 BI、Benchmark 和报告；不充当运维或审计事实 owner。当前部分指标显示演示数据标识。 | 指标来自可追溯的 owner 投影，支持权限过滤、缺失/延迟状态及授权下钻；Benchmark 单独留证。 |
| 团队 `team` | 管理成员、Worker/Router 小队及 Runtime/Daemon 的组织和状态；不承担 Agent 任务会话执行权威。当前部分数据来自本地 store，页面内仍有与 Agent 中心重复的会话视图。 | 成员、权限、运行时状态和小队配置接入各自 owner；会话操作收敛到 Agent 中心并可深链；未知或失权不显示为在线。 |
| Agent `agents` | 查看获授权的 Agent 会话、受控执行和结果；团队组织与成员管理留在 Team。 | 贯通 Run/Worktree/Task 绑定、profile、预算、原生 Hook、sandbox、取消/恢复、独立验证和结果回写。 |
| 收件箱 `inbox` | 汇总当前用户有权看到的通知、待处理事项与回复；消息/通知事实仍由相应 owner 管理。 | 统一通知与反馈事实、权限与未读状态；持久回执、撤权、断线补缺及跨设备一致性可验证。 |
| 设置 `settings` | 管理个人、组织、权限和扩展配置；Skills、Hooks、MCP、Plugins 沿用高级设置入口。 | 关键 Hook typed 编辑并由 Rust 核心 fail closed 执行；插件 capability、隔离和配置持久化分别验收。 |
| 代码托管 `scm` | 管理仓库连接、变更请求与代码评审关联；Project→Repository 关联事实由 Project owner 持有。当前页面仍使用本地 store。 | 版本化连接、当前授权和真实持久事实；现有变更请求接口使用进程内存服务，不能作为持久化证明。解绑遵循跨 owner 迁移与回执，不能把本地 PR 状态当作服务端结果。 |

## 从矩阵移出的 34 个入口

| 原入口 ID | 本次处理及后续方向 |
|---|---|
| `issues` | SprintBoardView 已在看板入口内使用；Sprint 的其他历史路由保留，任务事实收敛仍待验收。 |
| `timeline`, `backlog` | 作为现有 Project 页子视图查找，不再单列为独立模块。 |
| `worktree` | 从 Project → Lane → Worktree 树进入；不增加第二个矩阵管理入口。 |
| `advanced-settings`, `api-keys`, `cli-profiles`, `developer-console`, `webhooks`, `identity`, `permission`, `tenant` | 设置中已有对应入口或面板；保留原路由及配置，后续统一权限和持久化。 |
| `integration` | 设置已有 MCP/扩展入口；原集成页面的数据与设置尚未证明共用 owner，后续再收敛。 |
| `feedback`, `notification` | 目标收敛到收件箱；旧页面/查询参数不等于反馈或订阅已迁移。 |
| `agent-relationships`, `collaboration`, `relation` | 目标由画布及授权资源关系承载；实时数据、关系图和冲突协议尚待接入。 |
| `agent-windows`, `context`, `local-runtime`, `remote`, `sandbox` | 分别按任务内 Agent 会话、上下文、Team Runtime/Daemon、受控远程能力及 sandbox 状态设计；当前不把这些入口合并的目标写成已实现。 |
| `development`, `validation` | 两项当前指向相同的固定画布地址；从矩阵移除。验证应成为任务闭环中的独立验证能力。 |
| `planning`, `refactor` | 目标收敛到项目计划和看板视图；当前预览/本地数据不能视作正式任务事实。 |
| `automation` | 目标作为工作流的触发与 Schedule 能力，按 run-as、owner 和资源预算验收。 |
| `search` | 当前页面的输入未接通真实查询；待授权检索、索引和结果跳转完成后，再评估全局入口。 |
| `audit`, `admin`, `ops` | 保留旧地址；目标按授权将审计与管理能力接入真实运维/设置视图，不把演示运维数据当作生产事实。 |
| `prototype` | 保留旧地址；引用上下文、生成类型、预览与导出完成并获授权后再决定其产品入口。 |
| `review` | 当前列表使用示例数据；目标接入真实任务/SCM ReviewRecord 后再评估独立视图。 |

## 实施顺序与验收

1. **入口和兼容性**：矩阵列表与分组只包含上述 11 项；搜索、分类、固定/取消固定和三语言文案一致；旧固定 ID、用户自定义按钮及旧深链不丢失。
2. **权威事实**：先收敛 Project/Repository 和任务 owner，完成 ID、revision、权限、幂等、错误与恢复契约，再接入各视图。任务与缺陷的 owner 边界遵循 [ADR-0029](../../adr/0029-defect-workitem-owner-boundary.md)：WorkItem 持有任务事实，Defect 持有缺陷生命周期；跨 owner 关联与回执仍待实现和验收。
3. **执行与协作**：完成 Agent 的真实执行闭环，以及 Canvas/NEMA 的事务事实、双草稿冲突、授权推送和恢复。不要用沙箱或虚拟机就绪代替独立执行安全门。
4. **流程、分析与管理**：接入版本化 Workflow/Schedule、BI/Benchmark、通知和运维投影；分别验证真实授权、数据库、网络、取消/恢复和性能。
5. **重新引入条件**：被移出的入口只有在证明独特用户价值、不能由现有模块清楚承载、已接通授权事实且有对应验收证据时，才重新成为独立矩阵模块。

实现状态以代码、测试及对应 WBS 的最新证据为准。本方案不宣称已完成目标环境、实时协作或生产发行验收。

## 接续核验（2026-11-28）

| 范围 | 当前证据 | 待实施及验收 |
|---|---|---|
| 导航偏好升级 | 已更新 `navStore.ts`（`version: 10`）与 `navStore.test.ts`：升级时按 `MODULE_MAP` 保留有效 `sidebarItemIds`、`pinnedViewIds`、`headerTabIds`、原顺序与 `shortcutButtons`，不再因命中 `NAV_GROUPS` 或 `projects` 等有效项而清空或覆盖顶栏；`navStore.test.ts` 19/19 通过（覆盖 `<v9`、`v9`、当前版本、全无效项兜底及重复加载）。 | 已落库并通过本机单测；已被旧版迁移删除的历史浏览器存储无法逆向找回，真实浏览器端到端升级流程仍需按目标环境复验。 |
| 快捷入口 Hook 顺序 | 已有实现已将 `useModuleTranslation` 置于稳定子组件 `ShortcutModule` 顶层；新增 `SidebarShortcuts.test.tsx` 覆盖点击展开/收起、悬停与 `Escape` 关闭及 `console.error`/`warn` 零 Hook 顺序警告断言（与 `Sidebar.test.tsx` 一并全绿）。 | 组件测试已通过；真实桌面/触屏真机交互验收另计。 |
| 快捷入口文案 | 已为 `zh-CN.ts` / `en.ts` / `ja.ts` 补齐 `ALL_MODULES` 缺失的 11 个 `navModules` 三语言条目（含 `team`、`agent-relationships`、`admin`、`nema`、`ops`、`sandbox`、`prototype`、`canvas`、`review`、`notification`、`collaboration`）；`dictionaryConsistency.test.ts` 与 `SidebarShortcuts.test.tsx` 全绿且零缺失 i18n 警告。 | 已完成并通过字典一致性与组件测试。 |
| 共享会话代际 | `groupProjection.tsx`、`runDirectorySession.tsx` 与 `providers.tsx` 已合入 `dev` 并通过回归。 | 真实宿主注入与线上长连接重连/超时仍需在目标环境单独验收。 |
| 宿主会话跨客户端失效 | `Providers` 已持有组件实例内有界 generation 失效状态并双向联动 `RunDirectoryProvider` 与 `WorktreeGroupApiProvider`；`RunDirectoryProvider` 改为按 `generation` 锁定失效状态（更换回调引用不恢复）、切换代际或 401 时清理 `useStore` 目录缓存、`403` 保持局部错误；`providers.test.tsx`（5/5）与 `runDirectorySession.test.tsx`（10/10）全绿。 | 本机 mock fetch/React 集成闭环已完成；真实宿主 `RootLayout` 注入与多页面重挂载/浏览器刷新语义仍依赖宿主实装状态。 |
| 旧目录回调与缓存 | `RunDirectoryProvider` 使用 `activeGenerationRef` 与 per-client `guard.retired` 门禁：退役代际的迟到 401 回调直接短路，不会清空新代际的 `useStore` 目录或焦点（`runDirectorySession.test.tsx` 回归通过）。 | 已完成并发/迟到 401 单测回归；真实宿主快速切换账户场景待 E2E 验证。 |
| 宿主服务地址 | `Providers` 现仅在 `baseUrl` 为同源相对路径或命中 `trustedOrigins` 精确 origin 时向 Group 透传，避免向未授权跨域地址发送凭证；两者各自 URL 校验及重定向策略对齐留待统一宿主配置实装时处理。 | 需覆盖同源、可信/不可信跨域和重定向的端到端测试。 |
| BI 会话来源 | `serverAnalytics.ts` 的 `useBiAnalyticsScope()` 与 `BiAnalyticsApiClient` 已优先接入 `Providers` 下共享的 `WorktreeGroupApiClient` 与 `useRunDirectory().focus`（未提供宿主会话时保留本地 `getSession()` 回退，一旦接入宿主并在 401/失权时立即阻断）；`providers.test.tsx` 与 `serverAnalytics.test.ts` 通过。 | 真实宿主 + 服务端 BI 端到端授权查询仍在目标环境验收。 |
| 任务与缺陷 | ADR-0029 已裁决两个 owner；链接列与跨 owner 回执尚未证明完成。 | 以 WorkItem ID/revision 建立版本化链接，缺陷保留自己的 ID、状态和回执；验证失权、冲突、部分失败及重启恢复。 |
| 收件箱 | `9bf23764` 之后，通知后端已同步闭合下列两项存储缺陷。 | 宿主账户切换下的端到端与目标环境持久验收待运行。 |
| 广播通知未读状态 | `crates/star-api-rest/src/routes/notifications.rs` 已为租户广播（`recipient_user_id IS NULL`）接入每用户独立已读状态（`InMemoryNotifyStore` 以 `(notification_id, user_id)` map 隔离，`PgNotifyStore` 新增 `p0_notification_reads` 表并通过 `LEFT JOIN` 聚合）；verified `PATCH`/`POST .../read` 与 `unread_count`/列表按当前 `actor.user_id` 隔离，经 `notify_im_endpoints::broadcast_read_state_is_isolated_per_recipient`（13 passed / 1 ignored）验证。 | 内存与路由回归已通过；`PgNotifyStore` 实库验证仍受 `STAR_P0_NOTIFY_TEST_DATABASE_URL` `#[ignore]` 门禁约束，需在 target PG 运行。 |
| 通知分页与资源预算 | `NotifyStore::list_notifications_page` 已将排序与 `limit/offset` 收敛到存储层（`InMemoryNotifyStore` 返回有界页与精确 `total`；`PgNotifyStore` 在 SQL 使用 `COUNT(*)` + `ORDER BY ... LIMIT $5 OFFSET $6`）；经 `verified_list_notifications_uses_bounded_storage_pagination` 验证。 | 存储边界有界页已完成并单测通过；大数据量 PG 基准/并发压测与慢消费者预算需在目标 PG 实测。 |
| 工作流 | `WorktreeGroupApiClient.listScheduleRules` 已校验边界（UUID/limit/cursor 前进）与 `/workflow` 页面只读定时规则视图已接线，按 `useRunDirectory().focus` 加载、支持分页/重试、竞态丢弃、失权清表，并明确标注“只读查看 · 定时调度执行已禁用”（`workflow/__tests__/page.test.tsx` 5/5 通过）。 | 本机授权读取视图与竞态回归通过；目标环境调度执行本身维持禁用并需独立运行与基础设施验收。 |
| Lane 兼容入口与 Plugins | `/worktree` 的兼容路径在缺少 Group 客户端、带指定上下文参数时仍可挂载 `BranchWorkspace`，后者直接展示本地 `workflows` / `integrations`，未按当前 Lane 授权过滤；这不是已验证的服务端事实。`RunWorkspaceShell` 的 Plugins 页签仍禁用。另有 `group-apps` 授权投影接口和投影校验，可评估复用，但不证明插件运行时已接入。 | 对兼容路径按当前 Project/Lane/Worktree 授权收缩，未接入时显示不可用；在 Lane 应用中接入经校验的授权投影，并分别验收 capability、隔离与失权清理。 |
| 代码托管 | `/scm` 使用本地 store；当前变更请求路由的服务类型为 `InMemoryScmService`。 | 接入已验证的持久 owner 与当前 Project 授权；在此之前不得把本地或进程内状态当作持久结果。 |

### 宿主会话修复的实现边界

`RunDirectoryHostSession` 当前提供 generation、取令牌回调和连接配置，但没有供两个客户端共享的失效状态或订阅契约。共同祖先中的状态只能覆盖其存活期间的子组件重挂载；整个祖先重建或页面刷新时，需要真实宿主提供可重新核验的代际状态。宿主无法提供该事实时保持未接入，不用浏览器存储、模块全局 Map 或自造签发方冒充。

实施时须把 Group 与 Run Directory 接入同一宿主权威：对当前代际的 401/缺令牌同步阻断两端、终止在途读取并清除当前授权缓存；退役代际不得清除新缓存。请求已经发出时，取消不等于服务端未提交，写入结果仍须按 owner 回执核验且不得重放。`providers.test.tsx` 需加入双向 401、403、旧代际、同代际配置变更和重挂载回归，另行验证受信地址及重定向。上述临时探针在被 Git 忽略的 `target/codex-matrix-auth-probe-20261128`，可重现当前错误，不替代持久集成测试。

截至本次核对，`frontend/src/lib/run` 被 `agent/p0-lane-20261120` 登记，Group 保护文件被当前 `codex/matrix-session-guard-20261128` 登记；两项均不得由新工作区覆盖。集成前需重新检查登记、提交及工作区状态，再按现行护栏协调所有权。

收件箱与共享会话的局部修复均仅在上述隔离工作区，尚未进入 `dev`；其余接续项仍未完成。提交需要写入仓库 Git 元数据，当前沙箱拒绝该写入，提权请求未返回结果。已登记、审阅并通过验证的改动才能按仓库规则集成；当前 `dev` 有未提交更改，必须保留并在集成前重新核对。
