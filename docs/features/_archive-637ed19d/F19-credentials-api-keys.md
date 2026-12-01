# F19 凭证、API Key 与 CLI 配置档案

> 状态摘要: 三个设置子页（`/settings/api-keys`、`/settings/cli-profiles`、`/settings/credentials`）与 Agent 窗口的 API Key 弹窗已有界面，但数据来自页面常量或无状态的 Next.js 路由夹具，新增与删除不落库。`star-credential`（KMS 信封加密与 SQLite 表）与 `domain-cli`（AES-256-GCM 与 `CliService`）的存储代码和测试存在，却没有任何服务入口挂载，运行路径上不存在可用的凭证持久化、租户隔离、鉴权与审计写入。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 在 Star 内保存第三方模型与服务的凭证，并为每个 Agent 窗口标签或 CLI Profile 绑定所用的 API Key 与运行配置。
- 凭证以密文入库。明文只在写入请求中出现一次，之后的列表、详情与前端状态只含掩码摘要。
- 凭证的创建、取用、轮换、撤销均写入 append-only 审计。
- 分工依据 ADR-0051（`docs/architecture/2026-08-26-upgrade/adr/0051-credential-ux-routing.md` §2.1）：AI 凭证（per-agent）在 Agent 界面录入，其他凭证（per-tenant）在设置界面录入，均经 `crates/star-credential` 的 KMS 加密存储。

### 1.2 范围

范围内:

- 设置子页 `/settings/api-keys`、`/settings/cli-profiles`、`/settings/credentials`。
- Agent 窗口齿轮弹窗 `AgentSettingsModal` 与首次启动 `OnboardingGuard` 中的 Key 探测与关联。
- 凭证与 Key 的存储模型：`crates/star-credential`、`crates/domain-cli`（`ApiKey`、`CliProfile`、`CliService`）、`crates/domain-kms` 的 KMS 端口。

范围外:

