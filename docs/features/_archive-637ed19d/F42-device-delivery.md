# F42 设备授权与可靠投递

> 状态摘要: 设备注册与撤销端点、JWT 设备声明、每请求 generation 复验、授权码与 refresh 的原子消费，以及 Canvas SSE 撤销关闭已接入运行路径。Identity outbox、Collaboration inbox、授权投影与 relay 以库和 SQL 形式存在且有单元测试，但无生产调用方与 consumer，W17 迁移未被任何运行器应用，撤销 HTTP 路径也不写 outbox，快照/重放 API、READY 门禁、服务身份 capability 与 delivery 表均未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

1. 设备撤销后，该设备的共享读写、画布订阅与已连接 SSE 流在下一次权威复验或唤醒时失效；状态未知或 generation 不匹配时拒绝（fail closed）。
2. 设备身份只来自经签名验证的令牌声明或服务端查询；请求头与请求体中的 actor、tenant、device 不参与授权。
3. 授权码与 refresh 令牌单次消费，并发重放时最多一个请求成功。
4. 撤销事实、审计与撤权 Outbox 事件在 Identity/Auth owner 的同一本地事务中提交或回滚；Collaboration owner 以至少一次语义接收，用 owner-local Inbox 做幂等与隔离，并以 checkpoint 推进连续水位。

需求优先级按撤权闭环的依赖排序：P0 为撤权即时生效与认证原子性，缺失则设备撤销无效；P1 为撤权审计与可靠投递；P2 为恢复、租约与资源预算。

### 1.2 范围内 / 范围外

范围内:

- 设备 enrollment、撤销、设备 binding 表、refresh family 撤销与撤销审计。
- OAuth 授权码与 refresh 令牌的设备绑定原子消费。
- Identity/Auth owner 撤销 Outbox、Collaboration owner 的 Inbox、授权投影、checkpoint 与 relay 的设计目标及其代码切片。
- Canvas SSE 在设备撤销后关闭的行为；画布本身见 F06。

范围外:

- 协作载荷加密与 KMS（SRS-W16-PAYLOAD-04 至 08，`crates/domain-kms` 的 `TranscriptEnvelopeProtector`），本文件不评估其状态。
- 协作草稿、冲突与 resolve 写入（W16-D、WLD-7）；基线中没有对应路由。
- 画布元素、版本与事件历史（见 F06）。
- Neon、Multipass、K3s 的部署验收与容量预算批准。
- 设备管理的前端界面。

## 2. 用户与场景

