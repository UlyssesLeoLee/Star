# F48 ARG 关系

> 状态摘要: ARG 的数据模型、REST 控制器、WebSocket hub、前端 store 与 REST 客户端已在代码中存在; Memgraph 客户端为 stub, 图查询与成就评估返回空结果, api 路由构造函数无调用点, 前端 `/agent-relationships` 页面为占位, 编辑器、图谱、成就组件文件存在但未被页面引用。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

在 agent 节点之间建立有向或无向的关系边, 关系持久化到图数据库 (Memgraph), 并以关系影响 agent 协作: dispatch 路由、上下文注入、信任度、产出评估。在此基础上提供团队模板 (5 个) 与成就系统 (3 维度, 不少于 20 个), 鼓励用户组合不同团队配置。

设计依据: `docs/requirements/SRS-AGENT-RELATIONSHIP-001.md` §1.1 与 `docs/design/DD-AGENT-RELATIONSHIP-001.md` §1.1。

### 1.2 范围

范围内:

- agent 节点的创建、查询、更新。
- 10 类关系边 (4 核心 + 6 扩展) 的创建、查询、更新与归档。
- 关系图查询、团队模板实例化、成就列表、个人解锁、成就评估。
- WebSocket 关系事件推送。
- Memgraph 持久化与 LangGraph 同步桥。
- 关系对协作的 4 维影响。
- 前端关系编辑、关系图谱浏览、成就墙、模板画廊。

范围外 (SRS §1.4): 模型权重微调、跨组织 agent 联邦、关系交易、自动发现关系、任务卡 DAG 改造 (归 TMO 视图)。

## 2. 用户与场景

| 角色 | 主要场景 | 来源 |
|---|---|---|
| 项目经理 (PM) | 在 Agent 视图切换到关系层, 查看团队拓扑; 拖拽建立 `delegates_to`; 查看成就墙 | SRS §1.5 US-1, US-2, US-7 |
| 5 域 Lead (真人) | 定义 `consults` 指向评审 agent; 关系变更可审计、可追溯版本 | SRS §1.5 US-3, US-8 |
| 开发者 | 用 `Hub-and-Spoke` 等模板一键建团队; 设 `collaborates_with` 并行执行 | SRS §1.5 US-4, US-5 |
| SRE | 观测关系团队的 token 消耗 | SRS §1.5 US-9 |

## 3. 需求

