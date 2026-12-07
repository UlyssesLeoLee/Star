# DD-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权详细设计

> 版本：v0.3，2026-12-07；状态：局部实施切片已建立；AC-GTA-01..18 仍 NOT_RUN。新增路由和 lifecycle contracts 是目标设计，尚未实现或验收。
> 上游：[SRS](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md)、[BD](../basic-design/BD-GOOGLE-TENANT-AUTH-001.md)；测试：[TD](../test-design/TD-GOOGLE-TENANT-AUTH-001.md)。

## §0 证据边界

当前实施工作树已在 `auth/google.rs` 接入 Google RS256/JWKS 验证、issuer/audience/expiry/email_verified 校验、可选 `azp` 匹配、持久 membership onboarding 与 session；`google_tenant_auth.rs` 提供 PostgreSQL owner；`2026-12-04-google-tenant-auth.sql` 定义数据模型/RLS；前端已接入登录、tenant 切换、邀请和成员管理。`cargo check -p star-pg-adapter -p star-api-rest --lib -j 4` 通过。此证据不覆盖运行时 PostgreSQL、RLS/grants、完整编译/test、浏览器、真实 Google OAuth、历史数据或部署；AC-GTA-01..18 仍 NOT_RUN。

## §1 模块与接口

| 模块 | 职责 | 不拥有 |
|---|---|---|
| Google OIDC verifier | 拉取/缓存 JWKS，验证 ID token，产出标准化 verified identity | Star tenant、membership、Project ACL |
| Identity/Tenant Membership application service | onboarding、tenant list/select、invite lifecycle、membership generation、Star JWT 签发前复验 | Google token 生命周期、Project membership |
| Identity/Tenant repository port | 在 owner 事务内执行唯一身份绑定、幂等创建、CAS/generation、邀请一次性消费 | 跨 owner 事务写入 |
| PostgreSQL adapter | migration、SQLx persistence、RLS/owner roles、参数化查询 | 在业务 handler 中绕过 port 写表 |
| 生产请求 currentness middleware | 在生产 router 的每个带有效 Google JWT 请求上复验当前 membership；身份 owner 不可用时 503 fail closed | 代替 route extractor 的认证或设备绑定 |
| Auth extractors（GoogleUser、AuthenticatedUser、AuthenticatedDeviceContext） | GoogleUser 对 auth 管理路由独立验证 JWT/current membership；生产全局 middleware 在其他路由执行同一 membership owner 检查；device extractor 继续单独复验设备绑定 | 仅凭 JWT role/tenant claims 作最终授权 |
| Web auth client/UI | 登录、租户选择、邀请 UI 和 session 更新 | 生成/编辑 JWT claims |

## §2 API 契约

| Method / path | 输入 | 成功行为 | 关键拒绝 |
|---|---|---|---|
| POST /api/v1/auth/google | `{id_token}` | 验证 OIDC；幂等建立/取得 personal tenant owner membership；签发其 session | 503 未配置/owner 不可用；401 token 无效 |
| GET /api/v1/auth/tenants | Star Bearer | 当前用户 active memberships 与 `team_creation_enabled` | 401 session/member 无效 |
| POST /api/v1/auth/tenant | `{tenant_id}` | 仅从服务端 active memberships 选择，并签发新 Star JWT | 404 不属于当前用户的 tenant |
| POST /api/v1/auth/tenants | `{name,idempotency_key}` | 显式创建 team tenant+owner membership 并签发 session；受环境配置与事务 quota 限制 | 403 未启用/超出 policy；409 冲突 |
| GET /api/v1/auth/memberships | Star Bearer | 列出当前 active tenant 成员；仅 owner/admin 可读 | 403 无管理权限 |
| POST /api/v1/auth/invitations | `{email,role}` | owner/admin 创建 7 日邀请；响应一次性返回 64-hex raw token | 400 invalid role/email；403 无权 |
| GET /api/v1/auth/invitations | Star Bearer | 当前 tenant 的未过期 pending 邀请，不含 token | 403 无管理权限 |
| POST /api/v1/auth/invitations/preview | `{token}` + Star Bearer | 只对当前 verified email 匹配的邀请返回 email/team/role/expiry，供提交前确认 | 404 不匹配、无效或不可见 |
| DELETE /api/v1/auth/invitations/{invitation_id} | Star Bearer | 在当前 tenant 撤销 pending 邀请；不恢复 token | 404 不存在/非 pending；owner 错误则拒绝 |
| POST /api/v1/auth/invitations/accept | `{token,id_token}` + Star Bearer | 重新验证同一 Google subject 与当前 verified email，事务内消费邀请/建立 membership，并签发新 session | 400 格式错误；403 subject/email不符；404 不可用邀请 |
| DELETE /api/v1/auth/memberships/{membership_id} | Star Bearer | 当前 tenant owner/admin 撤销成员；不得撤销最后一个 active owner | 404 不存在；冲突/越权拒绝 |
| GET /api/v1/auth/me | Star Bearer | 回显当前 user/tenant/membership，并 live 查询平台 operator 状态 | membership 当前性失败 401；owner 不可用 503 |
| GET /api/v1/admin/status | Star Bearer | 只有 live platform operator grant 可读 | 403 非 platform operator |

