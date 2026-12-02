# F33 外部集成（GitHub、GemArc、MAGOS）

> 状态摘要: GemArc 与 MAGOS 的 Next.js 代理路由已接通本地服务调用（白名单、只读），GemArc 流水线由 F14 页面驱动；GitHub 侧只有内存版 SCM 领域与 REST 门面，远端 GitHub API 客户端、入站 Webhook 与持久化均未实现，`/integration` 与 `/scm` 页面被路由重定向屏蔽且不可达。
> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 用通用 Integration 聚合描述 Star 与第三方系统的连接，区分 Link、Mirror、Bidirectional、PlatformOwned 四类关系（`crates/domain-integration/src/value_object.rs:87-95`）。
- 以 `domain-scm` 作为代码托管的 ACL 边界，MVP 仅支持 GitHub（`crates/domain-scm/src/lib.rs:179-193`, `:440`）。
- 把 GemArc（MCP Streamable HTTP，本地 `127.0.0.1:8760` 与远端 Vercel 双通道）与 MAGOS（本地 Python 车道守卫脚本）接入界面，前端只经 Next.js 代理访问，代理只放行白名单能力（`frontend/src/app/api/gemarc/route.ts:25-38`；`frontend/src/app/api/magos/route.ts:25`）。
- 未接入的能力以"未接入"或"预览数据"诚实呈现，不以示例数据冒充真实连接（`frontend/src/components/settings/IntegrationPanels.tsx:63-68`）。

### 1.2 范围内 / 范围外

| 类别 | 内容 |
|---|---|
| 范围内 | `crates/domain-integration`（聚合、端口、内存服务、不变量）；`crates/domain-scm` 的 GitHub provider 枚举、内存 SCM 服务与 INV-SCM 检查；`crates/star-api-rest` 的 SCM REST（`/api/v1/merge-requests`、`/api/v1/reviews`、`/api/v1/pipelines/{id}`）；`crates/star-sa` 的 GitHub provider 占位；`crates/star-mcp` 的 integration 资源占位；`crates/infrastructure` 的 SCM 适配器注册命令；前端 `frontend/src/app/api/gemarc`、`frontend/src/app/api/magos`、`MagosLanePanel`、`GitBindingPanel`、`IntegrationPanels` 中的 ScmPanel、`/scm` 与 `/integration` 两个路由文件 |
| 范围外 | `/prototype` 页面与 GemArc 流水线的交互（归 F14）；`/settings` 壳层与 `?tab=` 解析（归 F17）；`/worktree` 路由与 Project Worktree Index（归 F01）；Developer API 与出站 Webhook（`crates/star-api-rest/src/lib.rs:269-299`，设置页 `/settings/developer`）；`star-api-rest` 的内核门面 `routes/integrations.rs`（collab、git conflicts、argo、sandtree，`lib.rs:215-224`）；Confluence 适配器的协议细节（仅在 §5 标注存在状态）；GitGit、SandTree、Argo、IDE1.0 等仓库移植项（源文档 §1 其余条目） |

## 2. 用户与场景