| 角色 | 场景 | 现状 |
|---|---|---|
| 已登录用户 | 发起设备 challenge，签名后完成 enrollment | ✅ 端点存在（`device_enrollment.rs:85-86`） |
| 已登录用户 | 撤销自己的设备 | ✅ 端点存在；HTTP 路径不写 Outbox（见 §5） |
| 设备客户端 | 以设备令牌读写画布并订阅 SSE | ✅ |
| 设备客户端 | 设备撤销后 SSE 关闭、后续请求被拒 | ✅（租约上限固定为 60 秒） |
| Collaboration owner 服务 | 接收撤权事件，更新授权投影与 checkpoint | ⬜ 无运行路径 |
| 运维人员 | 处理 digest 冲突、sequence gap 与 poison 事件 | ⬜ 无告警出口 |

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-42-01 | 共享写入与读取的身份（actor、tenant、device、generation）只来自已签名 JWT 声明与服务端查询，请求头与请求体中的 device、actor、tenant 不参与授权（SRS-W16-PAYLOAD-01） | P0 | 🟡 | `crates/star-api-rest/src/auth/oauth/middleware.rs:163-207`（设备上下文只读 claims）；`crates/star-api-rest/tests/canvas_device_auth_pg.rs:101-147`（伪造 `x-device-id`、`x-actor-id`、`x-tenant-id` 被忽略，默认运行）；`device_enrollment.rs:52,58`（请求体 `deny_unknown_fields`）。缺口：`local_only`、`sync_pending` 状态不存在（⬜）；`middleware.rs:286-292` 对无设备声明的 GET/HEAD/OPTIONS 放行 |
| FR-42-02 | 设备撤销后，后续 API 读写与画布订阅即时拒绝；generation 不匹配、状态未知或授权目录不可用时 fail closed（SRS-W16-PAYLOAD-02；DD §2.3） | P0 | 🟡 | `middleware.rs:264-275`（`is_active` 撤销映射 `device binding revoked`，查询失败映射 `ServerError`）；`crates/star-api-rest/src/group_api/canvas.rs:1793-1807`（generation 不等返回 forbidden，查询失败返回 feature unavailable）；`crates/star-api-rest/src/group_api.rs:791-810`（`group-context` 只经 `AuthenticatedUser`）。缺口：`group-context` 对无设备声明的令牌不做 generation 复验；无协作 resolve 与冲突路由 |
| FR-42-03 | 授权码与 refresh 单次消费为一条条件更新，并发仅一个成功；刷新轮换保持 client、user、scope、device、generation 绑定（SRS-W16-PAYLOAD-03；DD §2.2） | P0 | ✅ | `crates/star-pg-adapter/src/repository/oauth_authorization_codes.rs:180-183`（条件 UPDATE）；`oauth_refresh_tokens.rs:192-198`（consume）、`:276-292`（绑定比较与设备 `FOR SHARE`）、`:326-332`（rotate 条件更新）；`crates/star-api-rest/src/auth/oauth/handlers.rs:523-534`、`:545`。测试：`crates/star-api-rest/tests/oauth_device_auth_pg.rs:95,175,214`（默认运行，mock 仓储）；`:280,363,484`（需 PostgreSQL，忽略） |
| FR-42-04 | Enrollment：一次性 challenge（TTL 300 秒，每 actor 最多 3 个活跃）、Ed25519 持有证明、服务端分配 device_id（DD §2.1） | P0 | ✅ | `device_enrollment.rs:48`（TTL）、`:90`（创建）、`:142`（完成）、`:179`（Ed25519 验签）、`:260-266`（`proof_message`）；`crates/star-pg-adapter/src/repository/device_bindings.rs:42`（上限 3）、`:267`（`UPDATE ... consumed_at` 单次消费）、`:289-291`（插入 generation 1、status active）。测试：`crates/star-pg-adapter/tests/device_auth_pg.rs:33,129`（忽略） |
| FR-42-05 | 撤销在一个本地事务内推进 generation、撤销 refresh family 并追加审计（DD §2.3） | P0 | ✅ | `device_bindings.rs:341-352`（事务开始于 `:350`）、`:355`（generation+1，status revoked）、`:376`（refresh 撤销）、`:421`（审计插入）；`device_enrollment.rs:240-256`；`db/migrations/2026-10-28-w16-device-auth.sql:31-33`（审计表 append-only 触发器） |
| FR-42-06 | 撤销在同一事务内追加 Identity Outbox 事件，事件与撤销事实同提交或同回滚（SRS-W16-PAYLOAD-09；DD §2.5） | P1 | 🟡 | `crates/star-api-rest/src/device_outbox/identity_owner.rs:88-199`（`revoke_and_publish` 在同一事务写 binding、refresh、audit、outbox）。缺口：`DeviceRevocationOwnerStore`（`identity_owner.rs:58`）无调用方，`device_outbox/mod.rs:61` 仅再导出；生产撤销路径 `device_bindings.rs:341` 不写 outbox |
| FR-42-07 | READY 门禁：切换前 drain 旧 writer 与旧会话；READY 后每个授权 generation 变化与恰好一个同序号 Outbox 事件同事务提交（SRS-W16-PAYLOAD-09、14；DD §2.5.1） | P1 | ⬜ | 基线中无 `event_contract`、`NOT_READY`、`READY` 实现（检索为空）；`identity_owner.rs:115-183` 无就绪判断 |
| FR-42-08 | 事件契约为 metadata-only，含 event_id、event_type、schema_version、tenant、opaque actor/device、generation、stream、source_sequence、occurred_at、correlation 与规范 digest；未知 type 或 version fail closed（SRS-W16-PAYLOAD-10） | P1 | 🟡 | `crates/star-api-rest/src/device_outbox/contract.rs:51-76`（字段）、`:87`（`event_digest`）、`:151-187`（`validate_envelope`）。缺口：无 `status` 与 idempotency 字段；仅有 `device.revoked`，无 activation 事件 |
| FR-42-09 | 流与序号：`stream_id=device_id`、`source_sequence=device_generation`，每个授权相关 generation 变化恰好一个事件；普通 refresh 轮换不产生设备事件（SRS-W16-PAYLOAD-10；DD §2.3、§2.5） | P1 | 🟡 | 代码流键为 `owner_stream_id(tenant, actor)`（`contract.rs:126`；`identity_owner.rs:105`），序号为 `COALESCE(MAX(source_sequence),0)+1`（`identity_owner.rs:183`）。与设计的流键与序号规则不一致（见 §6、§8）。refresh 路径不写 outbox（`identity_device_outbox` 仅在 `identity_owner.rs` 与迁移中出现） |
| FR-42-10 | Collaboration Inbox 双唯一键：`(tenant, event_id)` 与 `(tenant, producer, stream, sequence)`；精确重放返回既有回执，异摘要隔离（SRS-W16-PAYLOAD-11；DD §2.5） | P1 | 🟡 | `contract.rs:281-336`（`decide_apply`）；`db/migrations/2026-11-14-w17-device-outbox-inbox.sql:53`（inbox 主键为六列，无 `(tenant, event_id)` 唯一约束）；`:93`（函数按六列查找 stored row）；`collaboration_inbox.rs:135`（调用）。缺口：同一 event_id 搭配不同业务键没有数据库级拒绝；业务键冲突经 `stale_cursor` 或 `sequence_gap` 分类，不进入设计中的 quarantine 分支 |
| FR-42-11 | 隔离与告警：digest 冲突、双键错配、未知 schema 先 durable 记录隔离信息再 ACK；持久化失败不 ACK 并有界重试（SRS-W16-PAYLOAD-11；DD §2.5） | P1 | 🟡 | `2026-11-14-w17-device-outbox-inbox.sql:59`（incident 表）、`:82`（WORM 触发器）、`:93` 函数体内 `digest_conflict`、`sequence_gap`、`unknown_schema_version` 写入。缺口：无 ACK 路径；`star_identity_outbox_wake` 与 `star_collab_device_invalidated` 无 listener（`group_api/canvas_event_stream.rs:289-290` 只监听设备与画布通道）；无告警 relay |
| FR-42-12 | 接收事务在 Collaboration owner 内同时提交 Inbox、回执、投影与 checkpoint，提交后才确认（SRS-W16-PAYLOAD-15；DD §2.5.2） | P1 | 🟡 | `device_outbox/collaboration_inbox.rs:123-160`（`PgCollaborationInboxStore::apply` 在事务内调用 `commit_device_revoke_event_v1` 后提交）。缺口：无调用方，无 transport 确认路径 |
| FR-42-13 | Relay：至少一次投递、有界退避、profile 切换前 drain（SRS-W16-PAYLOAD-12、13；DD §2.5） | P1 | 🟡 | `device_outbox/relay.rs:31-48`（退避，默认 1 秒至 30 秒）、`:85`（`BoundedRelay`）、`:164-177`（`drain_before_switch`）。缺口：状态仅在内存，无 Outbox 扫描、投递或持久 pending；`relay.rs` 注释所述“由 durable outbox 重建”无对应实现 |
| FR-42-14 | 授权投影只用于加速失效，任何授权仍需权威复验（SRS-W16-PAYLOAD-12、15；DD §1） | P1 | 🟡 | `device_outbox/auth_policy.rs:77-121`（`decide_device_authorization`，纯函数），`:122` 起为测试模块。缺口：无调用方；`collaboration_device_projection` 无写入方 |
| FR-42-15 | 版本化权威快照与有界重放：`DeviceAuthorizationSnapshotV1`、`DeviceAuthorizationReplayPageV1`、`replay_floor`、`reset_required`（SRS-W16-PAYLOAD-12、14；DD §2.5.1） | P2 | ⬜ | 基线中无上述类型、`replay_floor` 列与快照或重放路由（检索为空）；`db/migrations/2026-10-28-w16-device-auth.sql:28` 的 `oauth_device_bindings` 无该列 |
| FR-42-16 | 服务身份与 `identity.device_authorization.read` capability；tenant 取自认证上下文（SRS-W16-PAYLOAD-14；DD §2.5.1） | P2 | ⬜ | 基线中无 `principal_kind` 与该 capability 名称（检索为空）；`crates/star-api-rest/src/auth/mod.rs:100-103` 的设备声明只属于用户令牌 |
| FR-42-17 | 撤权 freshness lease 上限由 Identity 策略给出，Collaboration profile 只能缩短；到期且无法复核时关闭流（SRS-W16-PAYLOAD-15；DD §2.5.2） | P2 | 🟡 | `group_api/canvas_event_stream.rs:75`（`AUTHORIZATION_LEASE` 固定 60 秒）、`:188-200`（到期复验失败即结束流）。缺口：无 Identity 策略来源，无取最小值的计算 |
| FR-42-18 | 连续 checkpoint：按 `(tenant, producer, stream)` 的连续水位推进，gap 时暂停且不以 MAX 跳过；cursor 绑定 transport profile（SRS-W16-PAYLOAD-12、15；DD §2.5.2） | P2 | 🟡 | `contract.rs:189-205`（`InboxCursor::is_bound_to`）、`:281-336`（gap 分支）；`2026-11-14-w17-device-outbox-inbox.sql:57`（checkpoint 表，主键含 `transport_profile_id`）。缺口：无运行时 consumer 更新 checkpoint；`collaboration_inbox.rs:280-289` 的 cursor_handle 为 stream 与 profile 的哈希，而不是 transport 发放的不透明句柄 |
| FR-42-19 | 资源 profile（事件大小、批量、在途、退避、保留期）版本化；profile 缺失时不启动消费者（SRS-W16-PAYLOAD-13；DD §2.5） | P2 | 🟡 | `relay.rs:36-41`（默认退避常量）、`contract.rs:46`（`MAX_CURSOR_HANDLE_LEN` 为 128）、`collaboration_inbox.rs:485-505`（`BoundedReplay::cap`）。缺口：无 profile 版本，无启动门 |
| FR-42-20 | 表的 RLS 与角色分离：Identity 与 Collaboration 表分属各自 owner 角色；全部 tenant 表 ENABLE 与 FORCE RLS（SRS-W16-PAYLOAD-09；BD §3） | P1 | 🟡 | W16：`2026-10-28-w16-device-auth.sql:38-47`、`:72-73`。W17：`2026-11-14-w17-device-outbox-inbox.sql:36`（角色）、`:41-42`、`:60-67`（ENABLE/FORCE）、`:69-75`（策略）、`:87`（归属检查）。缺口：W17 未被任何运行器应用（`scripts/automation` 检索 `w17` 为空），运行时也不执行迁移（`crates/star-pg-adapter/src/lib.rs:201` 的 `apply_migrations` 无调用方） |
| FR-42-21 | Canvas SSE 在设备撤销后关闭已连接流（DD §2.3、§2.4） | P0 | ✅ | `db/migrations/2026-10-28-w16-device-auth.sql:34-37`（binding 行 UPDATE 触发 `star_device_binding_wake`）；`group_api/canvas_event_stream.rs:72`（通道）、`:98-118`（触发器就绪检查）、`:154`（处理器）、`:171`（打开时复验）、`:226-238`（绑定变化时复验，失败即结束流）、`:289-290`（监听）。测试：`crates/star-api-rest/tests/canvas_device_auth_pg.rs:279`（需 PostgreSQL，忽略） |