### 2.1 Required lifecycle routes — proposed contract, not implemented

The paths below define the versioned target HTTP contract for FR-GTA-014..018. The 2026-12-07 source audit found no handlers for these operations; the route names are requirements, not source evidence.

| Method / path | Required authority and transaction | Current source status |
|---|---|---|
| PATCH /api/v1/auth/me/profile | Self only; profile revision; verified email update requires fresh Google proof | NOT IMPLEMENTED |
| POST /api/v1/auth/me/identities; DELETE /api/v1/auth/me/identities/{identity_id} | Self with fresh proof of the current account and linked/unlinked identity; uniqueness and last-credential check in Identity Owner transaction | NOT IMPLEMENTED |
| POST /api/v1/admin/accounts/{user_id}/suspend; POST /api/v1/admin/accounts/{user_id}/reactivate | Separate Identity recovery/security capability; tenant owner/admin and platform grant alone are insufficient | NOT IMPLEMENTED |
| POST /api/v1/auth/me/close | Self-request; mark closing, revoke credentials, then wait for dependent resource-owner receipts and retention | NOT IMPLEMENTED |
| POST /api/v1/auth/me/close/cancel | Self only with fresh Google proof; Identity owner live-revalidates linked identity, account status and same close generation, then CAS; require current no-op/safe-cancel receipts from every dependent owner and no irreversible disposition | NOT IMPLEMENTED |
| PATCH /api/v1/auth/tenants/{tenant_id}; POST /api/v1/auth/tenants/{tenant_id}/suspend, /reactivate, /close, /close/cancel | Current tenant owner re-proved with fresh Google proof because closing invalidates tenant-local sessions; rename or state transition, idempotency key, expected generation and audit reason; cancel requires live owner revalidation plus every dependent owner’s current no-op/safe-cancel receipt for this close generation | NOT IMPLEMENTED |
| POST /api/v1/auth/tenants/{tenant_id}/ownership-transfer; POST /api/v1/auth/tenants/{tenant_id}/ownership-transfer/accept | Current owner proposes; active eligible successor separately accepts; same tenant-owner fence commits transfer | NOT IMPLEMENTED |
| PATCH /api/v1/auth/memberships/{membership_id}; POST /api/v1/auth/memberships/{membership_id}/leave | Owner/admin changes role/status within policy; member leaves self; owner change is owner-only | NOT IMPLEMENTED |
| POST /api/v1/admin/platform-grants; DELETE /api/v1/admin/platform-grants/{grant_id} | Separate platform-grant control authority; scoped, time-bounded, reasoned, audited grant/revoke | NOT IMPLEMENTED |

A target route is not active merely because it is specified here. Until it is implemented and independently tested, it must be absent or return fail-closed and must not be routed to an unrelated tenant API.
Auth router 强制 `Cache-Control: no-store, max-age=0`，JSON body 最大 32 KiB；接受邀请另将 Google ID token 限制为 16 KiB、邀请 token 限制为 64 个 hex 字符。错误体不得包含 token、邮箱或 SQL detail。当前尚无登录/邀请尝试 rate limiter，限流是开放安全门禁。

## §3 持久化约束

当前迁移文件 `db/migrations/2026-12-04-google-tenant-auth.sql` 使用以下实际表名。迁移已存在但未在目标数据库执行；代码检查不证明列/角色/RLS 的运行行为。

| 表 | 最小字段/约束 | 分类 |
|---|---|---|
| `identity_people` | user_id, home_tenant_id, created_at, created_by | T |
| `identity_user_versions` | user_id/version、SCD email/name profile、current/version times | M |
| `external_identities` | provider, issuer, SHA-256 subject hash, user_id；provider/issuer/hash 唯一 | T |
| `tenant_catalog` | tenant_id、personal/team、owner_user_id、创建事实 | T |
| `tenant_versions` | tenant_id/version、display_name/status SCD | M |
| `tenant_memberships` | membership_id、tenant/user、owner/admin/member、active/revoked、generation；一个 active pair | T |
| `tenant_invitations` | tenant、normalized email、role、SHA-256 token hash、7 日 expiry/status/consumer | T |
| `platform_operator_grants` | user、active/revoked grant、generation、actor | T |
| `auth_audit` | actor、nullable tenant、aggregate/action/time；append-only | T |

