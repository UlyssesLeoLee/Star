# G06 评审、验证与代码托管

> 状态摘要: PR、Review、Pipeline 的 REST 路由已接入 JWT 鉴权并有 HTTP 测试，legacy 未鉴权 SCM 镜像路由已移除，创建 PR 的 project 成员资格校验已生效；厂商 ACL、Webhook 入站、生产持久化、四重门、ReviewRecord 与 Integration 的 REST 和持久化均未实现，`/scm` 与 `/integration` 被重定向屏蔽，`/validation` 与 `/review` 的数据为空或 mock。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

- 代码托管：以 `crates/domain-scm` 作为 GitHub、GitLab 的 ACL 边界，统一仓库、分支、PR、Review、Pipeline 与 Webhook 事件；同时提供本地 Git 能力（worktree、冲突区域解析、同步）。核心不变量为 INV-SCM-01 至 INV-SCM-08（`crates/domain-scm/src/lib.rs:71-80`）。
- 验证与评审：AI 或 Agent 的完成不以自我报告成立，完成条件为 ValidationPassed、AcceptanceCoverage 为 100%、FeedbackResolved、GateApproved 四重门；每个 ValidationResult 携带证据引用，证据不由 Agent 自报；评审以 ReviewRecord 为一等对象，区分 SelfReview、CrossReview、AgentAssistedReview。
- 外部集成：以通用 Integration 聚合描述第三方连接，关系类型为 Link、Mirror、Bidirectional、PlatformOwned（`crates/domain-integration/src/value_object.rs:87-95`）；GemArc 与 MAGOS 经 Next.js 代理访问，代理只放行白名单能力；未接入的能力以“未接入”或“离线”呈现，不以示例数据冒充。

### 1.2 范围内 / 范围外

| 类别 | 内容 |
|---|---|
| 范围内 | `crates/domain-scm`（实体、端口、不变量、内存服务、事件）；`crates/domain-integration`（聚合、端口、内存服务、不变量）；`crates/domain-validation`（实体、端口、不变量、内存服务、事件）；`crates/star-api-rest` 的 SCM、Git 冲突、IDE git 只读、验证与提交路由；`crates/star-mcp` 的 SCM、验证工具与资源；`crates/star-git-core`、`crates/git-adapter`、`crates/star-vcs`、`crates/star-webhook`、`crates/star-sa`；前端 `/scm`、`/integration`、`/validation`、`/review` 页面，设置页代码托管面板，GemArc 与 MAGOS 代理及面板 |
| 范围外 | Build、Test 的实际执行（Local Runtime 或 CI）；WorkItem 与 Worktree 状态机（domain-work-item、domain-worktree，见 F01、F03）；Feedback 状态机（domain-feedback）；`/prototype` 页面与 GemArc 流水线交互（F14）；`/settings` 壳层与 `?tab=` 解析（F17）；`/worktree` 页面（F01）；出站 Webhook 订阅（`crates/star-api-rest/src/routes/webhooks.rs`，集成的 Developer API 功能域）；Credential Broker 实现（凭证功能域）；缺陷域 `defect_outbox`（`crates/star-api-rest/src/defect_outbox/`） |

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| project_admin | 为 Project 注册 Connected Repository，配置 provider 与凭证引用。 |
| developer | 基于 Worktree 分支创建 PR（MR），请求 reviewer，推进 PR 状态，查看 Pipeline 状态。 |
| reviewer | 对分配给自己的 Review 提交裁决（Approved、ChangesRequested、Commented）。 |
| viewer | 只读查看 Repository 与 PR 列表（按 project 成员资格可见）。 |
| tenant_admin、项目成员 | 对失败的 ValidationResult 执行人工 Override，并留下理由与审批人。 |
| CI、Local Runtime 服务身份（service_internal） | 提交 ValidationResult 与状态变更，附日志引用。 |
| AgentSession、MCP 客户端 | 产出完成声明（is_ai_complete_claim），通过 `create_merge_request`、`request_review`、`get_pipeline_status`、`submit` 工具调用 SCM 与验证能力，不得自我放行。 |
| 本地开发者（IDE） | 只读查看当前仓库的提交日志与工作区状态。 |
| 集成管理员、项目成员 | 查看 MAGOS 车道登记、Plan 审批预览，查看代码托管与集成清单。 |

## 3. 需求

