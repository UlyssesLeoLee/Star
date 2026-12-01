# G01 工作区、导航与文件会话

> 状态摘要: 导航上下文（navStore）、Lane 本地管理层级（创建、列出、挂接 Worktree）、Branch 工作区三条路由与 LANE 应用页签、Worktree 领域状态机与线上管理计划已在代码中实现；LANE 应用集仍有三套并存、Lane 表尚未登记进迁移链、群组页与画布入口存在固定文案、聊天发送未接通。FileSession 在代码中无实现，仅有相邻的 IDE 文件工作区、ULYS-156 CLI 会话与 Monaco 实例暴露。

> 代码基线: 68ac4b8f; 核对方法: git 只读读取（基线路径列举 `git ls-tree`、符号检索 `git grep`、行号回读 `git show`）; 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

- 左侧导航固定为 Project → Lane → Worktree → Branch 四层，四层共享一份导航上下文（`frontend/src/lib/nav/navStore.ts`），切换 Project 时清空下级选择。
- Lane 是 Project 下的本地管理层级：无远端仓库或分支关联时仍可创建、列出并挂接 Worktree；远端字段只作为可选元数据（`AGENTS.md:22`）。
- 选定 Lane 内 Worktree 后进入 Branch 工作区：LANE 应用页签（Backlog / Sprint、Canvas、Workflow / LangGraph、BI / Benchmark、Plugins）、可关闭的任务子窗口、右侧 Chat / Worktree / Team 面板、WORKTREE / GLOBAL 对话范围。
- 未接通授权数据的界面显示未接入状态；演示数据以可见标识区分，不与真实目录混合。
- Worktree 为一级领域聚合，状态迁移严格受表约束；线上以投影表持久化并启用 RLS。
- FileSession（文件会话）的目标设计为：以仓库文件为单位管理 AI agent 会话，支持创建、恢复、检查点、归档与 Git 结构化存储。该目标在代码中未实现，此处只记录设计与缺口。

### 1.2 范围内 / 范围外

| 范围内 | 范围外（由其他功能承担） |
|---|---|
| 侧栏导航树（Project / Lane / Worktree / Branch）、折叠态、顶部目录与 AI 更新切换、底部状态筛选 | Lane 内任务卡的生命周期、评审与 CLI 会话内部实现 |
| navStore 上下文字段、持久化与切换规则；URL 深链同步 | 画布文档与元素编辑、画布关系图（画布相关功能） |
| `/worktree`、`/worktree/[id]/group`、规范 LANE 外壳与旧 Branch 路由重定向 | 看板内部实现、Sprint 与 Backlog 的数据模型 |
| Lane 设置页与 Lane 详情页（前端）；Lane 后端实体、路由与迁移 | Git 执行后端、冲突处理与 Project Worktree Index 的汇总能力 |
| Worktree 领域聚合、迁移表、线上投影表与归档 / owner 管理计划 | ADR-0039 的 8 步 Worktree Orchestration Saga、Worktree 风险视图 |
| 右侧聊天范围与底栏聊天条的结构 | 聊天传输、Agent 运行、Workflow 运行时 |
| FileSession 目标设计与当前缺口 | IDE 编辑内核（`crates/ide-kernel`、`/api/v1/ide`） |

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 开发者 / Agent 操作者 | 在侧栏展开 Project，选择 Lane，点选 Worktree 进入 Branch 工作区，查看 Branch 下按工作流状态分组的任务与 Checkout 焦点 |
| 任务负责人 | 在 Backlog 中按状态查看任务并打开可关闭子窗口 |
| 评审人 | 使用底部状态筛选查看"评审中"任务 |
| 项目负责人 | 在项目中创建 Lane，挂接 Worktree；在 Lane 设置页查看统计 |
| 任何用户 | 通过深链或刷新恢复导航上下文；切换 Project 后下级选择清空 |
| 无宿主会话用户 | 演示模式下看到带"演示目录"标识的降级目录；真实模式下显示"授权目录不可用" |
| 平台管理员 | 为 Worktree 发起归档或 owner 变更的管理计划（线上 API） |
| Local Runtime | 上报 ahead / behind 与会话观测，是域内唯一可写观测的 actor |

## 3. 需求

