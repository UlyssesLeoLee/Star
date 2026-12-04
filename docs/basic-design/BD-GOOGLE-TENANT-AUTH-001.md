# BD-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权基本设计

> 版本：v0.2，2026-12-04；状态：代码切片已建立并通过定向 Rust 编译；所有 AC NOT_RUN。
> 上游：[SRS-GOOGLE-TENANT-AUTH-001](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md)；下游：[详细设计](../detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[测试设计](../test-design/TD-GOOGLE-TENANT-AUTH-001.md)、[Phase 11 WBS](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)。

## §0 目标、边界与复用

以现有 Google JWKS/ID-token 校验为边界入口，后接 Star 本地 Identity/Tenant Membership Owner。复用现有 JwtConfig、JWT 验签和设备绑定检查；把固定 tenant 与邮箱角色推导替换成持久 owner 返回的 membership。新增能力必须进入生产路由、数据库迁移和前端真实 API；内存/seed 仅可用于隔离测试。

Google OIDC 适配器只验证外部断言并标准化 (issuer, sub, verified_email, display_name)。它不创建 role、不选择任意 tenant，也不拥有 Project 权限。Identity/Tenant Membership Owner 负责 account onboarding、tenant、membership、邀请、generation 和 token issuance facts；每个 owner 在自己的本地事务内提交，不跨 owner 直接写表。

## §1 身份与租户模型

1. ExternalIdentity 由 (issuer, subject) 唯一定位；Google sub 不与 email 混为一谈。email/display name 仅作为当前 verified profile。
2. User 使用 Star 的 UUID。首次有效 Google 登录原子幂等地创建 user、personal tenant（owner=user）和 active owner membership。
3. Tenant 分 personal/team 类型。用户可属于多个 team tenant；个人 tenant 为稳定默认项。membership 有 tenant-local role、状态与单调 generation。
4. TenantInvitation 绑定 tenant、规范化的 verified email、role、创建者、到期时间和 token hash。原始 token 仅在创建响应中返回一次；接受是原子单次消费。
5. 首次登录不按 email domain 自动入 team；只通过邀请加入。邮箱匹配只验证 invitation recipient，不作为身份主键或权限来源。
6. 已登录用户可显式创建 team tenant；创建者仅在该 tenant 获得 owner membership。创建速率/数量受平台 policy 限制，未配置 policy 时创建能力 fail closed。
7. PlatformOperatorGrant 与租户角色分离，走受控部署/运维流程。普通用户、租户 owner/admin 和邮箱均不能隐式获得平台权限。
8. Project memberships/Repository associations 继续由 Project canonical owner 管理；Tenant Membership 不能生成或缓存 Project 授权。

## §2 主要流程

### 2.1 Google 登录与个人租户

验证 ID token 的签名、issuer、audience、expiry、email_verified（有 `azp` 时匹配 client id）→ 以 (issuer, sub) 在 owner 事务中解析/创建外部身份与 user → 首次创建时同时创建个人 tenant 和 owner membership → 返回绑定 membership_id/generation 的 Star JWT。tenant 切换另走服务端选择 API，仅可选择当前 active membership。任何写入或当前性读取无法确认时不签发 token。

### 2.2 团队邀请

当前 tenant owner/admin 请求创建邀请 → owner 复验权限和 tenant 状态 → 产生随机 token 并只存其 hash → 返回第一方邀请链接一次，token 放在 URL fragment → 前端取出 token 后立刻清除地址栏 → 被邀请者以 Google 重新认证 → 校验 token hash、期限、状态、email_verified 与邀请邮箱 → 原子消费邀请并创建/恢复 tenant membership、递增 generation → 返回可选 tenant。邮件传送可由未来通知 provider 代接；第一期邀请链接须由有权管理员安全传递。

### 2.3 创建团队 tenant

当前用户显式请求创建团队 tenant → 平台配置校验启用状态与每用户上限 → 同一 tenant owner 事务串行检查 quota 并创建 team tenant 和 active owner membership → 返回该 tenant 的当前 membership session。当前实现默认关闭；只有 `STAR_TEAM_TENANT_CREATION_ENABLED=true` 且 `STAR_TEAM_TENANT_MAX_PER_USER` 为 1..100 整数时开启。任一 policy 或持久化事实未知时不创建。

### 2.4 租户切换和撤权

客户端从 `/api/v1/auth/tenants` 取得服务端 membership 列表；通过 `/api/v1/auth/tenant` 选择 tenant 后，服务端重新检查并签发新 Star JWT。生产 app 的全局请求 middleware 对所有 Google JWT 在线核验 membership 当前性；GoogleUser auth 管理 extractor 也执行 owner 检查，设备绑定路由继续独立检查 device。禁用/撤销/role 变化会递增 generation；旧 JWT 不因未过期继续生效。当前性 owner 不可用时 fail closed。

## §3 数据与授权边界

| 对象 | 分类 | 关键约束 |
|---|---|---|
| users | Master | user identity 不因 email 变更而改变；变更审计/历史保留按 SCD 设计 |
| external_identities | Master | (issuer, subject) unique；禁止按 email 合并 |
| tenants | Master | tenant type 与 owner 生命周期明确；禁止客户端创建 operator tenant |
| tenant_memberships | Transaction | 当前 status/generation 与审计不可绕过；撤权递增 generation |
| tenant_invitations | Transaction | 只存 token hash；单次消费、expiry、revoke、audit |
| platform_operator_grants | Transaction | 最小化可写主体；不依赖 tenant role/email |

所有持久表必须逐表覆盖 W/T/M 分类、tenant_id 隔离、owner role/grants 和 FORCE RLS 策略；migration 及 least-privilege non-superuser 测试证明其行为。现有 migration 顺序、部署用户和目标库状态须先核对；不得假设生产中不存在旧固定 tenant 记录。

JWT 扩展 membership_id 与 membership_generation，角色来自该 tenant 的 owner 事实。设备 generation 与 tenant membership generation 是独立撤权轴，两者都要复验。未携 membership 的历史 Google placeholder JWT 在迁移截止后拒绝，需重新登录或经显式安全迁移；不回填为默认 admin。

## §4 前端与失败策略

- Google 登录成功后展示服务端 tenant selector；切换通过服务端取新 session，不在客户端修改 claims。
- Tenant 面板的成员、角色、邀请、状态由真实 API 供给。API 未连接、授权不足或加载失败均明确展示不可用状态，不能回退 seed 来确认成功。
- 邀请原始 token 仅提供一次复制/分享；接受页面在提交前显示被邀请邮箱与 tenant 名称，服务端仍需重验。
- 401 表示会话/成员关系无效，应清除本地 Star session；403 表示成员 active 但对当前 tenant action 不足，不改变身份。
- Project 列表/操作仍走 Project owner；tenant selector 不作为 Project ACL。

实现切片已对 auth router 加 `Cache-Control: no-store, max-age=0`，请求 body 限制为 32 KiB；邀请 token 为 64 位 hex，接受请求中的 Google ID token 不超过 16 KiB。当前没有 rate limiter、自动邀请邮件或 operator grant provisioning runbook；team tenant creation 若未设置上述两项环境变量保持禁用。

## §5 验收追踪

详细路由、表约束和用例映射在 DD/TD。Rust `cargo check -p star-pg-adapter -p star-api-rest --lib -j 4` 已通过，但 AC-GTA-01..13 仍 NOT_RUN；没有运行 Rust tests、frontend typecheck/browser、目标 PostgreSQL/Neon/RLS/grants、OAuth 或既有数据迁移。编译成功不证明登录部署或多租户生产可用。