优先级：P0 为 MVP 必需，P1 为 MVP 应有，P2 为后续候选。状态：✅ 已实现（生产入口可达并被使用）；🟡 部分实现（代码存在但缺少生产入口，或功能有缺项）；⬜ 未实现（设计或要求存在，无代码）；🗑 已退役（有移除提交）；❓ 未核实（列出确认方式）。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-06-01 | 【SCM】注册 Connected Repository：限定 GitHub、GitLab（MVP）与 Connected 所有权，校验角色与 project 成员资格，(tenant, provider, external_id) 唯一，发出 RepositoryRegistered；同步状态更新（sync_status、sync_token、last_synced_at）版本递增 | P0 | 🟡 | 枚举 `crates/domain-scm/src/lib.rs:181-192`、`:213-220`；不变量 `crates/domain-scm/src/lib.rs:1080-1103`；注册 `crates/domain-scm/src/lib.rs:1800-1864`（角色 `:1805-1807`，project `:1810-1812`）；同步 `crates/domain-scm/src/lib.rs:1866-1888`；无 REST、MCP、前端入口（仓库内无 `/repos` 路由） |
| FR-06-02 | 【SCM】按 project 成员资格列出 Repository，MR 列表据此过滤 | P0 | 🟡 | `crates/domain-scm/src/lib.rs:1680-1692`；MR 列表过滤 `crates/star-api-rest/src/routes/merge_requests.rs:174-196`；无 Repository 列表 REST |
| FR-06-03 | 【SCM】REST 仓库命名空间 `/api/v1/repos`（ADR-0028 §2.4 的列表、详情、commits、branches、tags、tree、blob、blame、diff、worktrees） | P1 | ⬜ | `crates/star-api-rest` 无 `/repos` 路由（grep 无命中）；worktree 路由为 `/api/v1/worktrees`（`crates/star-api-rest/src/lib.rs:288`） |
| FR-06-04 | 【SCM】Repository 凭证为 Credential Broker 引用，不存明文（INV-SCM-05） | P0 | 🟡 | 字段 `crates/domain-scm/src/lib.rs:545`；检查只验证 credential_id 存在（`crates/domain-scm/src/lib.rs:1080-1091`）；❓ 写路径是否经 star-credential 解析，确认方式：检索 domain-scm 与 star-credential 的调用关系 |
| FR-06-05 | 【SCM】Repository 主数据持久化（SCD Type 2、append-only 事件、RLS 与 FORCE RLS） | P1 | 🟡 | 迁移 `db/migrations/2026-10-23-scm-repository-master.sql:31-40`、`:51-69`；PG 适配器 `crates/star-pg-adapter/src/repository/scm_repository_master.rs:161-205`；运行时无消费方 |
| FR-06-06 | 【SCM】SCM 聚合运行时持久化（scm.repository、pull_request、review、pipeline、webhook_event、branch、commit） | P0 | ⬜ | 本功能迁移含 repository_master 与 repository_master_event 两表（`db/migrations/2026-10-23-scm-repository-master.sql:31`、`:36`）；`scm.cloud_branch` 与 `scm.cloud_branch_revision` 属工程 Run 目录迁移（`db/migrations/2026-10-01-engineering-run-directory.sql:72`、`:84`），不属于本功能的 SCM 聚合表；生产 SCM service 为进程内内存实现 `crates/star-api-rest/src/main.rs:149-150` |
| FR-06-07 | 【SCM】PR（MR）创建：初始态为 Draft，绑定 repository，校验 tenant 与 project 成员资格（INV-SCM-04） | P0 | ✅ | 领域 `crates/domain-scm/src/lib.rs:1429-1477`（project 校验 `:1444-1448`，提交 73fedd25）；REST `merge_requests.rs:88-93`（AuthenticatedUser `:90`）；挂载 `crates/star-api-rest/src/lib.rs:200-206`；HTTP 测试 `crates/star-api-rest/tests/production_router.rs:369-393`（outsider 403，`POLICY_DENIED`） |
| FR-06-08 | 【SCM】PR 列表读取按可见仓库过滤，支持 repository_id 过滤（INV-SCM-04） | P0 | ✅ | `merge_requests.rs:161-199`（可见性 `:174-196`）；测试 `crates/star-api-rest/tests/scm_endpoints.rs:516-517` |
| FR-06-09 | 【SCM】无鉴权 SCM 镜像路由（merge-requests、reviews、pipelines 的 *_compat 处理器）不再服务 | P0 | 🗑 | 移除提交 `5144f84c`（`merge_requests.rs`、`reviews.rs`、`pipelines.rs` 与 `build_router` 中的 SCM 路径）；`crates/star-api-rest/tests/production_router.rs:289-321` 断言未带 Bearer 时返回 401 |
| FR-06-10 | 【SCM】PR 状态机 8 态与迁移校验（INV-SCM-07） | P0 | ✅ | 状态 `crates/domain-scm/src/lib.rs:294-311`；wire 字符串大写 `crates/domain-scm/src/lib.rs:315-326`；迁移 `crates/domain-scm/src/lib.rs:927-949`；服务 `crates/domain-scm/src/lib.rs:1936-1974`；REST `merge_requests.rs:208-244` |
| FR-06-11 | 【SCM】请求 reviewer 生成 Pending Review，追加到 PullRequest.review_ids；reviewers 为空时默认为调用者 | P0 | ✅ | 领域 `crates/domain-scm/src/lib.rs:1547-1604`（默认 reviewer `:1563-1567`，追加 `:1592`）；REST `crates/star-api-rest/src/routes/reviews.rs:78-86` |
| FR-06-12 | 【SCM】Review 裁决仅 reviewer 本人，仅 Pending 可裁决，不可重复提交 | P0 | ✅ | 领域 `crates/domain-scm/src/lib.rs:1700-1737`（reviewer `:1721-1725`，状态 `:1726-1731`）；REST `reviews.rs:160-198`；测试 `scm_endpoints.rs:588-589` |
| FR-06-13 | 【SCM】按 MR 列出 Review，要求 project 成员资格（INV-SCM-04） | P1 | ✅ | 领域 `crates/domain-scm/src/lib.rs:1640-1672`（project 校验 `:1654-1662`）；REST `reviews.rs:129-158`；测试 `scm_endpoints.rs:554-577`（outsider 403） |
| FR-06-14 | 【SCM】Pipeline 状态查询（按 external_id，跨 tenant 拒绝，未找到返回错误） | P0 | ✅ | REST `crates/star-api-rest/src/routes/pipelines.rs:46-53`、`:55-80`、`:83-87`；领域 `crates/domain-scm/src/lib.rs:1517`；测试 `scm_endpoints.rs:688-689` |
| FR-06-15 | 【SCM】PullRequest.pipeline_ids 在 Pipeline 注册或触发时维护 | P0 | ⬜ | 字段 `crates/domain-scm/src/lib.rs:905`；`create_mr` 初始化为空 `crates/domain-scm/src/lib.rs:1467`；`register_pipeline` 只写 pipelines 与索引 `crates/domain-scm/src/lib.rs:1493-1510`，不更新 PR |
| FR-06-16 | 【SCM】Pipeline 外部写入入口（CI 事件或注册） | P1 | ⬜ | 无路由；`register_pipeline` 为领域 helper（`crates/domain-scm/src/lib.rs:1493-1510`），MCP 工具使用独立 service（`crates/star-mcp/src/tools/get_pipeline_status.rs:31`） |
| FR-06-17 | 【SCM】Webhook 事件按 external_event_id 幂等落库（INV-SCM-03） | P0 | 🟡 | 领域 `crates/domain-scm/src/lib.rs:1889-1934`（去重 `:1893-1899`）；无 HTTP 入站 |
| FR-06-18 | 【SCM】Webhook 入站 HTTP 路由（GitHub、GitLab），事件翻译为 Star 事件 | P0 | ⬜ | 仓库内无 `/webhooks/scm` 路由（grep 无命中）；`routes/webhooks.rs` 为出站端点，不在本功能范围 |
| FR-06-19 | 【SCM】Webhook 入站签名校验（GitHub `X-Hub-Signature-256`、GitLab `X-Gitlab-Token`） | P0 | 🟡 | 校验器 `crates/star-webhook/src/signature_verify.rs:40`（verify_github）、`:60`（verify_gitlab）；re-export `crates/star-webhook/src/lib.rs:43`；仓库内无调用方 |
| FR-06-20 | 【SCM】入站 Webhook 100% 写 Audit（INV-SCM-08）并经 transactional outbox 发布 | P0 | ⬜ | `crates/domain-scm/src/lib.rs:1889-1934` 无审计或 outbox 调用；`crates/domain-scm/src` 无 audit、outbox 引用；`defect_outbox` 仅缺陷域使用 |
| FR-06-21 | 【SCM】ScmPort 厂商 ACL：GitHub、GitLab 仓库元数据、分支、PR 列表 | P0 | ⬜ | trait `crates/domain-scm/src/lib.rs:1326-1337`；`impl ScmPort for` 无命中 |
| FR-06-22 | 【SCM】GitHub 远端 API 客户端（仓库、分支、提交、PR）与 GitHub App 鉴权（Installation Token 刷新） | P0 | ⬜ | `crates/star-sa/src/provider_github.rs:26-27`（list_repos 返回空）、`:29-33`（get_repo NotImplemented）；`:14-16` 仅读取 `GITHUB_TOKEN`；`crates/star-sa/Cargo.toml` 无 HTTP 客户端依赖 |
| FR-06-23 | 【SCM】SCM 适配器注册输入不以明文 token 形态进入命令 | P0 | 🟡 | `crates/infrastructure/src/lib.rs:247-254`（token 字段 `:253`）、`:264-266`（非空校验）；`crates/infrastructure/src/registry.rs:246-253`（只登记描述符）；无 REST 调用方 |
| FR-06-24 | 【Git】远端同步：fetch 远端 ref，仅快进时 push，报告 fast-forward 结果 | P1 | 🟡 | 实现 `crates/star-git-core/src/remote_sync.rs:107`（`sync_ref`）、结果枚举 `:26-47`（NotFastForward `:38`）；feature 门控 `crates/star-git-core/src/lib.rs:17-18`、`crates/star-git-core/Cargo.toml:16`；仓库内无启用该 feature 的 crate |
| FR-06-25 | 【Git】Worktree 与远端分支同步：fetch 并 rebase 到默认分支，返回同步结果与冲突 | P1 | 🟡 | `crates/git-adapter/src/cli_provider.rs:267-287`；分支写死 `origin/main`（`:276`）；返回 `fetched_commits`、`rebased_commits` 为 0、冲突为空（`:278-282`）；trait `crates/git-adapter/src/provider.rs:225` |
| FR-06-26 | 【Git】本地冲突区域解析（三方 merge 的 REGION 冲突区域解析引擎）与 REST `GET /api/v1/git/conflicts` | P1 | 🟡 | 引擎 `crates/star-git-core/src/repo/conflict.rs`；路由 `crates/star-api-rest/src/lib.rs:282`；handler `crates/star-api-rest/src/routes/integrations.rs:100-125`（无鉴权参数 `:100-102`；`repo` 任意路径 `:105`） |
| FR-06-27 | 【Git】IDE 只读 git log 与 status：`GET /api/v1/ide/scm/log`、`GET /api/v1/ide/scm/status` | P1 | 🟡 | 路由 `crates/star-api-rest/src/routes/ide.rs:157-158`；handler `ide.rs:783`（scm_log）、`:819-820`（scm_status）；子进程 `ide.rs:766-777`；仓库根 `ide.rs:750-763`；无鉴权参数；绕过 domain-scm |
| FR-06-28 | 【Git】本地 git worktree 与 GitProvider 抽象（14 个方法） | P1 | 🟡 | trait `crates/git-adapter/src/provider.rs:171-268`；实现 `cli_provider.rs:99`、`crates/git-adapter/src/libgit2_provider.rs:41`；消费 `crates/star-cli/src/commands/worktree.rs:29-30`；`RunWorktreeLifecycleProvider` 无实现（`crates/star-api-rest/src/group_api/worktree_lifecycle.rs:337`） |
| FR-06-29 | 【SCM】多厂商身份映射（ProviderIdentity，MVP 仅 GitHub）与 VCS provider 缓存（TTL 30 秒、workspace 切换清空、429 降级） | P2 | 🟡 | 身份 `crates/domain-scm/src/multi_provider_identity.rs:100-102`、`:136`、`:471-546`，无 REST；缓存 `crates/star-vcs/src/cache.rs:68`、`:127`、`:284`、`:293`；`star-vcs` 无其他 crate 依赖 |
| FR-06-30 | 【SCM】MCP SCM 工具：create_merge_request、request_review、get_pipeline_status | P1 | 🟡 | 定义 `crates/star-mcp/src/transport.rs:202`、`:215`、`:236`；分发 `transport.rs:365-368`；各自 `OnceLock` service（`crates/star-mcp/src/tools/create_merge_request.rs:31`、`request_review.rs:33`、`get_pipeline_status.rs:31`），与生产 REST 共享的 service（`main.rs:149-150`）不是同一实例 |
| FR-06-31 | 【SCM】权限字符串（scm:read、scm:create、scm:sync、scm:push、pr:read、pr:create、pr:merge） | P0 | ⬜ | crates 与 frontend/src 内无上述字符串（仅见于 `docs/specs/domain-scm-spec.md:170-172`）；写路径以 project_admin 角色判定（`crates/domain-scm/src/lib.rs:1805-1811`）；`pr:merge` 仅出现在 `crates/domain-automation/src/lib.rs:224`（Protected 列表）与 `:1301`（规则目标） |
| FR-06-32 | 【SCM】Repository 绑定到 worktree 与本地目录（provider、base_url、local_path、full_name） | P1 | 🟡 | 存储 `frontend/src/lib/group/gitBindingStore.ts:55`、`:112`（键 `star-git-bindings:v1`）、`:120`、`:136`；面板 `frontend/src/app/worktree/GitBindingPanel.tsx:37`、`:58-68`；无后端持久化 |
| FR-06-33 | 【前端】`/scm` 页面：PR 列表、PR 详情与状态迁移、仓库列表，Pipeline（CI）与 Review 状态列 | P1 | 🟡 | 页面 `frontend/src/app/scm/page.tsx:12-18`、`:38-62`、`:64-88`、`:91-113`；状态迁移只改本地 store `frontend/src/lib/store.ts:526-529`；CI 与 Review 列仅有类型定义（`frontend/src/types/ids.ts:661-662`），无写入路径 |
| FR-06-34 | 【前端】`/scm` 与 `/integration` 可达并展示真实数据 | P1 | ⬜ | 重定向 `frontend/src/lib/redirects.ts:65-69`、`:140-144`；`frontend/src/lib/redirects.shim.cjs:36`、`:65`；`frontend/next.config.js:39-44`；导航仍指向 `frontend/src/lib/nav/registry.ts:415-423`、`:425-431` |
| FR-06-35 | 【前端】SCM 数据经 JWT REST 拉取并写入 store（merge-requests、reviews、pipelines、repositories） | P1 | ⬜ | `frontend/src` 内无 `/api/v1/merge-requests`、`/api/v1/reviews`、`/api/v1/pipelines` 调用（grep 无命中）；`frontend/src/lib/store.ts:419-426` 初始为空数组 |
| FR-06-36 | 【前端】设置页代码托管面板：仓库列表与 Git provider 绑定入口 | P1 | 🟡 | `frontend/src/components/settings/IntegrationPanels.tsx:103-107`（预览常量）、`:218-258`；绑定按钮禁用 `:224-231`；挂载 `frontend/src/app/(app)/settings/page.tsx:238-240` |
| FR-06-37 | 【前端】设置深链 `?tab=integrations` 落到集成面板 | P1 | ⬜ | `frontend/src/app/(app)/settings/page.tsx:142-162`（映射中无 integrations 键）；未命中回落 `:173`（mcp）；重定向目标 `frontend/src/lib/redirects.ts:142` 指向该键 |
| FR-06-38 | 【前端】`/integration` 页面：集成清单（ID、Kind、名称、状态、掩码配置、最近同步、24 小时错误数） | P2 | 🟡 | `frontend/src/app/integration/page.tsx:16-61`（字段 `:40-51`）；store `frontend/src/lib/store.ts:167`、`:426`（空）；路由被重定向屏蔽 |
| FR-06-39 | 【Integration】通用 Integration 聚合与 4 类关系（Link、Mirror、Bidirectional、PlatformOwned） | P0 | 🟡 | `crates/domain-integration/src/value_object.rs:87-95`；`crates/domain-integration/src/entity.rs:33-95`；仅内存服务 `crates/domain-integration/src/service.rs:39` 起 |
| FR-06-40 | 【Integration】注册不变量（INV-I-01 字段必填、INV-I-05 关系定义）与租户隔离（INV-I-03，跨租户读写拒绝） | P0 | 🟡 | 不变量 `crates/domain-integration/src/invariants.rs:26-45`、`:195`（check_register_invariants）；注册 `crates/domain-integration/src/service.rs:244`；租户 `crates/domain-integration/src/service.rs:92-97`；无 RLS |
| FR-06-41 | 【Integration】凭据不以明文保存（INV-I-04）：URL 含凭据被拒绝，只保存 credential_id | P0 | 🟡 | `crates/domain-integration/src/invariants.rs:108`（check_invariant_04_no_plaintext_credential）；`crates/domain-integration/src/service.rs:144-153`；字段 `crates/domain-integration/src/entity.rs:80`；无 Credential Broker 实现 |
| FR-06-42 | 【Integration】Bidirectional 的 Loop 防护（INV-I-02）；Link 关系不反向同步、不接收 Webhook（INV-I-06） | P0 | 🟡 | INV-I-02 `crates/domain-integration/src/invariants.rs:61`，判定只检查 payload 含 `"source_id"` 子串（`crates/domain-integration/src/service.rs:471-474`，注释标为简化实现）；INV-I-06 `crates/domain-integration/src/invariants.rs:150`，`crates/domain-integration/src/service.rs:382-388` |
| FR-06-43 | 【Integration】手动触发同步（写入 SyncState 与 SyncTriggered 事件，无 Worker，outcome 固定为 Success）及事件发布到 `star.events.integration.*` | P1 | 🟡 | 同步 `crates/domain-integration/src/service.rs:366-436`（`:406`）；主题 `crates/domain-integration/src/event.rs:147-156`；发送 `crates/domain-integration/src/service.rs:433`；无 outbox 或发布者 |
| FR-06-44 | 【Integration】入站 Webhook 按 integration_id 与 external_event_id 幂等 | P0 | 🟡 | `crates/domain-integration/src/service.rs:443-451` |
| FR-06-45 | 【Integration】入站 Webhook 签名校验（HMAC-SHA256 与时间戳窗口） | P0 | ⬜ | 字段 `crates/domain-integration/src/port.rs:124`（signature）；`service.rs` 不读取该字段；`crates/domain-integration/Cargo.toml` 无 HMAC 依赖 |
| FR-06-46 | 【Integration】冲突策略执行（ManualReview 创建冲突任务并通知） | P1 | ⬜ | `crates/domain-integration/src/service.rs:416`、`:536`（conflict_count 恒为 0） |
| FR-06-47 | 【Integration】持久化与 RLS（integration.integration、sync_state_history） | P0 | ⬜ | 唯一仓储实现为内存 `crates/domain-integration/src/service.rs:677`；`db/migrations` 无 integration schema |
| FR-06-48 | 【Integration】REST 资源 `/v1/integrations`（创建、更新、删除、测试、同步） | P0 | ⬜ | `crates/star-api-rest/src/lib.rs:262` 起的路由表无 integrations 资源（grep 无命中） |
| FR-06-49 | 【Integration】权限串 `integration:*` 与内置角色 | P1 | ⬜ | crates 与 frontend/src 内无 `integration:*` 权限串；服务层只做租户比较（`crates/domain-integration/src/service.rs:92-97`） |
| FR-06-50 | 【Integration】错误模型与 I-001 至 I-005 错误码 | P1 | 🟡 | `crates/domain-integration/src/error.rs`；应用层映射 `crates/application/src/lib.rs:614-648`；REST 映射 `crates/star-api-rest/src/error.rs:357` |
| FR-06-51 | 【Integration】命令端口 test_connection、delete_integration；Slack、Teams 适配器 | P2 | ⬜ | 命令端口 6 个方法 `crates/domain-integration/src/port.rs:167-206`；delete 仅在仓储端口 `crates/domain-integration/src/port.rs:263`；`crates/domain-integration/src/adapter.rs:13-15` 只在文档中列出 |
| FR-06-52 | 【GemArc】代理白名单：只放行 `tools/call` 的白名单工具，以及 `initialize`、`tools/list` | P0 | ✅ | `frontend/src/app/api/gemarc/route.ts:24-37`、`:47-55` |
| FR-06-53 | 【GemArc】双通道：按 `_meta.source` 选择本地（full）或远端（sample）上游 | P1 | ✅ | `route.ts:20-21`、`:57-60` |
| FR-06-54 | 【GemArc】远端 Token 只由服务端环境变量注入 | P0 | 🟡 | `route.ts:62-65`（请求体 `_meta.token` 优先于 `GEMARC_MCP_PAT`、`GEMARC_REMOTE_TOKEN`，引入于提交 4a2580a1）；注入 `route.ts:72`；请求体（含 token）原样转发 `route.ts:74` |
| FR-06-55 | 【GemArc】健康检查（本地 4 秒、远端 8 秒超时）并呈现在线或离线 | P1 | ✅ | `route.ts:86-98`（超时 `:88`、`:91`）；返回内部 URL `:96-97` |
| FR-06-56 | 【GemArc】工具名与源规划一致（init、validate、simulate、build）；导出产物（gemarc_render）由流水线页面处理 | P2 | 🟡 | 白名单无 `gemarc_init`（`route.ts:24-37`）；`gemarc_render` 在白名单（`:32`）；流水线页面归 F14 |
| FR-06-57 | 【代理】GemArc 与 MAGOS 代理的调用方鉴权与参数校验（repo、branch、arg） | P1 | ⬜ | `frontend/src/app/api/gemarc/route.ts:39-84` 与 `frontend/src/app/api/magos/route.ts:44-81` 无身份校验；`magos/route.ts:51-53`、`:76-77` 直接透传 |
| FR-06-58 | 【MAGOS】代理只放行只读子命令 list、plan、doctor、version、protect-show；写类命令不经代理；POST 固定调用 plan 与 protect-show；脚本路径可配置（MAGOS_GUARD_SCRIPT） | P0 | ✅ | `frontend/src/app/api/magos/route.ts:24-25`、`:54-57`、`:70-75` |
| FR-06-59 | 【MAGOS】车道登记列表（branch、state、entries、created、by）并展示 | P0 | 🟡 | 面板 `frontend/src/components/magos/MagosLanePanel.tsx:21-28`、`:69`、`:131`；❓ 字段形状依赖外部 `magos_guard.py list --json`，确认方式：在 MAGOS 目录执行 `list --json` 比对字段 |
| FR-06-60 | 【MAGOS】Plan 审批预览（plan 与 protect-show，只读，通过后由外部流程执行），审批分支随请求传入 | P1 | 🟡 | 代理 `magos/route.ts:44-68`（分支默认 `dev`，`:53`）；面板 `MagosLanePanel.tsx:53-57`、`:110-119`（只传 repo）；❓ plan 与 protect-show 是否只读，确认方式：审阅 `magos_guard.py` 的写入路径 |
| FR-06-61 | 【MAGOS】车道计划、锁定文件域与审批记录的结构化展示 | P1 | 🟡 | `MagosLanePanel.tsx:145-152`（只显示前两项）；审批结果原文 JSON `:116` |
| FR-06-62 | 【MAGOS】侧栏 ProjectRunTree 读取车道登记 | P2 | ⬜ | `frontend/src/components/run/ProjectRunTree.tsx:233`、`:302`、`:466`（只读 store 的 lanes，仓内无 MAGOS 引用） |
| FR-06-63 | 【MAGOS】错误可恢复：刷新成功后清除旧错误 | P2 | 🟡 | `MagosLanePanel.tsx:45`、`:61`、`:63`、`:73`、`:75`（无清除路径） |
| FR-06-64 | 【横切】外部服务不可用时以“未接入”或“离线”诚实呈现 | P1 | 🟡 | 错误文案 `MagosLanePanel.tsx:121-124`；未接入徽标与原因 `frontend/src/components/settings/IntegrationPanels.tsx:150-158`、`:233-235`；无登记与服务不可用的区分仅靠文案 |
| FR-06-65 | 【验证】ValidationKind 包含 SOW 7 类与附加 3 类；验证结果列表 REST 按 kinds 过滤 | P0 | ✅ | `crates/domain-validation/src/value_object.rs:30-64`；REST `crates/star-api-rest/src/routes/validations.rs:32`、`:42-43` |
| FR-06-66 | 【验证】ValidationResult 提交必带非空日志证据引用（INV-VL-04），Passed 状态需要引用 | P0 | 🟡 | `crates/domain-validation/src/service.rs:142-145`、`:217-225`；生产无提交调用方（见 FR-06-69） |
| FR-06-67 | 【验证】ValidationStatus 状态机严格迁移（INV-VL-03） | P0 | 🟡 | 5 个状态 `crates/domain-validation/src/value_object.rs:118-129`；迁移表 `:169-191`；设计含 ERRORED 的 6 状态（§8 裁决） |
| FR-06-68 | 【验证】AI 自我声明完成不构成完成（INV-VL-01） | P0 | 🟡 | `crates/domain-validation/src/invariants.rs:18-39`、`:202-214`；`crates/domain-validation/src/service.rs:213-216` 在状态写入前检查，AI 声明结果无法进入 Passed；正向路径无测试 |
| FR-06-69 | 【验证】Service-Internal 写入：CI 或 Local Runtime 提交 ValidationResult 与状态变更 | P0 | ⬜ | 生产无 `submit_result` 调用（仅 `crates/domain-validation/tests/integration_test.rs`）；REST 无提交端点，`routes/validations.rs:36` 只列出结果 |
| FR-06-70 | 【验证】四重门（ValidationPassed、AcceptanceCoverage==100、FeedbackResolved、GateApproved）在 READY_FOR_REVIEW 前统一校验 | P0 | ⬜ | `crates/domain-validation/src/invariants.rs:45-48`（占位）；`crates/star-mcp/src/tools/submit.rs:285`、`:289-293`（写死的 READY_FOR_REVIEW 说明与最终状态）；`crates/domain-worktree/src/lib.rs:111`（仅枚举标签） |
| FR-06-71 | 【验证】AcceptanceCoverage 派生与 100% 判定（INV-VL-05），四态 Covered、Partial、Uncovered、Disputed；AC 关联校验 WorkItem 与 Project 归属（VL-007） | P0 | 🟡 | 实体 `crates/domain-validation/src/entity.rs:98-113`；服务 `crates/domain-validation/src/service.rs:338-428`、`:628-667`；状态类型 `crates/domain-validation/src/value_object.rs:263-272`；服务只产生 Covered 与 Uncovered（`crates/domain-validation/src/service.rs:382-386`）；`crates/domain-validation/src/invariants.rs:92-102` 无调用方；关联未比对 work_item_id（`crates/domain-validation/src/service.rs:343-358`） |
| FR-06-72 | 【验证】证据 storage_ref 带 tenant_id 前缀（INV-VL-08），证据下载为短期预签名 URL | P0 | 🟡 | 前缀 `crates/domain-validation/src/invariants.rs:146-157`、`crates/domain-validation/src/service.rs:504-517`；测试 `crates/domain-validation/tests/integration_test.rs:431`；下载地址为固定假地址 `crates/domain-validation/src/service.rs:608-625`（`:623`） |
| FR-06-73 | 【验证】Override 仅限人类、写审计、不改变门禁状态（INV-VL-06） | P0 | 🟡 | 人类检查 `crates/domain-validation/src/invariants.rs:109-120`（只排除 service_internal 与 DEVELOPER 且 nil 用户；`is_agent_session` 在 domain-validation 内无引用）；`crates/domain-validation/src/service.rs:286-336`（事件 `:334`；`:319-334` 只写 overrides）；无 domain-audit 调用 |
| FR-06-74 | 【验证】ValidationPolicy 创建，默认 allow_ai_self_claim=false（INV-VL-09）；必需类型、策略要求与 override_allow 参与门禁判定 | P1 | 🟡 | 创建与不变量 `crates/domain-validation/src/service.rs:525-553`、`crates/domain-validation/src/invariants.rs:164-174`；判定字段未参与 `crates/domain-validation/src/entity.rs:154-171`（helper 无调用）；仅领域层，无 REST、MCP 入口 |
| FR-06-75 | 【验证】ValidationFailed 产生 P0 Feedback 请求，并按 subject 发布领域事件 | P0 | 🟡 | 事件 `crates/domain-validation/src/service.rs:255-279`（intervention_queue_priority 固定为 0，`:276`）；subject `crates/domain-validation/src/event.rs:125-131`；进程内 mpsc；无 domain-feedback 消费者 |
| FR-06-76 | 【验证】跨 tenant 访问拒绝（INV-VL-07） | P0 | 🟡 | 写入校验 `crates/domain-validation/src/service.rs:101-106`（调用 `:140`、`:205`、`:291`）；读取校验 `crates/domain-validation/src/service.rs:602-604`；测试 `crates/domain-validation/tests/integration_test.rs:310`、`:330` |
| FR-06-77 | 【验证】权限字符串与角色门禁（validation:read、validation:override；submit_result 限 service_internal） | P1 | ⬜ | 角色常量 `crates/domain-validation/src/value_object.rs:284-291`；领域仅 `crates/domain-validation/src/invariants.rs:112` 读取角色；`crates/domain-validation/src/service.rs:135-140` 只校验 tenant |
| FR-06-78 | 【验证】验证 REST（列表、详情、提交、Override、覆盖率、Policy、证据） | P1 | 🟡 | 仅 `POST /api/v1/validations`（`crates/star-api-rest/src/lib.rs:319`；`routes/validations.rs:36`，无鉴权参数）；其余端点未实现（§8 裁决） |
| FR-06-79 | 【验证】提交门禁汇总（按工作项或 worktree 判定可提交）；`validation://{id}` MCP 资源返回真实数据 | P1 | 🟡 | MCP `submit` step 5 `crates/star-mcp/src/tools/submit.rs:187-216`（`validation_passed` 在 `:201`）；REST `POST /api/v1/submissions` `crates/star-api-rest/src/routes/submissions.rs:39-81`（kind 固定 Build `:54`，无鉴权参数 `:39`）；资源 `crates/star-mcp/src/handlers/validation.rs:28-37`（硬编码 `result: "pass"`，`:33`） |
| FR-06-80 | 【验证】`/validation` 页面：用例列表、汇总与覆盖率 | P2 | 🟡 | 页面 `frontend/src/app/validation/page.tsx:9-70`；store `frontend/src/lib/store.ts:160`、`:419`（空数组）；API `frontend/src/app/api/validation/results/route.ts:14-15`（返回空数组） |
| FR-06-81 | 【验证】Test Level 维度（REQ-TST-001、REQ-TST-002） | P2 | 🟡 | 前端 schema `frontend/src/mocks/schemas/validation.ts:64-80`；mock 数据为空 `frontend/src/mocks/data/validation.ts:10`；后端 ValidationResult 无 level 字段（`crates/domain-validation/src/entity.rs:24-54`） |
| FR-06-82 | 【验证】validation 数据持久化（PostgreSQL schema 与 RLS） | P0 | ⬜ | `db/migrations` 无 validation 建表语句；服务为内存 HashMap `crates/domain-validation/src/service.rs:45-47` |
| FR-06-83 | 【评审】ReviewRecord 领域对象（Kind、Status、Decision、Findings、Evidence），完成后产生 ValidationResult(Type=Review) | P0 | ⬜ | 仓库内无 ReviewRecord 类型（grep 无命中）；`ValidationKind::Review` 存在（`crates/domain-validation/src/value_object.rs:48-49`）但无生产者 |
| FR-06-84 | 【评审】SelfReview 与 CrossReview 区分，CrossReview 的 Reviewer ≠ Author（RVW-002）；AgentAssistedReview | P0 | ⬜ | `crates/domain-scm/src/lib.rs:954-977`（Review 无 Kind 字段）；`request_review` 不比对 PR 作者（`lib.rs:1563-1575`），解析失败回退为调用者（`:1572-1575`）；无 AgentAssisted 类型 |
| FR-06-85 | 【评审】`/review` 落地页：ReviewRecord 按 Status 分组，IN_PROGRESS 置顶 | P1 | 🟡 | `frontend/src/app/(app)/review/page.tsx:37-102`（MOCK_REVIEWS）、`:104`（STATUS_ORDER）、`:110-112`（分组）、`:124`（分组 testid）、`:138`（列表项） |
| FR-06-86 | 【评审】`/review` 裁决（Approve、Request changes、Reject）与记录详情 | P1 | ⬜ | `frontend/src/app/(app)/review/page.tsx` 无裁决控件，无对 `/api/v1/reviews/{id}/decision` 的调用 |
| FR-06-87 | 【设计评审】DesignArtifact 评审决定（Approve、RequestChanges）与 READY_FOR_REVIEW 前守卫（全部 DesignArtifact 已批准） | P2 | 🟡 | 决定 mock `frontend/src/mocks/handlers/design-artifacts.ts:189-200`、状态迁移 `:76-86`；守卫 `frontend/src/lib/workitem-guard.ts:64` 无调用方；后端未实现 |

