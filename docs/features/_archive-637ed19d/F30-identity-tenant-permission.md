# F30 身份、租户与权限

> 状态摘要: 生产二进制当前实际生效的是 Google OIDC 登录 (签发 Star JWT)、以配置邮箱全等判定的单一管理员门禁、业务写接口的设备绑定吊销检查, 以及按 JWT `scope` 精确匹配的业务接口鉴权。Tenant、Permission、Identity 三个领域 crate 只有内存版领域服务, 未接入 REST 路由或持久化路径; MFA、Argon2id、SecurityPolicy 冷却、`X-Tenant-Id` 校验均未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

为 Star 平台提供用户与设备身份 (User、Device、DeviceBinding)、租户边界 (Tenant、TenantPolicy、SecurityPolicy、ProviderDataBoundary) 与授权模型 (Role、PermissionScheme、授权判定)。目标是每个请求携带 `tenant_id`、跨租户访问被拒绝、设备吊销立即生效、受保护动作需要二次验证, 且授权判定在应用层执行。

### 1.2 范围内 / 范围外

范围内:
- 用户登录与身份回显: Google OIDC 登录、Star JWT 签发、`/api/v1/auth/me`、管理员门禁。
- 设备身份: 设备注册挑战与吊销端点 (定义存在, 生产未挂载)、设备绑定存储与吊销检查。
- 租户与权限的领域模型及其前端页面 `/tenant`、`/permission`。
- 前端页面 `/identity`、`/admin`、`/permission`、`/tenant`。

范围外:
- API Key 与凭据管理, 归属 F19 (凭据与 API Key 管理; 该功能文档在基线 637ed19d 中不存在)。
- `/settings` 页面本身, 归属 F17 (`docs/features/F17-settings-capabilities.md`); 本文件只记录其中嵌入的身份面板。
- 工作项、Worktree、Run 等业务域的功能语义, 仅记录其对授权的依赖。

## 2. 用户与场景

| 角色 | 主要场景 | 现状 |
|---|---|---|
| 平台管理员 (配置邮箱对应的 Google 账号) | 登录后进入 `/admin` 查看认证服务状态 | ✅ 登录与门禁可用 (`crates/star-api-rest/src/auth/google.rs:410-427`) |
| 普通登录用户 (Google 账号) | 登录、查看自身身份 | ✅ 登录可用; 角色为 `user` (`crates/star-api-rest/src/auth/google.rs:265-271`) |
| 设备 (本地运行环境、CLI) | 调用共享写接口时携带设备上下文, 被吊销后被拒绝 | 🟡 吊销检查已接入提取器 (`crates/star-api-rest/src/auth/oauth/middleware.rs:253-276`); 注册与吊销端点未挂载到生产二进制 |
| 租户管理员 | 查看租户列表、修改 SecurityPolicy | 🟡 领域服务存在但无 REST 路由; 前端 store 数据为空 |
| 项目管理员 | 授予项目角色、配置权限方案 | 🟡 领域服务存在; 仅 `permission.project_role_binding` 表与一处读取路径存在 |
| Agent (本地 Runtime) | 以 `agent` 角色受策略约束地执行 | ⬜ 启动时的 Agent 角色校验未实现 |

## 3. 需求