优先级沿用 SRS §1.5 (P0 / P1 / P2)。状态与证据以 637ed19d 代码为准。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-48-01 | agent 节点创建、列表、查询、更新 (REST) | P0 | 🟡 | `crates/api/src/arg/controller.rs:125` create_agent, `:147` list_agents, `:169` get_agent, `:185` update_agent; 数据层 `crates/arg/src/ops/agent_node.rs:74` 依赖 `MemgraphClient`, 其后端为 stub (见 FR-48-06) |
| FR-48-02 | 关系边创建、列表、查询、更新、归档 (DELETE 即归档) | P0 | 🟡 | `controller.rs:215` create_edge, `:236` list_edges, `:254` get_edge, `:270` update_edge, `:297` archive_edge; 持久化见 FR-48-06 |
| FR-48-03 | 10 类关系类型 (delegates_to, consults, collaborates_with, reports_to, mentors, peer_reviews, stand_in_for, shadows, challenges, trusts) | P0 | ❓ | 枚举 `crates/arg/src/models/edge.rs:26` `RelationshipType` 存在; 变体数与名称未逐一核对 |
| FR-48-04 | 边属性: weight (0.0-1.0)、direction (directed / undirected)、archived、version (SCD Type 2) | P0 | ❓ | 设计见 SRS §4.1.3; `crates/arg/src/models/edge.rs` 字段与 version 递增逻辑未逐一核对 |
| FR-48-05 | agent 节点属性: archetype、domain、status、trust_score、version | P0 | ❓ | 设计见 SRS §4.2.1; `crates/arg/src/models/agent.rs` 字段未逐一核对 |
| FR-48-06 | Memgraph Bolt 持久化, 跨 session 保存 | P0 | 🟡 | `crates/arg/src/client/memgraph.rs:35` `BoltConnectionPool` 为空 stub, `:47-49` size 恒为 0; 文件头 `:10-12` 注明 execute_write 待切换到真实 driver path |
| FR-48-07 | 关系图查询 `GET /api/arg/graph` | P0 | 🟡 | `controller.rs:325` get_graph 返回空图, `:337` 注释 "G-1 stub: empty graph with a 200 OK" |
| FR-48-08 | 5 个团队模板 1-click 实例化 | P1 | 🟡 | 路由 `controller.rs:69-84` 含 `/api/arg/templates/instantiate`; handler `controller.rs:347` instantiate_template; 模板内容未核对 |
| FR-48-09 | 成就: 列表、个人解锁、评估; 20 个成就, 3 维度 | P1 | 🟡 | `controller.rs:377` list_achievements, `:404` my_unlocks, `:429` evaluate_achievements (`:428` 注释 "empty for the G-1 stub"); 成就定义为占位, `crates/arg/src/models/achievement.rs:241` (7 协作行为), `:338` (5 产出质量) |
| FR-48-10 | WebSocket 关系事件推送 `/ws/arg/events` | P0 | 🟡 | 路由 `controller.rs:69-84`; 事件枚举 `crates/api/src/arg/sse_hub.rs:35` ARGSseEvent; hub `:109` ARGSSEHub, `:138` publish; handler `:158` sse_hub; 生产端调用未在 pin 找到 |
| FR-48-11 | ARG 路由挂载到应用 router | P0 | 🟡 | 构造函数 `crates/api/src/arg/mod.rs:108-110` build_router; `crates/api/src/lib.rs:37` `pub mod arg;`; 在 crates 与 frontend 中无 build_router 调用点 |
| FR-48-12 | 权限守门 (RLS 13 類 + 角色) | P0 | 🟡 | `crates/api/src/arg/mod.rs:63` ARGState.permission; `crates/api/src/arg/permission.rs:49` ARGPermission; handler 内是否调用守门未核对 |
| FR-48-13 | 关系驱动 dispatch 路由 (delegates_to 等) | P0 | 🟡 | `crates/arg-effect/src/dispatch_router.rs:5-7` 注释: 路由依赖预置 edge store; 生产调用方未在 pin 找到 |
| FR-48-14 | 关系驱动上下文注入 (mentors, shadows) | P1 | 🟡 | `crates/arg-effect/src/context_injector.rs:71` trait; `:84` 内存 mock 实现; `:214` 注入段 "--- ARG Context ---" |
| FR-48-15 | 信任度与 5 档 (UNTRUSTED 至 VERY_HIGH) | P1 | 🟡 | `crates/arg-effect/src/trust_engine.rs:37` 注释: 存储在 star_arg::ops::agent_node, 当前为 session 内 nudge 记录; 档位枚举 `crates/arg/src/models/trust_score.rs` 未核对 |
| FR-48-16 | 产出评估与 challenge 双向论证 | P1 | 🟡 | `crates/arg-effect/src/output_evaluator.rs:39` 共享 LLM client (mock 期); prompt 模板文件 `crates/arg-effect/src/prompts.rs` 存在, 模板数量未核对 |
| FR-48-17 | LangGraph TopAgentState 同步 (PyO3 写入) | P2 | ⬜ | `crates/arg-bridge/src/langgraph_updater.rs:19` 注释: 写入 Python TopAgentState 归 ARG.3, 当前无绑定实现 |
| FR-48-18 | Memgraph Bolt 订阅监听并转为桥接事件 | P1 | 🟡 | `crates/arg-bridge/src/memgraph_listener.rs:12` 注释: 接受 ARG.1 stub client; 实时订阅未实现 |
| FR-48-19 | 离线降级: sled 本地队列, 重连后 flush | P1 | 🟡 | `crates/arg-bridge/src/offline_queue.rs`、`period_flush.rs` 存在; `.cargo/audit.toml:26` 提及 arg-bridge 的 sled 存储; 30s flush 调度与 sled 路径未核对 |
| FR-48-20 | 关系变更审计 (append-only, 版本历史) | P1 | ❓ | `crates/arg/src/models/trust_audit.rs` 与 `crates/arg/src/ops/trust_audit.rs` 存在; 关系层 audit 双写未核对 |
| FR-48-21 | 前端 `/agent-relationships` 路由与导航入口 | P0 | 🟡 | `frontend/src/lib/nav/registry.ts:365-368` 导航项; `:767` tabs 含 `agent-relationships`; 页面见 FR-48-22 |
| FR-48-22 | 关系图谱视图 (节点、边、标签) | P0 | ⬜ | `frontend/src/app/(app)/agent-relationships/page.tsx:31-32` 显示 "待实装" 占位; 组件 `frontend/src/app/(app)/agent-relationships/view/RelationshipView.tsx` 存在但未被页面引用 (page.tsx:14-15 仅 import lucide-react 与 i18n) |
| FR-48-23 | 关系编辑器 (拖拽建边、选择边类型) | P0 | 🟡 | 组件 `frontend/src/app/(app)/agent-relationships/editor/RelationshipEditor.tsx`、`frontend/src/app/(app)/agent-relationships/editor/EdgeTypeSelector.tsx` 存在; 页面未引用 |
| FR-48-24 | 成就墙与模板画廊 | P1 | 🟡 | 组件 `frontend/src/app/(app)/agent-relationships/achievements/AchievementWall.tsx`、`frontend/src/app/(app)/agent-relationships/templates/TemplateGallery.tsx` 存在; 页面未引用 |
| FR-48-25 | Agent 视图内的关系层 tab | P1 | 🟡 | `frontend/src/app/(app)/agent-relationships/AgentViewTab.tsx:80` 导出 AgentViewTab, `:17` 引用 useARGStore; `frontend/src/components/agent-view/AgentViewPage.tsx:79` 导入; 关系渲染逻辑未核对 |
| FR-48-26 | 前端 store 5 通道与 WebSocket 状态 | P0 | 🟡 | `frontend/src/lib/arg/store.ts:60-62` edges, `:64-67` templates, `:69-74` achievements, `:76-79` events 与 wsStatus (含 "mock"); `frontend/src/lib/arg/ws.ts:49-53` mockFallback 与 WSStatus; `:185-186` 重连超过 3 次进入 mock; `:195-197` mock 事件流 |
| FR-48-27 | 前端 REST 客户端与 Next.js 代理 | P0 | 🟡 | `frontend/src/lib/arg/api.ts:58-64` base URL 读取 `NEXT_PUBLIC_ARG_API_BASE`; `:121` 带 RLS header 的 fetch 包装; `frontend/src/app/api/arg/edges/route.ts:14` GET 返回空数组, `:18` POST 回显 body 并返回 201; 无 agents、graph、templates 的 Next 路由文件 |