| 角色 | 场景 | 入口 | 状态 |
|---|---|---|---|
| 项目成员 | 查看 MAGOS 车道登记与 plan 审批预览 | `/worktree` 中的 MagosLanePanel（§4.7.4） | 🟡 |
| 项目成员 | 绑定 GitHub、GitLab 或自托管仓库到本地目录 | `/worktree` 中的 GitBindingPanel（§4.7.4） | 🟡 |
| 原型作者 | 运行 GemArc 六步流水线 | `/prototype`（F14），经 `/api/gemarc` | ✅ |
| 集成管理员 | 查看代码托管与集成清单 | `/settings?tab=scm`（§4.7.3）；`/integration` 与 `/scm`（§4.7.1、§4.7.2） | 🟡 |
| 平台开发者 | 通过 REST 创建 PR/MR、做 Review 决议、查询流水线 | `/api/v1/merge-requests`、`/api/v1/reviews`、`/api/v1/pipelines/{id}`，需 Bearer 身份 | 🟡 |
| 外部系统 | 把 GitHub 事件推入 Star | `POST /v1/webhooks/scm/github/...`（设计目标，代码中不存在） | ⬜ |

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-33-01 | 【Integration】Integration 聚合与 4 类关系（Link、Mirror、Bidirectional、PlatformOwned） | P0 | ✅ | `crates/domain-integration/src/value_object.rs:87-95`；`entity.rs:33-95` |
| FR-33-02 | 【Integration】注册时执行不变量检查（INV-I-01 至 INV-I-06） | P0 | 🟡 | `crates/domain-integration/src/service.rs:244` 调用 `check_register_invariants`（定义 `invariants.rs:195`）；数据只在内存（FR-33-11） |
| FR-33-03 | 【Integration】租户隔离，跨租户读写拒绝（INV-I-03） | P0 | 🟡 | 服务层仅比较 `actor.tenant_id` 与命令租户（`service.rs:92-97`，查询路径 `:562`、`:573`）；无 RLS（FR-33-11） |
| FR-33-04 | 【Integration】凭据不以明文保存，经 Credential Broker 引用（INV-I-04） | P0 | 🟡 | URL 含 `@` 即拒绝（`invariants.rs:108-120`）；只保存 `credential_id`（`entity.rs:80`）；仓内无 Credential Broker 实现 |
| FR-33-05 | 【Integration】Bidirectional 同步的 Loop 防护（INV-I-02） | P0 | 🟡 | 注册与配置校验（`invariants.rs:61`）；Webhook 判定只检查 payload 含 `"source_id"` 子串（`service.rs:471-474`，代码注释标为简化实现 `:473`） |
| FR-33-06 | 【Integration】Link 关系不反向同步、不接收 Webhook（INV-I-06） | P0 | ✅ | `service.rs:382-388`（trigger_sync）；`:463-469`（handle_webhook） |
| FR-33-07 | 【Integration】手动触发同步 | P1 | 🟡 | 写入一条 SyncState 与 SyncTriggered 事件（`service.rs:399-436`），`outcome` 固定为 Success（`:406`）；无 Worker、无外部调用 |
| FR-33-08 | 【Integration】入站 Webhook 按 integration_id 与 external_event_id 幂等 | P0 | ✅ | `service.rs:443-451`、`:525`；命令字段 `port.rs:120` |
| FR-33-09 | 【Integration】入站 Webhook 签名校验（HMAC-SHA256、时间戳窗口） | P0 | ⬜ | `HandleWebhookCommand.signature` 字段存在（`port.rs:123-124`），`handle_webhook` 未读取（`service.rs:438-541`）；`crates/domain-integration/Cargo.toml` 无 HMAC 依赖 |
| FR-33-10 | 【Integration】冲突策略执行，ManualReview 创建冲突任务并通知 | P1 | ⬜ | `conflict_count` 恒为 0（`service.rs:416`、`:536`）；`ConflictStrategy` 仅有占位引用（`service.rs:815`） |
| FR-33-11 | 【Integration】持久化与 RLS（integration.integration、sync_state_history） | P0 | ⬜ | `IntegrationRepository` 只有 `InMemoryIntegrationService` 实现（`service.rs:677`）；仓内未发现 integration schema 迁移（检索 `*.sql` 与 migrations 路径） |
| FR-33-12 | 【Integration】REST 资源 `/v1/integrations`（创建、更新、删除、测试、同步） | P0 | ⬜ | `crates/star-api-rest/src/lib.rs:215-224` 路由表无 integrations 资源；domain-integration 无 HTTP 入口 |
| FR-33-13 | 【Integration】事件发布到 `star.events.integration.*` 主题 | P1 | 🟡 | 主题名见 `event.rs:149-155`；经 tokio mpsc 发送（`service.rs:433`、`:538`）；仓内无 outbox 或 NATS 发布者，接收端只在测试中使用（`lib.rs:437`、`:524`） |
| FR-33-14 | 【Integration】`integration:*` 权限串与内置角色 | P1 | ⬜ | 仓内无 `integration:` 权限串；服务层只做租户校验（`service.rs:92-97`） |
| FR-33-15 | 【Integration】错误模型与 I-001 至 I-005 错误码 | P1 | 🟡 | 8 个变体（`error.rs:20-45`），错误码映射写在文档注释（`error.rs:5-12`）；应用层映射为 `INTEGRATION_*` 码（`crates/application/src/lib.rs:614-648`） |
| FR-33-16 | 【Integration】端口 `test_connection` 与 `delete_integration`（命令端口） | P2 | ⬜ | 命令端口 7 个方法不含这两项（`port.rs:165-208`）；只有仓储层 `delete_integration`（`port.rs:263`） |
| FR-33-17 | 【Integration】Slack、Teams 适配器 | P2 | ⬜ | `crates/domain-integration/src/adapter.rs:13-15` 仅文档列出，无实现 |
| FR-33-18 | 【SCM】GitHub 作为 SCM 提供方，MVP 仅支持 GitHub | P0 | ✅ | `crates/domain-scm/src/lib.rs:179-193`；`crates/domain-scm/src/multi_provider_identity.rs:82-101` |
| FR-33-19 | 【SCM】GitHub 远端 API 客户端（仓库、分支、提交、PR） | P0 | ⬜ | `crates/star-sa/src/provider_github.rs:26-81` 方法为占位（返回空或 NotImplemented、NotFound）；`crates/star-sa/Cargo.toml` 无 HTTP 客户端依赖；无调用方 |
| FR-33-20 | 【SCM】GitHub App 鉴权与 Installation Token 刷新 | P1 | ⬜ | 设计见 `docs/integration-design.md` §2.2.1；代码只读取环境变量 `GITHUB_TOKEN`（`provider_github.rs:14-21`），未用于请求 |
| FR-33-21 | 【SCM】GitHub Webhook 入站端点（HMAC 校验、事件翻译为 Star 事件） | P0 | ⬜ | 设计见 `docs/integration-design.md` §2.2.2（`POST /v1/webhooks/scm/github/{tenant_id}/{integration_id}`）；`star-api-rest` 无对应路由（`lib.rs:269-299` 只有出站端点） |
| FR-33-22 | 【SCM】仓库注册与同步状态 | P1 | 🟡 | `ScmCommandPort` 含 `register_repository` 与 `update_sync_state`（`crates/domain-scm/src/lib.rs:1274-1290`）；内存实现 `:1791`；注册路径执行 `run_invariants(ALL_INVARIANT_CHECKS)`（`:1842`）；无远端同步 |
| FR-33-23 | 【SCM】非 LocalOnly 仓库必须携带凭据引用（INV-SCM-05） | P0 | 🟡 | `check_invariant_05_credential` 检查 `credential_id` 存在（`lib.rs:1076-1088`）；只校验引用存在，Broker 解析未实现 |
| FR-33-24 | 【SCM】Webhook 按 external_event_id 去重（INV-SCM-03） | P1 | ✅ | `crates/domain-scm/src/lib.rs:1881-1889`；内存索引 `:1346-1347` |
| FR-33-25 | 【SCM】入站 Webhook 写审计（INV-SCM-08） | P1 | ⬜ | 文档声明 `lib.rs:77`；`crates/domain-scm` 内无 audit 调用 |
| FR-33-26 | 【SCM】PR/MR 创建、列表、状态迁移 REST | P1 | 🟡 | `crates/star-api-rest/src/routes/merge_requests.rs:273-274`；状态机文档 `crates/domain-scm/src/lib.rs:79-80`；存储为进程内 `InMemoryScmService`（`routes/scm_state.rs`，`main.rs:149`、`:166`） |
| FR-33-27 | 【SCM】SCM REST 需要 Bearer 身份，并按项目可见性过滤（INV-SCM-04） | P0 | ✅ | `merge_requests.rs` 6 处使用 `AuthenticatedUser`；可见性过滤 `merge_requests.rs:183-198`；测试 `crates/star-api-rest/tests/scm_endpoints.rs:288`、`:517` |
| FR-33-28 | 【SCM】Review 决议 REST（仅指定评审人本人可决议，不可重复决议） | P2 | 🟡 | `routes/reviews.rs:224-225`；测试 `scm_endpoints.rs:589` |
| FR-33-29 | 【SCM】Pipeline 状态查询 REST（含跨租户拒绝） | P2 | 🟡 | `routes/pipelines.rs:108`；测试 `scm_endpoints.rs:689` |
| FR-33-30 | 【SCM】SCM 适配器注册输入不以明文 token 形态进入命令 | P0 | 🟡 | `RegisterScmAdapterCmd.token` 为明文 String（`crates/infrastructure/src/lib.rs:247-254`，只校验非空 `:266`）；`register_scm_adapter_v2` 只登记描述符（`crates/infrastructure/src/registry.rs:246-253`）；无 REST 调用方 |
| FR-33-31 | 【SCM】GitHub 仓库绑定（provider 选择、远端 URL、本地目录、解绑） | P1 | 🟡 | 卡片与表单（`frontend/src/app/worktree/GitBindingPanel.tsx:91-98`）；数据只写 localStorage（`frontend/src/lib/group/gitBindingStore.ts:112`、`:136`）；未接 Project owner API（`AGENTS.md:28`） |
| FR-33-32 | 【SCM】设置页代码托管面板（仓库列表、绑定入口） | P2 | 🟡 | 常量预览数据（`frontend/src/components/settings/IntegrationPanels.tsx:103-107`）；绑定按钮禁用（`:224-235`） |
| FR-33-33 | 【页面】`/integration` 与 `/scm` 可达并展示真实集成、仓库、PR 数据 | P2 | 🟡 | 路由被重定向（`frontend/src/lib/redirects.shim.cjs:36`、`:65`，经 `frontend/next.config.js:39-44`）；store 初始为空（`frontend/src/lib/store.ts:418-419`、`:423`），无 hydration |
| FR-33-34 | 【MCP】资源 `integration://{id}` 返回真实集成数据 | P2 | 🟡 | `crates/star-mcp/src/handlers/integration.rs:28-37` 返回固定数据，`:29` 注明 TODO |
| FR-33-35 | 【GemArc】代理只放行 `tools/call` 白名单工具，以及 `initialize`、`tools/list` | P0 | ✅ | `frontend/src/app/api/gemarc/route.ts:25-38`、`:48-56` |
| FR-33-36 | 【GemArc】本地（full）与远端（sample）双通道，按请求选择上游 | P1 | ✅ | `route.ts:20-21`、`:59-61`；前端映射 `frontend/src/app/(app)/prototype/page.tsx:128` |
| FR-33-37 | 【GemArc】远端 Token 只由服务端环境变量注入 | P0 | ✅ | `route.ts:22`、`:68` |
| FR-33-38 | 【GemArc】健康检查（本地 4 秒、远端 8 秒超时）并呈现在线或离线 | P1 | ✅ | `route.ts:82-95`；前端 `prototype/page.tsx:104-117`、`:373-375`；返回结构见 §7 |
| FR-33-39 | 【GemArc】六步流水线顺序调用，首个失败即停止（页面侧，F14 FR-14-03） | P0 | ✅ | `prototype/page.tsx:57-64`、`:120-138` |
| FR-33-40 | 【GemArc】代理入口的调用方鉴权 | P1 | ⬜ | `route.ts:40-80` 无身份校验 |
| FR-33-41 | 【GemArc】工具名与源文档规划一致（init、validate、simulate、build） | P2 | 🟡 | `route.ts:25-38` 白名单无 `gemarc_init`；流水线起于 `gemarc_brief`（`prototype/page.tsx:57-64`） |
| FR-33-42 | 【GemArc】导出（gemarc_render）产出文件、HTML 或视频 | P2 | ⬜ | F14 FR-14-11 为 ⬜；`gemarc_render` 结果只写入日志（`prototype/page.tsx:63`、`:130`） |
| FR-33-43 | 【MAGOS】代理只放行只读子命令 list、plan、doctor、version、protect-show | P0 | ✅ | `frontend/src/app/api/magos/route.ts:25`、`:70-75` |
| FR-33-44 | 【MAGOS】写类命令（release、override、arm、install 等）不经代理 | P0 | ✅ | 白名单不含写类（`route.ts:25`）；POST 固定调用 `plan` 与 `protect-show`（`:54-57`） |
| FR-33-45 | 【MAGOS】车道登记列表（branch、state、entries、created、by） | P0 | 🟡 | `frontend/src/components/magos/MagosLanePanel.tsx:21-28`、`:69-76`、`:129-156`；字段形状依赖外部 `magos_guard.py list --json`（见 §7 未核实项） |
| FR-33-46 | 【MAGOS】Plan 审批预览（plan 与 protect-show，只读，通过后由外部流程执行） | P1 | 🟡 | 代理 `route.ts:44-68`；面板 `MagosLanePanel.tsx:51-65`、`:110-119`；面板只传 `repo`（`:56`），分支恒为代理默认值 `dev`（`route.ts:53`） |
| FR-33-47 | 【MAGOS】车道计划、锁定文件域、审批记录的结构化展示 | P1 | 🟡 | 只显示 entries 前两项（`MagosLanePanel.tsx:145-152`）与审批 JSON 原文（`:115-116`） |
| FR-33-48 | 【MAGOS】侧栏 ProjectRunTree 读取车道登记 | P2 | ⬜ | `frontend/src/components/run/ProjectRunTree.tsx:118-121` 只读 store 的 `lanes`；仓内 ProjectRunTree 无 magos 引用 |
| FR-33-49 | 【MAGOS】代理参数校验（repo 来源、branch 与 arg 格式） | P1 | ⬜ | `route.ts:51-53`、`:76-77` 直接透传 |
| FR-33-50 | 【MAGOS】错误可恢复：刷新成功后清除旧错误 | P2 | 🟡 | `MagosLanePanel.tsx:67-77` 成功路径不清除 error（`setError` 仅在 `:61`、`:63`、`:73`、`:75` 调用）；`:121-124` 错误优先于列表 |
| FR-33-51 | 【MAGOS】脚本位置可配置 | P2 | ✅ | `route.ts:24`，环境变量 `MAGOS_GUARD_SCRIPT`，默认 `E:\MAGOS\scripts\magos_guard.py` |
| FR-33-52 | 【横切】外部服务不可用时以"未接入"或"离线"诚实呈现 | P1 | 🟡 | GemArc 离线文案（`prototype/page.tsx:373-375`）；MAGOS 错误文案（`MagosLanePanel.tsx:123-124`）；设置面板未接入徽标（`IntegrationPanels.tsx:150-158`）；MAGOS 无登记与服务不可用的区分仅靠文案 |