## 4. 设计

### 4.1 概念模型

- **Identity/Auth owner**：设备 binding、generation、status、refresh family 与撤销审计的唯一事实来源。
- **设备 binding**：主键为 `(tenant_id, device_id)`；`generation` 大于 0，从 1 开始；`status` 为 `active` 或 `revoked`（`db/migrations/2026-10-28-w16-device-auth.sql:28`；`device_bindings.rs:289-291`）。
- **Device generation**：授权相关状态的单调版本号。目标设计中每个 generation 变化对应一个撤权事件（FR-42-09）。
- **撤销事件**：metadata-only 信封，携带稳定身份与规范 digest（`device_outbox/contract.rs:51-87`）。
- **Collaboration owner**：拥有 inbox 回执、授权投影、checkpoint 与 incident，只通过自身事务写入（`2026-11-14-w17-device-outbox-inbox.sql:53-59`）。
- **授权判定**：每次请求的权威复验（binding 与 Project/Run 权限）是唯一正向依据；事件与投影只加速拒绝，不授予权限（`device_outbox/auth_policy.rs:1-12` 模块注释；`middleware.rs:264`；`canvas.rs:1793-1808`）。

### 4.2 数据模型

| 设计关系（DD §2.5.3） | 基线中的关系与位置 | 设计分类 | 状态 |
|---|---|---|---|
| `oauth_device_bindings` | `oauth_device_bindings`，主键 `(tenant_id, device_id)`，`generation > 0`，status 为 active 或 revoked（W16:28）。更新为原位推进，无历史表 | M | 🟡 无 `authorization_event_replay_floor` 列；无 SCD Type 2 历史版本 |
| `identity_device_authorization_event_contract` | 无 | M | ⬜ |
| `oauth_device_authorization_outbox` | `identity_device_outbox`（W17:39），主键 `(stream_id, source_sequence)`，`event_id` 全局唯一，无 `(tenant_id, producer_id, stream_id, source_sequence)` 唯一键 | T | 🟡 |
| `oauth_device_authorization_delivery_work` | 无 | W | ⬜ |
| `oauth_device_authorization_delivery_receipt` | 无 | T | ⬜ |
| `oauth_device_binding_audit` | `oauth_device_binding_audit`（W16:30-33，append-only 触发器） | T | ✅ |
| `oauth_refresh_tokens` | 含 `device_id` 与 `device_generation`（W16:22） | W | ✅ |
| 设备 enrollment challenge | `oauth_device_enrollment_challenges`（W16:25） | W | ✅ |
| `collaboration_device_authorization_inbox` | `collaboration_device_inbox`（W17:53），主键为六列 | T | 🟡 |
| `collaboration_device_authorization_quarantine` | `collaboration_device_event_incident`（W17:59），按四种 reason_code 记录 | T | 🟡 |
| `collaboration_device_authorization_projection` | `collaboration_device_projection`（W17:55），主键 `(tenant_id, consumer_id, actor_id, device_id)` | W | 🟡 |
| `collaboration_device_authorization_checkpoint` | `collaboration_inbox_checkpoint`（W17:57），主键含 `transport_profile_id` | W | 🟡 |

