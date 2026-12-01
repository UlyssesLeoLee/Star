# F43 后端 API 门面与 MCP 服务

> 状态摘要: 三条入口均已有可编译、可挂载的代码: star-api-rest 的 REST `/api/v1/*`、star-mcp 的 MCP server (stdio 与 HTTP 两种 transport, 16 个 tool 声明)、前端 Next.js `/api/*` 门面。生产进程挂载 Bearer JWT 保护的 Group API (PostgreSQL)、无鉴权的镜像与补充路由, 以及进程内服务的 SCM 路由; MCP tool、Webhook 存储与多数前端门面为内存态或 mock 实现; API Key、限流、审计、MCP 入口 OAuth 2.1、OpenAPI 生成未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

为三类调用方提供稳定的接口门面:

- 前端 Web UI 与 Worktree 群组页面, 经同源 `/api/v1/*` rewrite 或 `/api/group/*` 代理访问 star-api-rest。
- 外部 AI Coding Agent, 经 MCP 协议调用 16 个领域 tool (stdio 拉起 `star-mcp` 进程, 或 Streamable HTTP POST `/`)。
- 集成方与本地工具, 经 REST `/api/v1/*` 调用 MCP tool 镜像、Webhook 管理、Star-EI 排他接口等。

本文档以 `star-api-rest` (`crates/star-api-rest`)、`star-mcp` (`crates/star-mcp`) 与前端 `frontend/src/app/api` 门面为对象, 同时记录 `frontend/next.config.js` 的同源转发。

### 1.2 范围内 / 范围外

| 范围内 | 范围外 |
|---|---|
| REST 路由注册、生产组装 (`crates/star-api-rest/src/main.rs`)、鉴权扩展器、错误模型、响应封装 | 各业务域 (worktree、work item、canvas、hook policy 等) 的路由语义, 由各自功能文档承担 |
| MCP transport、JSON-RPC 分发、16 个 tool 的入口与错误模型、MCP 资源与 prompt 入口 | 各 tool 背后领域服务的业务规则 |
| 前端 `/api/*` 门面路由、group 代理、gemarc MCP 代理、`/api/v1` rewrite | 前端页面与组件 (见各业务功能文档) |
| ADR-0026 的 REST 与 MCP 两个通道 | ADR-0026 的 CLI 通道与 AGENTS.md bootstrap 通道 (未在本基线核对, 见第 6 节) |
| OAuth2 端点的路由定义与生产挂载状态 | OAuth2 授权流程的安全论证与 PKCE 细节 |

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 前端用户 (浏览器) | 打开 Worktree 群组、收件箱、画布、Agent 页面; 页面请求经同源 `/api/v1/*` 或 `/api/group/*` 到达后端 |
| 外部 AI Coding Agent | 通过 MCP `initialize`、`tools/list`、`tools/call` 查询 issue、worktree、代码符号, 创建 worktree, 发起 merge request, 运行 validation, 调用 `submit` |
| 集成方 | 通过 REST 调用 16 个 MCP tool 的镜像路由, 管理 Webhook endpoint, 查询投递记录并重放 |
| 本地开发者 | 直接访问 `127.0.0.1:8081` (REST) 或 `127.0.0.1:8080` (MCP HTTP), 或用 `star-mcp --transport stdio` 本地调试 |
| 维护者 | 经 `/api/v1/health` 检查服务可用性; 依据错误模型 (`crates/star-mcp/src/error.rs`) 排查失败 |

## 3. 需求

