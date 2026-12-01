# F45 Agent 对话与聊天栏

> 状态摘要: 全局右侧聊天栏 (`RightChatRail`)、聊天面板 (`SideChatPanel`)、客户端聊天存储 (`chatStore`) 与 `/worktree/chat` 页面已实现折叠、范围切换、任务卡话题、全局会话树与引用回复等交互，但所有消息只写入浏览器 localStorage，未连接任何后端或 Agent 回复；Group API 的 scoped chat 提交路由已挂载，生产二进制却未安装 workflow，请求返回 503。
>
> 代码基线: 637ed19d; 核对方法: git reads at the pin (`git show 637ed19d:<path>`、`git grep <pattern> 637ed19d -- <paths>`、`git ls-tree -r --name-only 637ed19d -- <dir>`); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 在 Worktree 群组与应用界面中提供统一的全局右侧聊天入口，默认可折叠，状态持久化 (`frontend/src/components/chat/RightChatRail.tsx:53-84`)。
- 支持两类对话：任务卡话题 (按 `refId` 归属一张任务卡) 与全局会话 (会话 / 子会话两级树) (`frontend/src/components/chat/SideChatPanel.tsx:158-200`)。
- 按显式范围 `WORKTREE` 或 `GLOBAL` 组织请求；`GLOBAL` 必须先选择授权目标，提交时由服务端逐个授权 (设计意图，见 §4.5)。
- 底栏发送后由 L0 统筹 Agent 解析意图并在授权范围内执行，TMO 操作经同一入口触发 (设计意图，状态见 §3 FR-45-09、FR-45-20)。

### 1.2 范围内 / 范围外

| 范围内 | 范围外 |
|---|---|
| `RightChatRail`、`SideChatPanel`、`chatStore`、`/worktree/chat` 页面、任务卡聊天入口、Agent 设置行 | 私聊与群聊 (`DmCenterPanel`、`imGateway`)，归属 F15 |
| Group API 的 scoped chat 契约 (`/chat/targets`、`/chat/messages`) 与其持久化迁移 | 群组工作区壳层、`/worktree/[id]/group` 页面的右栏与底栏 Chat Bar，归属 F02 |
| 聊天请求的权限、幂等与审计语义 | 任务卡看板与卡片渲染，归属 F04 |
| L0 Top Agent 与 TMO 节点的入口关系 (仅记录入口) | LangGraph 节点实现与 TMO 业务细节 |

## 2. 用户与场景

| 角色 | 主要场景 | 现状 |
|---|---|---|
| Worktree 成员 (开发者) | 从任务卡进入任务话题并回复；查看任务卡的历史话题 | 本地可用，无后端持久化 (FR-45-07、FR-45-09) |
| Worktree 成员 | 在 `WORKTREE` 与 `GLOBAL` 范围之间切换，GLOBAL 时选择授权目标 | 范围切换可用；授权目标仅本地校验 (FR-45-04、FR-45-06) |
| 项目负责人 | 通过底栏让 L0 对多张任务卡执行合并、拆分、依赖等全局操作 | 未接入 (FR-45-20) |
| 任意使用者 | 收起右侧栏以释放宽度，之后再展开 | 可用 (FR-45-02) |
| 无授权或后端未接入的使用者 | 看到明确的未接入或未授权状态，不被示例消息误导 | 面板显示未接入标识；但存在示例种子数据 (FR-45-10) |

主要用户故事:

1. 用户在任务卡上点击聊天图标，进入该任务卡的话题，输入回复后在本地消息流中看到自己的消息 (`frontend/src/components/board/KanbanCard.tsx:162-171`)。
2. 用户切换到 `GLOBAL`，选择一个授权 Worktree 后发送；未选择时发送禁用 (`SideChatPanel.tsx:393-427`, `:481-490`)。
3. 用户引用某条消息回复，回复气泡上方显示被引用文本 (`SideChatPanel.tsx:349-375`)。
4. 用户收起右侧栏，页面主区扩展到全宽 (`AppShell.tsx:59`)。

## 3. 需求