基线还存在 `oauth_credential_tenant_locator`（W16:70），用于按凭据哈希定位 tenant；设计文本未列该表。

### 4.3 接口

| 接口 | 位置 | 状态 | 说明 |
|---|---|---|---|
| `POST /oauth/device/challenges` | `auth/oauth/device_enrollment.rs:85`、`:90` | ✅ | 需已认证用户；请求体只含 `public_key`（`:52` 拒绝未知字段）；返回 challenge 与过期时间 |
| `POST /oauth/device/enrollments` | `:86`、`:142` | ✅ | 请求体为 `challenge_id`、`challenge`、`proof_signature`（`:58` 拒绝未知字段）；成功返回设备令牌 |
| `POST /oauth/device/{device_id}/revoke` | `:87`、`:240` | ✅ | 成功返回 204；不存在或已撤销返回 InvalidGrant（`:252-256`）；不写 outbox |
| `GET /api/v1/worktrees/{worktree_id}/canvas-events/stream` | `group_api/canvas_event_stream.rs:149-154` | ✅ | SSE；设备上下文提取后绑定撤销复验 |
| `GET /api/v1/worktrees/{worktree_id}/group-context` | `group_api.rs:808-810`、`:791-804` | 🟡 | `AuthenticatedUser`；`is_active` 仅对带设备声明的令牌执行 |
| 设备 binding 与 enrollment 的挂载 | `crates/star-api-rest/src/lib.rs:333-341`（`build_oauth_router`） | ✅ | OAuth 设备路由由此合并 |
| 快照与重放 API | 无 | ⬜ | 见 FR-42-15 |
| 设备 read capability 端点 | 无 | ⬜ | 见 FR-42-16 |

端口（Rust trait）：

| 端口 | 位置 | 实现与调用方 | 状态 |
|---|---|---|---|
| `DeviceBindingRepository` | `crates/star-pg-adapter/src/repository/device_bindings.rs:95-140` | `PgDeviceBindingRepository`（`:141` 起）；`group_api.rs:386`、`lib.rs:760` | ✅ |
| `DeviceRevocationOwnerStore` | `device_outbox/identity_owner.rs:58-70` | `PgDeviceRevocationOwnerStore`（`:88` 起）；无生产调用方 | 🟡 |
| `CollaborationInboxStore` | `device_outbox/collaboration_inbox.rs:81-100` | `PgCollaborationInboxStore`（`:123`）、`InMemoryCollaborationInbox`（`:295`）；无生产调用方 | 🟡 |
| relay | `device_outbox/relay.rs:85`（结构体，无 trait） | 无生产调用方 | 🟡 |
| 授权投影策略 | `device_outbox/auth_policy.rs:77` | 无调用方 | 🟡 |
| 授权码与 refresh 仓储 | `star-pg-adapter/src/repository/oauth_authorization_codes.rs`、`oauth_refresh_tokens.rs` | `auth/oauth/handlers.rs:523`、`:545` | ✅ |

### 4.4 状态机与关键流程

