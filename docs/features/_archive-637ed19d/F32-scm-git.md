# F32 SCM 与 Git 同步

> 状态摘要: 领域模型（`domain-scm`）、生产 REST 路由（JWT 鉴权 + 共享 service）与 MCP 工具已存在并有测试；厂商 ACL（GitHub/GitLab）、Repository 与 PR↔Pipeline 关联写入、Webhook 入站接收、Git 远端同步与 Repository 持久化未接通。前端 `/scm` 页面被 `redirects` 规则覆盖且无数据来源。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

把 Git 托管平台（GitHub、GitLab，MVP 范围；Gitea/Forgejo 为 V2 候选）的仓库、分支、提交、Pull/Merge Request、Review、Pipeline 与 Webhook 事件，统一抽象为 STAR 内部的 SCM 领域模型；同时提供本地 Git 仓库的读写能力（worktree、冲突区域解析、状态与提交日志），使 Worktree 与远端分支保持可追踪的同步关系。

核心不变量（`crates/domain-scm/src/lib.rs:68-77`）:

- INV-SCM-01 Domain 层不出现厂商特有对象，经 ACL 翻译。
- INV-SCM-02 MVP 仅支持 Connected 所有权。
- INV-SCM-03 Webhook 幂等（`external_event_id` 去重）。
- INV-SCM-04 Repository 必带 `tenant_id` 与 `project_id`，跨 tenant 与无 project 成员资格的访问被拒绝。
- INV-SCM-05 Repository 凭证走 Credential Broker，不存明文。
- INV-SCM-06 PR 内容对象键带 `tenant_id` 前缀。
- INV-SCM-07 `PullRequest.state` 严格按状态机迁移。
- INV-SCM-08 Webhook 入站 100% 写 Audit。

### 1.2 范围内 / 范围外

范围内:

- SCM 领域实体：Repository、Branch、Commit、PullRequest、Review、Pipeline、WebhookEvent。
- SCM 端口与应用层入口（REST、MCP、前端页面）。
- Repository 持久化（`scm.repository_master`）。
- 本地 Git 能力：`git-adapter`（GitProvider）、`star-git-core`（冲突与同步）、IDE 只读 git 视图。
- 版本控制 provider 缓存层（`star-vcs`）。

范围外:

- Issue 与 WorkItem 的 Commit 关联（归 `domain-development` / `domain-work-item`）。
- Worktree 生命周期（归 F03 worktree 域，本文件只记录与 SCM 的接口）。
- 通用 Credential Broker 实现（归凭证功能域）。
- 出站 Webhook 订阅管理（`crates/star-api-rest/src/routes/webhooks.rs`，属于集成功能域）。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| project_admin | 为 Project 注册 Connected Repository，配置 provider 与凭证引用。 |
| developer | 基于 Worktree 分支创建 PR（MR），请求 reviewer，推进 PR 状态，查看 Pipeline 状态。 |
| reviewer | 对分配给自己的 Review 提交裁决（Approved / ChangesRequested / Commented）。 |
| viewer | 只读查看 Repository 与 PR 列表（按 project 成员资格可见）。 |
| Agent / MCP 客户端 | 通过 `create_merge_request`、`request_review`、`get_pipeline_status` 工具调用 SCM 能力。 |
| 本地开发者（IDE） | 只读查看当前仓库的提交日志与工作区状态。 |

## 3. 需求