Identity + personal tenant + owner membership creation must commit as one transaction with uniqueness conflict recovery. Invite acceptance locks/fences the invitation row, verifies not expired/revoked/used, validates membership conflict and updates invite+membership atomically. Revoke, membership role/status change and platform grant change append audit facts and bump their relevant generation. No hard delete of T/M authorization facts.

迁移已设置所有表 `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`，并创建 policy、audit/no-delete trigger；SQLx query 使用 actor/tenant session scope。应用 role 的 grants、owner/BYPASSRLS 属性、真实非-superuser 横租户行为、目标 DB catalog 及迁移重放尚未运行核验，不能据 migration 文本宣告 RLS 已通过。Platform grant 目前仅有 live lookup/schema；没有授予/撤销 API 或 bootstrap runbook。


### 3.1 Lifecycle facts, concurrency and safe close

The existing migration/table list above is a source-audited snapshot, not proof that all target lifecycle facts or columns exist. FR-GTA-014..018 require durable account state/generation, identity-link status/history, tenant state/generation, membership role/status/generation, owner-transfer consent and completion, credential-provider revision/revocation, platform-grant scope/status/generation, and append-only lifecycle audit facts. Any required field/table/constraint or grant not found in the current schema remains an implementation/migration gap.

For team ownership transfer, the transaction fences the tenant and relevant membership rows, validates the initiating owner and successor consent against current revisions, and changes ownership without an intermediate ownerless state. A successor must already be an active member; invitation acceptance is a separate owner transaction. Concurrent close, transfer, role change, leave and removal compare expected generations under the same fence. Rejected stale writes have no partial event, audit, session or state mutation.

Account and tenant close enter a soft closing state first. They block new protected operations and invalidate all accepted credential types immediately. The Identity/Tenant owner does not cascade writes into Project, Runtime, Memory, Context or other resource owners; it waits for their idempotent, actor-bound disposition receipts and retention decisions. Missing, stale or conflicting receipts keep the object inaccessible and closing. Account cancel-close requires fresh Google proof, an Identity-owner read of the currently linked identity and account/close generation, and CAS; tenant cancel-close requires fresh proof plus live current-owner revalidation because closing invalidates tenant-local sessions. Both require every dependent owner to return a fresh no-op/safe-cancel receipt for the same close generation before any irreversible disposition commits; unknown, stale, conflicting or missing receipt fails closed. A successful cancellation returns the record to active but issues no old session or credential; the user must authenticate again. A completed close is terminal. Hard deletion is permitted only after retention and reconciliation are complete and legal/operational retention policy permits it. Personal/home tenant ownership stays bound to the actor and cannot be transferred.

Every successful lifecycle mutation appends an immutable audit fact with actor, authority, subject, before/after generation, operation, reason, correlation/idempotency key, timestamp and outcome. Denials and conflicts record a bounded reason without tokens or unnecessary PII. Owner outage or ambiguous commit returns unknown/fail-closed; retry queries the original key and never repeats a cross-owner mutation.
## §4 Session and authorization algorithm

1. Verify Star JWT signature/issuer/audience/expiry; require sub=user_id.
2. The production app middleware covers every request carrying a Google JWT (only unauthenticated `/api/v1/auth/google` bypasses it). Require provider `google`, membership id and positive membership generation; reject the reserved legacy placeholder tenant/session.
3. Query membership owner by (tenant_id, membership_id, user_id); only an active row with the token generation passes. Missing/mismatched row returns 401; owner error returns 503. `GoogleUser` repeats the same owner check for auth-management routes.
4. Device-bound routes independently validate device binding. Device and tenant membership checks are conjunctive.
5. Tenant role changes bump generation, invalidating existing Google sessions. Project access must still resolve through Project canonical owner; tenant membership is insufficient.
6. Platform operator status is read live by `/auth/me` and `/admin/status`; the JWT `platform_operator` value is informational only. No provisioning workflow exists yet.


### 4.1 Required currentness for every accepted credential provider

Current source evidence covers Google JWT membership checks through the production Google middleware/extractor. It does not establish currentness for every credential accepted by other tenant-backed routes. Before enablement, build a versioned inventory of accepted providers and their authenticators; each adapter must resolve the same actor/account and current tenant membership facts on each protected request, while the resource Owner independently checks its own scope. Provider or scope not in the inventory is rejected. No Google-only middleware, JWT snapshot, UI state, cache, IP allowlist or Vercel function switch may stand in for another provider's currentness.