- **设备 binding**：`active`（generation = g）经 `revoke` 变为 `revoked`（generation = g+1，`revoked_at` 非空）。撤销只作用于 `status='active'` 且未撤销的行（`device_bindings.rs:355`）；行不被删除。对已撤销设备的重复撤销返回 None，HTTP 层映射为 InvalidGrant（`device_enrollment.rs:252-256`）。
- **Enrollment**：创建 challenge（每 actor 活跃上限 3，TTL 300 秒，`device_bindings.rs:42`、`device_enrollment.rs:48`）→ 验证 SHA-256 哈希与 Ed25519 签名（`device_enrollment.rs:160-180`）→ 单次消费 challenge（`device_bindings.rs:267`）→ 插入 binding（`:289-291`）→ 签发令牌。签发失败时撤销刚绑定的设备（`device_enrollment.rs:203-222`）。
- **授权码兑换**：条件 UPDATE 成功才签发令牌（`oauth_authorization_codes.rs:250-256`；`handlers.rs:545`）。
- **Refresh 轮换**：事务内读取快照 → 核对 client、user、scope、device、generation（`oauth_refresh_tokens.rs:276-283`）→ 设备 generation `FOR SHARE` 复验（`:290-292`）→ 条件 UPDATE 撤销旧令牌（`:326-332`）→ 插入后继与访问令牌（`:403`、`:446`）。失败时回滚并返回 invalid_grant（`handlers.rs:534`）。
- **撤销后的共享读写**：带设备声明的令牌在 `AuthenticatedUser` 路径先经 `is_active`（`middleware.rs:264`）；画布读写经 `authorize_group_scope`，以 `FOR SHARE` 复验 generation（`canvas.rs:1793-1808`）；Run/Worktree 绑定写入同样复验（`run_worktree_bindings.rs:466`）。
- **Canvas SSE**：打开时复验（`canvas_event_stream.rs:171`）；循环等待唤醒或租约到期（`:188`）；工作唤醒、设备绑定唤醒与租约到期都先复验，失败即结束流（`:191-240`）。
- **撤权事件（设计目标，库内实现，无调用方）**：owner 事务推进 binding、撤销 refresh、写审计、插入 outbox（`identity_owner.rs:105-199`）→ 中继投递（无实现）→ Collaboration 事务调用 `commit_device_revoke_event_v1`（W17:93；`collaboration_inbox.rs:135`）。结果集合为 committed、exact_replay、conflict、sequence_gap、stale_cursor、rejected、suspended（`collaboration_inbox.rs:41-77` 与映射函数 `:219-251`）。

### 4.5 权限与安全

- **身份来源**：JWT 声明中的 `device_id` 与 `device_generation`（`auth/mod.rs:100-103`）经签名验证后构造 `AuthenticatedDeviceContext`（`middleware.rs:163-207`）；`sub` 与 `user_id` 相等且非 nil 的检查见 `middleware.rs:193-195`、`:244-248`。
- **generation 复验点**：`AuthenticatedUser` 对带设备声明的令牌调用 `is_active`（`middleware.rs:259-275`；`device_bindings.rs:310-326`）；画布（`canvas.rs:1793-1808`）、Run/Worktree 绑定（`run_worktree_bindings.rs:466`）与 refresh 轮换（`oauth_refresh_tokens.rs:290-292`）各自复验。
- **设备声明要求**：非安全方法在 `AuthenticatedUser` 路径要求设备声明，两个 enrollment 端点豁免（`middleware.rs:286-292`）；`AuthenticatedDeviceContext` 对所有方法要求设备声明（`middleware.rs:197-199`）。
- **未知状态 fail closed**：`is_active` 查询失败返回 `ServerError`（`middleware.rs:271`）；画布 generation 查询失败返回 feature unavailable（`canvas.rs:1805`），不匹配返回 forbidden（`:1806-1807`）。
- **RLS 与角色**：W16 的 binding、challenge、audit 表 ENABLE 与 FORCE RLS（`2026-10-28-w16-device-auth.sql:38-47`）；W17 创建 `star_oauth_credential_owner`、`star_collaboration_owner`、`star_collaboration_runtime`（`2026-11-14-w17-device-outbox-inbox.sql:36`），Collaboration 表策略按 `app.tenant_id` 限定（`:69-75`），函数归 `star_collaboration_owner` 并为 SECURITY DEFINER（`:93-96`）；Identity outbox 策略同时要求 `app.actor_id`（`:44`）。
- **运行时作用域**：Pg 适配器在事务内设置角色与作用域（`device_bindings.rs` 的 `set_oauth_owner_scope`；`device_outbox/identity_owner.rs:215-233`；`collaboration_inbox.rs:255-270`）。
- **事件内容**：事件只含 metadata（`device_outbox/contract.rs:51-76`；W17:88 的 COMMENT）；结构上不含 token、正文或 DEK 字段。
- **对外错误**：撤销不存在与已撤销设备返回同一错误（`device_enrollment.rs:252-256`）。服务身份与 capability 未实现（FR-42-16）。

### 4.6 依赖关系

- `crates/star-api-rest`：`auth/oauth`（设备端点、中间件、JWT）、`group_api/canvas*`（SSE、授权复验）、`device_outbox`（库）。
- `crates/star-pg-adapter`：`DeviceBindingRepository`、OAuth 授权码与 refresh 仓储。
- 数据库迁移：`db/migrations/2026-10-28-w16-device-auth.sql`（由 W16 运行器应用）与 `db/migrations/2026-11-14-w17-device-outbox-inbox.sql`（无运行器应用）。
- 第三方库：`ring`（Ed25519 与 SHA-256）、`sqlx`、`axum`（`device_enrollment.rs` 的 import）。
- 上游功能：F06 统一画布（SSE 路由与画布复验归属）。