优先级依据 `docs/specs/domain-scm-spec.md` §1–§3 的 MVP 范围（GitHub + GitLab、Connected 所有权）标注；源文档未给出显式优先级。P0 为 MVP 必需，P1 为 MVP 应有，P2 为 V2 候选。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-32-01 | 注册 Connected Repository：校验角色、project 成员资格、(tenant, provider, external_id) 唯一、INV-SCM-02/04/05 不变量，发出 `RepositoryRegistered` 事件 | P0 | 🟡 部分实现 | 领域实现 ✅ 已实现 `crates/domain-scm/src/lib.rs:1792-1856`；不变量 `lib.rs:1102-1106`；无 REST/MCP/前端入口（grep `/repos` 无命中） |
| FR-32-02 | 更新 Repository 同步状态（`sync_status`、`sync_token`、`last_synced_at`，版本递增） | P1 | 🟡 部分实现 | 领域实现 ✅ 已实现 `crates/domain-scm/src/lib.rs:1858-1879`；无对外路由，仅测试调用（`lib.rs:2221`） |
| FR-32-03 | 按 project 成员资格列出 Repository | P0 | 🟡 部分实现 | `list_repositories` ✅ 已实现 `crates/domain-scm/src/lib.rs:1672-1684`；无 REST 路由暴露 |
| FR-32-04 | 创建本地 PR（MR）模型：Draft 初始态，绑定 repository，校验 tenant | P0 | 🟡 部分实现 | 领域 ✅ 已实现 `lib.rs:1426-1469`；REST `POST /api/v1/merge-requests` ✅ 已实现 `crates/star-api-rest/src/routes/merge_requests.rs:104-155`；同步到厂商 ⬜ 未实现 |
| FR-32-05 | PR 状态机 8 态与迁移校验（INV-SCM-07） | P0 | ✅ 已实现 | 状态枚举 `crates/domain-scm/src/lib.rs:291-308`；迁移 `lib.rs:924-946`；REST `transition` ✅ 已实现 `merge_requests.rs:232-268` |
| FR-32-06 | 请求 reviewer，生成 Review（Pending），并追加到 `PullRequest.review_ids` | P0 | ✅ 已实现 | `lib.rs:1539-1596`（追加 `lib.rs:1584`）；REST `POST /api/v1/reviews` ✅ 已实现 `crates/star-api-rest/src/routes/reviews.rs:109-130` |
| FR-32-07 | 仅 reviewer 本人可裁决，裁决后不可重复提交 | P0 | ✅ 已实现 | `crates/domain-scm/src/lib.rs:1692-1729`；REST `POST /api/v1/reviews/{id}/decision` ✅ 已实现 `reviews.rs:222-226` |
| FR-32-08 | PR 与 Pipeline 关联：`PullRequest.pipeline_ids` 在注册或触发 Pipeline 时维护 | P0 | ⬜ 未实现 | 字段存在 `lib.rs:902`；生产代码无写入（`lib.rs:1459` 初始化为空，`register_pipeline` `lib.rs:1485-1502` 不更新 PR）；测试以随机 PR ID 注册 pipeline（`crates/star-mcp/src/tools/get_pipeline_status.rs:117`） |
| FR-32-09 | 查询 Pipeline 状态（按 external_id，跨 tenant 拒绝） | P0 | 🟡 部分实现 | REST `GET /api/v1/pipelines/{id}` ✅ 已实现 `crates/star-api-rest/src/routes/pipelines.rs:106-110`、`get_status_impl` `crates/star-api-rest/src/routes/pipelines.rs:78-103`；Pipeline 写入只有测试与 MCP 辅助路径，无外部接收入口 |
| FR-32-10 | 按 Webhook 事件幂等落库（`external_event_id` 唯一） | P0 | 🟡 部分实现 | 幂等 ✅ 已实现 `crates/domain-scm/src/lib.rs:1881-1926`（去重 `lib.rs:1886-1891`，事件 `lib.rs:1917-1924`）；无 HTTP 入站路由 ⬜ 未实现 |
| FR-32-11 | Webhook 入站签名校验（GitHub `X-Hub-Signature-256`、GitLab `X-Gitlab-Token`） | P0 | 🟡 部分实现 | 校验器实现 ✅ 已实现 `crates/star-webhook/src/signature_verify.rs:5-7`，re-export `crates/star-webhook/src/lib.rs:43`；无消费方（仓库内 grep 无调用） |
| FR-32-12 | Webhook 入站 100% 写 Audit（INV-SCM-08） | P0 | ⬜ 未实现 | `record_webhook_event` 不调用审计（`crates/domain-scm/src/lib.rs:1881-1926`）；`crates/domain-scm` 内无 outbox 写入（grep 无命中） |
| FR-32-13 | ScmPort 厂商 ACL：GitHub / GitLab 适配器（仓库元数据、分支、PR 列表） | P0 | ⬜ 未实现 | `ScmPort` trait `crates/domain-scm/src/lib.rs:1324-1334` 无任何 impl；`crates/` 内无 GitHub/GitLab API 适配器（grep 仅命中 provider 枚举与测试数据） |
| FR-32-14 | Repository 凭证经 Credential Broker 引用（不存明文） | P0 | 🟡 部分实现 | 字段 `credential_id` 与检查 `check_invariant_05_credential` ✅ 已实现 `crates/domain-scm/src/lib.rs:1077-1088`；未见 Broker 调用 ❓ 未核实（需确认 `star-credential` 是否接入 SCM 写路径） |
| FR-32-15 | Git 远端同步：fetch 远端 ref、仅在快进时 push，报告 fast-forward 结果 | P1 | ⬜ 未实现 | `sync_ref` `crates/star-git-core/src/remote_sync.rs:107` 无非测试调用方；模块由 feature `sync` 控制（`crates/star-git-core/src/lib.rs:17-18`，`crates/star-git-core/Cargo.toml:14-16`），无 crate 启用该 feature |
| FR-32-16 | Worktree 与远端分支同步（fetch + rebase onto main，返回同步结果与冲突） | P1 | 🟡 部分实现 | `GitProvider::sync_main` 执行 `git fetch origin` 与 `git rebase origin/main` ✅ 已实现 `crates/git-adapter/src/cli_provider.rs:267-287`，但返回的 `fetched_commits`、`rebased_commits` 恒为 0、`conflicts` 恒为空（`cli_provider.rs:278-282`），且分支名写死为 `origin/main` |
| FR-32-17 | 本地 Git 冲突区域解析（三路合并 REGION 引擎） | P1 | 🟡 部分实现 | 引擎 ✅ 已实现 `crates/star-git-core/src/repo/conflict.rs`；REST `GET /api/v1/git/conflicts` ✅ 已实现 `crates/star-api-rest/src/routes/integrations.rs:98-125`，路由 `crates/star-api-rest/src/lib.rs:220`；但该路由未挂鉴权（handler 无 `AuthenticatedUser` 参数，`integrations.rs:100-102`），`repo` 参数任意路径（`integrations.rs:105-111`） |
| FR-32-18 | IDE 只读 git log 与 status | P1 | 🟡 部分实现 | `GET /api/v1/ide/scm/log` ✅ 已实现 `crates/star-api-rest/src/routes/ide.rs:157`、`scm_log` `ide.rs:779-817`；`scm_status` `ide.rs:820`；执行 `git` 子进程 `ide.rs:766-777`；绕过 `domain-scm`；无鉴权参数；仓库根由 `?root=` 或 `IDE_PROJECT_ROOT` 决定（`ide.rs:749-763`） |
| FR-32-19 | 本地 Git worktree 创建与列表（provider 抽象） | P1 | 🟡 部分实现 | `GitProvider` 14 方法 ✅ 已实现 `crates/git-adapter/src/provider.rs:171-268`，实现 `CliGitProvider`（`cli_provider.rs:99`）与 `Libgit2Provider`（`libgit2_provider.rs:41`）；消费方为 `star-cli`（`crates/star-cli/src/commands/worktree.rs:29-30`）与 `worktree-service`（`crates/worktree-service/src/start_from_picker.rs:47`）；生产 REST 的 `RunWorktreeLifecycleProvider` 仅有 trait（`crates/star-api-rest/src/group_api/worktree_lifecycle.rs:337`），无 impl |
| FR-32-20 | Repository 持久化（SCD Type 2 主数据 + append-only 事件） | P1 | 🟡 部分实现 | 迁移 ✅ 已实现 `db/migrations/2026-10-23-scm-repository-master.sql:31-40`（`scm.repository_master` 第 31 行，`scm.repository_master_event` 第 36 行）；PG 适配器 ✅ 已实现 `crates/star-pg-adapter/src/repository/scm_repository_master.rs:161`、`:197-205`；无生产消费方（仅 `crates/star-pg-adapter/tests/scm_repository_master_postgres.rs`） |
| FR-32-21 | Repository 绑定到 worktree 与本地目录（provider、base_url、local_path、full_name） | P1 | 🟡 部分实现 | 浏览器端 `localStorage` 存储 ✅ 已实现 `frontend/src/lib/group/gitBindingStore.ts:82-94`、`:112`、`:114`；面板挂载于 `frontend/src/app/worktree/page.tsx:593`（`:104` 为 import）；无后端持久化 |
| FR-32-22 | 多厂商身份映射（ProviderIdentity，MVP 仅 GitHub） | P2 | 🟡 部分实现 | 领域实现 ✅ 已实现 `crates/domain-scm/src/multi_provider_identity.rs:89-122`，MVP 判定 `is_mvp_supported` `:100-102`；导出 `crates/domain-scm/src/lib.rs:448-450`；无 REST 路由，仅测试调用（`crates/domain-scm/tests/multi_provider_identity_test.rs`） |
| FR-32-23 | VCS provider 缓存（TTL 30s、workspace 切换清空、429 降级） | P2 | 🟡 部分实现 | 缓存层 ✅ 已实现 `crates/star-vcs/src/cache.rs:68`（`VcsCache`）、`cache.rs:284`（`VcsProvider`），`crates/star-vcs/src/lib.rs:1-26`；无其他 crate 依赖 `star-vcs` |
| FR-32-24 | REST 仓库命名空间 `/api/v1/repos`（列表、详情、commits、branches、tags、tree、blob、blame、diff、worktrees，ADR-0028 §2.4） | P1 | ⬜ 未实现 | `crates/star-api-rest/` 内无 `/repos` 路由（grep 无命中）；worktree 路由为 `/api/v1/worktrees`（`crates/star-api-rest/src/routes/worktrees.rs`） |
| FR-32-25 | SCM 权限字符串（`scm:read`、`scm:create`、`scm:sync`、`scm:push`、`pr:read`、`pr:create`、`pr:merge`） | P0 | ⬜ 未实现 | 仓库内无上述字符串（grep 仅命中 `crates/domain-automation/src/lib.rs:224` 的 `pr:merge` 字符串列表）；SCM 写入仅以 `project_admin` 角色与 project 成员资格校验（`crates/domain-scm/src/lib.rs:1797-1803`） |
| FR-32-26 | 前端 `/scm` 页面：PR 列表、PR 详情与状态迁移、仓库列表、Pipeline（CI）状态列 | P1 | 🟡 部分实现 | 页面 ✅ 已实现 `frontend/src/app/scm/page.tsx`；入口被重定向覆盖（`frontend/src/lib/redirects.ts:65-69`、`frontend/src/lib/redirects.shim.cjs:36`、`frontend/next.config.js:39-44`）；数据源为空（`frontend/src/lib/store.ts:418-419`），无后端拉取；详见 4.7.1 |
| FR-32-27 | 设置页“代码托管”面板：绑定 Git provider 与仓库列表 | P1 | 🟡 部分实现 | 面板 ✅ 已实现 `frontend/src/components/settings/IntegrationPanels.tsx:218-258`，列表为静态 `SCM_REPOS`（`:103-107`），绑定按钮禁用（`:224-231`）；详见 4.7.2 |
| FR-32-28 | MCP SCM 工具：创建 MR、请求 review、查询 pipeline 状态 | P1 | 🟡 部分实现 | 工具 ✅ 已实现 `crates/star-mcp/src/transport.rs:202`、`:215`、`:236`；实现使用各自独立的 `OnceLock` service（`crates/star-mcp/src/tools/create_merge_request.rs:30-32`、`request_review.rs:31-34`、`get_pipeline_status.rs:30-31`），与生产 REST 共享 service 不是同一实例（`crates/star-api-rest/src/main.rs:149-150`）；`crates/star-mcp/src/handlers/scm.rs:28-37` 为 mock 资源 |