- Star 自身的登录凭证：`crates/domain-identity` 的 `Credential` 只存 hash，用于登录与设备绑定（`crates/domain-identity/src/lib.rs:239-257`）。
- 开发者 REST 入站 API Key 鉴权：`crates/star-api-rest/src/middleware/auth.rs:23-35` 为 pass-through stub，归开发者 API 功能。
- MCP 服务器认证字段，归 F17（FR-17-18）。
- Agent 设置草稿 `AgentSettingsTab`，其注释明确为本地草稿（`frontend/src/components/agent/AgentSettingsTab.tsx:20-22`）。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 开发者 | 为 Claude、Codex、Gemini 等 Agent 录入 API Key，选择存储模式（加密存库或仅引用环境变量），绑定到 Agent 窗口的某个标签。 |
| 组织管理员 | 在设置页集中查看、轮换、撤销组织级凭证，查看审计事件。 |
| 首次使用者 | 启动时探测本机环境变量中的 LLM Key，测试通过后关联到某个 Agent。 |
| 配置维护者 | 查看内置 6 个 CLI Agent 与自定义 Profile，启用、禁用或重命名。 |

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-19-01 | 凭证明文只在写入请求中出现一次，入库前经 KMS 信封加密，密文落库 | P0 | 🟡 | 加密路径 `crates/star-credential/src/lib.rs:214-226`（`generate_dek`、`encrypt`）。入库只写内存索引（`lib.rs:246`），`insert_credential` 仅测试调用（`crates/star-credential/src/db.rs:178`）。服务路由未挂载（FR-19-22）。Next 路由回显请求体，含 `secret`（`frontend/src/app/api/api-keys/route.ts:19-22`）。 |
| FR-19-02 | 列表与详情只返回摘要，不含 secret | P0 | 🟡 | 后端视图 `CredentialView`（`crates/star-credential/src/api.rs:100`）无 secret 字段。前端 `ApiKey` 只含掩码 `preview`（`frontend/src/mocks/schemas/cli.ts:16`）。设置页示例 `sk-***xyz1` 为页面常量（`frontend/src/app/(app)/settings/api-keys/page.tsx:28-31`）。 |
| FR-19-03 | 凭证的新增、轮换、撤销与审计查看的界面与接口 | P0 | 🟡 | 界面：`frontend/src/app/(app)/settings/credentials/page.tsx:88-89`（新增）、`:152`（审计）、`:158`（轮换）、`:165`（撤销）、`:76-78`（确认后调用）。接口：`crates/star-credential/src/api.rs:61-69` 已定义，未挂载。 |
| FR-19-04 | 轮换生成新密文，旧记录标记 deprecated（INV-CR-05），弃用记录可回退取用 | P1 | 🟡 | `rotate` 把同一 tenant 与 provider 的 Active 记录改为 Deprecated 并记录时间，再经 `store` 写入新记录（`crates/star-credential/src/lib.rs:334-362`）。只改内存，不写 DB，不写审计。`retrieve` 在无 Active 记录时返回 `Deprecated` 错误且不解密（`lib.rs:296-299`），回退取用未实现。UI 轮换表单 `frontend/src/app/(app)/settings/credentials/page.tsx:234-266`。 |
| FR-19-05 | 撤销只标记 revoked，不物理删除，撤销后不可解密（INV-CR-06） | P1 | 🟡 | `revoke` 只标记（`crates/star-credential/src/lib.rs:372-407`）：内存标记 `:380-381`，DB 同步 `:394-404`。`retrieve` 仅在无 Active 与 Deprecated 记录时返回 `Revoked` 错误（`lib.rs:300-301`）。HTTP 映射为 410（`crates/star-credential/src/api.rs:157-168`）。 |
| FR-19-06 | 创建、取用、轮换、撤销各写一条 append-only 审计事件（spec 依据：`docs/specs/domain-kms-spec.md` §3 INV-KMS-04、REQ-AUDIT-001） | P1 | 🟡 | 读路径：`crates/star-credential/src/api.rs:332-358`，`db.rs:285`，表 `db.rs:129`。写路径仅测试调用 `append_audit_event`（`crates/star-credential/src/db.rs:261`，测试于 `db.rs:617`、`api.rs:579`）。`store`（`lib.rs:202-256`）、`rotate`（`lib.rs:334-362`）、`revoke`（`lib.rs:372-407`）、`retrieve`（`lib.rs:260-330`）均不写审计。 |
| FR-19-07 | 凭证按租户隔离，tenant_id 必填（INV-CR-04） | P0 | 🟡 | `list(tenant_id, provider)` 过滤（`crates/star-credential/src/lib.rs:410`），按 `(tenant, provider)` 建索引（`lib.rs:175`）。调用方 tenant 为 `AppState` 构造期固定值（`crates/star-credential/src/api.rs:30-36`，注释称 PoC 用 header）。 |
| FR-19-08 | Provider 覆盖四个必备 LLM（openai、claude、gemini、minimax）及 OpenClaw、Hermes、KMS 类 | P0 | 🟡 | 后端枚举（`crates/star-credential/src/lib.rs:30-50`）含 `LlmOpenAi`、`LlmAnthropic`、`LlmGoogle`、`LlmGitHubCopilot`，无 minimax。UI 类型仅 5 项（`frontend/src/lib/api/credentials.ts:8-13`）。Agent 弹窗必备清单含 minimax（`frontend/src/components/agent-windows/AgentSettingsModal.tsx:68`）。 |
| FR-19-09 | API Key 双存储模式：加密存库（encrypted_rust）与仅存环境变量名（environment_var） | P0 | 🟡 | 领域模型：`crates/domain-cli/src/lib.rs:80-96`（`ApiKeyMode`），`:123-160`（`new_encrypted`、`new_env_var`），`:576-592`（`add_env_var_key` 校验变量存在）。UI：`api-keys/page.tsx:149`，`AgentSettingsModal.tsx:211-226`。模型未接入运行路径（FR-19-15、FR-19-22）。 |
| FR-19-10 | API Key 与 Agent 标签或 CLI Profile 的绑定 | P1 | 🟡 | 前端字段 `agent_id`、`cli_profile_id`、`agent_kind`（`frontend/src/mocks/schemas/cli.ts:16-38`）由 `AgentSettingsModal.tsx:211-226` 写入。领域侧只有 Profile 指向 Key（`crates/domain-cli/src/lib.rs:210`，`api_key_id`），Key 无 agent 字段（`lib.rs:99-120`）。两套模型不一致。 |
| FR-19-11 | CLI Profile 列表（6 个内置加自定义）、启用、禁用、重命名 | P1 | 🟡 | 页面：常量 `cli-profiles/page.tsx:29-36`，内置筛选 `:64`，重命名 `:79`，启停 `:106-110`，均为页面本地状态。后端 `CliService` 的 seed、upsert、delete 为内存实现（`crates/domain-cli/src/lib.rs:526-553`）。 |
| FR-19-12 | 新建 CLI Profile 并持久化 | P1 | ⬜ | 「新 Profile」按钮无处理函数（`cli-profiles/page.tsx:53`）。自定义区固定显示 0 条（`:119-121`）。无持久化存储。 |
| FR-19-13 | Agent 窗口齿轮按钮打开 API Key 弹窗，按标签列出、新增、删除 Key | P1 | 🟡 | 齿轮 `frontend/src/components/agent-windows/WindowsTabBar.tsx:92-103`。弹窗挂载 `frontend/src/app/(app)/agent-windows/page.tsx:155`。列表 `AgentSettingsModal.tsx:118-130`，新增 `:138-152`，删除 `:157-165`。数据来自路由夹具（4.7.1）。 |
| FR-19-14 | 首次启动探测 LLM Key，测试后关联到 Agent | P2 | 🟡 | `frontend/src/components/OnboardingGuard.tsx:55-59`（拉取 `/api/cli-profiles`），`:99`（选择映射），`:116-150`（测试成功且选择 Agent 的 Key 写入 environment_var 记录），`:137`（POST `/api/api-keys`）。写入夹具路由，无持久化；存储模式与 ADR-0042 不一致（G-22）。 |
| FR-19-15 | 运行时取用：Agent 调用时解析 Key，并注入 CLI 环境或 HTTP 鉴权头 | P0 | ⬜ | `CliService::resolve_key`（`crates/domain-cli/src/lib.rs:604-620`）只被单元测试调用（`:893`、`:906`）。`CliAdapter` 端口（`:475`）无实现（`git grep` 无 `impl CliAdapter`）。 |
| FR-19-16 | 明文不进入日志、错误消息与前端持久化（INV-CR-01） | P0 | 🟡 | 错误映射不回显凭证内容（`crates/star-credential/src/api.rs:157-168`）。前端凭证 store 只保存环境变量名（`frontend/src/lib/agent/credentials.ts:25`）。反例：Next 路由回显 secret（`frontend/src/app/api/api-keys/route.ts:22`）。 |
| FR-19-17 | KMS 端口：generate_dek、encrypt、decrypt、rotate_dek、health | P0 | 🟡 | 端口 `crates/domain-kms/src/lib.rs:167-196`。本地实现 `LocalMockKms`（`:239`，实现块 `:279`，测试 `:430-460`）。 |
| FR-19-18 | 生产 KMS provider（Vault、AWS KMS）适配器 | P0 | ⬜ | `KmsMode` 只作枚举（`crates/domain-kms/src/lib.rs:213-220`）。provider 端口 `KmsProvider`（`crates/domain-kms/src/provider_contract.rs:350`）与门面 `KmsProviderClient`（`:399`）的实现仅在测试中（`:601`，`crates/domain-kms/src/transcript_envelope.rs:521`）。真实 endpoint 需凭证（`crates/domain-kms/src/lib.rs:24`）。 |
| FR-19-19 | KMS 密钥生命周期：KmsKey 聚合（alias、kind、rotation_policy、status），删除前强制轮换（spec 依据：`docs/specs/domain-kms-spec.md` §3 INV-KMS-03；基线代码中 INV-KMS-03 为租户隔离，`crates/domain-kms/src/lib.rs:22`） | P2 | ⬜ | 设计见 `docs/specs/domain-kms-spec.md` §2、§3。基线无 KmsKey、SecretString、SecretResolver 类型（`git grep` 无结果）。 |
| FR-19-20 | identity.credential 统一凭证表（7 类型、owner XOR、RLS） | P1 | ⬜ | 设计见 `docs/data-design/ipa-detail/tables/identity_credential.md`。基线 `db/migrations/` 无对应 DDL（`db/migrations/2026-10-28-w16-device-auth.sql` 只含 OAuth 设备表）。 |
| FR-19-21 | tenant_id 与 user_id 来自请求身份（JWT / ActorContext），不来自构造期常量 | P0 | 🟡 | 字段存在（`crates/star-credential/src/api.rs:35-36`），来源未接入，注释即为 PoC。 |
| FR-19-22 | 凭证接口挂载到服务端，并带鉴权 | P0 | ⬜ | `router()` 定义于 `crates/star-credential/src/api.rs:59-70`，全仓库无调用方（`git grep` 无 `star_credential::` 引用）。`crates/star-api-rest` 的 `Cargo.toml` 与 `lib.rs` 无凭证或 Key 路由。`auth_layer_stub` 挂载于 `crates/star-api-rest/src/lib.rs:138`，为 pass-through。 |
| FR-19-23 | 凭据与 API Key、CLI 配置可从设置与用户菜单进入 | P2 | ✅ | 导航项 `frontend/src/app/(app)/settings/page.tsx:63-64`，深链 `:241-246`。用户菜单 `frontend/src/components/UserMenu.tsx:219`、`:231`。 |
| FR-19-24 | 凭证管理页 `/settings/credentials` 有导航入口 | P2 | ⬜ | 设置导航与用户菜单无该路径（`settings/page.tsx:63-64`；`git grep "settings/credentials"` 仅命中页面自身）。 |
| FR-19-25 | 请求失败与空列表区分显示（凭证页） | P1 | ⬜ | 列表只分 `isLoading` 与空数组（`credentials/page.tsx:116-118`），无错误分支。请求失败时显示为「尚未配置凭证」。 |