优先级沿用源文档的 P0（导航与上下文最小闭环）、P1（授权与一致性）、P2（增强）；无源优先级的项标 `—`。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-01-01 | 侧栏渲染 Project → Lane → Worktree → Branch 四层 | P0 | 🟡 部分实现 | 认证路径渲染 `lane` / `laneWorktree` / `branch` 节点（`frontend/src/components/run/ProjectRunTree.tsx:752-768`；节点类型 `frontend/src/lib/run/runDirectoryTree.ts:52-58`）；演示降级路径按 lanes 分组渲染（`ProjectRunTree.tsx:304-318`）；Branch 叶节点在演示路径中不作为独立层 |
| FR-01-02 | Lane 实体：id、tenant_id、project_id、name；远端字段可选 | P0 | ✅ 已实现 | `frontend/src/types/ids.ts:447-455`（远端字段 `git_remote_url?`、`git_provider?`、`default_branch?`）；后端表无远端列 `crates/worktree-service/migrations/2026-11-20-lane.sql:16-27` |
| FR-01-03 | Lane 无远端绑定时可创建、列出、挂接 Worktree，并受授权约束 | P0 | 🟡 部分实现 | 创建：`crates/star-api-rest/src/group_api/worktrees.rs:1547-1601`（`project:write` scope 与 manager 角色，`:1564-1565`）；列出：`:1603`；前端创建对话框 `ProjectRunTree.tsx:594-597`，调用 `client.createLane` `:597`；挂接 `frontend/src/app/(app)/lane/[laneId]/page.tsx:213`；Lane 级授权 ⬜（只做项目角色检查）；迁移未登记见 FR-01-15 |
| FR-01-04 | Worktree 可选引用 lane_id；无 lane 的 Worktree 归入"未归类" | P0 | ✅ 已实现 | `frontend/src/types/ids.ts:477`；域内 `crates/domain-worktree/src/lib.rs:200`；未归类分组 `ProjectRunTree.tsx:377`；Canvas 伪 Lane `frontend/src/components/canvas/CanvasScopeSelector.tsx:32` |
| FR-01-05 | 导航上下文字段（selectedProjectId / selectedLaneId / selectedWorktreeId / selectedBranch）持久化 | P0 | ✅ 已实现 | `frontend/src/lib/nav/navStore.ts:75-79`；持久化名 `star-nav-store:v2`、version 9 `:325-327`；迁移 `:149-198` |
| FR-01-06 | 切换 Project 时清空 Lane、Worktree、Branch | P0 | ✅ 已实现 | `navStore.ts:285-287`；测试 `frontend/src/components/canvas/CanvasScopeSelector.test.tsx` |
| FR-01-07 | 点选 Lane 清空 Worktree 与 Branch | P0 | ✅ 已实现 | `ProjectRunTree.tsx:254`（演示路径）、`:506`（认证路径） |
| FR-01-08 | 点选 Worktree 一次性设置 Lane、Worktree、Branch | P0 | ✅ 已实现 | `ProjectRunTree.tsx:258`、`:510`、`:514` |
| FR-01-09 | URL 深链（lane_id、worktree_id、branch）与导航上下文同步 | P0 | 🟡 部分实现 | `frontend/src/app/worktree/page.tsx:396`、`:530-536` 读取并回写；`frontend/src/app/(app)/kanban/page.tsx:466-472` 读取 lane_id；群组页 app 参数规范化 `frontend/src/app/worktree/[id]/group/page.tsx:834-843`；其他页面未同步 |
| FR-01-10 | 面包屑、中央应用、任务、Checkout 焦点使用同一授权上下文 | P0 | 🟡 部分实现 | 看板面包屑读取 navStore `frontend/src/app/(app)/kanban/page.tsx:704-706`、`:189-190`；群组面包屑为固定文本 `group/page.tsx:2610`；BranchWorkspace 直接读 store `frontend/src/components/run/BranchWorkspace.tsx:49-59`；规范外壳校验焦点 `frontend/src/components/run/RunWorkspaceShell.tsx:127-138` |
| FR-01-11 | 绑定信息缺失时显式显示"未绑定" | P0 | 🟡 部分实现 | "未绑定远端"标签：`ProjectRunTree.tsx:317`、`:673`；`BranchWorkspace.tsx:92`；`group/page.tsx:2642-2644`；群组面包屑固定为"绑定信息未返回"（`:2610`），群组 Worktree 投影无 lane_id（`frontend/src/lib/group/groupProjection.tsx:112-118`） |
| FR-01-12 | Lane 设置页：路径配置、Lane 统计、批量 Git 操作 | P1 | 🟡 部分实现 | 页面 `frontend/src/app/(app)/lane/[laneId]/settings/page.tsx:323`；路径配置为本地 state，不持久化（`:344`）；批量 Git 为模拟执行（`executeGitOp` 以 `setTimeout` 与 `Math.random` 生成结果，`:402-422`） |
| FR-01-13 | 侧栏底部全局组与顶部项目树分区 | P1 | ✅ 已实现 | `frontend/src/components/nav/SidebarShortcuts.tsx:158`（`sidebar-group-global`）；分区布局 `frontend/src/components/nav/ProjectNavigation.tsx:70-102` |
| FR-01-14 | 侧栏折叠态 64px、展开态 256px | P2 | ✅ 已实现 | `frontend/src/components/Sidebar.tsx:68-69`（`w-16` / `w-64`）；`frontend/src/app/globals.css:56`、`:60` |
| FR-01-15 | Project / Lane / Worktree 后端聚合、RLS 与授权复验 | P1 | 🟡 部分实现 | 表与 RLS：`crates/worktree-service/migrations/2026-11-20-lane.sql:16-33`（启用并强制 RLS `:32-33`）；授权：`group_api/worktrees.rs:1510`（`authorize_lane_project`）；迁移文件头注明"注册进 db/migrations/ 迁移链 + 实际 apply 由父代理在集成时完成"，`db/migrations` 内检索无 lane 表 |
| FR-01-16 | 数据来源标识：演示目录与真实数据分开展示 | P0 | ✅ 已实现 | 演示标识 `ProjectRunTree.tsx:267-268`（`demo-directory-badge`）；真实模式不可用 `:184-192`；注入判定 `frontend/src/lib/run/useFallbackRunDirectory.ts:37`、`:59` |
| FR-01-17 | 侧栏 scope（main / project）切换 | P2 | 🟡 部分实现 | 状态 `navStore.ts:73` 与 setter `:279`；写入 `ProjectRunTree.tsx:249`、`:501`、`:515`；无控件读取该状态（检索 `sidebarScope` 仅命中 i18n 文案） |
| FR-01-18 | 认证路径的 engineering run 以 Lane 语义标注，内部契约兼容 | P1 | 🟡 部分实现 | Lane 标签 `ProjectRunTree.tsx:673`；Lane 规范 href `frontend/src/lib/run/runDirectoryApi.ts:1101-1107`；run 节点类型仍保留 `runDirectoryTree.ts:56` |
| FR-01-19 | 授权失效（401）时不把本地旧目录当当前事实 | P0 | ✅ 已实现 | 401 清空 projects / lanes / worktrees `frontend/src/lib/run/runDirectorySession.tsx:76-81`；blocked 状态与提示 `:109`；界面"授权目录不可用" `ProjectRunTree.tsx:184-192` |
| FR-01-20 | 侧栏顶部切换"目录 / AI 更新"，底部状态筛选共用 | P0 | ✅ 已实现 | `frontend/src/components/nav/ProjectNavigation.tsx:40-43`（页签）、`:70-102`（tablist）、`:128-158`（状态筛选） |
| FR-01-21 | AI 更新按时间倒序展示 AI 更新 | P1 | ⬜ 未实现 | `ProjectNavigation.tsx:124` 仅渲染占位文本；`Sidebar.tsx:111` 未传入 `updates` |
| FR-01-22 | 底部状态筛选同时作用于导航树与 AI 更新 | P0 | 🟡 部分实现 | 作用于群组 Backlog 列表 `frontend/src/app/worktree/[id]/group/page.tsx:1035` 与 `frontend/src/components/run/RunTaskCardsPanel.tsx:251`；导航树与 AI 更新不消费该状态 |
| FR-01-23 | 可配置的纵向应用导航：左栏右边缘按钮悬停展开，支持键盘与触屏激活 | P1 | ✅ 已实现 | `SidebarShortcuts.tsx:93-102`（触屏不走悬停，Escape 关闭）、`:120`（点击打开） |
| FR-01-24 | Group Workspace 使用单行顶栏与短搜索 | P1 | ✅ 已实现 | 群组页顶栏 `group/page.tsx:2603`（`h-[58px]`）；搜索 `:2620`（`w-[220px]`） |
| FR-01-25 | Branch 下任务按工作流状态分组 | P0 | ✅ 已实现 | 分组定义 `group/page.tsx:2532-2536`；树内渲染 `:2667-2685` |
| FR-01-26 | 全局右侧聊天默认展开 | P1 | ⬜ 未实现 | `frontend/src/components/chat/RightChatRail.tsx:53` 默认 `false`；`:56-60` 仅 localStorage `star-chat-rail-open` 可覆盖 |
| FR-01-27 | 群组右栏 Worktree 状态默认折叠；Team 统一管理 Runtime / Daemon 与小队 | P1 | 🟡 部分实现 | 详情默认关闭 `group/page.tsx:717`、`:3340`；Team 页签 `:3354`；TeamPanel 动作禁用 `frontend/src/components/team/TeamPanel.tsx:100-104`、`:209` |
| FR-01-28 | LANE 应用页签为 Backlog / Sprint、Canvas、Workflow / LangGraph、BI / Benchmark、Plugins 五项 | P0 | 🟡 部分实现 | BranchWorkspace 五项 `frontend/src/components/run/BranchWorkspace.tsx:34-40`；群组页八项 `group/page.tsx:628-642`；规范外壳六项 `frontend/src/components/run/RunWorkspaceShell.tsx:75`，仅两项可用 `:218` |
| FR-01-29 | 选择 Lane 内 Worktree 后打开该 Lane 的 App 页签，并将其设为 CLI checkout 焦点 | P0 | 🟡 部分实现 | 焦点设置 `RunWorkspaceShell.tsx:127-138`，显示"Checkout 焦点" `:214`；页签位置为主区顶部（`group/page.tsx:2697-2707`；`BranchWorkspace.tsx:102-110`），与 AGENTS.md 所述右侧 App tabs 不一致 |
| FR-01-30 | 群组页应用深链 `?app=`，旧别名规范化 | P1 | ✅ 已实现 | `group/page.tsx:608-610`（resolveAppId）；`:834-843`（规范化并 `router.replace`） |
| FR-01-31 | BranchWorkspace 与规范外壳的页签可经 URL 深链恢复 | P2 | ⬜ 未实现 | 页签为组件 state `BranchWorkspace.tsx:55`；规范外壳初值固定 `RunWorkspaceShell.tsx:110` |
| FR-01-32 | 规范外壳仅在焦点验证通过后开放 LANE 应用页签 | P0 | ✅ 已实现 | 非 Task Cards 与 BI 的页签 disabled `RunWorkspaceShell.tsx:218-224`；测试 `frontend/src/components/run/RunWorkspaceShell.test.tsx` |
| FR-01-33 | 规范路由解析并校验 Project、Run 与 Worktree 绑定，通过后设置焦点 | P0 | ✅ 已实现 | `frontend/src/app/(app)/projects/[project_id]/runs/[engineering_run_id]/worktrees/[worktree_id]/page.tsx:20-21`；校验 `RunWorkspaceShell.tsx:127-138` |
| FR-01-34 | 旧 Branch 前置路由重定向到规范路由，且不以 branch_id 授权 | P1 | ✅ 已实现 | `frontend/src/app/(app)/projects/[project_id]/branches/[branch_id]/runs/[engineering_run_id]/worktrees/[worktree_id]/page.tsx:24-31` |
| FR-01-35 | Backlog 与 Sprint 应用 | P1 | 🟡 部分实现 | 群组 Backlog 仅授权投影显示任务，"新建任务卡"禁用 `group/page.tsx:2720`；Sprint 说明 `:2733-2749`；BranchWorkspace 引用 SprintBoardView `BranchWorkspace.tsx:29` |
| FR-01-36 | 画布应用以当前 Worktree 上下文进入 | P1 | 🟡 部分实现 | BranchWorkspace 链接写死 `canvas-001` 并附带 worktree 参数 `BranchWorkspace.tsx:139` |
| FR-01-37 | Workflow / LangGraph 应用 | P1 | 🟡 部分实现 | BranchWorkspace 链接 `/workflow` `BranchWorkspace.tsx:156-161`；规范外壳禁用 `RunWorkspaceShell.tsx:218` |
| FR-01-38 | BI / Benchmark 应用 | P1 | 🟡 部分实现 | BranchWorkspace 仅链接 `/analytics` `BranchWorkspace.tsx:180-188`；规范外壳启用 RunBiPanel `RunWorkspaceShell.tsx:223` |
| FR-01-39 | Plugins 应用只展示服务端授权的 registry，导航不授予执行能力 | P1 | 🟡 部分实现 | BranchWorkspace 读取 store 的 integrations `BranchWorkspace.tsx:195`；群组页 registry 投影 `group/page.tsx:842-852`；规范外壳禁用 `RunWorkspaceShell.tsx:218` |
| FR-01-40 | 任务卡在可关闭子窗口中打开；Escape 关闭；导航树与 Backlog 共用 | P1 | 🟡 部分实现 | 群组子窗口 `group/page.tsx:2906`，Escape `:1293-1302`；BranchWorkspace 另用 WorkItemDetailDrawer `BranchWorkspace.tsx:218-225`，为第二套实现 |
| FR-01-41 | 任务报告人与身份来自会话 | P1 | ⬜ 未实现 | `BranchWorkspace.tsx:223` 写死 `reporterId="usr-002"` |
| FR-01-42 | 群组右侧面板与全局右侧聊天栏职责不重复 | P1 | 🟡 部分实现 | 全局栏挂载 `frontend/src/components/AppShell.tsx:77`；群组页右 aside `group/page.tsx:3340` 与底栏聊天条 `:3378` 同时存在 |
| FR-01-43 | 对话范围 WORKTREE / GLOBAL；GLOBAL 目标逐个选择且最多 20；选择不授予权限 | P1 | 🟡 部分实现 | 群组范围选择 `group/page.tsx:3388-3391`，上限 `:3412`；全局栏范围 `frontend/src/components/chat/RightChatRail.tsx:227-262`；默认 WORKTREE `frontend/src/lib/chat/chatStore.ts:150`；规范外壳默认 GLOBAL `RunWorkspaceShell.tsx:109` |
| FR-01-44 | 聊天记录与消息发送 | P1 | 🟡 部分实现 | 发送未接通，输入区提示 `group/page.tsx:3438`；客户端 `frontend/src/lib/group/worktreeGroupApi.ts:1156`（`submitScopedChatMessage`）无前端调用；后端路由 `crates/star-api-rest/src/group_api/scoped_chat.rs:172` 已注册 |
| FR-01-45 | 数据来源标识：授权投影与本地预览分开展示 | P0 | 🟡 部分实现 | 群组头部徽标 `group/page.tsx:2615-2616`；预览提示 `:2723-2725`；BranchWorkspace 无来源标识 |
| FR-01-46 | 会话缺失或授权失败时 fail closed，不以 seed 或本地数据冒充授权数据 | P0 | 🟡 部分实现 | 群组错误态"不会回退显示本地 seed 数据" `group/page.tsx:2428-2430`；投影失败进入 error `frontend/src/lib/group/groupProjection.tsx:231-232`、`:245`；BranchWorkspace 直接读 store `BranchWorkspace.tsx:49-54` |
| FR-01-47 | Hook 策略入口位于"高级设置 → Hooks"，不作为 Worktree 树节点 | P2 | ✅ 已实现 | `RunWorkspaceShell.tsx:231` 链接 `/settings/advanced/hooks`；页面 `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx`；有效策略投影待接入 |
| FR-01-48 | Team 页签：Runtime / Daemon 与 Worker / Router 小队；动作在通道接入后启用 | P2 | 🟡 部分实现 | 运行时列表读取后端，失败时保留预览并标注未接入 `frontend/src/components/team/TeamPanel.tsx:128`；小队为本地预览 `:73-78`；动作原因文案 `:100-104` |
| FR-01-49 | 顶栏功能页签可增删；默认为 任务、画布、协同、沙盒、原型 | P2 | 🟡 部分实现 | 顶栏渲染 `frontend/src/components/AppHeader.tsx:102-125`；默认集合 `frontend/src/lib/nav/navStore.ts:128`；"协同"槽位为 `nema`，标签 "NEMA Tasks" `frontend/src/lib/nav/registry.ts:580-585` |
| FR-01-50 | 顶栏分支切换（⎇ 分支 ▾）与 Branch 上下文 | P2 | ⬜ 未实现 | 顶栏仅有写死文案的 `workspace-switcher`（"ACME Studio"）`AppHeader.tsx:73-79` |
| FR-01-51 | 顶栏搜索框与 ⌘K 命令面板 | P2 | 🟡 部分实现 | 顶栏按钮打开命令面板 `AppHeader.tsx:146-154`（`openCommandBar`）；组件 `frontend/src/components/CommandBar.tsx` |
| FR-01-52 | 工作区外壳：Worktree 聚合字段（标识、关联、Runtime、所有者、status、health、conflict_state、ahead / behind、时间戳、version） | P0 | 🟡 部分实现 | `crates/domain-worktree/src/lib.rs:189-232`；缺 workspace_id、development_execution_id、dirty_state、changed_files、test_state 等 |
| FR-01-53 | 17 状态枚举与设计基准 §7.1 的状态名一致 | P0 | 🟡 部分实现 | 枚举 `lib.rs:63-97`；与 §7.1 名称重合 11 个（代码独有 INITIALIZING、COMMITTING、COMPLETED、CHANGES_REQUESTED、FIXING、STALE；设计独有 WAITING_FEEDBACK、FEEDBACK_RECEIVED、VALIDATING、READY_FOR_COMMIT、COMMITTED、PR_OPEN） |
| FR-01-54 | 迁移只允许迁移表内的边，其余返回 InvalidTransition | P0 | ✅ 已实现 | `lib.rs:137-181`（表 `:145-172`，23 条边）；`transition_status` 校验 `cmd.from` `:933-939` |
| FR-01-55 | 迁移表的边与 §7.1 迁移表一致 | P0 | 🟡 部分实现 | 代码 23 条边；§7.1 的 WAITING_FEEDBACK、VALIDATING、READY_FOR_COMMIT、COMMITTED、PR_OPEN 边不存在；代码另有 Initializing→Blocked、Reviewing→Merged、Fixing→Ready 等设计未列的边；Blocked、Conflicted、Abandoned 无出边 |
| FR-01-56 | abandon 只能从活跃态经迁移表进入 ABANDONED | P1 | 🟡 部分实现 | `abandon` 只检查 `is_terminal()` `lib.rs:966-972`，不调用 `check_status_transition` |
| FR-01-57 | Status Independence：迁移只修改 Worktree 自身字段（INV-WT-01） | P0 | ✅ 已实现 | `lib.rs:915-946`（写入 `status` 与 `version`）；测试 `status_independence_from_work_item`（`lib.rs:1587`） |
| FR-01-58 | 每个 Worktree 必绑一个 Runtime（INV-WT-03） | P0 | 🟡 部分实现 | 域内拒绝 nil（`lib.rs:790`，`RuntimeRequired`）；线上 `runtime_id` 可空 `db/migrations/2026-09-29-worktree-group-phase-2b.sql:55` |
| FR-01-59 | 平台不读取本地路径（INV-WT-04） | P1 | ⬜ 未实现 | 线上表 `path TEXT NOT NULL` `db/migrations/2026-09-16-worktree-canvas-worktree.sql:22`；服务写入 `crates/worktree-service/src/pg_worktree_service.rs:203`（`/worktrees/{branch}`） |
| FR-01-60 | Local Runtime 重连后比对 Desired 与 Observed，偏差不静默覆盖（INV-WT-05） | P1 | ⬜ 未实现 | Stale 直接改为 Ready `lib.rs:905-907`；无 Reconciliation 类型 |
| FR-01-61 | 进入 READY_FOR_REVIEW 前通过 Completion Gate 七项检查（INV-WT-06） | P0 | ⬜ 未实现 | `CompletionGateFailed` 只有定义与映射（`lib.rs:356`、`crates/api/src/lib.rs:321`），无构造点 |
| FR-01-62 | Worktree Isolation 九项检查（INV-WT-09） | P1 | ⬜ 未实现 | `IsolationFailed` 只有定义与映射（`lib.rs:359`），无构造点 |
| FR-01-63 | 文件级冲突检测与 WorktreeConflict | P1 | 🟡 部分实现 | `detect_conflicts` 返回同 Repository 其他活跃 Worktree 的 ID，注释标为简化 `lib.rs:1079-1100`（`:1091`）；无 WorktreeConflict 类型 |
| FR-01-64 | 1 WorkItem 对应 0..N 个 Worktree，可按 WorkItem 列出（INV-WT-07） | P0 | ✅ 已实现 | `lib.rs:566`、`:996`（`list_by_work_item`） |
| FR-01-65 | 1 Worktree 对应 0..N 个 AgentSession | P1 | 🟡 部分实现 | 仅保存单个 `current_agent_session_id`（`lib.rs:189-232` 结构） |
| FR-01-66 | 分配 Agent 要求 Worktree 处于 READY | P0 | ✅ 已实现 | `assign_to_agent` `lib.rs:821-848`，检查 `:840` |
| FR-01-67 | Worktree 与 Lane 归属：挂接与按 Lane 列出 | P0 | ✅ 已实现 | 端口 `lib.rs:527`（`attach_to_lane`）、`:580`（`list_by_lane`）；实现 `:850-872`、`:751-758`；测试 `lib.rs:1658` |
| FR-01-68 | 观测上报只接受 Local Runtime actor | P0 | ✅ 已实现 | `record_observed_state` 检查 `lib.rs:880-882` |
| FR-01-69 | 观测更新 ahead、behind 并刷新最后观测时间 | P0 | ✅ 已实现 | `lib.rs:875-912` |
| FR-01-70 | 健康分级 Current、PossiblyStale、Offline（INV-WT-10） | P1 | 🟡 部分实现 | 变体与注释 `lib.rs:242-266`；观测时仅写入 Current `:903` |
| FR-01-71 | 失联超过 300 秒自动进入 STALE | P1 | ⬜ 未实现 | 无生产路径构造 `WorktreeStatus::Stale`（读取点 `lib.rs:905`、`crates/domain-worktree/src/edit.rs:465`） |
| FR-01-72 | Repository 维度的状态热力图 | P1 | 🟡 部分实现 | 域内 `heatmap` `lib.rs:1102`；无 REST 或 MCP 入口 |
| FR-01-73 | 高频观测投影 WorktreeStatusObserved | P1 | 🟡 部分实现 | 类型 `crates/worktree-service/src/projection.rs:39`；写入路径 ❓ 未核实 |
| FR-01-74 | 乐观锁 version：写入时校验期望版本 | P1 | 🟡 部分实现 | 域内递增 `lib.rs:870`、`:910`、`:943`；命令不携带期望版本 |
| FR-01-75 | 管理计划（归档、owner）的期望版本校验与幂等 | P1 | ✅ 已实现 | `expected_version` 校验 `crates/star-api-rest/src/group_api/worktrees.rs:553`；幂等键 `:597`；测试 `:1866` |
| FR-01-76 | 领域事件经 outbox 发布 | P2 | ⬜ 未实现 | 检索无 `star.events.worktree`；域内无事件类型 |
| FR-01-77 | 管理事件 worktree.archived、worktree.restored 经 outbox 写入 | P2 | 🟡 部分实现 | 事实生成 `group_api/worktrees.rs:167`；表 `db/migrations/2026-10-20-worktree-management-outbox.sql:31` |
| FR-01-78 | 角色与权限 | P1 | 🟡 部分实现 | 域内无角色判断；API scope `group_api.rs:797`（`worktree:read`）、`worktree_lifecycle.rs:547`（`worktree:create`）、creator role `:703` |
| FR-01-79 | Repository 抽象与内存实现 | P0 | ✅ 已实现 | `lib.rs:616`（`WorktreeRepository`）；内存实现同文件 |
| FR-01-80 | PostgreSQL 持久化与 RLS | P0 | 🟡 部分实现 | 线上表启用并强制 RLS `db/migrations/2026-09-16-worktree-canvas-worktree.sql:61-62`；设计中的 `worktree.*` schema 无 CREATE 语句（检索无） |
| FR-01-81 | 对外暴露 Worktree 操作 | P1 | 🟡 部分实现 | 生产挂载为创建与读取 `crates/star-api-rest/src/routes/worktrees.rs:84-88`（随机 Project、Runtime ID）；MCP 仅 create / get；线上管理计划 `group_api/worktrees.rs:221-239` |
| FR-01-82 | 线上管理计划（归档、owner 变更） | P1 | ✅ 已实现 | 路由 `group_api/worktrees.rs:233-239`；校验 `:475`；更新 `:870` |
| FR-01-83 | 归档：Merged→Archived 与归档时点策略 | P2 | 🟡 部分实现 | 迁移边 `lib.rs:172`；线上 `set_archived` 经 Hook 门禁 `group_api/worktrees.rs:213-219`；无定时任务，时点规则 ❓ 未核实 |
| FR-01-84 | 线上 human_state 与域状态之间的映射 | P1 | ⬜ 未实现 | 线上 7 值只有单向字符串化 `crates/worktree-service/src/pg_worktree_repository.rs:147-156` |
| FR-01-85 | 前端 Worktree 状态词表与后端一致 | P2 | ⬜ 未实现 | 前端 17 值联合类型 `frontend/src/types/ids.ts:462-471`；索引只接受该 17 值 `frontend/src/app/worktree/page.tsx:167-170`，后端返回 running、waiting、ready、diverged、conflict、merged、stale |
| FR-01-86 | 前端状态迁移按钮经后端校验后持久化 | P1 | ⬜ 未实现 | `frontend/src/lib/store.ts:480` 仅改本地状态；按钮 `frontend/src/app/worktree/page.tsx:913` |
| FR-01-87 | 上下文编辑只允许活跃态（INV-ED-07） | P1 | 🟡 部分实现 | 文件头列出 4 个活跃态 `crates/domain-worktree/src/edit.rs:20-21`；实现的状态匹配在 `:447-465`，接受的状态集合与注释不一致（精确数量 ❓ 未核实） |
| FR-01-88 | Fork 子 Worktree 携带 parent_worktree_id 与 parent_at | P1 | 🟡 部分实现 | `ForkSpec` 字段与校验 `edit.rs:182-192`；线上与域的 `Worktree` 结构不含这两个字段（`lib.rs:189-232`） |
| FR-01-89 | Worktree 上下文编辑与 Fork 的对外入口 | P1 | ⬜ 未实现 | 域端口存在（`edit.rs:282-315`），无路由与 MCP 工具 |
| FR-01-90 | FileSession：创建、列出、恢复、检查点、归档、删除、分叉 | P0 | ⬜ 未实现 | 无 `star-file-session` crate；`crates/star-api-rest/src/lib.rs` 检索无 file-sessions 挂载 |
| FR-01-91 | FileSession CLI 命令组 `star session` | P0 | ⬜ 未实现 | `crates/star-cli/src/commands/` 仅有 agent、code、context、issue、mr、pipeline、project、submit、task、test、workspace、worktree |
| FR-01-92 | Claude Code 与 Codex 适配器的生命周期（spawn、attach、checkpoint、resume、export） | P0 | 🟡 部分实现 | 调用参数构造 `crates/argo-core/src/model.rs:242-256`（`claude -p … --output-format stream-json`、`codex exec --json`）；无生命周期方法与 `AgentAdapter` trait（检索无） |
| FR-01-93 | OpenCode、Hermes（ACP）与通用 ACP 适配器、插件机制 | P1 | ⬜ 未实现 | Hermes 分支为 `hermes chat --query-file`（`model.rs:263`），未使用 ACP；`git grep` 的 ACP 命中仅注释 |
| FR-01-94 | 检查点自动 commit（`chore(session): <file> checkpoint <n>`）、会话分支与 worktree 隔离、同步、MR 导出 | P0 | ⬜ 未实现 | 检索 `chore(session)` 无命中；`crates/star-cli/src/commands/mr.rs` 不引用 session |
| FR-01-95 | 初始上下文（文件内容、符号、依赖图、git log）、增量 checkpoint、token 预算、隐私过滤 | P0 | ⬜ 未实现 | 可复用 `crates/star-treesitter/src/lib.rs:248`、`:253`；`ContextPacket.token_budget` `crates/domain-context/src/lib.rs:230`；`crates/star-credential/src/lib.rs:1-15` 仅 KMS，无规则引擎 |
| FR-01-96 | 多用户协作（OT 或 CRDT）、审计、权限键 `file_session:*`、会话分叉 | P1 | ⬜ 未实现 | `crates/domain-audit/src/lib.rs:124` 的 AuditAction 无 FileSession 事件；检索 `file_session:` 无命中 |
| FR-01-97 | 与 Task Card、Worktree、AgentSession 的可选关联字段 | — | ⬜ 未实现 | 检索 `linked_task_card` 无命中；Task Card 绑定的 CLI 会话 `crates/star-api-rest/src/group_api/cli_sessions.rs:460-463` 不是 FileSession 关联 |
| FR-01-98 | Worktree 详情页并列展示 Task Cards 与 File Sessions 两个入口 | — | ⬜ 未实现 | `frontend/src/app/worktree/[id]/` 下仅 `group` 目录（`git ls-tree`） |
| FR-01-99 | 文件树右键菜单"Start File Session" | — | ⬜ 未实现 | 检索 `frontend/src/` 无该字符串与 ContextMenu 组件 |
| FR-01-100 | 编辑器 CodeLens 显示"N sessions" | — | 🟡 部分实现 | `frontend/src/components/editor/MonacoEditor.tsx:104-105` 暴露实例（`onEditorReady`）；未注册 CodeLens provider（`CodeLens` 仅出现在注释 `:104`、`:242`） |
| FR-01-101 | 底部 dock 终端面板（`z-[35]`，位于侧栏右侧） | — | ⬜ 未实现 | 检索 `z-[35]` 无命中 |
| FR-01-102 | 侧栏为结构层，z-40；侧栏宽度为单一 CSS 变量 | — | 🟡 部分实现 | `frontend/src/components/Sidebar.tsx:68`（`z-40`）；`frontend/src/components/chat/RightChatRail.tsx:96` 同为 `z-40`；`--sidebar-w` `globals.css:56-66`；群组聊天条 232px 偏移硬编码 |
| FR-01-103 | 布局与交互验收的自动化断言（z-index、dock、computed style） | — | ❓ 未核实 | 核对范围内未发现对应断言（`frontend/e2e/` 检索未完整核对） |
| FR-01-104 | 与 VS Code 或 Web IDE 的集成（CodeLens、Session Panel、Diff View） | — | ❓ 未核实 | 基线 `git ls-tree` 检索未见 vscode 扩展目录；FileSession 页面路由不存在 |