## 4. 设计

### 4.1 概念模型

- Repository（聚合根）：`crates/domain-scm/src/lib.rs:520-561`，17 个字段（`FIELD_COUNT` 位于 `:561`）；属性含 provider（ScmProvider）、external_id、url、default_branch、ownership、sync_status（InSync、Behind、Ahead、Conflict、Disabled）、sync_token、conflict_strategy、credential_id（Broker 引用）、is_archived、registered_by_user_id、lock_version。
- PullRequest（非聚合根）：`lib.rs:875-920`，19 个字段；包含 state、review_ids（`:903`）、pipeline_ids（`:905`）、linked_work_item_id（`:907`）。
- Review：`lib.rs:954-977`，9 个字段；state 为 Pending、Approved、ChangesRequested、Commented（`lib.rs:337-350`）。
- Pipeline：`lib.rs:993-1020`，10 个字段；status 为 Pending、Running、Success、Failed、Canceled（`lib.rs:352-362`）。
- WebhookEvent：append-only 记录，`lib.rs:1025-1054`，11 个字段，去重键 external_event_id。
- Branch、Commit：结构体存在，无写入路径。
- Integration（聚合根）：`crates/domain-integration/src/entity.rs:33-95`，含 relation_type、external_system_name、mapping_config、conflict_strategy、state、last_error、retry_count、credential_id、enabled、lock_version。
- ValidationResult（聚合根）：`crates/domain-validation/src/entity.rs:24-54`；ValidationEvidence（`:75-86`）、AcceptanceCoverage（`:98-113`）、ValidationPolicy（`:154-171`）、ValidationOverride（`:188-198`）。
- ReviewRecord：设计对象，未实现（FR-06-83）。
- GemArc 与 MAGOS：外部进程或服务，不进入领域模型；经 Next.js 代理访问。