优先级约定: P0 = 安全边界或门禁; P1 = 主流程; P2 = 增强或后续。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-30-01 | Google ID token 经 JWKS 验签后换取 Star JWT, 要求 `email_verified` 为 true | P0 | ✅ | `crates/star-api-rest/src/auth/google.rs:251` (`email_verified` 检查); `:295-334` (`login_handler`) |
| FR-30-02 | 当前身份回显 `GET /api/v1/auth/me` | P1 | ✅ | `crates/star-api-rest/src/auth/google.rs:399-407` (`me_handler`); `:432-437` (router) |
| FR-30-03 | 管理后台状态仅 `admin` 角色可读 | P0 | ✅ | `crates/star-api-rest/src/auth/google.rs:410-427` (`admin_status_handler`); `:414` (`require_role(&user, "admin")`) |
| FR-30-04 | 管理员由配置邮箱判定, 比较不区分大小写 | P1 | ✅ | `crates/star-api-rest/src/auth/google.rs:82` (`DEFAULT_ADMIN_EMAIL`); `:103-106` (`STAR_ADMIN_EMAIL`); `:265-271` (`roles_for_email`) |
| FR-30-05 | Tenant 由 `domain-tenant` 颁发 (UUIDv7), 用户归属真实租户 | P0 | 🟡 | Google 用户全部落到占位租户: `crates/star-api-rest/src/auth/google.rs:66`, `:73-74`, `:312`; `domain-tenant` 仅内存服务 (`crates/domain-tenant/src/lib.rs`); UUIDv7 生成 ❓ |
| FR-30-06 | JWT 携带非空 `tenant_id` claim | P0 | ✅ | `crates/star-api-rest/src/auth/google.rs:364`; `crates/star-api-rest/src/auth/oauth/middleware.rs:192`, `:246` (非空校验) |
| FR-30-07 | 请求 `X-Tenant-Id` 与 JWT `tenant_id` 必须一致 | P0 | ⬜ | `crates/star-api-rest/src` 下无 `X-Tenant-Id` 校验 (grep 无结果); 前端 ARG 客户端发送该 header: `frontend/src/lib/arg/api.ts:134`, 服务端未比对 |
| FR-30-08 | 设备注册: challenge 与 proof-of-possession enrollment | P1 | 🟡 | 端点定义 `crates/star-api-rest/src/auth/oauth/device_enrollment.rs:83-88`; 挂载仅在 `crates/star-api-rest/src/lib.rs:333-341` (`build_oauth_router`), 生产 `crates/star-api-rest/src/main.rs` 未调用 |
| FR-30-09 | 设备绑定三重绑定 tenant + user + project | P0 | 🟡 | PG 表 `oauth_device_bindings` 以 tenant 与 device 为键, 无 project 列 (`db/migrations/2026-10-28-w16-device-auth.sql`, 列定义 ❓ 行号未核实); 领域 `DeviceBinding` 含 `project_id` 但无持久化路径 |
| FR-30-10 | 吊销设备后, 其设备上下文的请求立即被拒绝 | P0 | ✅ | 提取器检查: `crates/star-api-rest/src/auth/oauth/middleware.rs:253-276` (`is_active` 为假时返回 `device binding revoked`, `:274`); 查询过滤 `crates/star-pg-adapter/src/repository/device_bindings.rs:310-330` (`status='active' AND revoked_at IS NULL`); 业务路由使用提取器: `crates/star-api-rest/src/group_api.rs:791` (`resolve_worktree_context`) |
| FR-30-11 | 设备吊销端点 `POST /oauth/device/{device_id}/revoke` | P0 | 🟡 | 路由定义 `crates/star-api-rest/src/auth/oauth/device_enrollment.rs:87`; 存储实现 `crates/star-pg-adapter/src/repository/device_bindings.rs:341-377` (置 `status='revoked'`, `generation+1`, 吊销 refresh token); 生产未挂载 |
| FR-30-12 | Credential 不存明文, 采用 Argon2id 哈希或 Credential Broker | P0 | ⬜ | `crates/` 中无 `argon2` 引用 (grep 无结果); OAuth client secret 为占位比对 `crates/star-api-rest/src/auth/oauth/handlers.rs:314` (注释 "hash 比对 placeholder") |
| FR-30-13 | MFA: TOTP 验证, `amr` 含 `mfa:*` | P1 | ⬜ | `crates/domain-identity/src/lib.rs` 仅有 `mfa_enabled` 与 `mfa_secret_ref` 字段 (行号 ❓), 无验证逻辑 |
| FR-30-14 | 密码登录、logout、受保护动作需要 2FA | P0 | ⬜ | Google 之外无登录路径; OAuth token 端点定义存在但未挂载 (`crates/star-api-rest/src/lib.rs:333-341`) |
| FR-30-15 | 用户创建与邀请: 新用户进入 `Invited` 状态 | P1 | 🟡 | `UserStatus::Invited` 定义于 `crates/domain-identity/src/lib.rs` (行号 ❓); 无 REST 路由 |
| FR-30-16 | 短期 Session 实体 | P2 | ⬜ | 会话为无状态 JWT: `crates/star-api-rest/src/auth/mod.rs` (`Claims`, 见 4.5); 无 Session 实体 |
| FR-30-17 | Device 状态 Active / Revoked / Pending | P1 | 🟡 | PG 行 `status` 字段: `crates/star-pg-adapter/src/repository/device_bindings.rs:86`; 查询仅使用 `active` 与 `revoked` (`:326`, `:355`); `Pending` 无对应 |
| FR-30-18 | Tenant 状态迁移, 非法迁移拒绝 | P1 | 🟡 | 内存服务的 suspend/reactivate 命令定义于 `crates/domain-tenant/src/lib.rs` (行号 ❓); 无 REST 路由; 迁移合法性校验 ❓ |
| FR-30-19 | SecurityPolicy 替换需 7 天冷却 | P1 | ⬜ | 无冷却逻辑 (grep `7` 冷却相关 无结果) |
| FR-30-20 | ProviderDataBoundary 在 `no_code_upload=true` 时拒绝 `Code` 类数据 | P1 | 🟡 | 字段与枚举存在于 `crates/domain-tenant/src/lib.rs` (行号 ❓); 注册命令未调用二者校验 (❓ 未核实) |
| FR-30-21 | TenantUsageReport | P2 | ⬜ | `crates/domain-tenant/src/lib.rs` 查询端口无 usage 方法 |
| FR-30-22 | 跨租户访问拒绝并写审计 | P0 | 🟡 | `CrossTenantDenied` 错误在 `crates/domain-identity/src/lib.rs` 与 `crates/domain-permission/src/lib.rs` 内存服务中产生 (行号 ❓); REST 层无对应错误码映射 (grep 无结果) |
| FR-30-23 | 行级隔离 (tenant_id, RLS) | P0 | 🟡 | 请求路径设置 `app.tenant_id`: `crates/star-api-rest/src/group_api.rs:734-744` (`set_tenant`, `set_config('app.tenant_id', ...)`); RLS DDL 存在于 `db/migrations/2026-09-29-worktree-group-phase-2b.sql` 与 `db/migrations/2026-10-28-w16-device-auth.sql` (行号 ❓); 逐表 RLS 策略核对未完成 |
| FR-30-24 | 系统 Role 固定集合, 租户不可覆盖 | P0 | 🟡 | 固定枚举 `Role` 定义于 `crates/domain-permission/src/lib.rs` (`TenantAdmin`, `ProjectAdmin`, `Developer`, `Viewer`, `Agent`; 行号 ❓); 无自定义 Role 命令 |
| FR-30-25 | PermissionScheme 与角色绑定: 创建方案、授予与撤销、配置规则 | P1 | 🟡 | 命令端口与内存实现在 `crates/domain-permission/src/lib.rs`; 无 REST 路由 |
| FR-30-26 | 授权判定 `check` 与 `decide` 在应用层执行 | P0 | 🟡 | `decide` 与 `check` 定义于 `crates/domain-permission/src/lib.rs` (行号 ❓); 仓库内无 crate 外调用方 (grep 无结果); REST 层实际授权方式见 FR-30-29 |
| FR-30-27 | Agent 角色指派与启动校验 | P1 | 🟡 | `Role::Agent` 存在于 `crates/domain-permission/src/lib.rs`; `assign_agent_role` 与启动校验无实现 |
| FR-30-28 | 受保护动作 (`pr:merge` 等) 需 2FA | P0 | ⬜ | 无 MFA 逻辑 (见 FR-30-13) |
| FR-30-29 | 业务接口按 JWT `scope` 做精确 token 匹配, 不足返回 403 | P0 | ✅ | `crates/star-api-rest/src/group_api.rs:779-788` (`require_scope`, 按空白切分后精确比较); 调用例 `crates/star-api-rest/src/group_api.rs:797` (`worktree:read`) |
| FR-30-30 | Google 会话携带项目成员资格 (`projects` claim) | P0 | 🟡 | 字段存在 `crates/star-api-rest/src/auth/mod.rs` (`Claims`, 字段行号 ❓); Google 路径调用 `issue_provider_token`, 其内部传入空集 (`crates/star-api-rest/src/auth/mod.rs` 行号 ❓) |
| FR-30-31 | 身份领域事件经 outbox 发布 | P2 | 🟡 | `identity_device_outbox` 表 DDL 存在于 `db/migrations/2026-11-14-w17-device-outbox-inbox.sql` (行号 ❓); 生产者模块 `crates/star-api-rest/src/device_outbox/mod.rs` 仅 re-export; 租户与权限事件无实现 |
| FR-30-32 | `/identity` 展示 Google 登录会话、管理员徽标与登录入口 | P1 | ✅ | `frontend/src/app/identity/page.tsx:130-141` (GSI 按钮 `identity-google-button`); `:185-212` (会话与登出, 未配置提示 `:203`) |
| FR-30-33 | `/admin` 客户端与服务端双重门禁 | P0 | ✅ | 客户端: `frontend/src/app/admin/page.tsx:62-64` (未登录), `:76-87` (403), `:102` (管理台); 判定 `frontend/src/lib/auth.ts:70`; 服务端 `crates/star-api-rest/src/auth/google.rs:414` |
| FR-30-34 | 成员、租户、权限表格展示真实数据, 未接通时显示未接入状态 | P1 | 🟡 | store 初始为空: `frontend/src/lib/store.ts:401-408` (`tenants`, `identities`, `permissionSchemes`, `permissionRules`); 无写入方; `/tenant` 与 `/permission` 页面无未接入提示 |