优先级取值说明: `MVP` 与 `Phase 2+` 取自 ADR-0032 §2.2; `W1` 与 `W2` 取自 WBS-BACKEND-SUPPORT-001 §1 与 §2; `设计` 取自 ADR-0026 或 `crates/star-api-rest/src/lib.rs` 模块文档中的既定设计; `—` 表示源文档未给优先级。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-43-01 | REST 统一前缀 `/api/v1` 与健康检查 `GET /api/v1/health` | 设计 (ADR-0026 §2.1) | ✅ | `crates/star-api-rest/src/lib.rs:90`, `crates/star-api-rest/src/lib.rs:136` |
| FR-43-02 | 生产进程组装 Group API、补充模块与 SCM 路由, 监听 `127.0.0.1:8081` (可由环境变量覆盖) | 设计 | ✅ | `crates/star-api-rest/src/main.rs:87`, `crates/star-api-rest/src/main.rs:155`, `crates/star-api-rest/src/main.rs:164`, `crates/star-api-rest/src/main.rs:166` |
| FR-43-03 | 16 个 MCP tool 的 REST 镜像路由 | 设计 (ADR-0026 §2.1 REST 通道) | ✅ | `crates/star-api-rest/src/lib.rs:208-267` (映射见 4.3) |
| FR-43-04 | 镜像路由与 Group API 使用同一 Bearer JWT 鉴权 | 设计 (ADR-0032 §2.4 ⑤) | 🟡 | Group API 的 handler 取 `AuthUser` (`crates/star-api-rest/src/group_api/work_items.rs:777`); 镜像路由的 handler 不取 `AuthUser` (`crates/star-api-rest/src/routes/work_items.rs:97-101`) |
| FR-43-05 | `Authorization: Bearer <api_key>` 鉴权 | — (lib.rs 模块文档引用 spec §1.3) | ⬜ | `crates/star-api-rest/src/middleware/auth.rs:23` 为 pass-through stub; 无 API Key 存储 |
| FR-43-06 | 按 key 限流 60 req/min | — (lib.rs 模块文档引用 spec §1.4) | ⬜ | `crates/star-api-rest/src/middleware/rate_limit.rs:21` 为 pass-through stub; `crates/star-api-rest/src/main.rs` 未挂载任何全局层 |
| FR-43-07 | 审计中间件落 `api_key_audit_log` | — (lib.rs 模块文档引用 spec §5.1) | ⬜ | `crates/star-api-rest/src/middleware/audit.rs:20` 为 pass-through stub |
| FR-43-08 | REST 错误模型 6 字段 | 设计 (ADR-0032 §2.3) | 🟡 | `crates/star-api-rest/src/error.rs:24-36` 字段为 code, message, source_module, source_kind, retriable, hint; ADR 字段名 error, recoverable, suggested_actions, trace_id, details 未采用 |
| FR-43-09 | 错误码到 HTTP 状态码的映射 | 设计 | ✅ | `crates/star-api-rest/src/error.rs:826-901` (例: `NOT_IMPLEMENTED` 829, `VALIDATION_FAILED` 830) |
| FR-43-10 | 统一响应封装 data 与 meta | 设计 (lib.rs 模块文档) | ✅ | `crates/star-api-rest/src/response.rs:48`, `crates/star-api-rest/src/response.rs:52` |
| FR-43-11 | 生产 Group API 从 JWT 解析调用方身份 (`AuthUser`) 并校验设备代际 | 设计 | ✅ | `crates/star-api-rest/src/auth/mod.rs:28`, `crates/star-api-rest/src/auth/mod.rs:278`, `crates/star-api-rest/src/auth/mod.rs:319`; `crates/star-api-rest/src/group_api.rs:202` |
| FR-43-12 | MCP stdio transport, JSON-RPC 2.0 逐行帧 | MVP (ADR-0032 §2.1) | ✅ | `crates/star-mcp/src/main.rs:116-121`; `crates/star-mcp/src/transport.rs:264-270` |
| FR-43-13 | stdio 模式下 stdout 只输出协议帧, 日志走 stderr | MVP (ADR-0032 §2.5) | ✅ | `crates/star-mcp/src/main.rs:118` (`eprintln!` 横幅); `crates/star-mcp/src/main.rs:121` (`run_session` 仅写协议帧) |
| FR-43-14 | 声明 16 个 tool (含 `submit`) | MVP 13 + submit + Phase 2+ 2 (ADR-0032 §2.2) | ✅ | `crates/star-mcp/src/transport.rs:85-247` (名称见 4.3) |
| FR-43-15 | `tools/call` 分发到 tool, 未知 tool 返回错误 | MVP | ✅ | `crates/star-mcp/src/transport.rs:305`, `crates/star-mcp/src/transport.rs:352-370` (未知 tool 在 `crates/star-mcp/src/transport.rs:370`) |
| FR-43-16 | MCP 错误模型 6 字段, 通过 JSON-RPC `error.data` 返回 | MVP (ADR-0032 §2.3) | 🟡 | `crates/star-mcp/src/error.rs:63-76` (字段 code, message, source_module, source_kind, retriable, hint); `crates/star-mcp/src/transport.rs:305` 将 `McpError` 序列化进 `error.data` |
| FR-43-17 | tool 使用领域服务执行并返回领域对象 | MVP | 🟡 | `crates/star-mcp/src/tools/get_issue.rs:25-27` (进程内 `OnceLock` 的 `InMemoryWorkItemService`); 持久化 ⬜ |
| FR-43-18 | tool 以调用方身份与租户执行 | MVP (ADR-0032 §2.4 ⑤) | 🟡 | `crates/star-mcp/src/tools/get_issue.rs:59` (每次调用新建 `Uuid::new_v4()` 租户的 nil actor); `crates/star-mcp/src/tools/get_issue.rs:64` (`TenantId::new()`); 调用方身份未进入 tool 参数 |
| FR-43-19 | MCP 入口校验 OAuth 2.1 与 issuer | MVP (ADR-0032 §2.4 ⑤) | ⬜ | `crates/star-mcp/src/transport_http.rs` 与 `crates/star-mcp/src/transport.rs` 无鉴权分支 |
| FR-43-20 | stateless core: 服务端不持有 agent 会话状态 | MVP (ADR-0032 §2.1, §2.4 ①) | 🟡 | `crates/star-mcp/src/transport_http.rs:82` (`SessionStore` 持有会话, 用于 SSE 重连); stdio 路径无会话状态 |
| FR-43-21 | `tools/list` 元数据含 `ttlMs` 与 `cacheScope` | MVP (ADR-0032 §2.4 ④) | ⬜ | `crates/star-mcp/src` 中无 `ttlMs` 或 `cacheScope` (grep 0 命中) |
| FR-43-22 | 协议版本与 2026-07-28 规范一致 | MVP (ADR-0032 §1) | 🟡 | `crates/star-mcp/src/transport.rs:279` 返回 `"2025-06-27"` |
| FR-43-23 | MCP Streamable HTTP transport (POST `/`, SSE, 会话重连) | Phase 2+ (ADR-0032 §2 决策, §3 备选 A) | 🟡 | `crates/star-mcp/src/transport_http.rs:62` (默认 `127.0.0.1:8080`), `crates/star-mcp/src/transport_http.rs:135`, `crates/star-mcp/src/transport_http.rs:140-143`; 已实现但超出 ADR MVP 范围 |
| FR-43-24 | Universal Submit 12 步 | MVP (ADR-0032 §2.2) | 🟡 | `crates/star-mcp/src/tools/submit.rs:77-80` (步骤 9-12 写死 mock); `crates/star-mcp/src/tools/submit.rs:230`, `crates/star-mcp/src/tools/submit.rs:236`, `crates/star-mcp/src/tools/submit.rs:243` (步骤 7 dry-run); `crates/star-mcp/src/tools/submit.rs:256` (`-p2mock` MR id) |
| FR-43-25 | Webhook 管理: endpoint CRUD、测试、投递记录、重放 | 设计 (lib.rs 模块文档) | 🟡 | `crates/star-api-rest/src/lib.rs:269-276`; `crates/star-api-rest/src/routes/webhooks.rs:98`, `crates/star-api-rest/src/routes/webhooks.rs:103` (进程内 `OnceLock` 存储) |
| FR-43-26 | Star-EI 排他接口 8 路由 | 设计 (lib.rs 模块文档) | ⬜ | 路由已注册 `crates/star-api-rest/src/lib.rs:303-322`; 各 handler 返回 501, 如 `crates/star-api-rest/src/routes/ex_01.rs:33`, `crates/star-api-rest/src/routes/ex_02.rs:46` |
| FR-43-27 | OAuth2 端点: authorize, token, jwks, introspect, revoke | 设计 (lib.rs 模块文档) | 🟡 | 路由定义 `crates/star-api-rest/src/lib.rs:333-342`; 组合入口 `crates/star-api-rest/src/lib.rs:350`; `crates/star-api-rest/src/main.rs` 未调用 `build_router_with_oauth` |
| FR-43-28 | OpenAPI 3.1 自动生成 | — (lib.rs 模块文档) | ⬜ | `crates/star-api-rest/src/lib.rs:67` 明确未实装 |
| FR-43-29 | 前端 `/api/v1/*` 同源转发到 star-api-rest | W2 (WBS §2 W2.2) | ✅ | `frontend/next.config.js:46-56` (rewrite, 后端默认 `http://127.0.0.1:8081`, `frontend/next.config.js:50`) |
| FR-43-30 | 前端 `/api/group/*` 代理: 方法白名单、同源校验、路径白名单、Cookie 转 Bearer | 设计 | ✅ | `frontend/src/app/api/group/[...path]/route.ts:45`, `:68-76`, `:108`, `:113`, `:117-124`, `:155`, `:177` |
| FR-43-31 | 前端 gemarc MCP 代理: tool 白名单 | 设计 (route.ts 注释引用 INTEGRATION-MAP-GITHUB-REPOS-001 §2.1) | ✅ | `frontend/src/app/api/gemarc/route.ts:25`, `:40`, `:52`, `:55`, `:63` |
| FR-43-32 | 前端 `/api/*` 业务门面覆盖 12 组接口 | W1 (WBS §1 W1.1-W1.11) | 🟡 | 路由文件均存在; 按组状态见第 5 节; 多数仍返回 mock |
| FR-43-33 | 门面不以 mock 数据冒充真实数据 | 设计 (`frontend/src/app/api/notifications/route.ts` 注释) | 🟡 | `frontend/src/app/api/notifications/route.ts:30` 返回 410; 仍返回 mock 的路由见第 5 节 |
| FR-43-34 | `/tasks/api/tmo/spawn_subtask` 代理到 FastAPI 8080 | W2 (WBS §0 "调用路径待核对") | 🟡 | `frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts:24`; 路径位于 `/tasks/api/*`, 不在 `/api/*` 前缀下 |
| FR-43-35 | CLI 通道 `star` 与 `--json` 稳定 schema | 设计 (ADR-0026 §2.1) | ❓ | 本基线未核对 CLI crate; 确认方法: `git grep -l "agent-api/v1" 637ed19d -- crates` |
| FR-43-36 | AGENTS.md bootstrap 通道 | 设计 (ADR-0026 §2.1) | ❓ | 本基线未核对; 确认方法: `git ls-tree 637ed19d -- AGENTS.md` 与内容 |

## 4. 设计

### 4.1 概念模型

```
调用方
  ├─ 浏览器 ──► Next.js (frontend)
  │               ├─ /api/v1/*      rewrite ──► star-api-rest :8081
  │               ├─ /api/group/*   proxy   ──► star-api-rest (Bearer JWT)
  │               ├─ /api/gemarc    proxy   ──► GemArc MCP (本地 8760 / 远端)
  │               └─ /api/* 业务门面 (mock 或转发)
  ├─ REST 集成方 ──► star-api-rest :8081  /api/v1/* (+ /oauth/*)
  └─ MCP 客户端 ──► star-mcp
                     ├─ stdio  (进程 fork-exec)
                     └─ HTTP   POST / :8080 (SSE)
```