PR Review（SCM 中的 Review）与 ReviewRecord 是两个概念：前者是代码托管 PR 的评审，已实现；后者是统一评审对象，未实现。

### 4.2 数据模型

| 实体或表 | 设计 | 现状 | 证据 |
|---|---|---|---|
| scm.repository_master | SCD Type 2 主数据，当前版本唯一 | 🟡 迁移与 PG 适配器存在，运行时无消费方 | `db/migrations/2026-10-23-scm-repository-master.sql:31-33`；`crates/star-pg-adapter/src/repository/scm_repository_master.rs:161-205` |
| scm.repository_master_event | append-only 审计事件，触发器拒绝 UPDATE 与 DELETE | 🟡 迁移存在 | `db/migrations/2026-10-23-scm-repository-master.sql:36-40`、`:47`（事件守卫） |
| scm.repository、pull_request、review、pipeline、webhook_event、branch、commit | 设计表 | ⬜ 仅内存结构，无 SQL 迁移 | `crates/domain-scm/src/lib.rs:1341-1347`（内存索引） |
| integration.integration、sync_state_history | 设计表，RLS | ⬜ 仅内存表，无迁移 | `crates/domain-integration/src/service.rs:677` |
| validation.validation_result、evidence、coverage、policy | 设计表，RLS，storage_ref 带 tenant 前缀 | ⬜ 仅内存 HashMap | `crates/domain-validation/src/service.rs:45-47` |

Integration 的 `IntegrationState` 为 5 个值，含 Initializing（`crates/domain-integration/src/value_object.rs:136`）。frontend 的 PullRequestStatus 为 7 个值（`frontend/src/types/ids.ts:636-638`）。

### 4.3 接口

REST（生产挂载）：

| 方法与路径 | 处理器 | 鉴权 | 证据 |
|---|---|---|---|
| POST /api/v1/merge-requests | merge_requests::create | AuthenticatedUser | `crates/star-api-rest/src/routes/merge_requests.rs:88-93`；挂载 `crates/star-api-rest/src/lib.rs:200-206`，经 `build_production_app` 挂入 `crates/star-api-rest/src/lib.rs:246` |
| GET /api/v1/merge-requests | merge_requests::list（支持 repository_id） | AuthenticatedUser | `merge_requests.rs:161-199` |
| POST /api/v1/merge-requests/{id}/transition | merge_requests::transition（to_state 白名单） | AuthenticatedUser | `merge_requests.rs:208-244`；路由 `:247-252` |
| POST /api/v1/reviews | reviews::request | AuthenticatedUser | `crates/star-api-rest/src/routes/reviews.rs:78-86`；路由 `:199-203` |
| GET /api/v1/reviews?mr_id= | reviews::list | AuthenticatedUser | `reviews.rs:129-158` |
| POST /api/v1/reviews/{id}/decision | reviews::decide（仅 reviewer） | AuthenticatedUser | `reviews.rs:160-198` |
| GET /api/v1/pipelines/{id} | pipelines::get_status（id 为 external_id） | AuthenticatedUser | `crates/star-api-rest/src/routes/pipelines.rs:46-53`、`:83-87` |
| GET /api/v1/git/conflicts | integrations::git_conflicts | 无 | `crates/star-api-rest/src/lib.rs:282`；`routes/integrations.rs:100-125` |
| GET /api/v1/ide/scm/log、/scm/status | ide::scm_log、scm_status | 无 | `crates/star-api-rest/src/lib.rs:177`；`routes/ide.rs:157-158` |
| POST /api/v1/validations | validations::run（列出结果，不执行校验） | 无 | `lib.rs:319`；`routes/validations.rs:36-108` |
| POST /api/v1/submissions | submissions::submit（只读汇总，kind 固定 Build） | 无 | `lib.rs:320`；`routes/submissions.rs:39-81` |

挂载说明：`build_supplemental_routers`（`lib.rs:170-191`）挂载 legacy 镜像 `build_legacy_mirror_routes`（`lib.rs:262`），其中 `/git/conflicts`、`/validations`、`/submissions` 无路由级鉴权（`lib.rs:282`、`:319`、`:320`）；SCM 三组路径只由 `build_scm_router`（`lib.rs:200-206`）挂载。`main.rs:149-150` 以 `InMemoryScmService::new_for_test()` 构造生产 service，`main.rs:157` 调用 `build_production_app`。

领域端口：

| trait | 方法 | 实现 | 证据 |
|---|---|---|---|
| ScmCommandPort | register_repository、update_sync_state、record_webhook_event、transition_pull_request | InMemoryScmService | `crates/domain-scm/src/lib.rs:1277-1300`，实现 `:1799` 起 |
| ScmQueryPort | get_repository、list_by_project、get_pull_request | InMemoryScmService | `lib.rs:1304-1323` |
| ScmPort | get_repository_meta、list_branches、list_pull_requests | 无 | `lib.rs:1326-1337` |
| IntegrationCommandPort | create、configure、pause、resume、trigger_sync、handle_webhook | InMemoryIntegrationService | `crates/domain-integration/src/port.rs:167-206` |
| IntegrationQueryPort | get_integration、list_by_project、get_sync_state、get_history | InMemoryIntegrationService | `port.rs:216-244` |
| IntegrationRepository | 仓储接口 | InMemoryIntegrationService（`service.rs:677`） | `port.rs:252-263` |
| ValidationCommandPort | submit_result、mark_status、override_result、link_to_acceptance_criterion、link_evidence、add_evidence、create_policy | InMemoryValidationService | `crates/domain-validation/src/service.rs:135`、`:200`、`:286`、`:338`、`:430`、`:525` |
| GitProvider | 14 个 git 操作 | CliGitProvider、Libgit2Provider | `crates/git-adapter/src/provider.rs:171-268` |
| VcsCache、VcsProvider | 缓存与 provider 接口 | InMemoryVcsCache、ProviderCache | `crates/star-vcs/src/cache.rs:68`、`:284` |

MCP 工具：`create_merge_request`（`transport.rs:202`）、`request_review`（`:215`）、`run_validation`（`:226`）、`get_pipeline_status`（`:236`）、`submit`（`:247`）；分发 `transport.rs:365-369`。资源：`scm://{id}`（`crates/star-mcp/src/handlers/scm.rs:28-37`，mock）、`integration://{id}`（`handlers/integration.rs:28-37`，固定数据）、`validation://{id}`（`handlers/validation.rs:28-37`，硬编码 pass）。

领域事件：ScmEvent（`crates/domain-scm/src/lib.rs:1187-1198`）的 subject 为 `star.events.scm.*`，发布为进程内 mpsc（`lib.rs:1360`）；Integration 的 subject 为 `star.events.integration.*`（`crates/domain-integration/src/event.rs:147-156`）；ValidationEvent 的 subject 为 `star.events.validation.validation_result.*.v1`（`crates/domain-validation/src/event.rs:125-131`）。三者均无 outbox 发布者，接收端仅在测试中使用。`crates/star-api-rest/src/defect_outbox/` 为缺陷域专用，未被 SCM、验证或集成域引用。