## 4. 设计

### 4.1 概念模型

| 概念 | 代码承载 | 状态 |
|---|---|---|
| User | `crates/domain-identity/src/lib.rs` (`User`, `UserStatus`) | 🟡 内存版 |
| Device | `crates/domain-identity/src/lib.rs` (`Device`, `DeviceKind`, `DeviceStatus`, 含 `project_ids`) | 🟡 内存版 |
| DeviceBinding | `crates/domain-identity/src/lib.rs` (含 `project_id`); 持久化 `crates/star-pg-adapter/src/repository/device_bindings.rs` 无 project 列 | 🟡 |
| Credential | `crates/domain-identity/src/lib.rs` (`Credential`, `CredentialKind`) | 🟡 无哈希实现 |
| Session | 无实体; 会话为 JWT | ⬜ |
| Tenant | `crates/domain-tenant/src/lib.rs` (`Tenant`, `TenantStatus`, `PlanTier`) | 🟡 内存版 |
| TenantPolicy, SecurityPolicy, ProviderDataBoundary | `crates/domain-tenant/src/lib.rs` | 🟡 内存版; 无冷却 |
| Role | `crates/domain-permission/src/lib.rs` (枚举 5 值) | 🟡 |
| PermissionScheme, PermissionRule, RoleBinding | `crates/domain-permission/src/lib.rs` | 🟡 内存版 |
| ActorContext | `crates/star-context/src/actor.rs` (权威定义, 含 `roles`) | ✅ 定义存在 |
| 认证主体 Claims / AuthUser | `crates/star-api-rest/src/auth/mod.rs` (`Claims`, `AuthUser`) | ✅ |

`Claims` 字段 (`crates/star-api-rest/src/auth/mod.rs`): `sub`、`iss`、`aud`、`exp`、`iat`、`nbf`、`jti`、`tenant_id`、`user_id`、`roles`、`scope`、`device_id`、`device_generation`、`email`、`projects`。Google 登录签发的角色为 `admin` 或 `user` (`crates/star-api-rest/src/auth/google.rs:265-271`)。

### 4.2 数据模型