## 4. 设计

### 4.1 概念模型

```
Tenant
 └─ Project                 （navStore.selectedProjectId）
     ├─ Lane                （管理层级，可无远端绑定；ids.ts:447）
     │    └─ Worktree       （本地 checkout，lane_id 可选；ids.ts:472-477）
     │         └─ Branch    （Worktree 的本地 checkout ref，不冒充远端 Branch）
     │              └─ Task Card（Branch 的子项，按工作流状态分组）
     └─ 未归类 Worktree      （lane_id 缺失，显示在"未归类"分组）
```

| 概念 | 定义 | 状态 |
|---|---|---|
| Project | 租户内的项目，左侧导航第一层 | ✅ 已实现 |
| Lane | Project 下的管理层级，对外名称为 Lane；内部 engineering run 契约保留 | 🟡 部分实现（前端类型、后端表与路由存在；迁移未登记） |
| Worktree | Lane 管理的本地 checkout | 🟡 部分实现（见 §4.4 与 FR-01-52 至 FR-01-89） |
| Branch | Worktree 的本地 checkout ref | ✅ 已实现（群组页以"本地"标注，`group/page.tsx:2665`） |
| LANE 应用 | Lane 级中央应用页签 | 🟡 部分实现（三套集合同时存在，FR-01-28） |
| 对话范围 | WORKTREE（当前 Worktree）或 GLOBAL（显式选择的授权目标） | 🟡 部分实现（选择可用，发送未接通，FR-01-44） |
| 数据来源 | 授权投影（live）或本地预览（preview），界面须显式标识 | 🟡 部分实现（FR-01-45） |
| FileSession | 绑定单个仓库相对文件路径的 AI agent 会话 | ⬜ 未实现 |

### 4.2 数据模型

| 实体 | 字段 | 来源与持久化 | 状态 | 证据 |
|---|---|---|---|---|
| Lane（前端） | id、tenant_id、project_id、name、git_remote_url?、git_provider?、default_branch?、created_at | store 集合 `frontend/src/lib/store.ts:177`，初始为空 `:447`；认证路径由目录 API 读取 | 🟡 部分实现 | `frontend/src/types/ids.ts:447-455` |
| Lane（后端） | id、tenant_id、project_id、name、description、created_by、lock_version、created_at、updated_at；唯一索引 (tenant_id, project_id, name) | `crates/worktree-service/migrations/2026-11-20-lane.sql:16-30`；绑定表 `multica.worktree_lane_binding` `:54` | 🟡 部分实现（迁移未登记） | 同文件 |
| Worktree（域） | id、tenant_id、work_item_id、project_id、repository_id、branch、base_branch、runtime_id、local_path_reference、owner_user_id、assigned_agent_id、current_agent_session_id、status、health、conflict_state、ahead、behind、lane_id、version | 内存仓储；线上见下行 | 🟡 部分实现 | `crates/domain-worktree/src/lib.rs:189-232` |
| Worktree（线上） | id、repo_id、name、branch、path、human_state（7 值）、machine_state、ahead、behind、dirty、health_score、locked、archived、agent_id、task_id、tenant_id、workspace_id 等；后续增量列含 project_id、owner_user_id、work_item_id、runtime_id（可空）、pull_request_url | `db/migrations/2026-09-16-worktree-canvas-worktree.sql:22-52`；`db/migrations/2026-09-29-worktree-group-phase-2b.sql:50-56` | ✅ 已实现 | 同 |
| 管理计划 | `multica.worktree_management_plan` | `db/migrations/2026-09-29-worktree-group-phase-2d.sql:29` | ✅ 已实现 | 同 |
| 管理事件 outbox | `multica.worktree_management_outbox`，带只追加守卫 | `db/migrations/2026-10-20-worktree-management-outbox.sql:31` | ✅ 已实现 | 同 |
| 导航上下文 | selectedProjectId、selectedLaneId、selectedWorktreeId、selectedBranch、sidebarFold、sidebarScope、sidebarTab、taskStatusFilter、headerTabIds、sidebarItemIds、shortcutButtons | localStorage `star-nav-store:v2`，version 9 | ✅ 已实现 | `frontend/src/lib/nav/navStore.ts:59-86`、`:325-327` |
| 对话范围 | WORKTREE / GLOBAL；GLOBAL 授权目标列表 | chatStore 持久化 | 🟡 部分实现 | `frontend/src/lib/chat/chatStore.ts:76`、`:100`、`:150` |
| 群组页本地状态 | 左右栏页签、右栏开关、详情开关、状态筛选、搜索 | 组件 state，不持久化 | ✅ 已实现 | `group/page.tsx:709-717` |
| 群组投影 Worktree 视图 | id、project_id、name、branch、status（无 lane_id） | 服务端 group-context 投影 | 🟡 部分实现 | `frontend/src/lib/group/groupProjection.tsx:112-118` |
| 领域 WorkItem 归属 | Worktree 以 work_item_id 引用 WorkItem，WorkItem 状态与 Worktree 状态相互独立 | 域内引用 ID | ✅ 已实现 | `crates/domain-worktree/src/lib.rs:189-232`、`:857-861` |
| FileSession 实体（SessionMeta、SessionRef、Checkpoint、Transcript、Manifest、Registry） | 目标设计字段 | 无存储 | ⬜ 未实现 | 无代码 |