优先级: P0 = 当前版本必须; P1 = 设计要求，尚未进入当前版本; P2 = 远期设计意图。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-45-01 | 全局右侧栏挂载于所有 Worktree 群组与应用界面 | P0 | 🟡 | 挂载点 `frontend/src/components/AppShell.tsx:21,77`；提供 AppShell 的布局：`frontend/src/app/(app)/layout.tsx:43-49`、`frontend/src/app/canvas/layout.tsx:15-18`、`frontend/src/app/ops/layout.tsx:15-18`、`frontend/src/app/worktree/layout.tsx:15-18`；其余顶层路由未挂载，见 §4.7.2 |
| FR-45-02 | 收起 (56px 边条) 与展开 (320px 面板) 切换，状态写入 localStorage，并驱动主区的右侧留白 | P0 | ✅ | `frontend/src/components/chat/RightChatRail.tsx:56-84`、`:97`；`frontend/src/components/AppShell.tsx:59` |
| FR-45-03 | 默认展开并显示聊天 | P0 | 🟡 | 设计要求 `AGENTS.md:22` (右侧默认显示聊天)；代码默认收起 `frontend/src/components/chat/RightChatRail.tsx:53` (`useState(false)`)，仅当存储值为 "1" 时展开 `:58-59` |
| FR-45-04 | 面板提供 `WORKTREE` / `GLOBAL` 范围切换，范围持久化 | P0 | ✅ | `frontend/src/components/chat/RightChatRail.tsx:222-263`；`frontend/src/lib/chat/chatStore.ts:146`、`:298-305` |
| FR-45-05 | 发送请求携带显式 scope 与会话标识 | P0 | ⬜ | 发送仅调用本地 `reply`：`frontend/src/lib/chat/chatStore.ts:215-236`；Group API 客户端 `frontend/src/lib/group/worktreeGroupApi.ts:1137-1146` 无调用方 |
| FR-45-06 | `GLOBAL` 必须选择授权目标，提交前重新校验，目标不可用时保留草稿 | P0 | 🟡 | 本地校验 `frontend/src/components/chat/SideChatPanel.tsx:120-129`、目标下拉 `:393-427`、错误提示 `:428-436`；服务端逐个授权代码存在 `crates/star-api-rest/src/group_api/scoped_chat.rs:298-307`，但请求在 workflow 缺失时返回 503 (`:330-334`) |
| FR-45-07 | 任务卡打开聊天话题，同一任务卡复用同一话题 | P0 | 🟡 | 复用查找 `frontend/src/lib/chat/chatStore.ts:150-158`；入口分别使用任务 key：`frontend/src/components/board/KanbanCard.tsx:163`、`frontend/src/app/(app)/work-item/[id]/page.tsx:58`，抽屉使用任务 id：`frontend/src/components/board/WorkItemDetailDrawer.tsx:978`，同一任务可产生两个话题 |
| FR-45-08 | 全局会话与子会话树，支持新建会话 | P1 | 🟡 | 树形渲染 `frontend/src/components/chat/SideChatPanel.tsx:158-200`；新建 `:259-274`；会话仅写入本地 `frontend/src/lib/chat/chatStore.ts:208-213`；种子数据 `:130-138` |
| FR-45-09 | 消息持久化到后端，并由 Agent 生成回复 | P0 | ⬜ | 本地写入 `frontend/src/lib/chat/chatStore.ts:215-236`；`crates/api/src/chat.rs:191-284` 有真实 LLM 分发但未挂载 (见 §4.3)；`bff/src/routes/chat.rs:240` 固定返回桩文本 |
| FR-45-10 | 后端未接入时禁止发送并显示未接入状态，不以本地消息冒充真实记录 | P0 | 🟡 | 门控 `frontend/src/components/chat/SideChatPanel.tsx:111-117`；发送按钮禁用 `:484`；未接入提示 `:296-302`、`:493-500`；但未接入标识无条件显示 `:301`，且门控就绪时仍写入本地 `chatStore.ts:215-236` |
| FR-45-11 | 引用回复 | P1 | ✅ | `frontend/src/components/chat/SideChatPanel.tsx:63-64`、`:143`、`:349-359`、`:369-375` |
| FR-45-12 | 消息状态 `sent` → `delivered` → `read` | P1 | 🟡 | 类型 `frontend/src/lib/chat/chatStore.ts:24`；人类消息创建即为 `sent` `:228`；仅非人类消息在打开话题时转为 `read` `:262`、`:276`；`delivered` 无写入路径 |
| FR-45-13 | Agent 设置 (模型、effort、思考模式、自动模式) 影响回复 | P1 | 🟡 | 设置行 `frontend/src/components/chat/RightChatRail.tsx:146-198`；默认值与模型列表 `frontend/src/lib/chat/chatStore.ts:80-92`；无消费者，`agentSettings` 仅被 `RightChatRail.tsx:86` 读取 |
| FR-45-14 | 上下文 token 估算与压缩 | P2 | ⬜ | `frontend/src/components/chat/RightChatRail.tsx:25`、`:35-51`：估算与压缩函数存在，压缩仅为 600ms 计时器，JSX 中无引用 |
| FR-45-15 | 幂等提交：`Idempotency-Key` (UUID)、请求指纹、消息不超过 32 KiB、授权目标不超过 20 个 | P0 | 🟡 | 上限常量 `crates/star-api-rest/src/group_api/scoped_chat.rs:35-38`；幂等键 `:284`、`:448-454`；指纹 `:319-329`；workflow 缺失返回 503 `:330-334`，错误映射 `crates/star-api-rest/src/group_api.rs:623-628` |
| FR-45-16 | 授权目标列表：分页、`limit` 1..100、稳定排序 | P0 | ✅ | `crates/star-api-rest/src/group_api/scoped_chat.rs:177-200` (`clamp` 于 `:187`)；挂载 `crates/star-api-rest/src/group_api.rs:823`、`crates/star-api-rest/src/main.rs:155`；前端 `frontend/src/lib/group/worktreeGroupApi.ts:1152-1162`；群组页消费 `frontend/src/app/worktree/[id]/group/page.tsx:1008-1023` |
| FR-45-17 | 聊天元数据与正文分层存储，七张表均启用 RLS | P0 | 🟡 | 迁移 `db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql:31`、`:44`、`:64`、`:80`、`:128`、`:144`、`:161`，RLS `:204-280`；写入代码 `crates/star-api-rest/src/group_api/scoped_chat_store.rs:255`、`:319`、`:405`；生产未安装 workflow |
| FR-45-18 | 正文加密存储，默认保留不超过 90 天并到期物理删除 | P0 | ⬜ | `crates/star-api-rest/src/group_api/scoped_chat_store.rs:57-63` 仅定义 `TranscriptBodyProtector` trait；全仓库无 `impl TranscriptBodyProtector`；到期清理 worker 无代码 |
| FR-45-19 | Run 归属的规范路由 `/api/v1/engineering-runs/{id}/chat/*` | P1 | ⬜ | 设计 `docs/basic-design.md:4494`、`:4472-4488`；代码中无该路由 (`git grep "engineering-runs/{"` 与 chat 组合无命中) |
| FR-45-20 | 底栏输入经 L0 `parse_intent` 解析并派发 TMO 节点 | P1 | ⬜ | 设计 `docs/architecture/2026-09-03-langgraph/01-requirements.md:339` (F-01)；`parse_intent` 仅在 `scripts/automation/task_ops/nodes/bulk_node.py:32` 被引用，无定义；前端无 TMO 调用 |
| FR-45-21 | 本地聊天内容有上限，超出分页或裁剪 | P1 | ⬜ | `frontend/src/lib/chat/chatStore.ts:291-305` 无容量上限；`docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md:73` 记录 "聊天/事件/日志未做有界" |

## 4. 设计

### 4.1 概念模型