## 4. 设计

### 4.1 概念模型

- **Repository（聚合根）**: tenant 内、project 内的一个远端仓库身份。属性含 `provider`（`ScmProvider`: Github / Gitlab / Gitea / Future，`crates/domain-scm/src/lib.rs:174-187`）、`external_id`、`url`、`default_branch`、`ownership`（MVP 仅 Connected）、`sync_status`（InSync / Behind / Ahead / Conflict / Disabled）、`sync_token`、`conflict_strategy`、`credential_id`（Broker 引用）、`is_archived`、`registered_by_user_id`、`lock_version`（`lib.rs:517` 起，字段由 `register_repository` 构造，`lib.rs:1822-1841`）。
- **PullRequest（非聚合根）**: 19 个字段（`PullRequest::FIELD_COUNT = 19`，`lib.rs:917`），包含 `state`、`review_ids`（`lib.rs:900`）、`pipeline_ids`（`lib.rs:902`）、`linked_work_item_id`（`lib.rs:904`）。
- **Review**: 9 个字段（`lib.rs:950-970`），`state` 为 Pending / Approved / ChangesRequested / Commented（`lib.rs:334-343`）。
- **Pipeline**: 10 个字段（`lib.rs:989-1013`），含 `pull_request_id`（`lib.rs:996`）、`status` 为 Pending / Running / Success / Failed / Canceled（`lib.rs:349-360`）。
- **WebhookEvent**: append-only 记录，含 `external_event_id`、`loop_breaker_id`、`idempotency_key`、`processed`（`lib.rs:1022-1047`）。
- **Branch、Commit**: 结构体存在（`lib.rs:802`、`lib.rs:834`），无写入路径。

### 4.2 数据模型

持久化设计（`docs/specs/domain-scm-spec.md` §6，`docs/data-design/ipa-detail/tables/scm_*.md`）与代码对照:

| 表 | 设计 | 代码现状 |
|---|---|---|
| `scm.repository` | 聚合根，`(tenant_id, provider, external_id)` UNIQUE | 运行时仅 `InMemoryScmService` 内存表（`lib.rs:1342`）；迁移未覆盖该表名 |
| `scm.repository_master` | SCD Type 2 主数据，当前版本唯一，列含 `name`、`provider_key`、`remote_identity`、`remote_url`、`default_branch`（`db/migrations/2026-10-23-scm-repository-master.sql:31-35`） | 迁移 ✅ 已实现（含 RLS 与 FORCE RLS，`:51-58`），PG 适配器 ✅ 已实现，无生产消费方 |
| `scm.repository_master_event` | append-only 审计事件，触发器拒绝 UPDATE/DELETE（`db/migrations/2026-10-23-scm-repository-master.sql:36-40`） | 迁移 ✅ 已实现，无消费方 |
| `scm.pull_request`、`scm.review`、`scm.pipeline`、`scm.webhook_event`、`scm.branch`、`scm.commit` | 设计表（`docs/data-design/ipa-detail/tables/scm_*.md`） | 运行时仅内存结构，无 SQL 迁移 |

迁移同时定义了以下约束与隔离机制：`scm.repository_master` 的唯一索引 `uq_repository_master_provider_identity_current`（`(tenant_id, provider_key, remote_identity)`，当前版本，`db/migrations/2026-10-23-scm-repository-master.sql:33`）；版本审计触发器（`:39`）与事件守卫函数（`:40`）；两张表的 `ENABLE ROW LEVEL SECURITY` 与 `FORCE ROW LEVEL SECURITY`，以及按 `app.tenant_id` 限定的 select、insert、update 策略（`:51-58`，事件表 `:59-64`）；对 `PUBLIC` 的 `REVOKE`（`:65-69`）。`scm.repository` 与设计表的 RLS 策略不在本迁移范围内（见 4.2 表）。

### 4.3 接口

#### 4.3.1 REST（生产路由，经 `build_scm_router` 挂载）

挂载位置: `crates/star-api-rest/src/lib.rs:185-197`（`build_scm_router`），由 `crates/star-api-rest/src/main.rs:147-166` 合并进生产 app。共享 `ScmApiState`（`crates/star-api-rest/src/routes/scm_state.rs:50-55`）复用 group 域的 JWT 配置与设备绑定仓储，身份由 `actor_from_auth` 从 JWT 主体与 `projects` claim 构造（`scm_state.rs:94-105`）。`main.rs:149-150` 以 `domain_scm::InMemoryScmService::new_for_test()` 构造该 service，因此生产 app 中 SCM 数据为进程内内存态。

| 方法 | 路径 | 实现 | 鉴权 | 证据 |
|---|---|---|---|---|
| POST | `/api/v1/merge-requests` | `create` → `create_impl` | JWT | `merge_requests.rs:271-276`、`:104-155` |
| GET | `/api/v1/merge-requests` | `list`（支持 `repository_id` 过滤，INV-SCM-04） | JWT | `merge_requests.rs:185-223` |
| POST | `/api/v1/merge-requests/{id}/transition` | `transition`（to_state 白名单，校验状态机） | JWT | `merge_requests.rs:232-268` |
| POST | `/api/v1/reviews` | `request`（追加 review_ids） | JWT | `reviews.rs:222-225`、`:93-99`、`:109-130` |
| GET | `/api/v1/reviews` | `list`（需 `mr_id` 参数） | JWT | `reviews.rs:152-173`（list_impl `:160`） |
| POST | `/api/v1/reviews/{id}/decision` | `decide`（仅 reviewer 本人） | JWT | `reviews.rs:182-204` |
| GET | `/api/v1/pipelines/{id}` | `get_status`（`id` 为 external_id） | JWT | `crates/star-api-rest/src/routes/pipelines.rs:106-110`、`:62-68` |

生产链路上的 legacy 镜像路由: `main.rs:164` 合并 `build_supplemental_routers()`（`lib.rs:165-183`），其通过 `.nest("/api/v1", build_legacy_mirror_routes())`（`lib.rs:182`）挂载 `build_legacy_mirror_routes`（`lib.rs:205-323`）。该函数内 `lib.rs:260-266` 的 `POST /merge-requests`、`POST /reviews`、`GET /pipelines/{id}` 指向无鉴权的 `*_compat` 处理器，因此在生产 app 中对应路径为 `/api/v1/merge-requests`、`/api/v1/reviews`、`/api/v1/pipelines/{id}`。同一组路径也由 `build_scm_router`（`lib.rs:192-197`，经 `main.rs:166` 合并）挂载为带 JWT 的生产版；两处路径重叠，合并后的实际路由解析行为未经运行验证（❓ 未核实）。`build_router`（`lib.rs:115-145`）与 `build_router_with_oauth`（`lib.rs:350`）在 `main.rs` 中无调用（`main.rs:155-166` 仅合并 group、supplemental、scm 三组路由）；`build_router` 的调用位于 `lib.rs` 测试模块（自 `lib.rs:461` 起）。`/git/conflicts`（`lib.rs:220`）与 IDE 路由（`lib.rs:172` 直接 nest `routes::ide::router()`）同样经 `build_supplemental_routers` 进入生产 app。

Git 相关读接口（无鉴权，生产挂载）:

| 方法 | 路径 | 说明 | 证据 |
|---|---|---|---|
| GET | `/api/v1/git/conflicts?repo=&path=` | 三路合并冲突区域解析 | `lib.rs:220`、`integrations.rs:98-125` |
| GET | `/api/v1/ide/scm/log?n=&root=` | 只读 `git log` | `ide.rs:157`、`:779-817` |
| GET | `/api/v1/ide/scm/status?root=` | 只读 `git status --porcelain` | `ide.rs:820-` |