核心概念:

- **Router 组装单元**: `build_router` (`crates/star-api-rest/src/lib.rs:115`)、`build_supplemental_routers` (`crates/star-api-rest/src/lib.rs:165`)、`build_scm_router` (`crates/star-api-rest/src/lib.rs:192`)、`build_legacy_mirror_routes` (`crates/star-api-rest/src/lib.rs:205`)、`build_oauth_router` (`crates/star-api-rest/src/lib.rs:333`)。生产入口只使用 Group API、补充模块与 SCM 三段 (`crates/star-api-rest/src/main.rs:155-166`)。
- **Actor**: 生产 Group API 使用 `AuthUser` (`crates/star-api-rest/src/auth/mod.rs:278`); 镜像路由与 MCP tool 使用构造出的默认 actor (见 4.5)。
- **错误模型**: `RestError` (`crates/star-api-rest/src/error.rs:24`) 与 `McpError` (`crates/star-mcp/src/error.rs:63`) 共用 6 字段语义, 字段名取代码实现; ADR-0032 的字段名作为目标 (见第 6 节)。
- **Tool**: MCP 中的领域操作单元, 16 个, 名称固定于 `crates/star-mcp/src/transport.rs:85-247`。
- **门面路由**: 前端 `frontend/src/app/api/` 目录下各 `route.ts`, 面向浏览器, 不是 MCP 工具。

### 4.2 数据模型

本门面层不拥有持久化表。运行时状态如下:

| 状态 | 位置 | 生命周期 | 证据 |
|---|---|---|---|
| Webhook endpoint 存储 | `EndpointStore` (进程内 `OnceLock`) | 进程 | `crates/star-api-rest/src/routes/webhooks.rs:98-100` |
| Webhook 投递存储 | `DeliveryStore` (进程内 `OnceLock`) | 进程 | `crates/star-api-rest/src/routes/webhooks.rs:103-104` |
| 生产 Group API 持久化 | PostgreSQL 连接池 (`PgConfig`, `connect_pool`, `GroupApiState::new(jwt, pool)`) | 数据库 | `crates/star-api-rest/src/main.rs:101-105`, `crates/star-api-rest/src/main.rs:141` |
| 生产 SCM 服务 | `InMemoryScmService::new_for_test()` 单一共享实例 (`ScmApiState`) | 进程 | `crates/star-api-rest/src/main.rs:149-153` |
| MCP tool 领域服务 | `InMemoryWorkItemService` 等 (`OnceLock`) | 进程 | `crates/star-mcp/src/tools/get_issue.rs:25-27` |
| MCP SSE 会话 | `SessionStore` | TTL, GC 任务每 60s 清理 | `crates/star-mcp/src/transport_http.rs:82`, `crates/star-mcp/src/transport_http.rs:96` |
| 前端门面数据 | `frontend/src/mocks/data/*` | 构建期静态 | `frontend/src/app/api/api-keys/route.ts:12`, `frontend/src/app/api/comments/route.ts:12` |

REST 错误结构 (代码实现):

| 字段 | 类型 | 说明 | 证据 |
|---|---|---|---|
| code | String | 标准化错误码 (大写下划线) | `crates/star-api-rest/src/error.rs:26` |
| message | String | 可读描述 | `crates/star-api-rest/src/error.rs:28` |
| source_module | String | 来源模块 | `crates/star-api-rest/src/error.rs:30` |
| source_kind | String | 来源分类 | `crates/star-api-rest/src/error.rs:32` |
| retriable | bool | 是否可重试 | `crates/star-api-rest/src/error.rs:34` |
| hint | String | 恢复提示 | `crates/star-api-rest/src/error.rs:36` |

MCP 错误结构与 REST 同名同义, 定义于 `crates/star-mcp/src/error.rs:63-76`, 其中 `hint` 为 `Option<String>`。

响应封装: `RestResponse<T>` 含 `data` 与 `meta: ResponseMeta` (`crates/star-api-rest/src/response.rs:48-52`)。

### 4.3 接口

#### 4.3.1 REST `/api/v1/*` (star-api-rest)