## 4. 设计

### 4.1 概念模型

- **凭证记录 `CredentialRecord`**（`crates/star-credential`，租户级）：id、tenant_id、user_id、provider、元数据、密文 `EncryptedBlob`、状态 `CredentialStatus`（Active、Deprecated、Revoked）、时间戳（`crates/star-credential/src/lib.rs:93-128`）。
- **API Key `ApiKey`**（`crates/domain-cli`）：provider、label、存储模式，以及密文或环境变量名（`crates/domain-cli/src/lib.rs:99-120`）。
- **CLI Profile `CliProfile`**（`crates/domain-cli`）：命令、参数、环境、worktree 绑定、可选的 API Key 引用（`crates/domain-cli/src/lib.rs:193-220`）。
- **Agent 绑定**：Agent 窗口标签（`CliTab`），由前端 Key 摘要的 `agent_id`、`cli_profile_id` 引用（`frontend/src/mocks/schemas/cli.ts:16-38`）。
- **浏览器凭证 `AgentCredential`**：按 agent 存于 localStorage，只含环境变量名（`frontend/src/lib/agent/credentials.ts:25-28`）。
- **审计事件 `CredentialAuditEvent`**：`credential_audit_event` 表（`crates/star-credential/src/db.rs:129`）。

目标设计只保留一个凭证存储。ADR-0051 决定 AI 凭证在 Agent 界面录入，并经 `star-credential` 加密。当前 Agent 弹窗（夹具）、设置页（页面状态）与 `domain-cli`（内存）三者互不相通，见 §6。

### 4.2 数据模型

| 实体 | 存储 | 关键字段 | 证据 | 现状 |
|---|---|---|---|---|
| credential | SQLite 表 `credential` | id、tenant_id、user_id、provider、metadata_json、encrypted_blob_json、status、created_at_ms、updated_at_ms、deprecated_at_ms、revoked_at_ms；索引 `(tenant_id, provider)` | `crates/star-credential/src/db.rs:107-126` | 🟡 表结构存在；运行路径无写入（`insert_credential` 仅测试调用，`db.rs:178`） |
| credential_audit_event | SQLite 追加表 | id、credential_id、tenant_id、user_id、event_type、event_at_ms、metadata_snapshot_json | `db.rs:129`，`list_audit_events` `:285` | 🟡 读路径可达（`api.rs:332-358`），写路径无生产调用方 |
| 凭证内存索引 | `CredentialManager.records`、`by_tenant_provider` | 完整记录与 (tenant, provider) → id | `crates/star-credential/src/lib.rs:170-177` | 🟡 唯一真实读写路径；进程重启即失 |
| API Key 内存表 | `CliService.api_keys` | `ApiKey` | `crates/domain-cli/src/lib.rs:507-511` | 🟡 注释标注 Phase 2 持久化未做（`:511`） |
| CLI Profile 内存表 | `CliService.profiles` | `CliProfile` | `crates/domain-cli/src/lib.rs:507-511` | 🟡 同上 |
| identity.credential | 目标统一表 | owner XOR、7 类型、RLS | `docs/data-design/ipa-detail/tables/identity_credential.md` | ⬜ 基线无 DDL |
| 前端 Key 摘要 | 夹具与页面状态 | `ApiKey`（`:16`）；请求体 `ApiKeyCreateRequest` 额外带 `secret?`（`:41-43`） | `frontend/src/mocks/schemas/cli.ts:16-44` | 🟡 类型存在；请求体的 secret 经 Next 路由原样回显（`route.ts:22`） |

字段要点：

- `CredentialRecord.encrypted_blob` 为 `EncryptedBlob`（含 DEK 引用、密文、tenant、密钥版本），定义于 `crates/domain-kms/src/lib.rs:123-143`。
- domain-cli 的 `ApiKey` 把密文以 base64（nonce 加 ciphertext）存于 `encrypted_value`，环境变量模式只存 `env_var_name`（`crates/domain-cli/src/lib.rs:99-120`，加密格式 `:648-664`）。
- 前端 `CliProfile` 含 `kind`（7 个取值）、`worktreeBinding`、`enabled`、`hasApiKey`（`frontend/src/mocks/schemas/cli.ts:4-14`）。领域侧 `CliKind` 为 6 个内置加 Custom（`crates/domain-cli/src/lib.rs:28-45`）。

### 4.3 接口

| 接口 | 位置 | 形态 | 现状 |
|---|---|---|---|
| `GET`、`POST /api/v2/credentials` | `crates/star-credential/src/api.rs:61-64`，handler `:182`、`:196` | axum，`Json` 请求与响应 | 🟡 已定义，未挂载 |
| `POST /api/v2/credentials/import`、`GET /api/v2/credentials/export` | `api.rs:65-66`，`:382`、`:433` | 批量导入导出，导出不含密文 | 🟡 已定义，未挂载 |
| `POST /api/v2/credentials/:id/rotate` | `api.rs:67`，`:255` | 轮换 | 🟡 已定义，未挂载；路径参数语法见 §6 G-06 |
| `POST /api/v2/credentials/:id/revoke` | `api.rs:68`，`:306` | 撤销 | 🟡 已定义，未挂载 |
| `POST /api/v2/credentials/:id/audit` | `api.rs:69`，`:332` | 审计查询，注册为 POST | 🟡 方法与前端 GET 不一致（`frontend/src/lib/api/credentials.ts:104-106`） |
| 前端客户端 `credentialsApi` | `frontend/src/lib/api/credentials.ts:78-117` | 调用 `/api/v2/*` | 🟡 无服务端对应：`frontend/src/app/api/v2` 不存在；MSW 处理器未注册该路径；`frontend/next.config.js` 的 rewrites 只代理 `/api/v1/*` |
| `GET`、`POST /api/api-keys` | `frontend/src/app/api/api-keys/route.ts:15-22` | Next 路由，GET 返回夹具，POST 回显请求体 | 🟡 夹具 |
| `DELETE /api/api-keys/:id` | `frontend/src/app/api/api-keys/[id]/route.ts:13` | Next 路由，返回 `{deleted:true}` | 🟡 不删除任何数据 |
| `GET`、`POST /api/cli-profiles` | `frontend/src/app/api/cli-profiles/route.ts:15-22` | Next 路由，GET 返回夹具，POST 回显请求体 | 🟡 夹具 |
| `PATCH`、`DELETE /api/cli-profiles/:id` | `frontend/src/app/api/cli-profiles/[id]/route.ts:13-22` | Next 路由，PATCH 回显合并结果 | 🟡 不持久化 |
| MSW 处理器 | `frontend/src/mocks/handlers/cli.ts:76-107`（secret 在 `:101-104` 被剔除） | MSW，仅在 mock 模式下拦截 | 🟡 mock 形态与 Next 路由行为不一致（见 4.5） |
| `CliAdapter` 端口 | `crates/domain-cli/src/lib.rs:475` | `invoke(profile, prompt, api_key)` | ⬜ 无实现 |
| `CliService` | `crates/domain-cli/src/lib.rs:507-631` | 加密添加 `:562`、环境变量添加 `:576`、列表 `:594`、解析 `:604`、删除 `:631`、Profile 增删改查 `:526-553` | 🟡 仅 crate 内与测试调用 |
| `KmsClient` 端口 | `crates/domain-kms/src/lib.rs:167-196` | 信封加密 | 🟡 仅 `LocalMockKms` 实现 |
| `KmsProvider` 端口 | `crates/domain-kms/src/provider_contract.rs:350` | provider 能力发现与操作 | ⬜ 生产实现无 |
| star-api-rest 路由 | `crates/star-api-rest/src/lib.rs` | 无 Key、Profile、凭证路由 | ⬜ |

