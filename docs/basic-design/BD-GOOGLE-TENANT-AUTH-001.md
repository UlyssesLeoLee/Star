# BD-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权基本设计

> 版本：v0.3，2026-12-07；状态：局部代码切片已建立；AC-GTA-01..18 全部 NOT_RUN；本版生命周期/API 扩展是目标设计，不代表路由、Owner 或数据库已实现。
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
8. Project memberships/Repository associations 继续由 Project canonical owner 管理；Tenant Membership 不能生成或缓存 Project 授权。user-global Memory/Context 归 actor 所有；personal/home tenant 仅作为不可变 RLS anchor，不授予 Memory/Context 访问权。

## §2 主要流程

### 2.1 Google 登录与个人租户

验证 ID token 的签名、issuer、audience、expiry、email_verified（有 `azp` 时匹配 client id）→ 以 (issuer, sub) 在 owner 事务中解析/创建外部身份与 user → 首次创建时同时创建个人 tenant 和 owner membership → 返回绑定 membership_id/generation 的 Star JWT。tenant 切换另走服务端选择 API，仅可选择当前 active membership。任何写入或当前性读取无法确认时不签发 token。

### 2.2 团队邀请

当前 tenant owner/admin 请求创建邀请 → owner 复验权限和 tenant 状态 → 产生随机 token 并只存其 hash → 返回第一方邀请链接一次，token 放在 URL fragment → 前端取出 token 后立刻清除地址栏 → 被邀请者以 Google 重新认证 → 校验 token hash、期限、状态、email_verified 与邀请邮箱 → 原子消费邀请并创建/恢复 tenant membership、递增 generation → 返回可选 tenant。邮件传送可由未来通知 provider 代接；第一期邀请链接须由有权管理员安全传递。

### 2.3 创建团队 tenant

当前用户显式请求创建团队 tenant → 平台配置校验启用状态与每用户上限 → 同一 tenant owner 事务串行检查 quota 并创建 team tenant 和 active owner membership → 返回该 tenant 的当前 membership session。当前实现默认关闭；只有 `STAR_TEAM_TENANT_CREATION_ENABLED=true` 且 `STAR_TEAM_TENANT_MAX_PER_USER` 为 1..100 整数时开启。任一 policy 或持久化事实未知时不创建。

### 2.4 租户切换和撤权

客户端从 /api/v1/auth/tenants 取得服务端 membership 列表；通过 /api/v1/auth/tenant 选择 tenant 后，服务端重新检查并签发新 Star JWT。生产 app 的全局请求 middleware 对所有 Google JWT 在线核验 membership 当前性；GoogleUser auth 管理 extractor 也执行 owner 检查，设备绑定路由继续独立检查 device。禁用/撤销/role 变化会递增 generation；旧 JWT 不因未过期继续生效。当前性 owner 不可用时 fail closed。

### 2.5 用户 identity/account lifecycle

Identity owner 持久化账户状态 active → suspended → active，或 active → closing → closed，并记录每次 profile revision、identity link/unlink、操作者、时间和原因。profile 更新由本人发起；email 改动仍须 fresh verified Google proof。identity link/unlink 须同时证明现有账户控制权与新 Google subject 控制权，subject key 唯一；不得移除最后一个可用 credential。独立 Identity recovery/security capability 执行 suspension/reactivation，tenant owner/admin 不得停用全局账户。close 是软关闭流程：即时撤销所有 provider session 并拒绝业务访问；各关联资源 owner 分别确认 transfer/retention/close，缺任何 receipt 就保持 closing。用户只能以 fresh Google proof 请求 cancel-close，Identity owner 必须实时确认该 identity 仍链接到当前 actor/account、account 仍在相同 closing generation，并用 CAS 改回 active；所有依赖 owner 还须对同一 generation 确认未开始不可逆 disposition 或已安全取消。未知、过期、冲突 receipt、stale generation 或不可逆 disposition 均拒绝恢复；成功取消只恢复 active，用户必须重新认证，旧 credential/session 不复活。个人/home tenant 与 actor-global Memory/Context anchor 不可转给其他 actor；清理须按其 owner/retention 规则处理。

### 2.6 Team tenant lifecycle 与 owner transfer

Team tenant 状态为 active、suspended、closing、closed；rename 生成新 owner revision，suspend/reactivate/close 只由当前 owner 发起，owner-admin/member 不得越权。Transfer 要求当前 owner 发起并明示同意，目标已是 active owner-eligible member 且单独接受；owner membership 变更与 tenant generation 在同一 Tenant Owner fence 内提交。个人/home tenant 的 owner 由 actor identity 锚定，禁止转移。Concurrent transfer、close、cancel-close、role change、remove/leave 使用同一 tenant/member serialization key 或等价 CAS/locking，任何已提交状态都至少有一个 active owner。Close 先 block 新业务/API、邀请及 session，进入 soft-close；只有每个依赖 owner 对同一 close generation 返回新鲜的 no-op/safe-cancel receipt 且未提交不可逆 disposition 时才可恢复。因为 tenant-local session 在 closing 时失效，owner 必须通过新鲜 Google proof 并实时复验仍具当前 owner 身份；不能用旧 tenant session 取消关闭或使旧 credential 复活。否则 tenant 保持 closing。各 Project/Repository/Run/Memory/Context/其他资源 owner 返回持久 disposition/retention receipt 后才可归档/硬删除，不允许 Tenant Owner 跨 owner cascade update/delete。

### 2.7 Membership/role 和所有 credential 的 currentness

Member 可自愿 leave；有权 admin/owner 可按层级 remove member 或 change role；只有当前 owner 可授予、撤销 owner role。最后一个 active owner 不可离开、移除或降级，须先完成 consented transfer。role/status/generation mutation 在同一 fenced transaction 中追加 append-only audit，递增 membership generation 并撤销全部 credential type 的旧 session。

Tenant-backed API 的所有 accepted credential provider 必须注册版本化 adapter，统一产出 authenticated actor + provider + credential revision，再请求 Identity/Tenant Owner 复验 account status/generation、membership status/generation 和凭据撤销事实；resource Owner 另行复验其资源 scope/currentness。Provider inventory 不完整、未知 provider、Owner timeout/unknown、scope mismatch 或撤权更新未对齐时 fail closed。每次 HTTP/browser 请求、WebSocket/SSE 建连/重连与受保护消息操作、Schedule trigger/retry/resume 都须执行等价 currentness；不能复验的 provider 不得访问 tenant-backed route。JWT claim、客户端选择、缓存或 Vercel auth-function 开关都不作授权事实。

PlatformOperatorGrant 属于独立 Platform Grant Owner，授予/撤销通过单独受控 capability，不经 tenant membership/admin API。grant 带 subject、scope、grantor、理由、有效期、generation 与审计事实；email、tenant role 或相同域名不派生平台权限。撤销同步使携带 grant 的所有 provider credential 失效。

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

详细路由、表约束和用例映射在 DD/TD。现有代码仅有登录/切换、team create、member listing、invite CRUD 与 membership revoke 等切片；account suspend/reactivate/close、identity link/unlink、tenant rename/status/close/transfer、member role-change/self-leave、platform grant grant/revoke 路由未实现。Google membership currentness 不证明每个被 tenant API 接受的 credential provider 都已 current-check；Project Owner current authorization 仍独立缺口。AC-GTA-01..18 全部 NOT_RUN；没有运行完整 browser、目标 PostgreSQL/RLS/grants、OAuth 或这些 lifecycle routes。