4.7 页面设计: 本功能无独立页面，入口见 F06 统一画布（画布 SSE 与设备复验）；设备注册与撤销仅有 HTTP 端点（`crates/star-api-rest/src/auth/oauth/device_enrollment.rs:85-87`），前端无对应界面。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 设备端点与挂载 | `crates/star-api-rest/src/auth/oauth/device_enrollment.rs`；`crates/star-api-rest/src/lib.rs` | ✅ | `device_enrollment.rs:83-87`、`:90`、`:142`、`:240`；`lib.rs:333-341` |
| 设备 binding 仓储 | `crates/star-pg-adapter/src/repository/device_bindings.rs` | ✅ | `:95`、`:154`、`:251`、`:310`、`:341` |
| 请求级设备身份与复验 | `crates/star-api-rest/src/auth/oauth/middleware.rs` | ✅ | `:158-207`、`:209-283`、`:286-292` |
| JWT 设备声明 | `crates/star-api-rest/src/auth/mod.rs` | ✅ | `:100-103`、`:116`、`:233-234`、`:317` |
| 授权码与 refresh 消费 | `crates/star-pg-adapter/src/repository/oauth_authorization_codes.rs`、`oauth_refresh_tokens.rs` | ✅ | `oauth_authorization_codes.rs:180-183`、`:250-256`；`oauth_refresh_tokens.rs:192-198`、`:276-292`、`:326-332` |
| 令牌端点 | `crates/star-api-rest/src/auth/oauth/handlers.rs` | ✅ | `:523-534`、`:545` |
| 画布设备复验 | `crates/star-api-rest/src/group_api/canvas.rs` | ✅ | `:1767-1821`、`:1824-1835` |
| Run/Worktree 绑定复验 | `crates/star-api-rest/src/group_api/run_worktree_bindings.rs` | ✅ | `:466` |
| 画布 SSE 撤销关闭 | `crates/star-api-rest/src/group_api/canvas_event_stream.rs` | 🟡 | 租约固定于 `:75`；其余见 FR-42-21 |
| W16 迁移 | `db/migrations/2026-10-28-w16-device-auth.sql` | ✅ | 由 W16 运行器应用（`scripts/automation/w16a_oauth_pg_acceptance.py`） |
| Identity 撤销 Outbox（库） | `crates/star-api-rest/src/device_outbox/identity_owner.rs` | 🟡 | 无生产调用方（`:58`、`:88`） |
| 事件契约 | `crates/star-api-rest/src/device_outbox/contract.rs` | 🟡 | 字段与 digest 存在；流键与序号规则不同（`:126`、`:183`） |
| Collaboration Inbox 适配器 | `crates/star-api-rest/src/device_outbox/collaboration_inbox.rs` | 🟡 | `:41`、`:81`、`:123-160`；无调用方 |
| 授权投影策略 | `crates/star-api-rest/src/device_outbox/auth_policy.rs` | 🟡 | `:28-77`；无调用方 |
| 中继 | `crates/star-api-rest/src/device_outbox/relay.rs` | 🟡 | `:31-48`、`:85`、`:164`；仅内存状态 |
| 模块导出 | `crates/star-api-rest/src/lib.rs:72` | 🟡 | `pub mod device_outbox;`，仅此一处引用 |
| W17 迁移 | `db/migrations/2026-11-14-w17-device-outbox-inbox.sql` | 🟡 | 无运行器应用（`scripts/automation` 检索 `w17` 为空） |
| 迁移运行器 | `crates/star-pg-adapter/src/lib.rs:201`（`apply_migrations`） | 🟡 | 基线中无调用方 |
| 快照与重放 API | 无 | ⬜ | FR-42-15 |
| READY 门禁 | 无 | ⬜ | FR-42-07 |
| 服务身份 capability | 无 | ⬜ | FR-42-16 |
| 设备管理前端 | 无；`frontend/src/components/settings/IdentityPanels.tsx:194,271` 展示的是本地运行时设备，与设备授权无关 | ⬜ | 检索 `oauth/device` 与 `enrollments` 在 `frontend/src` 无结果 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 撤销 HTTP 路径（`device_bindings.rs:341`）不写 outbox；`revoke_and_publish` 无调用方 | 生产中不产生撤权事件，协作侧无从得知撤销（FR-42-06） | 在撤销路径改为 `DeviceRevocationOwnerStore` 或同事务写 outbox，并以 PostgreSQL 测试覆盖 |
| W17 迁移未被任何运行器或运行时应用 | W17 的表、函数、角色与触发器从未在验收中执行；忽略测试 `identity_owner.rs:393-394` 无法运行（FR-42-20） | 在 PostgreSQL 验收运行器中加入 W17 迁移，并运行 `identity_owner.rs:394` 与 Collaboration 侧测试 |
| 无 consumer、无 relay 循环 | Inbox、投影、checkpoint 无写入路径，投影不产生任何拒绝效果（FR-42-12、13、14） | 实现 Collaboration 侧的认证接收路径与持久 pending 的 relay |
| 流键与序号与设计不一致（`tenant+actor` 流，`MAX+1` 序号） | 无法证明 generation 与序号一一对应；replay 与 gap 规则依赖该键（FR-42-09） | 按 §8 裁决采用 DD 规则，修改 `contract.rs:126`、`identity_owner.rs:105`、`:183`，并以迁移重建键 |
| 无 READY 门禁与 `replay_floor` 列 | legacy writer 切换时基线无法保证，无法安全初始化 floor（FR-42-07、15） | 增加 readiness 控制记录与 binding 的 floor 列，实现 READY 状态机 |
| inbox 主键为六列，无 `(tenant, event_id)` 唯一约束 | 同一 event_id 搭配不同业务键可入库（FR-42-10） | 增加 `(tenant_id, event_id)` 唯一约束，并为业务键冲突增加 quarantine 分支 |
| 无快照与重放 API，无服务身份与 capability | 消费者无法建立 checkpoint，也无法在 `reset_required` 时恢复（FR-42-15、16） | 实现 DTO 与仅服务身份可达的路由，配置 capability 与服务身份映射 |
| SSE 租约固定 60 秒 | 撤权传播上界不可按 Identity 策略配置（FR-42-17） | 引入 Identity 策略来源，取 `min(identity, collaboration)` |
| `group-context` 等读取经 `AuthenticatedUser`，设备复验只对带设备声明的令牌执行 | 无设备声明的共享读取不受设备撤销约束（`middleware.rs:286-292`，FR-42-01、02） | 决定是否要求共享读取携带设备声明，或将无设备声明的访问限定在非协作范围 |
| 无 `local_only`、`sync_pending` 状态 | 无可信设备时草稿可能被当作已共享（FR-42-01） | 由草稿域引入该状态（W16-D，超出本 feature 范围） |
| 无 `principal_kind` 与服务主体 | Agent、插件与用户设备无法区分（DD §2.1） | 在令牌中引入 principal kind 声明 |
| 资源 profile 未版本化，无启动门 | 无法证明并发、队列与重试预算（FR-42-19） | 定义版本化 profile，缺失时拒绝启动消费者 |
| 授权投影与 relay 无调用方、无前端 | 撤权加速路径不存在；运维无法查看设备或投递状态 | 随 consumer 实现接入；前端界面需产品定义 |