### 4.4 状态机与关键流程

凭证状态（`CredentialStatus`，`crates/star-credential/src/lib.rs:120-128`）：

- Active 经 `rotate` 进入 Deprecated：`rotate` 在内存中把同一 tenant 与 provider 的 Active 记录改为 Deprecated 并记录时间（`lib.rs:343-356`），随后经 `store` 写入新的 Active 记录（`lib.rs:361`）。不改写 DB。
- Deprecated 不可取用：`retrieve` 在没有 Active 记录时返回 `Deprecated` 错误，不解密（`lib.rs:296-299`）。回退到弃用记录未实现。
- Active 或 Deprecated 经 `revoke` 进入 Revoked：内存中设置 `Revoked` 与 `revoked_at_ms`（`lib.rs:380-381`）。DB 同步失败时返回 `DbSyncFailed`，内存不回滚（`lib.rs:384-404`）。
- Revoked 不可取用：`retrieve` 在没有 Active 与 Deprecated 记录时返回 `Revoked` 错误（`lib.rs:300-301`）。HTTP 映射中 Revoked 与 Deprecated 均为 410（`crates/star-credential/src/api.rs:157-168`）。

流程：

1. 存储凭证 `store`（`lib.rs:202-256`）：序列化明文，KMS `generate_dek`，KMS `encrypt`，生成 id，写入内存索引。不写 SQLite，不写审计。
2. 轮换 `rotate`（`lib.rs:334-362`）：见上。同样只改内存，不写 SQLite，不写审计。
3. 取用凭证 `retrieve(tenant_id, provider)`（`lib.rs:260-330`）：按 (tenant, provider) 索引选取最新 Active 记录；无 Active 时返回弃用或撤销错误（`:265-308`）；命中后经 KMS `decrypt`（`lib.rs:321`）并反序列化明文，由调用方负责丢弃。该方法没有 HTTP 入口。
4. Agent 弹窗新增 Key（`frontend/src/components/agent-windows/AgentSettingsModal.tsx:194-226`）：校验 label；encrypted_rust 需 secret，environment_var 需变量名（`:195-206`）。组装含 Agent 绑定与 secret 的 `ApiKeyCreateRequest`（`:211-226`），POST `/api/api-keys`（`:138-152`），失效查询后重新 GET（`:118-130`）。GET 始终返回夹具，新增项不会出现在列表中。
5. 首次启动（`frontend/src/components/OnboardingGuard.tsx:55-150`）：拉取 CLI Profile（`:55-59`），逐个测试探测到的 Key（`runTests`），测试成功且用户选择了 Agent 的 Key 写入 environment_var 记录（`:116-150`，模式见 `:130`）。写入结果不落库。
6. CLI Profile 重命名与启停（`frontend/src/app/(app)/settings/cli-profiles/page.tsx:79`、`:106`）只改页面数组。刷新后恢复常量。
7. 凭证撤销（`frontend/src/app/(app)/settings/credentials/page.tsx:76-78`）：确认框后调用 `revokeMut`，成功后失效 `["credentials"]` 查询。

### 4.5 权限与安全

- **鉴权**：`star-credential` 路由无中间件（`crates/star-credential/src/api.rs:59-70`）。`star-api-rest` 的 `auth_layer_stub` 对所有路由 pass-through（`crates/star-api-rest/src/middleware/auth.rs:23-35`），且凭证路由不在其下挂载。设置页与 Agent 弹窗无权限判断。
- **租户**：`AppState.current_tenant_id` 为构造期固定值（`crates/star-credential/src/api.rs:30-36`）。`CredentialManager::list` 按 tenant 过滤（`lib.rs:410`）。`CliService` 没有租户维度（`crates/domain-cli/src/lib.rs:507-511`）。
- **加密**：star-credential 经 `KmsClient` 做信封加密（`lib.rs:214-226`）。domain-cli 使用 AES-256-GCM，主密钥由构造参数注入（`lib.rs:507-523`，注释 `:511` 为 Phase 2 接 KMS；`encrypt` `:648`，`decrypt` `:666`）。`LocalMockKms` 的主密钥启动时随机生成、不持久化（`crates/domain-kms/src/lib.rs:30-31`）。
- **明文边界**：`CredentialPlaintext` 可序列化（`crates/star-credential/src/lib.rs:131-140`），只用于 KMS 加密前。错误映射不带凭证内容（`crates/star-credential/src/api.rs:157-168`）。
- **回显**：Next 路由 POST 原样返回请求体，其中含 `secret`（`frontend/src/app/api/api-keys/route.ts:22`）。MSW 处理器剔除了 secret（`frontend/src/mocks/handlers/cli.ts:101-104`）。MSW 仅在 `NEXT_PUBLIC_API_MOCKING=enabled` 时启动（`frontend/src/instrumentation.ts:9-15`）；未启用时请求直达 Next 路由，回显生效。两条路径行为不一致。
- **输入控件**：Key 与 secret 输入使用 `type="password"`（`api-keys/page.tsx:165`，`credentials/page.tsx:215`、`:254`）。
- **审计**：读路径存在（`crates/star-credential/src/api.rs:332-358`），写路径无生产调用方（`crates/star-credential/src/db.rs:261`，仅测试）。
- **浏览器存储**：`AgentCredentialStore` 使用 localStorage，键前缀 `star-agent-cred:`（`frontend/src/lib/agent/credentials.ts:25`），只存环境变量名。`CredentialTab` 注释称由 KMS 加密（`frontend/src/components/agent/CredentialTab.tsx:166`），与实际 localStorage 存储不符。
- **环境变量**：`CliService::add_env_var_key` 添加时检查变量存在，不读取其值（`crates/domain-cli/src/lib.rs:576-592`）。

### 4.6 依赖关系

