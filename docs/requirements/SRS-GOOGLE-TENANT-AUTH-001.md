# SRS-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权

> 版本：v0.3，2026-12-07；状态：实施需求基线；AC-GTA-01..18 仍 NOT_RUN。本文定义目标行为，不证明当前代码、数据库、部署或目标数据已满足。
> 用户决策：首次 Google 登录创建个人租户；团队租户只通过邀请加入。
> 设计：[基本设计](../basic-design/BD-GOOGLE-TENANT-AUTH-001.md)、[详细设计](../detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[测试设计](../test-design/TD-GOOGLE-TENANT-AUTH-001.md)；[Phase 11 WBS](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)。

## §0 目的与边界

定义 Google OIDC 身份如何映射到 Star 用户、个人/团队租户、当前租户成员资格和 Star 会话。Google 只证明外部身份；Star 自己维护租户、成员、角色、邀请、会话撤权和授权事实。租户成员关系不自动产生 Project 成员关系或 Project 权限。

支持个人租户及受邀请加入的多个团队租户。本文不定义 Google Workspace 域自动入驻，不把邮箱域作为组织身份，不把 Google access/refresh token 作为 Star 会话凭证。个人/home tenant 是不可变的 actor RLS 锚点；user-global Memory/Context 的逻辑 owner 始终是 actor，不随当前 tenant、tenant membership 或 JWT tenant claim 改变。账号、tenant、membership、凭据、session 与 platform grant 的生命周期均须由各自 canonical owner 控制。

## §1 术语与信任边界

| 术语 | 定义 |
|---|---|
| 外部身份 | (issuer, subject)；Google subject sub 是稳定身份键，邮箱只是可变资料与邀请匹配属性 |
| Star 用户 | Star 本地持久主体；同一 Google 外部身份始终映射到同一 user_id |
| 租户成员 | user 与 tenant 的可撤销关系，具备 tenant-local role、status 和单调 generation |
| 个人租户 | 首次登录时幂等创建、由该用户拥有的个人 tenant；用户的默认租户 |
| 团队邀请 | 指向一个 tenant、经验证邮箱和 tenant-local role 的一次性邀请 |
| 当前会话 | Star JWT 中固定 tenant、membership 与 generation 的短期授权快照；每个受保护请求仍须复验成员关系当前性 |
| 平台操作员 | 由受控平台运维流程单独授予的全局权限，不由邮箱、tenant-admin 或普通邀请推导 |

## §2 功能需求

| ID | 需求 |
|---|---|
| FR-GTA-001 | 后端必须验证 Google ID token 的签名、允许的 issuer、配置的 audience、过期时间和 email_verified=true；若提供 azp 则必须匹配配置的 client id；无效或配置缺失时 fail closed。 |
| FR-GTA-002 | 外部身份必须以 (issuer, sub) 唯一绑定 Star user。邮箱、显示名可更新，不得用于合并或替换外部身份主键。 |
| FR-GTA-003 | 首次有效登录必须在一个可重试、幂等的持久 owner 事务内建立/取得 user、个人 tenant 和 owner membership；并发登录最终只有一套身份事实。 |
| FR-GTA-004 | 登录成功后必须返回当前 user 可用的 active tenant memberships；选定租户必须来自服务端当前成员资格，切换租户由服务端签发绑定该 membership 的新 Star JWT。 |
| FR-GTA-005 | 团队 tenant 只能由当前有权的 tenant owner/admin 创建邀请；邀请必须有不可预测的一次性 token、只保存 token hash、到期时间及明确 tenant-local role。接受时必须重新验证 Google 身份并匹配已验证邮箱；邀请不可重复消费。 |
| FR-GTA-006 | membership 撤销、停用或 generation 变化必须使旧 session 立即失效。每个接受该 session 的受保护请求须对 membership owner 做当前性检查；检查失败、超时或 owner 不可用均 fail closed。 |
| FR-GTA-007 | 用户只能使用自己 active memberships 中的 tenant；客户端不能通过修改 tenant_id/role 绕过服务端签发与当前性校验。 |
| FR-GTA-008 | tenant-local owner/admin/member 角色只在相应 tenant 的授权上下文中生效。平台操作员必须走独立的受控授予/撤销事实；邮箱匹配不能授予 admin 或平台权限。 |
| FR-GTA-009 | tenant membership 不得替代 Project canonical owner API 的成员授权；Project 列表、读写和 Repository association 必须继续按 Project owner 的当前授权事实裁决。 |
| FR-GTA-010 | 迁移必须明确处理当前固定 Google tenant、历史 Google JWT 与 STAR_ADMIN_EMAIL 配置。未知或无法安全映射的数据不得自动授权或丢弃；迁移门未完成时相关登录/访问保持 fail closed。 |
| FR-GTA-011 | 用户可查看当前 tenant、成员角色和可用 tenant，并能退出/切换；租户管理界面必须来自真实服务端事实。后端未接入时不得把 seed 展示为真实成员、邀请或角色状态。 |
| FR-GTA-012 | Star 不保存 Google access/refresh token。ID token、Star JWT、邀请原始 token、密钥与敏感个人信息不得写入日志。 |
| FR-GTA-013 | active user 可按当前平台 tenant-creation policy 创建 team tenant；创建事务必须同时赋予创建者该 tenant 的 owner membership。创建 team tenant 不得把其成员关系复制到其他 team 或 Project。 |
| FR-GTA-014 | 用户 account 必须有由 Identity owner 管理的 active/suspended/closing/closed 状态和可审计 profile revision。用户本人可更新 profile、以新鲜 Google 证明安全 link/unlink 外部身份、或请求 close；link key 必须全局唯一，unlink 不得移除最后一个可用认证凭据。suspend/reactivate 只允许独立授权的 Identity recovery/security capability。每个状态或身份变更在 owner 事务内递增 account generation 并撤销所有已接受 provider 的 session。close 先进入软关闭；所有依赖资源由各自 owner 通过授权/同意的 disposition receipt 完成转移、保留或关闭且 retention 到期前禁止硬删除。用户可在所有依赖 owner 对该 close generation 都确认未开始不可逆 disposition 或已安全取消后请求 cancel-close；cancel-close 必须重新提供 fresh Google proof，Identity owner 实时确认 identity link、account 仍处于对应 closing generation 并以 CAS 更新，不得接受旧 session 或只凭 owner receipts 重开；成功后须重新认证，旧 credential/session 不恢复。Owner 不可用、收据过期/冲突或任一不可逆 disposition 已提交时禁止恢复。未对账时保持 closing、拒绝访问且不得伪造完成。 |
| FR-GTA-015 | Tenant owner 必须支持 team tenant 的 rename、suspend、reactivate、consented ownership transfer 与 soft close/cancel-close；member/admin 不得关闭或转移 tenant。转移要求当前 owner 发起、目标 actor 明示接受且已是 active owner-eligible member；personal/home tenant owner 永不可转移。tenant 与 membership generation 必须在同一 owner fence 下 CAS/锁定更新，任何并发操作不得产生零个 active owner。suspend/close 立即阻止新业务访问、邀请和 session；仅当所有依赖 resource owner 对同一 close generation 都确认未开始不可逆 disposition 或已安全取消时，当前 owner 才可 cancel-close 并恢复 tenant。由于 closing tenant 的旧 session 已失效，cancel-close 必须用新鲜 Google 证明并实时复验操作者仍是当前 owner，不能恢复旧 credential/session。Owner 不可用、收据过期/冲突或任一不可逆 disposition 已提交时保持 closing；close 还须取得各相关 resource owner 的 disposition/retention receipt 后才可归档或硬删除。 |
| FR-GTA-016 | Membership owner 必须允许成员自行 leave、经授权移除成员、按 tenant-local policy 变更 role/status，并记录 actor、旧/新值、原因与 revision。Owner/admin 权限只能在目标 tenant 内行使；只有当前 owner 可分配/移除 owner role。每个变更递增 membership generation 并使旧 session 失效。事务必须串行化 leave/remove/demote/transfer；拒绝移除、离开或降级最后一个 active owner，除非同一事务成功完成有同意的 owner transfer。 |
| FR-GTA-017 | 每个可被 tenant-backed API 接受的 credential provider 必须登记版本化验证与 currentness adapter。每个受保护请求均须复验 credential 当前性、account status/generation、tenant membership status/generation，以及目标 resource owner 的当前授权；JWT/UI/cache 中的 tenant、role、membership 或 grant snapshot 不是最终授权。provider 无登记、owner 查询失败/未知、撤权事实不完整时 fail closed。撤权须覆盖所有 credential type、HTTP/browser、连接重连与受保护消息操作，以及无人值守 trigger/retry/resume；不能实时 current-check 的 provider 不得访问 tenant-backed API。 |
| FR-GTA-018 | Platform operator grant 必须由独立 platform-grant authority 通过专门授权流程创建、限期/限 scope 授予、撤销和审计；tenant owner/admin、普通用户、email/domain 与 tenant membership 不得 grant、扩权或撤销该事实。每个 grant 记录 subject、scope、grantor、原因、有效期、generation 与审计关联；撤销即时使所有携带该权限的凭据失效。grant 创建、撤销及其审计不可经普通 tenant 管理 API 或邮箱映射旁路。 |

## §3 验收标准

所有 AC 的初始状态为 NOT_RUN。满足源码测试不代表目标数据库/生产通过。

| AC | 验收 |
|---|---|
| AC-GTA-01 | 有效 Google token 可登录；签名、issuer、audience、expiry、email_verified 或存在但不匹配的 azp 任一无效均拒绝，且日志不含 token/email。 |
| AC-GTA-02 | 同一 (issuer, sub) 即使邮箱变化仍命中同一 user；不同 subject 即使共享邮箱也不合并。 |
| AC-GTA-03 | 首次登录与并发重放只产生一个 Star user、一个个人 tenant 和一个 owner membership；失败可安全重试。 |
| AC-GTA-04 | 已有 user 重登保持个人 tenant 稳定；tenant 列表仅包含服务端当前 active membership。 |
| AC-GTA-05 | 有权成员可创建有期限邀请；数据库仅有 token hash；过期、撤销、错租户、邮箱不匹配、重复消费均拒绝。 |
| AC-GTA-06 | 正确 Google 身份接受邀请后获得指定 team membership；邀请后邮箱变更或用户邮箱不匹配时拒绝。 |
| AC-GTA-07 | tenant membership 撤销/停用或 generation 变化后，旧 JWT 下一次受保护请求即拒绝；数据库/owner 不可用时同样拒绝。 |
| AC-GTA-08 | tenant 切换只能经当前 membership API 完成；切换后 JWT tenant/membership/generation 与服务端事实一致，修改请求体不能切换身份。 |
| AC-GTA-09 | 普通邮箱、STAR_ADMIN_EMAIL 或 tenant-admin 身份不会得到平台操作员权限；Project 权限仍需 Project owner 独立批准。 |
| AC-GTA-10 | 非 superuser 连接完成 tenant、membership、邀请表的隔离/RLS 测试；跨 tenant 读写和邀请 token 旁路均被拒绝。 |
| AC-GTA-11 | Google 登录、tenant selector、邀请生成/接受/撤销的浏览器流程使用后端数据，无本地 seed 成功回退。 |
| AC-GTA-12 | 旧固定 tenant/session 的迁移或拒绝路径经显式兼容用例验证；未知目标数据不被自动迁移成有效 membership。 |
| AC-GTA-13 | 当前有权用户创建 team tenant 后仅获得该 team 的 owner membership；失败可安全重试，成员列表与邀请操作由该 owner membership 授权。 |
| AC-GTA-14 | 在隔离 PostgreSQL 与真实 API/browser 流程中验证 profile revision、已验证 Google identity link/unlink、重复 identity 拒绝、最后凭据不可移除、suspend/reactivate/close/cancel-close 的 actor/capability 边界；account generation 变化后所有已接受 credential 均拒绝。cancel-close 必须以 fresh Google proof、Identity owner 对当前 identity/account/close generation 的实时复验与 CAS 完成；只给旧 session、错误/过期 proof、stale generation 或 owner receipt 不得重开。仅当所有依赖 owner 对 close generation 返回新鲜 no-op/safe-cancel receipt 时允许 cancel-close；成功后重新认证，旧 credential/session 仍无效；不可逆 disposition 后必须拒绝恢复，未取得 disposition/retention receipt 时不得完成或硬删除。 |
| AC-GTA-15 | 在隔离 PostgreSQL 与 owner/admin/member browser/API 流程中验证 team rename、suspend/reactivate、双边同意 transfer 与 soft close/cancel-close；并发 transfer/close/cancel-close 不得产生无 owner 状态，personal/home tenant 不可 transfer，只有所有依赖 owner 对同一 close generation 返回新鲜 no-op/safe-cancel receipt 才允许恢复；closing tenant 的旧 session 必须拒绝，cancel-close 只能由仍为当前 owner 且通过新鲜 Google 证明的用户执行，任一不可逆 disposition 后拒绝 cancel，已 suspend/closing/closed tenant 的 API/session/invites 均按状态拒绝。 |
| AC-GTA-16 | 在隔离 PostgreSQL 并发验证 self-leave、owner/admin remove、role assign/change/revoke、owner transfer；越权变更和最后 owner leave/remove/demote 被拒；并发最后-owner操作至多一笔提交，始终保留至少一个 active owner，成功变更递增 generation、审计且旧 session 被拒。 |
| AC-GTA-17 | 对生产 tenant API 实际接受的每种已登记 credential provider 运行有效、过期、撤销、account suspend/close、membership revoke/generation-change、owner timeout 和 unknown provider 用例；每个 route/session/channel 在请求或受保护动作前做同一 currentness 决策，未知/不可用一律拒绝。 |
| AC-GTA-18 | 以独立 platform-grant authority 在隔离数据库/API/browser 流程授予、拒绝、限期、撤销 grant；tenant owner/admin、email/domain、普通 session 无权 grant/revoke；全部决定带审计、generation 与 reason，撤销后旧平台 credential 立即失效，tenant role 与 platform grant 不互相提升。 |

## §4 来源与依赖

- Google 官方 OIDC 文档要求用稳定 sub 识别用户，并验证签名、issuer、audience、expiry；Google 邮箱可变化，域名不能单独证明 Workspace 组织身份：
  - [OpenID Connect | Sign in with Google](https://developers.google.com/identity/openid-connect/openid-connect)
  - [Google OpenID Connect API Reference](https://developers.google.com/identity/openid-connect/reference)
  - [Best Practices for Implementing Sign in with Google](https://developers.google.com/identity/siwg/best-practices)
- Star AGENTS.md：Project canonical owner、tenant 与 Project 授权边界、W/T/M、RLS、缺标比错标及实现/文档一致性规则。
- 当前源码已实现 Google ID-token/JWKS 验证，但固定 tenant、邮箱派生 admin、无 durable membership 是现状差距，不是已验收能力。

## §5 修订历史

| 版本 | 日期 | 修订内容 |
|---|---|---|
| v0.3 | 2026-12-07 | 新增 FR-GTA-014..018 与 AC-GTA-14..18，补齐 user/account、tenant/ownership transfer、membership/role、全 credential currentness、platform grant 生命周期及并发/审计/软关闭边界；定义 account/tenant close-cancel 的 fresh proof、live owner/current generation 与全部依赖 Owner receipt 门，所有新 AC 保持 NOT_RUN。 |