| 数据对象 | 现有 DDL | 状态 |
|---|---|---|
| 设备注册挑战 `oauth_device_enrollment_challenges` | `db/migrations/2026-10-28-w16-device-auth.sql`, RLS 启用 | ✅ DDL; 写入路径仅在 `crates/star-api-rest/src/auth/oauth/device_enrollment.rs` (测试挂载) |
| 设备绑定 `oauth_device_bindings` | `db/migrations/2026-10-28-w16-device-auth.sql`; 状态列 `status`, `generation`, `revoked_at` | 🟡 无 project 列 |
| 设备绑定审计 `oauth_device_binding_audit` | `db/migrations/2026-10-28-w16-device-auth.sql` | ✅ DDL; 写入路径 ❓ |
| 设备吊销事件 outbox `identity_device_outbox` | `db/migrations/2026-11-14-w17-device-outbox-inbox.sql` | 🟡 生产者未接线 |
| 项目角色绑定 `permission.project_role_binding` | `db/migrations/2026-09-29-worktree-group-phase-2b.sql`, RLS 强制 | ✅ DDL; 读取路径见 4.6 |
| `identity.user`、`identity.credential`、`identity.session`、`tenant.*`、`permission.role`、`permission.permission_scheme` | 无 DDL | ⬜ |

同名表 `tenant_pools` (`db/migrations/2026-09-10-tenant-pools.sql`) 未被本功能引用, 不计入 F30 数据模型。

### 4.3 接口 (routes, APIs, ports)

生产二进制 `crates/star-api-rest/src/main.rs` 组合 `auth::google::router` (`:157`) 与 `build_group_router` (`:155`)。F30 相关路由:

| 方法与路径 | 处理器 | 挂载 | 状态 |
|---|---|---|---|
| POST `/api/v1/auth/google` | `login_handler` (`crates/star-api-rest/src/auth/google.rs:295`) | `google.rs:434`; `main.rs:157` | ✅ |
| GET `/api/v1/auth/me` | `me_handler` (`google.rs:399`) | `google.rs:435`; `main.rs:157` | ✅ |
| GET `/api/v1/admin/status` | `admin_status_handler` (`google.rs:410`) | `google.rs:436`; `main.rs:157` | ✅ |

已定义但生产不可达的 F30 路由 (`build_oauth_router` 仅被 `crates/star-api-rest/src/lib.rs` 测试调用; `main.rs` 不调用):

| 方法与路径 | 定义位置 | 状态 |
|---|---|---|
| GET `/oauth/authorize`, POST `/oauth/token`, POST `/oauth/introspect`, POST `/oauth/revoke` | `crates/star-api-rest/src/lib.rs:333-341` | 🟡 |
| JWKS 公钥端点 | ❓ 未在 `crates/star-api-rest/src/lib.rs:333-341` 中出现, 挂载位置未核实 | ❓ |
| POST `/oauth/device/challenges`, POST `/oauth/device/enrollments`, POST `/oauth/device/{device_id}/revoke` | `crates/star-api-rest/src/auth/oauth/device_enrollment.rs:83-88` (merge 于 `lib.rs:341`) | 🟡 |

前端 `frontend/src/app/api/rbac/roles/route.ts` 的 RBAC 角色路由返回 mock 数据 (GET) 与回显请求体 (POST), 不持久化, 状态 🟡。

领域端口 (仅内存实现):

| 端口 | 位置 | 状态 |
|---|---|---|
| `IdentityCommandPort`, `IdentityQueryPort` | `crates/domain-identity/src/lib.rs` | 🟡 |
| `TenantCommandPort`, `TenantQueryPort` | `crates/domain-tenant/src/lib.rs` | 🟡 |
| `PermissionCommandPort`, `PermissionQueryPort` (`check`、`list_roles`、`get_scheme`) | `crates/domain-permission/src/lib.rs` | 🟡 |

规格中的 `AuthPort`、`invite_user`、`verify_mfa`、`assign_agent_role`、`create_role`、`get_usage_report` 在代码中无对应方法 (grep 无结果)。

### 4.4 状态机与关键流程

Google 登录 (已实现):

1. 前端通过 Google Identity Services 取得 ID token (`frontend/src/app/identity/page.tsx:130-141`)。
2. `authApi.loginWithGoogleIdToken` 向 `/api/v1/auth/google` 发送 `id_token` (`frontend/src/lib/auth.ts:131-140`)。
3. 服务端校验 JWKS 签名、`aud` 与 `email_verified` (`crates/star-api-rest/src/auth/google.rs:251`, `:295-302`)。
4. `roles_for_email` 按配置邮箱给出 `admin` 与 `user` 或仅 `user` (`google.rs:265-271`)。
5. `issue_provider_token` 以占位租户、固定 scope `worktree:read worktree:write` 与 `email` 签发 JWT (`google.rs:307-318`)。
6. 前端在 `handleGoogleCredential` 中保存 token 并刷新会话 (`frontend/src/app/identity/page.tsx:112-119`, `:128-141`)。
7. 登出仅调用 `clearSession` 清除本地 token (`frontend/src/app/identity/page.tsx:191-196`; `frontend/src/lib/auth.ts:81`); 服务端 token 在过期前仍有效。

设备吊销后的业务请求 (已实现):

1. 提取器读取 Bearer token, 验签, 校验 `sub == user_id` 与非空 `tenant_id` (`crates/star-api-rest/src/auth/oauth/middleware.rs:217-258`)。
2. 非安全方法 (非 GET/HEAD/OPTIONS) 且非设备引导路径时, 必须携带设备上下文 (`middleware.rs:253-258`, `requires_active_device_context` 于 `:286`)。
3. 携带设备上下文时调用 `is_active(tenant_id, user_id, device_id, generation)` (`middleware.rs:262-272`); 结果为假时返回 `device binding revoked` (`:274`)。