未实现的 REST 资源: `/api/v1/repos` 整族（ADR-0028 §2.4 的 12 个端点）、Repository 注册与更新、Webhook 入站接收、Branch 与 Commit 查询（grep 无命中）。

#### 4.3.2 领域端口（Rust trait）

| trait | 方法 | 实现 | 证据 |
|---|---|---|---|
| `ScmPort` | `get_repository_meta`、`list_branches`、`list_pull_requests` | 无 | `lib.rs:1324-1334` |
| `ScmCommandPort` | `register_repository`、`update_sync_state`、`record_webhook_event`、`transition_pull_request` | `InMemoryScmService` | `lib.rs:1274-1297`，impl `lib.rs:1791-1966` |
| `ScmQueryPort` | 列表与查询 | `InMemoryScmService` | `lib.rs:1301-1322`，impl `lib.rs:1970-` |
| `MultiProviderIdentityPort`（及 Command/Query 子 trait） | 身份链接与传播 | `InMemoryMultiProviderIdentityService` | `crates/domain-scm/src/multi_provider_identity.rs:471-546` |
| `ScmRepositoryMasterRepository` | Repository 主数据持久化 | `PgScmRepositoryMasterRepository` | `crates/star-pg-adapter/src/repository/scm_repository_master.rs:161-205` |
| `GitProvider` | 14 个 git 操作（open、worktree、diff、merge_base、status、sync_main、rebase、merge、head、list_branches 等） | `CliGitProvider`、`Libgit2Provider` | `crates/git-adapter/src/provider.rs:171-268` |
| `VcsCache`、`VcsProvider` | 缓存与 provider 最小接口 | `InMemoryVcsCache`、`ProviderCache` | `crates/star-vcs/src/cache.rs:68`、`:284` |
| `RunWorktreeLifecycleProvider` | 项目仓库列表、导入候选、创建 worktree | 无 | `crates/star-api-rest/src/group_api/worktree_lifecycle.rs:337`，`group_api.rs:367` 为 `Option<Arc<dyn ...>>` |

领域事件（`ScmEvent`，`lib.rs:1181-1199`）的 NATS subject 名称与 `docs/specs/domain-scm-spec.md` §5 一致（`star.events.scm.*.v1`），但发布机制为进程内 `mpsc` 通道（`lib.rs:1360`、`:1917-1924`），未见 transactional outbox。

#### 4.3.3 MCP 工具

| 工具 | 定义 | 实现 | 证据 |
|---|---|---|---|
| `create_merge_request` | `crates/star-mcp/src/transport.rs:202` | `crates/star-mcp/src/tools/create_merge_request.rs`，service 为 tool 内部 `OnceLock` | `create_merge_request.rs:30-32` |
| `request_review` | `crates/star-mcp/src/transport.rs:215` | `crates/star-mcp/src/tools/request_review.rs`，同上 | `request_review.rs:31-34` |
| `get_pipeline_status` | `crates/star-mcp/src/transport.rs:236` | `crates/star-mcp/src/tools/get_pipeline_status.rs`，同上 | `get_pipeline_status.rs:30-31` |
| `submit` | `transport.rs:247` | 不在本功能范围（见 F24 CLI/MCP 功能） | — |

### 4.4 状态机与关键流程

#### 4.4.1 PullRequest 状态机

源设计（spec §7.5）列出 8 态: DRAFT → OPEN → REVIEWING → CHANGES_REQUESTED → APPROVED → MERGEABLE → MERGED → CLOSED。代码 `PullRequestState` 为相同 8 态（`crates/domain-scm/src/lib.rs:291-308`），wire 字符串为大写（`lib.rs:312-321`）。迁移规则（`lib.rs:924-946`）:

| 从 | 到 | 允许 |
|---|---|---|
| Draft | Open | 是 |
| Open | Reviewing | 是 |
| Reviewing | ChangesRequested / Approved | 是 |
| Approved | Mergeable | 是 |
| Mergeable | Merged | 是 |
| 任意 | Closed | 是 |
| Merged / Closed | 任意 | 否 |
| 其他 | | 否（`INV-SCM-07`） |

前端 `PR_SM`（`frontend/src/types/ids.ts:1120-1132`）使用小写 8 态，`PullRequestStatus`（`ids.ts:624-626`）类型只有 7 个值（含 `ci_failed`、`review_required`，无 `mergeable`、`reviewing`、`changes_requested`）。两侧状态集合不一致，见 6 节。

#### 4.4.2 Review 流程

1. `request_review`（REST `POST /api/v1/reviews`）为每个 reviewer 生成 Review（Pending），追加到 `PullRequest.review_ids`，`pr.bump_version()`（`lib.rs:1539-1596`）。reviewers 为空时默认指派调用者本人（`lib.rs:1555-1557`）。
2. reviewer 调用 `POST /api/v1/reviews/{id}/decision`，`decide_review` 校验仅 reviewer 本人、仅 Pending 可裁决（`lib.rs:1692-1729`）。
3. PR 层的 `Reviewing → Approved` 等迁移需单独调用 `merge-requests/{id}/transition`，两者之间无自动联动（`lib.rs:1928-1966` 不读取 Review 状态）。

#### 4.4.3 Webhook 入站（设计）

设计流程（spec 附录 A）: 验签 → 幂等检查（`external_event_id`） → 解析 provider 得到 tenant → 状态迁移 → 写 outbox → 写 audit。代码仅实现幂等检查与事件通道（`lib.rs:1881-1926`）。验签器与入站路由均未接入（FR-32-11）。

#### 4.4.4 Git 同步（设计与现状）

- 设计: fetch 远端 ref，比较 SHA，仅在本地领先时 push，非快进被拒绝时报告 `NotFastForward`（`crates/star-git-core/src/remote_sync.rs:24-50`、`:107-120`）。
- 现状: `GitProvider::sync_main` 执行 fetch 与 rebase，但不解析结果，返回零值（`cli_provider.rs:267-287`）；`sync_ref` 无生产调用方（FR-32-15）。

### 4.5 权限与安全

| 项 | 设计 | 现状 | 证据 |
|---|---|---|---|
| tenant 隔离 | 所有写入与查询校验 `tenant_id` | 已实现（领域层逐方法校验） | `lib.rs:1402-1411`（`check_tenant`）、`lib.rs:1551`、`lib.rs:1643` |
| project 成员资格（INV-SCM-04） | 列表与详情按 `actor.can_access_project` 过滤 | 已实现于领域层与 REST 列表 | `lib.rs:1605-1624`、`lib.rs:1672-1684`、`lib.rs:1632-1664`、`merge_requests.rs:193-223` |
| 注册 Repository 角色 | `project_admin` 或平台管理员 | 已实现 | `lib.rs:1797-1803` |
| Review 裁决 | 仅 reviewer 本人 | 已实现 | `lib.rs:1713-1717` |
| 凭证 | Credential Broker 引用，不存明文 | 字段与检查已实现，Broker 调用 ❓ 未核实 | `lib.rs:1077-1088` |
| SCM 权限字符串 | `scm:*`、`pr:*` | 未实现 | 见 FR-32-25 |
| Webhook 签名 | HMAC 与 token 校验 | 校验器存在，未接入 | `crates/star-webhook/src/signature_verify.rs:5-7` |
| 本地 Git 读接口 | 应受 project 与路径白名单约束 | 未实现：无鉴权，`repo`/`root` 任意路径 | `integrations.rs:100-111`、`ide.rs:749-763` |
| 子进程参数注入 | argv 不经 shell，拒绝以 `-` 开头的参数 | `remote_sync` 已实现（`crates/star-git-core/src/remote_sync.rs:114-120`）；`GitProvider` 使用 argv 数组（`cli_provider.rs:267-273`） | 同左 |

