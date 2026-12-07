/*
@cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md"})
@endcypher
*/
# WBS-LANE-WORKSPACE-001 — Lane 工作空间收敛与授权上下文统一

> 当前版本：v1.23（2026-12-07）。Phase 10 设计与独立复核完成，实施进行中；完整 owner/storage/Runtime/UI 验收与 AC-MM-01..08 仍 OPEN/NOT_RUN。用户确认 user-global 维持 actor scope，RLS 锚点固定为 Identity owner 提供的不可变 personal/home tenant；team context/membership/JWT claim 不授权，每次访问仍需 actor-specific current authorization。dev@e3204e55 已包含 star-memory anchor contract validation（10/10 package tests）及 Identity owner home-tenant anchor/catalog guard（focused 7/7；adapter all-targets 42 passed、9 DB tests ignored）；migration 只做静态预检，未 apply。adapter manifest edge 已集成，Cargo.lock 仍待处理。Memory PG owner/currentness receipts/storage/RLS/grants/KMS/profile/Runtime/UI 与 AC-MM 仍 OPEN/NOT_RUN。Phase 11 Google 多租户已有 Rust/PG/frontend 代码切片并通过定向编译；Google verifier 单测 6/6 通过。2026-12-07 源码审计确认 account/tenant 全生命周期、统一 provider currentness、platform-grant 写接口和最小权限 DB runtime grants 尚未实现/验收；Project canonical owner currentness API 也未接通。新增 FR-GTA-014..018、AC-GTA-14..18 与 T-071..T-075 仅定义需求和测试，不代表能力已实现；全部 AC、目标 DB/RLS/OAuth/browser 与跨域隔离门仍 OPEN/NOT_RUN。

日期: 2026-11-15 · 触发: 用户 8 大部分需求 (产品导航/Lane 上下文、工作空间布局、看板收敛、
Canvas 关系图、聊天/状态/Team、会话授权、状态可读性、实施验收)

## 0. 调查结论 (实际实现与数据, 2026-11-15 实测)

| 项 | 现状 | 差距 |
|---|---|---|
| 导航层级 | ProjectRunTree 渲染 Project→(fallback 默认LANE)→Worktree→Branch 四层; Sidebar 注释仍写 "Engineering Run" | Lane 未统一命名; 无 Lane 数据模型 |
| 数据类型 | `Worktree` 无 `lane_id`; 无 `Lane` interface; store 无 `lanes` 集合 | 需补 Lane 本地实体 + Worktree.lane_id |
| 导航状态 | navStore 仅 `selectedProjectId` | 缺 selectedLaneId/selectedWorktreeId/selectedBranch |
| Worktree 页 | 1279 行: AuthorizedProjectSelector(授权目录) + GitBindingPanel + BranchWorkspace + 17 状态机 | 授权上下文已有雏形, 需接 Lane 选择 |
| Branch 中央应用 | BranchWorkspace 5 tabs: tasks/agents/validation/nema/canvas | 需求 = Lane 级: Backlog/Sprint、Canvas、Workflow/LangGraph、BI/Benchmark、Plugins |
| 任务卡入口 | /work-item/[id] 子页面 + WorkItemDetailDrawer 两套并存 | 需求 = 同一个可关闭子窗口 |
| 看板 | 独立 /kanban 页 + BranchWorkspace tasks 双套; 列内创建/拖动/增删/重命名已接线 (2026-11-15) | 需收敛为一套 + 数据来源标识 |
| Canvas | /canvas/[id] 3 标签 + /canvas/worktree-graph 5 视图 (2026-11-15 已互链) | 需经 Worktree 上下文访问 + 任务卡链接 |
| 聊天 | RightChatRail 全局折叠栏(默认展开=聊天); SideChatPanel task/global 双 scope | 底栏需 WORKTREE/GLOBAL 范围选择 + 当前范围标识 |
| 会话/授权 | AuthorizedProjectSelector + AuthorizedProjectDirectoryState 存在; 401/403 区分未验证 | 需按需求六核对 |
| mock 数据 | seed.ts deterministic mock (产品约束: preview/live 双模式, 本地 DB 基本为空) | 正式视图需标识数据来源; 未授权操作禁用 |
| 实施状态 | Phase 1 ✅ 462260e8 · Phase 2.1/2.2/2.4/2.5(部分) ✅ cfbfe4c5+304f3ce5 · Phase 3.2 ✅ cf48593b · Phase 4.1/4.3 ✅ 304f3ce5 · Phase 5.2/5.3/5.4 ✅ 304f3ce5 · Agent并入Canvas ✅ 7b129089 · IM1.0 改造 ✅ 95afa636 · 1b 创建栏 ✅ 9187f43d | 剩余: 2.3(部分)/2.5(部分)/3.1/3.3/3.4/4.2/4.4/5.1/5.5/6.x/7.x/8.2 |

## 0.1 当前代码与要件对账 (2026-12-03)

核对基线：当前工作区 `codex/wbs-lane-gates-20261203@be369d4`；此前 v1.8 的 `dev@d3fba242` 同步记录见修订历史。对照 `AGENTS.md §0`、[要件总索引](../../requirements/README.md)（整理日期 2026-11-24）、统合需求 v7.09 与[基本设计总索引](../../basic-design/README.md)。以下是源码与文档对账，不是本轮测试或目标环境验收；本轮未运行测试、数据库、部署或性能检查。