## 4. 设计

### 4.1 概念模型

- **Integration**（聚合根，`crates/domain-integration`）：属于一个租户和一个 Project；携带 `source`（Scm、ProjectManagement、Communication、Other）、`relation_type`、`external_system_name`、`external_id`、`external_url`、`mapping_config`、`conflict_strategy`、`state`、`sync_token`、`last_synced_at`、`retry_count`、`credential_id`、`enabled`、`lock_version`（`entity.rs:33-95`）。
- **SyncState**（同步记录，`entity.rs:166-192`）：记录一次同步或 Webhook 处理的 outcome、方向、处理数、跳过数、冲突数与触发人。
- **SCM 聚合**（`crates/domain-scm`）：`Repository`（所有权 Connected、Mirrored、Managed、LocalOnly，`lib.rs:214-220`）、`PullRequest`（8 状态，`lib.rs:79-80`）、`WebhookEvent`（11 字段，`lib.rs:1020-1032`）。
- **Provider 适配层**：`star-sa` 的 `Provider` trait（`crates/star-sa/src/lib.rs:93-124`）为占位，只有 GitHub、GitLab、Gitea、Bitbucket、Local 五个实现文件，无调用方。
- **GemArc 与 MAGOS**：不进入领域模型。它们是外部进程或服务，经 Next.js 代理访问，代理透传 JSON-RPC 与脚本的 JSON 输出（`route.ts:63-79`；`magos/route.ts:27-38`）。

### 4.2 数据模型

| 实体 | 代码位置 | 持久化 | 与设计的差异 |
|---|---|---|---|
| Integration | `entity.rs:33-95` | 无，仅 `InMemoryIntegrationService` 内存表 | 设计表 T33（`docs/data-design/ipa-detail/tables/integration_integration.md` §2-§3）有 `provider`（7 值 CHECK）、`integration_type`、`config`（JSONB）、`status`（4 值）、`version`，无 `relation_type` 列。代码 `external_system_name` 为自由字符串（`value_object.rs:27`），`IntegrationState` 为 5 值（含 `Initializing`，`value_object.rs:134-144`） |
| SyncState | `entity.rs:166-192` | 无 | 设计为 Append-only 的 `sync_state_history`。代码写入时把 `outcome` 固定为 Success（`service.rs:406`）作为 Pending 占位 |
| SyncOutcome | `value_object.rs:253-261` | 无 | 4 值（Success、PartialSuccess、Failed、Skipped）；代码只产生 Success 与 Skipped（`service.rs:406`、`:483`、`:507`） |
| Repository、PullRequest | `crates/domain-scm/src/lib.rs`（所有权 `:214-220`，状态机 `:79-80`） | 无 | POC-026 设计 `scm_repository`、`scm_pull_request`（`docs/poc/poc-026-github-adapter.md` 上游依赖）；仓内 scm schema 迁移未核实 |
| WebhookEvent | `lib.rs:1020-1032` | 无 | 去重键为 external_event_id（`lib.rs:1346-1347`、`:1885-1889`） |
| SCM 适配器描述符 | `crates/infrastructure/src/registry.rs:246-253` | 无 | 只登记描述符，不保存 token |

### 4.3 接口（routes、APIs、ports）

| 接口 | 位置 | 状态 | 说明 |
|---|---|---|---|
| `IntegrationCommandPort`（7 方法） | `crates/domain-integration/src/port.rs:165-208` | 🟡 | create、configure、pause、resume、trigger_sync、handle_webhook；实现只在内存（`service.rs`） |
| `IntegrationQueryPort`（4 方法） | `port.rs:216-244` | 🟡 | get_integration、list_by_project、get_sync_state、get_history |
| `IntegrationRepository` | `port.rs:252-296` | 🟡 | 唯一实现 `service.rs:677` |
| `ScmCommandPort`（4 方法） | `crates/domain-scm/src/lib.rs:1274-1296`，实现 `:1791` | 🟡 | register_repository、update_sync_state、record_webhook_event、transition_pull_request |
| `ScmQueryPort` | `lib.rs:1300`，实现 `:1970` | 🟡 | 查询方法 |
| `POST`、`GET /api/v1/merge-requests`；`POST /api/v1/merge-requests/{id}/transition` | `crates/star-api-rest/src/routes/merge_requests.rs:273-274` | 🟡 | 需 Bearer；生产挂载于 `main.rs:166` |
| `POST`、`GET /api/v1/reviews`；`POST /api/v1/reviews/{id}/decision` | `routes/reviews.rs:224-225` | 🟡 | 需 Bearer |
| `GET /api/v1/pipelines/{id}` | `routes/pipelines.rs:108` | 🟡 | 需 Bearer |
| `/v1/integrations*` | 无 | ⬜ | FR-33-12 |
| `POST /v1/webhooks/scm/github/{tenant_id}/{integration_id}` | 无 | ⬜ | FR-33-21；设计见 `docs/integration-design.md` §2.2.2 |
| `GET`、`POST /api/gemarc` | `frontend/src/app/api/gemarc/route.ts:40`、`:82` | ✅ | 无鉴权（FR-33-40） |
| `GET`、`POST /api/magos` | `frontend/src/app/api/magos/route.ts:44`、`:70` | ✅ | 只读白名单；无鉴权（FR-33-49） |
| MCP 资源 `integration://{id}` | `crates/star-mcp/src/handlers/integration.rs:25-26` | 🟡 | 固定 mock 数据（FR-33-34） |
| `RegisterScmAdapterCmd`、`register_scm_adapter_v2` | `crates/infrastructure/src/lib.rs:99`、`:142-146`，`:247-254` | 🟡 | 只在 Rust 内部调用，无 REST 入口 |
| `Provider` trait | `crates/star-sa/src/lib.rs:93-124` | ⬜ | 占位，无调用方 |