## 4. 设计

### 4.1 概念模型

- **Agent 节点**: 类型取值为 SA-01 至 SA-09 (9 个 SA Archetype)、5 域 Lead 真人、CUSTOM; 属性含 domain (player / economy / match / social / admin)、status、trust_score、version (SRS §4.2.1)。
- **关系边**: 有向边为主, 10 类关系; `collaborates_with` 与 `peer_reviews` 为无向; 每条边含 weight、archived、version、created_by (SRS §4.1.3)。
- **关系语义**:
  - 4 核心: `delegates_to` (委派, 节省执行 token)、`consults` (咨询, 注入视角)、`collaborates_with` (并行, 结果合并)、`reports_to` (汇报, 推送到上级 inbox)。
  - 6 扩展: `mentors`、`peer_reviews`、`stand_in_for`、`shadows`、`challenges`、`trusts`。
- **信任度**: 0.0 至 1.0, 分 5 档 UNTRUSTED / LOW / MEDIUM / HIGH / VERY_HIGH (DD §2 引用 BD §5.4.3); `trusts` 且信任度 ≥ 0.8 的边可跳过 verify 节点 (DD §2 Verifier Skip)。
- **团队模板**: 5 个, Hub-and-Spoke、Mesh、Chain、Hierarchical、Review-Council (SRS §1.3)。
- **成就**: 3 维度 (拓扑、协作行为、产出质量), 不少于 20 个; 拓扑类由 Cypher 模板判定, 行为类匹配事件 pattern, 产出类查询聚合指标 (DD §2)。

### 4.2 数据模型