- `crates/star-credential` 依赖 `crates/domain-kms`（`crates/star-credential/Cargo.toml:22`；`src/lib.rs:24` 引入 `KmsClient`、`LocalMockKms`、`EncryptedBlob`）。依赖 axum 0.8（`Cargo.toml:19`）与 rusqlite 0.41 bundled（`Cargo.toml:20`）。
- `crates/domain-cli` 依赖 aes-gcm、base64、rand（`crates/domain-cli/Cargo.toml:26-28`）。`crates/star-api-rest` 依赖它（`crates/star-api-rest/Cargo.toml:81`），但只用于 `HermesError` 映射（`crates/star-api-rest/src/error.rs:513-527`）。
- `crates/domain-kms` 被 `crates/platform-messaging-runtime` 引用（`crates/platform-messaging-runtime/src/lib.rs:194`，取 KeyId、KmsClient、KmsMode、TenantId）。
- `crates/domain-identity` 的 `Credential`（`crates/domain-identity/src/lib.rs:240-257`）与 F19 无调用关系。
- 前端入口：用户菜单（`frontend/src/components/UserMenu.tsx:219`、`:231`）与设置导航深链（`frontend/src/app/(app)/settings/page.tsx:241-246`）进入三个子页。Agent 窗口 `frontend/src/app/(app)/agent-windows/page.tsx:129`、`:155` 挂载 `WindowsTabBar` 与 `AgentSettingsModal`。
- 凭证页通过 `frontend/src/lib/hooks/use-credentials.ts` 的 React Query 包装调用 `credentialsApi`（`frontend/src/app/(app)/settings/credentials/page.tsx:29`）。
- 上游设计：ADR-0051（凭证分工）；F17（设置导航、MCP 认证）。

### 4.7 页面设计

本节三个路由共用 `(app)` 布局。布局区域：

- 顶栏：`AppHeader`，76px，sticky（`frontend/src/components/AppHeader.tsx:63-66`），由 `frontend/src/components/AppShell.tsx:48-50` 挂载。
- 侧栏：AppShell 不提供左侧栏（`AppShell.tsx:31-79`）。设置导航只在 `/settings` 主页面（`frontend/src/app/(app)/settings/page.tsx:63-64`）。三个子页没有左侧导航。
- 主区：`frontend/src/components/AppShell.tsx:57-73`。`/settings` 在全高前缀列表中（`frontend/src/app/(app)/layout.tsx:32`），内容自管 padding。布局入口为 `frontend/src/app/(app)/layout.tsx:49`。
- 右侧栏：`RightChatRail`（`AppShell.tsx:77`；`frontend/src/components/chat/RightChatRail.tsx:29`，fixed 贴右，`:96`）。
- 底栏：无。

### 4.7.1 /settings/api-keys

- 文件：`frontend/src/app/(app)/settings/api-keys/page.tsx`
- 布局：见上。
- 组件树：`ApiKeysPage`（`:44`）→ `PageHeader`（`:81`，`frontend/src/components/PageHeader.tsx:6`）→ 存储模式说明两卡 → 添加表单（`:118`）→ 「已配置 Keys」列表（`:202-240`，`:209` map）→ 安全说明（`:252-260`）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 进入页面 | 列出两条示例（`:28-31`，`:46`） | 🟡 示例数据冒充真实数据，无未接入提示 |
| 加载 | 进入页面 | 无请求，无加载态 | ⬜ |
| 空 | 本地数组清空 | 「暂无 API Key」（`:205`） | 🟡 刷新后恢复示例，不会真实为空 |
| 错误 | 保存或删除失败 | 无请求，无错误分支 | ⬜ |
| 未授权 | 无权限用户访问 | 无判断 | ⬜ |
| 未接入 | 后端未接通 | 无横幅 | ⬜ |
| 禁用 | label 或 secret、变量名为空 | 保存按钮禁用（`:191`） | ✅ |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 新 API Key | 无 | 展开表单（`:86-87`，`:118`） | 无 | ✅ |
| 选择存储模式 | 表单展开 | 切换 encrypted_rust 与 environment_var（`:149`） | 无 | ✅ |
| 保存 | 必填项非空（`:191`） | 追加到本地数组（`:59-75`） | 无，不调用 `/api/api-keys` | 🟡 仅页面内存，刷新即失 |
| 取消 | 无 | 关闭表单（`:188`） | 无 | ✅ |
| 显示或隐藏预览 | encrypted_rust 条目 | 切换掩码（`:234`） | 无 | ✅ |
| 删除 | 条目存在 | 从本地数组移除（`:238`） | 无，不调用 DELETE | 🟡 仅页面内存 |

- 数据：本地 `useState<ApiKey[]>(INITIAL)`（`:46`）。来源为页面常量（`:28-31`）。字段为 id、provider、label、mode、preview、envVarName、createdAt、lastUsedAt。无 React Query。
- 与文档设计的差距：
  - FR-19-01、FR-19-02：页面不入库，明文只在本地状态（`:59-75`）。
  - FR-19-03：新增与删除不调用接口。
  - FR-19-08：Provider 选项 8 项（`:33-42`），与后端枚举不一致。
  - FR-19-09：模式选择有界面，但后端模型未接入运行路径。
  - FR-19-10：本页不支持绑定 Agent 或 Profile，绑定只在 Agent 弹窗中。

### 4.7.2 /settings/cli-profiles

- 文件：`frontend/src/app/(app)/settings/cli-profiles/page.tsx`
- 布局：见上。
- 组件树：`CliProfilesPage`（`:38`）→ `PageHeader`（`:49-56`，「新 Profile」按钮 `:53`）→ 内置区（`:60-64`）→ 卡片（名称与内联重命名 `:76-99`，命令与参数 `:100-102`，启停 `:105-110`）→ 自定义区（`:117-121`）→ 使用说明（`:131`，链接 `/settings/api-keys`）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 进入页面 | 6 个内置卡片（`:29-36`） | 🟡 常量数据，无未接入提示 |
| 加载 | 进入页面 | 无请求 | ⬜ |
| 空 | 自定义区 | 固定「自定义 Profiles (0)」（`:119-121`） | 🟡 固定文案 |
| 错误 | 保存失败 | 无请求 | ⬜ |
| 未授权 | 无权限用户 | 无判断 | ⬜ |
| 未接入 | 后端未接通 | 无横幅 | ⬜ |
| 禁用 | Profile 已禁用 | 卡片半透明（`:67`），按钮显示「已禁用」（`:109`） | ✅ |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 新 Profile | 无 | 按钮无处理函数（`:53`） | 无 | ⬜ |
| 编辑名称 | 点击编辑图标（`:97`） | 内联输入，Enter 提交（`:77-82`） | 无 | 🟡 仅页面内存 |
| 启停 | 无 | 切换 `enabled`（`:106`） | 无 | 🟡 仅页面内存 |
| 查看 Key 状态 | 无 | 显示 `hasApiKey` 圆点（`:96`） | 无 | ✅ |

- 数据：页面常量 `PROFILES`（`:29-36`），字段 id、name、kind（"cli" 或 "api"）、command、args、env、worktreeBinding、enabled、hasApiKey。
- 与文档设计的差距：
  - FR-19-11：不持久化。
  - FR-19-12：不能新建、不能删除。
  - FR-19-10：`hasApiKey` 与 Key 记录未联动，是静态布尔值。
  - kind 词表与 `frontend/src/mocks/schemas/cli.ts:4-14`、`crates/domain-cli/src/lib.rs:28` 三处不一致。示例 command 与夹具也不同（`provider-a.example.invalid` 对 `api.openclaw.dev`）。