### 4.3 接口

#### 4.3.1 前端路由

| 路由 | 查询参数 | 证据 | 状态 |
|---|---|---|---|
| `/worktree` | project_id、lane_id、worktree_id、branch | `frontend/src/app/worktree/page.tsx:393-396` | ✅ 已实现 |
| `/worktree/[id]/group` | app、scope、work_item_id、cli、canvas_id、highlight | `frontend/src/app/worktree/[id]/group/page.tsx:704-717`（读取点在页面内）、`:1218` | ✅ 已实现 |
| `/projects/[project_id]/runs/[engineering_run_id]/worktrees/[worktree_id]` | 路径参数 | `frontend/src/app/(app)/projects/[project_id]/runs/[engineering_run_id]/worktrees/[worktree_id]/page.tsx:20-21` | ✅ 已实现 |
| `/projects/[project_id]/branches/[branch_id]/runs/[engineering_run_id]/worktrees/[worktree_id]` | 忽略 branch_id，重定向 | `frontend/src/app/(app)/projects/[project_id]/branches/[branch_id]/runs/[engineering_run_id]/worktrees/[worktree_id]/page.tsx:24-31` | ✅ 已实现 |
| `/lane/[laneId]/settings` | 路径参数 | `frontend/src/app/(app)/lane/[laneId]/settings/page.tsx:323` | 🟡 部分实现 |
| `/lane/[laneId]` | 路径参数，`?worktree_id=` | `frontend/src/app/(app)/lane/[laneId]/page.tsx` | 🟡 部分实现 |
| `/work-item/[id]` | 路径参数 | `frontend/src/app/(app)/work-item/[id]/page.tsx` 存在；精确路径 `/work-item` 重定向 `frontend/src/lib/redirects.ts:93-96` | 🟡 部分实现 |

#### 4.3.2 REST（Lane 与 Worktree）

| 方法与路径 | 处理位置 | 行为 | 状态 |
|---|---|---|---|
| GET `/api/v1/projects/{project_id}/lanes` | `crates/star-api-rest/src/group_api/worktrees.rs:242-244`，handler `:1603` | 分页列出 Lane | ✅ 已实现 |
| POST `/api/v1/projects/{project_id}/lanes` | 同上，handler `:1547` | 创建 Lane，无远端列 | ✅ 已实现 |
| GET / PATCH / DELETE `/api/v1/projects/{project_id}/lanes/{lane_id}` | `worktrees.rs:246-248`，handler `:1674`、`:1711`、`:1784` | 读取、更新、删除 | 🟡 部分实现（前端仅使用创建与列出） |
| GET / POST `/api/v1/projects/{project_id}/lanes/{lane_id}/worktrees` | `worktrees.rs:250-252`，handler `:1911`、`:1817` | 列出与挂接 Worktree | ✅ 已实现 |
| GET `/api/v1/worktrees/{worktree_id}/branches` | `worktrees.rs:254-256` | 列出分支 | ❓ 未核实（处理函数语义未核对） |
| GET `/api/v1/projects/{project_id}/worktrees` | `group_api/worktrees.rs:224-227` | 线上 Worktree 列表 | ✅ 已实现 |
| POST `/api/v1/worktrees/{worktree_id}/management-plans` 与 `.../{plan_id}/confirm` | `worktrees.rs:233-239` | 归档与 owner 管理计划 | ✅ 已实现 |
| GET `/api/v1/worktrees/{worktree_id}/group-context` | `crates/star-api-rest/src/group_api.rs:809-810` | Worktree 群组上下文投影 | ✅ 已实现 |
| GET / POST `/api/v1/worktrees/{worktree_id}/chat/targets`、`/chat/messages` | `crates/star-api-rest/src/group_api/scoped_chat.rs:168`、`:172` | 授权目标与消息提交路由 | 🟡 部分实现（前端未调用提交） |
| POST `/api/v1/worktrees`（域内 Worktree 创建） | `crates/star-api-rest/src/routes/worktrees.rs:84-88` | 使用随机 Project、Runtime ID，服务为内存实现 | 🟡 部分实现 |
| 路由挂载 | `crates/star-api-rest/src/group_api.rs:812`（`merge(worktrees::router())`） | 挂载 | ✅ 已实现 |

#### 4.3.3 端口（域与线上）

| 端口 | 方法 | 位置 | 状态 |
|---|---|---|---|
| WorktreeCommandPort | create_worktree、assign_to_agent、attach_to_lane、record_observed_state、transition_status、abandon | `crates/domain-worktree/src/lib.rs:511-555` | 🟡 部分实现（无 archive，归档走迁移边与管理计划） |
| WorktreeQueryPort | get_by_id、list_by_work_item、list_by_agent、list_by_lane、detect_conflicts、heatmap | `lib.rs:557-595` | 🟡 部分实现（detect_conflicts 返回 ID；heatmap 无入口） |
| WorktreeRepository | insert、get、update、list_by_work_item、list_by_agent、list_by_lane、list_by_repository | `lib.rs:616-640` | ✅ 已实现（内存） |
| WorktreeEditPort / WorktreeEditQueryPort | apply_context_edits、fork、list_context_edits、list_fork_children | `crates/domain-worktree/src/edit.rs:282-315` | 🟡 部分实现（无入口） |
| LaneRepository | Lane 持久化契约 | `crates/domain-project/src/lane.rs:240`；PG 实现 `crates/worktree-service/src/lane_repository.rs:110` | 🟡 部分实现 |
| 生命周期 provider 注入点 | with_worktree_git_lock_observer、with_worktree_archive_readiness_observer、with_run_worktree_lifecycle_provider | `crates/star-api-rest/src/group_api.rs:441-465` | ❓ 未核实（setter 与实现的调用点需用 `git grep` 在 68ac4b8f 上逐一核对） |
| AgentAdapter（FileSession） | spawn、attach、checkpoint、resume、shutdown、export、health_check | 无 | ⬜ 未实现 |
| GitManager、ContextBuilder、TokenBudgetManager、StorageBackend（FileSession） | 目标端口 | 无 | ⬜ 未实现 |

### 4.4 状态机与关键流程

#### 4.4.1 导航上下文转换（navStore）

| 当前状态 | 事件 | 结果 | 证据 | 状态 |
|---|---|---|---|---|
| 任意 | `setSelectedProjectId(id)`，id 与当前不同 | 清空 selectedLaneId、selectedWorktreeId、selectedBranch | `navStore.ts:281-288` | ✅ 已实现 |
| 任意 | `setLaneContext(lane, "", "")`（点选 Lane） | 仅保留 Lane | `ProjectRunTree.tsx:254`、`:506` | ✅ 已实现 |
| 任意 | `setLaneContext(lane, wt, branch)`（点选 Worktree） | 三者同时设置 | `ProjectRunTree.tsx:258`、`:510`、`:514` | ✅ 已实现 |
| URL 查询参数变化 | `/worktree` 页 effect | 与 store 不同则回写 | `worktree/page.tsx:530-536` | ✅ 已实现 |
| 持久化 rehydrate | migrate | 缺失字段补为空串或默认值 | `navStore.ts:149-198` | ✅ 已实现 |
| 授权失效（401） | 目录会话清理 | store 三集合清空，目录进入 blocked | `runDirectorySession.tsx:76-81` | ✅ 已实现 |

#### 4.4.2 Worktree 迁移表（域内实际行为）

| 类别 | 边 | 证据 |
|---|---|---|
| 启动 | Created→Initializing；Initializing→Ready；Initializing→Blocked | `lib.rs:145-147` |
| Agent 接管 | Ready→Assigned；Assigned→AgentRunning；AgentRunning→Committing；Committing→Completed | `lib.rs:149-152` |
| Review | Completed→ReadyForReview；ReadyForReview→Reviewing；Reviewing→ChangesRequested；Reviewing→Merged；ChangesRequested→Fixing；Fixing→AgentRunning；Fixing→Ready | `lib.rs:154-160` |
| 异常 | Ready→Conflicted；AgentRunning→Conflicted；Ready→Stale；AgentRunning→Stale；Stale→Ready | `lib.rs:162-166` |
| 放弃 | Ready→Abandoned；Assigned→Abandoned；AgentRunning→Abandoned（`abandon` 方法不走此表） | `lib.rs:168-170`、`:966-972` |
| 归档 | Merged→Archived | `lib.rs:172` |

无出边：Blocked、Conflicted、Abandoned、Archived。`is_terminal()` 判定 Merged、Archived、Abandoned 为终态（`lib.rs:124-126`）。

#### 4.4.3 设计基准边与代码的对照（摘要）

| 设计边（basic-design §7.1） | 代码 | 状态 |
|---|---|---|
| CREATED → READY | 代码为 Created→Initializing→Ready | 🟡 部分实现 |
| READY → ASSIGNED；ASSIGNED → AGENT_RUNNING | `lib.rs:149-150` | ✅ 已实现 |
| AGENT_RUNNING → WAITING_FEEDBACK；WAITING_FEEDBACK → FEEDBACK_RECEIVED | 无 | ⬜ 未实现 |
| AGENT_RUNNING → VALIDATING；VALIDATING → READY_FOR_REVIEW；VALIDATING → BLOCKED | 无；代码由 Completed→ReadyForReview 替代 | ⬜ 未实现 |
| * → CONFLICTED | 仅 Ready、AgentRunning | 🟡 部分实现 |
| CONFLICTED → ASSIGNED | 无（Conflicted 无出边） | ⬜ 未实现 |
| ABANDONED → ARCHIVED（90 天）；MERGED → ARCHIVED（30 天） | 仅 Merged→Archived；无定时任务 | 🟡 部分实现（时点规则未统一） |
| READY_FOR_COMMIT → COMMITTED → PR_OPEN → MERGED | 代码为 Reviewing→Merged | ⬜ 未实现（PR 相关边） |

#### 4.4.4 线上投影与管理计划

- 线上 `human_state` 取值为 running、waiting、ready、diverged、conflict、merged、stale（`crates/worktree-service/src/pg_worktree_repository.rs:147-156`）。`PgWorktreeService::create` 直接写入 `HumanState::Running`（`crates/worktree-service/src/pg_worktree_service.rs:204`），迁移函数 `lifecycle_transition` 的结果被丢弃（`:223-227`）。线上强制迁移 ⬜ 未实现。
- 管理计划：校验操作与字段组合（`group_api/worktrees.rs:475`）→ 计划写入 `multica.worktree_management_plan` → 归档时经 Hook 门禁与 Git 锁观测（`:213-219`）→ 确认时校验 `expected_version`（`:553`）与幂等键（`:597`）→ 更新 `worktree_canvas_worktree`（`:870`）→ 仅 `set_archived` 产生 `worktree.archived` 或 `worktree.restored` 事实（`:167`）。✅ 已实现，范围仅限归档与 owner。
- 观测与 Stale：`record_observed_state` 只接受 Local Runtime，更新 ahead、behind 并写入 Current；若状态为 Stale 则直接置为 Ready（`lib.rs:875-912`）。该路径不做 Desired 与 Observed 比对（FR-01-60）。

#### 4.4.5 群组页投影状态

| 投影模式 | 触发 | 证据 |
|---|---|---|
| preview | 无 API client | `frontend/src/lib/group/groupProjection.tsx:181`、`:205` |
| loading | client 存在，请求进行中 | `groupProjection.tsx:179` 请求键 |
| live | 加载成功 | `groupProjection.tsx:213` 之前的发布路径 |
| error | 投影失败；401 或 403 | `groupProjection.tsx:213`、`:231-232`、`:245` |

#### 4.4.6 规范外壳焦点流程

1. 清空焦点并将对话范围置为 GLOBAL（`RunWorkspaceShell.tsx:118-121`）。
2. 读取 RunContext（`:124`）。
3. 校验 project_id、engineering_run_id 与焦点 worktree_id 一致；不一致则抛出 `scope_mismatch`，状态进入 error，焦点不设置（`:127-135`）。
4. 一致则设置焦点，并将对话范围置为 WORKTREE（`:131-133`）。

#### 4.4.7 FileSession 状态机（目标）

目标六态为 created、running、paused、completed、cancelled、archived，迁移包括 spawn、checkpoint 自环、pause、resume、cancel、archive。代码中无对应实现（⬜ 未实现）。ULYS-156 的 `CliSessionState` 为 7 态（`crates/domain-local-runtime/src/cli_session.rs:61-75`），不是 FileSession 状态机。

### 4.5 权限与安全