| 概念 | 含义 | 代码锚点 |
|---|---|---|
| 话题 (Topic) | 一个聊天上下文，`scope` 为 `task` 或 `global`，`refId` 指向任务 key 或会话 id | `frontend/src/lib/chat/chatStore.ts:50-62` |
| 消息 (ChatMessage) | 话题内的一条消息，含 `authorKind` (`human` / `agent` / `system`)、`sequence`、`replyTo`、`state` | `frontend/src/lib/chat/chatStore.ts:26-39` |
| 全局会话 (GlobalSession) | 会话树节点，`parentId` 为空表示顶层 | `frontend/src/lib/chat/chatStore.ts:64-69` |
| 范围 (ChatScope) | `WORKTREE` 绑定当前 Worktree；`GLOBAL` 需要授权目标集合 | `frontend/src/lib/chat/chatStore.ts:76` |
| Agent 设置 (ChatAgentSettings) | 模型、effort、思考模式、自动模式 | `frontend/src/lib/chat/chatStore.ts:78-92` |
| 授权目标 (Authorized Target) | 服务端按 actor 授权后可见的 Worktree；客户端仅保存所选 id | `crates/star-api-rest/src/group_api/scoped_chat.rs:55-63`；`frontend/src/lib/chat/chatStore.ts:100-101` |
| 聊天后端门控 | 由群组会话状态决定是否允许发送 | `frontend/src/lib/group/groupProjection.tsx:59-60`、`:92-96`、`:108-110` |

### 4.2 数据模型

客户端 (Zustand `persist`，存储键 `star-chat-store:v1`，`frontend/src/lib/chat/chatStore.ts:290-305`) 持久化字段: `topics`、`globalSessions`、`activeTopicId`、`chatScope`、`globalAuthTargetId`、`agentSettings`。消息正文以明文保存在 localStorage，无 TTL、无容量上限、无加密。

服务端 (设计见 `docs/basic-design.md:4472-4488` 的 W/T/M 分类，实现见迁移文件):

| 表 | W/T/M | 迁移行 | 代码写入 | 现状 |
|---|---|---|---|---|
| `multica.group_chat_session` | T | `db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql:31` | `scoped_chat_store.rs:300` | 🟡 |
| `multica.group_chat_message` | T | `:44` | `scoped_chat_store.rs:364` | 🟡 |
| `multica.group_chat_message_payload` | W | `:64` | `scoped_chat_store.rs:255` | 🟡 (无加密实现，见 FR-45-18) |
| `multica.group_chat_run` | W | `:80` | `scoped_chat_store.rs:337` | 🟡 (无消费者) |
| `multica.group_chat_idempotency` | W | `:128` | `scoped_chat_store.rs:162`、`:211` | 🟡 |
| `multica.group_chat_dispatch_event` | T | `:144` | `scoped_chat_store.rs:387` | 🟡 (提交事务内写入；派发消费方 ❓) |
| `multica.group_chat_audit_event` | T | `:161` | `scoped_chat_store.rs:319`、`:405` | 🟡 |

### 4.3 接口

| 接口 / 端口 | 位置 | 状态 | 证据 |
|---|---|---|---|
| `GET /api/v1/worktrees/{worktree_id}/chat/targets` | `crates/star-api-rest/src/group_api/scoped_chat.rs:168-169`、`:177-200` | ✅ | 生产挂载 `crates/star-api-rest/src/group_api.rs:823` → `main.rs:155`；群组页调用 `frontend/src/app/worktree/[id]/group/page.tsx:1008-1023` |
| `POST /api/v1/worktrees/{worktree_id}/chat/messages` | `crates/star-api-rest/src/group_api/scoped_chat.rs:172-173`、`:271-335` | 🟡 | 生产 `main.rs:141-143` 未调用 `with_scoped_chat_workflow` (`crates/star-api-rest/src/group_api.rs:430-432`)，返回 503 (`:330-334`，`group_api.rs:623-628`)；前端客户端定义 `frontend/src/lib/group/worktreeGroupApi.ts:1137-1146`，无调用方 |
| `POST /v1/chat/send`、`GET /v1/chat/messages`、`GET /v1/chat/stream` | `crates/api/src/chat.rs:178-184`、`:191-284` | 🟡 | 通过 `DispatchProvider` 调用 LLM (`:242-245`)，会话为进程内存 (`:57-58`)；`chat_routes` 无生产挂载 (全仓库仅定义与测试引用) |
| BFF 聊天路由 | `bff/src/lib.rs:57-59`、`bff/src/routes/chat.rs:240` | 🟡 | 回复为固定桩文本 `"AI 暂未接入"`；`bff` 无 `[[bin]]` 目标 (`bff/Cargo.toml`) |
| `POST /api/v1/engineering-runs/{id}/chat/messages` 与 `/chat/targets` | `docs/basic-design.md:4494-4500` | ⬜ | 设计规范路由，代码无实现 |
| `runDirectorySession` 宿主会话契约 | `frontend/src/lib/run/runDirectorySession.tsx:33` | 🟡 | 类型存在；仓库内无调用方提供该值 (见 §4.4) |

### 4.4 状态机与关键流程

**右侧栏状态**

```
收起 (w-14, 56px) ──点击展开──> 展开 (w-80, 320px)
   ^                                  |
   └──────────点击折叠────────────────┘
默认 (无存储值) = 收起 (RightChatRail.tsx:53)
存储键 star-chat-rail-open = "1" | "0" (RightChatRail.tsx:58, :68)
```

**消息状态 (客户端)**

```
human:           sent  (创建即为 sent, chatStore.ts:228)
                 没有到 delivered / read 的代码路径
agent / system:  任意 ──打开话题 (setActiveTopic / markTopicRead)──> read (chatStore.ts:262, :276)
```

**发送流程 (当前代码)**

1. `SideChatPanel.send` 读取草稿，空则返回 (`frontend/src/components/chat/SideChatPanel.tsx:112-113`)。
2. 若 `backendConnected` 为假，设置错误提示并返回 (`:114-117`)。`backendConnected` 为 `groupSession.status === "ready"` (`:108-109`)。
3. `GLOBAL` 时校验授权目标 (`:120-129`)。
4. 派发 `physis-burst` 事件 (`:131-134`)。
5. 调用 `reply` 写入本地 store，清空草稿 (`:135-146`)。