### 4.7.3 /settings/credentials

- 文件：`frontend/src/app/(app)/settings/credentials/page.tsx`
- 布局：见上。
- 组件树：`CredentialsPage`（`:28`）→ `PageHeader`（`:83`，「新增凭证」`:88-89`）→ Provider 卡片组（`:99`，`PROVIDERS` 见 `:26`）→ 「当前凭证列表」（`:116-124`，行操作 `:152`、`:158`、`:165`）→ 新增表单（`:187` provider 选择，`:215` 密码框，创建 `:223`）→ 轮换弹层（`:234-266`）→ `AuditLogView`（`:273`，定义 `:278`）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 请求成功 | 列表（`:122`） | 🟡 请求的接口未服务，正常态不可达 |
| 加载 | 请求进行中 | 「加载中…」（`:116`） | 🟡 呈现存在，数据源不可达 |
| 空 | 列表为空或请求失败 | 「尚未配置凭证」（`:118`） | 🟡 失败与空不区分 |
| 错误 | 请求失败 | 无分支 | ⬜ |
| 未授权 | 无权限用户 | 无判断 | ⬜ |
| 未接入 | 后端未接通 | 无横幅，页面呈现为可用 | ⬜ |
| 禁用 | 创建条件不满足或请求进行中 | 创建按钮禁用（`:223`） | ✅ |

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 新增凭证 | 无 | 展开表单（`:88-89`） | 无 | ✅ |
| 创建 | display_name 与 secret 非空（`:223`） | 调用 `onCreate` | POST `/api/v2/credentials`，无服务端 | ⬜ |
| 轮换 | 选择行（`:158`） | 打开弹层（`:234`），提交（`:262`） | POST `/api/v2/credentials/:id/rotate`，无服务端 | ⬜ |
| 撤销 | 确认框（`:77`） | 调用 `revokeMut` | POST `/api/v2/credentials/:id/revoke`，无服务端 | ⬜ |
| 审计 | 选择行（`:152`） | 打开 `AuditLogView`（`:278`） | GET `/api/v2/credentials/:id/audit`，方法与服务端 POST 不一致 | ⬜ |

- 入口：无（FR-19-24）。只能直接输入 URL。
- 数据：`useCredentials()`（`:29`）→ `credentialsApi.list`（`frontend/src/lib/api/credentials.ts:80-84`）→ `/api/v2/credentials`。没有 MSW 处理器，没有 Next 路由，`next.config.js` 不代理该路径。字段对应后端 `CredentialView`（`crates/star-credential/src/api.rs:100`）。
- 与文档设计的差距：
  - FR-19-03、FR-19-22：接口无服务端。
  - FR-19-24：无导航入口。
  - FR-19-25：错误与空不区分（`:116-118`）。
  - FR-19-08：Provider 选项 5 项（`:26`），后端 9 项。
  - 页面无测试（见 §7）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 设置页 API Keys | `frontend/src/app/(app)/settings/api-keys/page.tsx` | 🟡 | `:28-31` 常量，`:59-75` 本地保存，`:238` 本地删除 |