外部 HTTP 代理（前端 Next.js 路由）：`/api/gemarc`（`frontend/src/app/api/gemarc/route.ts:39`、`:86`）、`/api/magos`（`frontend/src/app/api/magos/route.ts:44`、`:70`）、`/api/validation/results`（`frontend/src/app/api/validation/results/route.ts:14`、`:18`，返回 mock 与回显）。

### 4.4 状态机与关键流程

PR 状态机（后端，INV-SCM-07）：

```
Draft -> Open -> Reviewing -> ChangesRequested | Approved
Approved -> Mergeable -> Merged
任意非终态 -> Closed
Merged、Closed 不可迁出
```

代码依据 `crates/domain-scm/src/lib.rs:927-949`。wire 字符串为大写（`lib.rs:315-326`）。前端 `PR_SM`（`frontend/src/types/ids.ts:1132-1146`）为小写 8 态，`PullRequestStatus`（`ids.ts:636-638`）为 7 个值，两侧不一致（FR-06-33）。PR 状态与 Review 状态不自动联动，PR 迁移需单独调用 transition（`lib.rs:1936-1974` 不读取 Review）。

评审流程：`request_review` 为每个 reviewer 生成 Review（Pending）并追加到 review_ids（`lib.rs:1547-1604`）；reviewer 调用 decision 接口，仅 Pending 可裁决（`lib.rs:1700-1737`）。SelfReview 与 CrossReview 的区分不存在（FR-06-84）。

Webhook 入站（设计目标）：验签 → 幂等检查（external_event_id）→ 解析 provider 得到 tenant → 状态迁移 → transactional outbox → audit。代码仅实现幂等检查（`lib.rs:1889-1934`）；验签器与路由未接入（FR-06-18、FR-06-19、FR-06-20）。

Git 同步：设计为 fetch 远端 ref、比较 SHA、仅快进时 push、非快进报告 NotFastForward（`remote_sync.rs:24-50`、`:107-120`）；现状为 `sync_main` 执行 fetch 与 rebase 并返回零值（`cli_provider.rs:267-287`），`sync_ref` 无生产调用方（FR-06-24）。

ValidationResult 状态（代码）：PENDING → RUNNING → PASSED 或 FAILED；PENDING 可直接到 SKIPPED、PASSED、FAILED；RUNNING 可到 SKIPPED；终态 PASSED、FAILED、SKIPPED 不可迁出（`crates/domain-validation/src/value_object.rs:169-191`）。设计的 ERRORED 终态不存在（§8 裁决）。

完成判定链（设计）：Agent Result → ValidationPassed → AcceptanceCoverage 为 100% → FeedbackResolved → GateApproved → READY_FOR_REVIEW。代码中只有 ValidationPassed 为领域状态；AcceptanceCoverage 有派生函数但无门禁调用；FeedbackResolved 与 GateApproved 无实现；READY_FOR_REVIEW 无守卫（FR-06-70）。

关键验证流程（代码）：submit_result 校验 tenant 与 log 引用，创建为 Pending（`service.rs:135-198`）；mark_status 先执行 check_status_transition，Passed 需要 log 引用，Failed 触发 ValidationFailed 事件（`service.rs:200-284`）；override_result 只写 overrides 并发事件（`service.rs:286-336`）；link_to_acceptance_criterion 要求 Passed，并在全部覆盖时发 CoverageAchieved（`service.rs:338-428`）；link_evidence 先写入链接再检查证据是否存在（`service.rs:430-486`）。

Integration 状态：创建为 Initializing（`crates/domain-integration/src/service.rs:230`），pause 迁移到 Paused（`:314`），resume 迁移到 Active（`:347`）；Error 与 Disabled 只被读取，trigger_sync 拒绝 Disabled（`:390-396`）。Link 关系拒绝同步（`:382-388`）。

GemArc 代理：POST 的 `tools/call` 工具不在白名单时返回 403（`route.ts:49-52`）；其他方法除 initialize、tools/list 外返回 403（`:53-55`）；`_meta.source` 为 remote 时走远端并注入 Bearer（`:57-72`）。

MAGOS 代理：GET 的 cmd 不在只读集合时返回 403（`frontend/src/app/api/magos/route.ts:73-75`）；上游失败返回 502（`:80`）；execFile 不经 shell（`:29`）。

### 4.5 权限与安全

| 项 | 设计 | 现状 | 证据 |
|---|---|---|---|
| tenant 隔离 | 所有写入与查询校验 tenant_id | ✅ 领域层逐方法校验（SCM、Integration、Validation） | `crates/domain-scm/src/lib.rs:1405-1411`；`crates/domain-validation/src/service.rs:101-106`；`crates/domain-integration/src/service.rs:92-97` |
| project 成员资格（INV-SCM-04） | 列表、详情、写入按 project 过滤 | ✅ 列表与 Review 读取；写入 create_mr 于 73fedd25 起校验 | `crates/domain-scm/src/lib.rs:1680-1692`、`:1640-1672`、`:1444-1448`；`crates/star-api-rest/tests/production_router.rs:369-393` |
| 注册 Repository 角色 | project_admin 或平台管理员 | 🟡 领域校验，无生产入口 | `crates/domain-scm/src/lib.rs:1805-1811` |
| Review 裁决 | 仅 reviewer 本人 | ✅ | `crates/domain-scm/src/lib.rs:1721-1725` |
| Override | 仅人类；写审计 | 🟡 AgentSession 未排除；无审计 | `crates/domain-validation/src/invariants.rs:109-120` |
| 凭证 | Credential Broker 引用，不存明文 | 🟡 引用存在性检查；Broker 解析 ❓ | `crates/domain-scm/src/lib.rs:1080-1091`；`crates/domain-integration/src/invariants.rs:108` |
| SCM 权限字符串 | scm:*、pr:*，validation:* | ⬜ | FR-06-31、FR-06-77 |
| Webhook 签名 | HMAC 与 token 校验 | 🟡 校验器存在，无调用方 | `crates/star-webhook/src/signature_verify.rs:40`、`:60` |
| 无鉴权读取入口 | 应受 JWT 与路径白名单约束 | ⬜ 未满足：`/git/conflicts`、`/ide/scm/*`、`/validations`、`/submissions` 无鉴权参数，repo 或 root 任意路径 | `lib.rs:282`、`:319`、`:320`；`routes/integrations.rs:100-105`；`routes/ide.rs:749-763` |
| 远端凭证 | 仅服务端环境变量 | 🟡 GemArc 请求体可携带 token | FR-06-54 |
| 子进程参数 | argv 不经 shell，拒绝以 - 开头的参数 | ✅ remote_sync 与 GitProvider 使用 argv 数组 | `crates/star-git-core/src/remote_sync.rs:54-58`、`:114-120`；`crates/git-adapter/src/cli_provider.rs:47-49`、`:267-273` |
| MAGOS 与 GemArc 代理鉴权 | 会话校验 | ⬜ | FR-06-57 |

### 4.6 依赖关系

| 依赖方向 | 代码 | 状态 |
|---|---|---|
| star-api-rest → domain-scm | `ScmApiState` 持有 InMemoryScmService（`crates/star-api-rest/src/routes/scm_state.rs:51-52`） | ✅ |
| star-mcp → domain-scm | 三个 SCM 工具，各自独立 service | 🟡 |
| star-api-rest、application、api → domain-scm、domain-validation、domain-integration | 错误映射（`crates/star-api-rest/src/error.rs:236`、`:259`、`:357`；`crates/application/src/lib.rs:614-648`） | ✅ |
| domain-scm → domain-audit、domain-worktree | Webhook 审计、PR 与 Worktree 状态 | ⬜ 无调用 |
| domain-validation → domain-feedback、domain-notification | ValidationFailed 的 Feedback 与通知 | ⬜ 无消费者 |
| domain-validation → star-context | ActorContext 与角色判定 | ✅ |
| worktree-service、star-cli → git-adapter | GitProvider | ✅ |
| star-api-rest → star-git-core | 冲突解析 | ✅ `routes/integrations.rs:111` |
| star-api-rest → git-adapter | REST 层 | ⬜ 未依赖 |
| domain-integration → domain-scm | IntegrationSource::Scm 枚举 | 🟡 仅枚举 |
| star-sa | GitHub Provider 占位，根工作区成员 | ⬜ 无调用方 |
| 前端代理 → 外部 | GemArc MCP（默认 `http://127.0.0.1:8760/mcp`，远端 `https://gem-arc.vercel.app/mcp`，`frontend/src/app/api/gemarc/route.ts:20-21`）；MAGOS 本地脚本（`magos/route.ts:24`） | ✅ |
| 前端 → GitHub API | 无调用 | ⬜ |

### 4.7 页面设计

本文档覆盖 `/scm`、`/integration`、`/review`、`/validation` 四个页面路由。其余挂载点为短行说明，不展开：

- 设置页代码托管面板（`IntegrationPanels.tsx:218-258`）挂载于 `frontend/src/app/(app)/settings/page.tsx:238-240`，settings 壳层归 F17。
- `/worktree` 页面挂载 MagosLanePanel（`frontend/src/app/worktree/page.tsx:590`、`:631`）与 GitBindingPanel（`:593`），页面归 F01。
- GemArc 流水线页面 `frontend/src/app/(app)/prototype/page.tsx` 消费 `/api/gemarc`，页面归 F14。

### 4.7.1 /scm

- 文件：`frontend/src/app/scm/page.tsx`。
- 布局：位于 `app/scm/`，不在 `(app)` 组内，不经过 AppShell。由根布局提供 Sidebar（`frontend/src/app/layout.tsx:81`）、主区（`:84`、`:96`）、窄屏顶栏 MobileHeader（`:95`）与底栏 MobileBottomNav（`:102`）。没有 AppHeader 与 RightChatRail。
- 组件树：`ScmPage`（`page.tsx:12`）→ PageHeader（`:23-29`，副标题 `:25`）→ StateMachineDiagram（`:32`，PR_SM）→ PR 表（`:38-62`）→ 详情卡（`:65-88`，迁移按钮 `:84`）→ 仓库表（`:91-113`）。
- 可达性：`/scm` 被重定向到 `/projects?tab=worktrees`（`frontend/src/lib/redirects.ts:65-69`；`redirects.shim.cjs:36`；`next.config.js:39-44`）。导航注册表仍指向 `/scm`（`frontend/src/lib/nav/registry.ts:415-423`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有仓库与 PR | PR 表、详情卡、仓库表 | ⬜ 数据源为空，默认不进入 |
| 加载 | 请求后端 | 无 | ⬜ 无请求逻辑 |
| 空 | store 初始值 repositories、pullRequests 为空数组（`frontend/src/lib/store.ts:421-422`） | 两张空表；selected 默认 `pr-003`（`page.tsx:17`），详情不渲染 | 🟡 |
| 错误 | 后端失败 | 无 | ⬜ |
| 未授权 | 无 JWT | 无 | ⬜ |
| 未接入 | 后端未接通 | 无说明文案 | ⬜ |
| 禁用 | 无 | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击 PR 行 | 有 PR 数据 | 设置 selected 并显示详情 | 本地 state（`page.tsx:17`） | 🟡 代码存在，无数据 |
| 点击状态按钮 → {to} | `allowed` 来自 PR_SM.transitions | 调用 transitionPR | 仅修改 store（`frontend/src/lib/store.ts:526-529`），不调用 `POST /api/v1/merge-requests/{id}/transition` | 🟡 只改本地 |
| 查看 CI 列 | 有 ci_state | StatusPill | `ci_state` 类型存在（`frontend/src/types/ids.ts:662`），无写入路径 | ⬜ |
| 查看 Review 列 | 有 review_state | StatusPill | `review_state` 类型存在（`ids.ts:661`），无写入路径 | ⬜ |