门控的实际取值: 群组会话的 `ready` 只在 `WorktreeGroupApiProvider` 挂载时产生 (`frontend/src/lib/group/groupProjection.tsx:92-96`)；该 provider 仅在 `Providers` 收到非空 `runDirectorySession` 时挂载 (`frontend/src/app/providers.tsx:52-59`)；根布局渲染 `<Providers>` 时未传入该属性 (`frontend/src/app/layout.tsx:75`)。在基线代码中，默认 Web 构建的发送按钮恒为禁用 (`SideChatPanel.tsx:484`)。门控就绪时，发送仍只写入本地 store，不发起网络请求。

**设计意图的发送流程 (未实现)**: 底栏提交携带 `scope`、`target_worktree_ids`、`session_id`、`entity_refs` 与 `Idempotency-Key`，服务端在一个事务中写入幂等回执、会话、加密正文、排队的 run 与审计，只有提交成功才返回 `queued` (`docs/basic-design.md:4472-4488`)。L0 Agent 随后执行授权范围内的动作 (`docs/architecture/2026-09-03-langgraph/02-basic-design.md:354-356`)。

### 4.5 权限与安全

- 客户端的授权目标校验仅比对本地 worktree 列表 (`frontend/src/components/chat/SideChatPanel.tsx:68`、`:125`)，不构成授权；页面文案也说明 "选择授权目标不授予权限" (`frontend/src/app/worktree/[id]/group/page.tsx:3467`)。
- 服务端提交路径: 先校验 actor 与 `chat:submit` 权限 (`crates/star-api-rest/src/group_api/scoped_chat.rs:278-279`)，逐个解析授权目标 (`:298-307`)，校验消息引用的 worktree 必须在目标集合内 (`:308-314`)，幂等键必须为 UUID (`:448-454`)。
- 数据库七张表启用 RLS (`db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql:204-280`)。
- 正文加密与到期删除未实现 (FR-45-18)。客户端 localStorage 明文保存消息，属于未受控的持久化 (`frontend/src/lib/chat/chatStore.ts:291-305`)。
- 任务卡 CLI 命令与交接指令会以 `human` 身份写入话题，身份固定为字面量 `"Ulysses"` (`frontend/src/components/board/WorkItemDetailDrawer.tsx:979`、`:983`；`frontend/src/components/chat/SideChatPanel.tsx:138`、`:143`)，未取自登录会话。

### 4.6 依赖关系

| 依赖 | 方向 | 位置 | 说明 |
|---|---|---|---|
| Zustand `persist` | 状态持久化 | `frontend/src/lib/chat/chatStore.ts:18-19` | 无容量上限 |
| 群组会话状态 | 门控 | `frontend/src/components/chat/SideChatPanel.tsx:36`、`:108` | 依赖 `runDirectorySession` 宿主契约 |
| 工作区 store 的 worktree 列表 | GLOBAL 目标候选 | `frontend/src/components/chat/SideChatPanel.tsx:68` | 本地 seed 数据 |
| `StatusNotice` | 未接入呈现 | `frontend/src/components/chat/SideChatPanel.tsx:39`、`:301` | |
| `DmCenterPanel` | 即时通信子面板 | `frontend/src/components/chat/RightChatRail.tsx:26`、`:215` | 归属 F15 |
| `ContextPanel` / `estimateTokens` | 上下文估算 | `frontend/src/components/chat/RightChatRail.tsx:25` | 仅 `estimateTokens` 被使用 (`:46`) |
| Physis 动效 | 发送时的视觉事件 | `frontend/src/components/chat/SideChatPanel.tsx:133` → `frontend/src/components/effects/PhysisBackdrop.tsx:539` | |
| Group API 客户端 | 授权目标列表 | `frontend/src/lib/group/worktreeGroupApi.ts:1152-1162` | 已使用 |
| `star-api-rest` group API | 服务端契约 | `crates/star-api-rest/src/group_api.rs:806`、`:823` | |

### 4.7 页面设计

本功能拥有的页面路由为 `/worktree/chat`，以及作为全局组件挂载在 AppShell 布局下的右侧栏。`/worktree/[id]/group` 的聊天区归属 F02，本节不展开，仅在 §5 与 §6 说明其与本功能的重复关系。

### 4.7.1 /worktree/chat

**文件**: `frontend/src/app/worktree/chat/page.tsx` (页面导出 `WorktreeChatPage` `:355-361`；内部组件 `ChatInner` `:35-353`)。

**布局**: `frontend/src/app/worktree/layout.tsx:15-18` 以 `<AppShell>` 包裹页面，提供顶栏 `AppHeader` (`frontend/src/components/AppShell.tsx:48-50`)、主区 (`:57-73`) 与全局右侧栏 `RightChatRail` (`:77`)。页面自身区域: 顶部 tabs (`frontend/src/app/worktree/chat/page.tsx:150-174`)、左侧话题列表 (`:176-225`)、中部消息区 (`:228-290`)、底部输入栏 (`:293-348`)。同一路由上存在两个输入框: 页面底栏与右侧栏的输入。

**组件树**:

- `WorktreeLayout` (`frontend/src/app/worktree/layout.tsx:17-18`)
  - `AppShell` (`frontend/src/components/AppShell.tsx:31`)
    - `AppHeader` (`:48-50`)
    - `main` (`:61-73`) → `WorktreeChatPage` (`frontend/src/app/worktree/chat/page.tsx:355`) → `Suspense` → `ChatInner` (`:35`)
    - `RightChatRail` (`AppShell.tsx:77`) → `SideChatPanel compact` (`frontend/src/components/chat/RightChatRail.tsx:268`)

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 存在活动话题 | 标题 `refId · title` 与消息列表 (`frontend/src/app/worktree/chat/page.tsx:231-236`、`:246-290`) | ✅ |
| 加载 | 页面不发起读取 | 不适用 (数据全部来自 localStorage) | 不适用 |
| 空 | 无话题或话题无消息 | 文案 "点击左侧话题开始聊天，或从任务卡进入" 与 "暂无消息" (`frontend/src/app/worktree/chat/page.tsx:247-254`) | ✅ |
| 错误 | localStorage 访问失败 | 页面无错误分支 | ⬜ |
| 未授权 | `GLOBAL` 未选目标 | 页面没有范围切换器，发送不做授权校验 (`frontend/src/app/worktree/chat/page.tsx:78-92`) | ⬜ |
| 未接入 | 后端未接入 | 页面不显示未接入标识；发送直接写入本地 store (`frontend/src/app/worktree/chat/page.tsx:89`) | ⬜ |
| 禁用 | 草稿为空 | 发送按钮禁用 (`frontend/src/app/worktree/chat/page.tsx:341`) | ✅ |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 打开 `?task=` 深链 | URL 含 `task` 参数 | `openTopicForTask(urlTaskId, urlTaskTitle)` 并设为活动话题 (`frontend/src/app/worktree/chat/page.tsx:37-38`、`:57-65`) | chatStore (localStorage) | 🟡 (refId 为任务 key，与抽屉不一致，见 FR-45-07) |
| 切换 "任务卡聊天" / "全局聊天" | 无 | 切换左侧列表 (`frontend/src/app/worktree/chat/page.tsx:153-161`、`:165-172`) | 本地 state | ✅ |
| 选择任务话题 | 列表项存在 | 设为活动话题，非人类消息标记为已读 (`frontend/src/app/worktree/chat/page.tsx:192`) | chatStore | ✅ |
| 选择会话 | 会话存在 | `openTopicForSession` 并设为活动话题 (`frontend/src/app/worktree/chat/page.tsx:115-117`) | chatStore | ✅ |
| 新建会话 | 全局 tab | 本地新建 (`frontend/src/app/worktree/chat/page.tsx:209-212`) | chatStore，无服务端 | 🟡 |
| 展开或折叠子会话 | 存在子会话 | 切换折叠集合 (`frontend/src/app/worktree/chat/page.tsx:121-127`) | 本地 state | ✅ |
| 开启新话题模式 | 无 | 显示标题输入 (`frontend/src/app/worktree/chat/page.tsx:313-323`、`:294-311`) | 本地 state | ✅ |
| 发送 | 草稿非空 | `reply` 写入本地消息，清空草稿 (`frontend/src/app/worktree/chat/page.tsx:78-92`) | chatStore，无后端 | 🟡 |
| Enter 发送 | 无 Shift | 同发送 (`frontend/src/app/worktree/chat/page.tsx:327-332`) | 同上 | 🟡 |

**数据**: 来源为 chatStore，字段 `topics`、`globalSessions`、`activeTopicId`、`chatScope`。`globalSessions` 包含四条固定示例会话 (`frontend/src/lib/chat/chatStore.ts:130-138`)，GLOBAL 标签页直接展示它们。无 REST 数据来源。

**与文档设计的差距**:

- FR-45-05、FR-45-09: 页面发送未连接后端或 Agent。
- FR-45-10: 页面缺少未接入提示，也没有门控。
- FR-45-04、FR-45-06: 页面没有范围切换器，GLOBAL 无授权目标。
- FR-45-11: 页面没有引用回复，仅右侧栏具备 (`frontend/src/components/chat/SideChatPanel.tsx:349-375`)。
- FR-45-21: 消息与会话无容量上限。
- 设计 `docs/basic-design.md:4301` 要求 "全系统只保留一套底栏 Chat Bar"，本页与右侧栏并存两个输入框。

### 4.7.2 (app)/*、canvas/*、ops、worktree/* 下的全局右侧栏

**文件**: `frontend/src/components/chat/RightChatRail.tsx` (组件 `RightChatRail` `:29-273`)。挂载点 `frontend/src/components/AppShell.tsx:21`、`:77`。

**布局**: 右侧栏为 `fixed top-0 right-0 z-40 h-screen` (`RightChatRail.tsx:94-98`)，宽度 `w-80` 或 `w-14` (`:97`)。主区通过 `paddingRight: var(--chat-rail-w, 56px)` 让出宽度 (`AppShell.tsx:59`)，宽度值由 `RightChatRail.tsx:73`、`:80` 写入根元素。右栏内自上而下: 标题或展开按钮行 (`:101-143`)、Agent 设置行 (`:146-198`)、即时通信折叠区 (`:201-219`)、范围切换器 (`:222-263`)、聊天面板 (`:266-270`)。

**挂载覆盖**: 通过 AppShell 的路由为 `(app)/*` (`frontend/src/app/(app)/layout.tsx:43-49`)、`canvas/*` (`frontend/src/app/canvas/layout.tsx:15-18`)、`ops` (`frontend/src/app/ops/layout.tsx:15-18`)、`worktree/*` (`frontend/src/app/worktree/layout.tsx:15-18`)。以下顶层路由不在这些布局之下，且其页面文件未引用 `AppShell`，因此不渲染右侧栏: `admin`、`agent`、`audit`、`automation`、`automation-debug`、`board`、`chrono-vibe`、`collaboration`、`comment`、`context`、`development`、`feedback`、`identity`、`integration`、`local-runtime`、`notification`、`offline`、`permission`、`planning`、`project`、`refactor`、`relation`、`remote`、`scm`、`search`、`tenant`、`terminal-stack-demo`、`validation`、`wasm-demo`、`work-item` (列表页)、`workflow`、`workspace`。根路径重定向到 `/inbox` (`frontend/src/app/page.tsx:11-12`)。

**组件树**:

- `AppShell` (`frontend/src/components/AppShell.tsx:31`)
  - `RightChatRail` (`:77`)
    - 标题行与收起、展开按钮 (`frontend/src/components/chat/RightChatRail.tsx:101-143`)
    - Agent 设置行: 模型下拉 `:153-162`、effort 下拉 `:166-175`、思考模式开关 `:177-186`、自动模式开关 `:187-195`
    - 即时通信折叠区 → `DmCenterPanel` (`:201-219`，归属 F15)
    - 范围切换器 (`:222-263`)
    - `SideChatPanel compact` (`frontend/src/components/chat/SideChatPanel.tsx:51`，`:266-270`)

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 默认 (无存储值) | 首次访问 | 收起为 56px 边条 (`frontend/src/components/chat/RightChatRail.tsx:53`) | 🟡 (AGENTS.md:22 要求默认显示聊天) |
| 收起 | 点击收起按钮，或存储值为 "0" | 56px 边条，展开按钮与未读徽标 (`RightChatRail.tsx:101-143`) | ✅ |
| 展开 | 点击展开按钮，或存储值为 "1" | 320px 面板 (`:97`、`:146-270`) | ✅ |
| 加载 | 无 | 不适用 | 不适用 |
| 空 | 无活动话题 | 面板文案 "从任务卡「聊天」进入，或切「全局」选会话" (`frontend/src/components/chat/SideChatPanel.tsx:312-318`) | ✅ |
| 错误 | localStorage 读写失败 | 静默忽略 (`RightChatRail.tsx:57-62`、`:67-71`) | ✅ |
| 未授权 | `GLOBAL` 未选目标，或目标已失效 | 错误提示 `SideChatPanel.tsx:428-436`；发送禁用 `:484` | 🟡 (判断仅在本地) |
| 未接入 | `backendConnected` 为假 | 标题右侧 "未接入" 徽标 (`SideChatPanel.tsx:296-302`)；底部说明 (`:493-500`) | 🟡 (徽标无条件显示，见 FR-45-10) |
| 禁用 | 草稿为空，或未接入，或 GLOBAL 无目标 | 发送按钮禁用 (`SideChatPanel.tsx:484`) | ✅ |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 展开或收起 | 无 | 切换宽度并写入存储 (`RightChatRail.tsx:64-76`) | localStorage `star-chat-rail-open` | ✅ |
| 切换 WORKTREE / GLOBAL | 无 | 写入 `chatScope` (`:228-255`) | chatStore 持久化 | ✅ |
| 选择模型或 effort | 无 | 写入 `agentSettings` (`:153-175`) | chatStore 持久化，无消费者 | 🟡 |
| 切换思考模式或自动模式 | 无 | 布尔切换 (`:177-195`) | chatStore 持久化，无消费者 | 🟡 |
| 选择 GLOBAL 授权目标 | 处于 GLOBAL | 写入 `globalAuthTargetId` (`SideChatPanel.tsx:405-412`) | chatStore 持久化 | 🟡 |
| 发送 | 草稿非空，门控为真，GLOBAL 目标有效 | 本地写入消息 (`SideChatPanel.tsx:111-147`) | chatStore，无后端 | 🟡 |
| 引用回复 | 消息非系统消息 | 显示引用横幅 (`:369-375`、`:385-391`) | 本地 state | ✅ |
| 新建话题 | 活动话题存在 | 在同一 ref 下创建话题 (`:135-141`) | chatStore，无后端 | 🟡 |
| 展开会话子树 | 存在子会话 | 切换折叠 (`:149-156`) | 本地 state | ✅ |
| 新建会话 | 全局 tab | 本地新建会话 (`:259-274`) | chatStore，无后端 | 🟡 |

**数据**: 来源为 chatStore (`topics`、`chatScope`、`activeTopicId`、`agentSettings`、`globalAuthTargetId`、`globalSessions`；`frontend/src/components/chat/RightChatRail.tsx:31-34`、`:86-87`；`frontend/src/components/chat/SideChatPanel.tsx:53-58`) 与工作区 store 的 `worktrees` (`SideChatPanel.tsx:68`)。无 REST 数据来源。

**与文档设计的差距**:

- FR-45-01: 顶层路由未挂载右侧栏，与 "所有界面都要" 的设计注释不一致 (`RightChatRail.tsx:13-14`)。
- FR-45-03: 默认收起，与 `AGENTS.md:22` 冲突。
- FR-45-09、FR-45-05: 发送不触达后端。
- FR-45-10: 未接入徽标与发送可用状态不一致。
- FR-45-13: Agent 设置没有消费者。
- FR-45-14: 上下文压缩为死代码。
- FR-45-12: 人类消息状态不前进。
- 设计 `docs/basic-design.md:4301` 要求 "全系统只保留一套底栏 Chat Bar"，本栏与 `/worktree/[id]/group` 的底栏并存 (F02)。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 全局右侧栏 | `frontend/src/components/chat/RightChatRail.tsx` | 🟡 | `:53` 默认收起；`:73`、`:97` 宽度；`:222-263` 范围切换器；`:146-198` Agent 设置 |
| AppShell 挂载 | `frontend/src/components/AppShell.tsx` | 🟡 | `:21`、`:77` 挂载；`:59` 主区留白；覆盖范围见 §4.7.2 |
| 聊天面板 | `frontend/src/components/chat/SideChatPanel.tsx` | 🟡 | `:111-147` 发送；`:158-200` 会话树；`:296-302` 未接入徽标；`:484` 发送禁用 |
| 客户端聊天存储 | `frontend/src/lib/chat/chatStore.ts` | 🟡 | `:150-184` 任务话题；`:215-236` 本地 reply；`:130-138` 示例会话；`:290-305` 持久化 |
| 聊天页 | `frontend/src/app/worktree/chat/page.tsx` | 🟡 | `:37-38` 深链参数；`:78-92` 发送无门控；`:341` 发送禁用 |
| 任务卡聊天入口 | `frontend/src/components/board/KanbanCard.tsx` | ✅ | `:162-171` 聊天链接，key 作为 `task` 参数 |
| 工作项详情打开聊天 | `frontend/src/app/(app)/work-item/[id]/page.tsx` | ✅ | `:57-60` 打开话题 (key)；`:88-92` 按钮 |
| 任务抽屉的命令与交接写入 | `frontend/src/components/board/WorkItemDetailDrawer.tsx` | 🟡 | `:974-984` 以任务 id 建话题，绕过门控，身份为字面量 |
| 群组会话状态 | `frontend/src/lib/group/groupProjection.tsx` | 🟡 | `:59-60` 默认 unavailable；`:92-96` ready 条件；`:108-110` hook；未挂载于 Web 根布局 |
| Providers 挂载 | `frontend/src/app/providers.tsx` | 🟡 | `:52-59` 仅在有宿主会话时挂载 provider；根布局 `frontend/src/app/layout.tsx:75` 未传入 |
| Group API 客户端 (chat) | `frontend/src/lib/group/worktreeGroupApi.ts` | 🟡 | `:1137-1146` 提交方法无调用方；`:1152-1162` 目标列表已使用 |
| chat/targets 路由 | `crates/star-api-rest/src/group_api/scoped_chat.rs` | ✅ | `:165-175`、`:177-200`；`crates/star-api-rest/src/group_api.rs:823`；`crates/star-api-rest/src/main.rs:155` |
| chat/messages 路由 | `crates/star-api-rest/src/group_api/scoped_chat.rs` | 🟡 | `:271-335`；workflow 缺失返回 503 (`:330-334`，`group_api.rs:623-628`) |
| PgScopedChatWorkflow | `crates/star-api-rest/src/group_api/scoped_chat_store.rs` | 🟡 | `:66-88` 实现；`:57-63` 保护器 trait 无实现；生产未安装 (`main.rs:141-143`) |
| 聊天持久化迁移 | `db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql` | 🟡 | `:31-161` 七张表；`:204-280` RLS |
| `crates/api` 聊天路由 | `crates/api/src/chat.rs` | 🟡 | `:178-184` 路由工厂；`:191-284` LLM 分发；无生产挂载 |
| BFF 聊天路由 | `bff/src/routes/chat.rs`、`bff/src/lib.rs` | 🟡 | `bff/src/routes/chat.rs:240` 固定桩；`bff/src/lib.rs:57-59` 库内合并 |
| 孤立聊天面板 | `frontend/src/components/chat/ChatPanel.tsx` | 🟡 | `:256-275` 调用 BFF 并在失败时回退；仅被测试文件引用 (`ChatPanel.test.tsx:53`) |
| 上下文压缩 | `frontend/src/components/chat/RightChatRail.tsx` | ⬜ | `:25`、`:35-51`，无 JSX 引用 |
| L0 意图解析 | `scripts/automation/task_ops/nodes/bulk_node.py` | ⬜ | `:32` 仅引用 `parse_intent`，无定义 |
| Engineering Run 聊天路由 | 全仓库 | ⬜ | 无实现 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 发送不触达后端 (FR-45-05、FR-45-09) | 对话内容不会到达 Agent，也不会跨设备持久化 | 在 `chatStore` 之外增加一个经 `submitScopedChatMessage` 的提交路径，携带 `Idempotency-Key`，并以服务端回执为准更新状态 |
| 生产未安装 scoped chat workflow (FR-45-15) | 即使前端接入，提交也会返回 503 | 在 `main.rs` 中注入 `PgScopedChatWorkflow`，并实现 `TranscriptBodyProtector` |
| 门控在默认 Web 构建中恒为假 (FR-45-10) | 发送永远禁用，设计的 "就绪后可发送" 路径无法被验证 | 明确宿主会话的装配方式，或把门控改为基于 `chat/targets` 的可用性探测 |
| 就绪时仍写入本地 (FR-45-10) | 用户以为消息已发送，实际只是本地暂存 | 就绪时不写本地，或将本地消息标注为待同步 |
| 未接入徽标无条件显示 (FR-45-10) | 状态信息与按钮状态矛盾 | 徽标与门控使用同一判定 |
| `/worktree/chat` 无门控、无未接入提示 (FR-45-10) | 与右栏行为不一致，且消息写入不被提示 | 页面复用门控，或直接复用 `SideChatPanel` |
| 示例数据冒充真实会话 (FR-45-08) | 违反 AGENTS.md:22 "不得以示例数据冒充" | 移除 `seedGlobalSessions` 与开话题时的系统消息 (`chatStore.ts:130-138`、`:169-178`)，或明确标注为演示 |
| 任务话题 refId 不统一 (FR-45-07) | 同一任务出现两个话题 | 统一为任务 id 或 key，并在所有入口与抽屉一致 |
| 未读徽标计数所有消息 (FR-45-02) | 徽标不表示未读 (`RightChatRail.tsx:89`、`:132-138`) | 维护未读计数，按 `read` 状态递减 |
| 人类消息状态不前进 (FR-45-12) | 状态标签 "发送" 永久显示 | 在提交回执后前进到 delivered 或 read，或删除未实现的标签 |
| 默认收起 (FR-45-03) | 与 AGENTS.md:22 不一致 | 将默认值改为展开，或修订 AGENTS.md:22 |
| Agent 设置无消费者 (FR-45-13) | 设置项对回复无效 | 将设置随提交请求传递，并由 Agent 配置消费；模型列表改由已配置提供方生成 |
| 上下文压缩为死代码 (FR-45-14) | 代码误导读者，且计时器不是真实压缩 | 删除，或以后端压缩接口替换 |
| 本地聊天无上限 (FR-45-21) | localStorage 随使用无界增长 | 限制每话题消息数并分页，参照 `WBS-LANE-WORKSPACE-001.md:73` 的有界化要求 |
| 身份字面量 `"Ulysses"` (§4.5) | 所有消息归属固定用户 | 从登录会话取 actor 标识 |
| 群组页存在三处聊天表面 (§4.7.2) | 与 "全系统只保留一套底栏 Chat Bar" 冲突 | 由 F02 统一收敛，本功能只保留一个底栏 |
| 顶层路由无右侧栏 (FR-45-01) | 设计要求所有界面可用 | 在根布局挂载，或在设计中列明例外路由 |
| 无 L0 意图解析 (FR-45-20) | 底栏无法驱动 TMO | 实现 `parse_intent` 节点并接入提交路径 |
| 加密与到期删除缺失 (FR-45-18) | 正文明文留存，违反设计的 90 天保留要求 | 实现 `TranscriptBodyProtector` 与到期清理任务 |

## 7. 验收与测试

**现有测试**:

- `frontend/src/components/chat/ChatPanel.test.tsx`: 覆盖孤立组件 `ChatPanel`，不覆盖当前右侧栏。
- `frontend/src/components/chat/DmCenterPanel.test.tsx`、`frontend/src/lib/chat/dmStore.test.ts`、`frontend/src/lib/chat/imGateway.test.ts`: 归属 F15。
- `crates/api/src/chat.rs:313-` 内联测试 (含 `chat_routes_builds_router_without_error`，约 `:490`)。
- `bff/src/routes/chat.rs:305-403` 内联测试。