### 4.4 状态机与关键流程

**Integration 状态。** 创建时进入 `Initializing`（`crates/domain-integration/src/service.rs:230`）。`pause` 迁移到 `Paused`（`:314`），`resume` 迁移到 `Active`（`:347`），两者都经 `transition_state`（`entity.rs:119`）。`Error` 与 `Disabled` 在代码中只被读取（`trigger_sync` 拒绝 Disabled，`service.rs:391`），没有写入路径。`list_by_project` 的 `active_only` 只筛选 Active（`service.rs:600`、`:749`）。

**PR 状态机。** 8 个状态 DRAFT → OPEN → REVIEWING → CHANGES_REQUESTED → APPROVED → MERGEABLE → MERGED → CLOSED（`crates/domain-scm/src/lib.rs:79-80`），迁移经 `transition_pull_request`（`lib.rs:1292` 文档注释）。前端 `/scm` 页的按钮只修改本地 store（`frontend/src/lib/store.ts:479-482`），不调用迁移接口。

**手动同步（`trigger_sync`，`service.rs:366-436`）。** 校验租户 → 加载 Integration → Link 拒绝（`:382-388`）→ Disabled 拒绝（`:391-396`）→ 写入 SyncState（outcome 为 Success 占位，`:400-416`）→ 发送 SyncTriggered（`:424-433`）。没有 Worker 消费该事件，也没有对外部系统的调用。

**入站 Webhook（`handle_webhook`，`service.rs:438-541`）。** 幂等检查（`:443-451`）→ 加载 → 租户校验 → Link 拒绝（`:463-469`）→ Bidirectional 且 payload 缺 `source_id` 时写入 Skipped 记录并返回（`:471-497`）→ 写入 SyncState（`:500-528`）→ 发送 SyncCompleted（`:531-538`）。签名 `signature` 不参与判断（FR-33-09）。

**SCM Webhook 记录（domain-scm）。** `record_webhook_event` 先按 external_event_id 去重，重复返回 `IdempotencyConflict`（`crates/domain-scm/src/lib.rs:1881-1889`），否则生成 WebhookEvent。没有审计写入（FR-33-25）。

**SCM REST 请求。** `AuthenticatedUser` 提取器验证 JWT 与设备代际，`actor_from_auth` 生成 ActorContext（`routes/scm_state.rs`；`scm_endpoints.rs:288`、`:313`、`:331` 覆盖无 token、无设备上下文、已撤销代际三种拒绝）。

**GemArc 调用（代理）。** POST 体为 `tools/call` 且工具不在白名单 → 403（`route.ts:50-52`）；其他方法除 `initialize`、`tools/list` 外 → 403（`:54-56`）；`_meta.source` 为 remote 时走远端并注入 Bearer（`:59-68`）；上游状态码与流式 body 原样返回（`:73-79`）。

**GemArc 流水线（页面）。** 六步依次调用 `/api/gemarc`，任一步失败写入日志并停止（`prototype/page.tsx:120-138`）。细节见 F14。

**MAGOS 车道列表。** 面板挂载时 `GET /api/magos?cmd=list&repo=...`（`MagosLanePanel.tsx:69`），成功则显示最多 8 条（`:131`）；失败由代理返回 502（`magos/route.ts:80`），面板显示 `error` 文案（`MagosLanePanel.tsx:123-124`）。

**MAGOS Plan 审批。** 点击按钮后 `POST /api/magos`，body 只含 `repo`（`MagosLanePanel.tsx:53-57`），代理并行执行 plan 与 protect-show（`magos/route.ts:54-57`），结果以 JSON 原文展示（`MagosLanePanel.tsx:110-119`）。

**GitHub 绑定。** 选择 provider 与填写表单后写入 localStorage（`gitBindingStore.ts:136`），不发起任何远端请求。

### 4.5 权限与安全

- **Integration 服务。** 只做租户相等校验（`service.rs:92-97`）。`integration:*` 权限串不存在（FR-33-14）。服务层不做角色判断；测试夹具以 `roles::PROJECT_ADMIN` 构造 actor（`lib.rs:89-93`）。
- **Webhook。** 无签名校验（FR-33-09）。幂等键 `integration_id:external_event_id` 只在进程内（`service.rs:443`）。
- **URL 凭据。** 外部 URL 含 `user:pass@` 形式被拒绝（`invariants.rs:108-120`；测试 `lib.rs:339`）。
- **SCM REST。** 所有 MR、Review、Pipeline 路由要求 Bearer 身份与设备代际（`merge_requests.rs`、`reviews.rs`、`pipelines.rs` 各含 `AuthenticatedUser`）。MR 列表按可见仓库过滤（`merge_requests.rs:183-198`）。
- **GitHub 凭据。** 代码只读取 `GITHUB_TOKEN` 环境变量（`provider_github.rs:14-21`）。Helm 模板把 `githubToken` 写入 Secret（`deploy/helm/star/templates/secret.yaml:9`）。仓内无 Credential Broker，`RegisterScmAdapterCmd.token` 是明文字段（`crates/infrastructure/src/lib.rs:247-254`）。
- **GemArc 代理。** 远端 Token 只在服务端读取（`route.ts:22`）；白名单限定工具（`:25-38`）；代理本身没有调用方鉴权（FR-33-40）。GET `/api/gemarc` 把内部 URL（`http://127.0.0.1:8760/mcp`、远端地址）回显给任何调用方（`route.ts:91-94`）。
- **MAGOS 代理。** 只读白名单（`route.ts:25`）。`repo` 与 `arg` 直接来自查询串（`:76-77`），`branch` 直接来自请求体（`:53`），没有白名单。execFile 不经 shell，因此不存在 shell 注入，但参数未校验。错误响应回显 stderr 最多 500 字符（`:36`），可能包含本机路径。代理没有鉴权。
- **审批语义。** 面板文案声明 Plan 审批为只读预览，通过后由外部流程执行（`MagosLanePanel.tsx:113`；`magos/route.ts:66`）。代码中不存在把审批结果写回 MAGOS 的路径。

### 4.6 依赖关系