The currentness decision includes credential revocation/revision, account state/generation, membership state/generation and target resource authorization. HTTP/browser requests, connection establishment/reconnect and protected WebSocket/SSE messages, plus Schedule trigger/retry/resume, use an equivalent check. A revoke, suspension, closure or generation change is effective on the next protected operation regardless of token expiry. If active connection revocation cannot be delivered, close/fail the connection before releasing another protected payload or command. If a provider cannot support these checks, it cannot be accepted for tenant-backed API access.
Cache membership currentness only if a bounded invalidation contract with owner revisions is proven; first implementation performs owner check on every authenticated request. No local cache is an authorization source.

## §5 Migration and compatibility

- Add versioned schema/migrations and least-privilege owner login. Inventory old tenant/JWT/Google identity rows before data conversion.
- Remove DEFAULT_ADMIN_EMAIL and email role mapping. STAR_ADMIN_EMAIL must no longer grant authority; document a controlled operator provisioning path.
- Migration code reserves the existing deterministic Google placeholder tenant; middleware/extractor reject sessions for it and require fresh Google login. This rejection path exists in source, but old identity/resource inventory and migration compatibility tests are OPEN.
- If existing records are found, generate a deterministic per-user mapping only after identity ownership is confirmed, preserve audit lineage, and verify no cross-user/shared resources are reparented. Unknown ownership blocks migration.
- Stage schema before API rollout; define rollback/dual-read behavior without reopening placeholder authorization. Target database and current data state remain external gates.

## §6 Frontend contracts and privacy

The frontend now has Google sign-in, tenant selector/team creation, member/invitation management and an invitation acceptance page. Invite creation reveals a first-party URL with token in the fragment once; client extracts it, clears browser history, then uses a recipient-scoped preview endpoint to show the email/team before confirmation. Acceptance posts both the token and a freshly obtained Google ID token; Google ID token and raw invitation token stay in React memory, not localStorage or telemetry. Star JWT remains in existing localStorage. Clear Star session on 401; retain it on 403. No mail provider is wired; an authorized manager must safely share the one-time link.

Current browser localStorage stores the Star JWT. A future HttpOnly cookie/BFF migration may reduce token exposure but is separate unless architecture review changes this requirement. Google ID token must remain in memory only for the immediate exchange.

## §7 Observability, limits and known gaps

Metrics may count outcomes by stable error code and provider; logs must not include ID token, Star JWT, raw invitation, email, name or full request body. Bound request bytes, database pool wait, JWKS refresh and invite expiry. Rate-limit invitation creation and token attempts. Alert on membership owner failure without exposing identity PII.

Team creation is disabled unless `STAR_TEAM_TENANT_CREATION_ENABLED=true` and `STAR_TEAM_TENANT_MAX_PER_USER` is an integer from 1 through 100; quota is rechecked transactionally. Open gates: apply migration and provision least-privilege target PostgreSQL/Neon grants; audit legacy identity/session/resource data; configure real Google client/origin/callback; build distributed rate limiting; provision/revoke platform operator grants by runbook; decide/operate invite delivery (current link is manually shared); audit Project canonical owner integration; frontend typecheck/browser E2E; race/RLS/migration tests; all AC-GTA-01..18. Until those gates close, this is a partially implemented code/schema slice, not production-ready multi-tenant auth.

## §8 Required lifecycle gap register — not implemented

Source-audit scope from the committed production OAuth brief identifies the current route slice as sign-in, active-membership list/select, team creation, member listing, invitation create/preview/accept/revoke, membership revoke and read-only platform status. It does not contain:
- account profile mutation, Google identity link/unlink, account suspension/reactivation, or account close routes;
- tenant rename, suspend/reactivate/close, or consented ownership-transfer routes;
- membership self-leave or role assign/change/revoke routes;
- platform grant grant/revoke management routes;
- a universal provider registry/currentness adapter covering every credential accepted by tenant-backed APIs.

Google membership checks for Google JWTs do not prove the final item. Project canonical Owner current authorization remains independently unimplemented/unverified for Project/Repository and dependent scopes. Migration text contains FORCE RLS policies but does not provision or prove the deployed least-privilege non-superuser/non-BYPASSRLS runtime app role/grants. These gaps keep AC-GTA-01..18 OPEN/NOT_RUN and must not be described as implemented.

## §9 修订历史

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.3 | 2026-12-07 | 对齐 SRS/BD/TD v0.3；定义 FR-GTA-014..018 的拟议路由、owner fences、generation/currentness、并发 last-owner、平台 grant 和软关闭；明确这些路由与 universal provider currentness 尚未实现。所有 AC 保持 NOT_RUN。 |