数据：来源仅为 zustand store（`frontend/src/lib/store.ts:162-163`）；类型 `Repository`（`ids.ts:640-649`）与 `PullRequest`（`ids.ts:651-664`）。后端 REST 的 PR JSON 为 `state`、`mergeable`、`external_id`、`author_user_id`（`merge_requests.rs:133-148`），与页面字段 `status`、`number`、`author_id` 不一致。store 通过 persist 写入 localStorage 键 `star-store:v1`（`store.ts:1727-1730`），不从后端拉取。

原型对照：

| 设置页「集成」分组的「代码托管」标签（原 /scm） | `docs/prototypes/6 · 设置-html/Settings.dc.html` | 🟡 部分 | 面板存在于 `frontend/src/components/settings/IntegrationPanels.tsx:218-258`，经 `frontend/src/app/(app)/settings/page.tsx:238-240` 挂载，绑定按钮禁用（`IntegrationPanels.tsx:224-231`）；`/scm` 路由被重定向（`frontend/src/lib/redirects.ts:65-69`），页面不可达（FR-06-34） |
| `/scm` 页面清单条目 | `docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html` | 🟡 部分 | 页面文件存在（`frontend/src/app/scm/page.tsx:12`），不可达，数据为空（`frontend/src/lib/store.ts:421-422`） |

与文档设计的差距：

- 页面不可达，重定向覆盖（FR-06-34）。
- 无数据拉取，store 无写入路径（FR-06-35）；仓库列表无 `/api/v1/repos`（FR-06-03）。
- CI 列无数据，PR 与 Pipeline 无关联（FR-06-14、FR-06-15）。
- 状态迁移只改本地，未调用后端（FR-06-10）。
- 页头副标题写明“所有 git 操作经 domain-scm”（`page.tsx:25`），而 IDE 直接调用 `git`（FR-06-27）。

### 4.7.2 /integration

- 文件：`frontend/src/app/integration/page.tsx`。
- 布局：位于 `app/integration/`，不在 `(app)` 组内，同 4.7.1，只有根布局 Sidebar、主区与窄屏顶栏，无 AppHeader 与 RightChatRail。页面 import 中无 AppShell（`integration/page.tsx:10-14`）。
- 组件树：`IntegrationPage`（`:16`）→ PageHeader（`:21-27`）→ 表格（`:30` 起）→ 行（`:40-51`）。
- 可达性：`/integration` 被重定向到 `/settings?tab=integrations`（`frontend/src/lib/redirects.ts:140-144`；`redirects.shim.cjs:65`），而该键不在设置页映射中（FR-06-37）。导航注册表仍指向 `/integration`（`frontend/src/lib/nav/registry.ts:425-431`）。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store.integrations 非空 | 每行显示 ID、kind、display_name、status、config_masked、loop_protection_key、last_sync_at、error_count（`page.tsx:41-52`） | 🟡 不可达 |
| 加载 | — | 无加载分支 | ⬜ |
| 空 | store 为空数组 | 只渲染表头，无空状态文案；store 初始值 `[]`（`frontend/src/lib/store.ts:426`） | 🟡 |
| 错误 | — | 无错误分支 | ⬜ |
| 未授权 | — | 无 | ⬜ |
| 未接入 | — | 无未接入文案 | ⬜ |
| 禁用 | — | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 浏览列表 | 页面可达 | 只读表格 | store.integrations | 🟡 不可达 |
| 新增、配置、暂停、同步 | — | 无控件 | 无 | ⬜ |

数据：`useStore((s) => s.integrations)`（`page.tsx:18`）；store 类型 `Integration`（`frontend/src/types/ids.ts:719-724`）。页面字段（`kind`、`display_name`、`status`、`config_masked`、`loop_protection_key`、`last_sync_at`、`error_count`）与领域字段（`external_system_name`、`state`、`last_error`、`retry_count`，`crates/domain-integration/src/entity.rs:50-77`）不一致，没有统一 DTO。

原型对照：

| 设置页 mcp 标签的「原 /integration」说明 | `docs/prototypes/6 · 设置-html/Settings.dc.html` | 🟡 部分 | `/integration` 重定向到 `/settings?tab=integrations`（`frontend/src/lib/redirects.ts:140-144`），该键不在 `LEGACY_TAB_MAP`，回落到 mcp（`frontend/src/app/(app)/settings/page.tsx:173`） |
| `/integration` 页面清单条目 | `docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html` | 🟡 部分 | 页面文件存在（`frontend/src/app/integration/page.tsx:16`），不可达，数据为空数组（`frontend/src/lib/store.ts:426`） |

与文档设计的差距：

- 页面不可达，无数据来源（FR-06-34、FR-06-38）。
- 无 `/v1/integrations` REST（FR-06-48）。
- 页面字段契约与领域模型不一致（FR-06-38、FR-06-39）。

### 4.7.3 /review

- 文件：`frontend/src/app/(app)/review/page.tsx`。
- 布局：位于 `(app)` 组，由 `frontend/src/app/(app)/layout.tsx:51` 提供 AppShell。AppShell 中 AppHeader 为 `frontend/src/components/AppShell.tsx:49`，主区为 `:61`，RightChatRail 为 `:77`。Sidebar 与窄屏底栏 MobileBottomNav 由根布局提供（`frontend/src/app/layout.tsx:81`、`:102`）。
- 组件树：`ReviewPage`（`review/page.tsx:106`）→ 标题区（`:117-121`，标题 `:119`）→ 分组 section（`:124`，testid `review-group-*`）→ 列表项 li（`:138`，testid `review-item-*`）。
- 页面说明：`review/page.tsx:36` 注明后端 ReviewRecord 域待实现。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有记录 | 按状态分组，IN_PROGRESS 置顶（`STATUS_ORDER` `:104`） | 🟡 数据为 mock |
| 加载 | 请求后端 | 无 | ⬜ |
| 空 | 某状态无记录 | 分组循环中无记录的分组仍渲染为空区段；整页无空态文案（`:110-112`） | ⬜ |
| 错误 | 请求失败 | 无 | ⬜ |
| 未授权 | 无权限 | 无 | ⬜ |
| 未接入 | 后端未接通 | 仅代码注释（`:36`），界面无标识 | ⬜ |
| 禁用 | — | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看列表 | 页面加载 | 渲染 mock | MOCK_REVIEWS（`:37-102`） | 🟡 |
| 裁决（Approve、Request changes、Reject） | 当前用户为 reviewer | 无控件 | 无 `POST /api/v1/reviews/{id}/decision` 调用 | ⬜ |
| 打开详情 | 点击记录 | 无 | 无 | ⬜ |

数据：模块级常量 `MOCK_REVIEWS`（`review/page.tsx:37-102`）；本地接口 `ReviewRecord`（`review/page.tsx:22`）字段为 id、worktreeId、workItemId、target、kind、author、reviewer、decision、status、startedAt、completedAt。页面无任何 fetch。

原型对照：

| 收件箱下的评审请求分类（页内分类「全部 · 评审请求 · 评论 · 通知」，路由 /review） | `docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html` | 🟡 部分 | 代码为独立页 `frontend/src/app/(app)/review/page.tsx:106`，数据为模块级 mock（`:37-102`），无按请求类别的分类控件 |

与文档设计的差距：

- 没有后端 ReviewRecord，数据全为 mock（FR-06-83）。
- 界面展示 kind 标签，但无法由后端判定 SelfReview 或 CrossReview（FR-06-84）。
- 分组与 IN_PROGRESS 置顶已实现，但数据不真实（FR-06-85）。
- 无裁决操作（FR-06-86）。
- 后端 `/api/v1/reviews` 是 PR 评审，与本页 ReviewRecord 语义不同，前端无调用方。

### 4.7.4 /validation

- 文件：`frontend/src/app/validation/page.tsx`。
- 布局：位于 `app/validation/`，不在 `(app)` 组内，不经过 AppShell，没有 AppHeader 与 RightChatRail。由根布局提供 Sidebar（`frontend/src/app/layout.tsx:81`）与主区（`:96`），窄屏顶栏 `:95`。`/validation` 没有重定向规则（`frontend/e2e/redirects.spec.ts:110-122` 断言不重定向）。
- 组件树：`ValidationPage`（`validation/page.tsx:9`）→ PageHeader（`:21-27`，副标题 `:23` 写死“7 实体 + 5 状态机”）→ 统计 Stat ×5（`:29-35`）→ 表格（`:37-70`，thead `:39`）。
- 导航：validation 导航项指向 `/canvas/canvas-001?tab=agent`（`frontend/src/lib/nav/registry.ts:339-342`），无指向 `/validation` 的入口。

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | validationCases 非空 | 统计与表格 | 🟡 默认数据为空，默认状态不可触发 |
| 加载 | 无异步加载 | 无 | ⬜ |
| 空 | validationCases 为空数组 | 表格无行；平均覆盖率为 0 除以 0，显示 NaN%（`validation/page.tsx:17`、`:34`） | 🟡 |
| 错误 | 无请求 | 无 | ⬜ |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 数据来自 store，未接后端 | 无标识 | ⬜ |
| 禁用 | 无 | 无 | ⬜ |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看列表 | 页面加载 | 表格与统计 | store.validationCases（`validation/page.tsx:11`） | 🟡 |
| 查看覆盖率 | 有用例 | 进度条（`:56-60`） | 本地计算 | 🟡 |
| 点击 Work-item、Changeset | — | 无链接 | 无 | ⬜ |
| Override、重新运行 | — | 无 | 无 | ⬜ |

数据：`useStore((s) => s.validationCases)`（`validation/page.tsx:11`）；store 类型 `frontend/src/lib/store.ts:160`，初始值 `[]`（`store.ts:419`）。类型 `ValidationCase`（`frontend/src/types/ids.ts:600-612`）的 result 为 pass、fail、skipped、feedback_required，与后端 PENDING、RUNNING、PASSED、FAILED、SKIPPED 不一致。页面不调用 `GET /api/validation/results`。

原型对照：

| Branch 范围内的 /validation 入口 | `docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html` | 🟡 部分 | 页面存在（`frontend/src/app/validation/page.tsx:9`），数据源为空数组（`frontend/src/lib/store.ts:419`），导航无指向 `/validation` 的入口（`frontend/src/lib/nav/registry.ts:339-342`） |

与文档设计的差距：