源文档（`domain-scm-spec.md` §7）定义的 `pr:merge` 为 Protected 权限，本仓库未找到对应检查。

### 4.6 依赖关系

上游依赖（spec §附录 B）: `domain-tenant`、`domain-project`、`domain-permission`。下游调用: `domain-audit`、`domain-worktree`、`domain-development`、`domain-search`。

代码现状:

| 依赖方向 | 代码 | 状态 |
|---|---|---|
| star-api-rest → domain-scm | `crates/star-api-rest/Cargo.toml`（`ScmApiState` 使用 `InMemoryScmService`） | ✅ 已实现 |
| star-mcp → domain-scm | 三个 SCM 工具 | ✅ 已实现（独立 service 实例） |
| api、application → domain-scm | `ScmError` 映射 | ✅ 已实现（`crates/api/src/lib.rs:345-353`，`crates/application/src/lib.rs:491-510`） |
| domain-scm → domain-audit | Webhook 审计 | ⬜ 未实现 |
| domain-scm → domain-worktree | PR 关联 Worktree 状态 | ⬜ 未实现（spec §5 订阅者，代码无事件消费） |
| worktree-service、star-cli → git-adapter | `GitProvider` | ✅ 已实现 |
| star-api-rest → star-git-core | 冲突解析 | ✅ 已实现（`crates/star-api-rest/src/routes/integrations.rs:111`） |
| star-api-rest → git-adapter | REST 层 | ⬜ 未实现（未依赖） |
| domain-integration → SCM | 源系统分类 `IntegrationSource::Scm` | 🟡 部分实现（仅枚举值，`crates/domain-integration/src/value_object.rs:175-189`） |
| frontend → 后端 SCM API | `/api/v1/merge-requests` 等 | ⬜ 未实现（无调用，见 4.7.1） |
| worktree 页面 → GitBinding | `localStorage` | 🟡 部分实现（`frontend/src/lib/group/gitBindingStore.ts:112`） |

### 4.7 页面设计

### 4.7.1 /scm

- 文件: `frontend/src/app/scm/page.tsx`
- 布局: 该文件位于 `app/scm/`，不在 `(app)` 路由组。`frontend/src/app/(app)/layout.tsx:43-49` 提供的 `AppShell`（顶栏、右侧聊天栏）不适用；可见区域仅由根布局提供：侧栏 `Sidebar` 挂载于 `frontend/src/app/layout.tsx:77-79`，主区 `frontend/src/app/layout.tsx:80-94`，`MobileHeader` 与 `MobileBottomNav` 仅在 <768px（`layout.tsx:92`、`:99`）。页面自身不引入 `AppShell`，因此没有 AppHeader 与 RightChatRail。
- 组件树: `ScmPage`（`page.tsx:12`）→ `PageHeader`（`page.tsx:23`）、`StateMachineDiagram`（`page.tsx:32`，使用 `PR_SM`）、PR 表格（`page.tsx:38-61`）、PR 详情卡（`page.tsx:64-88`，含 `Row` 与 `StatusPill`）、仓库表格（`page.tsx:91-113`）。
- 路由可达性: `next.config.js:39-44` 将 `redirects.shim.cjs` 的 `LEGACY_REDIRECTS` 作为 `redirects()` 返回；其中 `/scm` 被重定向到 `/projects?tab=worktrees`（`frontend/src/lib/redirects.ts:65-69`，`redirects.shim.cjs:36`）。Next.js 的 `redirects` 先于 app 路由匹配，因此直接访问 `/scm` 会被重定向（运行态未核实）。导航入口 `frontend/src/lib/nav/registry.ts:407-416` 指向 `/scm`，会经过该重定向。

状态矩阵（页面代码路径，因重定向实际不可达，以下按代码推断）:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有 repositories 与 pullRequests | 表格与详情卡 | ⬜ 未实现 数据源为空，永远不进入 |
| 加载 | 请求后端 | 无 | ⬜ 未实现 页面无请求逻辑 |
| 空 | store 初始值 `repositories: []`、`pullRequests: []` | 两张空表 | 🟡 部分实现 当前实际呈现（`frontend/src/lib/store.ts:418-419`，注释 `:394-397` 说明不再喂 seed） |
| 错误 | 后端失败 | 无 | ⬜ 未实现 无错误路径 |
| 未授权 | 无 JWT | 无 | ⬜ 未实现 |
| 未接入 | 后端未接通 | 无说明文案 | ⬜ 未实现（对比 4.7.2 的 `后端未接入` 文案） |
| 禁用 | 无 | 无 | ⬜ 未实现 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击 PR 行 | 有 PR 数据 | 设置 `selected` 并展示详情 | 本地 state（`page.tsx:17`） | 🟡 部分实现 代码存在，无数据 |
| 点击状态按钮 `→ {to}` | `allowed` 来自 `PR_SM.transitions` | 调用 `transitionPR` | 仅修改 zustand store（`frontend/src/lib/store.ts:479-481`），不调用 `POST /api/v1/merge-requests/{id}/transition` | 🟡 部分实现 只改本地状态 |
| 查看 CI 列 | 有 `ci_state` | 显示 StatusPill | `ci_state` 字段类型存在（`frontend/src/types/ids.ts:650`），store 无写入路径 | ⬜ 未实现 无数据源 |
| 查看 Review 列 | 有 `review_state` | 显示 StatusPill | 同上（`ids.ts:649`） | ⬜ 未实现 无数据源 |

数据: 来源仅为 zustand store（`frontend/src/lib/store.ts:162-163`，类型 `Repository` 与 `PullRequest` 见 `frontend/src/types/ids.ts:628-653`）。字段:

- Repository: `id`、`tenant_id`、`project_id`、`provider`（`"github" | "gitlab" | "gitea" | "self-host"`）、`full_name`、`default_branch`、`webhook_idempotency_key`、`last_event_at`。
- PullRequest: `id`、`tenant_id`、`repository_id`、`number`、`title`、`author_id`、`source_branch`、`target_branch`、`status`、`review_state`、`ci_state`、`created_at`、`merged_at`。

后端 REST 不提供这些字段（见 6 节）。

与文档设计的差距:

- 页面不可达：入口被 `redirects` 覆盖（FR-32-26，spec §1 的 PR 呈现与导航设计）。
- 数据源缺失：无拉取 `GET /api/v1/merge-requests` 与 `GET /api/v1/reviews` 的逻辑，无 `/api/v1/repos` 接口（FR-32-24、FR-32-26）。
- CI 列无数据：`ci_state` 无写入路径，PR↔Pipeline 关联缺失（FR-32-08、FR-32-09）。
- 状态迁移只改本地 store，未调用后端（FR-32-05）。
- 页头副标题声明“所有 git 操作经 domain-scm”（`page.tsx:25`），与 FR-32-18 的 IDE 直接调用 `git` 不一致。

### 4.7.2 /settings?tab=scm（代码托管面板）