| 要件/工作包 | 当前源码证据 | 状态与下一步 |
|---|---|---|
| Project → Lane → Worktree → Branch 管理 | `ProjectRunTree` 提供 P▸L▸W▸B 管理入口。服务端模式的 Lane 创建调用认证目录客户端；`create_lane` 按当前 Project 成员绑定、`project:write` scope 和管理员角色校验，Lane 行本身不要求远端 Repository/Branch。 | **源码已接线，验收 OPEN/NOT_RUN。** 服务端弹窗不创建 Project/Worktree。Lane 编辑提交当前只在弹窗显示“服务端模式请使用 Lane 详情页编辑服务端元数据。”提示并返回；该回调不导航、不调用服务端更新。Lane Detail 路径及实际更新能力需单独核验，不能记为已完成跳转/编辑。仍需验证当前 Project 选择、Lane 列表/修改/授权撤销、Worktree attach 与真实 owner/目标 DB。内部 `engineering_run` 契约仍作兼容层，不据 UI 改名推定已迁移。 |
| IDE 1.0 文件工作区 | `/remote/files/[id]` 可切换目录浏览与 `IdeFileWorkspace`；页面把 NEMA task 文件引用传给工作区。`probeKernel` 默认关闭，编辑面板仅在内核连接后显示。 | **仅有 UI/预览源；Worktree 文件桥接仍是未批准提案（OPEN/NOT_RUN）。** 当前代码未证明此入口固定获授权 Worktree或执行文件桥接。`SRS-NEMA-001` 的 `FR-NM-001` 仅描述 `.nema` sidecar → task card，不是授权 Worktree file bridge 的需求或验收。Phase 9 的候选边界不得视为批准或实施授权。 |
| Team 工作区 | `TeamPanel` 已接入 Worktree Group 页面；Worker/Router 当前显示为预览常量，调度动作禁用，Runtime 未接入时标注预览。 | **入口与诚实未接入状态存在；Team 投影和控制通道 OPEN。** 不把预览行计为 Runtime/小队管理验收。 |

代码定位：`frontend/src/components/run/ProjectRunTree.tsx`、`ProjectHierarchyManagerModal.tsx`、`frontend/src/lib/run/runDirectoryApi.ts`、`crates/star-api-rest/src/group_api/worktrees.rs`、`frontend/src/app/remote/files/[id]/page.tsx`、`frontend/src/components/ide/IdeFileWorkspace.tsx`、`frontend/src/components/team/TeamPanel.tsx`。

## 1. 分阶段计划

### Phase 1 — Lane 命名与导航上下文 (P0, 本 session 实施)
- [x] 1.1 Sidebar/i18n 注释与文案 "Engineering Run" → "Lane" (runDirectory 段落保留 fallbackLane 语义)
- [x] 1.2 store 加 `lanes` 集合 + `Lane` 类型 (本地可建/授权/列出, 无远端身份); Worktree 补 `lane_id?`
- [x] 1.3 navStore 加 selectedLaneId/selectedWorktreeId/selectedBranch + 深链同步
- [x] 1.4 ProjectRunTree 四层渲染 Lane 真实数据 (fallback 目录可点选)
- [x] 1.5 选择 Worktree 后统一授权上下文: 面包屑/中央应用/任务详情/CLI checkout 焦点同一上下文; 绑定信息缺失显式显示"未绑定"状态
- [◐] 1.6 P-L-W-B 管理弹窗已接入 Project/Lane/Worktree/Branch 四页签；Lane 服务端创建使用授权目录 API，Lane 不依赖远端 Branch。弹窗在服务端模式下不创建 Project/Worktree；提交 Lane 编辑时只显示“服务端模式请使用 Lane 详情页编辑服务端元数据。”提示后返回，不导航或更新。Lane Detail 的服务端编辑链路及当前 Project 选择、授权目录、真实 owner/目标 DB 验收仍 OPEN/未复跑。

### Phase 2 — 工作空间布局整合 (P0/P1)
- [x] 2.1 BranchWorkspace tabs → Lane 级中央应用: Backlog/Sprint、Canvas、Workflow/LangGraph、BI/Benchmark、Plugins
- [x] 2.2 Project 左栏共用顶部目录 / AI 更新页签和底部状态标签；Group 投影的 Branch 任务使用相同状态筛选。右边缘提供可配置的应用快捷导航。
- [ ] 2.2a 将 AI 更新页签接到授权事件流。当前显示未接入状态。
  - 2026-11-20 回归：侧栏、移动目录、目录树、导航状态和任务卡的 6 个 Vitest 文件通过 61 项测试。覆盖页签保留、共享筛选、悬停进入快捷菜单、钉选与移除及触屏打开。
- [x] 2.3 任务卡统一可关闭子窗口 (3cc5b6b7: kanban 4 处 push → Drawer; /work-item 路由残留不再作入口)
- [x] 2.4 Project Worktree Index 定位文案完成 (304f3ce5, wt-finish lane: 跨 Lane/Worktree/Branch 汇总入口语义)
- [x] 2.5 closeTaskCard 验收通过 — 切换 Worktree 上下文验证仍缺 (backlog)

### Phase 3 — Backlog/Sprint/看板收敛 (P1)
- [ ] 3.1 独立 /kanban 与 BranchWorkspace Backlog 合并为一套 (保留列内创建/拖动/列增删重命名)
- [ ] 3.1a 缺陷管理并入 Lane Backlog：`dev@df672de7` 已打开统一任务抽屉，但 Bug 默认类型尚未传入抽屉模式，创建仍为本地 store；缺陷分页/部分失败、授权范围、真实扩展字段和独立验证未闭环。详见 `docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` §7.1。
- [x] 3.2 kanban 预览数据标识 (cf48593b) + 聊天未接入禁用写入 (591915cb) — kanban 写操作授权禁用仍缺 (backlog)
- [ ] 3.3 创建/移动/刷新/状态变更身份与上下文一致性验证
- [ ] 3.4 失败提示 + 草稿保留; 授权失败不重放写操作

2026-11-23 验收：`ddb0b6a6` 四组前端测试 37 项通过；看板 5 项使用 NEMA WASM 替身/JS 回退通过；Rust `domain-defect` 编译通过但当时 0 测试。`dev@df672de7` 与 `main@4f54b2c9` 有后续代码变更，本轮文档同步未对其运行端到端测试，不将上述历史结果当作当前闭环证明。