| 数据项 | 设计来源 | 代码位置 | 状态 |
|---|---|---|---|
| Agent 顶点 (id, name, archetype, domain, status, trust_score, metadata, created_at, updated_at, version) | SRS §4.2.1 | `crates/arg/src/models/agent.rs` (字段未逐一核对) | ❓ |
| 关系边 (id, from_agent, to_agent, type, weight, direction, created_at, created_by, archived, version, metadata) | SRS §4.1.3, §4.2.2 | 枚举 `crates/arg/src/models/edge.rs:26` | 🟡 |
| 图 schema 引导语句 (5 条 Cypher) | DD §3.1 | `crates/arg/src/client/migration.rs:12` 注释; 语句执行未核对 | 🟡 |
| 成就定义 | DD §3.2.4 | `crates/arg/src/models/achievement.rs:241`, `:338` 占位 | 🟡 |
| 关系审计 (append-only, Transaction 类) | SRS §7.2, 守门 #13 | `crates/arg/src/models/trust_audit.rs` | ❓ |
| PostgreSQL 持久化 | 平行文档 `10-arg-06-pg-persistence.md` (未读) | 未在 pin 核对 | ❓ |

### 4.3 接口 (routes, APIs, ports)

| 方法与路径 | handler | 状态 | 说明 |
|---|---|---|---|
| POST, GET `/api/arg/agents` | `controller.rs:125`, `:147` | 🟡 | 持久化为 stub |
| GET, PATCH `/api/arg/agents/{id}` | `controller.rs:169`, `:185` | 🟡 | 同上 |
| POST, GET `/api/arg/edges` | `controller.rs:215`, `:236` | 🟡 | 同上 |
| GET, PATCH, DELETE `/api/arg/edges/{id}` | `controller.rs:254`, `:270`, `:297` | 🟡 | DELETE 为归档 |
| GET `/api/arg/graph` | `controller.rs:325` | 🟡 | 返回空图 |
| POST `/api/arg/templates/instantiate` | `controller.rs:347` | 🟡 | 模板内容未核对 |
| GET `/api/arg/achievements` | `controller.rs:377` | 🟡 | 定义为占位 |
| GET `/api/arg/achievements/me` | `controller.rs:404` | 🟡 | |
| POST `/api/arg/achievements/evaluate` | `controller.rs:429` | 🟡 | 返回空解锁集 (stub) |
| GET `/ws/arg/events` | `controller.rs:69-84` 路由; `sse_hub.rs:158` handler | 🟡 | 路由未挂载 (FR-48-11) |

路由表按 HTTP 方法计为 14 个 REST 操作 (`controller.rs:69-84`)。DD 与 `frontend/src/lib/arg/api.ts:9-21` 的清单按 13 个 REST 计, 其中不含 `achievements/evaluate`。两种口径的差异在 §6 记录。