设备绑定状态: `active` → `revoked` (单向; 吊销时 `generation` 加一, refresh token 同族吊销, `crates/star-pg-adapter/src/repository/device_bindings.rs:355-377`)。

设备注册 (challenge → proof → enrollment → 绑定写入) 的代码路径位于 `crates/star-api-rest/src/auth/oauth/device_enrollment.rs`, 生产不可达。

租户、用户状态机 (`Active`/`Suspended`/`Deleted`; `Active`/`Suspended`/`Invited`) 定义于 `crates/domain-tenant/src/lib.rs` 与 `crates/domain-identity/src/lib.rs`; 迁移合法性与 REST 入口 ❓。

### 4.5 权限与安全

- 鉴权方式: 处理器通过提取器认证, 无全局鉴权层。`auth_layer_stub` 为直通实现 (`crates/star-api-rest/src/middleware/auth.rs`), 挂载于 `crates/star-api-rest/src/lib.rs:138`、`:370`、`:418`; 生产 `main.rs` 使用 `build_group_router`, 不经过这些 `build_router*` 变体。
- 认证提取器: `AuthenticatedUser` 与 `AuthUser` 定义于 `crates/star-api-rest/src/auth/oauth/middleware.rs` (`:165` 起的 `from_request_parts`, 第二个实现 `:217`)。
- 主体一致性: `sub == user_id` 且 `sub`、`tenant_id` 非空 (`crates/star-api-rest/src/auth/google.rs:364`; `crates/star-api-rest/src/auth/oauth/middleware.rs:192`, `:246`)。
- Google 登录门禁: `email_verified` 必须为 true (`google.rs:251`); `GOOGLE_CLIENT_ID` 未配置时签发失败 (`google.rs:302`, 返回 `GoogleAuthError::Config`)。
- 管理员门禁: 服务端 `require_role(&user, "admin")` (`google.rs:414`; 实现 `crates/star-api-rest/src/auth/oauth/middleware.rs:306-312`); 客户端 `isAdmin` 由 token 的 `roles` 派生 (`frontend/src/lib/auth.ts:70`), 仅控制显示。
- scope 匹配: 业务接口对 `AuthUser.scope` 做空白切分后的精确比较 (`crates/star-api-rest/src/group_api.rs:779-788`; 另有 `crates/star-api-rest/src/auth/oauth/middleware.rs:297-303` 的同名 helper)。Google 会话 scope 为固定字符串 (`google.rs:308`), 不随角色变化。
- 项目成员资格: Google 路径签发的 `projects` 为空集, 项目级判定在 Google 会话上全部拒绝 (见 6)。
- 租户隔离: Google 用户共享同一占位租户 (`google.rs:66`, `:312`); 业务写路径通过 `set_config('app.tenant_id', ...)` 设置 RLS 上下文 (`group_api.rs:734-744`)。逐表 RLS 策略表达式核对未完成 (❓)。
- 未实现的安全控制: `X-Tenant-Id` 校验、MFA 与 TOTP、Argon2id、SecurityPolicy 冷却、ProviderDataBoundary 分类校验、Agent 角色启动校验。
- 登出: 仅清除客户端 token (见 4.4); 服务端不维护 token 吊销列表 (JWT 无状态)。

### 4.6 依赖关系

- 上游: Google JWKS (`GOOGLE_JWKS_URL`, 默认 `https://www.googleapis.com/oauth2/v3/certs`, `crates/star-api-rest/src/auth/google.rs:81`, `:110-113`); PostgreSQL (`crates/star-pg-adapter`)。
- 设备绑定: `GroupApiState` 持有 `device_binding_repo` (`crates/star-api-rest/src/group_api.rs:359`), 构造时实例化 `PgDeviceBindingRepository` (`group_api.rs:385`), 实现位于 `crates/star-pg-adapter/src/repository/device_bindings.rs`。
- 项目角色: `permission.project_role_binding` 的读取路径 `run_task_card_pg.rs:750` (文件路径 ❓ 未核实); 生产写入路径 ❓。
- 领域 crate 与应用层: 领域错误到应用错误的映射位于 `crates/application/src/lib.rs` 与 `crates/star-api-rest/src/error.rs`; 不调用领域服务 (❓ 未全量核实)。
- 被依赖: `ActorContext` 为 `crates/star-context/src/actor.rs` 权威定义。
- 前端: `/identity` 依赖 `useStore` 与 `frontend/src/lib/auth.ts`; `/admin` 依赖 `frontend/src/lib/auth.ts`; `/permission`、`/tenant` 依赖 `useStore`。

### 4.7 页面设计

### 4.7.1 /identity

文件: `frontend/src/app/identity/page.tsx`

布局: 页面嵌入全局应用壳 `frontend/src/app/(app)/layout.tsx` 与 `frontend/src/components/AppShell.tsx` (顶栏、侧栏、主区); 本页自身仅渲染主区内容。