- 文件: `frontend/src/components/settings/IntegrationPanels.tsx`（`ScmPanel` 位于 `:218-258`），挂载于 `frontend/src/app/(app)/settings/page.tsx:234-236`（`activeId` 为 `scm`、`automation`、`webhooks`、`plugins`、`flags` 之一时渲染 `IntegrationPanels`）。`/settings` 属于 `(app)` 路由组，获得 `AppShell`（`frontend/src/app/(app)/layout.tsx:43-49`）。
- 布局: 继承设置页的 AppShell 与设置导航；面板本身为 `div`（`IntegrationPanels.tsx:220`）。
- 组件树: `IntegrationPanels`（`:511-` 容器，默认 `scm` 面板，`:540`）→ `ScmPanel`（`:218`）→ `PanelIntro`、绑定按钮（`:224-231`）、`NotConnectedBadge`、禁用原因文本（`:233-235`）、仓库列表（`:238-255`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 渲染 | 静态仓库列表 3 项（`SCM_REPOS`，`:103-107`） | 🟡 部分实现 数据为本地预览 |
| 加载 | — | 无 | ⬜ 未实现 |
| 空 | — | 无 | ⬜ 未实现 列表恒为 3 项 |
| 错误 | — | 无 | ⬜ 未实现 |
| 未授权 | — | 无 | ⬜ 未实现 |
| 未接入 | 后端未接通 | 绑定按钮禁用，文案“Git provider OAuth 后端未接入 — 接入后启用绑定”（`:233-235`） | ✅ 已实现 |
| 禁用 | 绑定按钮 | `disabled`（`:226`） | ✅ 已实现 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 绑定 Git Provider | 后端 OAuth 可用 | 发起绑定 | 无 | ⬜ 未实现 按钮恒禁用 |
| 点击仓库行 | — | 无动作 | 无 | ⬜ 未实现 |

数据: 静态常量 `SCM_REPOS`（`IntegrationPanels.tsx:103-107`），字段 `id`、`name`、`provider`、`branch`、`updatedAt`。面板文案写明“当前仓库列表为本地预览数据”（`:221`）。

与文档设计的差距:

- 列表未接入后端 Repository 数据（FR-32-27，spec §2 Repository 实体）。
- 绑定流程缺失（FR-32-01、FR-32-14）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| SCM 领域（实体、端口、内存 service、不变量、事件） | `crates/domain-scm/src/lib.rs` | 🟡 部分实现 | `lib.rs:291-308`、`:1274-1334`、`:1791-1966`、`:1102-1106` |
| SCM 多厂商身份 | `crates/domain-scm/src/multi_provider_identity.rs` | 🟡 部分实现 | `:89-122`、`:471-546` |
| SCM REST 共享 state 与身份 | `crates/star-api-rest/src/routes/scm_state.rs` | ✅ 已实现 | `:50-55`、`:94-105` |
| merge-requests 路由 | `crates/star-api-rest/src/routes/merge_requests.rs` | ✅ 已实现 | `:104-155`、`:185-223`、`:232-268`、`:271-276` |
| reviews 路由 | `crates/star-api-rest/src/routes/reviews.rs` | ✅ 已实现 | `:93-130`、`:152-173`、`:222-226` |
| pipelines 路由 | `crates/star-api-rest/src/routes/pipelines.rs` | ✅ 已实现 | `:62-103`、`:106-110` |
| SCM 路由挂载 | `crates/star-api-rest/src/lib.rs`、`crates/star-api-rest/src/main.rs` | ✅ 已实现 | `lib.rs:185-197`、`main.rs:147-166` |
| 生产挂载的 legacy SCM 镜像路由（无鉴权 `*_compat`） | `crates/star-api-rest/src/lib.rs` | 🟡 部分实现 | `lib.rs:182`、`lib.rs:260-266`、`main.rs:164` |
| Git 冲突 REST | `crates/star-api-rest/src/routes/integrations.rs` | 🟡 部分实现 | `:98-125`，`lib.rs:220` |
| IDE git 只读视图 | `crates/star-api-rest/src/routes/ide.rs` | 🟡 部分实现 | `:749-777`、`:779-817`、`:820-` |
| MCP SCM 工具 | `crates/star-mcp/src/tools/{create_merge_request,request_review,get_pipeline_status}.rs` | 🟡 部分实现 | `transport.rs:202`、`:215`、`:236` |
| MCP scm 资源（mock） | `crates/star-mcp/src/handlers/scm.rs` | 🟡 部分实现 | `:28-37` |
| 本地 Git provider 抽象与实现 | `crates/git-adapter/src/provider.rs`、`cli_provider.rs`、`libgit2_provider.rs` | 🟡 部分实现 | `provider.rs:171-268`；`cli_provider.rs:267-287` |
| Git 冲突引擎与远端同步 | `crates/star-git-core/src/repo/conflict.rs`、`remote_sync.rs` | 🟡 部分实现 | `lib.rs:16-26`；`remote_sync.rs:107`（feature `sync` 未启用） |
| VCS 缓存层 | `crates/star-vcs/src/cache.rs`、`lib.rs` | 🟡 部分实现 | `cache.rs:68`、`:284` |
| Repository 持久化迁移与适配器 | `db/migrations/2026-10-23-scm-repository-master.sql`、`crates/star-pg-adapter/src/repository/scm_repository_master.rs` | 🟡 部分实现 | 迁移 `:31-40`；适配器 `:161-205` |
| Webhook 签名校验 | `crates/star-webhook/src/signature_verify.rs` | 🟡 部分实现 | `:5-7`（无消费方） |
| 前端 /scm 页面 | `frontend/src/app/scm/page.tsx` | 🟡 部分实现 | 见 4.7.1 |
| 前端设置代码托管面板 | `frontend/src/components/settings/IntegrationPanels.tsx` | 🟡 部分实现 | `:218-258` |
| 前端 Git 绑定存储 | `frontend/src/lib/group/gitBindingStore.ts` | 🟡 部分实现 | `:82-94`、`:112-140` |
| 前端 SCM 类型 | `frontend/src/types/ids.ts` | 🟡 部分实现 | `:624-653`、`:1120-1132` |
| GitHub / GitLab 适配器 | — | ⬜ 未实现 | `ScmPort` 无 impl（`lib.rs:1324-1334`） |
| Webhook 入站路由 | — | ⬜ 未实现 | 无路由 |
| `/api/v1/repos` 系列 | — | ⬜ 未实现 | grep 无命中 |
| Outbox | — | ⬜ 未实现 | `crates/domain-scm` 内无 outbox（grep 无命中） |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| `/scm` 被 `redirects` 覆盖，页面不可达（`frontend/src/lib/redirects.ts:65-69`、`next.config.js:39-44`） | 导航入口指向重定向，用户无法看到 SCM 页面（FR-32-26） | 从 `redirects.ts` 与 `redirects.shim.cjs` 中删除 `/scm` 规则，或将 SCM 页面改为挂载 `/projects` 的 tab；同步更新 `frontend/e2e/redirects.spec.ts`。 |
| 前端无 SCM 数据拉取，store 无写入路径（`frontend/src/lib/store.ts:418-419`，`:479-481`） | 页面永远为空；CI 与 Review 列无数据（FR-32-26） | 新增 SCM API 客户端，拉取 `GET /api/v1/merge-requests`、`GET /api/v1/reviews`、`GET /api/v1/pipelines/{id}`（经 JWT），在 store 中按后端 DTO 填充。 |
| 前后端 PR 合同不一致：后端 JSON 字段为 `state`、`mergeable`、`external_id`、`author_user_id`（`merge_requests.rs:157-173`），前端为 `status`、`number`、`author_id`、`review_state`、`ci_state`（`ids.ts:639-653`）；状态值大小写与集合不同（后端 8 态大写，前端 7 态小写含 `ci_failed`、`review_required`，`ids.ts:624-626`） | 即使接通也无法正确渲染 | 以后端 DTO 为准生成前端类型（OpenAPI 或 ts 类型生成），统一状态枚举为 8 态，前端 `PR_SM` 与 `PullRequestStatus` 对齐。 |
| `pipeline_ids` 无写入（`lib.rs:902`，`:1485-1502`） | PR 不知道自己的 Pipeline；CI 状态无法从 PR 推导（FR-32-08） | 在 pipeline 注册或事件接收时，经 `pull_request_id` 反向追加 `PullRequest.pipeline_ids`，并在领域层保证一致性。 |
| `register_repository`、`update_sync_state` 无 REST 入口（FR-32-01、FR-32-02） | Repository 无法通过 API 注册与同步 | 新增 `/api/v1/repos` 路由（ADR-0028 §2.4 列表），经 `ScmCommandPort` 调用；路由需 JWT 与 project 成员资格校验。 |
| 无 GitHub/GitLab ACL 适配器（`ScmPort` 无 impl，`lib.rs:1324-1334`） | 无法与真实厂商同步；MVP 目标不可达（FR-32-13） | 在 `crates/infrastructure` 或独立 adapter crate 实现 `ScmPort`，使用 Credential Broker 取凭证；先实现 GitHub REST 读取。 |
| Webhook 入站无路由，签名校验器无消费方（`signature_verify.rs`，`lib.rs:43`） | 厂商事件无法进入系统（FR-32-10、FR-32-11） | 新增 `POST /api/v1/webhooks/{provider}` 路由：先经 `SignatureVerifier` 验签，再调用 `record_webhook_event`，最后写 audit。 |
| Webhook 处理不写 audit，无 outbox（`lib.rs:1881-1926`） | 违反 INV-SCM-08；事件可能丢失（FR-32-12） | 接入 `domain-audit` 写入，事件经 transactional outbox 发布，而非进程内 `mpsc`。 |
| `sync_main` 返回零值且不解析冲突（`cli_provider.rs:267-287`） | Worktree 同步结果不可信（FR-32-16） | 解析 `git rebase` 输出与退出码，统计提交数，返回真实 `SyncResult.conflicts`；分支名取 Repository 的 `default_branch`。 |
| `sync_ref` 无生产调用方且 feature 未启用（`remote_sync.rs:107`，`crates/star-git-core/Cargo.toml:14-16`） | 远端同步能力不可用（FR-32-15） | 在 `star-api-rest` 启用 `star-git-core` 的 `sync` feature，并由 Repository 同步流程调用 `sync_ref`。 |
| `/api/v1/git/conflicts` 与 `/api/v1/ide/scm/*` 无鉴权，接受任意路径（`integrations.rs:100-111`，`ide.rs:749-763`） | 信息泄露；任意目录读取 git 元数据 | 移入 `build_scm_router` 或 group 路由并要求 JWT；路径限制在 Project 的 Worktree 根目录白名单内。 |
| IDE 直接调用 `git`，绕过 `domain-scm`（`ide.rs:766-777`） | 违反页头声明的 ACL 边界（`frontend/src/app/scm/page.tsx:25`） | 将只读 git 读取移入 `git-adapter`，由应用层统一鉴权。 |
| MCP 工具使用独立 service 实例（`create_merge_request.rs:30-32`；生产为 `main.rs:149-150`） | 经 MCP 创建的 MR 对 REST 不可见 | 注入同一个 `InMemoryScmService`（或持久化实现），移除工具内的 `OnceLock`。 |
| Repository 持久化未接入（`scm_repository_master.rs:161-205` 无消费方） | 重启后数据丢失；`scm.repository_master` 的 RLS 已在迁移中定义（`db/migrations/2026-10-23-scm-repository-master.sql:51-58`），但运行时未经该表读写，无集成验证 | 将 `ScmApiState` 切换为 PG 适配器实现；为 `scm.repository` 与设计表补迁移与 RLS 策略；以集成测试覆盖 `app.tenant_id` 隔离。 |
| 生产链路挂载未鉴权的 SCM `*_compat` 路由，与带 JWT 的生产路由路径重叠（`lib.rs:182`、`lib.rs:260-266`、`lib.rs:194-196`、`main.rs:164-166`） | 未登录请求可触达 `/api/v1/merge-requests`、`/api/v1/reviews`、`/api/v1/pipelines/{id}` 的 compat 处理器；合并后哪一条生效未经运行验证（❓ 未核实） | 从 `build_legacy_mirror_routes` 删除 SCM 三条 `*_compat` 路由，仅保留 `build_scm_router` 的 JWT 版本；并以 HTTP 测试断言无 Bearer 时 401。 |
| `main.rs` 以 `InMemoryScmService::new_for_test()` 构造生产 SCM service（`main.rs:149-150`） | 生产 SCM 数据仅在进程内，重启丢失；名称含 `test` 的构造器用于生产 | 改为持久化实现或生产构造器，与 6 节“Repository 持久化未接入”一并闭合。 |
| 权限字符串未实现（FR-32-25） | 无法按权限细化授权，`pr:merge` 为 Protected 无检查 | 在 `domain-permission` 注册 `scm:*`、`pr:*`，并在 SCM 写路径调用授权检查。 |
| Git 绑定只存于浏览器 `localStorage`（`gitBindingStore.ts:112-140`） | 绑定不跨设备、不跨用户，且不受 tenant 隔离 | 新增后端 Git binding 资源，以 Repository 为聚合根持久化。 |
| 设置页 SCM 面板为静态数据，绑定禁用（`IntegrationPanels.tsx:103-107`、`:224-231`） | 用户无法看到真实仓库（FR-32-27） | 面板改为读取 Repository 列表 API，OAuth 接入后启用绑定按钮。 |
| `star-vcs` 缓存无消费方（`crates/star-vcs` 仅自引用） | 限速缓解未生效（FR-32-23） | 将 `ProviderCache` 包装到 ACL 适配器读取路径（依赖 FR-32-13）。 |
| `PullRequest.linked_work_item_id`、`Branch`、`Commit` 无写入路径（`lib.rs:802`、`:834`、`:904`） | 无法做 Commit Link 与 WorkItem 关联（spec §2、§7） | 与 domain-development / domain-work-item 协商 Commit Link 事件，待 F-work-item 功能文档定稿后实现。 |
| 源文档与代码状态不一致（见 8 节，`domain-vcs-spec.md` 称 star-vcs 为占位） | 设计审阅时依据错误状态 | 以本文件为现状基线，回写源文档 §5（domain-vcs-spec）与 §7（domain-scm-spec 的 7/8 态表述）。 |

