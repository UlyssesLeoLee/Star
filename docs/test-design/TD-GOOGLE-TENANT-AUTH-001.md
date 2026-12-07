# TD-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权测试设计

> 版本：v0.3，2026-12-07；状态：计划；AC-GTA-01..18 全部 NOT_RUN。新增 lifecycle routes 尚未实现，测试计划不是实现或验收证据。
> 需求：[SRS](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md)；设计：[BD](../basic-design/BD-GOOGLE-TENANT-AUTH-001.md)、[DD](../detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)；计划：[Phase 11 WBS](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)。

## §1 测试层级和证据边界

纯函数与应用服务测试验证 OIDC claim handling 和规则；repository/SQLx 测试验证事务、唯一约束、generation 与一次性消费；隔离 PostgreSQL 以非 superuser/非 BYPASSRLS login 验证 RLS/grants；HTTP 集成验证状态码、claims 和 extractor currentness；浏览器测试验证真实 API 用户流程。每一层只证明自身范围。Target PostgreSQL/Neon、Google OAuth 配置、迁移现有数据、正式域名/回调及真实用户验收分别记录。

测试不得使用真实 Google 用户秘密、生产 token 或可复用邀请 token；fixture claims 与密钥仅在测试环境生成。失败日志须确认不含 token/email。

## §2 需求到用例矩阵

| AC | 主要用例 | 负向/故障注入 | 必需证据 |
|---|---|---|---|
| AC-GTA-01 | valid token 登录 | bad signature/issuer/aud/expired/unverified email/mismatched azp/JWKS down | verifier + HTTP |
| AC-GTA-02 | 同 sub 更新 email | 不同 sub 同邮箱、issuer 不同同 sub | unique identity + service |
| AC-GTA-03 | 首次与并发登录 | 同时事务冲突、提交响应丢失后重试 | PG transaction test |
| AC-GTA-04 | 返回稳定个人 tenant | membership suspended 或 owner 查询超时 | service + HTTP |
| AC-GTA-05 | 创建/列出/撤销邀请与 recipient preview | raw token 查库不存在；expired/revoked/reused/wrong email preview | PG + authorization + HTTP |
| AC-GTA-06 | 邀请者 email 精确匹配 | unverified/mismatched/changed email；wrong tenant token | HTTP + identity test |
| AC-GTA-07 | 当前 membership session | revoke/status change/generation bump 后旧 JWT 请求 | extractor + HTTP |
| AC-GTA-08 | `POST /api/v1/auth/tenant` active tenant 切换 | 任意 tenant_id、伪造 role/generation、stale membership | HTTP claim assertions |
| AC-GTA-09 | tenant admin 与 operator 隔离 | STAR_ADMIN_EMAIL、域名、普通邀请、tenant owner 伪造平台角色 | authz matrix |
| AC-GTA-10 | tenant 隔离 | 两 tenant 下 SELECT/INSERT/UPDATE/DELETE 与 cross-tenant FK | disposable PostgreSQL RLS |
| AC-GTA-11 | 浏览器完整流程 | API down、401、403、empty memberships、过期 invite | browser E2E + screenshots/log |
| AC-GTA-12 | legacy placeholder 处理 | 旧 JWT、未知旧 identity、回滚/重放 migration | migration compatibility report |
| AC-GTA-13 | 创建 team tenant | create/retry 得到同一创建结果且仅授予 owner membership | owner transaction + HTTP |
| AC-GTA-14 | profile 与 user/account identity/status lifecycle | §3.1；isolated PostgreSQL + real API/browser |
| AC-GTA-15 | team tenant lifecycle、consented transfer、safe close | §3.2；isolated PostgreSQL + real API/browser |
| AC-GTA-16 | member leave/remove、role change、last-owner race | §3.3；isolated PostgreSQL + concurrent API/browser |
| AC-GTA-17 | every accepted credential provider currentness | §3.4；provider/route inventory + isolated PostgreSQL/API |
| AC-GTA-18 | separately controlled platform-grant grant/revoke | §3.5；isolated PostgreSQL + control/API/browser |