| 依赖方向 | 对象 | 说明 |
|---|---|---|
| domain-integration → | star-context | `ActorContext` 与 roles 来自 `star_context`（`lib.rs:65`）；crate 本身无跨 domain 依赖（`lib.rs:25`） |
| domain-scm → | star-context、INV 检查 | 注册路径执行 `ALL_INVARIANT_CHECKS`（`crates/domain-scm/src/lib.rs:1102-1106`、`:1842`） |
| star-api-rest → | domain-scm | `ScmApiState` 持有 `InMemoryScmService`（`routes/scm_state.rs`）；生产挂载 `main.rs:149-166` |
| star-api-rest → | domain-integration | 错误映射引用 domain-integration（`crates/star-api-rest/src/error.rs`） |
| application → | domain-integration | `IntegrationError` 映射为 `ApplicationError`（`crates/application/src/lib.rs:614-648`） |
| infrastructure | SCM 适配器 | `register_scm_adapter*`（`crates/infrastructure/src/lib.rs:99`、`:142-146`），内存注册表 |
| star-mcp | domain-integration | 无真实依赖；`handlers/integration.rs:29` 注释写明 TODO |
| star-sa | 无 | 根 `Cargo.toml:83-84` 为 workspace 成员，无调用方 |
| 前端代理 → 外部 | GemArc MCP | 默认 `http://127.0.0.1:8760/mcp`，远端 `https://gem-arc.vercel.app/mcp`（`route.ts:20-21`） |
| 前端代理 → 外部 | MAGOS | 本地 Python 脚本，默认 `E:\MAGOS\scripts\magos_guard.py`，经 `python` 启动（`magos/route.ts:24`、`:29`） |
| 前端 → 外部 | GitHub API | 无调用 |
| 前端 → 布局 | AppShell | `(app)/layout.tsx:49`、`worktree/layout.tsx:17-18`；`/integration`、`/scm` 为顶层路由，只挂根 Sidebar（`frontend/src/app/layout.tsx:78`） |

### 4.7 页面设计

本功能不拥有独立的一级页面入口；下列小节按功能实际挂载的页面路由说明。

### 4.7.1 /integration

- 文件：`frontend/src/app/integration/page.tsx`。
- 布局：顶层路由，只由根布局提供 Sidebar（`frontend/src/app/layout.tsx:78`）；页面 import 中无 AppShell（`integration/page.tsx:10-14`），顶栏缺失，若可达。
- 组件树：`IntegrationPage`（`:16`）→ `PageHeader`、`StatusPill`（`:21-27`）→ 表格（`:29-61`）。
- 可达性：`/integration` 被重定向到 `/settings?tab=integrations`（`frontend/src/lib/redirects.shim.cjs:65`，经 `frontend/next.config.js:39-44`），页面文件不被渲染。导航注册表仍指向 `/integration`（`frontend/src/lib/nav/registry.ts:418-427`，标签 "MCP Integrations"）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store.integrations 非空 | 每行显示 ID、Kind、名称、状态、掩码配置、loop key、最近同步、24 小时错误数（`page.tsx:40-57`） | 🟡 不可达 |
| 加载 | — | 无加载分支 | ⬜ |
| 空 | store 为空数组 | 只渲染表头（`page.tsx:40` 对空数组 map），无空状态文案 | 🟡 store 初始为空（`store.ts:423`） |
| 错误 | — | 无错误分支 | ⬜ |
| 未授权 | — | 无 | ⬜ |
| 未接入 | — | 无未接入文案 | ⬜ |
| 禁用 | — | 无 | ⬜ |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 浏览列表 | 页面可达 | 只读表格 | store.integrations | 🟡 不可达 |
| 新增、配置、暂停、同步 | — | 无控件 | 无 | ⬜ |

- 数据：`useStore((s) => s.integrations)`（`page.tsx:18`）；字段 `kind`、`display_name`、`status`、`config_masked`、`loop_protection_key`、`last_sync_at`、`error_count_24h`（`page.tsx:42-57`）。这些字段与领域 Integration 不一致（领域有 `external_system_name`、`state`、`last_error`、`retry_count`，`entity.rs:50-74`）。
- 与文档设计的差距：
  - FR-33-33：路由不可达，store 无数据来源。
  - FR-33-12：没有 REST 数据源，`/v1/integrations` 缺失。
  - FR-33-34 之外的字段契约：页面字段与领域模型不一致，需要统一 DTO。

### 4.7.2 /scm

- 文件：`frontend/src/app/scm/page.tsx`。
- 布局：顶层路由，同 4.7.1，只挂根 Sidebar（`frontend/src/app/layout.tsx:78`），无 AppShell（`scm/page.tsx:1-10` 的 import 中无 AppShell）。
- 组件树：`ScmPage`（`:12`）→ `PageHeader`（`:23-29`）→ `StateMachineDiagram`（`:32`，PR_SM）→ PR 表（`:36-62`）→ 详情卡（`:64-88`）→ 仓库表（`:91-113`）。
- 可达性：`/scm` 被重定向到 `/projects?tab=worktrees`（`frontend/src/lib/redirects.shim.cjs:36`）。导航注册表仍指向 `/scm`（`frontend/src/lib/nav/registry.ts:408-417`，标签 "SCM Provider"）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有仓库与 PR | PR 表、选中详情、仓库表 | 🟡 不可达 |
| 加载 | — | 无 | ⬜ |
| 空 | 默认 store 为空 | 表格为空；`selected` 默认 `"pr-003"`（`page.tsx:17`），`pr` 为 undefined，详情卡不渲染 | 🟡 |
| 错误 | — | 无 | ⬜ |
| 未授权 | — | 无 | ⬜ |
| 未接入 | — | 无 | ⬜ |
| 禁用 | — | 无 | ⬜ |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 选择 PR | 有 PR | 设置 `selected`（`page.tsx:49`） | 本地状态 | 🟡 不可达 |
| 迁移 PR 状态 | 选中 PR 且有允许的迁移（`page.tsx:19`、`:83-85`） | 调用 `transitionPR` | 只修改本地 store（`store.ts:479-482`），不调用 `/api/v1/merge-requests/{id}/transition` | 🟡 不可达，且不落后端 |
| 查看仓库 | — | 只读表格 | store.repositories | 🟡 不可达 |

- 数据：`repositories`、`pullRequests`（`page.tsx:14-15`）；store 初始为空（`store.ts:418-419`）。源码中无任何 hydration 调用 `/api/v1/merge-requests`（`frontend/src` 内检索无命中）。
- 与文档设计的差距：
  - FR-33-33：路由不可达，且数据无来源。
  - FR-33-26：页面迁移按钮不调用 REST 迁移接口。
  - FR-33-22：仓库列表没有来自 domain-scm 的同步数据。

### 4.7.3 /settings?tab=scm（代码托管面板）

- 文件：面板 `frontend/src/components/settings/IntegrationPanels.tsx`（`ScmPanel` 在 `:218-258`）；入口 `frontend/src/app/(app)/settings/page.tsx`。
- 布局：`(app)/layout.tsx:49` 提供 AppShell；设置页左导航（集成分组 `settings/page.tsx:82-87`）、主区（`:201-250`）。壳层归 F17。
- 组件树：`SettingsInner`（`settings/page.tsx:162`）→ `IntegrationPanels`（`:236`，默认 `scm`，`IntegrationPanels.tsx:541`）→ `ScmPanel`（`:218`）→ `PanelIntro`（`:204-212`）、`NotConnectedBadge`（`:150-158`）、仓库列表（`:238-255`）。
- 深链：导航项 `scm` 映射到 `LEGACY_TAB_MAP`（`settings/page.tsx:148`）。`?tab=integrations` 不在映射中（见 §6 #2）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 默认 | 预览仓库列表（3 条，`IntegrationPanels.tsx:103-107`），标注"预览数据" | 🟡 |
| 加载 | — | 静态渲染，无加载 | ⬜ |
| 空 | 常量非空 | 无空状态 | ⬜ |
| 错误 | — | 无 | ⬜ |
| 未授权 | — | 无 | ⬜ |
| 未接入 | 始终 | "绑定 Git Provider" 按钮禁用，"未接入"徽标，原因文案（`:224-235`） | 🟡 |
| 禁用 | 始终 | 绑定按钮 `disabled` | 🟡 |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 绑定 Git Provider | 后端 OAuth 可用 | 禁用，无动作 | 无 | ⬜ |
| 查看仓库 | — | 只读 | 常量 SCM_REPOS | 🟡 |

- 数据：本地常量 `SCM_REPOS`（`IntegrationPanels.tsx:103-107`），字段 id、name、provider、branch、updatedAt。
- 与文档设计的差距：
  - FR-33-32：列表是常量，不是 domain-scm 的 Repository。
  - FR-33-31：绑定入口禁用，与 GitBindingPanel 的 localStorage 绑定并存但互不相通。
  - FR-33-12、FR-33-20：绑定依赖的后端未接入。