组件树 (顶层):
- `initGoogleIdentity` 脚本加载与 GSI 初始化: `frontend/src/app/identity/page.tsx:102-120`, `:128-141`
- 会话卡 (已登录: 邮箱、管理员徽标、登出): `:158-199`
- 登录区 (未配置提示 / GSI 按钮 / 错误): `:201-215`
- 统计卡 (`Total Members`, `MFA Enforced`, `Active Tenants`): `:223-225`
- Tab: `users` (成员身份), `tenants` (租户空间): `:238-240`, `:315-319`
- 管理员说明段: `:297`

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 (已登录) | `session` 存在 | 会话卡与登出按钮 (`identity-logout`) | ✅ (`page.tsx:185-199`) |
| 加载 | GSI 脚本未就绪 | "加载 Google 登录组件…" | ✅ (`:212`) |
| 空 | `identities`、`tenants` 为空 | 统计为 0, 列表为空 | 🟡 数据源为空 (见 4.7 数据) |
| 错误 | 登录失败 | `identity-login-error` 显示错误码 | ✅ (`:213-215`) |
| 未配置 | `NEXT_PUBLIC_GOOGLE_CLIENT_ID` 为空 | 配置缺位提示 | ✅ (`:203`) |
| 未授权 | 未登录 | 显示登录入口 | ✅ |
| 未接入 | 成员、租户数据无后端 | 无未接入提示 | ⬜ (见 6) |
| 禁用 | — | 未定义 | ❓ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| Google 登录 | GSI 已初始化, client id 已配置 | 保存 token, 刷新会话 | `POST /api/v1/auth/google` (`frontend/src/lib/auth.ts:131-140`) | ✅ |
| 退出登录 | 已登录 | 清除本地 token, 刷新 | `clearSession` (`frontend/src/lib/auth.ts:81`) | ✅ (仅客户端) |
| 打开后台管理 | 管理员 | 跳转 `/admin` | 路由 | ✅ |

数据: `useStore` 提供 `identities` (`frontend/src/app/identity/page.tsx:83`) 与 `tenants` (`:84`); 两者初始为空 (`frontend/src/lib/store.ts:401-403`), 无写入方。会话数据来自 `GET /api/v1/auth/me` 的回显与本地 token。

与文档设计的差距:
- FR-30-34: 未接通数据时无未接入状态提示。
- FR-30-14: 无密码登录、2FA 入口 (页面仅 Google)。
- FR-30-02: 页面 MFA 统计 (`:224`) 依赖 `mfa_enabled`, 数据无来源。

### 4.7.2 /admin

文件: `frontend/src/app/admin/page.tsx`

布局: 同 4.7.1, 由 `frontend/src/app/(app)/layout.tsx` 提供全局壳。

组件树:
- 未登录门禁: `frontend/src/app/admin/page.tsx:54-72` (`admin-unauth`)
- 403 门禁: `:76-100` (`admin-forbidden`)
- 管理台 (`admin-console`): `:102` 起, 数据来自 `GET /api/v1/admin/status`

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 未登录 | `session` 为空 | "未登录" 与前往登录链接 (`admin-unauth`) | ✅ (`:62-64`) |
| 未授权 | 已登录但 `isAdmin` 为假 | "403 无权限" (`admin-forbidden`) | ✅ (`:76-87`) |
| 加载 | `load()` 进行中 | 加载状态 | ✅ (`:40-49`) |
| 正常 | 管理员且状态请求成功 | 管理台 | ✅ (`:102`) |
| 错误 | 状态请求失败 | 显示 `ADMIN_STATUS_FAILED` 或服务端错误码 | ✅ (`:40-46`) |
| 空 | — | 未定义 | ❓ |
| 未接入 | — | 未定义 | ❓ |
| 禁用 | — | 未定义 | ❓ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 前往登录 | 未登录 | 跳转 `/identity` | 路由 | ✅ |
| 返回身份页 | 无权限 | 跳转 `/identity` | 路由 | ✅ |

数据: 服务端 `GET /api/v1/admin/status` (`crates/star-api-rest/src/auth/google.rs:410-427`); 客户端 `isAdmin` 来自 `frontend/src/lib/auth.ts:70`。

与文档设计的差距:
- FR-30-33: 门禁已双重实现, 与设计一致。
- FR-30-34: 管理台未显示成员或租户真实数据; 空/未接入状态 ❓。

### 4.7.3 /permission

文件: `frontend/src/app/permission/page.tsx`

布局: 同 4.7.1 (全局壳); 页面使用 `PageHeader` 与 `SectionTitle` 组件。

组件树:
- 页头 `PageHeader`: `frontend/src/app/permission/page.tsx:20-27`
- 方案卡片网格 (`schemes.map`): `:29-44`
- 规则表 (`rules.map`): `:46-69`

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `permissionSchemes`、`permissionRules` 非空 | 方案卡片与规则表 | 🟡 数据源永远为空 |
| 空 | store 初始为空 | 方案网格与规则表无行 | ✅ 呈现为空, 但无空态文案 |
| 未接入 | 无后端写入 | 无未接入提示 | ⬜ (AGENTS 要求显示未接入状态) |
| 加载、错误、未授权、禁用 | — | 页面无对应分支 | ❓ |

交互: 无。页面为只读展示, 无写入控件。

数据: `useStore` 的 `permissionSchemes` (`frontend/src/app/permission/page.tsx:9`) 与 `permissionRules` (`:10`); 两者在 `frontend/src/lib/store.ts:407-408` 初始为空, 无写入方。

与文档设计的差距:
- FR-30-25: 无方案创建、授予、撤销、规则配置的 UI 与接口。
- FR-30-34: 无未接入状态提示。
- FR-30-24: 页面副标题描述 "rules-based RBAC", 但无自定义 Role 的呈现与限制说明。

### 4.7.4 /tenant

文件: `frontend/src/app/tenant/page.tsx`

布局: 同 4.7.1 (全局壳); 使用 `ListPage` 组件 (`frontend/src/lib/page-builders`)。