## 7. 验收与测试

### 7.1 现有测试

| 测试 | 位置 | 覆盖内容 |
|---|---|---|
| 领域单元测试 | `crates/domain-scm/src/lib.rs`（`:695-777`、`:2039-2221`） | 仓库元数据校验（URL 凭证拒绝、SSH、空白）、`field_count_audit`、注册成功、INV-SCM-05 凭证、跨 tenant 注册拒绝、developer 不可注册、webhook 幂等、PR 状态机、`update_sync_state` |
| 领域集成测试 | `crates/domain-scm/tests/integration_test.rs`（9 个函数） | 按注释覆盖 Webhook 幂等（IT-V3-1，`:388-413`）与事件 subject 等 |
| 多厂商身份测试 | `crates/domain-scm/tests/multi_provider_identity_test.rs`（7 个函数） | 身份链接、MVP provider 限制、重复链接 |
| REST 生产路由集成测试 | `crates/star-api-rest/tests/scm_endpoints.rs`（8 个测试函数，`:59-` 起） | 无 Bearer 401、无设备上下文 401、已吊销设备 401、跨 handler 共享 service（create_mr → review → decide → transition → pipeline）、project 可见性、裁决仅 reviewer、pipeline 不存在与跨 tenant、MR 参数校验 |
| 持久化测试 | `crates/star-pg-adapter/tests/scm_repository_master_postgres.rs` | Repository 主数据持久化（需 PG，❓ 未核实 是否在 CI 运行） |
| Git provider 测试 | `crates/git-adapter` 测试、`crates/worktree-service/tests/start_from_picker_integration.rs` | GitProvider 行为（worktree 相关） |
| 冲突引擎测试 | `crates/star-git-core/src/remote_sync.rs:270-` 起（同步测试，feature `sync` 下）、`crates/star-git-core/src/repo/conflict.rs` | 同步与冲突解析 |
| 前端设置面板测试 | `frontend/src/components/settings/IntegrationPanels.test.tsx:66-80` | 面板渲染、静态仓库列表、绑定按钮禁用与原因文本 |
| 前端 /scm 页面测试 | 无（`frontend/src/app/scm/` 仅有 `page.tsx`） | — |
| 前端 redirect 测试 | `frontend/e2e/redirects.spec.ts`（既有，引用 `redirects.ts`） | 重定向规则结构；文件内无 `scm` 字符串，未断言 `/scm` 条目 |