| 控制 | 设计要求 | 代码现状 | 状态 | 证据 |
|---|---|---|---|---|
| 域内租户隔离 | 读写比对 actor tenant 与记录 tenant | 已实现 | ✅ 已实现 | `crates/domain-worktree/src/lib.rs:921-928`、`:988-989` |
| 线上 RLS | 按 `app.tenant_id` 与 `app.workspace_id` 过滤 | 启用并强制 | ✅ 已实现 | `db/migrations/2026-09-16-worktree-canvas-worktree.sql:61-65` |
| Lane 授权 | 本地 Lane 可授权管理，授权不依赖远端 | 项目角色检查；无 Lane 级授权 | 🟡 部分实现 | `group_api/worktrees.rs:1510-1565` |
| 认证 | Bearer JWT | 路由层 `AuthenticatedUser` 提取器（`crates/star-api-rest/src/auth/oauth/middleware.rs:152`、`:209`）；全局中间件为 no-op | 🟡 部分实现 | `crates/star-api-rest/src/middleware/auth.rs:23-29`；`crates/star-api-rest/src/lib.rs:143` |
| 深链参数 | URL 参数不得作为授权依据 | URL 参数写入导航上下文；授权由后端承担 | 🟡 部分实现 | `worktree/page.tsx:530-536` |
| 演示数据 | 不得冒充真实数据 | 真实模式不注入；401 后清空 | ✅ 已实现 | `useFallbackRunDirectory.ts:37`、`runDirectorySession.tsx:76-81` |
| 群组 API | 需要宿主会话 access token；无会话时不挂载 provider | `providers.tsx` 仅在 `runDirectorySession` 存在时挂载；根布局未传入该属性 | 🟡 部分实现 | `frontend/src/app/providers.tsx:53-62`；`frontend/src/app/layout.tsx:78` |
| 观测写入 | 仅 Local Runtime | 域内检查 | ✅ 已实现 | `lib.rs:880-882` |
| 本地路径 | 平台不持有（INV-WT-04） | 线上表存 path | ⬜ 未实现 | `2026-09-16-worktree-canvas-worktree.sql:22` |
| 域内角色 | 对应 spec 角色与 permission 字符串 | 域内无；API 层 scope 检查 | 🟡 部分实现 | `group_api.rs:797`、`worktree_lifecycle.rs:547` |
| 高级设置 Hook 入口 | 不作为 Worktree 树节点 | 仅链接 | ✅ 已实现 | `RunWorkspaceShell.tsx:231` |
| BranchWorkspace 身份与画布目标 | 来自会话与 Lane 上下文 | 写死 `usr-002`、`canvas-001` | ⬜ 未实现 | `BranchWorkspace.tsx:139`、`:223` |

### 4.6 依赖关系

| 依赖方 | 被依赖 | 位置 | 状态 |
|---|---|---|---|
| 根布局 | Providers、Sidebar | `frontend/src/app/layout.tsx:78-81` | ✅ 已实现 |
| (app) 布局 | AppShell | `frontend/src/app/(app)/layout.tsx:51` | ✅ 已实现 |
| worktree 布局 | AppShell | `frontend/src/app/worktree/layout.tsx:18` | ✅ 已实现 |
| AppShell | AppHeader、RightChatRail | `frontend/src/components/AppShell.tsx:49`、`:77` | ✅ 已实现 |
| Sidebar | ProjectNavigation、ShortcutButtons、SidebarShortcuts、ProjectRunTree | `frontend/src/components/Sidebar.tsx:29-33`、`:111-114` | ✅ 已实现 |
| ProjectRunTree | navStore、store、runDirectorySession、runDirectoryApi、useFallbackRunDirectory | `frontend/src/components/run/ProjectRunTree.tsx:94-98` | ✅ 已实现 |
| 群组页 | ProjectNavigation、TeamPanel、TaskRunHistoryPanel、useWorktreeGroupProjection | `group/page.tsx:471-473`、`:2630`、`:995` | ✅ 已实现 |
| BranchWorkspace | SprintBoardView、WorkItemDetailDrawer、store | `BranchWorkspace.tsx:29-30`、`:49-54` | 🟡 部分实现（直接读 store） |
| RunWorkspaceShell | useRunDirectory、RunTaskCardsPanel、RunBiPanel | `RunWorkspaceShell.tsx:65-66`、`:102` | ✅ 已实现 |
| CanvasScopeSelector | navStore、store | `frontend/src/components/canvas/CanvasScopeSelector.tsx:51-55` | ✅ 已实现 |
| 域 worktree | star-context（ActorContext） | `crates/domain-worktree/src/lib.rs:39` | ✅ 已实现 |
| 线上 worktree 服务 | PgWorktreeService、PgWorktreeRepository、PgLaneRepository | `crates/worktree-service/src/lib.rs:86-94` | 🟡 部分实现 |
| FileSession | star-file-session、star-treesitter、star-credential、domain-audit、domain-permission | 无依赖声明 | ⬜ 未实现 |

### 4.7 页面设计

本功能拥有五个页面路由（4.7.1 至 4.7.5）及一个 Lane 详情页（4.7.6）。全局壳层（顶栏、左栏、右栏）由所有 (app) 路由共享，其原型对照集中在 4.7.1。

### 4.7.1 /worktree

**文件**: `frontend/src/app/worktree/page.tsx`

**布局**:

- 顶栏: `AppHeader`，由 `frontend/src/components/AppShell.tsx:49` 提供。
- 左栏: 根布局 `frontend/src/app/layout.tsx:78-81` 挂载的 `Sidebar`，含 ProjectNavigation 与底部全局组。
- 主区: `AppShell.tsx:61-73`；页面内容 `worktree/page.tsx:613-620`。
- 右栏: 全局 `RightChatRail`，`AppShell.tsx:77`。
- 底栏: 本页无页面级底栏。
- 外壳入口: `frontend/src/app/worktree/layout.tsx:18`。

**组件树**:

| 组件 | 位置 |
|---|---|
| `WorktreePage` → `WorktreePageInner`（Suspense） | `worktree/page.tsx:356`、`:377` |
| `WorktreePageSkeleton` | `worktree/page.tsx:364-366` |
| `AuthenticatedWorktreeIndex`（UUID project_id 分支） | `worktree/page.tsx:574-576`；`frontend/src/components/AuthenticatedWorktreeIndex.tsx` |
| `BranchWorkspace`（带 worktree_id、branch 参数时） | `worktree/page.tsx:582-584`、`:616-619` |
| `MagosLanePanel`、`GitBindingPanel` | `worktree/page.tsx:590`、`:593` |
| `AppHeader`、`RightChatRail` | `AppShell.tsx:49`、`:77` |

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 群组 API 可用、project_id 非 UUID、带 worktree_id 与 branch | BranchWorkspace 置于页面顶部（`:616-619`） | 🟡 部分实现（数据来自 store，未经授权投影） |
| 加载 | Suspense 未完成 | 骨架屏 `data-testid="worktree-page-skeleton"`（`:364-366`） | ✅ 已实现 |
| 空 | 缺少 worktree_id 或 branch | 仅显示 Index 标题与说明（`:621-627`） | ✅ 已实现 |
| 错误 | 服务端投影包含不支持的生命周期状态 | 抛出 `Worktree Index 返回了不支持的生命周期状态`（`:270`） | 🟡 部分实现（用户可见错误区未核对） |
| 未授权 | 401 或 403 | 与 AuthenticatedWorktreeIndex 与群组 API 错误路径相关 | ❓ 未核实（索引组件内 401 / 403 处理） |
| 未接入 | 无群组 API provider | `data-testid="worktree-directory-unavailable"` 区块（`:578-611`） | ✅ 已实现 |
| 禁用 | 状态迁移按钮 | 按钮可点击，仅修改本地 store（`:913`） | ⬜ 未实现（无持久化校验） |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换 Project | 授权目录已加载 | 写入 selectedProject，并 replace URL（`:521`、`:525`） | URL、navStore | ✅ 已实现 |
| 点选 Worktree（导航） | 同一 Lane 下的 Worktree | 写入 lane_id、worktree_id、branch 并进入本页（`ProjectRunTree.tsx:510-514`） | URL、navStore | ✅ 已实现 |
| 切换 BranchWorkspace 页签 | 参数齐全 | 组件内切换（`BranchWorkspace.tsx:102-110`） | 组件 state | 🟡 部分实现（不写入 URL） |
| 打开任务卡 | 点选 Backlog 任务 | 打开 WorkItemDetailDrawer（`BranchWorkspace.tsx:131`、`:218-225`） | store | 🟡 部分实现（与群组页子窗口为两套实现） |
| 迁移 Worktree 状态 | 按钮可见 | 调用 `transitionWorktree`（`:913`），仅本地 | store（`frontend/src/lib/store.ts:480`） | ⬜ 未实现（不校验、不持久化） |

**数据**: 客户端 store 的 projects、worktrees、agentSessions、localRuntimes（`worktree/page.tsx:382`）；navStore（`:386-391`）；URL 参数（`:393-396`）；UUID 分支使用群组 API 索引。

**原型对照（全局外壳，来源 `docs/prototypes/2 · Branch 工作区 · 统一画布-html/Canvas.dc.html`）**:

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 顶栏 Star 标识（"S Star"） | Canvas.dc.html 顶栏 | 部分 | 标识位于左栏 `frontend/src/components/Sidebar.tsx:79-98`；顶栏无标识（`AppHeader.tsx` 无对应元素） |
| 顶栏分支切换按钮（"⎇ feat/relation-bfs ▾"） | Canvas.dc.html 顶栏按钮 | 缺失 | `AppHeader.tsx:73-79`（写死 "ACME Studio"） |
| Branch 功能页签（任务、画布、协同、沙盒、原型） | Canvas.dc.html 顶栏 nav | 部分 | `navStore.ts:128`；`AppHeader.tsx:102-125`；"协同"槽位为 NEMA Tasks（`registry.ts:580-585`） |
| "+" 添加页签按钮 | Canvas.dc.html 顶栏 nav | 部分 | 页签增删在应用矩阵抽屉 `frontend/src/components/nav/AppMatrixDrawer.tsx:60-62`；顶栏"+"按钮在 `AppHeader.tsx` 中未检索到 |
| 搜索框（"搜索 ⌘K"） | Canvas.dc.html 顶栏 | 部分 | 顶栏为按钮，打开命令面板（`AppHeader.tsx:146-154`），非输入框 |
| 用户资料菜单（"Ulysses"） | Canvas.dc.html 顶栏 | 一致 | `AppHeader.tsx:185`；`frontend/src/components/UserMenu.tsx` |
| 左栏收起态：展开导航（☰）、快捷入口（☆） | Canvas.dc.html 左侧 aside | 一致 | `Sidebar.tsx:99-108`（fold toggle）；`frontend/src/components/nav/SidebarShortcuts.tsx:114` |
| 右栏收起态：展开聊天（聊）、展开 Team（T） | Canvas.dc.html 右侧 aside | 部分 | 展开聊天 `RightChatRail.tsx:123`（"展开聊天栏"）；Team 仅在群组页右栏（`group/page.tsx:3354`） |

**与文档设计的差距**:

- FR-01-10：BranchWorkspace 不校验焦点，直接以 store 查找 Worktree（`BranchWorkspace.tsx:59`）。
- FR-01-45、FR-01-46：BranchWorkspace 无来源标识，预览与授权数据不区分（`BranchWorkspace.tsx:49-54`）。
- FR-01-31：页签不支持 URL 深链（`BranchWorkspace.tsx:55`）。
- FR-01-09：BranchWorkspace 数据入口仅在非 UUID project_id 下可达（`worktree/page.tsx:574-584`）。
- FR-01-50：顶栏无分支切换控件（`AppHeader.tsx:73-79`）。

### 4.7.2 /worktree/[id]/group

**文件**: `frontend/src/app/worktree/[id]/group/page.tsx`。该路由无独立 layout，由 `frontend/src/app/worktree/layout.tsx:18` 提供 AppShell。

**布局**:

- 顶栏: `AppHeader`（`AppShell.tsx:49`）。
- 页内单行头部 `h-[58px]`，`group/page.tsx:2603`；搜索 `:2620`。
- 左侧: 导航与 AI 更新 aside `:2629-2694`，内容为 `ProjectNavigation`（`:2630`）。
- 主区: LANE 应用导航 `nav aria-label="LANE 应用"`（`:2697-2707`）；应用内容 `:2709`起。
- 右侧: 页内 aside（`:3340`），页签 Chat / Worktree / Team（`:533`）。
- 底栏: 固定定位的群组聊天条 `data-testid="group-chat-bar"`（`:3378`）。
- 全局 `RightChatRail` 同时挂载（`AppShell.tsx:77`）。

**组件树**:

| 组件 | 位置 |
|---|---|
| `GroupWorkspacePage` | `group/page.tsx:704` |
| `ProjectNavigation`（testIdPrefix `group-project-navigation`） | `group/page.tsx:2630` |
| 任务子窗口（`role="dialog"`） | `group/page.tsx:2906` |
| CLI 面板与任务操作 | `group/page.tsx:2976-2982`、`:3026` |
| `TeamPanel` | `group/page.tsx:3354`（`data-testid="right-team-panel"`） |
| `TaskRunHistoryPanel` | `frontend/src/app/worktree/[id]/group/TaskRunHistoryPanel.tsx` |

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（授权投影） | groupProjection 为 live | 头部徽标"授权投影"（`group/page.tsx:2615-2616`）；任务按状态分组（`:2667-2685`） | ✅ 已实现（仅在宿主会话 provider 存在时可达） |
| 加载 | groupProjection 为 loading | "正在读取已授权的 Worktree Group 数据…"（`:2421`） | ✅ 已实现 |
| 空 | live 且无任务，或筛选后为空 | "当前筛选下没有任务"（`:2687`） | ✅ 已实现 |
| 错误 | 投影失败或会话失效 | role=alert，"不会回退显示本地 seed 数据"（`:2428-2430`） | ✅ 已实现 |
| 未授权 | 401 或 403 | 与错误态同一路径（`groupProjection.tsx:231-232`） | 🟡 部分实现（普通投影的 401 与 403 不区分） |
| 未接入（预览） | 无 provider | 头部"本地预览 · seed 任务已隐藏"（`:2616`）；Backlog 提示（`:2723-2725`）；聊天占位（`:3438`） | ✅ 已实现 |
| 禁用 | 无授权目标或未接通发送 | "新建任务卡"禁用（`:2720`）；聊天输入提示（`:3438`） | ✅ 已实现 |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换 LANE 应用 | 无 | 写入 `app` 并跳转（`:2699-2707`） | URL | ✅ 已实现 |
| 状态筛选 | 无 | 过滤树与 Backlog（`:1035`；筛选控件 `ProjectNavigation.tsx:137-156`） | 组件 state（navStore） | 🟡 部分实现（不作用于 AI 更新） |
| 打开任务 | 任务存在于投影 | 写入 work_item_id，打开子窗口（`:2906`） | URL | ✅ 已实现 |
| 关闭任务子窗口 | 子窗口已打开 | Escape 或关闭按钮删除查询参数（`:1293-1302`） | URL | ✅ 已实现 |
| 打开 CLI 面板 | 任务属于当前 Worktree | 写入 `cli=1`（`:2976-2979`） | URL | 🟡 部分实现（CLI 内部见其他功能） |
| 切换对话范围 | 无 | 写入 scope（`:3388-3391`，切到 GLOBAL 清空目标 `:1311`） | URL | ✅ 已实现 |
| 选择 GLOBAL 目标 | 授权投影下 GLOBAL | 勾选目标，最多 20（`:3412`） | 组件 state | ✅ 已实现（选择不提交） |
| 发送聊天消息 | 无 | 输入提示"选择授权 Worktree 后才可发送"（`:3438`） | 无前端调用（`worktreeGroupApi.ts:1156`） | ⬜ 未实现 |
| 切换右侧页签 | 无 | 切换 Chat / Worktree / Team（`:3334-3354`） | 组件 state | ✅ 已实现 |

**数据**: `useWorktreeGroupProjection`（`group/page.tsx:995`）；store 的 worktrees、projects、canvases、canvasElements、canvasConnectors；Lane 来自 store lanes（`:1000-1003`）；GLOBAL 目标来自 `listGlobalChatTargets`（`:1013`）。

**原型对照**:

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 左栏 Branch 树（Project / Lane / Worktree / Branch / 任务） | Canvas.dc.html 与 Sitemap.dc.html 任务页签 | 部分 | 树渲染 `group/page.tsx:2633-2687`；Lane 名称缺失时为"未归类" `:2641` |
| 单行顶栏与短搜索 | AGENTS.md:22 设计 | 一致 | `:2603`、`:2620` |

**与文档设计的差距**:

- FR-01-11：群组面包屑与绑定文案为固定文本（`group/page.tsx:2610`），群组投影无 lane_id（`groupProjection.tsx:112-118`）。
- FR-01-22：AI 更新面板无数据源（`ProjectNavigation.tsx:124`）。
- FR-01-40：群组子窗口为 dialog，与 BranchWorkspace 的 WorkItemDetailDrawer 为两套实现。
- FR-01-44：聊天发送未接通（`group/page.tsx:3438`；`worktreeGroupApi.ts:1156` 无调用）。
- FR-01-42：群组页右栏与全局右栏同时挂载（`group/page.tsx:3340`；`AppShell.tsx:77`）。
- FR-01-35："新建任务卡"禁用，后端无创建命令（`group/page.tsx:2720`）。

### 4.7.3 /projects/[project_id]/runs/[engineering_run_id]/worktrees/[worktree_id]

**文件**: `frontend/src/app/(app)/projects/[project_id]/runs/[engineering_run_id]/worktrees/[worktree_id]/page.tsx`（直接渲染 `RunWorkspaceShell`，`:20-21`）。

**布局**:

- 顶栏: `AppHeader`，经 `frontend/src/app/(app)/layout.tsx:51`。
- 左栏: 全局 Sidebar 与 ProjectRunTree（`frontend/src/app/layout.tsx:78-81`）。
- 主区: 页头 `Checkout 焦点`（`RunWorkspaceShell.tsx:214`）；LANE 应用页签（`:218`）；应用内容（`:221-224`）；Worktree 选择区（`:233-259`）；RunContext 详情（`:261`）。
- 右栏: 全局 `RightChatRail`（`AppShell.tsx:77`）。
- 底栏: 页内聊天范围与输入（`RunWorkspaceShell.tsx:264-266`）。

**组件树**:

| 组件 | 位置 |
|---|---|
| `RunWorktreePage` → `RunWorkspaceShell` | `page.tsx:20-21`；`RunWorkspaceShell.tsx:101` |
| `RunTaskCardsPanel` | `RunWorkspaceShell.tsx:222` |
| `RunBiPanel` | `RunWorkspaceShell.tsx:223` |
| 规范 LANE 页签集合 `RUN_APP_TABS` | `RunWorkspaceShell.tsx:75` |

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 焦点验证通过 | 页头显示 Checkout 焦点（`:214`）；Task Cards 与 BI 页签可用（`:218`） | ✅ 已实现 |
| 无效路径 | 路径参数无法构造 href | "LANE 路径无效"（`:202`） | ✅ 已实现 |
| 加载 | 会话或上下文未就绪 | 加载态（`:203-205` 区域） | ✅ 已实现 |
| 错误 | RunContext 读取失败或 scope_mismatch | role=alert "LANE 工作区暂不可用"（`:205`）；错误来源 `:129`、`:135` | ✅ 已实现 |
| 无焦点 | 仅 Project 与 Run 有效 | 显示 Worktree 选择区，不挂载 LANE 应用（`:233-259`） | ✅ 已实现 |
| 空 | 当前 LANE 无授权 Worktree | "此 LANE 当前没有已授权的 Worktree"（`:241`） | ✅ 已实现 |
| 未接入 | 服务端未开放 Task Cards 读取 | 页签禁用，不回退演示数据（`:218`、`:222`） | 🟡 部分实现（文案与禁用态存在，服务端能力判断 ❓） |
| 禁用 | 非 Task Cards 与 BI 的页签 | disabled，标注"待迁移"（`:218`） | ✅ 已实现 |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 选择 Worktree | 无焦点 | 导航到带 worktree 的规范路由（`:253-257` 区域） | 路由 | ✅ 已实现 |
| 加载更多 Worktree | 存在下一页 | 追加分页 `:257` | `listWorktrees`（`frontend/src/lib/run/runDirectoryApi.ts`） | ✅ 已实现（有界） |
| 切换 LANE 应用 | 焦点已设置 | 切换 Task Cards 或 BI（`:218`） | 组件 state | 🟡 部分实现（其余页签禁用） |
| 切换聊天范围 | 焦点已设置 | WORKTREE / GLOBAL 按钮（`:264`） | 组件 state | 🟡 部分实现（输入与发送禁用） |
| 打开 Hook 设置 | 无 | 跳转 `/settings/advanced/hooks`（`:231`） | 路由 | ✅ 已实现（有效策略投影待接入） |

**数据**: `useRunDirectory` 提供 client 与 status（`RunWorkspaceShell.tsx:102`）；RunContext 来自 `client.getRunContext`（`:124`）。

**原型对照**: 本页的 LANE 页签与规范外壳对应 Canvas 原型的 Branch 功能区域，原型的右栏收起态与 AGENTS.md "右侧默认显示聊天"不一致，以 AGENTS.md 为准（见 §8）。

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| LANE 页签 Inbox、Task Cards、Canvas、Workflow / LangGraph、BI、Plugin Apps | 设计要求（AGENTS.md:22） | 部分 | `RunWorkspaceShell.tsx:75`；启用两项（`:218`） |

**与文档设计的差距**:

- FR-01-28：规范外壳六项，仅两项可用（`RunWorkspaceShell.tsx:75`、`:218`）。
- FR-01-31：页签无 URL 深链，初值固定为 Task Cards（`:110`）。
- FR-01-10、FR-01-11：Lane 绑定信息未在页头呈现。
- FR-01-43：聊天范围按钮只改变展示态，输入与发送禁用（`:266`）。
- FR-01-47：Hook 有效策略投影待接入（`RunWorkspaceShell.tsx:230` 区域）。

### 4.7.4 /projects/[project_id]/branches/[branch_id]/runs/[engineering_run_id]/worktrees/[worktree_id]

**文件**: `frontend/src/app/(app)/projects/[project_id]/branches/[branch_id]/runs/[engineering_run_id]/worktrees/[worktree_id]/page.tsx`。

**布局**: 无页面 UI；仅服务端重定向。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 有效 | `canonicalRunWorktreeHref` 构造成功 | 重定向到规范路由（`:31`） | ✅ 已实现 |
| 无效 | 构造失败 | `notFound()`（`:29`） | ✅ 已实现 |

**交互**: 无。

**数据**: `canonicalRunWorktreeHref`（`frontend/src/lib/run/runDirectoryApi.ts`）；不使用 branch_id 参与授权。

**与文档设计的差距**: 无（FR-01-34 已满足）。

### 4.7.5 /lane/[laneId]/settings

**文件**: `frontend/src/app/(app)/lane/[laneId]/settings/page.tsx`。

**布局**: `(app)` 布局 `frontend/src/app/(app)/layout.tsx:51` 提供 AppShell；页内为标题、标签页与 Worktree 表格。

**组件树**:

| 组件 | 位置 |
|---|---|
| `LaneSettingsPage` | `page.tsx:323` |
| LanePathConfig 与路径行 | `page.tsx:63`、`:121-123` |
| 路径配置 state | `page.tsx:344` |
| 批量 Git 执行 | `executeGitOp`，`page.tsx:402-422` |

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | lane 存在 | 标题、标签页、Worktree 表格 | 🟡 部分实现（页面结构存在；测试缺失） |
| 加载 | 无 | 无加载态 | ⬜ 未实现 |
| 空 | 该 Lane 下无 Worktree | 空态文案 | 🟡 部分实现（文案位置未回读） |
| 错误 | lane 不存在 | 找不到 Lane 的提示 | ❓ 未核实（提示位置未回读） |
| 未授权 | 无 | 无授权检查 | ⬜ 未实现 |
| 未接入 | 无后端 | 路径配置为本地 state，Git 为模拟执行 | 🟡 部分实现 |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 编辑路径 | 无 | 更新 `pathConfigs` | 本地 state（`:383-384`），不持久化 | 🟡 部分实现 |
| 新增、删除路径 | 无 | 本地数组增删（`:388`、`:399`） | 本地 state | 🟡 部分实现 |
| 批量或单个 Git 操作 | 至少一个 Worktree | 打开结果弹窗，`setTimeout` 1500ms，结果由 `Math.random` 决定（`:402-422`） | 无后端调用 | ⬜ 未实现（模拟） |

**数据**: `useStore` 的 lanes、worktrees、projects、agentSessions；路径配置无 seed 值，默认空占位（`:344`）。

**与文档设计的差距**:

- FR-01-12：路径配置未持久化，批量 Git 为模拟执行（`:402-422`）。
- FR-01-03：页面未提供 Lane 创建或授权入口（创建入口在侧栏）。
- FR-01-15：页面无后端授权复验。

### 4.7.6 /lane/[laneId]（Lane 详情）

**文件**: `frontend/src/app/(app)/lane/[laneId]/page.tsx`。

**布局**: `(app)` 布局 AppShell（`frontend/src/app/(app)/layout.tsx:51`）。

**数据**: `useRunDirectory` 的 client（`:138`）；store lanes、worktrees、projects（`:139-141`）；Lane 下 Worktree 列表与挂接动作 `client.attachWorktreeToLane`（`:213`）。

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 授权目录可用 | 列出 Lane 下 Worktree，链接到 `/worktree` 与规范路由（`:264`、`:295`、`:307`） | ✅ 已实现 |
| 空 | Lane 下无已挂接 Worktree | 诚实空态，不伪造授权（`:331`） | ✅ 已实现 |
| 未接入 | 未选中 Worktree | "Lane App tabs and CLI focus open only after a Worktree is selected"（`:50`） | ✅ 已实现 |
| 测试 | — | 无页面测试文件 | ⬜ 未实现 |