### 4.7.4 /worktree（MAGOS 车道面板与 GitHub 绑定面板）

- 文件：`frontend/src/app/worktree/page.tsx`；面板 `frontend/src/components/magos/MagosLanePanel.tsx`、`frontend/src/app/worktree/GitBindingPanel.tsx`。
- 挂载条件：`MagosLanePanel` 挂载于 `worktreeGroupApi` 不可用分支（`page.tsx:578-590`）与主分支（`:629-631`）；`project_id` 为 UUID 时走 `AuthenticatedWorktreeIndex`（`:574-575`），该分支不挂载 MagosLanePanel。`GitBindingPanel` 只挂载于 `worktreeGroupApi` 不可用分支（`:593`）。
- 布局：`frontend/src/app/worktree/layout.tsx:17-18` 提供 AppShell；页面主区在 `page.tsx:580-609`（不可用分支）与 `:613-` （主分支）。路由归 F01（`docs/features/F01-nav-project-lane.md:106`）。
- 组件树：`MagosLanePanel`（`MagosLanePanel.tsx:43`）→ 标题与两个按钮（`:85-108`）→ 审批预览（`:110-119`）→ 状态分支（`:121-156`）。`GitBindingPanel`（`GitBindingPanel.tsx:37`）→ provider 卡（`:91-98`）→ 绑定表单与已绑定行。

**MagosLanePanel 状态矩阵**

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `GET` 返回 ok 且有登记 | 最多 8 条，每条显示 branch、state、日期、文件域数量与前两项（`MagosLanePanel.tsx:129-156`） | 🟡 依赖外部数据形状 |
| 加载 | 挂载或刷新 | "读取车道登记中…"（`:121-122`） | ✅ |
| 空 | ok 且数组为空 | "暂无车道登记"（`:126-128`） | ✅ |
| 错误 | 代理 502 或 `requestReview` 失败 | 红字错误，列表被隐藏（`:123-124`） | 🟡 错误不会在刷新成功后清除（`:67-77`） |
| 未授权 | — | 无鉴权 | ⬜ |
| 未接入 | 外部脚本不可达 | 代理 502（`magos/route.ts:80`）→ 面板显示错误文案（`:73`） | 🟡 与"暂无登记"仅靠文案区分 |
| 禁用 | 审批请求进行中 | "Plan 审批"按钮禁用，文案"读取中…"（`:94-97`） | ✅ |

**MagosLanePanel 交互**

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 刷新 | — | 重新 `GET /api/magos?cmd=list`（`:99-107`） | `/api/magos` → 外部脚本 | 🟡 |
| Plan 审批 | — | `POST /api/magos`，显示审批预览 JSON（`:90-98`，`:51-65`） | `/api/magos` 的 plan 与 protect-show | 🟡 分支恒为 dev |

**GitBindingPanel 状态矩阵与交互**

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 未绑定 | 无绑定 | 三张 provider 卡（GitHub、GitLab、自托管，`GitBindingPanel.tsx:91-98`；定义 `gitBindingStore.ts:55-79`）与绑定表单 | 🟡 |
| 已绑定 | 存在绑定 | 绑定行（provider、远端、本地目录）与解绑 | 🟡 |
| 空、加载、错误、未授权、未接入 | — | 无专门分支 | ⬜ |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 绑定 | 选择 provider，自托管需填 base_url（`GitBindingPanel.tsx:58-67`） | 写入绑定记录 | localStorage `star-git-bindings:v1`（`gitBindingStore.ts:112`、`:136`） | 🟡 无后端 |
| 解绑 | 存在绑定 | 删除记录 | 同上 | 🟡 |

- 数据：MagosLanePanel 读取 `GET /api/magos?cmd=list&repo=...`（`MagosLanePanel.tsx:69`）；字段契约 `MagosClaim`（`:21-28`）。GitBindingPanel 只读 localStorage。
- 与文档设计的差距：
  - FR-33-52：MAGOS 面板的"未接入"与"暂无登记"只靠文案区分。
  - FR-33-45、FR-33-46：字段形状与分支参数（恒为 dev）。
  - FR-33-47：计划、锁域与审批记录只显示原始 JSON 与前两项文件域。
  - FR-33-50：错误不清除。
  - FR-33-48：侧栏 ProjectRunTree 无车道数据（`ProjectRunTree.tsx:118-121`）。
  - FR-33-31：绑定只写 localStorage，与 AGENTS.md 的 Project owner 规则不一致（`AGENTS.md:28`）。

### 4.7.5 /prototype