- 数据源为空，未接入后端（FR-06-80）。
- 平均覆盖率在空数据时显示 NaN%（`validation/page.tsx:17`、`:34`）。
- 副标题写死状态机数量，与 basic-design 的 6 状态不一致（`:23`）。
- 设计要求的入口未在导航中出现（FR-06-80）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| SCM 领域（实体、端口、内存 service、不变量、事件） | `crates/domain-scm/src/lib.rs` | 🟡 | `crates/domain-scm/src/lib.rs:181-1337`、`:1344-1974` |
| SCM 多厂商身份与 VCS 缓存 | `crates/domain-scm/src/multi_provider_identity.rs`、`crates/star-vcs/src/cache.rs` | 🟡 | `crates/domain-scm/src/multi_provider_identity.rs:100-102`、`:471-546`；`crates/star-vcs/src/cache.rs:68`、`:284` |
| SCM REST（merge-requests、reviews、pipelines） | `crates/star-api-rest/src/routes/merge_requests.rs`、`reviews.rs`、`pipelines.rs` | ✅ | `crates/star-api-rest/src/routes/merge_requests.rs:88-244`；`crates/star-api-rest/src/routes/reviews.rs:78-198`；`crates/star-api-rest/src/routes/pipelines.rs:46-87` |
| SCM 路由组合与生产入口 | `crates/star-api-rest/src/lib.rs`、`main.rs` | ✅ | `crates/star-api-rest/src/lib.rs:170-252`；`crates/star-api-rest/src/main.rs:147-166` |
| 生产组合的 legacy SCM 镜像（已移除） | `crates/star-api-rest/src/lib.rs`、`routes/reviews.rs` | 🗑 | 移除提交 `5144f84c` |
| 无鉴权 Git 与验证读取入口 | `crates/star-api-rest/src/routes/integrations.rs`、`ide.rs`、`validations.rs`、`submissions.rs` | 🟡 | `crates/star-api-rest/src/routes/integrations.rs:100-125`；`crates/star-api-rest/src/routes/ide.rs:157-158`；`crates/star-api-rest/src/routes/validations.rs:36`；`crates/star-api-rest/src/routes/submissions.rs:39` |
| 本地 Git provider 与冲突引擎 | `crates/git-adapter/src/provider.rs`、`cli_provider.rs`、`crates/star-git-core/src/repo/conflict.rs` | 🟡 | `crates/git-adapter/src/provider.rs:171-268`；`crates/git-adapter/src/cli_provider.rs:267-287` |
| 远端 Git 同步 | `crates/star-git-core/src/remote_sync.rs` | 🟡 feature 未启用 | `crates/star-git-core/src/lib.rs:17-18`；`crates/star-git-core/Cargo.toml:16` |
| Repository 持久化迁移与适配器 | `db/migrations/2026-10-23-scm-repository-master.sql`、`crates/star-pg-adapter/src/repository/scm_repository_master.rs` | 🟡 | `db/migrations/2026-10-23-scm-repository-master.sql:31-69`；`crates/star-pg-adapter/src/repository/scm_repository_master.rs:161-205` |
| Webhook 签名校验 | `crates/star-webhook/src/signature_verify.rs` | 🟡 无调用方 | `:40`、`:60` |
| GitHub 远端 Provider | `crates/star-sa/src/provider_github.rs` | ⬜ 占位 | `:14-33` |
| MCP SCM、验证工具与资源 | `crates/star-mcp/src/tools/`、`handlers/scm.rs`、`handlers/validation.rs`、`handlers/integration.rs` | 🟡 | `crates/star-mcp/src/transport.rs:202-247`；`handlers/validation.rs:33` |
| 验证领域（实体、不变量、服务、事件） | `crates/domain-validation/src/` | 🟡 | `crates/domain-validation/src/value_object.rs:118-191`；`crates/domain-validation/src/service.rs:135-486` |
| 验证 REST 与提交 | `crates/star-api-rest/src/routes/validations.rs`、`submissions.rs` | 🟡 仅列表与只读汇总 | `crates/star-api-rest/src/routes/validations.rs:36-108`；`crates/star-api-rest/src/routes/submissions.rs:39-81` |
| Integration 领域 | `crates/domain-integration/src/` | 🟡 仅内存 | `crates/domain-integration/src/service.rs:39`、`:677` |
| SCM 适配器注册 | `crates/infrastructure/src/lib.rs`、`registry.rs` | 🟡 无 REST 调用方 | `crates/infrastructure/src/lib.rs:247-266`；`crates/infrastructure/src/registry.rs:246-253` |
| 前端 `/scm` 页面 | `frontend/src/app/scm/page.tsx` | 🟡 不可达 | FR-06-33、FR-06-34 |
| 前端 `/integration` 页面 | `frontend/src/app/integration/page.tsx` | 🟡 不可达 | FR-06-38 |
| 前端 `/review` 页面 | `frontend/src/app/(app)/review/page.tsx` | 🟡 mock | `review/page.tsx:37-102` |
| 前端 `/validation` 页面 | `frontend/src/app/validation/page.tsx` | 🟡 空数据 | `validation/page.tsx:9-70` |
| 设置代码托管面板 | `frontend/src/components/settings/IntegrationPanels.tsx` | 🟡 静态预览 | `:103-107`、`:218-258` |
| GitBinding 存储与面板 | `frontend/src/lib/group/gitBindingStore.ts`、`frontend/src/app/worktree/GitBindingPanel.tsx` | 🟡 localStorage | `frontend/src/lib/group/gitBindingStore.ts:112`、`:136` |
| GemArc 代理 | `frontend/src/app/api/gemarc/route.ts` | ✅ | `:24-98` |
| MAGOS 代理 | `frontend/src/app/api/magos/route.ts` | ✅ 只读白名单 | `:24-81` |
| MagosLanePanel | `frontend/src/components/magos/MagosLanePanel.tsx` | 🟡 | `:21-156` |
| ProjectRunTree 车道数据 | `frontend/src/components/run/ProjectRunTree.tsx` | ⬜ 无 MAGOS 引用 | `:233`、`:302`、`:466` |
| 前端验证 API 与 mock | `frontend/src/app/api/validation/results/route.ts`、`frontend/src/mocks/handlers/validation.ts`、`design-artifacts.ts` | 🟡 mock | `frontend/src/app/api/validation/results/route.ts:14-20`；`handlers/validation.ts:62`；`frontend/src/mocks/handlers/design-artifacts.ts:189-200` |
| 前端守卫 | `frontend/src/lib/workitem-guard.ts` | 🟡 无调用方 | `:64` |
| Webhook 入站路由、outbox、audit | — | ⬜ 无代码 | FR-06-18、FR-06-20 |
| ReviewRecord | — | ⬜ 无代码 | FR-06-83 |

## 6. 差距与后续

原型差异（原型对照见 §4.7）：

- 原型将 /scm 收纳为设置页「集成」分组的「代码托管」标签（`docs/prototypes/6 · 设置-html/Settings.dc.html`），代码保留独立路由并被重定向屏蔽（FR-06-34、FR-06-36）。
- 原型将 /integration 标注为设置页 mcp 标签的「原 /integration」（同文件），代码的重定向目标 `?tab=integrations` 未映射（FR-06-37）。
- 原型把 /review 放在收件箱的评审请求分类下（`docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html`），代码为独立页且数据为 mock（FR-06-85）。
- 原型将 /validation 列为 Branch 范围入口（同文件），代码页面数据为空（FR-06-80）。

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| SCM 生产 service 为进程内内存实现（`main.rs:149-150`）（FR-06-06） | 重启后数据丢失；MCP 工具与 REST 不共享实例（FR-06-30） | 注入持久化实现，经 `scm.*` 迁移与 RLS 读写；移除 MCP 工具内的 `OnceLock` |
| PullRequest.pipeline_ids 不维护（FR-06-15） | PR 无法反映 CI 状态 | 在 Pipeline 注册或事件接收时按 pull_request_id 反向追加，并在领域层保证一致 |
| 无厂商 ACL 与 Webhook 入站（FR-06-17 至 FR-06-22） | 外部事件无法进入系统；MVP 目标不可达 | 实现 ScmPort 的 GitHub 适配器（经 Credential Broker 取凭证）；新增验签后的 Webhook 路由；经 outbox 发布并写审计 |
| 前后端 PR 合同不一致（`merge_requests.rs:133-148` 与 `frontend/src/types/ids.ts:651-662`）（FR-06-33） | 即使接通也无法正确渲染 | 以后端 DTO 生成前端类型；统一为 8 态大写 wire，前端 PR_SM 与 PullRequestStatus 对齐 |
| `/scm`、`/integration` 被重定向屏蔽（FR-06-34） | 导航入口与页面不一致，用户无法进入 | 删除重定向规则或改导航指向实际落点；同步更新 `frontend/e2e/redirects.spec.ts` |
| `?tab=integrations` 未映射（FR-06-37） | 深链落到 MCP 面板 | 在设置页 LEGACY_TAB_MAP 增加 integrations 指向代码托管或集成面板，并补测试 |
| `/git/conflicts`、`/ide/scm/*`、`/validations`、`/submissions` 无鉴权（FR-06-26、FR-06-27、FR-06-78、FR-06-79） | 信息泄露；任意目录读取 git 元数据 | 移入 JWT 路由组；路径限制在 Project 的 Worktree 根白名单内；IDE 读取经 git-adapter 与应用层鉴权 |
| request_review 无 SoD 校验，解析失败回退为调用者（`lib.rs:1572-1575`）（FR-06-84） | 作者可评审自己的 PR；错误的 reviewer ID 被替换 | 增加 PR 作者与 reviewer 不等校验；解析失败返回错误 |
| 无 SCM 权限字符串（FR-06-31） | 无法按权限细化授权；pr:merge 无检查 | 在 domain-permission 注册 scm:*、pr:*，并在写路径调用授权检查 |
| AI 自我声明路径封死（FR-06-68） | 合法声明无法进入 Passed | 检查改为对 to 状态与四重门结果进行校验；补正向与负向测试 |
| 四重门与 READY_FOR_REVIEW 守卫未接线（FR-06-70） | 任何 Agent 或人工可绕过 AC、Feedback、Gate | 在 domain-worktree 的 READY_FOR_REVIEW 转换中调用统一的四重门函数 |
| Override 允许 AgentSession，且不改变门禁状态（FR-06-73） | 人类放行无效；Agent 可能以非 service 身份 Override | 检查 is_agent_session；Override 写回门禁字段；确认双签规则（设计未决项） |
| Policy 字段不参与判定（FR-06-74） | 配置无效果 | 在四重门中加入 required_kinds 与 policy_required 判定 |
| 无 Service-Internal 写入端点（FR-06-69） | 校验、提交、评审门禁永远无数据 | 新增 Service-Internal 提交端点，接入 CI 与 Local Runtime 的幂等键 |
| 验证与评审无持久化（FR-06-82、FR-06-06） | 重启即丢数据；RLS 无法验证 | 按设计建 validation 与 scm schema，实现 SQL 仓储 |
| 证据下载为固定假地址（`service.rs:623`）（FR-06-72） | 证据不可访问 | 替换为 Object Storage 预签名 URL，并校验 tenant 前缀 |
| ValidationFailed 无消费者，priority 固定为 0（`service.rs:276`）（FR-06-75） | 失败不产生 Feedback 或通知 | 经 outbox 由 domain-feedback 订阅并创建 P0 Feedback |
| ReviewRecord 整体未实现（FR-06-83、FR-06-84、FR-06-85） | `/review` 只能展示 mock，SelfReview、CrossReview 无法区分 | 实现 ReviewRecord（Kind 判定与 Reviewer ≠ Author 校验）；接入 `/review` |
| `/validation` 与 `/review` 数据为空或 mock（FR-06-80、FR-06-85） | 页面不反映真实状态；NaN% 显示 | 接入后端 API；补加载、空、错误状态；空数组显示占位文案 |
| GemArc 远端 token 来源与设计不一致（FR-06-54） | 设计为 env-only，代码允许请求体携带 token | 见 §8 裁决要点 |
| GemArc 代理回显内部 URL（`route.ts:96-97`）（FR-06-55） | 信息泄露 | GET 只返回在线状态 |
| MAGOS 参数未校验，审批分支恒为 dev（`magos/route.ts:51-53`、`:76-77`）（FR-06-57、FR-06-60） | 审批对象错误；参数注入面 | 限定 repo 为已登记 Project 路径；branch 与 arg 白名单；审批请求携带当前分支 |
| MAGOS 错误不清除（`MagosLanePanel.tsx:61-75`）（FR-06-63） | 误导性错误 | 成功路径清空 error |
| Integration 仅内存，无 REST、无签名（FR-06-44 至 FR-06-48） | 集成配置无法跨进程保存；入站 Webhook 不安全 | 实现 IntegrationRepository 的 PG 适配器与 schema（含 RLS）；挂载 `/v1/integrations`；实现 HMAC-SHA256 与时间戳窗口 |
| 冲突策略未执行（FR-06-46） | ManualReview 不产生冲突任务 | 实现冲突判定、冲突任务与通知 |
| GitBinding 只写 localStorage（FR-06-32） | 绑定不跨设备、不受授权约束 | 绑定写入后端 Repository 资源；前端只读投影 |
| 设置页 SCM 面板为静态数据（FR-06-36） | 用户看不到真实仓库 | 面板读取后端 Repository 列表；OAuth 接入后启用绑定 |
| sync_main 返回零值，分支写死 origin/main（`cli_provider.rs:267-287`）（FR-06-25） | 同步结果不可信 | 解析 rebase 输出与退出码；统计提交数；返回真实冲突；分支取 Repository 的 default_branch |
| sync_ref 无生产调用方且 feature 未启用（FR-06-24） | 远端同步能力不可用 | 在 star-api-rest 启用 star-git-core 的 sync feature，由 Repository 同步流程调用 |
| `FIELD_COUNT` 常量与结构体字段数的一致性未核实（`crates/domain-validation/src/entity.rs:58` 为 19、`:174` 为 9） | 字段数变化可能不被测试发现 | 由测试或编译期校验结构体字段数与常量（❓ 核实方式：逐字段计数对应结构体） |