## 7. 验收与测试

### 7.1 默认运行的测试（不需数据库）

- `device_outbox` 单元测试共 31 项：`auth_policy.rs` 5 项、`collaboration_inbox.rs` 8 项、`contract.rs` 6 项、`identity_owner.rs` 4 项（内存镜像，`:303`、`:333`、`:354`、`:370`）、`mod.rs` 2 项（迁移结构检查）、`relay.rs` 6 项。与 `docs/WBS.md:117` 记录的 “31 tests” 一致。这些测试验证纯逻辑与内存替身，不证明 SQL 行为。
- `crates/star-api-rest/tests/oauth_device_auth_pg.rs:49,95,133,175,214`：mock 仓储上的 challenge 上限与授权码、refresh 并发单赢家。
- `crates/star-api-rest/tests/canvas_device_auth_pg.rs:101`、`:150`：伪造头部与 legacy 令牌的写入拒绝，使用 `connect_lazy`，不连接数据库。

### 7.2 需要 PostgreSQL 的忽略测试

- `device_outbox/identity_owner.rs:394` `postgres_revoke_transaction_rolls_back_state_and_outbox_together`（需 W17 迁移，见 §6）。
- `crates/star-api-rest/tests/oauth_device_auth_pg.rs:280,363,484`（需 W16 迁移与 `STAR_W16_DEVICE_AUTH_TEST_DATABASE_URL`）。
- `crates/star-api-rest/tests/canvas_device_auth_pg.rs:193`（设备代次陈旧时拒绝画布写入）、`:279`（SSE 撤销关闭）。
- `crates/star-api-rest/tests/device_revocation_http_pg.rs:302,328,493,563`（HTTP 撤销、审计、并发与审计失败回滚；需运行器提供的环回 PostgreSQL 18）。
- `crates/star-pg-adapter/tests/device_auth_pg.rs:34,130`（proof、generation、撤销与 challenge 上限）。

### 7.3 已记录的验收运行（本基线未复现）

- OAuth 仓储 PostgreSQL 18.6 运行 `1b4673269a04435daa1fab5c93333133`，3/3 通过（`docs/automation-design.md:3216`）。以 disposable superuser 与测试专用前置运行。
- Canvas SSE 撤销单用例运行 `49b512fbfe334f0e98e46fe7eae7ea39`，41/41 步骤与精确测试通过（`docs/automation-design.md:3226`）。以 superuser、测试专用 no-op audit/SCD2 与未签名构建证明运行，未应用 replay-offset 迁移。
- W16-A 隔离 PostgreSQL 18 运行 `6af04e5a765446c8b3baaffff126bd52`，70/70 步骤（`docs/design/BD-W16-PAYLOAD-SECURITY-001.md:72`）。

以上均为文档记录的声明，本基线未运行、未复核日志。

### 7.4 已验证与未验证