**未发现的测试**:

- 全仓库前端测试文件中，无引用 `chatStore`、`RightChatRail`、`SideChatPanel`、`chat-rail`、`chat-send`、`worktree/chat` 的测试 (`git grep` 检索结果仅 `ChatPanel.test.tsx` 命中)。
- 无 e2e 聊天规格。
- `crates/star-api-rest/src/group_api/scoped_chat.rs`、`scoped_chat_store.rs` 无 `#[cfg(test)]` 模块，`crates/star-api-rest/tests` 下无 chat 相关测试。

**已核对 (静态读取)**: 路由挂载关系、门控取值、持久化键、状态与文案的代码位置。

**未核对**:

- ❓ `chat/targets` 的运行时结果 (需要 Postgres 与有效 JWT)。
- ❓ 宿主在生产环境中是否提供 `runDirectorySession`；仓库内无调用方，宿主装配在本基线之外。
- ❓ 右侧栏在顶层路由上的缺失是否为有意例外；代码未说明。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/features/F01-…F17-…` 索引 (基线仅含 F01 至 F17) | 功能文档格式 | 无 F45 种子文档 | 仅作格式参照 |
| `docs/features/F02-branch-workspace.md` (FR-02-15、FR-02-17、§4.6、表中 chat/targets 与 chat/messages 行) | 群组页右栏与底栏、聊天发送未接通的判定、GLOBAL 目标选择 | F02 将 `/worktree/[id]/group` 的聊天区列为其范围 | 群组页归属 F02；本文仅引用其结论 |
| `docs/features/F04-task-board.md` (FR-F04-13，`:163-166`) | 任务卡聊天入口 | 无差异 | 入口的所有权归 F04，本文记录行为 |
| `docs/features/F15-inbox-notification-im.md` | 右栏私聊与群聊 (`DmCenterPanel`) | F15 本身描述了右栏 DM 的本地存储 | DM 与 IM 归 F15，本文只做引用 |
| `docs/features/F06-unified-canvas.md:16`、`docs/features/F12-file-session.md:232-234` | 群组底栏与右栏的几何与共享关系 | 仅提及，未定义本功能要求 | 不吸收为需求，只作交叉引用 |
| `docs/basic-design.md:4253`、`:4291`、`:4301`、`:4459-4488`、`:4494-4500` | Run 壳层底栏 Chat Bar、`WORKTREE` / `GLOBAL` 语义、七张表、幂等与审计规则、规范路由 | 设计用 Engineering Run 命名，而 `AGENTS.md:22` 对外名称为 Lane | 语义与表结构作为设计意图采纳；规范路由记为 ⬜；命名按 `AGENTS.md:22` 的对外用语在描述中保留原设计术语 |
| `docs/architecture/2026-09-03-langgraph/01-requirements.md:17`、`:21`、`:74`、`:178-181`、`:339` | L0 统一入口、UC-01、F-01 | 设计为固定底栏，当前代码的主入口为右栏 | L0 入口作为设计意图 (⬜)；底栏 scope 保留，依据 `AGENTS.md:22` |
| `docs/architecture/2026-09-03-langgraph/02-basic-design.md:131`、`:354-356`、`:1173`、`:1191` | 固定底栏组件、UI→L0 输入契约、scope 与授权上下文 | `:1191` 自述 "Group Shell 聊天栏 scope selector 真实前端接入尚待实现" | 与代码状态一致，记为 🟡/⬜ |
| `docs/architecture/2026-08-26-upgrade/adr/0046-langgraph-task-management-operations.md:22`、`:171` | L0 在底端聊天栏背后统筹；E2E 计划 | 实装未完成 | ⬜ |
| `docs/architecture/2026-08-26-upgrade/adr/0052-subtask-binding.md:24`、`:37` | 任务卡右键与 L0 chat bar 双入口 | 仅 chat bar 入口已有文档，代码无 | ⬜ |
| `docs/architecture/2026-09-09-subtask-binding/01-requirements.md:78-89` (UC-15) | 通过底栏派生子任务 | 无代码 | ⬜ |
| `docs/design/BD-CANVAS-001.md:188`、`docs/design/BD-CANVAS-WORKFLOW-001.md:163-190` | 群组共享底栏，WORKTREE / GLOBAL 显式切换 | 与代码的右栏形态不同 | 作为设计意图；差异列入 §6 |
| `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md:23`、`:57-60`、`:73` | 右栏为全局折叠栏，"默认展开=聊天"；范围切换与未接入标识已完成；聊天列表有界化未完成 | 默认展开与代码默认收起不一致 | 默认展开以 `AGENTS.md:22` 为准；有界化缺口纳入 FR-45-21 |
| `docs/architecture/2026-11-15-lane-workspace/REVIEW-2026-11-14-IMPLEMENTATION.md:53` | 右栏文件在树中 | 无差异 | 一致 |
| `docs/architecture/file-session-management/01-requirements.md:121` | 右栏层级 z-40，宽度 56px / 320px | 无差异 | 一致 |
| `AGENTS.md` (基线) 第 22 行 | "右侧默认显示聊天"；"底栏聊天保留 WORKTREE/GLOBAL scope"；"未接通授权数据的功能须显示未接入状态，不得以示例数据冒充" | 默认收起与第一句不一致；种子数据与第三句冲突 | 产品规则采纳；现状判定以代码为准，差异记入 §6 |
| `docs/arch-live/02-navigation-model.html:221-225` | 底栏聊天 scope 的二选一说明 | 与 `basic-design.md` 一致 | 不作为需求来源，仅交叉核对 |
| `frontend/src/components/chat/RightChatRail.tsx:13-14` 注释 | "所有界面都要" 的右侧栏要求 | 挂载覆盖不完整 | 作为设计意图；差异见 FR-45-01 |
| 代码 (§5 所列路径) | 实际现状 | 以代码为准 | 状态判定依据 |