**与文档设计的差距**: FR-01-03（挂接动作有前端入口，授权为项目角色）；FR-01-29（App 页签与 CLI 焦点在选择 Worktree 后才开放，位置与 AGENTS.md 所述右侧不一致）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 导航上下文 store | `frontend/src/lib/nav/navStore.ts` | ✅ 已实现 | `:75-79`、`:281-290`、`:325-327` |
| Lane / Worktree 类型 | `frontend/src/types/ids.ts` | ✅ 已实现 | `:447-455`、`:462-477` |
| 全局 store 的 lanes 与 Worktree 状态迁移 | `frontend/src/lib/store.ts` | 🟡 部分实现 | `:177`、`:447`、`:480`（仅本地） |
| 演示目录 | `frontend/src/lib/run/demoDirectory.ts`、`useFallbackRunDirectory.ts` | ✅ 已实现 | `useFallbackRunDirectory.ts:31-50`、`:59` |
| 侧栏壳层 | `frontend/src/components/Sidebar.tsx` | ✅ 已实现 | `:63-69`、`:72-108`、`:111-114` |
| 侧栏顶部切换与底部筛选 | `frontend/src/components/nav/ProjectNavigation.tsx` | ✅ 已实现 | `:40-43`、`:70-102`、`:124`、`:128-158` |
| 悬停展开的应用导航 | `frontend/src/components/nav/SidebarShortcuts.tsx` | ✅ 已实现 | `:93-124`、`:158` |
| 侧栏目录树（演示降级路径） | `frontend/src/components/run/ProjectRunTree.tsx`（`FallbackProjectRunTree`） | 🟡 部分实现 | `:216-271`（非虚拟化） |
| 侧栏目录树（认证路径） | `frontend/src/components/run/ProjectRunTree.tsx`（`AuthenticatedProjectRunTree`） | ✅ 已实现 | `:104-106`（虚拟窗口）、`:454`、`:752-768`、`:594-610` |
| 目录会话与 401 清理 | `frontend/src/lib/run/runDirectorySession.tsx` | ✅ 已实现 | `:45-50`、`:76-81`、`:109` |
| 目录 API 与 Lane 规范 href | `frontend/src/lib/run/runDirectoryApi.ts` | ✅ 已实现 | `:743`（列表）、`:750`（创建）、`:801`、`:821`、`:1101-1107` |
| `/worktree` 页面 | `frontend/src/app/worktree/page.tsx` | 🟡 部分实现 | `:167-170`、`:270`、`:393-396`、`:530-536`、`:574-584`、`:913` |
| 群组工作区 | `frontend/src/app/worktree/[id]/group/page.tsx` | 🟡 部分实现 | `:628-642`、`:2603-2730`、`:2906`、`:3340-3470` |
| 群组投影 | `frontend/src/lib/group/groupProjection.tsx`、`worktreeGroupApi.ts` | ✅ 已实现 | `groupProjection.tsx:112-118`、`:179-245`；`worktreeGroupApi.ts:1156`（无调用） |
| BranchWorkspace | `frontend/src/components/run/BranchWorkspace.tsx` | 🟡 部分实现 | `:34-40`、`:49-59`、`:92`、`:139`、`:223`（无测试文件） |
| 规范 LANE 外壳 | `frontend/src/components/run/RunWorkspaceShell.tsx` | 🟡 部分实现 | `:75`、`:109-138`、`:218-224`、`:266` |
| 规范路由页与旧路由重定向 | `frontend/src/app/(app)/projects/...` | ✅ 已实现 | canonical `page.tsx:20-21`；legacy `page.tsx:24-31` |
| Lane 设置页 | `frontend/src/app/(app)/lane/[laneId]/settings/page.tsx` | 🟡 部分实现 | `:323`、`:344`、`:402-422`（无测试） |
| Lane 详情页 | `frontend/src/app/(app)/lane/[laneId]/page.tsx` | 🟡 部分实现 | `:50`、`:138-141`、`:213`、`:264-331`（无测试） |
| 团队面板 | `frontend/src/components/team/TeamPanel.tsx` | 🟡 部分实现 | `:73-78`、`:100-104`、`:128`、`:209` |
| 聊天右栏 | `frontend/src/components/chat/RightChatRail.tsx`、`frontend/src/lib/chat/chatStore.ts` | 🟡 部分实现 | `RightChatRail.tsx:53-60`、`:96`、`:227-262`；`chatStore.ts:150` |
| 顶栏 | `frontend/src/components/AppHeader.tsx` | 🟡 部分实现 | `:35`、`:73-79`、`:102-125`、`:146-154`、`:185` |
| 画布范围选择器 | `frontend/src/components/canvas/CanvasScopeSelector.tsx` | ✅ 已实现 | `:32`、`:88`、`:93`、`:99` |
| 看板面包屑 | `frontend/src/app/(app)/kanban/page.tsx` | ✅ 已实现 | `:189-190`、`:466-472`、`:704-706` |
| 侧栏宽度变量与布局根 | `frontend/src/app/globals.css`、`frontend/src/app/layout.tsx` | ✅ 已实现 | `globals.css:56`、`:60`、`:66`；`layout.tsx:78-81` |
| Lane 后端表与迁移 | `crates/worktree-service/migrations/2026-11-20-lane.sql` | 🟡 部分实现 | `:16-33`、`:54`（未登记进 `db/migrations`） |
| Lane 后端路由 | `crates/star-api-rest/src/group_api/worktrees.rs` | ✅ 已实现 | `:221-256`、`:1547-1911`、`:1510` |
| Lane 域仓储与服务 | `crates/domain-project/src/lane.rs` | ✅ 已实现 | `:240`、`:374`、`:518`、测试 `:611-720` |
| Lane PG 仓储 | `crates/worktree-service/src/lane_repository.rs` | 🟡 部分实现 | `:110`（未接入迁移链） |
| Worktree 域聚合与状态机 | `crates/domain-worktree/src/lib.rs` | 🟡 部分实现 | `:63-97`、`:137-181`、`:189-232`、`:511-555`、`:616` |
| 上下文编辑与 Fork | `crates/domain-worktree/src/edit.rs` | 🟡 部分实现 | `:20-21`、`:182-192`、`:290-316`、`:447-465` |
| 线上 Worktree 投影与 RLS | `db/migrations/2026-09-16-worktree-canvas-worktree.sql` 等 | ✅ 已实现 | `:22-52`、`:61-65` |
| 线上 REST 创建与读取 | `crates/star-api-rest/src/routes/worktrees.rs` | 🟡 部分实现 | `:84-88`（随机 ID，内存服务） |
| 线上归档与 owner 管理计划 | `crates/star-api-rest/src/group_api/worktrees.rs` | ✅ 已实现 | `:233-239`、`:553`、`:597`、`:870`、`:475` |
| 群组 API 挂载 | `crates/star-api-rest/src/group_api.rs` | ✅ 已实现 | `:441-465`（setter）、`:797`、`:809-812` |
| 认证中间件 | `crates/star-api-rest/src/middleware/auth.rs` | 🟡 部分实现 | `:23-29`（全局 pass-through）；`auth/oauth/middleware.rs:152`、`:209`（`AuthenticatedUser`） |
| FileSession 核心 crate | `crates/star-file-session/` | ⬜ 未实现 | 路径不存在于基线 |
| FileSession REST | `crates/star-api-rest` | ⬜ 未实现 | 无 file-sessions 路由 |
| `star session` CLI | `crates/star-cli/src/commands/` | ⬜ 未实现 | 无 session 模块 |
| argo-core 调用参数构造 | `crates/argo-core/src/model.rs` | 🟡 部分实现 | `:242-256`（无生命周期） |
| IDE 文件编辑工作区（相邻能力） | `frontend/src/components/ide/IdeFileWorkspace.tsx` | ✅ 已实现（相邻，非 FileSession） | 文件存在于基线 |
| Monaco 实例暴露（相邻能力） | `frontend/src/components/editor/MonacoEditor.tsx` | 🟡 部分实现 | `:104-105`、`:380` |
| 底部 dock 终端 | 无 | ⬜ 未实现 | `z-[35]` 检索无命中 |
| 右键菜单组件 | 无 | ⬜ 未实现 | 检索无 ContextMenu |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| Lane 迁移未登记进 `db/migrations` 迁移链（`crates/worktree-service/migrations/2026-11-20-lane.sql` 文件头） | 生产库中 Lane 表与绑定表是否存在不可确定；创建接口可能返回内部错误 | 把迁移登记进迁移链并在 CI 中执行；补 Lane 服务的集成测试 |
| 三套 LANE 应用集（BranchWorkspace 5、群组页 8、规范外壳 6）并存 | 同一 Lane 在不同入口看到不同功能，用户无法确定权威入口 | 以 AGENTS.md:22 的五项为唯一集合，群组页与规范外壳收敛到同一组件 |
| LANE 应用页签位置（主区顶部）与 AGENTS.md 所述右侧 App tabs 不一致 | 页签的位置与 CLI 焦点的关系不清 | 按 AGENTS.md:22 调整位置，或更新 AGENTS.md 的位置描述并在 §8 注明裁决依据 |
| 群组面包屑与绑定文案为固定文本（`group/page.tsx:2610`）；群组投影无 lane_id（`groupProjection.tsx:112-118`） | 绑定状态不真实，"未绑定"无法依据服务端事实显示 | 群组投影加入 Lane 绑定字段，替换固定文案 |
| BranchWorkspace 直接读 store，无来源标识，无焦点校验，写死 reporterId 与 canvas-001（`BranchWorkspace.tsx:59`、`:139`、`:223`） | 预览数据可能被当作授权数据；报告人与画布目标不随会话变化 | 改为读取授权投影或显式标注预览；reporterId 来自会话；画布目标来自 Lane 上下文 |
| 聊天发送未接通（`group/page.tsx:3438`；`worktreeGroupApi.ts:1156` 无调用） | 对话范围与目标选择无法产生效果 | 接入 `submitScopedChatMessage` 与 transcript 读取，提交时复验授权 |
| Lane 设置页批量 Git 为模拟执行（`page.tsx:402-422`） | 用户看到的 Git 结果不是真实结果 | 接入真实 Git 执行端点，或隐藏入口并显示未接入状态 |
| Lane 设置页路径配置未持久化（`page.tsx:344`） | 刷新即丢失 | 为路径配置增加存储与后端接口 |
| 侧栏 scope 无控件（FR-01-17） | 用户无法在 main 与 project 之间切换 | 在 ProjectNavigation 增加控件，或删除该状态 |
| 底部状态筛选不作用于导航树与 AI 更新（FR-01-22） | 与 AGENTS.md 所述"共用筛选"不一致 | 导航树与 AI 更新读取 `taskStatusFilter` |
| AI 更新面板无数据源（`ProjectNavigation.tsx:124`） | AI 更新页签仅为占位 | 接入事件流或 transcript；按时间倒序展示 |
| 全局右侧聊天默认折叠（`RightChatRail.tsx:53`） | 与 AGENTS.md 所述"右侧默认显示聊天"不一致 | 默认展开，或更新 AGENTS.md 的描述并在 §8 注明裁决依据 |
| 群组页右栏与全局右栏同时挂载（`AppShell.tsx:77`；`group/page.tsx:3340`） | 聊天入口分散，视觉与快捷键重复 | 群组页隐藏全局栏，或收敛为一个右栏，并做渲染核对 |
| 默认部署不挂载群组 API provider（`frontend/src/app/layout.tsx:78`；`providers.tsx:53-62`） | 群组页只能预览，BranchWorkspace 读取通常为空的 store | 明确 Web 版会话注入方式；未接入时以显式空态替代 store 回退 |
| 授权 401 与 403 在群组投影中不区分（`groupProjection.tsx:231-232`） | 用户指引相同 | 按状态码分别给出处理提示 |
| Worktree 状态词表三套（域 17 名、线上 7 值、前端 17 值） | 同一 Worktree 在 API、画布、索引中的状态名不一致；索引对线上 running 等值抛错（`worktree/page.tsx:270`） | 以 §7.1 确定聚合状态名，写出域状态到线上投影的显式映射，前后端共用一份枚举并加契约测试 |
| 前端迁移按钮只改本地状态（`frontend/src/lib/store.ts:480`；`worktree/page.tsx:913`） | 用户操作不持久化、不校验 | 接入后端迁移端点，或在接入前隐藏按钮 |
| 线上创建不经域聚合，生产 `POST /api/v1/worktrees` 使用随机 ID 且只写内存（`routes/worktrees.rs:84-88`） | 返回实体不对应真实上下文，且不落库 | 要求调用方提供真实上下文，写入持久化层 |
| 迁移表与 §7.1 边集不一致；Blocked、Conflicted、Abandoned 无出边（`lib.rs:145-172`） | 冲突与阻塞无法离开；§7.1 的 CONFLICTED→ASSIGNED、ABANDONED→ARCHIVED 无法到达 | 按 §7.1 补边，或以代码为准更新 §7.1 并为每条边补单元测试 |
| abandon 绕过迁移表（`lib.rs:966-972`） | 任意非终态可放弃，与注释不一致 | 确定允许放弃的来源状态集合，让 abandon 调用 `check_status_transition` |
| Completion Gate 七项与 Isolation 九项无实现（`lib.rs:356`、`:359`） | READY_FOR_REVIEW 进入前没有门禁 | 定义检查结果的输入接口，在 `transition_status` 前校验 |
| 观测分级与自动 STALE 缺失（`lib.rs:242-266`、`:903`） | 过期观测无法区分；失联不进入 Stale | 实现 Staleness 计算，由定时任务触发 Ready、AgentRunning→Stale |
| Reconciliation 缺失，Stale→Ready 直接写入（`lib.rs:905-907`） | 重连时偏差被静默覆盖，违反 INV-WT-05 | 实现 Desired 与 Observed 比对与偏差记录 |
| 线上表存储本地 path（`2026-09-16-worktree-canvas-worktree.sql:22`；`pg_worktree_service.rs:203`） | 与 INV-WT-04 相反 | 表改存不透明引用，路径只由 Local Runtime 解释 |
| 线上 runtime_id 可空（`2026-09-29-worktree-group-phase-2b.sql:55`） | 数据库不保证 INV-WT-03 | 创建路径强制非空，为既有行给出回填策略 |
| 生命周期 provider 注入点无实现（`group_api.rs:441-465`） | 线上 Run 内创建返回不可用 | 确定唯一写入路径并实现 provider |
| 归档时点冲突（§7.1 的 90 天与 30 天） | 归档行为不确定，无定时任务 | 确定唯一规则并实现定时任务 |
| FileSession 无实现（FR-01-90 至 FR-01-96） | 文件会话功能不可用 | 完成挂载层级裁决后，按目标设计建立 `crates/star-file-session` 与存储端口，先实现创建与列出 |
| FileSession 挂载层级未裁决（Worktree 双入口与 AGENTS.md:22 的 Project → Lane → Worktree → Branch 不一致） | UI 入口、API 位置与权限继承无法定型 | 以 AGENTS.md:22 为当前规范作出裁决并记入 §8 |
| FileSession 状态集合（目标六态与 01 文档的 Active、Paused、Archived、Deleted 不一致；`cancelling` 中间态） | 客户端与服务端状态解析不一致 | 统一为六态，裁决中间态是否持久化 |
| 适配器无契约代码（FR-01-92、FR-01-93） | 调用参数构造无生命周期 | 定义 AgentAdapter 端口，决定 argo-core 构造器的去向 |
| 认证中间件为 pass-through（`crates/star-api-rest/src/middleware/auth.rs:23-29`；`lib.rs:143`） | FileSession 路由上线前不具备真实身份 | 替换全局中间件或在挂载前确认路由级认证覆盖 |
| 布局缺口：底部 dock 缺失；群组聊天条 232px 偏移硬编码（`group/page.tsx` 聊天条附近） | INV-LAYOUT-02、03 仅部分满足 | 新建 dock 使用 `left: var(--sidebar-w)`；群组聊天条偏移改为由变量派生 |
| 无 CodeLens provider、无文件树右键菜单（FR-01-99、FR-01-100） | 文件会话入口不可用 | 注册 CodeLens provider，建立文件树上下文菜单 |
| 布局验收断言缺失（FR-01-103） | 层级回归无法被自动发现 | 增加 z-index 与 computed-style 的 e2e 断言 |
| 原型差异：顶栏无 Star 标识，标识在左栏（`Sidebar.tsx:79-98`） | 与原型顶栏布局不同 | 按原型定位标识，或更新原型与 AGENTS.md 的布局描述并在 §8 注明裁决依据 |
| 原型差异：顶栏分支切换按钮缺失（`AppHeader.tsx:73-79` 写死 "ACME Studio"） | 原型的分支上下文无控件 | 增加分支切换与上下文参数 |
| 原型差异："协同"页签指向 NEMA Tasks（`registry.ts:580-585`），原型指向协同 | 标签名称与目标模块不一致 | 默认集合改为 collaboration 或更名，与原型一致 |
| 原型差异：顶栏搜索为按钮而非输入框（`AppHeader.tsx:146-154`） | 与原型搜索框交互不同 | 按原型增加输入框，⌘K 快捷键保留 |
| 原型差异：右栏收起态的 Team 入口缺失（Team 仅群组页右栏，`group/page.tsx:3354`） | 全局栏无 Team 快捷入口 | 按原型在收起态增加 Team 入口 |
| 原型差异：Sitemap 所列下线路由 `/chrono-vibe`、`/terminal-stack-demo` 仍有页面文件且无重定向（`frontend/src/app/chrono-vibe/page.tsx`、`frontend/src/app/terminal-stack-demo/page.tsx`；`redirects.ts` 无对应条目）；`/wasm-demo` 页面路径在基线不存在 | 旧链接不会重定向到新界面 | 为两条路由增加重定向并删除页面文件；`/wasm-demo` 记为 🗑 已退役 |