## §3 Lifecycle execution cases

All cases below use a disposable isolated PostgreSQL database with the recorded migration fingerprint and a least-privilege non-superuser/non-BYPASSRLS application role. Run the real registered API routes and browser surface; use real owner fixtures, not mocks. The target routes in DD are currently absent. An absent route, unprovisioned Owner, or missing provider fixture leaves the case NOT_RUN/BLOCKED; it cannot be counted as an unsupported operation that passed.

### AC-GTA-14 — User profile, identity, and account status

Seed two distinct actors and verified Google identity fixtures through the approved test Owner. In browser/API: update actor A’s profile and verified email with fresh proof; link a second identity; attempt linking an identity already bound to actor B; unlink the secondary identity; attempt unlinking the last accepted credential; exercise Identity-security suspend and reactivate; request account close. Assert only the intended transitions commit, duplicate/last-credential changes reject, account and credential generations/audit facts advance, and old sessions from every registered provider reject after suspension/closure. First attempt cancel-close with the old session, missing/stale/unknown dependent-owner receipts, wrong Google subject, and stale close generation; each must fail closed. Provide fresh Google proof, live Identity-owner currentness and CAS for the same close generation, plus fresh no-op/safe-cancel receipts, and prove cancellation returns account to active without restoring any old credential/session; require a fresh authentication for access. Then start a new close, submit an irreversible disposition receipt, and prove cancel is rejected; satisfy retention and reconciliation and retry with the original idempotency key to verify terminal close. Capture browser/network trace, API request IDs, database before/after state, owner receipts and redacted audit.

### AC-GTA-15 — Team tenant lifecycle and ownership transfer

Create a team tenant with current owner A, active successor B and member C. Rename; suspend and verify tenant routes, invitations, old sessions and listed membership are inaccessible; reactivate using the owner authority. Initiate transfer from A to B and require B’s explicit acceptance; race transfer against close, cancel-close and stale owner-generation writes. Assert one fenced transaction establishes B as owner, no committed state has zero active owners, A loses owner privileges, and every affected membership/session generation is invalidated. Attempt transfer of the personal/home tenant and reject it. Start team close with unresolved Project/Run/other resource-owner receipts and prove soft-close plus deny/no purge; verify cancel-close fails with the old tenant-local session, succeeds only after fresh Google proof plus live owner revalidation and fresh no-op/safe-cancel receipts for the same close generation before any irreversible disposition, and fails after one commits. Complete reconciliation and retention, then verify only an authorized close/archive transition can finish. Capture browser/API, concurrent transaction outcomes, receipts, audit and schema fingerprint.

### AC-GTA-16 — Membership and role lifecycle

With two active owners, an admin and ordinary members in tenant A plus actor D in tenant B, exercise self-leave, authorized member removal, owner/admin/member promotion and demotion, and denied cross-tenant/over-privileged changes. Attempt to demote/remove/leave the sole remaining owner; all must reject. Send concurrent last-owner removal/demotion requests using the same expected generation; at most one may commit and the committed result must retain an active owner. After each successful role/status mutation, assert exactly one ordered audit fact, membership generation change, and rejection of old sessions; after conflict, assert no partial audit/state/session mutation. Verify A cannot enumerate or modify B’s membership/invite rows with the real app role.

### AC-GTA-17 — Currentness across every accepted credential provider

Freeze the source-to-route credential-provider inventory and map each tenant-backed route/channel to its provider adapter. For every accepted provider, obtain an active credential and exercise a permitted request, then repeat after credential revocation, account suspension/closure, membership revoke/generation change, expiry, tenant mismatch, forged actor/scope and Identity/Tenant Owner timeout. Assert each route performs currentness before returning data or applying a write; unknown/unregistered providers and unknown results fail closed. Repeat on actual browser/API paths and any tenant-backed WebSocket/SSE connection/reconnect/protected action or unattended trigger/retry/resume; revoked actors receive no subsequent protected payload/action. Missing provider/route inventory entries or any provider lacking a real fixture block the case. Capture per-provider route traces, owner receipts, DB facts and negative outcomes.