- 已由代码与默认测试支持：设备端点的挂载与请求校验；JWT 设备声明只读；画布读写与 SSE 的 generation 复验代码路径；授权码与 refresh 的条件消费代码路径；binding 撤销的同事务代码路径（`device_bindings.rs:350`）。
- 未验证：撤销路径写入 outbox 的数据库行为（无调用方）；Collaboration 接收与 checkpoint 的数据库行为（无调用方）；relay 投递与恢复；快照与重放；租约策略；跨实例 SSE 唤醒；W17 角色与 RLS 在目标数据库上的表现；Neon 与 Multipass/K3s 路径；设备撤销后 `group-context` 等非画布读取的行为。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/requirements/SRS-W16-PAYLOAD-SECURITY-001.md`（v0.9） | 需求 01–03、09–15 作为 FR-42-01–21 的来源；§2 验收映射 | 需求 04–08 属于协作载荷加密，与设备授权和投递无关 | 需求 01–03、09–15 纳入；04–08 搁置，见下一行 |
| 同上 SRS 04–08 | 无 | 对应 `TranscriptEnvelopeProtector` 与 KMS，代码与本 feature 无共用路径；seed 中的“21/21 PASS”属于 domain-kms 的 lib 测试，不能作为本 feature 状态 | 搁置，不给状态 |
| `docs/design/BD-W16-PAYLOAD-SECURITY-001.md`（v0.9）§2、§3 | owner 边界、W/T/M 分类、目标关系与索引 | 表名与代码不同（如 `oauth_device_authorization_outbox` 对应 `identity_device_outbox`）；BD 与 DD 对 `oauth_device_bindings` 的 SCD 描述一致 | 表名以代码的当前名称给出，设计名保留在 §4.2 |
| `docs/design/DD-W16-PAYLOAD-SECURITY-001.md`（v0.9）§2.1–§2.5、§6 | 认证链、撤销 Outbox、snapshot/replay、lease、checkpoint、验证门 | 流键与序号规则与代码不符（§6、FR-42-09） | 采用 v0.9 的规则作为设计目标（理由见下一行）；代码偏差在 FR-42-09 标 🟡，不改写设计 |
| 流键与序号的依据冲突：`docs/reports/PHASE-W16-OUTBOX-OWNER-CONTRACT-REVIEW-20261106.md` §3 与 `identity_owner.rs:105,183` | 11-06 审查列出“generation 与 sequence 的关系”为待决；代码的 `MAX+1` 与 `tenant+actor` 流键来自 W17 迁移（2026-11-14） | 11-06 审查未冻结该规则；11-07 的 SRS/DD v0.9 明确冻结为 `source_sequence=device_generation`；W17 代码晚于冻结文本，但其 WBS 状态为“进行中”（`docs/WBS.md:117`），未被接受为设计 | 取最近的设计文本 DD/SRS v0.9 作为设计目标；代码的 `MAX+1` 记为当前偏差（FR-42-09，🟡） |
| `docs/reports/PHASE-W16-OUTBOX-OWNER-CONTRACT-REVIEW-20261106.md` | 推荐 owner 合约 1–7；§5 守门规则 1–9 | 合约 #1 与 #3 的字段与 owner 边界与 DD 一致；§3 的未冻结项已由 v0.9 处理 | 作为依据之一；未冻结项以 v0.9 为准 |
| `docs/reviews/WBS-W16-OUTBOX-OWNER-CONTRACT-REVIEW-20261107.md` | 预合并自审结论“未达到可集成状态”，并列出 DD v0.8 到 v0.9 的修订要点 | 自审不是独立批准，不含状态结论 | 只作过程记录，不作为状态证据 |
| `docs/reports/PHASE-WBS-W16-OUTBOX-OWNER-CONTRACT-20261107.md` | lane 报告：测试设计新增用例均为 `NOT_RUN`；未运行 Cargo 或 PostgreSQL | 报告引用 DD v0.8，基线为 v0.9 | 只作历史证据，不采信为实现状态 |
| `docs/WBS.md:117`（7.17.3） | “进行中，70%，2026-11-14”；称 31 个测试，跨实例恢复与 p99 留后续 | 与代码一致（31 个默认测试，见 §7.1） | 采信为项目状态 |
| `docs/reports/PHASE-W17-W20-IMPL-REPORT.md` | 检索中命中“W17”一词 | 该报告属于 2026-08-29 的 CLI 面板功能，与设备 outbox 的 W17 无关 | 搁置 |
| `docs/features/F06-unified-canvas.md`（FR-06-39 为 🟡；canvas_device_auth_pg 相关条目） | SSE 路由与画布设备复验的归属 | 与本基线的 SSE 结论一致 | 作为边界引用，画布本身不在本文件内评估 |
| `scripts/automation/w16a_oauth_pg_acceptance.py`、`w16a_canvas_sse_pg_acceptance.py`、`w16a_device_revocation_http_pg_acceptance.py` | 运行器应用的迁移清单（W16 与 canvas wakeup） | 三个运行器均不应用 W17；检索 `w17` 无结果 | 采信为运行器事实；W17 列为未验证 |
| `docs/automation-design.md:3216`、`:3226` | 运行记录（OAuth 3/3；SSE 41/41） | 记录为声明，本基线未复现 | 记录于 §7.3，不计为验证 |
| `crates/star-api-rest/src/device_outbox/mod.rs:17-41`（模块注释） | 声称 W17 迁移“由 repository migration runner 应用” | 基线中无运行器应用 W17，`apply_migrations` 无调用方 | 以代码为准，记为 §6 缺口 |
| `crates/star-api-rest/src/device_outbox/relay.rs`（注释） | 声称崩溃后 pending 由 durable outbox 与 checkpoint 重建 | 基线中无该重建代码 | 以代码为准，记为 FR-42-13 缺口 |
| 本文件的优先级 | P0/P1/P2 | 源文档未给优先级 | 按撤权闭环依赖顺序裁定（§1.1） |
| `frontend/src/components/settings/IdentityPanels.tsx` | 展示本地运行时设备 | 与设备授权概念不同 | 搁置，不作为前端证据 |
| `docs/briefs/W16-OUTBOX-OWNER-CONTRACT-REVIEW-20261106.md`、`docs/briefs/WBS-W16-OUTBOX-OWNER-CONTRACT-20261107.md`、`docs/reviews/WBS-W16-OUTBOX-OWNER-CONTRACT-REVIEW-20261106.md` | 仅经检索命中，未逐篇读取 | 未核对内容 | 不作为状态或裁决依据 |
| 其余检索命中（如 `docs/WBS.md` 其他行、`docs/design/DD-LOCAL-INFRASTRUCTURE-001.md`、`docs/architecture/domain-local-runtime.md`、`docs/reports/PHASE-P3-A8-IMPL-REPORT.md`） | 无 | 检索命中的 W17 或 outbox 字样指向其他功能 | 搁置 |