### 7.2 已验证

- 领域层的 tenant 隔离、project 成员资格过滤、Review 裁决权限、PR 状态机迁移与 webhook 幂等，有单元或集成测试覆盖（见 7.1）。
- 生产 REST 的 JWT 鉴权与共享 service 语义有 HTTP 层测试覆盖（`scm_endpoints.rs`）。
- 设置面板的禁用态与静态渲染有前端测试覆盖。

### 7.3 未验证

- 厂商（GitHub、GitLab）真实 API 行为：无适配器，无测试。
- Webhook 入站 HTTP 路径：无路由，无测试。
- Webhook 写 audit 与 outbox：无实现，无测试。
- PR↔Pipeline 关联：无写入路径，无测试；FR-32-08 的验收不可执行。
- Git 远端同步（`sync_ref`）：仅模块内测试，feature 未启用，无生产路径。
- `sync_main` 的结果语义：无断言，返回零值未被测试捕获。
- 前端 `/scm` 页面：无测试，且路由不可达。
- 权限字符串 `scm:*`、`pr:*`：未实现，无测试。
- 本地 Git 读接口的鉴权与路径限制：未实现，无安全测试。
- Repository 持久化的 RLS：迁移中已定义策略（`db/migrations/2026-10-23-scm-repository-master.sql:51-58`），无运行时测试覆盖（`scm_repository_master_postgres.rs` 是否验证 RLS 为 ❓ 未核实）。
- 生产链路上 `*_compat` 与 JWT 路由的路径重叠及合并结果：无启动或 HTTP 测试覆盖（❓ 未核实）。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-scm-spec.md`（Draft v0.1） | 实体（Repository、Branch、Commit、PullRequest、Review、Pipeline、WebhookEvent）、INV-SCM-01~08、端口签名、域事件、表与索引、Permission 字符串、错误码、AC | 端口签名（§4）与代码不一致：代码 `ScmPort` 3 方法（`lib.rs:1324-1334`），`ScmCommandPort` 4 方法（`lib.rs:1274-1297`），无 `create_pull_request`、`add_comment`、`request_review`、`register_webhook` 等端口方法（`request_review` 为 `InMemoryScmService` 的 helper，`lib.rs:1539`）；§2 与 §7 对 PR 状态数量表述不一（“7 状态”与列出的 8 态）；§5 事件经 outbox 发布，代码为进程内 mpsc；§6 RLS 与索引未见迁移 | 以代码为现状（FR 状态与 4.3 按代码记录）；设计意图（8 态、INV、事件 subject 名称、表结构）保留为目标状态，标 ⬜ 未实现 或 🟡 部分实现。spec 的 7/8 态表述以 8 态为准。 |
| `docs/specs/domain-vcs-spec.md`（Draft v0.1） | star-vcs 作为 R-007 cache 层落点；INV-VCS-01~04；TTL 30s、workspace 切换清空、429 降级 | spec §5 称 `cache::VcsCache` 与 `InMemoryCache` 为“Phase D 待填实”占位；代码 `crates/star-vcs/src/cache.rs:68`、`:284` 与 `lib.rs:1-26` 已有 trait、内存实现与 `ProviderCache`；代码无消费方 | 以代码为现状（FR-32-23 标 🟡 部分实现）；spec 的占位状态视为过期，由 6 节回写建议覆盖。 |
| `docs/architecture/2026-08-26-upgrade/adr/0023-version-control-provider.md`（Accepted v0.2） | VersionControlProvider 抽象；GitHub、GitLab、Gitea、GitGit 并列；Agent 不感知 Provider 类型；`star` CLI/MCP 为统一入口 | ADR §2.1 指定的 trait 位置（star-vcs 的 provider 模块）在 637ed19d 不存在，本地实现位于 `crates/git-adapter/src/provider.rs:171`（`GitProvider`，本地 git 操作）；ADR 的 `create_pr`、`list_repos` 等远端方法在代码中不存在（无 `provider.rs` in `star-vcs`，grep 无命中）；§5.5 “实施状态”仅为决策记录，无对应 commit 证明 | 决策原则（provider 抽象、Agent 不感知厂商）作为设计意图保留；远端 provider trait 标 ⬜ 未实现；本地 `GitProvider` 作为已存在的本地 git 抽象记录（FR-32-19）。 |
| `docs/architecture/2026-08-26-upgrade/adr/0028-gitgit-compat.md`（Accepted v0.2） | 标准 Git 100% 兼容、Smart HTTP、SSH、REST 12 MVP 端点（`/api/v1/repos/...`）、5 类守门测试 | `/api/v1/repos` 系列无实现（grep 无命中）；Smart HTTP 与 SSH 服务器在本仓库未见；该 ADR §5.5 所引 commit `48610ff2` 的内容未验证（❓ 未核实）；“GitGit” 为外部项目，本仓库 `star-git-core` 注释标明移植自 GitGit（AGPL-3.0，作者双授权 MIT/Apache，`crates/star-git-core/src/lib.rs:1-6`） | 标准 Git 兼容与 REST 端点标 ⬜ 未实现（FR-32-24）；授权与移植来源以 `star-git-core` 文件头所述为准，❓ 未核实 需确认作者授权文件的留存位置（商业 OSS 依赖规则要求可查证）。 |
| `docs/architecture/2026-08-26-upgrade/arch/05-gitgit-compat-arch.md`、`spec/vcs/01~05*.md` | 兼容性架构与 provider 规格 | 未读取全文，未作为证据引用 | 作为上游参考列出，不作为现状证据；需要时补读。❓ 未核实 |
| `docs/data-design/ipa-detail/tables/scm_*.md` | 表结构设计（7 张表） | 代码无对应 SQL 迁移（除 `scm.repository_master` 与 `scm.repository_master_event`） | 设计意图保留；🟡 部分实现/⬜ 未实现 按表标注（4.2）。 |
| `docs/wiki/pgwiki/20-database/_table/tbl-scm-*.md` | 数据库 wiki | 未作为证据使用（与 data-design 重复） | 不采用；以迁移文件为准。 |
| `frontend/src/app/scm/page.tsx` 与 `frontend/src/types/ids.ts` 的 SCM 类型 | 前端页面与状态类型 | 与后端 DTO 不一致（见 6 节） | 前端类型记录为现状，不作为后端契约来源。 |
| `frontend/src/lib/redirects.ts`、`redirects.shim.cjs`、`frontend/next.config.js` | 重定向规则 | 与 `/scm` 页面文件并存，规则覆盖页面 | 以配置为准，页面不可达（4.7.1）。 |
| `docs/responsibility-matrix/gitgit-ide-boundary.md`、`docs/responsibility-matrix/star-vs-gitgit.md`、`docs/rfcs/rfc-022-scm-adapter-model.md`、`docs/plans/plan-022-scm-adapter-model.md` | SCM 适配器边界与计划 | 未读取，未作为证据使用 | 不采用，超出本功能状态核对范围；❓ 未核实 需后续补读以判定边界是否与 IDE 直接 git 调用冲突（FR-32-18）。 |
| `docs/architecture/2026-08-26-upgrade/adr/0025`、`0026`、`0027`（相邻 ADR） | 反污染、AI 兼容、IDE 网关 | 未读取 | 不采用，超出 F32 核对范围。 |
| 其他 `docs/` 中提及 SCM 的文件（如 `docs/briefs/OPT-WORKER-02-vcs-cache.md`） | 任务简报 | 为执行记录，不是设计源 | 不采用；仅作为 star-vcs 历史参考。 |