组件树:
- `ListPage` 带 `items={tenants}`、`searchKeys={["name","slug"]}` 与 7 列定义: `frontend/src/app/tenant/page.tsx:9-27`

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `tenants` 非空 | 租户列表 | 🟡 数据源永远为空 |
| 空 | `tenants` 为空 | `ListPage` 的默认空态 | ✅ 由 `ListPage` 提供 (实现位置 ❓) |
| 未接入 | 无后端 | 无未接入提示 | ⬜ |
| 加载、错误、未授权、禁用 | — | 页面无对应分支 | ❓ |

交互: 搜索 (由 `ListPage` 的 `searchKeys` 驱动, `frontend/src/app/tenant/page.tsx:15`); 无写入。

数据: `useStore` 的 `tenants` (`frontend/src/app/tenant/page.tsx:7`), 初始为空 (`frontend/src/lib/store.ts:401`)。字段使用: `id`、`name`、`slug`、`plan`、`status`、`seat_limit`、`created_at` (`:12-18`)。

与文档设计的差距:
- FR-30-18: 无状态迁移 (suspend/reactivate) 的 UI 与接口。
- FR-30-05: 无租户创建入口; 租户来源未接通。
- FR-30-34: 无未接入状态提示。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Google 登录与管理员门禁 | `crates/star-api-rest/src/auth/google.rs` | ✅ | `:251`, `:265-271`, `:295-334`, `:399-427`, `:432-437` |
| JWT 签发与 Claims | `crates/star-api-rest/src/auth/mod.rs` | ✅ | `Claims` (`:74-112`), `issue_provider_token` (`:262-274`) |
| 认证提取器与 scope/role helper | `crates/star-api-rest/src/auth/oauth/middleware.rs` | ✅ | `:165-258`, `:297-303`, `:306-312` |
| 业务 scope 检查 | `crates/star-api-rest/src/group_api.rs` | ✅ | `:779-788`, `:797` |
| RLS 上下文设置 | `crates/star-api-rest/src/group_api.rs` | 🟡 | `:734-744` |
| 设备绑定仓储 | `crates/star-pg-adapter/src/repository/device_bindings.rs` | 🟡 | `is_active` `:310-330`; `revoke` `:341-377` |
| 设备注册与 OAuth 路由 | `crates/star-api-rest/src/auth/oauth/device_enrollment.rs`, `crates/star-api-rest/src/lib.rs` | 🟡 生产未挂载 | `lib.rs:333-341`; `device_enrollment.rs:83-88` |
| 设备 outbox 事件 | `crates/star-api-rest/src/device_outbox/mod.rs` | 🟡 生产者未接线 | `:60` (re-export) |
| 身份领域服务 | `crates/domain-identity/src/lib.rs` | 🟡 内存版 | 端口与实体 (行号 ❓) |
| 租户领域服务 | `crates/domain-tenant/src/lib.rs` | 🟡 内存版 | 端口与实体 (行号 ❓) |
| 权限领域服务 | `crates/domain-permission/src/lib.rs` | 🟡 内存版 | 端口与实体 (行号 ❓) |
| ActorContext | `crates/star-context/src/actor.rs` | ✅ | 权威定义 |
| 身份页 | `frontend/src/app/identity/page.tsx` | ✅ | `:130-141`, `:185-215` |
| 管理页 | `frontend/src/app/admin/page.tsx` | ✅ | `:54-102` |
| 权限页 | `frontend/src/app/permission/page.tsx` | 🟡 只读, 数据为空 | `:1-73` |
| 租户页 | `frontend/src/app/tenant/page.tsx` | 🟡 只读, 数据为空 | `:1-29` |
| 前端 auth 工具 | `frontend/src/lib/auth.ts` | ✅ | `:70`, `:81`, `:131-140` |
| 前端 store | `frontend/src/lib/store.ts` | 🟡 初始为空 | `:401-408` |
| RBAC 角色路由 (前端) | `frontend/src/app/api/rbac/roles/route.ts` | 🟡 mock | GET/POST |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 设备注册与吊销端点未挂载到生产 `main.rs` | 设备绑定只能由测试触发, 吊销检查对生产无新增数据 (FR-30-08, FR-30-11) | 在生产 router 组合中挂载 `build_oauth_router` 或等价路由, 并补集成测试 |
| 设备绑定持久化无 project 列 | 无法满足三重绑定 (FR-30-09) | 增加 project 列与 DDL, 同步 `DeviceBinding` 的持久化映射 |
| Tenant、Permission、Identity 领域服务无 REST 路由与持久化适配器 | 租户与权限页面数据为空; 授权判定未用于 REST 层 (FR-30-05, FR-30-22, FR-30-24~27) | 设计并实现 PG 适配器与 REST 路由; 前端接通真实数据 |
| Google 会话 `projects` 为空集 | 项目级判定对 Google 用户全部拒绝 (FR-30-30) | 在 Google 签发路径接入项目成员资格查询 |
| Google 用户共享占位租户 | 无真实租户隔离 (FR-30-05, FR-30-23) | 接入 tenant onboarding 颁发真实 tenant_id |
| 角色命名不一致 | `ActorContext` 规定 `tenant_admin`/`project_admin`/`developer`/`viewer`/`agent`, Google 签发 `admin`/`user` (`crates/star-context/src/actor.rs`, `google.rs:265-271`) | 统一角色词表并迁移 Google 签发与 `require_role` 调用 |
| MFA、Argon2id、2FA 门禁缺失 | 受保护动作无二次验证 (FR-30-12, FR-30-13, FR-30-14, FR-30-28) | 实现 TOTP 与 Credential 哈希, 并接入受保护动作 |
| `X-Tenant-Id` 校验缺失 | 无请求级租户一致性检查 (FR-30-07) | 在提取器增加 header 与 claim 比对 |
| SecurityPolicy 冷却、ProviderDataBoundary 校验缺失 | 规格约束无执行 (FR-30-19, FR-30-20) | 在领域命令中加入时间窗与 `DataKind` 校验 |
| 前端 store 空数据与未接入状态 | 页面显示空白而非未接入 (FR-30-34) | 增加未接入状态组件并在数据接通前显示 |
| 登出仅本地 | 服务端 token 过期前仍有效 | 评估 token 吊销机制 (❓) |