### Phase 4 — Canvas 上下文与关系图 (P1)
- [x] 4.1 Canvas ?worktree= 上下文条 + 数据隔离诚实标注 (591915cb) — 任务卡链接未做 (backlog)
- [ ] 4.2 独立 Canvas/Group Canvas/Worktree 关系图对象身份与持久化边界核对
- [x] 4.3 5 视图四态 (空/未接入/未授权/正常), 未授权接真实 401 信号 (56442775)
- [ ] 4.4 Canvas↔任务双向跳转/深链/保存失败草稿保留/切换 Worktree 授权隔离验证

### Phase 5 — 聊天/Worktree 状态/Team (P1)
- [◐] 5.1 group 页右栏 chat/worktree(默认折叠)/team 已有 — Team 管理动作未接后端
- [x] 5.2 chatStore chatScope + RightChatRail 切换器 + 当前范围 label (304f3ce5, chat lane)
- [x] 5.3 GLOBAL 授权目标下拉 + 未选禁用 + 提交重校验 + 失败保草稿 (304f3ce5, chat lane)
- [x] 5.4 chat rail/panel 未接入徽标 + 不生成示例消息 (304f3ce5 + group 页既有)
- [ ] 5.5 加载/断线/恢复/错误/慢消费者状态; 实时协作 owner 事实/授权范围推送/冲突保护/有界资源

### Phase 6 — 会话与授权一致性 (P1)
- [ ] 6.1 统一宿主会话与授权边界 (Lane 目录/Group/Backlog/Canvas 同一会话)
- [ ] 6.2 401 关闭能力; 403 ≠ 会话失效 (UI 区分)
- [◐] 6.3 groupProjection 401 代际守卫强化 (55728d52) — 写操作重放防护未做
- [ ] 6.4 不凭前端状态推断认证/执行权限

### Phase 7 — 状态/可读性/性能 (P2)
- [ ] 7.1 统一加载/空/未连接/无权限/失败/恢复中/成功提示 + 可执行下一步
- [ ] 7.2 默认精简技术说明; 诊断/策略版本/执行证据可展开
- [ ] 7.3 桌面尺寸/窄窗口/缩放/字号/对比度/键盘/焦点/无障碍检查
- [◐] 7.4 ProjectRunTree 已虚拟化 (rows.slice + VIEWPORT_HEIGHT/OVERSCAN) — 聊天/事件/日志未做有界
- [ ] 7.5 Hooks 保持"高级设置→Hooks"; Worktree/Lane Detail/BI 展示有效策略并深链
- [◐] 7.6 修复 Lane 插件页 `/settings?tab=integrations` 未被设置页映射、回落 MCP 的深链（`LEGACY_TAB_MAP` 已修复并经 Vitest 验证）；Hooks/Skills/MCP/Plugins 的授权投影复核待补。

### Phase 8 — 实施验收 (贯穿)
- [x] 8.1 全 session 每批提交均过 tsc 0 / vitest 128·1064 / cgg stamp / 浏览器实测 (自审报告 2026-11-15)
- [◐] 8.2 已同步本 WBS 的当前源码状态；SRS/基本设计/详细设计/测试设计的逐需求下游对账仍 OPEN。
- [x] 8.3 自审报告 + 移交清单已给出 (2026-11-15)

### Phase 9 — Worktree IDE 文件工作区与授权桥接（未批准提案，OPEN）

> **范围状态：proposal only。** 当前代码与要件索引没有建立该 IDE bridge 专属的已批准 FR/AC → 基本/详细设计 → 测试追踪。相关 WBS 的 `UI-8`、本节 `9.x` 是计划项，不是需求 ID；Group WBS v0.87 §23.38 也记录 SRS/设计/测试尚未逐需求同步。`AGENTS.md §0` 是必须遵守的安全边界，不等于本功能已获批准或已有可执行验收契约。不得据此节授权实现或验收，也不得补造需求/验收 ID。

- [◐] 9.1 仅记录已存在的 UI：远程文件页把 `.nema` task 引用传给 `IdeFileWorkspace`，且 `probeKernel` 默认关闭；这不证明文件来源、当前 Worktree 授权或文件桥已接通。`SRS-NEMA-001` `FR-NM-001` 的范围仅为 `.nema` sidecar → task card，不得用于证明或验收 IDE Worktree bridge。
- [ ] 9.2 **提案候选范围，未批准：** 若后续批准该能力，再定义当前 Project/Lane/Worktree/Branch 身份、逐次授权、路径/链接约束及有界资源预算；本条不是现行已批准 FR/AC。
- [ ] 9.3 **提案候选范围，未批准：** 若后续批准写入，再定义 owner revision/CAS、fencing、撤权、Worktree 切换、取消、断线恢复与持久回执；在 owner/provider 与授权链未证实前，不开放编辑写入。
- [ ] 9.4 **批准与追踪门：** 先取得/建立可追溯的批准 FR/AC、基本设计、详细设计和测试设计，再决定实现与验收范围；当前未找到此 bridge 的专属追踪，不在本 WBS 虚构 ID。未来验证需由批准后的追踪定义，单测、UI 预览或内核健康探测本身不构成 owner/环境验收。

### Phase 10 — 记忆范围设计与实施（设计产物与独立复核完成 / 实施进行中 / AC NOT_RUN）