页面归 F14 所有（`frontend/src/app/(app)/prototype/page.tsx`）。本功能只提供其使用的 `/api/gemarc` 代理（见 §4.3），页面状态与交互以 `docs/features/F14-prototype.md` 为准。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Integration 聚合、端口、内存服务 | `crates/domain-integration/src/`（`lib.rs`、`port.rs`、`service.rs`、`entity.rs`、`value_object.rs`、`event.rs`、`invariants.rs`、`error.rs`） | 🟡 | `lib.rs:14-21`；`service.rs:677`；FR-33-01 至 FR-33-15 |
| Confluence 适配器（模型与注入 HTTP，范围外） | `crates/domain-integration/src/confluence.rs` | 🟡 | `confluence.rs:11-18` |
| Adapter 抽象与 OAuth 参数模型（范围外） | `crates/domain-integration/src/adapter.rs` | 🟡 | `adapter.rs:183-198` |
| domain-scm 内存服务与不变量 | `crates/domain-scm/src/lib.rs` | 🟡 | `lib.rs:1341-1347`、`:1791`、`:1842` |
| 多 provider 身份（MVP 仅 GitHub） | `crates/domain-scm/src/multi_provider_identity.rs` | 🟡 | `:82-101`；`:28` |
| GitHub 远端 provider | `crates/star-sa/src/provider_github.rs` | ⬜ | `:26-81`（占位） |
| SCM REST（MR、Review、Pipeline） | `crates/star-api-rest/src/routes/merge_requests.rs`、`reviews.rs`、`pipelines.rs`、`scm_state.rs` | 🟡 | `lib.rs:192-197`；`main.rs:166` |
| 内核门面（collab、git、argo、sandtree，范围外） | `crates/star-api-rest/src/routes/integrations.rs` | 范围外 | `lib.rs:215-224` |
| integration MCP 资源 | `crates/star-mcp/src/handlers/integration.rs` | 🟡 | `:28-37` |
| SCM 适配器注册（infrastructure） | `crates/infrastructure/src/lib.rs`、`registry.rs` | 🟡 | `lib.rs:247-254`；`registry.rs:246-253` |
| 错误映射 | `crates/application/src/lib.rs` | ✅ | `:614-648` |
| GemArc 代理 | `frontend/src/app/api/gemarc/route.ts` | ✅ | `:25-95` |
| MAGOS 代理 | `frontend/src/app/api/magos/route.ts` | ✅ | 只读白名单 `:25`、`:70-75`；审批 `:44-68` |
| MagosLanePanel | `frontend/src/components/magos/MagosLanePanel.tsx` | 🟡 | `:43-159` |
| GitBindingPanel 与 gitBindingStore | `frontend/src/app/worktree/GitBindingPanel.tsx`、`frontend/src/lib/group/gitBindingStore.ts` | 🟡 | `GitBindingPanel.tsx:37`；`gitBindingStore.ts:112`、`:136` |
| 代码托管设置面板 | `frontend/src/components/settings/IntegrationPanels.tsx` | 🟡 | `:103-107`、`:218-258` |
| /integration 页面 | `frontend/src/app/integration/page.tsx` | 🟡 | 不可达（`redirects.shim.cjs:65`） |
| /scm 页面 | `frontend/src/app/scm/page.tsx` | 🟡 | 不可达（`redirects.shim.cjs:36`） |
| 侧栏车道接入 MAGOS | `frontend/src/components/run/ProjectRunTree.tsx` | ⬜ | `:118-121` 只读 store lanes |
| 入站 SCM Webhook | 无 | ⬜ | `star-api-rest/src/lib.rs` 路由表 |
| integration schema 迁移 | 无 | ⬜ | FR-33-11 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| #1 `/integration`、`/scm` 被重定向屏蔽，导航注册表仍指向它们（`frontend/src/lib/nav/registry.ts:408-427`） | 用户无法进入集成与代码托管清单（FR-33-33） | 导航 href 改为实际落点（`/settings?tab=scm`、`/projects?tab=worktrees`）；删除或改写两个死页面 |
| #2 `?tab=integrations` 不在 `LEGACY_TAB_MAP`（`frontend/src/app/(app)/settings/page.tsx:138-160`），回落到 MCP 面板（`:169`）；`frontend/src/components/run/BranchWorkspace.tsx:210` 与重定向都指向它 | 深链落到错误面板 | 在映射中增加 `integrations` 指向 scm 面板，并补测试 |
| #3 store 的 integrations、repositories、pullRequests 初始为空且无 hydration（`store.ts:418-423`），`frontend/src/mocks` 无 integration 或 scm 处理器 | 即使页面可达也为空（FR-33-33） | 经 REST 客户端读取 domain-scm 与 integration 端点，或在 MSW 中补 mock |
| #4 domain-integration 无 REST 入口与持久化（FR-33-11、FR-33-12） | 集成配置无法跨进程保存，接口不存在 | 实现 IntegrationRepository 的 PG 适配器与 integration schema 迁移（含 RLS），挂载 `/v1/integrations` |
| #5 GitHub 远端 API 为占位，且无调用方（`star-sa/src/provider_github.rs:26-81`，FR-33-19） | 无法同步真实仓库或 PR | 在 star-sa 落地 HTTP 客户端与 GitHub App 鉴权（`docs/integration-design.md` §2.2.1），由 domain-scm 的 ACL 调用 |
| #6 入站 Webhook 无签名校验、无路由，去重与 Loop 防护只在内存（FR-33-09、FR-33-21、FR-33-25） | 外部事件不能安全入站 | 新增 `/v1/webhooks/scm/github/...`，实现 HMAC-SHA256 与时间戳窗口，接入 handle_webhook 与 INV-SCM-08 审计 |
| #7 冲突策略未执行，`conflict_count` 恒为 0（`service.rs:416`、`:536`，FR-33-10） | ManualReview 不产生冲突任务 | 实现冲突判定、冲突任务与通知（经 domain-notification） |
| #8 领域事件无发布者（FR-33-13） | 审计与通知无法消费集成事件 | 接入仓内事件总线（如 `crates/star-eventbus`，`lib.rs:54`）或 outbox |
| #9 凭据未经 Credential Broker，`RegisterScmAdapterCmd.token` 为明文字段（FR-33-04、FR-33-23、FR-33-30） | 与 INV-I-04、INV-SCM-05 的设计不符 | 引入 Broker 引用解析；命令中以引用替代明文 token |
| #10 `star-sa` 为孤立 crate，根 Cargo 工作区成员但无调用方（`Cargo.toml:83-84`） | 占位代码容易被误认为已接入 | 落地 GitHub 客户端后接入，或在文档中标注为占位 |
| #11 GitBindingPanel 只写 localStorage（`gitBindingStore.ts:112`、`:136`），与 Project owner 规则不一致（`AGENTS.md:28`，FR-33-31） | 绑定不跨设备、不受授权约束 | 绑定写入 Project owner API（版本化），前端只读投影 |
| #12 MagosLanePanel 的错误不清除（`MagosLanePanel.tsx:67-77`），审批分支恒为 dev（`:56`、`route.ts:53`，FR-33-46、FR-33-50） | 误导性错误与审批对象错误 | 成功路径清空 error；审批请求携带当前分支 |
| #13 MAGOS 与 GemArc 代理无鉴权、参数无校验（`route.ts` 全文，FR-33-40、FR-33-49） | 本机资源可被任意请求触发 | 增加会话校验；`repo` 限定为已登记 Project 路径；`branch`、`arg` 白名单 |
| #14 ProjectRunTree 未读取车道登记（`ProjectRunTree.tsx:118-121`，FR-33-48） | 侧栏无车道状态 | 增加 MAGOS 登记数据源（经 `/api/magos` 或 Project owner 投影） |
| #15 GemArc 工具名与源文档不一致（FR-33-41）；GET 回显内部 URL（`route.ts:91-94`） | 文档与实现偏离；信息泄露 | 统一工具名映射；GET 只返回在线状态 |
| #16 外部服务契约未核实：GemArc `/healthz` 结构、`magos_guard.py list --json` 字段（§7） | 面板与状态显示可能与外部实际不符 | 在仓内加契约 fixture，并注明外部版本 |
| #17 无测试覆盖 `/api/gemarc`、`/api/magos`、MagosLanePanel、`/integration`、`/scm`（§7） | 回归风险 | 补 route 单测与面板测试 |
| #18 `docs/architecture/2026-11-15-lane-workspace/REVIEW-2026-11-14-IMPLEMENTATION.md` 第 25 行把 MAGOS 集成标为 ✅ 已闭环，但 ProjectRunTree 子项未实现（`ProjectRunTree.tsx:118-121`） | 状态误报 | 以本文件 §3 的状态为准，修订该审查文档中的对应行 |

## 7. 验收与测试

**现有测试（按行首 `#[test]`、`#[tokio::test]`、`it(`、`test(` 计数，未执行）**

| 测试范围 | 位置 | 数量 |
|---|---|---|
| domain-integration 单元测试 | `crates/domain-integration/src/lib.rs`（18）、`adapter.rs`（2）、`confluence.rs`（12） | 32 |
| domain-scm 单元与集成测试 | `crates/domain-scm/src/lib.rs`（14）、`multi_provider_identity.rs`（5）、`tests/integration_test.rs`（9）、`tests/multi_provider_identity_test.rs`（7） | 35 |
| star-api-rest SCM 端点测试 | `crates/star-api-rest/tests/scm_endpoints.rs` | 8 |
| star-sa 测试 | `crates/star-sa/src/*.rs`（6）、`tests/provider_stub_test.rs`（5） | 11 |
| star-mcp integration 处理器 | `crates/star-mcp/src/handlers/integration.rs` | 1 |
| 设置集成面板 | `frontend/src/components/settings/IntegrationPanels.test.tsx` | 15 |
| GitBinding 面板 | `frontend/src/app/worktree/GitBindingPanel.test.tsx` | 5 |
| gitBinding 存储 | `frontend/src/lib/group/gitBindingStore.test.ts` | 6 |

**有测试的行为（以测试名判断，未执行）**：4 类关系创建（`domain-integration/src/lib.rs:126`）；Link 不能触发同步（`:158`）；Bidirectional 缺 source_id 时跳过（`:202`）；Webhook 幂等（`:260`）；跨租户拒绝（`:301`）；URL 明文凭据拒绝（`:339`）；SCM 端点要求 Bearer（`scm_endpoints.rs:288`）；无设备上下文与已撤销代际拒绝（`:313`、`:331`）；项目可见性过滤（`:517`）；Review 决议规则（`:589`）；Pipeline 跨租户拒绝（`:689`）。

**没有测试的范围**：`/api/gemarc`、`/api/magos`、MagosLanePanel、`/integration`、`/scm`（按路径与文件名在 `frontend/src` 与 `frontend/e2e` 中检索）。`frontend/e2e/mcp-16-tool-coverage.spec.ts:51` 引用 `/api/mcp/scm` 夹具，该路由在 `frontend/src/app/api` 中不存在，其执行状态未核实。