### AC-GTA-18 — Platform grant lifecycle and separation

Using the independent platform-grant control authority, grant a narrowly scoped, time-bounded platform permission to actor A, verify the recorded grantor/reason/scope/expiry/generation, exercise its permitted operation, then revoke and verify the next request from every accepted A credential is denied. Verify tenant owner/admin, ordinary member, matching email/domain and tenant JWT cannot create, change or revoke a platform grant. Test expiry, stale generation, authority outage and concurrent revoke/renew; no failure may widen privilege. Check append-only grant/audit facts and prove tenant role/membership rows are unchanged. No test may create a Production grant or use a mock authority.

## §4 属性与并发检查

1. 对任意 (issuer, sub) 重复登录，始终最多一个本地 user link 和一个个人 tenant owner membership。
2. 对任意邀请 token，最多一个成功接受；接受结果丢失后的重试返回相同 membership 状态，不重复授权。
3. revoked/suspended/stale generation membership 永远不能产生经过认证的 AuthUser；owner timeout 不能退化成 JWT-only 授权。
4. 输入中的 tenant、role、membership generation 和 platform role 不能覆盖服务端 owner 结果。
5. email 变化不改变身份；domain 相同不创建团队 membership；tenant membership 不改变 Project membership。
6. migration 二次运行保持 schema fingerprint/权限不扩大；非授权 tenant fixture 不能读写另一个 tenant 的事实。
7. tenant creation policy 未配置/禁止/超额时拒绝，不产生孤儿 tenant 或 owner membership。

API-specific requirements: `POST /api/v1/auth/google` accepts `{id_token}` only; `/auth/tenants` team creation accepts `{name,idempotency_key}`; `/auth/invitations/preview` requires a current Star session and `{token}`; `/auth/invitations/accept` requires a current Star session plus `{token,id_token}` and must verify same Google subject/email again. Auth responses must have `Cache-Control: no-store`; body >32 KiB is rejected.

## §5 Gate 顺序

1. Rust 单元/集成：cargo test -p star-api-rest --all-targets -j 4 与 adapter 所需包；CI baseline Rust 1.99.1。
2. cargo fmt、cargo clippy --all-targets -j 4 -- -D warnings；cargo check --workspace --all-targets -j 4。
3. SQL migration replay 与 disposable PostgreSQL 角色/RLS 运行器，要求报告 PostgreSQL 版本、连接角色属性、migration fingerprint、逐项结果。
4. Frontend lint/typecheck/unit 与针对性浏览器 E2E；确认未使用 seed/mock 后端冒充。
5. 集成环境 Google OAuth client、正式 callback/origin、邮件/链接交付和目标数据库迁移由受控环境实测；无权限/配置时 NOT_RUN，不以本地测试代替。

## §6 当前状态

本测试设计是计划，当前未运行本表测试。`cargo check -p star-pg-adapter -p star-api-rest --lib -j 4` 仅证明所选 Rust libraries 可编译；不证明测试行为。AC-GTA-01..18 = NOT_RUN；目标数据库/RLS/grants、既有数据与浏览器/Google 配置均无本文件可引用的实测证据。

## §7 修订历史

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.3 | 2026-12-07 | 对齐 SRS/BD/DD v0.3；增加以 AC-GTA-14..18 为首列并直接映射的五个可执行 lifecycle/currentness/平台 grant 用例，要求隔离 PostgreSQL、真实 API/browser、并发 owner 与可审计证据；close-cancel 同时验证 fresh proof、live owner/generation、CAS 与全部依赖 owner receipts。所有新测试保持 NOT_RUN。 |