| 设置页 CLI Profiles | `frontend/src/app/(app)/settings/cli-profiles/page.tsx` | 🟡 | `:29-36` 常量，`:53` 无处理，`:106` 本地启停 |
| 设置页 凭证管理 | `frontend/src/app/(app)/settings/credentials/page.tsx` | 🟡 | `:29` 调用 hook，`:116-118` 无错误分支 |
| Next 路由 API Keys | `frontend/src/app/api/api-keys/route.ts`、`[id]/route.ts` | 🟡 | `route.ts:15-22` 夹具与回显，`[id]/route.ts:13` 假删除 |
| Next 路由 CLI Profiles | `frontend/src/app/api/cli-profiles/route.ts`、`[id]/route.ts` | 🟡 | `route.ts:15-22`，`[id]/route.ts:13-22` |
| MSW 处理器 | `frontend/src/mocks/handlers/cli.ts` | 🟡 | `:78-107`，`:101-104` 剔除 secret |
| 前端 Key 与 Profile 类型 | `frontend/src/mocks/schemas/cli.ts` | ✅ | `:4-14`、`:16-44`，类型守卫 `:69`、`:86` |
| 凭证客户端与 hook | `frontend/src/lib/api/credentials.ts`、`frontend/src/lib/hooks/use-credentials.ts` | 🟡 | `credentials.ts:6`、`:78-117`，服务端不存在 |
| Agent 弹窗 | `frontend/src/components/agent-windows/AgentSettingsModal.tsx` | 🟡 | `:68`、`:118-130`、`:138-165`、`:194-226` |
| 齿轮入口 | `frontend/src/components/agent-windows/WindowsTabBar.tsx` | ✅ | `:92-103` |
| Agent 窗口页挂载 | `frontend/src/app/(app)/agent-windows/page.tsx` | ✅ | `:12`、`:129`、`:155` |
| 首次启动探测 | `frontend/src/components/OnboardingGuard.tsx` | 🟡 | `:55-59`、`:116-150`，写入夹具 |
| 浏览器凭证 store | `frontend/src/lib/agent/credentials.ts` | 🟡 | `:25`、`:28`、`:124`，无挂载的消费者 |
| 凭证 Tab 组件 | `frontend/src/components/agent/CredentialTab.tsx` | 🟡 | `:50-53`，全仓库无引用 |
| KMS hook 与 mock | `frontend/src/hooks/useKms.ts`、`frontend/src/mocks/handlers/kms.ts` | 🟡 | `useKms.ts:27`，`handlers/index.ts:28`、`:49`，无页面消费 |
| 设置导航与深链 | `frontend/src/app/(app)/settings/page.tsx` | ✅ | `:63-64`，`:241-246` |
| 用户菜单入口 | `frontend/src/components/UserMenu.tsx` | ✅ | `:219`、`:231` |
| star-credential 核心 | `crates/star-credential/src/lib.rs` | 🟡 | `:30-50`，`:93-128`，`:202-256`，`:260`，`:334`，`:372-407`，`:410` |
| star-credential API | `crates/star-credential/src/api.rs` | 🟡 | `:59-70`，`:157-168`，`:332-358`，未挂载 |
| star-credential DB | `crates/star-credential/src/db.rs` | 🟡 | `:84`、`:94`、`:107-126`、`:129`、`:178`（仅测试）、`:261`（仅测试）、`:285` |
| domain-cli 模型与服务 | `crates/domain-cli/src/lib.rs` | 🟡 | `:28-45`、`:80-120`、`:193-220`、`:475`（无实现）、`:507-631`、`:648-690` |
| domain-kms | `crates/domain-kms/src/lib.rs` | 🟡 | `:102-143`、`:167-196`、`:213-220`、`:239`、`:279`、`:430-460` |
| KMS provider 契约 | `crates/domain-kms/src/provider_contract.rs` | 🟡 | `:350`、`:399`，生产实现无 |
| domain-identity Credential | `crates/domain-identity/src/lib.rs` | 🟡 | `:239-279`，仅登录凭证类型，与 F19 无调用 |
| REST 鉴权 stub | `crates/star-api-rest/src/middleware/auth.rs` | 🟡 | `:23-35` pass-through，范围外 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| G-01 凭证服务未挂载（FR-19-22）：`star-credential` 与 `domain-cli` 的路由和服务无调用方 | 三个设置页与 Agent 弹窗的写入请求无处理，数据不可能持久 | 在 `crates/star-api-rest` 或统一后端挂载 `star-credential` 的 router，注入 `CredentialManager` 与 `CredentialDb::open` |
| G-02 页面数据为常量或夹具（FR-19-02、FR-19-03）：三页与 Next 路由不读写真实数据 | 示例数据冒充真实配置，用户以为已保存 | 接入 React Query 与后端接口，删除页面常量与夹具路由，无后端时显示未接入横幅 |
| G-03 Next 路由回显 secret（FR-19-16，`frontend/src/app/api/api-keys/route.ts:22`） | 明文 Key 经响应体外泄，与 MSW 行为相反 | 删除 POST 回显，只返回摘要；路由测试断言响应不含 secret |
| G-04 写入只到内存（FR-19-01、FR-19-06）：`store` 不调用 `insert_credential`（`lib.rs:246`） | 重启丢失全部凭证，表结构无数据 | `store`、`rotate`、`revoke`、`retrieve` 在同一事务写入 `credential` 与 `credential_audit_event` |
| G-05 审计无写入方（FR-19-06）：`append_audit_event` 仅测试调用（`db.rs:261`） | 审计查询恒为空，spec 的 INV-KMS-04（append-only 审计）不满足 | 在四个操作路径中追加审计事件，含操作者与时间 |
| G-06 路由与方法不一致（FR-19-03）：审计在服务端为 POST（`api.rs:69`），客户端为 GET（`credentials.ts:104-106`）；路径参数写作 `:id`（`api.rs:61-69`） | 调用失败；axum 0.8 的路径参数语法为 ❓（需构建 router 实测） | 统一方法为 GET；路径参数按 axum 0.8 语法（`{id}`）书写，并加 router 构造测试 |
| G-07 Provider 词表不一致（FR-19-08）：UI 5 项，后端 9 项，Agent 弹窗含 minimax，后端无 minimax | 四个必备 LLM 中 minimax 无法入库 | 统一 Provider 词表，后端增加 minimax 或建立明确映射 |
| G-08 租户来源为构造期常量（FR-19-07、FR-19-21，`api.rs:30-36`） | 凭证可能跨租户读写 | 从 ActorContext 或 JWT 取 tenant_id 与 user_id，`list` 与 `retrieve` 强制校验 |
| G-09 无鉴权（FR-19-22）：凭证路由无中间件，`auth_layer_stub` 为 pass-through | 任何请求可增删凭证 | 为凭证路由接入真实鉴权与 permission 检查，禁止匿名访问 |
| G-10 三套加密模型并存：`EncryptedBlob`（KMS）、domain-cli AES 主密钥（构造参数）、目标 `KmsKey` 与 `SecretResolver`（spec，未实现） | 加密策略不统一，主密钥来源未定义 | 统一到 `KmsClient`，domain-cli 复用 KMS 端口，主密钥不由构造参数直接传入 |
| G-11 生产 KMS 适配器缺失（FR-19-18）：`KmsProvider` 只有测试实现 | 只能用 `LocalMockKms`，密钥随进程重启失效 | 按 `KmsProvider` 契约实现 Vault 与 AWS KMS 适配器。真实 endpoint 与凭证为外部前提 |
| G-12 domain-cli 内存存储（FR-19-11、FR-19-12）：`CliService` 用 HashMap（`lib.rs:507-511`） | 重启丢失 Profile 与 Key | 迁移到持久化存储，Key 只保存密文 |
| G-13 绑定模型不一致（FR-19-10）：前端 Key 含 agent_id、cli_profile_id，领域侧 Profile 指向 Key（`lib.rs:210`） | 同一个 Key 在不同界面显示不同绑定 | 定义单一绑定关系（以 Profile 或 Agent 为主），前后端共用 |
| G-14 CredentialTab 与 AgentCredentialStore 未挂载且与 ADR-0051 不符（`frontend/src/components/agent/CredentialTab.tsx:166`） | 若挂载，AI 凭证将以 localStorage 形式存放 | 挂载前改为经 star-credential 存储，或删除 |
| G-15 运行时取用缺失（FR-19-15）：`resolve_key` 只被测试调用，`CliAdapter` 无实现 | Agent 无法使用已录入的 Key | 在 Agent 运行时的 CLI 与 API 适配器中按 Profile 解析 Key 并注入 |
| G-16 「新 Profile」按钮无效（`cli-profiles/page.tsx:53`） | 用户无法创建自定义 Profile | 接入创建表单与后端接口 |
| G-17 错误态缺失（FR-19-25，`credentials/page.tsx:116-118`） | 请求失败显示为空，误导用户 | 区分 `isError`，显示错误与重试 |
| G-18 请求不带 tenant（`frontend/src/mocks/schemas/cli.ts:16-38`；`AgentSettingsModal.tsx:98` 的 `tenantId` 未进入请求体） | REQ-SEC-001 的租户隔离无法在接口层实现 | 请求由服务端从身份推导租户，不由前端提交 |
| G-19 identity.credential 无 DDL（FR-19-20） | 统一凭证表只停留在设计 | 按 `identity_credential.md` 编写迁移并接入 RLS |
| G-20 KmsKey 聚合与 spec 不符（FR-19-19）：spec 的 KmsKey、SecretString、SecretResolver 无代码 | 密钥生命周期与轮换策略无实现 | 对照 spec 决定保留或修订；若保留，补充聚合与端口 |
| G-21 设置入口不完整（FR-19-24）：`/settings/credentials` 无导航项 | 凭证管理页无法从界面发现 | 在设置导航与用户菜单增加入口 |
| G-22 首次启动与 ADR-0042 不一致（FR-19-14）：ADR 要求 encrypted_rust 存储（`docs/architecture/2026-08-26-upgrade/adr/0042-onboarding-first-run.md` §2），代码写入 environment_var（`frontend/src/components/OnboardingGuard.tsx:130`）。审计 POST `/api/audit/onboarding-failed` 只有 MSW 处理器（`frontend/src/mocks/handlers/audit.ts:32`），无 Next 路由与 Rust 路由，失败回退 localStorage（`frontend/src/lib/onboarding/retry.ts:210-225`）。IDE-residual 探测为 mock（`frontend/src/lib/onboarding/scanner.ts:7`） | 首次启动保存的 Key 不加密；审计不进入后端 | 按 ADR-0042 统一为 encrypted_rust；实现后端审计路由（ADR-0043）；IDE-residual 接入真实探测，或在界面标注未接入 |

