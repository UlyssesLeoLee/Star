# SRS-GOOGLE-TENANT-AUTH-001 — Google 登录、多租户与成员授权

> 版本：v0.2，2026-12-04；状态：实施需求基线；Phase 11 已有代码切片，AC-GTA-01..13 仍 NOT_RUN。本文定义目标行为，不证明当前代码、数据库、部署或目标数据已满足。
> 用户决策：首次 Google 登录创建个人租户；团队租户只通过邀请加入。
> 设计：[基本设计](../basic-design/BD-GOOGLE-TENANT-AUTH-001.md)、[详细设计](../detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[测试设计](../test-design/TD-GOOGLE-TENANT-AUTH-001.md)；[Phase 11 WBS](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)。

## §0 目的与边界

定义 Google OIDC 身份如何映射到 Star 用户、个人/团队租户、当前租户成员资格和 Star 会话。Google 只证明外部身份；Star 自己维护租户、成员、角色、邀请、会话撤权和授权事实。租户成员关系不自动产生 Project 成员关系或 Project 权限。

支持个人租户及受邀请加入的多个团队租户。本文不定义 Google Workspace 域自动入驻，不把邮箱域作为组织身份，不把 Google access/refresh token 作为 Star 会话凭证。现有 Google ID-token 验证入口是实现起点，当前固定 tenant 与邮箱管理员映射属于待移除的过渡行为。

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

## §4 来源与依赖

- Google 官方 OIDC 文档要求用稳定 sub 识别用户，并验证签名、issuer、audience、expiry；Google 邮箱可变化，域名不能单独证明 Workspace 组织身份：
  - [OpenID Connect | Sign in with Google](https://developers.google.com/identity/openid-connect/openid-connect)
  - [Google OpenID Connect API Reference](https://developers.google.com/identity/openid-connect/reference)
  - [Best Practices for Implementing Sign in with Google](https://developers.google.com/identity/siwg/best-practices)
- Star AGENTS.md：Project canonical owner、tenant 与 Project 授权边界、W/T/M、RLS、缺标比错标及实现/文档一致性规则。
- 当前源码已实现 Google ID-token/JWKS 验证，但固定 tenant、邮箱派生 admin、无 durable membership 是现状差距，不是已验收能力。
