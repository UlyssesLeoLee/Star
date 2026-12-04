# DD-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权详细设计

> 版本：v0.1，2026-12-04；状态：Draft / 实施基线候选；实现与所有 AC NOT_RUN。
> 上游：[SRS](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md)、[BD](../basic-design/BD-GOOGLE-TENANT-AUTH-001.md)；测试：[TD](../test-design/TD-GOOGLE-TENANT-AUTH-001.md)。

## §0 证据边界

本设计描述预期接口和事务，不能证明代码存在。当前 auth/google.rs 已校验 Google JWKS、issuer/audience、过期和 email_verified；但每个 Google user 被映射到同一 placeholder tenant，role 由配置邮箱推导，且无持久本地 membership。生产数据库身份/数据、RLS 权限、邮件投递和历史 token 当前状态未知。

## §1 模块与接口

| 模块 | 职责 | 不拥有 |
|---|---|---|
| Google OIDC verifier | 拉取/缓存 JWKS，验证 ID token，产出标准化 verified identity | Star tenant、membership、Project ACL |
| Identity/Tenant Membership application service | onboarding、tenant list/select、invite lifecycle、membership generation、Star JWT 签发前复验 | Google token 生命周期、Project membership |
| Identity/Tenant repository port | 在 owner 事务内执行唯一身份绑定、幂等创建、CAS/generation、邀请一次性消费 | 跨 owner 事务写入 |
| PostgreSQL adapter | migration、SQLx persistence、RLS/owner roles、参数化查询 | 在业务 handler 中绕过 port 写表 |
| Auth extractors（AuthenticatedUser、AuthenticatedDeviceContext、GoogleUser） | 共用 Star JWT 与 current membership 检查；需要时另行检查设备绑定；产生经过当前性检查的 AuthUser | 仅凭 JWT role/tenant claims 作最终授权 |
| Web auth client/UI | 登录、租户选择、邀请 UI 和 session 更新 | 生成/编辑 JWT claims |

## §2 API 契约

| Method / path | 输入 | 成功行为 | 关键拒绝 |
|---|---|---|---|
| POST /api/v1/auth/google | {id_token, tenant_id?} | OIDC 验证；确保本地 account/personal tenant；默认签发个人 tenant 会话或当前 active tenant 会话 | GOOGLE_AUTH_NOT_CONFIGURED, GOOGLE_TOKEN_INVALID, IDENTITY_OWNER_UNAVAILABLE |
| GET /api/v1/auth/tenants | Star Bearer | 返回当前 user active memberships 与安全展示字段 | 401 当前会话/成员失效 |
| POST /api/v1/auth/tenants/select | {tenant_id} | 重查 membership 后签发新 Star JWT；响应含 user/session metadata | 403 TENANT_MEMBERSHIP_REQUIRED |
| POST /api/v1/auth/tenants | {name} | 按当前 platform creation policy 原子创建 team tenant+owner membership，并返回 session | TENANT_CREATION_DISABLED, TENANT_LIMIT_REACHED |
| POST /api/v1/tenants/{tenant_id}/invitations | {email, role, expires_in} | tenant owner/admin 创建；返回 opaque invitation id、URL/token 一次 | 403, 409, 422 |
| GET /api/v1/tenants/{tenant_id}/invitations | Star Bearer | 授权管理员读取未消费邀请的非秘密元数据 | 403 |
| DELETE /api/v1/tenants/{tenant_id}/invitations/{id} | Star Bearer | revoke；不得返回或恢复原 token | 403, 404 |
| POST /api/v1/auth/invitations/accept | {id_token, invitation_token} | 重新验证 Google；校验 recipient；原子接受；返回可用 tenant membership | GOOGLE_TOKEN_INVALID, INVITATION_INVALID, INVITATION_EXPIRED, INVITATION_EMAIL_MISMATCH, INVITATION_ALREADY_USED |
| GET /api/v1/auth/me | Star Bearer | 回显当前 user/tenant/membership generation 与角色 | membership 当前性失败时 401 |

错误体不得包含 token、邮箱或 SQL detail。限流和 body size 上限须覆盖登录、邀请创建与接受。

## §3 持久化约束

数据库表名和列在迁移审查后固定；候选最小字段如下。