## 7. 验收与测试

已存在的测试:
- Google 登录与 claims 的单元测试: `crates/star-api-rest/src/auth/google.rs` 内 `#[cfg(test)]` 段 (`:489`, `:534` 附近构造 `email_verified` 用例)。
- 提取器与 helper 测试: `crates/star-api-rest/src/auth/oauth/middleware.rs:320-400` (`require_scope_grants_matching_scope`、`legacy_sessions_cannot_mutate_shared_routes_but_can_bootstrap_device_identity`、`require_role_grants_matching_role`、`require_scope_with_empty_scope_denies_all`)。
- 设备 OAuth 路由测试: `crates/star-api-rest/src/lib.rs:770-831` (调用 `build_oauth_router`)。
- 领域测试: `crates/domain-permission/tests/integration_test.rs`; `crates/domain-identity` 与 `crates/domain-tenant` 的单元测试位于各自 crate 的 lib.rs 内 (行号 ❓)。
- 前端: `frontend/src/components/__tests__/AppShell.test.tsx`; `/identity`、`/admin` 页面专属测试 ❓ (❓ 未核实)。

已验证:
- 管理员门禁的服务端与客户端双重实现 (FR-30-03, FR-30-33)。
- scope 精确匹配 (FR-30-29) 与设备吊销检查 (FR-30-10) 的代码路径存在。

未验证:
- 生产环境中的 Google 登录端到端行为 (依赖外部 JWKS 与 client id)。
- 设备注册与吊销的生产路径 (未挂载)。
- 领域服务与 PG 之间的一致性 (无适配器)。
- 逐表 RLS 策略表达式 (FR-30-23)。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-identity-spec.md` | User、Device、DeviceBinding、Credential、Session 聚合与 INV-ID 约束 | Session 与 MFA、Argon2id、AuthPort 无代码 | 作为设计意图保留, 状态按代码标注 |
| `docs/specs/domain-tenant-spec.md` | Tenant、TenantPolicy、SecurityPolicy、ProviderDataBoundary 与 INV-T 约束 | 冷却与数据分类校验无代码 | 作为设计意图保留 |
| `docs/specs/domain-permission-spec.md` | Role、PermissionScheme、`decide`/`check`、INV-PM 约束 | 自定义 Role、REST 路由无代码 | 作为设计意图保留 |
| `docs/data-design/ipa-detail/tables/identity_*.md`, `tenant_*.md`, `permission_*.md` | 表结构与 W/T/M 分类 | 表 DDL 仅 `oauth_device_*` 与 `project_role_binding` 存在于 `db/migrations` | DDL 以 `db/migrations` 为准 |
| `docs/architecture/2026-08-26-upgrade/spec/resources/03-agent-identity.md`、`04-ide-session-identity.md`、`05-agent-permission-model.md`、`06-ide-permission-model.md` | Agent 身份与权限模型 | Agent 启动校验无代码 | 作为设计意图保留 |
| `docs/adr/0024-ide-session-identity.md` | IDE session identity | 无对应独立实现核对 | 仅作背景引用 |
| `docs/reviews/W16-DEVICE-IDENTITY-AUDIT-20261028.md`、`docs/briefs/W16-DEVICE-IDENTITY-AUDIT-20261028.md` | 设备身份审计结论 | 与 pin 代码一致 (设备吊销检查与生产未挂载) | 采用其描述的已知缺口 |
| `docs/reports/PHASE-WLD1-REPOSITORY-IDENTITY-CONTRACT-20261023.md` | 仓库身份契约 | 与 F30 的用户与设备模型关系未核实 | 仅作背景引用 |
| `docs/reports/PHASE-9F4J-3-EXTERNAL-LOGIN-IDENTITY-20261108.md` | 外部登录身份 | 与 Google 登录实现一致 | 采用其对 Google 登录的描述 |
| `docs/reports/PHASE-9F4B-SCHEDULE-RUN-AS-IDENTITY-REPORT.md` | Schedule run-as 身份 | 与 F30 授权模型关系未核实 | 仅作背景引用 |
| `docs/architecture/2026-09-30-upgrade/` 下身份相关文档 | 前端身份设计 | 未核实 | 未采用 |
| `frontend/src/app/identity/page.tsx`, `frontend/src/app/admin/page.tsx`, `frontend/src/app/permission/page.tsx`, `frontend/src/app/tenant/page.tsx` | 页面实现事实 | 与设计的差距见 4.7 | 代码为准 |
| `AGENTS.md` | 未接通授权数据须显示未接入状态的要求 | 页面未实现该状态 | 作为设计约束保留 |