## 7. 验收与测试

已存在的测试：

- `frontend/src/app/(app)/__tests__/panels.test.tsx:148-152`：深链 `?tab=apikeys` 渲染 `settings-panel-apikeys`。验证导航，不验证数据。
- `frontend/src/app/(app)/agent-windows/page.test.tsx`（6 个测试）：齿轮打开弹窗（`:78`）、必填校验（`:111`）、encrypted_rust 提交时 POST `/api/api-keys` 携带 agent_id、cli_profile_id、agent_kind（`:140-180`）。验证请求体与前端校验，请求目标为夹具。
- `frontend/src/lib/api/__tests__/credentials.test.ts`（6 个测试）：`credentialsApi` 的 URL 与方法。验证客户端，不验证服务端。
- `frontend/src/lib/agent/__tests__/credentials.test.ts`（8 个测试）：`AgentCredentialStore` 的 CRUD 与单例（`:119`）。验证 localStorage 行为。
- `frontend/src/lib/onboarding/onboarding.test.ts`（11 个测试）：首次启动流程。
- `crates/star-credential/src/tests.rs`（8）、`src/api.rs`（6，直接调用 handler，含 import 与 export）、`src/db.rs`（3）、`src/account_switcher.rs`（8），共 25 个测试函数（按 `#[test]` 属性计数）。
- `crates/domain-cli/src/lib.rs:730-960`（20 个测试）：AES-256-GCM 往返（`:849`）、不同 nonce（`:859`）、错误密钥失败（`:868`）、环境变量缺失（`:912`）、Profile 与 Key 的 CRUD（`:876-917`）。`crates/domain-cli/tests/hermes_mock_contract.rs`（11）为 Hermes 客户端契约，不属于 F19 的主路径。
- `crates/domain-kms/src/lib.rs:430-460`（3）、`profile.rs`（2）、`provider_contract.rs`（8）、`transcript_envelope.rs`（8）：LocalMockKms 往返、租户隔离、健康检查，以及 provider 契约的测试实现。

已验证的行为：加密往返、租户过滤、撤销标记、摘要视图、LocalMockKms 的租户隔离、夹具路由的请求形状。

未验证的行为（基线中无测试）：

- 三个设置页没有测试文件（`git ls-tree` 在 `frontend/src/app/(app)/settings/` 下仅有 advanced 与 developer 的测试）。
- 没有任何测试经过 `/api/v2/credentials` 的真实服务端（router 未挂载）。
- 没有测试证明 `store` 写入 SQLite，或重启后数据保留。
- 没有审计写入的生产路径测试。
- 没有测试断言 Next 路由不回显 secret。
- 没有错误态与未授权态测试。
- 没有 e2e 引用 `api-keys`、`cli-profiles` 或 `settings/credentials`（`git grep` 无结果）。
- axum 0.8 下 `:id` 路径参数的行为为 ❓，需构建 `router()` 实测（`crates/star-credential/Cargo.toml:19` 为 axum 0.8）。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-kms-spec.md`（Draft v0.1） | KmsKey 聚合、SecretString、KmsCommandPort 与 KmsQueryPort、SecretResolver、INV-KMS-01 至 04、风险表 | 代码 `crates/domain-kms/src/lib.rs:18-24` 的 INV-KMS-01 至 05 含义与 spec 不同（如 INV-KMS-04 在代码中为轮换周期）。spec 的 KmsKey、SecretString、SecretResolver 在基线无对应类型 | 作为目标模型保留；现状按代码标注（FR-19-19、G-20）；INV 编号以代码为准，冲突记录于此 |
| `docs/specs/domain-identity-spec.md`（Draft v0.1） | Credential 类型（Password、APIKey、OAuthToken）、只存 hash 的规则 | spec 的 INV-ID-02 为凭证不存明文，代码 `crates/domain-identity/src/lib.rs:16-17` 的 INV-ID-02 为 Device 三重绑定；两者编号冲突 | 登录凭证不属于 F19，列入范围外；代码类型仅作边界说明 |
| `docs/architecture/2026-08-26-upgrade/adr/0051-credential-ux-routing.md`（Accepted v1.0） | AI 凭证在 Agent 界面录入、其他凭证在设置界面录入；经 star-credential KMS 加密；per-agent 与 per-tenant 隔离 | 基线中 AI 凭证同时出现在设置页（夹具）与 Agent 弹窗（夹具），两者都不经 star-credential | 采纳为目标设计，即最新已接受的决策；现状按代码标注 |
| `docs/data-design/ipa-detail/tables/identity_credential.md`（T43） | identity.credential 的 7 类型、owner XOR、pgcrypto 加密、RLS | 基线 `db/migrations/` 无对应 DDL；star-credential 的 `credential` 表列集不同（`crates/star-credential/src/db.rs:107-119`） | 目标表，标 ⬜（FR-19-20、G-19） |
| `docs/features/F17-settings-capabilities.md` | FR-17-47 深链、FR-17-18 MCP 认证、§6 本地明文凭证缺口 | F17 对 FR-17-47 标 ✅，只表示路由存在；本页面数据为夹具，不能据此标为已持久化 | F19 对同一页面标 🟡；FR-17-18 与 MCP 明文保存留在 F17 |
| `docs/reports/STAR-P4-CREDENTIAL-INVENTORY.md` | 外部凭证的 mock 备选状态，KMS 真凭证阻塞 | 报告列 LocalMockKms 为已实装，与 `KmsProvider` 适配器 ⬜ 一致 | 只用于 G-11 的阻塞事实；其余条目（CI、Runner）不属于 F19 |
| `docs/architecture/2026-08-26-upgrade/adr/0042-onboarding-first-run.md`（Draft v0.1） | 3 个探测器（localStorage `star:api-keys`、env-var-hint、IDE-residual）；5 次重试与 3-6-12-24-48s 退避；失败上报与解决步骤；审计写入；存储沿用 encrypted_rust 与 `/api/api-keys` | 存储模式：ADR 为 encrypted_rust，代码为 environment_var（`OnboardingGuard.tsx:130`）；IDE-residual 为 mock，全部 4xx（`scanner.ts:7`）；审计端点只有 MSW 处理器（`mocks/handlers/audit.ts:32`），失败回退 localStorage（`retry.ts:224-225`） | 作为目标设计保留；现状按代码标注（FR-19-14、G-22） |
| `db/migrations/2026-10-28-w16-device-auth.sql` | 读取了 DDL 清单 | 只含 OAuth 设备注册与绑定表，与凭证存储无关 | 排除，不作为证据 |
| 开发者 API spec（`crates/star-api-rest/src/middleware/auth.rs:7` 引用的 spec §5.1、§6 G-09） | 不适用 | 基线中该路径不存在（`git ls-tree` 无匹配） | 入站 Key 鉴权归范围外，状态 ❓ |
| 代码（前端页面、路由、组件、mocks、crates） | 全部事实来源 | — | 现状以代码为准 |