**未验证**：本文件所列状态未执行任何测试、未运行服务。以下项目需要运行时或外部环境核实：

- ❓ GemArc 在线行为与 `/healthz` 响应结构（§6 #16）。确认方式：在 `127.0.0.1:8760` 启动 GemArc 后请求 `/healthz`，比对 `status` 字段。
- ❓ `magos_guard.py list --json` 的输出形状（FR-33-45 依赖的 branch、state、entries、created、by 字段）。确认方式：在 `E:\MAGOS` 执行 `list --json` 并比对。
- ❓ `plan`、`protect-show` 是否只读（FR-33-46）。确认方式：审阅 `magos_guard.py` 中 plan 子命令的写入路径。
- ❓ GitHub 真实 API、Webhook 签名、Credential Broker、RLS 与数据库迁移（FR-33-09、FR-33-11、FR-33-19 至 FR-33-21）。确认方式：实现后运行对应集成测试；当前仓内无可核实的代码。
- ❓ 页面在浏览器中的重定向与深链行为（FR-33-33、§6 #2）。确认方式：在本地服务上访问 `/integration`、`/scm`、`/settings?tab=integrations` 并记录落点。

**验收标准对照（源文档 §10 的五个场景）**

| 场景 | 当前状态 | 依据 |
|---|---|---|
| 创建 Link 关系（`POST /v1/integrations`） | ⬜ 领域层可创建（`lib.rs:126`），HTTP 入口不存在 | FR-33-12 |
| Bidirectional 缺 idempotency_key 返回 422 I-004 | 🟡 不变量存在（`invariants.rs:61`）；错误码映射未核实 | FR-33-02、FR-33-15 |
| ManualReview 冲突创建 Conflict Task 并通知 | ⬜ | FR-33-10 |
| 跨租户访问返回 403 SEC-007 | 🟡 返回 `PermissionDenied`（`service.rs:94`）；HTTP 映射未核实 | FR-33-03 |
| 凭据缺失返回 422 I-005 | 🟡 `CredentialMissing` 变体存在（`error.rs:44-45`）；INV-I-04 检查的是 URL 明文 | FR-33-04 |

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-integration-spec.md` | 职责边界、4 类关系、INV-I-01 至 INV-I-06、端口签名、事件主题、RLS、权限串、错误码、AC | 端口：源文档 §4 为 create、update、delete、test_connection、trigger_sync 与 query 三个方法；代码为 create、configure、pause、resume、trigger_sync、handle_webhook 与 query 四个方法（`port.rs:165-244`），缺 test_connection 与 delete_integration；事件主题一致（`event.rs:149-155`）；权限串代码中不存在（FR-33-14）；字段名 `provider` 与代码的 `external_system_name` 不同 | 以代码为现状判定状态；源文档的端口与权限作为目标，标 ⬜；代码的端口名与字段名为现行命名 |
| `docs/architecture/2026-11-14-github-integration/INTEGRATION-MAP-GITHUB-REPOS-001.md` | GemArc 与 MAGOS 的集成方式、执行顺序、授权与同步策略 | "侧栏 ProjectRunTree 读车道登记"与代码不符（`ProjectRunTree.tsx:118-121`）；"init→validate→simulate→build"与代码工具名不符（`route.ts:25-38`，`prototype/page.tsx:57-64`）；代码注释引用 §2.1、§2.2，源文档 §2 只有编号条目 1、2 | 集成意图保留为需求（FR-33-34 至 FR-33-52）；上述不符按代码现状标注 ⬜ 或 🟡 |
| `docs/integration-design.md` §2.1、§2.2（章节标题）| GitHub App 鉴权、Webhook 端点与校验、事件翻译的目标设计 | 代码无对应实现（FR-33-20、FR-33-21） | 作为设计目标，状态 ⬜；其中的事件类型名未在代码中出现，不作为现状依据 |
| `docs/poc/poc-026-github-adapter.md`（头部） | GitHub Adapter 为 MVP 必做，上游依赖列表 | 仅读取头部，未采用其 POC 步骤 | 只作为优先级依据 |
| `docs/data-design/ipa-detail/tables/integration_integration.md` | 表 T33 的字段、CHECK（provider 7 值、status 4 值）、RLS 要求 | 代码 `IntegrationState` 为 5 值；`external_system_name` 为自由字符串；设计表无 `relation_type` | 代码为现状（FR-33-11）；设计表作为持久化目标，差异列入 §4.2 与 §6 |
| `docs/architecture/2026-08-26-upgrade/spec/integration/01-22-domain-integration-spec.md`（头部与 dual-use 声明） | 5 域为历史治理命名，不映射到 domain-integration | 无 | 采纳：代码归属以 crate 为准，不建立 5 域映射 |
| `docs/architecture/2026-11-14-backend-support/WBS-BACKEND-SUPPORT-001.md` §0 | `/api/gemarc`、`/api/magos` 路由已存在 | 与代码一致（`route.ts`、`magos/route.ts` 存在） | 采纳为路由存在的佐证；WBS 其余条目不在本功能范围 |
| `docs/architecture/2026-11-15-lane-workspace/REVIEW-2026-11-14-IMPLEMENTATION.md` 第 24、25 行 | GemArc 与 MAGOS 标为 ✅ 已闭环 | GemArc 的 `/prototype` 与路由成立；MAGOS 的 ProjectRunTree 子项未实现（`ProjectRunTree.tsx:118-121`）；"8 条真实登记"依赖外部数据（§7） | 不采用其 ✅ 作为 MAGOS 集成完成的依据；以本文件 §3 为准 |
| `docs/features/F14-prototype.md` | `/prototype` 页面与 GemArc 流水线的 FR 状态（FR-14-03、FR-14-08、FR-14-09、FR-14-11） | 与代码一致（FR-14-08 为 🟡，原因为"当前 Branch 接口"实际路由到本地） | 页面归 F14，本文件只引用其 FR 编号，不重复判定页面功能 |
| `docs/features/F17-settings-capabilities.md` | 设置壳层、`?tab=` 映射（FR-17-03）、面板渲染（FR-17-46） | 其状态摘要标注的代码基线为 1643559f，与本基线 637ed19d 不同；FR-17-03 标 ✅ 但未覆盖 `integrations` 键的缺失 | 只作为壳层归属引用；`?tab=integrations` 缺口记入 §6 #2 |
| `docs/features/F01-nav-project-lane.md`（第 106 行） | `/worktree` 路由归 F01 | 一致 | 采纳为路由归属 |
| `AGENTS.md`（基线）第 28 行 | Project→Repository owner 规则：Project owner API 为仓库关联的 canonical owner | 代码绑定只写 localStorage（FR-33-31） | 作为目标，FR-33-31 标 🟡 |
| `AGENTS.md`（基线）第 32 行 | MAGOS 用户侧门禁沟通规则（开发流程） | 描述开发流程，不描述产品集成 | 设为 set aside，不作为功能需求 |
| `docs/briefs/`、`docs/reports/`、`docs/implementation-plans/` 中由 `git grep` 命中的 MAGOS 相关文件 | 开发治理记录（lane manifest、交付状态） | 非产品事实；仅检索命中，未逐份读取 | 设为 set aside |
| `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md`（MAGOS 相关行，`git grep` 命中） | 开发流程中的 MAGOS disarm 交付记录 | 非产品事实；只检索命中 | 设为 set aside |
| `docs/integration-design.md` 其余章节（§1 Adapter 通用模型、§3 Agent、§4 Notification） | 只读取了标题 | 与本功能无直接关系 | 设为 set aside |
| `docs/specs/domain-scm-spec.md`（被 `crates/domain-scm/src/lib.rs` 头部引用） | 未读取 | 未核实其在基线中的存在性 | 设为 set aside；SCM 需求以代码与 `integration-design.md` 为依据 |