端口 (ports): Memgraph Bolt 连接经 `MemgraphClient::new_from_env` (`crates/arg/src/client/memgraph.rs:86`) 读取配置, 地址不输出 (`memgraph.rs:62` 注释, 守门 #5); 实际连接未建立 (FR-48-06)。

LangGraph 端口: `crates/arg-bridge/src/langgraph_updater.rs` 定义的 5 个 Reducer 协议与 PyO3 绑定 (ARG.3) 未实现 (FR-48-17)。

### 4.4 状态机与关键流程

- **边状态**: 活跃 (`archived = false`) 与归档 (`archived = true`); 只有活跃边影响协作 (SRS §2 Active Relationship)。归档入口为 `controller.rs:297`; 状态字段与转移校验未核对。
- **Trust score 档位**: 5 档之间的转移函数由 `crates/arg/src/models/trust_score.rs` 承担, 未核对 (FR-48-15)。
- **模板实例化**: `controller.rs:347` 接收模板请求并调用 template ops; 生成的节点与边是否落库依赖 FR-48-06。
- **写入与同步**: 设计为写 Memgraph 后经 EventWriter 追加事件, 并经 PeriodFlushWorker 每 30 秒批量 flush (DD §2)。`crates/arg-bridge/src/period_flush.rs:62` 标注 Memgraph 客户端为 stub; 调度定时器未核对。
- **WebSocket 扇出**: `ARGSSEHub` 以 broadcast 通道广播 (`sse_hub.rs:115-138`); 事件 kind 由 `sse_hub.rs:86-92` 映射 (含 `dispatch.route.changed`)。生产端调用 publish 的位置未找到。
- **前端连接降级**: WebSocket 重连超过 3 次进入 mock 事件流 (`frontend/src/lib/arg/ws.ts:185-186`, `:195-197`); 该 mock 流会使 UI 在后端缺席时显示事件, 与真实数据来源不同。

### 4.5 权限与安全

- 守门结构: `ARGState` 持有 `permission: Arc<ARGPermission>` (`crates/api/src/arg/mod.rs:63`), 注释 "RLS 13 類 + 6 角色 守门"; `ARGPermission` 定义于 `crates/api/src/arg/permission.rs:49`。handler 是否逐一调用该守门未核对 (FR-48-12)。
- 租户: `ARGState.tenant_id` 用于 `created_by` 与写入归属 (`mod.rs:63-65` 附近注释, 守门 #10)。
- 凭据: Bolt URL 与密码不输出 (`crates/arg/src/client/memgraph.rs:62`)。
- 前端: REST 包装带 RLS header 与重试 (`frontend/src/lib/arg/api.ts:121`)。
- 设计约束 (SRS NFR-ARG-SECURITY-01): 关系写操作必须进入审计; 当前审计写入未核对 (FR-48-20)。

### 4.6 依赖关系

| 依赖方 | 被依赖方 | 证据 | 状态 |
|---|---|---|---|
| `crates/api` | `crates/arg` (`star-arg`) | `crates/api/Cargo.toml:39` | ✅ |
| `crates/arg-bridge` | `crates/arg` | `crates/arg-bridge/src/lib.rs:7-8` 注释 (Bridge Tier 桥接 Data Tier) | 🟡 |
| `crates/arg-effect` | `crates/arg-bridge` (`star-arg-bridge`) | `crates/arg-effect/Cargo.toml:16` | ✅ |
| workspace 成员 | `arg`, `arg-bridge`, `arg-effect` | `Cargo.toml:134-138` | ✅ |
| `crates/api` 应用 router | ARG 路由 | 无 build_router 调用点 (FR-48-11) | ⬜ |
| `bff` | ARG crates | `bff/Cargo.toml` 仅注释与 lock 引用; `bff/src` 无引用 | ⬜ |
| 前端 `lib/arg` | 后端 `/api/arg` | `frontend/src/lib/arg/api.ts:58-64` | 🟡 |
| 外部 Memgraph (Bolt 7687) | `crates/arg` 客户端 | stub (`memgraph.rs:35-49`); 部署配置未在 pin 核对 | ❓ |
| `sled` (离线队列) | `crates/arg-bridge` | `.cargo/audit.toml:26` | 🟡 |

效应层 (`arg-effect`) 与同步桥 (`arg-bridge`) 没有生产调用方 (`crates/api/src`、`frontend/src`、`bff/src` 中无引用)。

### 4.7 页面设计

### 4.7.1 /agent-relationships

- 文件: `frontend/src/app/(app)/agent-relationships/page.tsx`
- 布局: 顶栏、侧栏、右侧栏、底栏由 `(app)` 路由组布局提供; 布局文件未在核对范围内, 记为 ❓。页面自身提供头部与主区 (`page.tsx:20-35`)。
- 组件树:
  - `AgentRelationshipsPage` (`page.tsx:17`)
    - header: 标题 "Agent 拓扑" 与副标题 (`page.tsx:21-26`)
    - main: 占位块 (`page.tsx:27-35`)
      - 占位文案 "Agent 拓扑图 (待实装: Agent 关联 worktree / work-items)" (`page.tsx:31`)
      - 指向 `/agent-view` 的说明 (`page.tsx:32`)

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面加载 | 显示占位块 | 🟡 (仅占位, 无关系数据) |
| 加载 | 读取 agents 或 edges | 无加载指示 | ⬜ (页面不读取 store) |
| 空 | 无关系数据 | 占位块即为空态 | ⬜ |
| 错误 | 接口失败 | 无错误呈现 | ⬜ |
| 未授权 | 无租户或权限不足 | 无判断 | ❓ |
| 未接入 | 后端或数据未接入 | 占位文案 "待实装" | 🟡 (文案即未接入态) |
| 禁用 | 功能开关 | 无 | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看图谱 | 页面加载 | 应显示节点与边 | `GET /api/arg/graph` | ⬜ (页面未调用) |
| 拖拽建边 | 选中两个 agent | 创建边 | `POST /api/arg/edges` | ⬜ (编辑器未挂载) |
| 切换到成就墙 | 页面加载 | 显示成就 | `GET /api/arg/achievements` | ⬜ (组件未挂载) |
| 应用团队模板 | 选择模板 | 生成节点与边 | `POST /api/arg/templates/instantiate` | ⬜ (模板画廊未挂载) |

数据: 页面不读取任何 store 或接口。页面只 import `lucide-react` 图标与 `@/lib/i18n` (`page.tsx:14-15`)。store 能提供的字段 (agents, edges, templates, achievements, myUnlocks, argEvents, wsStatus) 位于 `frontend/src/lib/arg/store.ts:60-79`, 未被本页使用。

与文档设计的差距:

- FR-48-21 页面入口存在, 但页面内容为占位 (`page.tsx:31`)。
- FR-48-22 关系图谱视图 (`frontend/src/app/(app)/agent-relationships/view/RelationshipView.tsx`, `frontend/src/app/(app)/agent-relationships/view/NodeDetail.tsx`) 未被页面引用。
- FR-48-23 关系编辑器 (`frontend/src/app/(app)/agent-relationships/editor/RelationshipEditor.tsx`, `frontend/src/app/(app)/agent-relationships/editor/EdgeTypeSelector.tsx`) 未被页面引用。
- FR-48-24 成就墙与模板画廊 (`frontend/src/app/(app)/agent-relationships/achievements/AchievementWall.tsx`, `frontend/src/app/(app)/agent-relationships/templates/TemplateGallery.tsx`) 未被页面引用。
- SRS US-1 与 US-2 (视角切换、拖拽建边) 在本页不可用。

关系层 tab 挂载于 `/agent-view` (`frontend/src/components/agent-view/AgentViewPage.tsx:79`), 该页面归属 agent-view 功能, 不在本节展开。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 数据层模型 (关系类型) | `crates/arg/src/models/` | 🟡 | `crates/arg/src/models/edge.rs:26` |
| 数据层操作 (agent 节点) | `crates/arg/src/ops/agent_node.rs` | 🟡 | `:74` 构造, `:85` create, `:98` get, `:116` list, `:128` update, `:141` archive |
| Memgraph 客户端 | `crates/arg/src/client/memgraph.rs` | 🟡 (stub) | `:35-49` 空连接池; `:61` MemgraphClient; `:86` new_from_env |
| schema 引导 | `crates/arg/src/client/migration.rs` | 🟡 | `:12` 注释列出 5 条语句 |
| 成就定义 | `crates/arg/src/models/achievement.rs` | 🟡 (占位) | `:241`, `:338` |
| REST 控制器 | `crates/api/src/arg/controller.rs` | 🟡 (stub 部分) | `:69-84` 路由表; `:125-429` handler; `:325-337` graph stub |
| WebSocket hub | `crates/api/src/arg/sse_hub.rs` | 🟡 | `:35` 事件枚举; `:109` hub; `:158` handler |
| 权限守门 | `crates/api/src/arg/permission.rs` | 🟡 | `:49` ARGPermission |
| 路由构造与挂载 | `crates/api/src/arg/mod.rs`, `crates/api/src/lib.rs` | 🟡 | `mod.rs:108-110` build_router; `lib.rs:37` pub mod arg; 无调用点 |
| 同步桥 | `crates/arg-bridge/src/` | 🟡 | `memgraph_listener.rs:12` stub; `langgraph_updater.rs:19` PyO3 未实现; `period_flush.rs:62` stub |
| 离线队列 | `crates/arg-bridge/src/offline_queue.rs` | 🟡 | 存在; 行为未核对 |
| 效应层 | `crates/arg-effect/src/` | 🟡 | `context_injector.rs:84` mock; `trust_engine.rs:37`; `output_evaluator.rs:39`; `dispatch_router.rs:5-7` |
| workspace 注册 | `Cargo.toml` | ✅ | `:134-138` |
| 前端 store | `frontend/src/lib/arg/store.ts` | 🟡 | `:60-79` 5 通道 |
| 前端 WebSocket | `frontend/src/lib/arg/ws.ts` | 🟡 | `:49-53`, `:185-197` mock 降级 |
| 前端 REST 客户端 | `frontend/src/lib/arg/api.ts` | 🟡 | `:9-21` 清单; `:58-64` base URL; `:121` fetch |
| Next.js 代理 | `frontend/src/app/api/arg/edges/route.ts` | 🟡 | `:14` GET 空数组; `:18` POST 回显 |
| 页面 | `frontend/src/app/(app)/agent-relationships/page.tsx` | 🟡 (占位) | `:17-35` |
| 编辑器、图谱、成就墙、模板画廊 | `frontend/src/app/(app)/agent-relationships/{editor,view,achievements,templates}/` | 🟡 (未挂载) | 文件存在; page.tsx 不引用 |
| 导航注册 | `frontend/src/lib/nav/registry.ts` | 🟡 | `:365-368`, `:767` |
| 关系层 tab | `frontend/src/app/(app)/agent-relationships/AgentViewTab.tsx` | 🟡 | `:17`, `:80`; 渲染逻辑 ❓ |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| Memgraph 客户端为空 stub (FR-48-06, `memgraph.rs:35-49`) | 关系与 agent 不落库, 跨 session 不成立 | 接入真实 Bolt driver, 替换 `execute_write` 与 `execute` 路径, 增加对真实 Memgraph 的集成测试 |
| 图查询返回空图 (FR-48-07, `controller.rs:325-337`) | 图谱视图无数据 | 实现 `crates/arg/src/query/topology.rs` 的查询与 EdgeOps 读取路径 |
| 成就评估返回空集 (FR-48-09, `controller.rs:428-429`) | 成就墙无解锁 | 实现 `crates/arg/src/query/behavior.rs` 与 `crates/arg/src/query/output.rs` 的判定, 并接入 evaluate |
| 成就定义为占位 (FR-48-09, `achievement.rs:241`, `:338`) | 20 个成就未定义触发条件 | 按 DD §3.2.4 填充定义与判定条件 |
| ARG 路由未挂载 (FR-48-11, `mod.rs:108-110`, `lib.rs:37`) | 前端即使调用后端也不可达 | 在应用 router 合并 `build_router(state)`, 并在启动处构造 `ARGState` |
| 页面占位, 组件未挂载 (FR-48-21 至 FR-48-24, `page.tsx:31`) | 用户无法使用编辑器、图谱、成就 | 在 page.tsx 引入 editor、view、achievements、templates 组件并接入 store |
| Next 代理仅覆盖 edges (FR-48-27, `route.ts:14-18`) | agents、graph、templates 的前端调用无代理 | 补齐 Next 路由, 或将 `NEXT_PUBLIC_ARG_API_BASE` 指向后端 |
| 效应层与同步桥无生产调用方 (FR-48-13 至 FR-48-16, FR-48-18) | 关系对协作的 4 维影响不生效 | 在 agent 执行路径接入 dispatch_router 与 context_injector, 执行路径位置待定 |
| PyO3 TopAgentState 绑定未实现 (FR-48-17, `langgraph_updater.rs:19`) | LangGraph 状态与关系图不同步 | 按 ARG.3 实现绑定 |
| REST 计数口径不一致 (14 与 13, `controller.rs:69-84`, `api.ts:9-21`) | 文档与代码对接口数量理解不同 | 统一 DD 与接口清单, 明确 evaluate 是否属于对外契约 |
| 权限守门在 handler 内的调用未核对 (FR-48-12) | RLS 13 類 执行范围未确认 | 核对每个 handler 的守门调用并补测试 |
| 关系审计未核对 (FR-48-20) | 关系变更追溯能力未确认 | 核对 edge 写入的审计双写 |
| 信任度档位与转移未核对 (FR-48-15) | 调度优先级与 verifier skip 的依据未确认 | 核对 `trust_score.rs` 并补单测 |

## 7. 验收与测试

已存在的测试文件 (仅确认文件存在, 未执行):

- `crates/arg/tests/`: achievement_test, agent_node_test, cypher_cache_test, edge_ops_test, event_test, integration, template_ops_test, trust_score_test
- `crates/arg-bridge/tests/`: coverage_test, flush_test, integration, langgraph_test, listener_test, offline_test
- `crates/arg-effect/tests/`: achievement_test, behavior_test, context_test, dispatch_test, evaluator_integration_test, integration, output_test, sse_publish_test, trust_test, unlock_idempotency_test
- `crates/api/src/arg/`: 无独立 tests 目录; 是否存在 `#[cfg(test)]` 内联测试未核对。
- 前端: 在 `frontend/src/app/(app)/agent-relationships/` 与 `frontend/src/lib/arg/` 下未找到测试文件。

已验证的内容: 上述测试文件的存在与路径。

未验证的内容:

- 测试是否通过、覆盖率。
- 与真实 Memgraph 的集成 (当前无真实连接, 测试是否使用 stub 未核对)。
- DD §10 中的 E2E 与 PT 用例: 在 pin 中未定位。
- 前端页面的渲染与交互: 无测试文件, 未执行。
- SRS 中 US-1 至 US-10 的验收标准 (AC-1 至 AC-9) 与代码的对应关系未逐条核对。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/requirements/SRS-AGENT-RELATIONSHIP-001.md` (§0 至 §4.2 读取; §5 至 §7 未逐段读取) | 用户故事 US-1 至 US-10; 10 类关系; 边属性; Memgraph 图模型 | 持久化、图查询、成就、前端页面在代码中为 stub 或占位 | 设计意图保留; 状态以代码为准 |
| `docs/design/DD-AGENT-RELATIONSHIP-001.md` (前 200 行读取, 全文 2284 行) | 概念 module 布局; 同步桥协议; 时序图; 测试规模 | DD 按 13 REST 计数, 代码路由表按 14 个 HTTP 操作计数 | 记录计数差异 (§4.3); 设计口径保留 |
| `docs/design/BD-AGENT-RELATIONSHIP-001.md` | 信任度 5 档、4 维影响、成就分类 (被 DD 引用) | 未读取 | 相关条目标 ❓ |
| `docs/architecture/2026-09-03-arg/01-requirements.md` (第 1 至 70 行读取) | 5 module 与 4 个 crate 映射; 模块划分 | 文档第 67 与 70 行标注 ARG.1 与 ARG.4 "收官", 与代码 stub 与未挂载的状态不符 | 以代码为当前状态; 文档中的完成标注不采纳 |
| `docs/architecture/2026-09-03-arg/02` 至 `14` | 基本设计、详细设计、各阶段实现方案 | 未逐份读取 | 不作为事实依据; 相关条目标 ❓ |
| `docs/architecture/2026-09-03-arg/06-arg-02-arg-bridge.md` (文件头通过 grep 读取) | 5 个桥接协议与 30 秒 flush 设计 | 未对照 `protocol.rs` 逐条核对 | 设计意图保留 |
| `docs/arch-live/05-worktree-canvas.html` (通过 grep 读取) | ARG 三层 Data、Bridge、Effect 单向依赖; 跨域边须声明 consults | 与 §4.6 的 crate 依赖方向一致 | 采纳三层划分 |
| `AGENTS.md` (通过 grep 读取) | 守门 #5 环境变量安全、守门 #13 W/T/M 分类、RLS 13 類 | 修订历史条目不属于设计事实 | 采纳约束条目, 不采纳历史条目 |
| `.cargo/audit.toml:26` | arg-bridge 使用 sled 存储, 计划迁移 | 无 | 采纳, 标记离线队列为 🟡 |
| `docs/design/BD-AGENT-VIEW-001.md`、`docs/requirements/SRS-AGENT-VIEW-001.md` | Agent View 边界 | 未读取; 与本功能边界由 `agent-view` 功能文档承担 | 排除, 不在本文件范围 |
| `docs/design/DDD-REVIEW-AGENT-RELATIONSHIP-001.md` | DDD 评审结论 | 未读取 | 排除, 未核实 |
| `docs/features/F08-agent-graph-canvas.md` | 相邻功能 (agent 图画布) 的边界 | 未读取, 与本功能的职责划分未核实 | 排除, 边界标 ❓ |
| `crates/sandboxd/src/config.rs:151` 等注释 | 未来注入 ARG Edge | 仅为注释, 无实现 | 排除, 不作为事实 |
| 代码: `crates/arg/`, `crates/arg-bridge/`, `crates/arg-effect/`, `crates/api/src/arg/`, `frontend/src/lib/arg/`, `frontend/src/app/(app)/agent-relationships/`, `frontend/src/app/api/arg/` | 实际实现 | 见 §5 | 以代码为准 |