## 7. 验收与测试

### 7.1 现有测试

| 测试文件 | 覆盖内容 | 位置 |
|---|---|---|
| `frontend/src/lib/nav/__tests__/navStore.test.ts` | 默认值、页签与侧栏、fold / scope / selectedProjectId、持久化键、迁移 | 用例名见文件内 |
| `frontend/src/components/canvas/CanvasScopeSelector.test.tsx` | 三级范围选择器：默认值、联动过滤、切换 Project 清空、未归类 Worktree | 用例 1-8 |
| `frontend/src/components/run/ProjectRunTree.test.tsx` | 切换 Project 清空 Worktree 焦点；展开与键盘导航；blocked 时不渲染 seed 目录 | 文件内用例 |
| `frontend/src/components/__tests__/SidebarProjectWorktreeNavigation.test.tsx` | Worktree 控制中心位于 Home 区；Run Worktree 行的生命周期与绑定信息 | 文件内用例 |
| `frontend/src/components/run/RunWorkspaceShell.test.tsx` | 未聚焦时仅显示目录选择；Worktree 选择器分页与行数预算；验证焦点后显示 LANE 应用 | 文件内用例 |
| `frontend/src/lib/group/__tests__/groupProjection.test.tsx` | 无 provider 时仅预览；代际替换后的迟到 401 不覆盖新会话；无会话时拒绝回退 seed；拒绝跨 Project 的 GroupContext | 文件内用例 |
| `frontend/src/app/providers.test.tsx` | 会话代际切换 | 文件内用例 |
| `frontend/src/lib/run/runDirectorySession.test.tsx`、`useFallbackRunDirectory.test.ts`、`demoDirectory.test.ts` | 会话状态、401 清空、演示目录注入与 real-mode 不注入 | 文件内用例 |
| `frontend/src/components/nav/ShortcutButtons.test.tsx`、`frontend/src/lib/nav/__tests__/subNavRegistry.test.ts` | 快捷按钮与子导航注册 | 文件内用例 |
| `frontend/src/components/team/TeamPanel.test.tsx` | 团队面板的降级与动作禁用 | 文件内用例 |
| `frontend/e2e/worktree-canvas.spec.ts`、`frontend/e2e/worktree-creation-flow.spec.ts` | 面向画布与 MSW 接口的 Worktree 端到端 | 文件内用例 |
| `crates/domain-worktree/src/lib.rs` 测试模块 | 迁移合法与非法路径、终态、跨 tenant、assign 需 Ready、观测需 Local Runtime、status independence（`:1587`）、lane 挂接（`:1658`） | `lib.rs:1019-1690` 附近 |
| `crates/domain-worktree/tests/integration_test.rs` | 创建、读取、迁移、assign、观测、abandon、跨 tenant、detect_conflicts、heatmap | 文件内用例 |
| `crates/domain-project/src/lane.rs` 测试模块 | 无远端创建（`:611`）、manager 角色（`:629`）、跨 tenant（`:645`）、非法名与重复（`:656`） | 文件内用例 |
| `crates/star-api-rest/tests/lane_endpoints.rs` | 401 / 403 / 400 路由判定；路由挂载（`:223`）；`#[ignore]` 的 PostgreSQL 测试 | 文件内用例 |
| `crates/star-api-rest/src/group_api/worktrees.rs` 测试模块 | 归档门禁、Git 锁观测、outbox 事实、请求哈希、owner 不产生归档事件（`:1845`）、未变化计划保持版本（`:1866`） | `:1517-1866` |

**无测试**: `frontend/src/components/run/BranchWorkspace.tsx`、`LaneContextMenu.tsx`、`BranchLinker.tsx`、`RuntimeSwitcher.tsx`，以及 Lane 详情页与 Lane 设置页。

### 7.2 验证范围

- 本功能的核对为静态读取与检索，未运行上述测试；表中仅确认测试文件与用例名称存在。
- 已可由静态证据支持的内容：导航上下文字段与切换规则（FR-01-05 至 FR-01-08）、Canvas 范围选择器级联规则、规范外壳焦点门控、路由与重定向、投影状态机、迁移表与 status independence、线上管理计划的版本校验。
- 未验证：认证路径下 Lane 层级的端到端行为；群组页在宿主会话存在时的端到端行为；URL 深链与 store 同步的端到端行为；Lane 创建、挂接与授权的端到端行为；`domain-worktree` 与 `star-api-rest` 测试在 PostgreSQL 上的结果。

### 7.3 验收场景（来自 Worktree 设计 §10）

| 场景 | 状态 | 证据或缺口 |
|---|---|---|
| 创建 Worktree 必带 Runtime，`runtime_id` 为空时返回 422 WT-001 | ⬜ 未实现 | 无 WT-001；nil 返回 `RuntimeRequired`（`lib.rs:790`）且无 HTTP 映射 |
| 17 状态严格迁移：CREATED→READY 成功，CREATED→MERGED 返回 409 WT-002 | 🟡 部分实现 | 非法迁移拒绝（`lib.rs:175-178`）；CREATED→READY 不是代码中的合法边（代码为 Created→Initializing） |
| Completion Gate 七项未通过返回 409 WT-003 | ⬜ 未实现 | FR-01-61 |
| 跨 Worktree 读取 local_path_reference 返回 403 SEC-006 | ⬜ 未实现 | FR-01-59、FR-01-62 |
| 5 分钟前的观测标记 Possibly Stale | ⬜ 未实现 | FR-01-70 |
| Worktree 状态独立于 WorkItem | ✅ 已实现 | FR-01-57（测试 `lib.rs:1587`） |

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `F01-nav-project-lane.md` | 导航层级与上下文字段、Lane 实体与 Worktree.lane_id、侧栏树双路径、URL 深链、Canvas 范围选择、Lane 设置页、测试清单 | 状态多数已变化（认证路径已渲染 Lane 层；Lane 创建与后端路由已存在；看板面包屑已读取 navStore；演示标识已存在）；Lane 设置页批量 Git 为模拟；路径与行号已变 | 需求编号与设计意图采用；状态以基线代码为准并逐条重新核对 |
| `F02-branch-workspace.md` | 三条工作区路由、LANE 应用集、群组页投影与状态机、对话范围、右栏、顶栏页签、测试清单 | 群组页、BranchWorkspace、RunWorkspaceShell 的行号与部分状态已变（群组页 `:2603` 单行顶栏已存在；Team 为宿主 API 读取加预览降级）；聊天发送仍未接通；AI 更新仍为占位 | 需求编号与目标设计采用；状态以基线代码为准；LANE 应用集以 AGENTS.md:22 的五项为目标 |
| `F03-worktree-domain.md` | Worktree 聚合、17 状态与迁移表、端口、线上投影与 RLS、管理计划、差距清单 | 迁移边数为 23（`lib.rs:145-172`）；`lane_id` 与 `attach_to_lane` 已存在（`lib.rs:200`、`:527`、`:850-872`）；其余主要状态结论与基线一致；前端词表已变为另一组 17 值 | 不变量与端口职责采纳为需求；返回类型以代码为准；线上 schema 以表名为准；spec 的 `worktree.*` schema、事件、WT 错误码记为 ⬜ |
| `F12-file-session.md` | FileSession 需求、概念、数据模型、CLI 与 REST 形态、端口、状态机、权限、差距清单 | 状态基本仍为 ⬜；相邻能力（IDE 工作区、CLI 会话、Monaco 实例）如其所述存在；认证中间件仍为 pass-through（`middleware/auth.rs:23-29`） | 目标设计与需求编号采用；挂载层级待裁决，以 AGENTS.md:22 为当前规范作为裁决依据；状态集合采用六态 |
| `AGENTS.md` 第 0 节"产品导航、命名与 Worktree 管理硬约束"（`AGENTS.md:22`） | 左栏顶部目录与 AI 更新切换、底部状态筛选、纵向应用导航悬停展开、单行顶栏与短搜索、右侧默认聊天与 Worktree 状态默认折叠、Team 统一管理、Lane 本地创建与授权、Lane App 页签集合、Hook 入口、未接入状态 | 与代码的差异见 §3 与 §6（右侧 App tabs 位置、右栏默认、Lane 页签集合数量） | 作为目标设计的接受来源；代码为当前状态的依据 |
| `docs/prototypes/2 · Branch 工作区 · 统一画布-html/Canvas.dc.html`、`README.md` | 顶栏（分支按钮、Branch 功能页签、搜索、用户）、左右收起态 | 分支按钮缺失；"协同"指向不同；右栏收起态与 AGENTS.md 不一致 | 外壳元素纳入 §4.7.1 的原型对照；右栏收起态以 AGENTS.md 为准（AGENTS.md 为已接受规范） |
| `docs/prototypes/2 · Branch 工作区 · 统一画布-html/Canvas.dc.html` 的画布图层、代码节点、游戏化、IPA 层 | 画布内容与 Agent 节点 | 属于画布相关功能 | 不纳入本功能，记为范围外 |
| `docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html`、`README.md` | 任务页签的页面列表、左栏底部全局组（收件箱、Agent 中心、分析）、顶栏搜索、可添加页签（验证、BI、插件）、下线页面 | 全局底部组与代码一致（`registry.ts:695` 的 home-personal 与 utility）；下线页面仍有部分页面文件 | 与 G01 相关的条目纳入 §6 原型差异；Agent 中心、收件箱等页面内部归其他功能 |
| 代码（基线 68ac4b8f）：`frontend/src/`、`crates/`、`db/migrations/`、`crates/worktree-service/migrations/` | 当前实现与状态的唯一依据 | 与所有源文档的描述以代码为准 | 状态判定依据 |
| `frontend/src/components/AuthenticatedWorktreeIndex.tsx`、`GitBindingPanel.tsx`、`MagosLanePanel.tsx` | `/worktree` 的 UUID 分支与绑定面板的存在 | 内部实现属于 Project Worktree Index，范围外 | 仅记录挂载点 |
| `frontend/src/app/worktree/chat/page.tsx` | 聊天页 | 属于聊天功能 | 不纳入本功能 |
| 设计文档中被转引的 ADR-0039、ADR-0052、file-session-management 系列、WBS-LANE-WORKSPACE-001、plan-016 | 目标设计与决策背景 | 未逐一读取；其内容经 F01、F02、F03、F12 转引 | 仅作为目标设计参照，状态以代码为准，不作为事实来源 |