| 路径 | 方法 | 用途 | 鉴权 (代码现状) | 状态 | 证据 |
|---|---|---|---|---|---|
| `/api/v1/health` | GET | 健康检查 | 无 | ✅ | `crates/star-api-rest/src/lib.rs:136` |
| `/api/v1/work-items` | GET, POST | 搜索, 创建 | 无 (默认 actor) | 🟡 | `crates/star-api-rest/src/lib.rs:208`; `crates/star-api-rest/src/routes/work_items.rs:97-101`, `:221` |
| `/api/v1/work-items/current` | GET | 当前任务 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:209` |
| `/api/v1/work-items/{id}` | GET, PATCH | 详情, 更新 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:210-211` |
| `/api/v1/workspaces/{id}` | GET | 工作区详情 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:213` |
| `/api/v1/worktrees` | POST | 创建 worktree | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:226` |
| `/api/v1/worktrees/{id}` | GET | worktree 详情 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:226-227` |
| `/api/v1/worktrees/start-from-candidates` 等 | GET, POST | worktree 候选与外部导入 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:228` 起 |
| `/api/v1/code/search` | GET | 代码搜索 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:249` |
| `/api/v1/code/symbols/{id}` 与 `.../references` | GET | 符号, 引用 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:249-253` |
| `/api/v1/code/context` | GET | 代码上下文 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:255` |
| `/api/v1/context` | GET | 上下文 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:256` |
| `/api/v1/merge-requests` | POST | 创建 MR (遗留 compat) | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:261`; 同路径生产版见 `crates/star-api-rest/src/routes/merge_requests.rs:273` |
| `/api/v1/reviews` | POST | 请求评审 (遗留 compat) | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:260-264`; 生产版 `crates/star-api-rest/src/routes/reviews.rs:224` |
| `/api/v1/validations` | POST | 运行 validation | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:265` |
| `/api/v1/pipelines/{id}` | GET | 流水线状态 (遗留 compat) | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:266`; 生产版 `crates/star-api-rest/src/routes/pipelines.rs:108` |
| `/api/v1/submissions` | POST | Universal Submit | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:267` |
| `/api/v1/webhooks/endpoints` 及 `/{id}`, `/{id}/test` | GET, POST, PATCH, DELETE | endpoint CRUD, 测试 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:269` 起 |
| `/api/v1/webhooks/deliveries` 与 `/{delivery_id}`, `/{delivery_id}/replay` | GET, POST | 投递记录, 重放 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:269` 起 (同段) |
| `/api/v1/exclusion/*` (8 条) | GET, POST | Star-EI 排他接口 | 无 | ⬜ | `crates/star-api-rest/src/lib.rs:303-322` (注册); `crates/star-api-rest/src/routes/ex_01.rs` 至 `ex_08.rs` 返回 `NOT_IMPLEMENTED`, 例 `crates/star-api-rest/src/routes/ex_01.rs:33` |
| `/api/v1/collab/session`, `/collab/annotations`, `/git/conflicts`, `/argo/nodes`, `/sandtree/resources` | GET | 内核 crate 门面 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:215`, `crates/star-api-rest/src/lib.rs:223` (同段) |
| `/api/v1/memory`, `/agents`, `/runtime`, `/terminal`, `/ide`, `/im`, `/notifications`, `/comments` | 各模块 | 补充模块 | 无 | 🟡 | `crates/star-api-rest/src/lib.rs:165-183` (`build_supplemental_routers`) |
| `/api/v1/projects/...`, `/api/v1/worktrees/{worktree_id}/...`, `/api/v1/engineering-runs/...` | 各模块 | Group API (见 4.3.3) | Bearer JWT | ✅ | `crates/star-api-rest/src/group_api.rs:806-830`; `crates/star-api-rest/src/group_api/` 目录 |
| `/api/v1/merge-requests`, `/reviews`, `/pipelines/{id}` (生产 SCM) | 各方法 | 生产 SCM 路由 | Bearer JWT (按 handler) | 🟡 | `crates/star-api-rest/src/lib.rs:192-198`; `crates/star-api-rest/src/main.rs:166`; 与遗留 compat 路径重叠, 见第 6 节 |
| `/oauth/authorize`, `/oauth/token`, JWKS 路由, `/oauth/introspect`, `/oauth/revoke` | GET, POST | OAuth2 (根路径, 非 `/api/v1`) | 按 handler | 🟡 | `crates/star-api-rest/src/lib.rs:333-342`; 仅由 `build_router_with_oauth` (`crates/star-api-rest/src/lib.rs:350`) 组合, 生产入口未调用 (`crates/star-api-rest/src/main.rs:155-166`) |

REST 镜像与 MCP tool 的对应关系 (16 个 tool 全部有对应路由):

| MCP tool | REST 镜像 | 证据 |
|---|---|---|
| `get_issue` | GET `/api/v1/work-items/{id}` | `crates/star-api-rest/src/lib.rs:210` |
| `search_issues` | GET `/api/v1/work-items` | `crates/star-api-rest/src/lib.rs:208` |
| `get_current_task` | GET `/api/v1/work-items/current` | `crates/star-api-rest/src/lib.rs:209` |
| `get_workspace` | GET `/api/v1/workspaces/{id}` | `crates/star-api-rest/src/lib.rs:213` |
| `get_worktree` | GET `/api/v1/worktrees/{id}` | `crates/star-api-rest/src/lib.rs:227` |
| `create_worktree` | POST `/api/v1/worktrees` | `crates/star-api-rest/src/lib.rs:226` |
| `search_code` | GET `/api/v1/code/search` | `crates/star-api-rest/src/lib.rs:249` |
| `get_symbol` | GET `/api/v1/code/symbols/{id}` | `crates/star-api-rest/src/lib.rs:249-253` |
| `find_references` | GET `/api/v1/code/symbols/{id}/references` | `crates/star-api-rest/src/lib.rs:249-253` |
| `get_code_context` | GET `/api/v1/code/context` | `crates/star-api-rest/src/lib.rs:255` |
| `get_context` | GET `/api/v1/context` | `crates/star-api-rest/src/lib.rs:256` |
| `create_merge_request` | POST `/api/v1/merge-requests` | `crates/star-api-rest/src/lib.rs:261` |
| `request_review` | POST `/api/v1/reviews` | `crates/star-api-rest/src/lib.rs:260-264` |
| `run_validation` | POST `/api/v1/validations` | `crates/star-api-rest/src/lib.rs:265` |
| `get_pipeline_status` | GET `/api/v1/pipelines/{id}` | `crates/star-api-rest/src/lib.rs:266` |
| `submit` | POST `/api/v1/submissions` | `crates/star-api-rest/src/lib.rs:267` |

#### 4.3.2 MCP (star-mcp)

JSON-RPC 2.0 方法 (`crates/star-mcp/src/transport.rs:264-270`):

| 方法 | 行 | 状态 |
|---|---|---|
| `initialize` | 264 | ✅ |
| `tools/list` | 265 | ✅ |
| `tools/call` | 266 | ✅ |
| `resources/list` | 267 | ✅ |
| `resources/read` | 268 | ✅ |
| `prompts/list` | 269 | ✅ |
| `prompts/get` | 270 | ✅ |

声明的 16 个 tool (`crates/star-mcp/src/transport.rs:85-247`, 按出现顺序): `get_issue`, `search_issues`, `get_current_task`, `get_workspace`, `get_worktree`, `create_worktree`, `search_code`, `get_symbol`, `find_references`, `get_code_context`, `get_context`, `create_merge_request`, `request_review`, `run_validation`, `get_pipeline_status`, `submit`。其中 `get_workspace` 与 `request_review` 在 ADR-0032 §2.2 中列为 Phase 2+, 代码已声明 (见第 8 节裁决)。

HTTP transport 路由 (`crates/star-mcp/src/transport_http.rs:135-146`):

| 方法与路径 | 用途 | 状态 |
|---|---|---|
| POST `/` | JSON-RPC 请求, SSE 响应 | 🟡 (无鉴权, 见 4.5) |
| GET `/` | 服务器信息 | 🟡 |
| GET `/events` | 服务器推送 (`crates/star-mcp/src/transport_http.rs:140`) | 🟡 |
| GET `/events/reconnect` (Last-Event-ID) | 会话重连 (`crates/star-mcp/src/transport_http.rs:141-143`) | 🟡 |

stdio 入口: `star-mcp --transport stdio` 为默认 (`crates/star-mcp/src/main.rs:139-140` 的 `parse_args` 初值; 分派见 `crates/star-mcp/src/main.rs:116-121`); HTTP 入口: `--transport http --bind-addr` (`crates/star-mcp/src/main.rs:128-129`, 默认 `127.0.0.1:8080`)。

#### 4.3.3 Group API (star-api-rest 生产)

`build_group_router` (`crates/star-api-rest/src/group_api.rs:806-830`) 合并 16 个子 router: worktrees, engineering_runs, bi_analytics, worktree_lifecycle, work_items, cli_sessions, execution_profiles, execution_profile_admin, task_runs, schedule_rules, run_worktree_bindings, scoped_chat, canvas, canvas_event_stream, group_apps, hook_policies, 以及一条 `/api/v1/worktrees/{worktree_id}/group-context`。各子 router 的业务语义由各自功能文档描述。

#### 4.3.4 前端门面 (frontend/src/app/api)

| 门面路由 | 方法 | 数据来源 (代码现状) | 状态 | 证据 |
|---|---|---|---|---|
| `/api/agents` | GET | 转发 `${STAR_API_BACKEND_ORIGIN}/api/v1/agents`, 不可达返回 502 | ✅ | `frontend/src/app/api/agents/route.ts:22`, `:26`, 注释 `:15`, 502 返回 `:37` |
| `/api/notifications` | GET | 返回 410 Gone (deprecated) | ✅ | `frontend/src/app/api/notifications/route.ts:30` |
| `/api/notifications/{id}` | GET, PATCH | 返回 410 Gone | ✅ | `frontend/src/app/api/notifications/[id]/route.ts:27`, `:31` |
| `/api/api-keys` | GET, POST | GET 返回 `MOCK_API_KEYS`; POST 校验后回显 201 | 🟡 | `frontend/src/app/api/api-keys/route.ts:12`, `:16`, `:19-22` |
| `/api/api-keys/{id}` | DELETE | 回显 `deleted: true` | 🟡 | `frontend/src/app/api/api-keys/[id]/route.ts:15` |
| `/api/cli-profiles` | GET, POST | GET 返回 `MOCK_CLI_PROFILES`; POST 未逐行核对 | 🟡 | `frontend/src/app/api/cli-profiles/route.ts:12`, `:15-16`, `:19` |
| `/api/cli-profiles/{id}` | PATCH, DELETE | 回显 (`{ id, ...body }`, `{ id, deleted: true }`) | 🟡 | `frontend/src/app/api/cli-profiles/[id]/route.ts:16`, `:21` |
| `/api/annotations` | GET, POST | GET 返回 `NextResponse.json` 对象; POST 回显 201; 无 PATCH 导出 | 🟡 | `frontend/src/app/api/annotations/route.ts:14-15`, `:22-24` |
| `/api/comments` | GET, POST | GET 返回 `MOCK_COMMENTS`; POST 未逐行核对 | 🟡 | `frontend/src/app/api/comments/route.ts:12`, `:14-15`, `:18` |
| `/api/design-artifacts` | GET, POST | GET 返回 `MOCK_DESIGN_ARTIFACTS`; POST 未逐行核对 | 🟡 | `frontend/src/app/api/design-artifacts/route.ts:12`, `:14-15` |
| `/api/design-artifacts/{id}` | PATCH | 回显 `{ id, ...body }` | 🟡 | `frontend/src/app/api/design-artifacts/[id]/route.ts:16` |
| `/api/incidents` | GET | 返回 `MOCK_INCIDENTS`; 无 POST 导出 | 🟡 | `frontend/src/app/api/incidents/route.ts:12`, `:14-15` |
| `/api/incidents/{id}` | PATCH | 回显 `{ id, ...body }` | 🟡 | `frontend/src/app/api/incidents/[id]/route.ts:16` |
| `/api/validation/results` | GET, POST | GET 返回 `MOCK_VALIDATION_RESULTS`; POST 未逐行核对 | 🟡 | `frontend/src/app/api/validation/results/route.ts:12`, `:14-15` |
| `/api/rbac/roles` | GET, POST | GET 返回 `MOCK_RBAC_ROLES` (`tenant_id` 查询参数过滤); POST 未逐行核对 | 🟡 | `frontend/src/app/api/rbac/roles/route.ts:12`, `:14-17`, `:20` |
| `/api/workspaces` | GET, POST | GET 返回 `MOCK_WORKSPACES`; POST 未逐行核对 | 🟡 | `frontend/src/app/api/workspaces/route.ts:12`, `:14-15` |
| `/api/workspaces/{id}` | GET | 从 `MOCK_WORKSPACES` 查找, 未找到 404 | 🟡 | `frontend/src/app/api/workspaces/[id]/route.ts:12`, `:14-17` |
| `/api/arg/edges` | GET, POST | GET 返回 `[]`; POST 回显 201 | 🟡 | `frontend/src/app/api/arg/edges/route.ts:15`, `:20` |
| `/api/arg/edges/{id}` | GET, PATCH, DELETE | GET 返回 404; PATCH 回显; DELETE 返回 `archived: true` | 🟡 | `frontend/src/app/api/arg/edges/[id]/route.ts:15`, `:21`, `:26` |
| `/api/gemarc` | POST | MCP 代理, 白名单 tool, 转发本地或远端 | ✅ | `frontend/src/app/api/gemarc/route.ts:25`, `:40`, `:63` |
| `/api/magos` | GET, POST | MAGOS 只读代理 | ❓ | `frontend/src/app/api/magos/route.ts` (本基线未逐行核对) |
| `/api/group/[...path]` | GET, POST, PUT, PATCH, DELETE | Group API 代理 (4.4.2) | ✅ | `frontend/src/app/api/group/[...path]/route.ts:221-237` |

路由级 `/api/v1/*` 不属于本表, 由 `frontend/next.config.js:46-56` 同源转发。`/tasks/api/tmo/spawn_subtask` 位于 `/tasks/api/*` 前缀下, 转发到 FastAPI 8080 (`frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts:24`)。

### 4.4 状态机与关键流程

#### 4.4.1 MCP 请求处理

1. `crates/star-mcp/src/main.rs:121` 将 stdin 与 stdout 交给 `run_session`。
2. `crates/star-mcp/src/transport.rs:264-270` 按 `method` 分发; 未知方法返回 `METHOD_NOT_FOUND`。
3. `tools/call` (`crates/star-mcp/src/transport.rs:305`) 读取 `name` 与 `arguments`, 调用 `dispatch` (`crates/star-mcp/src/transport.rs:352`)。
4. 未知 tool 返回 `McpError::unknown_tool` (`crates/star-mcp/src/transport.rs:370`)。
5. tool 返回 `McpError` 时, 整个 `McpError` 序列化进 JSON-RPC `error.data`, `code` 取 `INTERNAL_ERROR`, 成功结果包装为 `content: [{type: "text"}]` 与 `isError: false`。

tool 的 `isError` 对成功与失败的区分仅体现在 JSON-RPC 层, 错误不以 `isError: true` 返回 (见第 6 节)。

#### 4.4.2 前端 group 代理 (`frontend/src/app/api/group/[...path]/route.ts`)

1. 方法白名单 `GET, POST, PUT, PATCH, DELETE` (`:45`); 否则 405 (`:108`)。
2. 非 GET 请求校验 `Origin` 与 `request.nextUrl.origin` 同源, 否则 403 (`:113`)。
3. 读取 Cookie (名称由 `GROUP_ACCESS_TOKEN_COOKIE` 配置, 默认 `star_access_token`, `:117-121`); 无 Cookie 返回 401 (`:123`)。
4. `GROUP_API_BASE_URL` 未配置返回 503 (`:126-127`)。
5. 路径白名单 `isAllowedGroupApiPath` (`:68-75`): 仅允许 `worktrees/*` 任意方法, 或 `GET projects/{id}/worktrees`; 否则 400 (`:165`)。
6. 请求体大小限制 (`:181`), 超限 413。
7. 设置 `authorization: Bearer <cookie>` (`:177`), 转发到 upstream (`:197`)。
8. 3xx 响应拒绝 (`:205`, 502); upstream 不可达返回 502 (`:217`)。

#### 4.4.3 SSE 会话重连

`crates/star-mcp/src/transport_http.rs:141-143` 注册重连路由; 测试 `test_d6_session_reconnect_with_last_event_id_header` 覆盖 Last-Event-ID 头 (`crates/star-mcp/src/transport_http.rs:540`)。

#### 4.4.4 REST 错误输出

`RestError` 实现 `IntoResponse` (`crates/star-api-rest/src/error.rs:826`), 错误码表在同一 `match` 中映射 HTTP 状态 (`crates/star-api-rest/src/error.rs:829-901`), 未识别码落到 500 (`crates/star-api-rest/src/error.rs:901` 一带)。

### 4.5 权限与安全

| 面 | 现状 | 证据 |
|---|---|---|
| 生产 Group API | Bearer JWT, 解析为 `AuthUser`, 校验设备代际 | `crates/star-api-rest/src/auth/mod.rs:278`, `crates/star-api-rest/src/auth/mod.rs:319`; `crates/star-api-rest/src/group_api/` 目录 以 `AuthUser` 参数取得 actor |
| 遗留 REST 镜像 | 无鉴权; 默认 actor `ActorContext::default().with_role("developer")` | `crates/star-api-rest/src/routes/work_items.rs:101`, `:129`, `:155` |
| 遗留 REST 写入 tenant | `create` 从请求体读取 `tenant_id` | `crates/star-api-rest/src/routes/work_items.rs:221`, `:228` |
| 遗留 REST code 路由 tenant | 取 `actor.tenant_id` | `crates/star-api-rest/src/routes/code.rs:56`, `:154` |
| 生产全局层 | `crates/star-api-rest/src/main.rs` 未挂载 auth, rate limit, audit 层 (grep `.layer(` 无命中) | `crates/star-api-rest/src/main.rs:155-166` |
| legacy `build_router` 全局层 | 挂载 stub (pass-through) | `crates/star-api-rest/src/lib.rs:138-142`, `crates/star-api-rest/src/lib.rs:370-374` |
| MCP stdio | 无鉴权, 依赖父进程 (Agent 客户端) 拉起 | `crates/star-mcp/src/main.rs:116-121` |
| MCP HTTP | 无鉴权; 默认绑定 loopback | `crates/star-mcp/src/transport_http.rs:62`; 无 authorization 相关代码 |
| MCP tool 租户 | 每次调用新建 nil actor 与 `TenantId::new()` | `crates/star-mcp/src/tools/get_issue.rs:59`, `:64` |
| 前端 group 代理 | 同源校验 (非 GET), Cookie 转 Bearer, 路径与方法白名单 | `frontend/src/app/api/group/[...path]/route.ts:45`, `:68-76`, `:113`, `:117-124`, `:177` |
| 前端 gemarc 代理 | tool 白名单; 仅放行 `initialize`, `tools/list`, `tools/call`, 其他方法返回 403 | `frontend/src/app/api/gemarc/route.ts:25`, `:52`, `:55`; 远端 token 从环境变量 `GEMARC_REMOTE_TOKEN` 读取 |
| 前端门面 mock | 多数门面返回 mock 数据, 写操作回显 | 见 4.3.4 |
| API Key 与审计 | 未实现 | `crates/star-api-rest/src/middleware/auth.rs:23`, `crates/star-api-rest/src/middleware/audit.rs:20` |

### 4.6 依赖关系

| 依赖方 | 被依赖 | 证据 |
|---|---|---|
| star-api-rest 路由 | domain-work-item, domain-scm, domain-worktree 等领域服务 (进程内 `InMemory*Service`) | `crates/star-api-rest/src/routes/work_items.rs:97-104`; `crates/star-api-rest/src/routes/code.rs:56` |
| star-api-rest webhook | star-webhook `DeliveryStore` | `crates/star-api-rest/src/routes/webhooks.rs:103-104`; `crates/star-api-rest/src/lib.rs` 模块文档 |
| star-api-rest 上下文 | star-context `ActorContext` | `crates/star-api-rest/src/routes/work_items.rs:101` |
| star-mcp tools | domain-work-item, domain-scm, domain-worktree | `crates/star-mcp/src/tools/get_issue.rs:17`; `crates/star-mcp/src/error.rs` 的 `From` 实现 (domain_scm, domain_worktree) |
| 前端 `/api/v1` | star-api-rest 监听端口 | `frontend/next.config.js:50` |
| 前端门面 mock | `frontend/src/mocks/data/*` | `frontend/src/app/api/api-keys/route.ts:12`; `frontend/src/app/api/comments/route.ts:12` |
| 前端 gemarc | 本地 GemArc `127.0.0.1:8760/mcp` 或远端 Vercel | `frontend/src/app/api/gemarc/route.ts:20` |

### 4.7 页面设计

4.7 页面设计: 本功能无独立页面，入口见各业务域功能文档。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| REST 服务入口 | `crates/star-api-rest/src/main.rs` | ✅ | `crates/star-api-rest/src/main.rs:87` (监听), `crates/star-api-rest/src/main.rs:94` (`JwtConfig::from_env`), `crates/star-api-rest/src/main.rs:155-166` (组装) |
| REST 镜像与补充路由 | `crates/star-api-rest/src/lib.rs` | 🟡 | `crates/star-api-rest/src/lib.rs:165-183`, `crates/star-api-rest/src/lib.rs:205-322`; 无鉴权 |
| REST 错误模型 | `crates/star-api-rest/src/error.rs` | 🟡 | `crates/star-api-rest/src/error.rs:24-36`, `crates/star-api-rest/src/error.rs:826-901` (字段名与 ADR 不同) |
| REST 响应封装 | `crates/star-api-rest/src/response.rs` | ✅ | `crates/star-api-rest/src/response.rs:48`, `crates/star-api-rest/src/response.rs:52` |
| Group API 路由 | `crates/star-api-rest/src/group_api.rs`, `crates/star-api-rest/src/group_api/` 目录 | ✅ | `crates/star-api-rest/src/group_api.rs:806-830`; `AuthUser` 取得 `crates/star-api-rest/src/group_api.rs:518`, `:748`, `:772` |
| JWT 鉴权 | `crates/star-api-rest/src/auth/mod.rs` | ✅ | `crates/star-api-rest/src/auth/mod.rs:278`, `:319` |
| API Key 鉴权 | `crates/star-api-rest/src/middleware/auth.rs` | ⬜ | `crates/star-api-rest/src/middleware/auth.rs:23` (pass-through) |
| 限流 | `crates/star-api-rest/src/middleware/rate_limit.rs` | ⬜ | `crates/star-api-rest/src/middleware/rate_limit.rs:21` (pass-through) |
| 审计 | `crates/star-api-rest/src/middleware/audit.rs` | ⬜ | `crates/star-api-rest/src/middleware/audit.rs:20` (pass-through) |
| SCM 生产路由 | `crates/star-api-rest/src/lib.rs:192`; `crates/star-api-rest/src/routes/merge_requests.rs:273`, `crates/star-api-rest/src/routes/reviews.rs:224`, `crates/star-api-rest/src/routes/pipelines.rs:108` | 🟡 | 与遗留 compat 路由重叠 (第 6 节) |
| Webhook 路由 | `crates/star-api-rest/src/routes/webhooks.rs` | 🟡 | `webhooks.rs:98`, `:103` (进程内存储) |
| Star-EI 排他路由 | `crates/star-api-rest/src/routes/ex_01.rs` 至 `crates/star-api-rest/src/routes/ex_08.rs` | ⬜ | 8 个文件各含 `NOT_IMPLEMENTED` 返回, 如 `crates/star-api-rest/src/routes/ex_01.rs:33`, `crates/star-api-rest/src/routes/ex_02.rs:46` |
| OAuth2 路由 | `crates/star-api-rest/src/lib.rs:333-350` | 🟡 | 已定义, 生产未挂载 |
| MCP stdio 入口 | `crates/star-mcp/src/main.rs` | ✅ | `crates/star-mcp/src/main.rs:116-121`, `crates/star-mcp/src/main.rs:118` |
| MCP HTTP 入口 | `crates/star-mcp/src/transport_http.rs` | 🟡 | `crates/star-mcp/src/transport_http.rs:62`, `:92`, `:135-146`; 无鉴权 |
| MCP 分发与 tool 声明 | `crates/star-mcp/src/transport.rs` | ✅ | `crates/star-mcp/src/transport.rs:85-247`, `:264-370` |
| MCP tool 实现 | `crates/star-mcp/src/tools/` 目录 | 🟡 | 进程内服务 (`crates/star-mcp/src/tools/get_issue.rs:25-27`); 调用方身份未绑定 (`crates/star-mcp/src/tools/get_issue.rs:59`) |
| MCP `submit` | `crates/star-mcp/src/tools/submit.rs` | 🟡 | `crates/star-mcp/src/tools/submit.rs:77-80`, `:230-243`, `:256` (mock 与 dry-run) |
| MCP 错误模型 | `crates/star-mcp/src/error.rs` | 🟡 | `crates/star-mcp/src/error.rs:63-76` |
| 前端 `/api/v1` 转发 | `frontend/next.config.js` | ✅ | `frontend/next.config.js:46-56` |
| 前端 group 代理 | `frontend/src/app/api/group/[...path]/route.ts` | ✅ | 见 4.4.2 |
| 前端 gemarc 代理 | `frontend/src/app/api/gemarc/route.ts` | ✅ | `frontend/src/app/api/gemarc/route.ts:25-63` |
| 前端 agents 转发 | `frontend/src/app/api/agents/route.ts` | ✅ | `frontend/src/app/api/agents/route.ts:22-26` |
| 前端 notifications 废弃 | `frontend/src/app/api/notifications/` | ✅ | `frontend/src/app/api/notifications/route.ts:30`, `frontend/src/app/api/notifications/[id]/route.ts:27,31` (410) |
| 前端门面 mock 组 | `frontend/src/app/api/{api-keys,cli-profiles,comments,design-artifacts,incidents,rbac,validation,workspaces,annotations}` | 🟡 | 见 4.3.4 证据列 |
| 前端 arg edges 门面 | `frontend/src/app/api/arg/edges/` | 🟡 | `frontend/src/app/api/arg/edges/route.ts:15`, `:20` (空列表与回显) |
| tmo 子任务代理 | `frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts` | 🟡 | `:24` (路径不在 `/api/*`) |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 遗留 REST 镜像路由无鉴权; 写入 tenant 取自请求体 (`crates/star-api-rest/src/routes/work_items.rs:221-228`) | 跨租户读写风险 | 对镜像路由统一取 `AuthUser` (镜像路由已由 `build_supplemental_routers` 经 `crates/star-api-rest/src/lib.rs:182` 挂入生产); 删除对请求体 `tenant_id` 的信任 |
| 生产进程未挂载 auth, rate limit, audit 层 (`crates/star-api-rest/src/main.rs:155-166`) | 无全局限流与审计 | 挂载真实层; 以 `crates/star-api-rest/src/lib.rs:138-142` 的 stub 为接口占位替换 |
| API Key 鉴权与存储未实现 (`crates/star-api-rest/src/middleware/auth.rs:23`) | 外部集成无法按 key 授权 | 实装 key 存储与校验, 替换 `auth_layer_stub` |
| MCP tool 未绑定调用方身份与租户 (`crates/star-mcp/src/tools/get_issue.rs:59`, `:64`) | 工具可能查不到真实租户数据, 或无法限定调用方权限 | MCP 入口接收调用方身份, 传入 actor 与 tenant |
| MCP 入口无 OAuth 2.1 与 issuer 校验 (`crates/star-mcp/src/transport_http.rs`) | HTTP 模式任意可达方可调用 tool | 实装 ADR-0032 §2.4 ⑤, 或将 HTTP 限制为 loopback 并文档化 |
| MCP 协议版本 `2025-06-27` 与 ADR `2026-07-28` 不一致 (`crates/star-mcp/src/transport.rs:279`) | 客户端协商差异 | 决定目标版本, 同步代码或 ADR |
| stateless core 与 `SessionStore` 并存 (`crates/star-mcp/src/transport_http.rs:82`) | 与 ADR-0032 §2.1 决策不一致 | 限定会话范围为 SSE 重连并修订 ADR, 或收敛为无状态 |
| `tools/list` 缺 `ttlMs`, `cacheScope` | 缓存语义缺失 | 在 tool metadata 中增加字段 |
| 错误字段名与 ADR-0032 §2.3 不同 (`crates/star-mcp/src/error.rs:63-76`, `crates/star-api-rest/src/error.rs:24-36`) | 按 ADR 实现的客户端解析失败 | 统一字段名, 或修订 ADR 并保留 `error.data` 映射 |
| `submit` 步骤 9-12 写死 mock, 步骤 7 dry-run (`crates/star-mcp/src/tools/submit.rs:77-80`, `:230-243`, `:256`) | `submit` 不产生真实提交 | 按 spec/flows/05 逐步替换为真实 commit, push, MR, pipeline 调用 |
| tool 与镜像路由的服务为进程内存储 (`crates/star-mcp/src/tools/get_issue.rs:25-27`; `webhooks.rs:98`, `:103`) | 重启后数据丢失 | 接入 PostgreSQL 仓储 (WBS W2 后续) |
| Star-EI 8 个路由返回 501 但已注册 (`crates/star-api-rest/src/lib.rs:305-322`; `crates/star-api-rest/src/routes/ex_01.rs:33`) | 功能不可用, 调用方易误判为已接入 | 实装 handler, 或从 `build_legacy_mirror_routes` 移除直到实装 |
| OAuth2 端点未挂入生产 (`crates/star-api-rest/src/main.rs` 无调用; `crates/star-api-rest/src/lib.rs:350`) | 无标准授权入口 | 在 `crates/star-api-rest/src/main.rs` 挂载 OAuth2 路由并提供 `OAuth2State` |
| OpenAPI 3.1 未生成 (`crates/star-api-rest/src/lib.rs:67`) | 外部集成缺少机器可读契约 | 引入 utoipa 生成 (ADR 与 lib.rs 引用的 spec §7.2) |
| 生产组装中同一方法与路径被注册两次: 补充模块嵌套的镜像路由 (`crates/star-api-rest/src/lib.rs:261` `POST /merge-requests`, `crates/star-api-rest/src/lib.rs:264` `POST /reviews`, `crates/star-api-rest/src/lib.rs:266` `GET /pipelines/{id}`) 与 SCM 路由 (`crates/star-api-rest/src/routes/merge_requests.rs:273`, `crates/star-api-rest/src/routes/reviews.rs:224`, `crates/star-api-rest/src/routes/pipelines.rs:108`) 同时经 `crates/star-api-rest/src/main.rs:164-166` 合并 | 合并冲突的运行时行为 ❓ 未在本基线运行; `crates/star-api-rest/tests/production_router.rs:76` 只组合 `build_group_router` 与 `build_supplemental_routers`, 未组合 `build_scm_router` | 在测试中组合 `main.rs` 的同一 router 并断言构造成功; 删除遗留 compat 路由 |
| 生产 SCM 服务为进程内实例 (`crates/star-api-rest/src/main.rs:149-153`) | 与 Group API 的 PostgreSQL 持久化不一致, 重启后数据丢失 | 为 SCM 服务接入 PostgreSQL 仓储 |
| 前端门面多数返回 mock (`frontend/src/app/api/api-keys/route.ts:16`, `frontend/src/app/api/comments/route.ts:15`, `frontend/src/app/api/workspaces/route.ts:15` 等) | 与 "门面不以 mock 冒充真实" 的约定不一致 | 逐路由改为转发 star-api-rest, 无后端时返回 503 |
| `arg/edges` 写操作回显不持久化 (`frontend/src/app/api/arg/edges/route.ts:20`) | 假成功 | 转发到后端或返回 501 |
| WBS §0 仍写门面 404 与 `/api/tmo` 路径待核对 | 与代码不同步 | 以本文件第 5 节为准更新 WBS 状态列 |
| CLI 通道与 AGENTS.md bootstrap 未核对 (ADR-0026 §2.1) | 五通道覆盖度未知 | 运行 `git grep` 与 `git ls-tree` 核对 (见 FR-43-35, FR-43-36) |

## 7. 验收与测试

### 7.1 现有测试

| 测试 | 位置 | 验证内容 |
|---|---|---|
| 生产 router 挂载 | `crates/star-api-rest/tests/production_router.rs:68` | 补充模块端点非 404 (`assert_ne!` 见 `:121`); 不验证鉴权 |
| 错误 HTTP 状态 | `crates/star-api-rest/tests/error_http_status.rs` | 错误码到状态码映射 |
| 错误映射分阶段 | `crates/star-api-rest/tests/p02_error_mapping.rs` 及 `p02_error_mapping_stage0.rs`、`p02_error_mapping_stage2.rs`、`p02_error_mapping_stage3.rs` (共 4 个文件) | `RestError` 输出结构 |
| 模块端点 | `crates/star-api-rest/tests/notifications_endpoints.rs`, `ide_endpoints.rs`, `im_endpoints.rs`, `memory_endpoints.rs`, `runtime_endpoints.rs`, `terminal_endpoints.rs`, `scm_endpoints.rs` | 各模块端点行为 |
| Star-EI | `crates/star-api-rest/tests/star_ei_8routes.rs` | 8 路由 (未核对断言内容) |
| OAuth 集成 | `crates/star-api-rest/tests/oauth_integration.rs`; `oauth_device_auth_pg.rs` | OAuth 流程 |
| 设备与 canvas 鉴权 (PG) | `crates/star-api-rest/tests/canvas_device_auth_pg.rs`, `device_revocation_http_pg.rs` | 需要 PostgreSQL |
| 其他 PG 测试 | `crates/star-api-rest/tests/bi_task_event_commit_before_ack_pg.rs`, `canvas_event_stream_pg.rs` | 需要 PostgreSQL |
| lib 内健康检查 | `crates/star-api-rest/src/lib.rs:470`, `crates/star-api-rest/src/lib.rs:857` | `/api/v1/health` 返回 |
| MCP 初始化与分发 | `crates/star-mcp/src/transport.rs:476`, `:510`, `:566`, `:580` | `initialize`, `tools/list`, 未知方法, 会话 e2e |
| MCP get_issue | `crates/star-mcp/src/transport.rs:529`, `:549` | 非法 UUID 报错; 有效 UUID 返回错误 (简化实现) |
| MCP HTTP | `crates/star-mcp/src/transport_http.rs:395`, `:426`, `:448`, `:468`, `:485`, `:507`, `:540`, `:565`, `:584` | POST SSE, resources, prompts, 非法 JSON, GET, server push, 重连, DELETE 返回 501 |
| 域隔离系统测试 | `crates/star-mcp/tests/st_five_domain_isolation.rs:29` 起 (`st_2_1` 至 `st_2_7` 等) | 4 个域 crate 独立编译与实例化, 各自 InMemory service, ActorContext 与强类型 ID 隔离; 不经过 MCP `tools/call` |
| 前端门面 | 未核对 | ❓ |

PG 测试共 12 处 `#[ignore]` (6 个文件)。

### 7.2 有测试代码覆盖的范围 (以下测试存在于基线, 本文档未执行)

- 生产 router 构造与补充模块路径挂载 (`production_router.rs:68-124`)。
- MCP stdio 与 HTTP 的 `initialize`, `tools/list`, 未知方法与 SSE 推送 (`crates/star-mcp/src/transport.rs:476-580`; `crates/star-mcp/src/transport_http.rs:395-584`)。
- REST 错误到状态码的映射 (`error_http_status.rs`, `p02_error_mapping` 系列)。

### 7.3 未验证

- 鉴权: 没有测试断言遗留镜像路由返回 401 或 403; 没有测试断言 MCP HTTP 拒绝未授权请求。
- tenant 隔离: 没有测试覆盖 MCP tool 的跨租户读取 (`crates/star-mcp/src/tools/get_issue.rs:59`, `:64`)。
- 生产 router 下 `/api/v1/merge-requests` 路径重叠的启动行为 (第 6 节)。
- MCP 协议一致性: 未用 MCP Inspector 对 16 个 tool 做 conformance 测试 (ADR-0032 §2.5 要求的 Inspector 验证未在本基线找到对应测试)。
- 前端门面: 未核对前端单测 (❓)。
- PG 测试在本基线未执行 (需要 PostgreSQL)。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/architecture/2026-11-14-backend-support/WBS-BACKEND-SUPPORT-001.md` | W1 门面 12 组, W2 后端联通与 proxy, §0 现状表 | §0 写 `/api/notifications` 等为 404, 当前已有路由文件; §0 写 `/api/tmo/spawn_subtask` 路径待核对, 当前在 `/tasks/api/tmo/spawn_subtask` | 代码为当前事实; W1 的 mock 门面设计保留为 🟡; §0 差异列入第 6 节 |
| `docs/architecture/2026-08-26-upgrade/adr/0032-mcp-transport-stdio.md` | stdio 选型; 16 tool 清单与 MVP/Phase 2+ 划分; 6 字段错误模型; 2026-07-28 规范关键变更 ①-⑥ | 协议版本 (代码 `2025-06-27`); 会话 (代码有 `SessionStore`); HTTP 传输 (ADR 决策 MVP 仅 stdio, 代码已实现); tool 列表 (代码声明 `get_workspace` 与 `request_review`); 错误字段名 (代码字段不同); `ttlMs`, `cacheScope` (代码无); OAuth 2.1 (代码无); ADR §5.5 所列 commit 未在本基线核对 | 代码为当前事实; ADR 作为目标, 每项差异以 🟡 或 ⬜ 记录; §5.5 commit 不引用 |
| `docs/architecture/2026-08-26-upgrade/adr/0026-star-ai-compat.md` | 5 接入通道与 Fallback Ladder 4 级; 双轨设计 | CLI 通道与 AGENTS.md bootstrap 未在本基线核对 | REST 与 MCP 两通道纳入本文; CLI 与 AGENTS.md 标 ❓ |
| `crates/star-api-rest/src/lib.rs` | 路由表, 组装函数, 模块文档 (27 路由真实接线的描述) | 模块文档称 27 路由真实接线, 但 `ex_01` 至 `ex_08` 返回 501; 文档引用的 spec §1.3, §1.4, §5.1, §7.2 未读取 | 路由存在与 handler 实现分别记录; 模块文档的 "真实接线" 仅采信 handler 实际行为 |
| `crates/star-api-rest/src/main.rs` | 生产组装与端口 | 无 | 作为生产组装事实来源 |
| `crates/star-api-rest/src/group_api.rs`, `crates/star-api-rest/src/group_api/` 目录 | Group API 路由合并与 `AuthUser` | 业务语义未在本文展开 | 仅记录鉴权与合并结构, 业务语义由各域功能文档承担 |
| `crates/star-api-rest/src/auth/mod.rs`, `crates/star-api-rest/src/middleware/`, `crates/star-mcp/src/error.rs`, `crates/star-api-rest/src/response.rs`, `crates/star-api-rest/src/routes/` | 鉴权、中间件、错误、响应与遗留 handler | `crates/star-api-rest/src/response.rs` 仅核对类型行号, 字段定义未逐行读取 | 按代码记录 |
| `crates/star-mcp/src/main.rs`, `crates/star-mcp/src/transport.rs`, `crates/star-mcp/src/transport_http.rs`, `crates/star-mcp/src/error.rs`, `crates/star-mcp/src/tools/get_issue.rs`, `crates/star-mcp/src/tools/submit.rs` | MCP 入口、分发、tool 声明与实现、错误模型 | 其余 tool 实现未逐个读取, 仅按 `InMemory` 与 `stub` grep 结果归类 | tool 逐个状态标为 🟡, 不做逐个业务核对 |
| `frontend/next.config.js` | `/api/v1` rewrite | 无 | 作为同源转发事实来源 |
| `frontend/src/app/api/` 目录下各 `route.ts` | 门面路由状态 | 除 agents, gemarc, group, notifications, api-keys, comments, workspaces, arg edges 外, 其余门面仅按 mock 导入行归类 | 按 4.3.4 表记录 |
| `frontend/src/app/tasks/api/tmo/spawn_subtask/route.ts` | tmo 子任务代理 | 路径位于 `/tasks/api` 而非 `/api` | 记录为 🟡 |
| 开发者 API 与出站 Webhook 规范 (由 `crates/star-api-rest/src/lib.rs:45` 引用, 引用的文件在基线中不存在) | 开发者 API 与出站 Webhook 规范 | 该路径在基线中不存在 (`git cat-file` 核对), 未读取 | 不作为来源; API Key, 限流, 审计, OpenAPI 的状态以代码为准 |
| `docs/architecture/2026-08-26-upgrade/spec/mcp/01-mcp-spec.md`, `docs/architecture/2026-08-26-upgrade/spec/agent-api/01-schema.md` | 被 ADR-0032 引用的 MCP 规范与错误 schema | 未读取 | 设为未读取来源; 错误字段名以代码为准 |