## 7. 验收与测试

| 测试 | 位置 | 覆盖内容 |
|---|---|---|
| domain-scm 单元测试（14 个） | `crates/domain-scm/src/lib.rs` 测试模块 | 仓库元数据校验、注册、INV-SCM-05、跨 tenant 注册、webhook 幂等、PR 状态机、update_sync_state |
| domain-scm 集成测试（9 个） | `crates/domain-scm/tests/integration_test.rs` | Webhook 幂等与事件 subject |
| 多厂商身份测试 | `crates/domain-scm/tests/multi_provider_identity_test.rs` | 身份链接、MVP provider 限制、重复链接 |
| SCM REST 端点测试（8 个） | `crates/star-api-rest/tests/scm_endpoints.rs:287`、`:312`、`:330`、`:357`、`:516`、`:588`、`:688`、`:729` | 无 Bearer 401、无设备上下文 401、已撤销代际 401、共享 service 链式调用、项目可见性、仅 reviewer 裁决、pipeline 未找到与跨 tenant、MR 参数校验 |
| 生产组合测试 | `crates/star-api-rest/tests/production_router.rs:279`、`:289`、`:330`、`:352`、`:369`、`:398` | 生产 app 构建、legacy SCM 镜像不再服务（401）、已撤销设备 401、跨 Project 与跨 tenant 创建 403 |
| domain-validation 单元测试（13 个） | `crates/domain-validation/src/lib.rs` 测试模块 | 字段计数常量、7 类 kind、状态迁移表、INV-VL-04、INV-VL-05、INV-VL-06、INV-VL-08、INV-VL-09、跨 tenant、Failed 触发 FeedbackRequired |
| domain-validation 集成测试（10 个） | `crates/domain-validation/tests/integration_test.rs:61`、`:108`、`:124`、`:172`、`:215`、`:239`、`:310`、`:330`、`:367`、`:431` | submit 与 get、缺 log 拒绝、Running 到 Passed、Override 需人类、Policy 拒绝 AI 自报、AC 关联需 Passed、跨 tenant、事件、证据前缀 |
| domain-integration 单元测试 | `crates/domain-integration/src/lib.rs`（18）、`adapter.rs`（2）、`confluence.rs`（12） | 4 类关系、Link 不能同步、Bidirectional 缺 source_id、Webhook 幂等、跨租户、URL 明文凭证 |
| 前端设置面板测试 | `frontend/src/components/settings/IntegrationPanels.test.tsx` | 默认渲染 ScmPanel、列出 3 个预览仓库、绑定按钮禁用 |
| 前端 GitBinding 测试 | `frontend/src/app/worktree/GitBindingPanel.test.tsx`、`frontend/src/lib/group/gitBindingStore.test.ts` | 面板与存储 |
| 前端 MSW 验证测试 | `frontend/src/mocks/__tests__/validation-level.test.ts` | schema、handler、level 过滤 |
| 前端重定向测试 | `frontend/e2e/redirects.spec.ts:110-122` | `/validation` 不重定向；不断言 `/scm` 与 `/integration` 条目 |
| Provider 占位测试 | `crates/star-sa/tests/provider_stub_test.rs` | 占位实现的返回值 |

已验证（依据测试名与断言判定，未执行测试）：

- 领域层 tenant 隔离、project 成员资格、Review 裁决权限、PR 状态机迁移与 webhook 幂等有测试。
- 生产 REST 的 JWT 鉴权、legacy 镜像移除与创建 PR 的 project 校验有 HTTP 层测试。
- 设置面板的禁用态与静态渲染有前端测试。

未验证（❓ 或 ⬜）：

- 厂商真实 API 行为、Webhook 入站 HTTP 路径、Webhook 审计与 outbox。
- PR 与 Pipeline 的关联（FR-06-15），以及 Pipeline 外部写入。
- 四重门、READY_FOR_REVIEW 守卫、Policy 判定、Override 对门禁的影响；AI 声明完成的正向路径。
- 任何验证或 Integration 的生产写入路径与持久化。
- `/scm`、`/integration`、`/review`、`/validation` 的页面渲染与空态；`frontend/src` 内无 `/api/gemarc`、`/api/magos`、MagosLanePanel 的测试引用。
- `/git/conflicts`、`/ide/scm/*`、`/validations`、`/submissions` 在无 Bearer 请求下的运行时行为（❓）。
- 远端 Git 同步（`sync_ref`）的生产路径（feature 未启用）。

## 8. 来源与裁决

| 来源 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F32-scm-git.md | 领域模型、REST、端口、PR 状态机、Review、Pipeline、Git 本地能力、`/scm` 与设置面板的需求与设计 | 文件所载 legacy SCM 镜像不再存在（FR-06-09），代码的 create_mr 校验 project 成员资格（FR-06-07），文件未记载；`/git/conflicts` 挂载于 `crates/star-api-rest/src/lib.rs:282`，与文件记载位置不同；`/api/v1/repos` 仍未实现（FR-06-03） | 以代码为现状；对应需求见 FR-06-01 至 FR-06-38；设计意图保留并标 ⬜ 或 🟡 |
| F33-integrations.md | Integration 聚合、SCM ACL 边界、GemArc 与 MAGOS 代理、`/integration`、`/scm`、设置面板、MAGOS 面板 | 文件称 IntegrationCommandPort 为 7 个方法，代码为 6 个（`crates/domain-integration/src/port.rs:167-206`）；GemArc 白名单工具名与文件不同；GemArc 远端 token 来源与文件的 env-only 不同（提交 4a2580a1 引入请求体 token）；MAGOS 面板在 `/worktree` 的挂载为两处（`frontend/src/app/worktree/page.tsx:590`、`:631`），与文件记载不同 | 以代码为现状；GemArc token 来源记为 🟡，env-only 作为待决选项（见 §8 裁决要点）；GemArc 与 MAGOS 页面行为的需求归属 F14、F01 |
| F34-validation-review.md | 验证实体、INV-VL 不变量、四重门、证据、Override、Policy、ReviewRecord、`/review`、`/validation` 的需求与设计 | 文件称 ValidationPolicy 结构为 11 个字段、常量为 9；代码常量在 `crates/domain-validation/src/entity.rs:174`（为 9），结构字段数未逐字段核对（❓）；`frontend/src/mocks/handlers/design-artifacts.ts:189-200` 的位置与文件记载不同 | 以代码为现状；ValidationStatus 的 ERRORED 为设计目标，不在代码中，记为 ⬜ 未决；字段数核对记为 ❓ |
| `docs/prototypes/6 · 设置-html/Settings.dc.html`；`docs/prototypes/0 · 页面合并图-html/Sitemap.dc.html` | 设置页集成分组与页面清单，作为 §4.7 原型对照依据 | 与代码的差异见 §6 原型差异 | 采纳为原型对照依据；其余原型文件按关键词检索，未见 SCM、评审、验证页面元素，不作对照 |
| 上游 spec：`docs/specs/domain-scm-spec.md`、`docs/specs/domain-validation-spec.md`、`docs/specs/domain-vcs-spec.md`、`docs/specs/domain-integration-spec.md` | 实体、INV、端口、事件、错误码的定义 | 端口签名与事件机制以代码为准（见 §4.3、§4.4） | 不作为现状证据；设计意图（8 态、INV、subject 名称、outbox 发布）保留为目标 |
| `docs/requirements.md` §27、`docs/basic-design.md` A.5 与 §4.5、`docs/api-design.md` §3.25、`docs/data-design.md` §4.24 | ReviewRecord 结构、完成判定链、ValidationStatus 6 态、REST 端点表、validation 表结构 | 设计目标含 ERRORED 状态与 `/v1` 路径，代码为 5 态与 `/api/v1` 路径 | ERRORED 与 REST 端点记为设计目标（⬜） |
| `docs/integration-design.md` §2.1、§2.2；`docs/architecture/2026-11-14-github-integration/INTEGRATION-MAP-GITHUB-REPOS-001.md` | GitHub App、Webhook 端点、GemArc 与 MAGOS 集成方式 | 仅被其他源文档引用，不作现状证据；代码无对应实现 | 作为设计目标，记为 ⬜；集成方式的需求以该文档为来源 |
| `docs/architecture/2026-08-26-upgrade/adr/0023-version-control-provider.md`、`adr/0028-gitgit-compat.md` | provider 抽象、Git 兼容、`/api/v1/repos` 12 端点 | 仅被其他源文档引用，不作现状证据 | 决策原则作为设计意图保留；`/api/v1/repos` 记为 ⬜（FR-06-03） |
| `AGENTS.md:28` | Project owner 规则（绑定应写入 Project owner API） | 仅被其他源文档引用，不作现状证据 | 作为设计依据记录，不作为状态证据（FR-06-32） |
| 提交 `5144f84c` | legacy SCM 镜像与 build_router SCM 路径的移除，production_router 测试的加入 | 与 F32-scm-git.md 第 4.3、6 节描述的 `*_compat` 路由不一致 | 以代码与提交为准；FR-06-09 记为 🗑 |
| 提交 `73fedd25` | create_mr 的 project 成员资格校验（INV-SCM-04） | F32-scm-git.md 第 4.5 节仅列出列表与详情的 project 过滤 | 以代码为准；FR-06-07 记为 ✅ |
| 提交 `4a2580a1` | GemArc 请求体 token 与 API Key 配置面板 | F33-integrations.md 的 FR-33-37 要求 env-only | 以代码为准；FR-06-54 记为 🟡；决策见 §8 裁决要点 |

裁决要点：

- PR 状态集合以后端 8 态大写 wire 为准（`lib.rs:294-326`）；前端 7 态与 PR_SM 8 态待统一（FR-06-33）。
- Repository 主数据以已迁移的 `scm.repository_master` 为载体；设计中的 `scm.repository` 表名仅作设计目标（FR-06-06）。
- 事件投递的现状为进程内 mpsc，transactional outbox 为目标（FR-06-20、FR-06-43）。
- ReviewRecord 与 PR Review 保留为两个概念：PR Review 为代码托管已实现对象，ReviewRecord 为统一评审对象的设计目标（FR-06-83）。
- Integration 只作为通用聚合，代码托管经 domain-scm 的 ACL 边界，不在 domain-integration 中建立 SCM 专属接口（FR-06-39）。
- ValidationStatus 现状为代码 5 态，ERRORED 记为设计目标（FR-06-67）。
- `/scm` 与 `/integration` 的导航与重定向冲突以代码为现状（重定向），可达性记为 ⬜（FR-06-34）。
- `POST /api/v1/validations` 的代码语义为列出结果，不是设计中的提交端点；代码语义为现状（FR-06-78）。