> 追踪：[SRS-MEMORY-MANAGEMENT-001](../../requirements/SRS-MEMORY-MANAGEMENT-001.md) FR-MM-001～010 / AC-MM-01～08；[BD-MEMORY-MANAGEMENT-001](../../basic-design/BD-MEMORY-MANAGEMENT-001.md)、[DD-MEMORY-MANAGEMENT-001](../../detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[TD-MEMORY-MANAGEMENT-001](../../test-design/TD-MEMORY-MANAGEMENT-001.md)。[记忆管理源码审计](../../reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md) 是 `dev@e18d9138`（2026-12-03）的历史快照，其中 F-01“Memory route mounted”只适用于该基线。当前核对快照 `dev@e92ed619`（含 `437d700c`）已从 legacy 与 production router assembly 排除 Memory CRUD，`production_router` 源码含 GET/POST 404 回归断言；这只覆盖被测试的路由组装，不证明 scoped durable Memory capability 或部署 ingress/proxy 路由安全。历史审计对 handler 不安全的观察只代表重新挂载时的潜在风险，不表示当前存在可达端点；该回归断言是否实际执行仍未验证。SRS/BD/DD/TD 覆盖逻辑 scope/owner、审批默认、lineage/receipt、W/T/M、Run snapshot、UI 与测试映射；这些设计产物不代表产品能力已实现或验收。Memory Owner 是记忆派生数据的逻辑 owner；源资源 owner、Context Owner 与 Run owner 分别保留其权威事实和事务边界。Project canonical owner API、物理 Memory schema/index/RLS、owner currentness receipts、profile/KMS、Runtime snapshot 等目标能力尚未证明；G04 的 legacy 状态文档已完成对账，但仍不满足本 Phase 的 scoped durable memory 目标。用户已明确授权实施并继续推进；完整实现、目标环境与所有 AC 保持 OPEN/NOT_RUN，未完成 owner/profile/storage/Runtime 门禁前不得标记 AC 通过。

- [x] 10.1 Scope 与 owner contract — 设计定义六个 persistent scope 与 Run/Agent snapshot 的区分、canonical ScopeRef/owner receipt 与 owner-local operation boundary；Task Card/Canvas 产品身份规则已写明。实现门：现有 Task Card 为 tenant+Project+Engineering Run owner 且 Branch 可选，Group Canvas 为 tenant+Worktree 且缺 lane_id，Project canonical owner API 未证实；mapping/migration 与 owner receipts 保持 OPEN。映射 FR-MM-001/006、AC-MM-01/06；设计 SRS §1、BD §1/§2、DD §1/§2，测试 TD §2/§3.2。设计产物完成 / 实现 OPEN / AC NOT_RUN。
- [x] 10.2 授权过滤、继承与隔离 — 设计定义当前 scope 默认值、显式上层 allowlist、auth-first 查询、source currentness receipt、Task Card/Canvas sibling 隔离、GLOBAL chat 与 user-global 分界及 unknown fail closed。真实 owner ACL/currentness API、RLS、隔离与 side-channel 测试保持 OPEN。映射 FR-MM-002/007、AC-MM-01/02；设计 DD §1/§5/§9，测试 TD §2/§3.1–§3.3。设计产物完成 / 实现 OPEN / AC NOT_RUN。
- [x] 10.3 Candidate、审批、晋升与 forget — 设计定义 proposal/approval/owner receipt 分离、共享 scope 禁止 proposer 自批、Agent 不可审批、user-global 只接受 actor 明确确认的通用偏好，并显式选择六种 target scope。各 owner capability mapping、版本化审批 policy、持久 receipts 与 forget/KMS 实现保持 OPEN。该审批规则是 2026-12-04 Mavis 保守设计默认，不冒充此前 Ulysses 拍板。映射 FR-MM-004/005/009、AC-MM-04/05/07；设计 SRS §3.1、BD §3、DD §4–§6，测试 TD §2/§3。设计产物完成 / 实现 OPEN / AC NOT_RUN。
- [x] 10.4 Lineage、保留与 invalidation — 设计定义 source identity/revision/digest、authorization/currentness receipt 引用、owner-local event/receipt、幂等/乱序/gap、W/T/M 生命周期和 partial/unknown 阻断。物理 schema/index、完整逐表 RLS、target DB migrations、source Outbox/Inbox 与备份/密钥策略保持 OPEN。映射 FR-MM-003/006/008/009、AC-MM-03/06/07；设计 BD §4/§6/§7、DD §3/§6/§9，测试 TD §2/§3.2。设计产物完成 / 实现 OPEN / AC NOT_RUN。
- [x] 10.5 Run snapshot、预算与取消 — 设计定义精确 MemoryRef、Run owner 不可变 RunMemorySnapshot、scope allowlist、owner fences、profile/version/digest、预算、消费与 cancel/drain receipt，以及工具副作用提交点复验。Runtime/Run owner 接口、profile 数值与真实运行中撤权验收保持 OPEN。映射 FR-MM-010、AC-MM-08；设计 BD §5/§6/§9、DD §1.3/§6.3/§8，测试 TD §2/§3.1/§3.3。设计产物完成 / 实现 OPEN / AC NOT_RUN。
- [x] 10.6 UI 入口与范围提示 — 设计定义 Backlog Task Card 子窗口、当前 Canvas、已授权 Project/Lane/Worktree 与 actor-private user-global Preferences 入口；显示 scope、provenance、approval/owner receipt、status、forget impact；未接 owner 时禁用读写。不新增 Lane 顶层 tab，不把 GLOBAL chat 当 user-global 授权。真实 UI 与 owner APIs 接线保持 OPEN。映射 FR-MM-001/002/004/005/006/009、AC-MM-01/02/04/05/06/07；设计 BD §8、DD §7，测试 TD §2/§3.3。设计产物完成 / 实现 OPEN / AC NOT_RUN。
- [ ] 10.7 验收和实施门 — FR-MM-001～010 已映射 AC-MM-01～08，并形成 SRS/BD/DD/TD 与 W/T/M 逻辑追踪；G04 legacy status trace sync 已完成（见 `docs/features/G04-agent-runtime.md`）。P1/P2 文档复核与整改已完成，见 10.7.1；owner/profile/storage 实施与 AC-MM-01..08 验收仍开放，见 10.7.2。总体 10.7 保持 OPEN；只有 10.7.2 的 owner/API、存储、安全、运行与 AC 证据全部满足后才可关闭。设计 DD §10/§11，测试 TD §4/§5。独立设计复核完成 / 实施门 OPEN / AC NOT_RUN。
  - [x] 10.7.1 独立设计审查与追踪修复 — 父代理与独立 agent 已复核并接受 SRS/BD/DD/TD 作为设计基线候选。P1：源码审计标为历史基线 `dev@e18d9138`，补记 `dev@e92ed619` 的 Memory CRUD 路由卸载与 GET/POST 404 断言，并限定证据不覆盖 scoped durable capability 或部署级路由安全。P2：TD 10.4/10.6 FR/AC 与 WBS 子项对齐；DD §2/§3/§6 明确 Outbox、consumer checkpoint/waterline、gap ledger 的 Transaction 分类；澄清实现关闭状态及 WBS 设计/复核状态。修订 commit：`0260a2e156bead393fc3b99f840f3f5f9f57ce50`（Phase 10 lane rebase 后的对应提交）。此项只关闭文档审查与追踪整改，不代表 Phase 10 总体或产品能力完成。
  - [◐] 10.7.2 Owner/profile/storage 实施与 AC-MM-01..08 — 用户已授权实施；OPEN / AC NOT_RUN。user-global 逻辑 scope 为 actor；RLS 锚点取 Identity owner 不可变 personal/home tenant，team context/member/JWT claim 不改变锚点且不能授权；每次访问须有 actor-specific authorization/currentness。dev@dd938a23/e3204e55 已集成六 scope、kind、source generation/encrypted payload reference、proposal/revision/operation receipts、profile pin、retrieval bounds、Run snapshot DTO 与 `IdentityHomeTenantAnchorV1` actor-scope validation。dev@b995ae29/959e58e5 集成 Identity owner home-tenant resolver、不可变 generation 与 personal tenant catalog/owner guard；7/7 anchor 单测和 package checks 通过。adapter manifest dependency 在 a12786d2；Cargo.lock 仍待解决 MAGOS 冲突。Memory Owner trusted per-request authorization/currentness verifier、持久 schema/index/RLS/grants、KMS/profile、Run Runtime/UI 与产品闭环均缺失；目标 PostgreSQL/部署、安全/故障/性能/AC-MM-01..08 证据未取得，保持 OPEN。
    - [x] 10.7.2.1 Memory versioned contract slice — 六类持久 scope、五类 kind、source generation/encrypted payload reference、policy/revision/expiry、candidate/revision/operation receipt、profile pin、retrieval budget、Run snapshot DTO 与 `IdentityHomeTenantAnchorV1` actor/scope validation 已集成至 star-memory。Rust/Cargo 1.99.1：`cargo test -p star-memory --all-targets -j 4` 10/10（7 unit + 3 integration）；`cargo clippy -p star-memory --all-targets -j 4 -- -D warnings`、`cargo fmt -p star-memory -- --check` 与 CGG 通过。anchor 只是分区身份映射，不是授权 receipt；此切片不关闭 AC-MM。
    - [x] 10.7.2.2 Identity home-tenant anchor resolver 与 catalog guard — Identity owner 事务按 actor owner scope 读取并返回固定 personal/home tenant + generation；拒绝 catalog 缺失、非 personal、owner 不匹配、nil identity/tenant 与非正 generation。Migration `2026-12-05-google-home-tenant-anchor.sql` 及读-only inventory preflight 已提交，但未在目标 DB apply。focused tests 7/7；adapter all-targets 42 pass + 9 DB tests ignored；当前文件 rustfmt、adapter all-targets check、CGG、`git diff --check` 通过。只证明局部代码，不证明真实 RLS/grants、迁移或数据库行为。
    - [◐] 10.7.2.3 Adapter dependency/lock integration — `star-pg-adapter → star-memory` path dependency 已由 a12786d2 集成；Rust 1.99.1 `cargo tree -i star-memory` 与 `cargo check -p star-pg-adapter --lib -j 4` 通过。Cargo.lock 由 Cargo 生成的边尚未集成，且 MAGOS 检出其他 owner 与 remote-tracking Cargo.lock 冲突；不得以手改 lockfile 绕过。此项只影响契约 crate 接入，不代表 Memory runtime 可用。
    - [ ] 10.7.2.4 Memory Owner authorization/storage/product path — 当前 `OwnerAuthorizationReceiptV1` 是 public DTO，尚无可信 per-operation verifier；不得信任 caller-supplied receipt 或仅凭 home-tenant anchor 授权。Owner API、schema/index/RLS/grants、profile/KMS、Runtime/snapshot、UI 与故障恢复实现均 OPEN；各 AC-MM 在目标门禁前保持 NOT_RUN。

### Phase 11 — Google OIDC、多租户与多用户（代码切片已实现 / 验收 OPEN）

> 来源：用户明确要求把支持 Google 登录的多租户多用户体系纳入 WBS 并实施；用户选择“Google 首次登录创建个人租户 + 团队租户邀请加入”。专题要件：[SRS-GOOGLE-TENANT-AUTH-001](../../requirements/SRS-GOOGLE-TENANT-AUTH-001.md) FR-GTA-001..018 / AC-GTA-01..18；[BD](../../basic-design/BD-GOOGLE-TENANT-AUTH-001.md)、[DD](../../detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[TD](../../test-design/TD-GOOGLE-TENANT-AUTH-001.md)。Vercel Production OAuth 的完整开通门另见 [SRS-STAR-VERCEL-DEPLOY-001](../../requirements/SRS-STAR-VERCEL-DEPLOY-001.md) FR-VC-023 / AC-VC-015 与 Vercel TD T-068..T-075。Google OIDC 的稳定 sub 与后端 ID-token 验证规则见 SRS §4 官方来源。新增设计不代表源码、迁移、环境或验收完成。

- [◐] 11.1 需求、基本/详细/测试设计与跨索引追踪 — SRS/BD/DD/TD 已同步个人租户+团队邀请策略与 FR-GTA-014..018 / AC-GTA-14..18；Vercel FR-VC-023 / AC-VC-015 追踪 Google AC 与 T-068..T-075。独立要件/源码审查已完成，新增测试尚未执行；索引/部署路由和实现证据再收敛仍 OPEN，所有 AC NOT_RUN。
- [◐] 11.2 Identity/Tenant Owner 与 PostgreSQL 数据模型 — `crates/star-pg-adapter/src/repository/google_tenant_auth.rs` 提供局部 owner port/SQLx 事务；`db/migrations/2026-12-04-google-tenant-auth.sql` 建立 identity、tenant、membership、invitation、platform grant、audit、W/T/M、FORCE RLS 与 trigger。现有 schema/source 未证明 account lifecycle 状态与 generation、identity link history、tenant close/transfer facts、完整 role-change/audit facts、scoped/expiring platform grant metadata 或跨 owner disposition receipts。目标库 migration、非 superuser/non-BYPASSRLS app-role grants、逐表横租户 RLS/并发验收及历史数据 inventory 仍 OPEN/NOT_RUN。
- [◐] 11.3 Google OIDC 登录与 personal tenant onboarding — `crates/star-api-rest/src/auth/google.rs` 移除 placeholder 默认授权与邮箱 admin 推导；使用 (issuer, subject hash) 绑定，首次登录经 owner 事务获取稳定 personal tenant + owner membership 并签发 membership-bound JWT。定向 Rust `cargo check` 通过；Google verifier claim/unit tests 6/6 通过，但并发 onboarding DB 与真实 Google app 环境仍 NOT_RUN。
- [◐] 11.4 团队邀请与成员生命周期 — 管理员创建/列出/撤销邀请和成员；只存 SHA-256 token hash，7 日有效，链接一次返回；preview 展示邀请 email/team，接受时 fresh Google 验证同一 subject 与 verified email；owner revoke/接受事务与 generation trigger 已实现。尚无 self-leave、授权 role change/owner transfer、账户 suspend/reactivate/close、tenant rename/suspend/reactivate/close 等完整生命周期 API。自动邮件、rate limiting、目标 PG 与 concurrency tests 未接入/未运行；链接需管理员安全转发。
- [◐] 11.5 Session、tenant switch 与请求级 currentness — JWT 固定 provider/tenant/membership/generation；当前 middleware 只复验 Google membership，未检查统一 account status/generation，也未覆盖每个被接受 provider、所有 API/channel 与资源 owner。generic `AuthenticatedUser` 仅验 JWT/可选 device；Context baseline 使用 developer ActorContext，candidate 只对单一路由 fail closed。必须按 FR-GTA-017 登记每种 provider，并在 HTTP、browser、WebSocket/SSE、无人值守 trigger/retry/resume 及每个目标 resource owner 做当前授权检查；unknown/timeout fail closed。所有对应测试仍 NOT_RUN。
- [ ] 11.5.1 Project owner current authorization API — 当前 `GET /api/v1/projects` 在 Group route 内直接读 `permission.project_role_binding`；该表在 migration 中被注释为 SCD2 membership Master、只声明 tenant RLS，`project_id` 无 Project identity 外键。尚未发现版本化 canonical Project identity + authorization/currentness API。需由 Project owner 提供 actor/tenant/project/capability 当前决策及可复验版本/receipt，并让列表、Worktree、Repository 与 defect Project scopes 在每次请求走此 owner 边界；未知、撤权、owner 不可用、tenant mismatch 均 fail closed。未完成前不得仅给 Google JWT 添加 `project:read` 作为资源授权替代。
- [◐] 11.6 前端登录、租户切换和邀请 UI — `frontend/src/app/login/page.tsx`、`invitations/accept/page.tsx`、GoogleTenantManagement/Switcher 与 auth client 接入有限真实 API；401 清会话、403 保留；team 创建需显式配置，token/ID token 留内存，不以 seed 冒充授权数据。账号/profile/identity、tenant lifecycle/transfer、member role/self-leave 与 platform grant 管理 UI 尚无 Owner API 支撑，不得先接本地 seed。frontend typecheck、浏览器可用性与目标 OAuth 配置仍 OPEN/NOT_RUN。
- [ ] 11.7 安全与验收 — AC-GTA-01..18 全部 NOT_RUN。Vercel gate AC-VC-015 还要求 T-068 生命周期转移登记、T-069 全产品域 owner/scope 对账、T-070 真实 route dispatch，以及 T-071..T-075 对新增生命周期的真实 API/browser/隔离 PostgreSQL 行为验收；任何未归属/未实现数据面、未知 provider、跨 tenant 读写、缺 least-privilege RLS/grants 或 resource owner currentness 都阻断开放。必须验证 Project Owner 与 tenant role 分离、user-global Memory/Context actor scope + personal/home RLS anchor、关闭/转移的跨 Owner receipt、OAuth 配置与 Preview/Production 数据隔离。
- [ ] 11.8 新增用户与租户完整生命周期实现（FR-GTA-014..018；依赖 11.2、11.5 与各资源 Owner）：
  - [ ] 11.8.1 Identity owner：profile revision、identity link/unlink uniqueness 与 fresh proof、last credential protection、独立 suspend/reactivate、账户 soft close/cancel-close；cancel-close 要求 fresh Google proof、live identity/account/close-generation revalidation + CAS，并要求依赖 Owner receipts；成功后必须重新认证且旧 session 不复活。完成跨 provider session revoke 与资源 disposition/retention receipts。
  - [ ] 11.8.2 Tenant owner：team rename/suspend/reactivate/soft close/cancel-close、owner 提议 + successor 明确接受、personal/home tenant 不可转移、close reconciliation；cancel-close 必须 fresh Google proof + live owner revalidation，全部操作按 tenant/member generation CAS/fence 串行化。
  - [ ] 11.8.3 Membership owner：self-leave、成员移除与 tenant-local role/status change、last-owner leave/remove/demote/transfer 并发保护、generation bump 与 append-only audit。
  - [ ] 11.8.4 Credential registry/currentness：列全 tenant-backed provider/routes/channels；为每个 provider 接入版本化 adapter；在请求/受保护动作前复验账号、credential、membership 与 resource owner currentness，覆盖 HTTP、WebSocket/SSE 和 Schedule trigger/retry/resume。
  - [ ] 11.8.5 Platform-grant owner：独立 capability 的 scoped/time-bounded grant、revoke、expiry、generation/audit 与所有 actor credential 的即时失效；tenant role/email/domain 不得派生或改变平台权限。

**Phase 11 实施门禁与差异**：既有定向源码证据：`cargo check -p star-pg-adapter -p star-api-rest --lib -j 4` 退出码 0；`cargo test -p star-api-rest -p star-pg-adapter --lib -j 4 google` 退出码 0，其中 `star-api-rest` Google verifier 用例 6/6 通过、`star-pg-adapter` 命中 0 个用例（不作为 adapter 测试证据）；输出包含仓库 warnings。2026-12-07 对当前 `dev@6a272d11` 的只读源码审计未运行测试：账号/租户全生命周期路由与独立 platform-grant 写 API 不存在；Google middleware 只 current-check Google membership，generic JWT extractor 不 current-check account/membership；Project Owner API、Context Owner/currentness 与 production 最小权限 app DB role/grants 未证明。`/api/v1/context` 当前 baseline 的 developer ActorContext 为不可信上下文，单路由 fail-closed candidate 不等于 Context Owner；Memory CRUD 未挂入 production REST router，但其 Owner/scoped durable API 仍未证明；MCP/HTTP 等可接受凭据与 tenant-backed surface 必须纳入 T-069/T-074 inventory。Migration 尚未 apply；未运行 frontend typecheck、完整 Rust tests、数据库/RLS、真实 OAuth、浏览器或 AC-GTA-14..18 / T-071..T-075。团队创建默认关闭；team quota 配置不代表 account/tenant lifecycle 已接通。Project canonical owner 当前授权 API 尚未实现/接线，不得把项目权限塞进 tenant roles 或 JWT snapshot。未通过 AC-VC-014/015 前，生产登录和 tenant-backed 数据 API 保持 fail-closed。

## 2. 关键决策 (实施中记录)

- Lane 本地实体先行: `Lane { id, tenant_id, project_id, name, git_remote_url?, git_provider?, default_branch? }` —
  无远端绑定信息时 Lane 依然可创建/授权/列出/管理 (需求一.2); Worktree.lane_id 可选引用。
- 内部 Run 命名 (RunWorkspaceShell/RunBiPanel/engineering_run 路由/ID) **保留不动** — 界面改名不代表
  内部迁移完成 (需求一.5); 兼容映射: 前端 Lane 显示层 ↔ 内部 engineering_run 契约, 迁移列入 backlog。
- seed/live 双模式保留 (产品约束, 本地 DB 基本为空) — 但 UI 必须标识数据来源 (preview 徽标),
  未授权写操作禁用 (需求三.2/3.3)。

## 3. 修订历史

| 日期 | 版本 | 内容 | commit |
|---|---|---|---|
| 2026-11-15 | v1.0 | 初版: 调查结论 + 8 阶段分阶段计划 + 关键决策 (Phase 1 打钩) | 462260e8 |
| 2026-11-15 | v1.1 | Phase 2.1/2.2 打钩: BranchWorkspace → Lane 级中央应用, Group Workspace 双页签 | cfbfe4c5 |
| 2026-11-15 | v1.2 | §0 状态表补实施状态行 (Phase 1/2.1/2.2 已完成 commit 指认) + 修订历史表 | 本提交 (见 git log) |
| 2026-11-15 | v1.3 | 4 lane 并行 fan-out (docs/chat/canvas/wt, delegate_task deepseek probe 通过) rebase+merge dev; 2.4/2.5/4.1/4.3/5.2/5.3/5.4 打钩; Agent 中心并入 Canvas; IM1.0 chat 域模型; 1b 创建栏 6 控件 | 304f3ce5→9187f43d |
| 2026-11-15 | v1.4 | 实际状态全量同步: ◐ 半完成项标注意外; 移交 Codex (MAGOS disarm 命令交付用户终端) | 本提交 |
| 2026-11-15 | v1.5 | 结构定版: Agent 中心拆分 (90111428) + workflow 回归 canvas「流程」标签 (e804a570) + rail 顶格/agent 设置 (d05c6e3c) + 任务卡子窗口全站统一 (3cc5b6b7); WBS 状态回写 | 本提交 |
| 2026-11-23 | v1.6 | 登记缺陷抽屉接线、剩余 P0 闭环和设置深链；区分 ddb0b6a6 验收与后续 dev/main 代码状态 | 工作区 |
| 2026-12-02 | v1.7 | 完成 7.6 深链映射修复与测试验证，标记 7.6 为 ◐；同步记录 `navStore` 升级、快捷入口文案、共享宿主代际失效与 `/workflow` 只读 Schedule 规则接线进展 | 工作区 |
| 2026-12-03 | v1.8 | 按当前源码与 2026-11-24 要件索引同步 P-L-W-B 管理弹窗、Lane owner API、Team 预览边界和 IDE 1.0 文件工作区；将 IDE 授权 bridge、目标环境与端到端验收明确列为 OPEN/NOT_RUN。仅做源码核对，本轮未运行测试/DB/部署 | `dev@d3fba242` 文档同步 |
| 2026-12-03 | v1.9 | 按 `be369d4` 源码及 `git log -p --follow` 修正 server-mode Lane 编辑为仅显示提示并返回、不导航；将 Phase 9 明确为未批准 OPEN proposal，澄清 `SRS-NEMA-001 FR-NM-001` 只覆盖 `.nema` sidecar → task card，并注明本功能缺少批准 FR/AC、基本/详细设计和测试追踪，不新增虚构 ID。本轮仅做内容核对与 `git diff --check`，未运行测试/DB/部署 | 本提交 |
| 2026-12-03 | v1.10 | 新增记忆 scope 设计与后续实施准备 Phase 10，链接 FR-MM-001～010 / AC-MM-01～08；全部 OPEN/NOT_RUN，owner/profile/storage 契约确认前不授权实现 | 本提交 |
| 2026-12-03 | v1.11 | 按独立设计审查完善 Phase 10 owner/currentness receipts、提议/审批/MemoryRef snapshot 契约，并补入 Worktree 晋升、user-global/provenance UI 追踪；将 G04 legacy memory status sync 列为独立依赖；所有 Phase 10 项目仍 OPEN/NOT_RUN | 2026-12-03 跨文档一致性修订 |
| 2026-12-03 | v1.12 | 记录 Phase 10 文档级设计审查与 G04 legacy 状态 trace sync 已完成；链接源码审计与 fail-closed 路由修订，但说明路由回归测试 NOT_RUN，owner/schema/profile/目标环境验收仍开放 | 2026-12-03 Phase 10 继续执行 |
| 2026-12-04 | v1.13 | 补齐 Phase 10 SRS/BD/DD/TD 设计与 FR/AC/WBS 追踪；把设计产物与实现/验收状态分开，记录审批保守默认，更新被前一修订漏改的版本头 | 2026-12-04 Phase 10 继续执行 |
| 2026-12-04 | v1.14 | 将源码审计标为历史基线并补记当前 Memory CRUD 路由卸载与 404 断言的证据边界；明确 Phase 10 设计产物完成、独立复核待完成；同步 TD 追踪与 Outbox/checkpoint W/T/M 分类 | Phase 10 独立复核修正 |
| 2026-12-04 | v1.15 | 记录 P1/P2 文档独立复核与整改完成，勾选 10.7.1；拆分并保留 10.7 总项、10.7.2 owner/profile/storage 实施及全部 AC 为 OPEN/NOT_RUN | 父代理及独立 agent 复核 |
| 2026-12-04 | v1.16 | 记录 Phase 10 lane rebase 后的等价提交 `0260a2e1`，保持 10.7.2 实施与全部 AC 门禁开放 | Mavis 接手审核 |
| 2026-12-04 | v1.17 | 按用户授权启动 Phase 10 实施，记录 dev@dd938a23 Memory contract slice 与 9/9 包级测试证据但保留完整 AC 门；新增 Phase 11 Google OIDC/多租户/多用户及“个人租户+团队邀请”决策、需求/设计/测试追踪，全部产品验收保持 OPEN/NOT_RUN | 用户要求实施；Mavis 接手审核 |
| 2026-12-04 | v1.18 | 记录 Google tenant auth Rust/PG/frontend 源码切片和定向 cargo check 证据；同步实际 API/schema/currentness/config/隐私边界；保留所有 AC-GTA、目标 DB/RLS/grants、OAuth、rate limit、platform grant bootstrap、Project owner、browser 与真实环境门禁为 OPEN/NOT_RUN | 用户授权实施；Mavis 接手审核 |
| 2026-12-04 | v1.19 | 记录独立要件/规范复核：Google session 尚无 Project owner 当前授权链，Project 列表与 defect Project scope 无法使用；明确不得以 tenant membership 或 JWT snapshot 替代 canonical owner currentness，并保持 Phase 11 与所有 AC 开放 | 独立 Phase 11 代码审查 |
| 2026-12-04 | v1.20 | 追加 `cargo test` 证据：Google verifier 6/6；明确 adapter 同命令 0 项匹配不算测试覆盖；更新 Phase 11 验证摘要，所有集成与环境 AC 仍开放 | 本地定向验证；Mavis 接手审核 |
| 2026-12-04 | v1.21 | 记录用户确认 user-global actor scope + immutable personal/home tenant RLS anchor 与 team-context actor authorization；追加 star-memory anchor contract 及 10/10 包级测试证据 | 用户明确选择；本地验证 |
| 2026-12-04 | v1.22 | 记录 Identity owner anchor resolver/catalog guard、7/7 focused tests、adapter check 与尚未 apply 的 migration；区分 adapter Cargo.lock 待集成和仍未实现的可信 Memory Owner authorization/storage；补足 Google Project owner currentness API 缺口及 SCD2 membership table 限制。AC-MM/AC-GTA 与目标环境门禁仍 OPEN/NOT_RUN | dev@e3204e55 源码/测试复核；Mavis 接手审核 |
| 2026-12-07 | v1.23 | 扩展 Google tenant SRS/BD/DD/TD 至 FR-GTA-014..018 / AC-GTA-14..18，新增 11.8.1..11.8.5 生命周期实施拆分；同步 Vercel AC-VC-015 与 T-068..T-075 的全域隔离、真实 route dispatch 和行为测试门；按当前源码审计订正 account/tenant/provider/platform-grant/Project/Memory/Context/MCP/RLS 缺口。所有新增设计为 OPEN，验收为 NOT_RUN | 用户要求门禁覆盖完整用户/租户体系并确保隔离；2026-12-07 当前源码只读审计 |