| 表 | 最小字段/约束 | 分类 |
|---|---|---|
| identity_users | id, status, created_at, revision; UUID PK | M |
| external_identities | id, user_id, issuer, subject, verified profile, timestamps; unique (issuer,subject) | M |
| tenants | id, tenant_type, owner_user_id, status, created_at, revision | M |
| tenant_memberships | id, tenant_id, user_id, role, status, generation, created_at, updated_at; unique active logical pair | T |
| tenant_invitations | id, tenant_id, normalized invite email, role, token_hash, expiry/status, inviter, used user/time; unique token hash | T |
| platform_operator_grants | actor, grantor, generation/status, validity, audit reference | T |

Identity + personal tenant + owner membership creation must commit as one transaction with uniqueness conflict recovery. Invite acceptance locks/fences the invitation row, verifies not expired/revoked/used, validates membership conflict and updates invite+membership atomically. Revoke, membership role/status change and platform grant change append audit facts and bump their relevant generation. No hard delete of T/M authorization facts.

Each table requires an explicit W/T/M classification, tenant isolation and RLS review. User-global identity rows need an identity-owner policy distinct from tenant rows. Application login role must not own tables or bypass RLS. Migration replay safety and no privilege widening are required. Existing target DB catalog/grants are NOT_RUN until inspected.

## §4 Session and authorization algorithm

1. Verify Star JWT signature/issuer/audience/expiry; require sub=user_id.
2. All protected extractors, including GoogleUser for auth/me and AuthenticatedDeviceContext for device-bound routes, use this same algorithm. If claims contain Google provider identity, require auth_provider=google plus non-null tenant_membership_id and positive tenant_membership_generation. Reject the reserved legacy Google placeholder tenant/session.
3. Query the membership owner by (tenant_id, membership_id, user_id) and compare status=active, generation and role. Query failure, timeout, missing row or mismatch returns unauthorized/fail-closed.
4. Independently validate device binding where the route requires it. Device revocation and membership revocation are conjunctive.
5. Construct request actor with verified tenant role and membership identity. Any Project access must then resolve via Project canonical owner; tenant membership is insufficient.
6. Role updates bump generation and force new token. Platform operator authority is verified from its own grant, never from email, membership role or request body.

Cache membership currentness only if a bounded invalidation contract with owner revisions is proven; first implementation performs owner check on every authenticated request. No local cache is an authorization source.

## §5 Migration and compatibility

- Add versioned schema/migrations and least-privilege owner login. Inventory old tenant/JWT/Google identity rows before data conversion.
- Remove DEFAULT_ADMIN_EMAIL and email role mapping. STAR_ADMIN_EMAIL must no longer grant authority; document a controlled operator provisioning path.
- Reserve the existing deterministic Google placeholder tenant. Reject old JWTs for that tenant after rollout; require fresh Google login to establish user/personal tenant. Do not silently map every old account into one personal or shared tenant.
- If existing records are found, generate a deterministic per-user mapping only after identity ownership is confirmed, preserve audit lineage, and verify no cross-user/shared resources are reparented. Unknown ownership blocks migration.
- Stage schema before API rollout; define rollback/dual-read behavior without reopening placeholder authorization. Target database and current data state remain external gates.

## §6 Frontend contracts and privacy

Use the existing Google sign-in component but update response types and token handling for selected membership. Tenant selector loads authApi.tenants() and posts selection; on success replace the stored Star JWT and refresh protected state. Invite creation reveals a first-party URL with the token in the fragment once; client extracts the fragment, immediately removes it from browser history, and never sends it in a GET/referrer/analytics request. Later listing shows status/recipient/expiry but never token. Invitation acceptance posts Google ID token and invitation token directly to backend; neither is stored in localStorage or telemetry. Clear Star token on 401, keep it on 403.

Current browser localStorage stores the Star JWT. A future HttpOnly cookie/BFF migration may reduce token exposure but is separate unless architecture review changes this requirement. Google ID token must remain in memory only for the immediate exchange.

## §7 Observability, limits and known gaps

Metrics may count outcomes by stable error code and provider; logs must not include ID token, Star JWT, raw invitation, email, name or full request body. Bound request bytes, database pool wait, JWKS refresh and invite expiry. Rate-limit invitation creation and token attempts. Alert on membership owner failure without exposing identity PII.

Known gates: target PostgreSQL/Neon and grants; historical data inventory/migration; real Google client configuration and redirect/origin settings; tenant creation policy; invitation delivery handoff; UI/browser E2E; revocation latency; all AC-GTA-01..13. Until closed, describe this as code/schema work in progress, not production-ready multi-tenant auth.
