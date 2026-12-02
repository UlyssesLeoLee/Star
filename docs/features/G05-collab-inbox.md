# G05 协同、收件箱与评论

> 状态摘要: 收件箱与通知 REST 已接入 JWT 验签、租户与收件人过滤，持久化依赖 `DATABASE_URL`，缺失时拒绝写入；评论 REST 与通知共用同一存储。`/nema` 协同页只实现本地编辑者登记与诚实降级，实时在线、文件租约写入、冲突协议与语义合并均未接入；反馈与标注在领域层与前端存在，但无生产 HTTP 入口；底栏与右侧聊天栏仅写入本地 store，scoped chat 提交路由在生产中因未装配 workflow 返回 503。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

- 协同: 共享文件以 `.nema` 侧车表示，人与 Agent 围绕同一文件登记、管理编辑者并查看痕迹。写入应在带 fencing token 的文件租约下进行，重叠编辑不静默覆盖，双方草稿保留并形成可恢复冲突。
- 收件箱: 评审请求、评论、提及与系统通知汇入 `/inbox`，支持类别查看、详情、已读与未读切换；通知由业务事件产生。
- 评论与反馈: 评论挂载于父对象，支持作者删除与 @提及；Feedback 作为一级领域对象；AI 生成 diff 的行级标注回喂下一轮 Agent。
- 聊天与即时通信: 右侧栏与底栏统一的 `WORKTREE` / `GLOBAL` 范围，未接入时明确标注；用户间私聊与群聊由服务端持久化。

### 1.2 范围内 / 范围外

| 类别 | 内容 |
|---|---|
| 范围内 | `/nema` 页面与 `frontend/src/lib/nema/`；`crates/domain-collaboration`；`crates/ide-collab-core` 的协调器与租约；`crates/nema-codec` 的所有权仲裁器；`/inbox` 与 `frontend/src/lib/notifications/`；`routes/notifications.rs`、`routes/im.rs`；`crates/domain-notification`；`crates/domain-feedback`、`crates/domain-comment`；`crates/agent-bridge/src/annotate.rs`；`crates/api/src/diff_annotation.rs`（未挂载）；`/development/annotate` 与 DiffAnnotator；`RightChatRail`、`SideChatPanel`、`chatStore`、`/worktree/chat`；右栏即时通信 `DmCenterPanel`、`dmStore`、`imGateway` 客户端；Group API scoped chat 契约 |
| 范围外 | `/collaboration` 画布列表与 A12 BFF WebSocket（F06、F08）；画布事件流 `canvas-events`（F06，本文件仅记录其为复用候选）；FileSession（F12）；看板与看板轮询（F04）；顶栏导航与实时点（F01）；群组页右栏与底栏（F02）；沙盒（F13）；Email、Slack、钉钉的实际发送（仓内无实现）；原生操作系统通知 |

## 2. 用户与场景

| 角色 | 主要场景 | 现状 |
|---|---|---|
| 编辑者（人） | 登记共享文件；增删共同编辑者；查看痕迹；把 `.nema` 打开为任务卡 | 登记与编辑者变更可用，仅浏览器本地 |
| Agent 编辑者 | 以编辑者名称参与；在租约下写入负责的段 | 未接入 |
| 协同负责人 | 查看编辑者状态与冲突；选择合并方；推进验证 | 冲突、合并、验证未接入 |
| 收件人 | 查看收件箱列表与详情；标为已读或未读；打开关联对象 | 可用（REST 已接入） |
| 评论作者 | 发表评论；删除本人评论 | REST 可用，界面无评论入口 |
| 即时通信用户 | 新建私聊或群聊；发送消息；查看未读与已读 | 本地模式 |
| 评审者 | 在 diff 行上写标注，回喂 Agent | 前端 mock，后端未挂载 |
| 对话用户 | 在右栏或 `/worktree/chat` 发消息；切换范围 | 仅写入本地 store |

主要用户故事: S1 收件人打开收件箱并按类别查看；S2 收件人标记已读后列表与计数同步；S3 收件人打开带外部链接的通知；S4 评论作者发表与删除评论；S5 用户与他人私聊或建群；S6 系统在评审请求等节点为收件人生成通知（端到端未成立）；S7 编辑者登记共享文件并在 `.nema` 上协同。

## 3. 需求

判定规则: 可从 `/nema`、`/inbox`、右侧栏或生产二进制路由到达，且被调用的行为计为 ✅；存在但无生产调用方（仅领域层、仅 mock、仅客户端、仅未挂载路由、仅测试调用）计为 🟡 并注明；无代码计为 ⬜。优先级: P0 为数据正确性、授权边界与 INV/AC 门禁；P1 为核心交互与实时状态；P2 为展示与便捷功能。

### 3.1 协同空间（`/nema`）

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-05-01 | 协作数据带 tenant_id，跨租户访问拒绝 | P0 | 🟡 | 领域层 `assert_tenant` 与 `CrossTenantDenied`（`crates/domain-collaboration/src/lib.rs:257-259`）；`.nema` 与 `NemaTaskEntry` 无租户字段，开卡写死租户（`frontend/src/lib/nema/nemaStore.ts:328-329`） |
| FR-05-02 | Presence: 心跳过期后判离线，设计值 60 秒 | P1 | ⬜ | 产品路径无 presence 数据源（`frontend/src/lib/nema/nemaCollaboration.ts:61`）；领域层阈值为 30 秒（`crates/domain-collaboration/src/lib.rs:307`），未接入产品路径 |
| FR-05-03 | 实时订阅: 单连接多订阅，filter 只能缩小可见范围 | P1 | ⬜ | 68ac4b8f 的 `crates/`、`bff/src`、`frontend/src` 中无 `star.v1` 与 `realtime/subscribe` 符号 |
| FR-05-04 | 推送只覆盖授权范围，撤权后关闭订阅并拒绝恢复读取 | P0 | 🟡 | 仅画布事件流逐次重新授权（`crates/star-api-rest/src/group_api/canvas_event_stream.rs:171`、`:191`、`:208`、`:227`）；`.nema` 与任务无推送路径 |
| FR-05-05 | 已连接协作不依赖固定周期轮询，推送由 owner 提交触发 | P0 | 🟡 | 画布组以唤醒通道驱动（`canvas_event_stream.rs:71-72`）；`.nema` 磁盘扫描每 20 秒轮询（`frontend/src/lib/nema/nemaWatcher.ts:137`、`:164`） |
| FR-05-06 | 慢消费者使用有界队列，溢出时标记 resync 并从持久游标恢复，不静默丢弃 | P1 | 🟡 | 唤醒队列容量 64、全进程流数 128（`canvas_event_stream.rs:73-74`）；`ResyncRequired` 信号（`:87`、`:222-224`）；`.nema` 与任务无此路径 |
| FR-05-07 | 持久业务事件与临时实时信号分离 | P1 | 🟡 | 临时唤醒信号 `WakeSignal` 与广播通道（`canvas_event_stream.rs:87-88`、`:122`）；`.nema` 与任务无 owner 事件 outbox |
| FR-05-08 | 草稿按 base_revision 做 owner CAS 保存，不以客户端时钟判定冲突 | P0 | ⬜ | 协调器 `commit_patch` 检查 fencing 与 revision（`crates/ide-collab-core/src/coordinator.rs:247`），无路由，无测试 |
| FR-05-09 | 重叠编辑保留双方草稿，生成同一 conflict_id 的可恢复冲突，经显式 CAS 解决，不做 last-write-wins | P0 | ⬜ | 68ac4b8f 中无 `conflict_id`、`ResolveConflict`、`ReadConflict`；`.nema` 编辑直接改写条目（`nemaStore.ts`，`updateNemaEditors`） |
| FR-05-10 | 冲突对在线双方显示同一持久未读提醒，p99 不超过 1 秒 | P1 | ⬜ | 无冲突实体与推送（同 FR-05-09） |
| FR-05-11 | OT 仅作显式选择后的只读预览，写入须经当前版本 CAS | P2 | ⬜ | 无 OT 实现 |
| FR-05-12 | 编辑者状态诚实降级: 无实时源时只显示"未开始"或"未接入" | P1 | ✅ | `frontend/src/lib/nema/nemaCollaboration.ts:70-87`；`frontend/src/app/(app)/nema/page.tsx:572-573`（`StatusNotice` 实时协作未接入） |
| FR-05-13 | "正在编辑""离线"只能来自实时连接；顶栏实时点反映真实连接状态 | P1 | ⬜ | `NEMA_REALTIME_COLLABORATION_AVAILABLE = false`（`nemaCollaboration.ts:61`），页面未传入 live 源；顶栏实时点为静态 `bg-ok`（`frontend/src/components/AppHeader.tsx:175-181`） |
| FR-05-14 | 当前编辑者由既有身份机制解析，不新建用户体系 | P1 | ✅ | `resolveNemaActor(identities)`（`nemaCollaboration.ts:98`）；页面从主 store 取 identities（`page.tsx:194-195`） |
| FR-05-15 | 编辑者增删，每次变更写入编辑痕迹，并通过 strict profile 往返校验 | P1 | ✅ | `nemaStore.ts` 的 `updateNemaEditors`（`:412-468`）；页面 `handleAddEditor`（`page.tsx:256`）与 `handleRemoveEditor`（`:272`） |
| FR-05-16 | 编辑者变更前复验资源授权，撤权即拒绝 | P0 | ⬜ | `updateNemaEditors` 不做授权判断（`nemaStore.ts:412-468`）；页面无会话闸门 |
| FR-05-17 | 共同编辑者不少于 2 人的共享文件自动生成 `.nema` 侧车，同一路径幂等 | P1 | ✅ | `nemaStore.ts` 的 `registerSharedFile`（`:255-263`，少于 2 人返回 null，已存在条目保留 profile） |
| FR-05-18 | 登记时固定解释器 profile，已登记条目不漂移；legacy 条目不静默升级 | P0 | ✅ | `nemaStore.ts:255-263`（profile 固定）、`:416-421`（legacy 拒绝变更） |
| FR-05-19 | 单人登记不生成侧车，并给出可见反馈 | P2 | 🟡 | 单人返回 null（`nemaStore.ts:256-259`）；页面 `handleRegister` 不检查返回值，成功即关闭表单（`page.tsx:218-227`） |
| FR-05-20 | `.nema` 可打开为任务卡，标题与描述回写绑定的 WorkItem | P1 | 🟡 | 开卡与回写在 `nemaStore`；租户、项目、报告人写死（`nemaStore.ts:328-334`）；打开后跳转 `/work-item/{id}`（`page.tsx:336`） |
| FR-05-21 | 磁盘上 `.nema` 变化同步到记录（仅本地模式） | P2 | 🟡 | 监听仅本地模式（`nemaWatcher.ts:159`）；经 `/api/v1/workspace-files` 读取，生产挂载于 `crates/star-api-rest/src/lib.rs:242` |
| FR-05-22 | 工作集按"任务卡"与"其他"切换；文件列表显示登记人数 | P1 | 🟡 | 切换（`page.tsx:304`）；代码与文档文件列表为样例常量（`page.tsx:93-102`）；人数为登记编辑者数，不是在线人数 |
| FR-05-23 | 五步流水线显示当前阶段并可推进（路由拆分、并行编辑、语义合并、生成代码、验证） | P1 | 🟡 | 高亮固定为第 2 步（`page.tsx:459-464`，`i === 1`）；"推进到 ③ 语义合并"无处理（`page.tsx:698-701`） |
| FR-05-24 | 路由 Agent 按文件拆分：同文件按段分区为协作组，不同文件为独立组 | P2 | ⬜ | 协作组 A、B 为静态示意（`page.tsx:528-560`），无路由逻辑 |
| FR-05-25 | 邀请 Agent 作为编辑者加入 | P1 | ⬜ | 按钮无处理函数（`page.tsx:702-704`） |
| FR-05-26 | 在 CLI 中打开当前任务或文件 | P2 | ⬜ | 按钮无处理函数（`page.tsx:705-707`） |
| FR-05-27 | 写入须持有文件租约；租约带递增 fencing token，过期自动释放，人可随时接管 | P0 | ⬜ | 页面仅有静态说明（`page.tsx:515-517`）；写入不检查租约（`nemaStore.ts:412-468`）；库层 `claim_task`（`coordinator.rs:208`）、`heartbeat`（`:223`）、`reap_expired_leases`（`:357`）无路由、无测试 |
| FR-05-28 | 语义三方合并：不重叠段自动合并，同一字段冲突需选择 | P1 | ⬜ | 无实现；"语义合并"仅为流水线文案 |
| FR-05-29 | `.nema` 生成代码并与 SourceMap 对齐，显示漂移 | P1 | ⬜ | 代码栏为样例 `CODE_LINES`（`page.tsx:105-118`）；漂移文字写死（`page.tsx:501`） |
| FR-05-30 | 验证结果（构建、测试、沙盒、漂移、许可证）写回任务卡 | P2 | ⬜ | 页面无第 5 步视图，无写回实现 |
| FR-05-31 | 从本地文件选择共享文件；从 Branch 选择文档或代码；导入表格与文本 | P2 | 🟡 | 本地文件选择（`page.tsx:430`，`LocalFolderBrowser`）；Branch 选择与导入无实现 |
| FR-05-32 | 文档与表格视图，段落级租约标记 | P2 | ⬜ | `CODE_FILES`、`DOC_FILES` 未被引用（`page.tsx:100-102`）；无段落视图 |
| FR-05-33 | 协作数据存为 owner 表，带 RLS，完成 W/T/M 分类 | P1 | ⬜ | 无 presence、subscription、草稿、冲突表 DDL；`db/migrations/2026-11-14-w17-device-outbox-inbox.sql:53-59` 仅有设备撤权用 `collaboration_device_*` 表 |
| FR-05-34 | 同一 `.nema` 的编辑状态对所有协作者可见 | P1 | ⬜ | 持久化仅浏览器 localStorage（`nemaStore.ts:470`，键 `star-nema-files`） |
| FR-05-35 | 跨租户推送尝试与编辑者变更写入审计 | P2 | ⬜ | `crates/domain-collaboration/Cargo.toml` 无审计依赖；痕迹只存在于源文件内 |
| FR-05-36 | 未接通授权数据的协作内容显示未接入状态，不以示例数据冒充 | P0 | 🟡 | 规约预览为写死文档（`page.tsx:170`）；代码栏与协作组为样例（`page.tsx:105-118`、`:528-560`）；约束见 `AGENTS.md:22` |

### 3.2 收件箱与通知

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-05-37 | 收件箱列表与详情：按创建时间倒序，选中条目显示标题、正文、发送者与时间 | P0 | ✅ | 拉取 `frontend/src/app/(app)/inbox/page.tsx:101`；详情外链 `:289-291`；服务端排序 `crates/star-api-rest/src/routes/notifications.rs:2022-2070` |
| FR-05-38 | 类别过滤：全部、评审请求、评论、通知 | P0 | 🟡 | 分类为前端文本规则 `categoryOf`（`page.tsx:51-55`）；后端 `kind` 过滤存在（`notifications.rs:2022-2045`），页面未使用 |
| FR-05-39 | 标为已读与未读，乐观更新，失败回滚 | P0 | ✅ | 页面 `markRead`、`markUnread`（`page.tsx:124`）；服务端 `patch_notification_read_verified`（`notifications.rs:2171-2206`）、`mark_notification_read_verified`（`:2207-2241`） |
| FR-05-40 | 未接入、未授权、失败、空态诚实呈现，不回落到 mock 数据 | P0 | ✅ | real-mode 未开启（`page.tsx:94-98`）；错误映射 `inferNoticeState`（`page.tsx:154-163`）；`frontend/src/components/status/StatusNotice.tsx` |
| FR-05-41 | 在 Branch 中打开: 跳转到通知关联的应用内对象 | P1 | 🟡 | 仅 `subject_url` 存在时渲染外链并以新标签页打开（`page.tsx:289-296`）；无应用内路由映射 |
| FR-05-42 | 未读计数: 页头与侧栏 | P1 | 🟡 | 页头由已加载列表计算（`page.tsx:146`、`:181`）；后端 `unread_count_verified`（`notifications.rs:2073-2097`）；`fetchUnreadCount` 无调用方（`frontend/src/lib/notifications/notificationsApi.ts:184`）；侧栏计数硬编码（`frontend/src/lib/nav/registry.ts:182`，`count: 5`） |
| FR-05-43 | 六个旧入口（notification、comment、audit、feedback、search、context）统一进入收件箱，并按 `type` 过滤 | P1 | 🟡 | 重定向规则（`frontend/src/lib/redirects.ts:105-120`）；收件箱页面不读取查询参数 `type` |
| FR-05-44 | 通知分类与后端枚举一致: review_request、comment、mention、system | P1 | 🟡 | 后端解析 `parse_notification_kind`（`notifications.rs:1556-1568`）；页面按文本规则分类（`page.tsx:51-55`） |
| FR-05-45 | 业务事件触发通知: 评审请求、评论、提及、系统事件 | P0 | 🟡 | 手工创建 `create_notification_verified`（`notifications.rs:2098-2170`）；评论创建写入 outbox 事件 `comment.created`（`:2307-2330`），但 HTTP 路径不携带收件人，不产生通知；评审请求等事件源无生产调用方 |
| FR-05-46 | 默认降噪（INV-N-07）: 突破事件必送，其余默认抑制 | P0 | 🟡 | 分类与判定 `crates/domain-notification/src/lib.rs:124-141`；`dispatch` 中执行抑制（`:715-731`）；生产路径无调用方 |
| FR-05-47 | Agent 完成与需要用户介入为突破事件（FR-ORCA-040） | P1 | 🟡 | 事件枚举 `crates/domain-notification/src/lib.rs:72-75`；突破判定 `:109-110`、`:134-135`；仅领域层与测试 |
| FR-05-48 | 未读判定与侧栏加粗（FR-ORCA-041） | P1 | 🟡 | 判定 `crates/domain-notification/src/lib.rs:334`；侧栏渲染数字徽标（`frontend/src/components/nav/SidebarShortcuts.tsx:222`），加粗未见（❓） |
| FR-05-49 | 渠道注册与启停（Email、InApp、Slack、DingTalk，本人操作） | P1 | 🟡 | 端口 `register_channel`（`lib.rs:481`、`:634`）；无更新与删除端口（`lib.rs:479-508`）；无渠道 REST |
| FR-05-50 | 模板维护仅限 Project 或 Tenant 管理员（INV-N-04） | P2 | 🟡 | 领域校验于 `upsert_template`（`lib.rs:668`）；无 REST 或界面入口 |
| FR-05-51 | 渠道实际发送: Email、Slack、钉钉、站内推送 | P1 | ⬜ | `dispatch` 直接写入 `Sent`（`lib.rs:767`，注释 MVP）；无渠道适配器 |
| FR-05-52 | 异步投递，不阻塞业务事务（INV-N-02） | P1 | 🟡 | 事务式 outbox 写入（`notifications.rs:581`、`:865`）；投递由请求内 `NotifyRelay::drain` 同步执行（`:2320-2324`）；无后台 worker |
| FR-05-53 | 失败指数退避重试，最多 5 次，超限进入死信（INV-N-06） | P1 | 🟡 | `OUTBOX_MAX_RETRY = 5`（`notifications.rs:158`）；退避与死信测试 `crates/star-api-rest/tests/notify_im_endpoints.rs`（`outbox_retry_backoff_caps_and_dead_letters`）；无定时重试 worker |
| FR-05-54 | 通知标题与正文不可修改（INV-N-05） | P1 | ✅ | PATCH 仅写入 `read`（`notifications.rs:2171-2206`，`set_notification_read(&id, req.read)`） |
| FR-05-55 | 租户隔离（INV-N-01） | P0 | ✅ | 生产挂载 `routes::notifications::router()` 与 `comments_router()`（`crates/star-api-rest/src/lib.rs:179-180`），使用已验证 actor（`notifications.rs:1359-1377`）；列表与计数按 actor 租户过滤，跨租户请求返回 `cross_tenant_denied`（`:2022-2040`） |
| FR-05-56 | 个人通知仅本人可读与改（INV-N-03） | P0 | 🟡 | 个人通知校验收件人，不符返回 `recipient_denied`（`notifications.rs:1485`、`:2171-2206`）；`recipient_user_id` 为空的租户广播对同租户所有成员可见（`notifications.rs:194`、`:496-497`） |
| FR-05-57 | 通知与 IM 接口的身份认证（JWT） | P0 | ✅ | `verify_jwt_and_inject_actor`（`notifications.rs:1282-1315`）包裹 `router()` 与 `comments_router()`（`:1359-1372`）；IM `router()` 同样包裹（`crates/star-api-rest/src/routes/im.rs:918-925`）；无 JWT 配置时为 deny-all（`notifications.rs:1261-1273`） |
| FR-05-58 | 通知存储: 生产持久化，缺失时拒绝写入，不以内存冒充回执 | P0 | 🟡 | 存储选择 `production_store`（`notifications.rs:1220-1240`）: 有 `DATABASE_URL` 用 `PgNotifyStore`，否则 `InMemoryNotifyStore::unavailable`，写入经 `ensure_writable` 拒绝（`:423-430`）；表 DDL 常量 `NOTIFY_PG_DDL`（`:648`）仅测试执行，生产启动不建表，`db/migrations` 无对应迁移 |
| FR-05-59 | 通知列表分页: `limit` 与 `offset` | P1 | 🟡 | 后端 `DEFAULT_LIMIT = 20`、`MAX_LIMIT = 200`（`notifications.rs:154-156`）；页面固定 200 条，无翻页界面（`page.tsx:101`） |
| FR-05-60 | 收件箱经 real-mode 访问真实 API，并注入 Bearer 凭证 | P0 | ✅ | `frontend/src/mocks/real-mode.ts:22-69`；`frontend/src/lib/notifications/notificationsApi.ts:96-130`（`realFetch` 于 `:100`） |
| FR-05-61 | 通知模板的内容渲染与 XSS 防护 | P2 | ⬜ | 无模板引擎实现 |
| FR-05-62 | 命令端口 `update_channel`、`delete_channel`、`mark_all_read` 与错误码 N-001 至 N-005 | P2 | ⬜ | 命令端口仅含 `register_channel`、`upsert_template`、`dispatch`、`mark_read`（`crates/domain-notification/src/lib.rs:479-508`） |

### 3.3 即时通信

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-05-63 | 私聊与群聊: 同一成员集合幂等复用；一名对方为私聊，两名及以上为群聊 | P0 | 🟡 | 服务端 `create_conversation_verified`（`crates/star-api-rest/src/routes/im.rs:1626-1636`），幂等测试 `notify_im_endpoints.rs`（`verified_dm_creation_is_idempotent_per_tenant`）；前端 `frontend/src/lib/chat/dmStore.ts:178-209` 仅本地 |
| FR-05-64 | 消息发送、会话内序号、本端未读与已读回执 | P0 | 🟡 | 服务端 `send_message_verified`、`mark_read_verified`（`im.rs:1651-1683`）；前端本地实现（`dmStore.ts`）；前端无 `/api/v1/im` 调用 |
| FR-05-65 | 会话与消息跨用户、跨设备共享 | P0 | ⬜ | 前端仅写入 `localStorage`（键 `star-dm-conversations`，`dmStore.ts:24`）；服务端无 `DATABASE_URL` 时使用 `InMemoryImStore`（`im.rs:880-912`，允许内存写入并记录 warn） |
| FR-05-66 | 诚实的实时状态: 未接入时标注"本地模式"，不冒充实时送达 | P0 | ✅ | `frontend/src/components/chat/DmCenterPanel.tsx:175-176`、`:186`、`:375`、`:394` |
| FR-05-67 | IM1.0 网关实时收发: 认证、确认、重连、心跳、断线队列 | P1 | 🟡 | 客户端 `frontend/src/lib/chat/imGateway.ts`（心跳默认 25000 ms `:167`，退避上限 30000 ms `:169`）；默认地址 `ws://localhost:9001`（`:187`）；仓内无 IM WebSocket 服务端 |
| FR-05-68 | 群主角色与 500 人上限 | P2 | 🟡 | `MAX_GROUP_MEMBERS = 500`（`im.rs:125`）；前端无角色展示 |
| FR-05-69 | 在线成员（presence） | P2 | 🟡 | `presence` 恒返回 `connected: false` 与空成员（`im.rs:1611-1620`） |
| FR-05-70 | 消息类型: image、file、sticker、custom | P2 | ⬜ | 服务端仅接受 `kind == "text"`（`im.rs:1379`） |
| FR-05-71 | 即时通信的当前用户来自登录态 | P0 | ⬜ | `DM_CURRENT_USER_ID = "usr-001"`（`dmStore.ts:102`）；`setCurrentUserId` 无登录态注入 |

### 3.4 评论、反馈与标注

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-05-72 | Feedback 为一级领域对象: intent、expected_behavior、preserve、prohibit，作者为 user 或 agent，禁止降级为 Comment | P0 | 🟡 | 实体字段 `crates/domain-feedback/src/entity.rs:26-75`；运行时无创建入口；MCP 资源 `feedback://{id}` 以 nil 租户读取，恒为 None（`crates/star-mcp/src/handlers/feedback.rs:56-84`） |
| FR-05-73 | Feedback 6 状态机与迁移规则 | P0 | 🟡 | `FeedbackStatus` 枚举（`crates/domain-feedback/src/value_object.rs:65`）；迁移逻辑 `service.rs:258-343`，无生产调用方 |
| FR-05-74 | Feedback Target 类型覆盖 | P0 | 🟡 | `FeedbackTarget` 11 个变体（`value_object.rs:222-259`）；注释标明缺 RuntimeLog、PullRequest、ReviewFinding（`value_object.rs:211-216`） |
| FR-05-75 | Target 创建时必须可解析到存在的对象（INV-FB-02） | P0 | ⬜ | `crates/domain-feedback/src/invariants.rs:16-20` 为占位；`service.rs:120-161` 无存在性检查 |
| FR-05-76 | Supersede 必须显式引用 successor（INV-FB-04） | P1 | 🟡 | `service.rs:285-288`，仅内存服务路径 |
| FR-05-77 | Feedback 与 Comment 语义分离 | P0 | 🟡 | 两个独立 crate（`crates/domain-feedback/src/lib.rs:35-42`；`crates/domain-comment/src/lib.rs:1-20`）；`/feedback`、`/comment` 重定向至 `/inbox`（`frontend/src/lib/redirects.ts:106-116`） |
| FR-05-78 | 租户隔离，必带 tenant_id，跨租户拒绝（INV-FB-06、INV-C-01） | P0 | 🟡 | 领域校验（`crates/domain-feedback/src/service.rs:77-82`；`crates/domain-comment/src/lib.rs:559-569`）；评论 REST 按 actor 租户（`notifications.rs:2271-2290`） |
| FR-05-79 | AI 作者记录 `author_agent_id`（INV-FB-07、INV-C-05） | P1 | 🟡 | Feedback 的 `is_agent` 分支（`service.rs:129-131`，注释称应取自 session）；Comment 结构（`crates/domain-comment/src/lib.rs:147-173`） |
| FR-05-80 | 每次 Feedback 状态迁移写入审计（INV-FB-03） | P1 | ⬜ | `invariants.rs:22-26` 为占位；迁移未调用 domain-audit |
| FR-05-81 | 跨 Worktree 禁止自动修改（INV-FB-05） | P1 | 🟡 | 仅迁移时校验（`service.rs:289-296`）；创建时传入 `None`（`service.rs:126`） |
| FR-05-82 | 消费追踪 `FeedbackConsumedEvent` | P1 | 🟡 | 内存实现（`service.rs:434-462`）；无调用方 |
| FR-05-83 | Feedback 收件箱按 severity 与 created_at 排序，排除终态 | P1 | 🟡 | 服务端查询（`service.rs:516-560`）；收件箱页面无 feedback 分类 |
| FR-05-84 | Feedback REST 接口（12 个端点） | P0 | ⬜ | `crates/star-api-rest/src/lib.rs` 挂载表中无 `/feedbacks` 路由 |
| FR-05-85 | 评论: 正文、父对象、作者 user 或 agent、编辑、删除 | P0 | 🟡 | REST 生产挂载（`crates/star-api-rest/src/lib.rs:179-180`）；创建、列表与删除见 `notifications.rs:2242-2375`；作者仅为 user，不经 `domain-comment` |
| FR-05-86 | 评论软删除并保留历史，列表隐藏已删除项 | P1 | 🟡 | 领域层软删除（`crates/domain-comment/src/lib.rs:636-674`）；REST 删除为物理删除 `remove_comment`（`notifications.rs:2346-2375`） |
| FR-05-87 | 仅作者可删除本人评论 | P1 | ✅ | `delete_comment_verified` 作者比对（`notifications.rs:2346-2375`，`not_comment_owner` 于 `:1459`）；测试 `crates/star-api-rest/tests/comment_endpoints.rs` |
| FR-05-88 | @提及生成 Mention 记录并触发通知（INV-C-06） | P1 | ⬜ | 领域 `Mention` 实体（`crates/domain-comment/src/lib.rs:239-248`）未被 `create_comment`（`:559-595`）写入；REST 无 mentions 字段 |
| FR-05-89 | 评论发表时为收件人生成评论类通知 | P2 | ⬜ | relay 支持 `notify_recipients` 扇出（`notifications.rs:1126-1182`），HTTP 路径未提供收件人 |
| FR-05-90 | 同一 (comment, user, emoji) 反应唯一（INV-C-03） | P2 | 🟡 | `crates/domain-comment/src/lib.rs:676-705`，仅领域与集成测试调用 |
| FR-05-91 | 附件: object_key 带租户前缀，大小上限 50 MB，预签名下载 | P2 | 🟡 | 前缀校验（`crates/domain-comment/src/lib.rs:273-279`，仅领域层）；上传无大小校验（`:707-735`）；无预签名 URL |
| FR-05-92 | 在 AI 生成 diff 的任意行写标注（FR-ORCA-035） | P1 | 🟡 | 组件 `frontend/src/components/DiffAnnotator.tsx`；页面 `frontend/src/app/development/annotate/page.tsx` 数据为演示 mock；后端无路由 |
| FR-05-93 | 标注回喂 Agent，作为下一轮 prompt 的结构化反馈 | P1 | 🟡 | `AnnotationRegistry::feed_to_agent`（`crates/agent-bridge/src/annotate.rs:268-275`）；prompt 重组未实装（`annotate.rs:18-19`） |
| FR-05-94 | 标注行号为 1-based 半开区间，start 不小于 1 且不大于 end | P2 | 🟡 | 后端 `crates/agent-bridge/src/annotate.rs:187-197`；前端 `frontend/src/lib/api/annotations.ts:131-140` |
| FR-05-95 | 标注 HTTP 契约（目标 `/api/v2/annotations`） | P1 | ⬜ | 前端 `API_BASE = "/api/v2"`（`annotations.ts:25`）仅由 MSW 实现（`frontend/src/mocks/handlers/annotations.ts:27`）；`crates/api/src/diff_annotation.rs:307-321` 的 `/v1/diff-annotations` 未被任何服务挂载 |
| FR-05-96 | 评论与反馈数据库表，W/T/M 分类，启用 RLS | P1 | ⬜ | 评论表仅为 `NOTIFY_PG_DDL` 中的 `p0_comments`（`notifications.rs:648-656`），生产不建表；feedback 表无定义；`db/migrations` 无对应迁移 |
| FR-05-97 | Feedback 前端页面（Open 列表、状态机图、历史） | P1 | 🟡 | `frontend/src/app/feedback/page.tsx` 使用本地 store（`:31`）；路由已重定向，不可达 |
| FR-05-98 | MCP 协作资源（comment、notification、collaboration） | P2 | 🟡 | `comment://` 返回硬编码 mock（`crates/star-mcp/src/handlers/comment.rs:30-41`）；`notification.rs:29` 与 `collaboration.rs` 标注为 Phase H mock |

### 3.5 聊天栏、底栏与 scoped chat

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-05-99 | 全局右侧栏挂载于所有 Worktree 群组与应用界面 | P0 | 🟡 | `frontend/src/components/AppShell.tsx:21`、`:77`；提供 AppShell 的布局: `frontend/src/app/(app)/layout.tsx:51`、`frontend/src/app/canvas/layout.tsx:18`、`frontend/src/app/ops/layout.tsx:18`、`frontend/src/app/worktree/layout.tsx:18`；其余顶层路由未挂载 |
| FR-05-100 | 收起（56 px）与展开（320 px）切换，状态写入 localStorage，驱动主区右侧留白 | P0 | ✅ | `frontend/src/components/chat/RightChatRail.tsx:58`、`:68`（`star-chat-rail-open`）；`:73`、`:80`（`--chat-rail-w`）；`AppShell.tsx:59` |
| FR-05-101 | 默认展开并显示聊天 | P0 | 🟡 | 默认收起（`RightChatRail.tsx:53`，`useState(false)`）；产品规则见 `AGENTS.md:22` |
| FR-05-102 | `WORKTREE` / `GLOBAL` 范围切换，范围持久化 | P0 | ✅ | `RightChatRail.tsx:232-238`（`setChatScope`，`aria-pressed`）；`frontend/src/lib/chat/chatStore.ts:317`（键 `star-chat-store:v1`） |
| FR-05-103 | 发送请求携带显式 scope 与会话标识，经服务端提交 | P0 | ⬜ | 发送仅调用本地 `reply`（`frontend/src/components/chat/SideChatPanel.tsx:226`、`:231`）；`submitScopedChatMessage` 无调用方（`frontend/src/lib/group/worktreeGroupApi.ts:1156`） |
| FR-05-104 | `GLOBAL` 必须选择授权目标，提交前复验，目标不可用时保留草稿 | P0 | 🟡 | 本地复验位于 `SideChatPanel.tsx` 的 send 函数 GLOBAL 分支（约 `:202-217`）；服务端逐个授权代码存在（`crates/star-api-rest/src/group_api/scoped_chat.rs:298-307`），生产不可达（FR-05-109） |
| FR-05-105 | 任务卡打开聊天话题，同一任务复用同一话题 | P0 | 🟡 | 复用查找 `openTopicForTask`（`chatStore.ts`）；入口 key 不一致: `frontend/src/components/board/KanbanCard.tsx:192` 与 `frontend/src/app/(app)/work-item/[id]/page.tsx:58` 使用 `item.key`，`frontend/src/components/board/WorkItemDetailDrawer.tsx:945`、`:958` 使用 refId |
| FR-05-106 | 全局会话与子会话树，支持新建会话 | P1 | 🟡 | 树形渲染 `SideChatPanel.tsx:158-200`；本地种子会话 `chatStore.ts:134-138` |
| FR-05-107 | 消息持久化到后端，并由 Agent 生成回复 | P0 | ⬜ | 仅写入本地 store；`bff/src/routes/chat.rs:240` 返回固定桩文本；`crates/api/src/chat.rs:191-284` 未挂载 |
| FR-05-108 | 后端未接入时禁止发送并显示未接入状态，不以本地消息冒充真实记录 | P0 | 🟡 | 发送提前返回（`SideChatPanel.tsx:202-205`）、按钮禁用（`:578`）、未接入说明（`:586-593`）；`frontend/src/app/worktree/chat/page.tsx:84`、`:89` 无门控直接写入本地 |
| FR-05-109 | 提交路径可用: scoped chat 在 workflow 装配后接收消息 | P0 | 🟡 | 路由 `scoped_chat.rs:164-173`；`with_scoped_chat_workflow` 无调用方（`crates/star-api-rest/src/group_api.rs:430`）；workflow 缺失时返回 503 `feature_unavailable`（`scoped_chat.rs:330-334`，`group_api.rs:623-628`） |
| FR-05-110 | 幂等提交: `Idempotency-Key`（UUID）、请求指纹、消息不超过 32 KiB、授权目标不超过 20 个 | P0 | 🟡 | 上限常量 `scoped_chat.rs:35-38`；幂等键校验 `:450`；消息与目标校验 `:359-366`；生产不可达（FR-05-109） |
| FR-05-111 | 授权目标列表: 分页、`limit` 1..100、稳定排序 | P0 | ✅ | `scoped_chat.rs:177-200`（`clamp(1, MAX_TARGET_PAGE_SIZE)` 于 `:187`）；挂载 `group_api.rs:823`；群组页调用 `frontend/src/app/worktree/[id]/group/page.tsx:1013` |
| FR-05-112 | 聊天元数据与正文分层存储，七张表启用 RLS | P0 | 🟡 | 建表 `db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql:31`、`:44`、`:64`、`:80`、`:128`、`:144`、`:161`；RLS 自 `:204` 起；`PgScopedChatWorkflow`（`crates/star-api-rest/src/group_api/scoped_chat_store.rs:66-88`）未被装配 |
| FR-05-113 | 正文加密存储，默认保留不超过 90 天，到期物理删除 | P0 | ⬜ | `TranscriptBodyProtector`（`scoped_chat_store.rs:57`）无实现；无到期清理代码 |
| FR-05-114 | Run 归属的规范路由 `/api/v1/engineering-runs/{id}/chat/*` | P1 | ⬜ | `star-api-rest` 中聊天路由仅挂于 worktree 前缀（`scoped_chat.rs:167-173`） |
| FR-05-115 | 底栏输入经 L0 `parse_intent` 解析并派发 TMO 节点 | P1 | ⬜ | `parse_intent` 仅被引用（`scripts/automation/task_ops/nodes/bulk_node.py:32`），无定义 |
| FR-05-116 | 本地聊天内容有上限，超出分页或裁剪 | P1 | ⬜ | `chatStore.ts` 持久化配置（`:317`）无容量上限 |
| FR-05-117 | 上下文 token 估算与压缩 | P2 | 🟡 | 估算用于显示（`RightChatRail.tsx:46`）；压缩为 600 ms 计时器（`:49`），store 动作 `compressContext` 无 UI 引用 |
| FR-05-118 | 引用回复 | P1 | ✅ | `SideChatPanel.tsx:231`（`reply(..., replyingTo?.id)`）；仅右栏具备 |
| FR-05-119 | Agent 设置（模型、effort、思考模式、自动模式）影响回复 | P1 | 🟡 | 设置行 `RightChatRail.tsx:153-196`，读取 `agentSettings`（`:86`）；无消费者 |
| FR-05-120 | 消息状态 `sent` → `delivered` → `read` | P1 | 🟡 | 人类消息创建即为 `sent`；`delivered` 无写入路径（`chatStore.ts` 的 ChatMessage 状态类型） |
| FR-05-121 | 聊天与任务卡消息的作者取自登录会话 | P0 | ⬜ | 作者为字面量 `"Ulysses"`（`SideChatPanel.tsx:226`、`:231`；`worktree/chat/page.tsx:84`、`:89`；`WorkItemDetailDrawer.tsx:947`、`:952`、`:959`） |
| FR-05-122 | 示例数据不冒充真实会话与消息 | P0 | 🟡 | 种子会话 `chatStore.ts:134-138` 在 GLOBAL 标签直接展示；约束见 `AGENTS.md:22` |
| FR-05-123 | 全系统只保留一套底栏 Chat Bar | P1 | 🟡 | 右栏与 `/worktree/chat` 页面底部输入栏并存两个输入框（`frontend/src/app/worktree/chat/page.tsx`） |

## 4. 设计

### 4.1 概念模型

| 概念 | 定义 | 代码落点 |
|---|---|---|
| 共享文件 | 多人共同编辑的源文件或文档，按路径标识 | `NemaTaskEntry.filePath`（`frontend/src/lib/nema/nemaStore.ts`） |
| `.nema` 侧车 | 与共享文件对应的规约文件，记录编辑者、解释器版本与编辑痕迹 | `NemaTaskEntry.nemaPath`、`source`；语法 `frontend/src/lib/nema/nema.ts` 与 `crates/nema-codec` |
| 编辑者 | 参与编辑的人或 Agent，当前以显示名字符串登记 | `NemaTaskEntry.editors` |
| 编辑痕迹 | 每次编辑者变更追加的记录（editor、edited_at、change） | `readNemaEditTrail`（`nema.ts`） |
| 任务卡 | 由 `.nema` 打开的 WorkItem，标题与描述随侧车回写 | `openNemaAsStarTask`（`nemaStore.ts`） |
| Presence | 某用户在某资源上的在线状态 | 领域层 `crates/domain-collaboration/src/lib.rs`；产品层无 |
| 文件租约 | 写入权门禁，带递增 fencing token 与过期时间 | 库层 `crates/ide-collab-core/src/coordinator.rs`；产品层无 |
| 草稿与冲突 | 重叠编辑的双方草稿与可恢复冲突记录 | 设计目标；代码无 |
| 通知（线格式） | 面向收件人的站内消息 | `crates/star-api-rest/src/routes/notifications.rs`（`Notification`） |
| 领域通知 | 含 event_type、channel、六态状态与重试计数的实体 | `crates/domain-notification/src/lib.rs:262-307` |
| 评论 | 挂在 `target_type` 与 `target_id` 上的文本 | `notifications.rs`（`Comment`）；领域 `crates/domain-comment/src/lib.rs:89-120` |
| Feedback | 人类对 Agent 产出的修正指令，一级领域对象 | `crates/domain-feedback/src/entity.rs:26-75` |
| DiffAnnotation | 绑定 AI diff 行范围的标注 | `crates/agent-bridge/src/annotate.rs:51-66` |
| 话题与全局会话 | 前端 chatStore 中的 topic 与 globalSession | `frontend/src/lib/chat/chatStore.ts` |
| 授权目标 | 服务端按 actor 授权后可见的 Worktree；客户端仅保存所选 id | `crates/star-api-rest/src/group_api/scoped_chat.rs:55-63` |
| IM 会话与消息 | 服务端 Conversation、Member、Message；前端 DmConversation | `crates/star-api-rest/src/routes/im.rs`；`frontend/src/lib/chat/dmStore.ts` |

### 4.2 数据模型

| 实体 | 存储 | 关键字段 | 现状 |
|---|---|---|---|
| 通知 | 生产: PostgreSQL 表 `p0_notifications`（`NOTIFY_PG_DDL`，`notifications.rs:648`）；无 `DATABASE_URL` 时拒绝写入 | id、tenant_id、kind、subject、body、subject_url、actor_id、actor_name、target_type、target_id、recipient_user_id、read、created_at | 🟡 生产不建表 |
| 评论 | `p0_comments`（同上 DDL） | id、tenant_id、target_type、target_id、author_id、author_name、body、created_at | 🟡 |
| 评论与通知 outbox | `p0_notify_outbox` | event_id、event_type、tenant_id、payload、attempts、next_attempt_at_ms、delivered、dead | 🟡 |
| 领域通知、渠道、模板 | 进程内存 `InMemoryNotificationRepository`（`crates/domain-notification/src/lib.rs:899-917`） | 六态状态；渠道 kind、address、enabled；模板 event_type、channel_kinds | 🟡 无持久化实现 |
| IM 会话、成员、消息 | 生产: `PgImStore`（`IM_PG_DDL`，`routes/im.rs:453`、`:462`）；无 `DATABASE_URL` 时内存 | 会话、成员、消息 sequence | 🟡 |
| 前端私聊会话与消息 | `localStorage` `star-dm-conversations` | 会话、消息、未读、realtimeConnected | 🟡 重载后实时标志为 false |
| 收件箱 mock | `frontend/src/mocks/data/inbox.ts` | 七种 kind，与后端四种不一致 | 🟡 仅测试与开发 |
| `.nema` 条目 | `localStorage` `star-nema-files`（`nemaStore.ts:470`） | NemaTaskEntry 全部字段 | ✅ 仅当前浏览器 |
| 领域 Presence、CollaborationSession、Cursor、Whiteboard | 内存 `InMemoryCollabRepository`（`crates/domain-collaboration/src/lib.rs:1225`） | Presence: id、session_id、user_id、last_heartbeat、is_active | 🟡 库层 |
| 库层 TaskState、FileState | 内存（`coordinator.rs`） | task_id、worker_id、fencing_token、lease_expires_at、base_revision | 🟡 库层，无持久化适配器 |
| 设备撤权 inbox | PostgreSQL `collaboration_device_inbox`、`collaboration_device_projection`、`collaboration_inbox_checkpoint`、`collaboration_device_event_incident`（`db/migrations/2026-11-14-w17-device-outbox-inbox.sql:53-59`） | 设备事件 inbox | 🟡 与协同 presence、订阅、草稿、冲突无关 |
| 领域 Feedback、Comment | 内存（`InMemoryFeedbackService`、`InMemoryCommentService`） | Feedback 20 字段（`FIELD_COUNT = 20`，`entity.rs`）；Comment 字段 | 🟡 |
| Feedback、comment 表 | 无 | — | ⬜ |
| 聊天服务端七表 | `multica.group_chat_session`、`_message`、`_message_payload`、`_run`、`_idempotency`、`_dispatch_event`、`_audit_event` | 会话、消息、正文、run、幂等、派发、审计 | 🟡 写入路径未装配 |
| 聊天客户端 | `localStorage` `star-chat-store:v1`（`chatStore.ts:317`） | topics、globalSessions、activeTopicId、chatScope、globalAuthTargetId、agentSettings | 🟡 明文，无上限，无加密 |

### 4.3 接口（routes、APIs、ports）

| 接口 | 位置 | 状态 |
|---|---|---|
| `GET /api/v1/notifications` | `notifications.rs:2022`；挂载 `lib.rs:179` | ✅ 生产挂载，已验证 actor |
| `GET /api/v1/notifications/unread-count` | `notifications.rs:2073` | ✅ 生产挂载 |
| `POST /api/v1/notifications` | `notifications.rs:2098` | 🟡 仅手工创建 |
| `PATCH /api/v1/notifications/{id}` | `notifications.rs:2171` | ✅ |
| `POST /api/v1/notifications/{id}/read` | `notifications.rs:2207` | ✅ 幂等 |
| `GET`、`POST /api/v1/comments`；`DELETE /api/v1/comments/{id}` | `notifications.rs:2242`、`:2271`、`:2346`；挂载 `lib.rs:180` | ✅ 生产挂载；物理删除 |
| `GET`、`POST /api/v1/im/conversations`；`GET`、`POST .../messages`；`POST .../read` | `crates/star-api-rest/src/routes/im.rs:1628-1683`；挂载 `lib.rs:178` | ✅ 生产挂载；前端未调用 |
| `GET /api/v1/im/presence` | `im.rs:1615` | 🟡 占位 |
| `GET /api/v1/workspace-files`、`/read` | `crates/star-api-rest/src/workspace_files.rs`；挂载 `lib.rs:242` | ✅ 受控只读 |
| `GET /api/v1/collab/session`、`/collab/annotations` | `crates/star-api-rest/src/routes/integrations.rs:40`、`:79`；挂载 `lib.rs:277-280` | 🟡 生产挂载，无鉴权，返回演示数据（`integrations.rs:48-74`） |
| `GET /api/v1/worktrees/{id}/chat/targets` | `scoped_chat.rs:167-168`；挂载 `group_api.rs:823` | ✅ |
| `POST /api/v1/worktrees/{id}/chat/messages` | `scoped_chat.rs:171-173` | 🟡 workflow 缺失返回 503 |
| `/v1/diff-annotations`（CRUD 与 refeed） | `crates/api/src/diff_annotation.rs:307-321` | 🟡 路由定义存在，未挂载 |
| `/api/v2/annotations`（add、get、list、delete、feed） | 前端契约 `frontend/src/lib/api/annotations.ts:25`；MSW `frontend/src/mocks/handlers/annotations.ts:27` | ⬜ 后端无路由 |
| `/api/v1/feedbacks` | — | ⬜ |
| WebSocket `star.v1` 与订阅端点 | — | ⬜ |
| IM 网关 WebSocket | 客户端 `frontend/src/lib/chat/imGateway.ts`；服务端不在仓内 | 🟡 |
| 领域端口 | `CollabCommandPort`（`crates/domain-collaboration/src/lib.rs:709`）、`CollabQueryPort`（`:762`）、`CollabRepository`（`:787`）；`NotificationCommandPort`（`crates/domain-notification/src/lib.rs:479`）、`NotificationQueryPort`（`:511`）、`NotificationRepository`（`:529`）；`CommentCommandPort`（`crates/domain-comment/src/lib.rs:446` 起）；`FeedbackCommandPort`、`FeedbackQueryPort`（`crates/domain-feedback/src/port.rs`） | 🟡 无生产调用方 |
| 存储端口 `NotifyStore` | `notifications.rs:321`；内存实现 `:392`；PG 实现 `:657` | 🟡 |
| 中继 `NotifyRelay` | `notifications.rs:1049-1052`（`drain`） | 🟡 仅请求内调用 |
| 前端通知客户端 | `frontend/src/lib/notifications/notificationsApi.ts`：`listNotifications`（`:159`）、`markRead`（`:168`）、`markUnread`（`:176`）；`fetchUnreadCount`（`:184`）、`listComments`（`:198`）、`addComment`（`:213`）、`deleteComment`（`:221`）无调用方 | 🟡 |
| 协同 store 动作 | `nemaStore.ts`：`registerSharedFile`、`openNemaAsStarTask`、`importNemaSource`、`syncNemaSource`、`updateNemaEditors`、`removeNemaTask` | ✅ 本地 |
| 库层租约 | `coordinator.rs`：`claim_task`（`:208`）、`heartbeat`（`:223`）、`commit_patch`（`:247`）、`reap_expired_leases`（`:357`） | 🟡 无路由，无测试 |
| NEMA 所有权仲裁 | `crates/nema-codec/src/lib.rs:3429`（`NemaLeaseArbitrator`） | 🟡 未导出到 `crates/nema-codec-wasm` |
| MCP 资源 | `feedback://`（`feedback.rs:56-84`）、`comment://`（`comment.rs:30-41`）、`notification://`（`notification.rs:29`）、`collaboration://` | 🟡 mock 或恒空 |
| 收件箱 MSW | `frontend/src/mocks/handlers/inbox.ts:17` 注册 `/api/notifications` | 🟡 与页面路径不一致 |
| 旧通知接口 | `frontend/src/app/api/notifications/route.ts`、`[id]/route.ts` | ❓ 文件存在，返回值未复核 |

### 4.4 状态机与关键流程

通知状态（领域层，`crates/domain-notification/src/lib.rs:299-307`）: `Pending`、`Sent`、`Delivered`、`Read`、`Failed`、`DeadLettered`。写入路径只有两条: `dispatch` 写入 `Sent`（`lib.rs:767`），`mark_read` 写入 `Read`（`lib.rs:781` 起）。`Pending`、`Delivered`、`Failed`、`DeadLettered` 没有写入路径。REST 线格式只有 `read` 布尔值。

通知与评论的 outbox 流程（`notifications.rs:1049-1182`，入口 `create_notification_verified` 与 `create_comment_verified`）:
1. 业务请求将事件写入 outbox（`enqueue_outbox`，`:581`、`:865`）。
2. 请求内调用 `NotifyRelay::drain`（`:2320-2324`）。
3. `apply_event`: `notification.created` 幂等插入通知；`comment.created` 幂等插入评论，并按 payload 中的 `notify_recipients` 扇出 Comment 通知，幂等键为 `{event_id}:notify:{recipient}`；未知事件类型记为 InvalidEvent。
4. 成功则标记 delivered；瞬时失败记录尝试次数与退避；超过 `OUTBOX_MAX_RETRY = 5` 进入死信。

编辑者状态推导（`frontend/src/lib/nema/nemaCollaboration.ts:70-87`，判定顺序即优先级）: live 源返回 `editing` 为"正在编辑"，返回 `offline` 为"离线"（两者当前不可达）；编辑者在 editors 中且无痕迹为"未开始"；其余为"未接入（实时协作未接入）"。

登记共享文件（`nemaStore.ts:255-263`）: 共同编辑者少于 2 人返回 null；路径已存在则保留其 pin 的 profile 并更新标题、编辑者与 source；新路径使用调用方固定的 profile。同一路径的操作经进程内互斥串行化（`withNemaOperationLock`，仅在当前标签页有效）。

编辑者变更（`nemaStore.ts:412-468`）: legacy 条目直接拒绝（`:416-421`）；编辑者集合不变返回 unchanged；否则按固定 profile 改写 source，重新解析验证，并回写绑定的任务。整个过程不检查授权与租约。

文件租约（库层，未接入）: `claim_task` 置状态为 Claimed，`fencing_token` 加 1，租约 60 秒（`coordinator.rs:215`）；`heartbeat` 校验 worker 与 token 后续期（`:223-242`）；commit 校验 token 与到期（`:247-276`）；`reap_expired_leases` 把过期 Claimed 任务重新入队（`:357-364`）。该状态机针对符号级任务，不针对 `.nema` 文件。

收件箱加载（`frontend/src/app/(app)/inbox/page.tsx`）: real-mode 未开启时直接进入未接入态（`:94-98`）；请求成功进入 ready 或 empty；请求失败按 `inferNoticeState` 映射为 unauthorized、disconnected 或 failed（`:154-163`）。已读切换（`:119-132`）乐观更新，成功以响应对齐，失败回滚并提示。

聊天右栏发送（`SideChatPanel.tsx` 的 send 函数，`:198-221`）: 草稿为空返回；`backendConnected` 为假时设置提示并返回，不写入消息；GLOBAL 范围校验授权目标；触发 `physis-burst` 事件；调用 `reply` 写入本地 store 并清空草稿。`backendConnected` 取自群组会话状态 `groupSession.status === "ready"`（`:196-197`）。在默认 Web 构建中，根布局 `<Providers>` 未传入 `runDirectorySession`（`frontend/src/app/layout.tsx:78`），`RunDirectoryProvider` 仅在有宿主会话时挂载（`frontend/src/app/providers.tsx:52-59`），因此发送按钮恒为禁用（`SideChatPanel.tsx:578`）。

Scoped chat 提交（`scoped_chat.rs:271-335`）: 校验 actor 与 `chat:submit`，校验消息与目标，计算指纹，若 `scoped_chat_workflow` 为空则返回 503（`:330-334`）。设计中的完整流程（事务内写入幂等回执、会话、加密正文、排队 run 与审计，成功后返回 `queued`）未装配。

IM 网关连接状态（`imGateway.ts`）: `connecting`、`connected`、`reconnecting`、`offline`；断线后指数退避，上限 30 秒；心跳默认 25 秒；断线期间消息进入待发送队列。展开即时通信面板即触发网关连接尝试（`frontend/src/components/chat/DmCenterPanel.tsx:69-80`）。

Feedback 迁移（领域层）: `OPEN → ACKNOWLEDGED → APPLIED → VERIFIED`；`OPEN`、`ACKNOWLEDGED`、`APPLIED` 可迁至 `REJECTED`（终态）；`OPEN`、`ACKNOWLEDGED`、`APPLIED`、`VERIFIED` 可迁至 `SUPERSEDED`（终态，必须有 successor）。迁移规则位于 `value_object.rs` 的 `can_transition_to`；`service.rs:258-343` 的迁移逻辑无生产调用方。

Comment 状态（领域层）: 创建为 `Open`；编辑将 `Open` 或 `Edited` 置为 `Edited`，`Deleted` 拒绝编辑；删除置 `Deleted` 与 `deleted_at`，重复删除返回 `InvalidState`（`crates/domain-comment/src/lib.rs:559-674`）。REST 删除为物理删除（FR-05-86）。

### 4.5 权限与安全

| 项 | 现状 | 证据 | 状态 |
|---|---|---|---|
| 通知、评论、IM 的身份 | 由已验证会话取得 actor，不读取 `X-User-Id` | `notifications.rs:1282-1335`；`routes/im.rs:918-925` | ✅ |
| 生产路由组合 | `build_supplemental_routers` 挂载 verified 的通知、评论与 IM 路由 | `crates/star-api-rest/src/lib.rs:179-180`、`:178` | ✅ |
| 旧版 X-User-Id 路由 | `router_with_state`、`comments_router_with_state`、IM legacy 路由仅供测试 | `notifications.rs:1377-1386`；`routes/im.rs:1039-1050` | 🟡 不在生产挂载 |
| 通知列表与计数 | 按 actor 租户过滤；跨租户请求被拒 | `notifications.rs:2022-2040` | ✅ |
| 通知标记已读 | 个人通知校验收件人 | `notifications.rs:2171-2241` | ✅ |
| 租户广播通知 | 同租户所有成员可读与标记 | `notifications.rs:194`、`:496-497` | 🟡 |
| 评论删除 | 仅作者可删 | `notifications.rs:2346-2375` | ✅ |
| 未认证演示端点 | `/api/v1/collab/session`、`/collab/annotations` 生产挂载且无鉴权 | `crates/star-api-rest/src/lib.rs:277-280`；`routes/integrations.rs:40-86` | 🟡 未受控 |
| 本地文件 | `workspace-files` 只读，受白名单约束 | `crates/star-api-rest/src/workspace_files.rs`；`lib.rs:242` | ✅ |
| `.nema` 编辑 | 无授权核验，操作者为显示名 | `nemaStore.ts:412-468`；`page.tsx:189` | ⬜ |
| 前端 Bearer 凭证 | 取自 `localStorage` 或构建期环境变量 | `frontend/src/mocks/real-mode.ts` | 🟡 构建期变量会进入客户端包 |
| 聊天正文 | 明文保存于 `localStorage`，无 TTL、无上限、无加密 | `chatStore.ts:317` | 🟡 |
| 聊天身份 | 字面量 `"Ulysses"` | `SideChatPanel.tsx:226`、`:231` | ⬜ |
| 领域层租户与用户隔离 | 通知投递与标记校验租户，标记校验用户 | `crates/domain-notification/tests/integration_test.rs`（`cross_tenant_dispatch_denied`、`mark_read_self_only`） | ✅ 领域层 |

### 4.6 依赖关系

| 依赖方 → 被依赖方 | 形式 | 状态 |
|---|---|---|
| `InboxPage` → `notificationsApi` → `realFetch` → 后端 | 直接 import 与 fetch | ✅ |
| `RightChatRail` → `DmCenterPanel` | 组件渲染（`RightChatRail.tsx:217`） | ✅ |
| `RightChatRail` → `SideChatPanel` | 组件渲染（`RightChatRail.tsx:272`） | ✅ |
| `SideChatPanel` → 群组会话状态 | hook；`WorktreeGroupApiProvider` 仅在宿主会话存在时挂载（`frontend/src/app/providers.tsx:52-59`） | 🟡 默认构建恒为未就绪 |
| `DmCenterPanel` → `dmStore` → `imGateway` | Zustand 与动态加载，失败回退本地 | 🟡 服务端不在仓内 |
| `notifications.rs`、`im.rs` → `domain-notification` | 无源码引用，两者自建存储 | ⬜ |
| `domain-work-item` → `domain-notification` | Cargo 依赖声明（`crates/domain-work-item/Cargo.toml:27`）与集成测试 | 🟡 |
| `star-mcp` 通知资源 → 领域通知 | 未接通，返回 mock | 🟡 |
| `event-bus` `NotificationConsumer` → 领域通知 | 未核实 | ❓ |
| `/nema` → `nema-codec` WASM | 渐进增强，失败回退 TypeScript 实现（`frontend/src/lib/nema/nema.ts`） | ✅ |
| `/nema` → `/api/v1/workspace-files` | 本地模式读取 | ✅ |
| `ide-collab-core` → `star-api-rest` | 依赖声明；生产仅演示端点使用 `CollaborationSession::new` | 🟡 |
| `domain-collaboration` → `star-context` | 仅依赖 `star-context`、serde、tokio，无数据库、无审计 | ⬜ 无消费者 |
| 旧入口 → `/inbox` | 配置级重定向 | ✅ |
| 外部 IM1.0 网关 | 不在本仓库 | ❓ |
| 画布事件流（F06）→ `.nema` 与任务 | 仅为复用候选 | ⬜ |

### 4.7 页面设计

本功能拥有的页面路由: `/nema`、`/inbox`、`/feedback`（重定向入口）、`/comment`（重定向入口）、`/notification`（重定向入口）、`/development/annotate`、`/worktree/chat`；另有右侧聊天栏（全局组件，无独立路由）。

### 4.7.1 /nema

- 文件: `frontend/src/app/(app)/nema/page.tsx`（页内组件 `NemaPage`）。
- 布局:
  - 顶栏: `AppShell` 渲染 `AppHeader`（`frontend/src/components/AppShell.tsx`）；页签 `nema` 注册为 "NEMA Tasks"（`frontend/src/lib/nav/registry.ts:580-581`）。
  - 侧栏: 根布局渲染全局 `Sidebar`（`frontend/src/app/layout.tsx:81`）。
  - 主区: `AppShell` 的 `main`；`/nema` 位于 `frontend/src/app/(app)/layout.tsx:30` 的全高页面列表。
  - 右侧栏: `RightChatRail`（`AppShell.tsx:77`），默认收起。
  - 页内: 左侧"工作集"区（`page.tsx:288` 起的 aside）与主区两栏；底栏无，操作按钮位于主区末尾（`page.tsx:696-706`）。
- 组件树:
  - `NemaPage`（`page.tsx:118`）
    - 工作集: 任务卡与其他切换（`page.tsx:304`）、任务列表（`:336` 打开任务）、代码与文档样例列表（`:93-102`）、关联共享文件表单含 `LocalFolderBrowser`（`:430`）、监听状态
    - 主区: 五步流水线（`:459-464`）、规约预览 `nema-spec` 与生成代码 `nema-generated`（约 `:476-511`）、租约说明（`:515-517`）、协作组 A、B 静态示意（`:528-560`）、共同编辑区块（`StatusNotice` 于 `:572-573`，编辑者列表，添加编辑者 `:661`，痕迹）、操作按钮（`:696-706`）

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（共同编辑区块） | 已有 nemaTasks 且选中任务 | 任务选择、编辑者列表、痕迹 | ✅ 数据来自 store |
| 正常（页面主体） | profile 与 store 已就绪 | 流水线、规约、代码栏、协作组 | 🟡 规约、代码栏与协作组为样例 |
| 加载 | profile 尚未加载 | 加载文案 | ✅ |
| 加载 | 痕迹读取中 | "解析中…" | ✅ |
| 空 | 无 nemaTasks | 暂无已开卡或未开卡的 `.nema` 文件 | ✅ |
| 空 | 无选中任务 | 暂无共同编辑文件，需编辑者不少于 2 人 | ✅ |
| 空 | legacy 条目 | "legacy 格式条目 — 无 strict 痕迹表（不静默升级）" | ✅ `page.tsx:677-678` |
| 错误 | profile 加载或注册失败 | 红色状态文案 | ✅ |
| 错误 | 编辑者变更被拒 | 红色状态文案 | ✅ |
| 未授权 | 无会话或权限不足 | 应显示未授权态 | ⬜ 页面无会话闸门 |
| 未接入 | 实时协作不可用 | "实时协作未接入" 提示 | ✅ `page.tsx:572-573` |
| 未接入 | 无实时源 | "未接入"或"未开始" | ✅ `nemaCollaboration.ts:83-86` |
| 禁用 | 未选择 profile | 注册按钮禁用 | ✅ |
| 禁用 | 编辑者名为空 | 添加按钮禁用 | ✅ |
| 禁用 | 推进、邀请、CLI 按钮 | 应禁用并说明未接入 | ⬜ 三个按钮既不禁用也无处理（`page.tsx:698-706`） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换"按任务卡 / 其他" | 无 | 切换工作集列表 | 页面本地状态 | ✅ |
| 选择共同编辑任务 | nemaTasks 非空 | 切换编辑者列表并读取痕迹 | `readNemaEditTrail` | ✅ |
| 打开任务 | 已开卡 | 跳转 `/work-item/{id}` | 路由 `frontend/src/app/(app)/work-item/[id]/page.tsx` | ❓ 运行时未验证 |
| 注册并生成 `.nema` | 已选 profile | 注册；少于 2 人时不生成，表单仍关闭 | `registerSharedFile` | 🟡 单人静默（FR-05-19） |
| 添加编辑者 | 已选任务，名称非空 | 追加编辑者与痕迹 | `updateNemaEditors` | 🟡 无授权核验（FR-05-16） |
| 移除编辑者 | 已选任务 | 移除编辑者与痕迹 | `updateNemaEditors` | 🟡 无授权核验 |
| 推进到 ③ 语义合并 | — | 应推进流水线 | 无（`page.tsx:698-701`） | ⬜ |
| 邀请 Agent 加入 | — | 应添加 Agent 为编辑者 | 无（`page.tsx:702-704`） | ⬜ |
| 在 CLI 中打开 | — | 应在 CLI 中打开 | 无（`page.tsx:705-707`） | ⬜ |
| 租约写入 | — | 静态说明，无操作 | 无（`page.tsx:515-517`） | ⬜ |

数据: 来源为 zustand persist `star-nema-files`（`nemaStore.ts:470`）、WASM 解释器 profiles（`nema.ts`）、主 store 的 identities（`page.tsx:194`）、`readNemaEditTrail`。样例来源为规约预览固定文档（`page.tsx:170`）、代码行 `CODE_LINES`（`:105-118`）、工作集文件样例（`:93-102`）、协作组（`:528-560`）、漂移文字（`:501`）。

原型对照（`docs/prototypes/2b · 协同（文件即任务 · 多人多 Agent）-html/Docs.dc.html`）:

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 顶栏 Branch 选择器（`feat/relation-bfs`）与功能页签（任务、画布、协同、沙盒、原型） | Docs.dc.html | 缺失 | 页面无 Branch 选择器 |
| 顶栏搜索框与用户资料按钮 | Docs.dc.html | 部分 | 由 AppHeader 渲染，未逐项核对（❓） |
| 工作集上方"隶属当前 Worktree · Branch"说明 | Docs.dc.html | 缺失 | 页面无该说明 |
| 工作集"按任务卡 / 其他"切换 | Docs.dc.html | 一致 | `page.tsx:304` |
| 任务卡选择下拉 | Docs.dc.html | 部分 | 任务以列表呈现，无下拉 |
| 文件分组（代码、文档与表格；导入的表格与文本、Branch 中的文档） | Docs.dc.html | 部分 | 样例常量，无来源分组 |
| "关联文件到此任务卡"与"导入表格、导入文本、从 Branch 选择" | Docs.dc.html | 部分 | 仅本地文件选择（`page.tsx:430`） |
| 五步流水线显示当前阶段 | Docs.dc.html | 部分 | 固定第 2 步（`page.tsx:459-464`） |
| `.nema` 规约面板（段落标签 Agent A1、A2、林） | Docs.dc.html | 部分 | 规约预览为固定文档（`page.tsx:170`） |
| 生成代码面板（SourceMap 对齐、漂移文字） | Docs.dc.html | 部分 | 样例代码与固定漂移文字（`page.tsx:105-118`、`:501`） |
| 文档视图（关系服务详细设计） | Docs.dc.html | 缺失 | `DOC_FILES` 未被引用（`page.tsx:100`） |
| 表格视图（单测清单） | Docs.dc.html | 缺失 | 无表格视图 |
| 底部"推进到下一阶段"按钮 | Docs.dc.html | 部分 | 存在（`page.tsx:698-701`），无处理函数 |
| 底部"邀请 Agent 加入"与"在 CLI 中打开" | Docs.dc.html | 部分 | 存在（`page.tsx:702-707`），无处理函数 |
| 底部"写入需持有文件租约"说明 | Docs.dc.html | 一致 | `page.tsx:515-517` |
| 右侧协作面板的三个页签（协作组、合并、验证） | Docs.dc.html | 部分 | 协作组在主区静态展示；合并、验证面板缺失 |
| 协作组 A、B 成员（Agent A1、A2、林，Agent B1，Ulysses） | Docs.dc.html | 部分 | 静态示意（`page.tsx:528-560`） |
| 语义合并面板（采用 A1、采用 A2、手动合并） | Docs.dc.html | 缺失 | 无实现 |
| 验证面板（构建、单测、集成测试待运行、漂移、安全） | Docs.dc.html | 缺失 | 无实现 |
| 编辑者"在线人数"语义 | Docs.dc.html | 缺失 | 代码仅显示"未开始 / 未接入"（R10，见第 8 节） |

与文档设计的差距:
- 规约预览、代码栏、协作组与漂移文字为样例，违反 AGENTS.md:22（FR-05-36、FR-05-29）。
- 流水线固定在第 2 步，推进按钮无处理（FR-05-23）。
- 邀请与 CLI 按钮无处理（FR-05-25、FR-05-26）。
- 写入路径无租约门禁（FR-05-27）。
- 单人登记静默关闭表单（FR-05-19）。
- 文件列表"人数"是登记编辑者数，不是在线人数（FR-05-22）。
- 开卡写死租户、项目与报告人（FR-05-01、FR-05-20）。
- 顶栏实时点恒为绿色（FR-05-13）。
- 页面不做会话与授权闸门（FR-05-16）。

### 4.7.2 /inbox

- 文件: `frontend/src/app/(app)/inbox/page.tsx`。
- 布局:
  - 顶栏: `AppShell` 渲染 `AppHeader`（`frontend/src/components/AppShell.tsx`）。
  - 侧栏: 根布局渲染全局 `Sidebar`（`frontend/src/app/layout.tsx:81`）；收件箱条目为 `registry.ts:173-176`，计数硬编码于 `registry.ts:182`。
  - 主区: `AppShell` 的 `main`；`/inbox` 位于 `frontend/src/app/(app)/layout.tsx:34` 的全高页面列表。
  - 右侧栏: `RightChatRail`（`AppShell.tsx:77`），默认收起。
  - 页内: 列表与详情两栏；底栏无。
- 组件树:
  - `InboxPage`
    - 页头: 标题与未读计数（`page.tsx:181`，`data-testid="inbox-unread-count"`）
    - 分类标签（`page.tsx:47-48` 的 `Category` 与标签渲染）
    - 状态区: `StatusNotice`（`page.tsx:214`）、错误详情、重试按钮
    - 列表 `ul`（类别与时间，标题）
    - 详情区: 类别与时间、标题与正文、外链（`page.tsx:289-291`）、已读切换（`:306`）、切换失败提示

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 列表加载成功且非空 | 列表、详情、页头未读数 | ✅ |
| 加载 | 进入页面或点击重试 | 加载态 `StatusNotice` | ✅ |
| 空 | 成功但列表为空 | 空态 `StatusNotice` | ✅ |
| 错误 | 请求失败且不属于下列两类 | 失败提示、错误详情、重试按钮 | ✅ `page.tsx:154-163` |
| 未授权 | 401 或 403 | 无权限提示，不显示列表 | ✅ `inferNoticeState` |
| 未接入 | real-mode 未开启 | 未接入提示，说明需开启 real-mode，不显示 mock 数据 | ✅ `page.tsx:94-98` |
| 禁用 | 标为已读按钮与分类标签 | 无禁用态 | ⬜ |
| 切换失败 | 已读切换请求失败 | 提示切换失败 | ✅ `page.tsx:311` |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 打开页面 | real-mode 已开启 | 拉取最多 200 条 | `GET /api/v1/notifications?limit=200`（`page.tsx:101`） | ✅ |
| 切换分类 | 列表已加载 | 本地过滤 | 无请求 | 🟡 文本规则（FR-05-38） |
| 选中条目 | 列表非空 | 显示详情 | 无请求 | ✅ |
| 标为已读或未读 | 已选中条目 | 乐观更新，失败回滚并提示 | `PATCH /api/v1/notifications/{id}`（`page.tsx:124`） | ✅ |
| 在 Branch 中打开 | `subject_url` 非空 | 新标签页打开外链 | 外链 | 🟡 无应用内路由（FR-05-41） |
| 重试 | 错误态 | 重新加载 | `GET /api/v1/notifications` | ✅ |
| 全部标为已读 | — | 无入口 | 无端点 | ⬜ |
| 翻页或加载更多 | — | 无入口，固定取 200 条 | 无 | ⬜ |
| 访问旧入口（notification、comment 等） | 访问旧路径 | 重定向到 `/inbox`，`type` 被忽略 | 配置级重定向 | 🟡（FR-05-43） |

数据: 来源为 `notificationsApi.listNotifications`（REST）。页面使用的字段为 `id`、`read`、`subject`、`body`、`created_at`、`actor_name`、`actor_id`、`subject_url`、`kind`。`tenant_id`、`target_type`、`target_id` 未被使用。收件箱 MSW mock 不服务该路径（`frontend/src/mocks/handlers/inbox.ts:17`）。

原型对照（`docs/prototypes/3 · 收件箱-html/Inbox.dc.html`）:

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| 顶栏: Star 标识、面包屑"全局 / 收件箱"、搜索框、用户按钮 | Inbox.dc.html | 部分 | 由 AppHeader 渲染，未逐项核对（❓） |
| 左侧项目折叠列表（Physis / GVPE、StarGate Dashboard、Mobile Companion） | Inbox.dc.html | 缺失 | 页面不渲染项目列表；全局侧栏是否承担未确认（❓） |
| 全局导航"收件箱 · 5" | Inbox.dc.html | 部分 | 条目存在，计数硬编码 5（`registry.ts:182`） |
| 全局导航"Agent 中心""分析" | Inbox.dc.html | 部分 | `registry.ts:692-695` 的全局组包含 agents、analytics；渲染未核对（❓） |
| 分类标签: 全部、评审请求、评论、通知 | Inbox.dc.html | 一致 | `page.tsx:47-48` 与分类标签渲染 |
| 列表项: 类别标签、位置（Branch）、时间、标题 | Inbox.dc.html | 部分 | 类别与时间显示；"位置"无后端字段 |
| 详情头部: 类别 · 位置 | Inbox.dc.html | 部分 | 类别与时间显示（`page.tsx:282`），无位置 |
| 详情标题与正文 | Inbox.dc.html | 一致 | 详情区 |
| 主按钮"在 Branch 中打开" | Inbox.dc.html | 部分 | 仅外链（`page.tsx:289-296`），非应用内对象 |
| 次按钮"标为已读" | Inbox.dc.html | 一致 | `page.tsx:306`（切换为未读时文案相应变化） |

与文档设计的差距:
- 分类为前端文本规则，与后端 `kind` 不一致（FR-05-38、FR-05-44）。
- 旧入口的 `type` 参数未被消费（FR-05-43）。
- 在 Branch 中打开仅为外链（FR-05-41）。
- 页头未读数只统计已加载列表；侧栏计数硬编码（FR-05-42）。
- 列表只能由手工创建产生，生产无业务事件来源（FR-05-45）。
- 接口的租户过滤与收件人过滤对广播通知放宽（FR-05-56）。
- 固定取 200 条，无翻页（FR-05-59）。

### 4.7.3 /feedback（重定向入口）

- 文件: `frontend/src/app/feedback/page.tsx`，位于 `(app)` 路由组之外。
- 可达性: 重定向至 `/inbox?type=feedback`（`frontend/src/lib/redirects.ts:112-116`）；导航项 "Agent Feedback" 指向同一地址（`frontend/src/lib/nav/registry.ts:362`）。收件箱不读取 `type`。
- 布局: 页面不经 `(app)` 布局，桌面顶栏与侧栏不由本页提供。
- 组件树: `FeedbackPage` → 三个页签（inbox、statemachine、history）→ 列表与详情 → `FEEDBACK_SM` 状态机图（`frontend/src/types/ids.ts:1110`）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有 feedbacks | 统计卡、列表、详情 | 🟡 数据来自本地 store（`page.tsx:31`） |
| 空 | 无 open 反馈 | 空态文案 | 🟡 |
| 加载、错误、未授权、未接入 | — | 无对应分支 | ⬜ |
| 禁用 | 未选中 | 提示选择一条反馈 | 🟡 |

交互: 选中列表项 🟡；状态迁移按钮调用 `transitionFeedback` 写入本地 store（`page.tsx:31`）🟡；切换页签 🟡。无后端写入。

数据: store `feedbacks`；状态集合为 `open / acknowledged / in_progress / resolved / wontfix / reopened`（`frontend/src/types/ids.ts:540-541`），与领域 6 状态不一致。

原型对照: 2b 与 3 两份原型均不含本页，记为无原型。

与文档设计的差距: 状态集合与领域不一致（FR-05-73）；无 REST 调用（FR-05-84）；数据不持久（FR-05-97）。

### 4.7.4 /comment（重定向入口）

- 文件: `frontend/src/app/comment/page.tsx`，使用 `ListPage`（`@/lib/page-builders`）。
- 可达性: 重定向至 `/inbox?type=comment`（`frontend/src/lib/redirects.ts:106-110`）。
- 组件树: `CommentPage` → `ListPage`（列: ID、Target、Author、Body、@mentions、Created），数据为 store `comments`（`page.tsx:11`）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store comments 非空 | 列表 | 🟡 |
| 空 | store comments 为空 | `ListPage` 默认空态 | 🟡 |
| 加载、错误、未授权、未接入、禁用 | — | 无分支 | ⬜ |

交互: 仅搜索（`searchKeys` 为 body）🟡；创建、编辑、删除、反应、@提及 ⬜。

原型对照: 2b 与 3 均不含本页，记为无原型。

与文档设计的差距: 无创建与编辑交互（FR-05-85）；无 @提及数据来源（FR-05-88）；数据未经过 `/api/v1/comments`（FR-05-85）。

### 4.7.5 /notification（重定向入口）

- 文件: `frontend/src/app/notification/page.tsx`，使用 seed 的 store。
- 可达性: 重定向至 `/inbox`（`frontend/src/lib/redirects.ts:105`）。
- 文案: 副标题描述 "INV-N-07 抑制策略: 同 actor 60min 内同 kind 第 2 次自动 suppress"（`page.tsx:21`）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | seed 数据 | 表格与抑制统计 | 🟡 示例数据 |

与文档设计的差距: 页面文案描述的时间窗口去重未实现，领域层仅按事件类型抑制（`crates/domain-notification/src/lib.rs:140-142`，FR-05-46）。页面可达性已被重定向遮蔽。

原型对照: 无原型。

### 4.7.6 /development/annotate

- 文件: `frontend/src/app/development/annotate/page.tsx`。
- 可达性: 未被重定向；导航链接未核对（❓）。
- 组件树: `DiffAnnotatePage`（`page.tsx:40`）→ `PageHeader` "Diff 标注" → `DiffAnnotator`（`frontend/src/components/DiffAnnotator.tsx`，props `filePath`、`agentRunId`、`lines`）；演示数据来自 `@/mocks/data/annotations`（`page.tsx:32-38`）。

`DiffAnnotator` 行为: 仅新文件侧有行号的行可标注；点击行号打开 composer，Shift 扩展为半开区间；提交调用 `POST /api/v2/annotations`（MSW）后关闭 composer；删除与回喂（`feedToAgent`）经 `frontend/src/lib/hooks/use-annotations.ts`。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 文件有 diff 行 | diff 行、gutter、角标 | 🟡 mock 数据 |
| 加载 | `loadingFile[filePath]` | "载入中…" | 🟡 |
| 空 | 无标注 | "0 条标注"，回喂按钮禁用 | 🟡 |
| 错误 | 后端或 MSW 返回错误 | `role="alert"` 提示 | 🟡 |
| 未授权 | — | 无分支 | ⬜ |
| 未接入 | 后端无 `/api/v2/annotations` 路由 | 由 MSW 承接，生产无后端 | 🟡 |
| 禁用 | 标注正文为空 | 提交禁用 | 🟡 |

交互: 点击行号 🟡；Shift 扩选 🟡；提交 `POST /api/v2/annotations`（MSW）🟡；删除 🟡；回喂 Agent（MSW）🟡。

数据: `DiffAnnotation`（id、file_path、line_range、body、agent_run_id、created_at、author），行号为 `{start, end}` 半开区间（`frontend/src/lib/api/annotations.ts`）；`agentRunId` 来自演示常量（`page.tsx:54`）。

原型对照: 2b 与 3 均不含本页，记为无原型。

与文档设计的差距: 无真实后端（FR-05-92、FR-05-95）；回喂格式在前端复刻，后端 prompt 重组未实装（FR-05-93）；行号校验前后端同源但后端路由未挂载（FR-05-94）。

### 4.7.7 /worktree/chat

- 文件: `frontend/src/app/worktree/chat/page.tsx`（页面导出 `WorktreeChatPage`，内部 `ChatInner`）。
- 布局: `frontend/src/app/worktree/layout.tsx:18` 以 `AppShell` 包裹，提供顶栏、主区与右侧栏 `RightChatRail`（`AppShell.tsx:77`）。页面自身: 顶部"任务卡聊天 / 全局聊天"页签、左侧话题列表、中部消息区、底部输入栏。同一路由存在两个输入框（页面底栏与右侧栏）。
- 深链: URL 参数 `task` 打开任务卡话题（`page.tsx:37`），`refId` 与抽屉不一致（FR-05-105）。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 存在活动话题 | 标题与消息列表 | ✅ |
| 空 | 无话题或话题无消息 | "点击左侧话题开始聊天，或从任务卡进入" | ✅ |
| 错误 | localStorage 访问失败 | 页面无错误分支 | ⬜ |
| 未授权 | GLOBAL 未选目标 | 页面无范围切换器，不做授权校验 | ⬜ |
| 未接入 | 后端未接入 | 无未接入标识，发送直接写入本地 | ⬜ |
| 禁用 | 草稿为空 | 发送按钮禁用 | ✅ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 打开 `?task=` 深链 | URL 含 `task` | 打开并激活任务话题 | chatStore（本地） | 🟡 |
| 切换"任务卡聊天 / 全局聊天" | 无 | 切换左侧列表 | 本地状态 | ✅ |
| 选择任务话题 | 列表项存在 | 激活，非人类消息标为已读 | chatStore | ✅ |
| 选择会话、展开子会话 | 会话存在 | 激活或折叠 | chatStore | ✅ |
| 新建会话 | 全局页签 | 本地新建 | chatStore，无服务端 | 🟡 |
| 发送、Enter 发送 | 草稿非空 | `reply` 写入本地消息，清空草稿（`page.tsx:84`、`:89`） | chatStore，无后端，无门控 | 🟡 |

数据: chatStore 的 `topics`、`globalSessions`、`activeTopicId`、`chatScope`。`globalSessions` 含固定示例会话（`chatStore.ts:134-138`），GLOBAL 页签直接展示。无 REST 数据来源。

原型对照: 2b 与 3 均不含本页，记为无原型。

与文档设计的差距: 无门控与未接入提示（FR-05-108）；无范围切换与授权目标（FR-05-104）；无引用回复（FR-05-118）；两个输入框并存（FR-05-123）；身份字面量（FR-05-121）；示例会话冒充真实会话（FR-05-122）。

### 4.7.8 右侧聊天栏（全局组件）

- 文件: `frontend/src/components/chat/RightChatRail.tsx`（组件 `RightChatRail`）与 `frontend/src/components/chat/SideChatPanel.tsx`（`SideChatPanel`，`compact` 模式）。
- 挂载: `frontend/src/components/AppShell.tsx:21`、`:77`；覆盖范围为 `(app)`、`canvas`、`ops`、`worktree` 布局（见 FR-05-99）。
- 布局: 宽度 56 px（收起）或 320 px（展开）（`RightChatRail.tsx:73`、`:80`）；主区通过 `paddingRight: var(--chat-rail-w)` 让出宽度（`AppShell.tsx:59`）。栏内自上而下为标题或展开按钮行、Agent 设置行（`:153-196`）、即时通信折叠区（`:217`）、范围切换器（`:232-238`）、`SideChatPanel`（`:272`）。
- 组件树: `RightChatRail` → 标题与展开按钮 → Agent 设置（模型、effort、思考模式、自动模式）→ `DmCenterPanel`（见 3.3）→ 范围切换 → `SideChatPanel`。

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 默认 | 首次访问（无存储值） | 收起为 56 px 边条 | 🟡 与 AGENTS.md:22 不一致（FR-05-101） |
| 收起 | 点击收起，或存储值为 "0" | 56 px 边条与展开按钮 | ✅ |
| 展开 | 点击展开，或存储值为 "1" | 320 px 面板 | ✅ |
| 空 | 无活动话题 | 面板提示从任务卡进入或切换全局会话 | ✅ `SideChatPanel.tsx:312-318` |
| 错误 | localStorage 读写失败 | 静默忽略 | 🟡 `RightChatRail.tsx:58`、`:68` |
| 未授权 | GLOBAL 未选目标或目标已失效 | 错误提示，发送禁用 | 🟡 判断仅在本地 |
| 未接入 | `backendConnected` 为假 | "未接入"徽标与底部说明 | 🟡 徽标条件见 `SideChatPanel.tsx:382-386` |
| 禁用 | 草稿为空、未接入或 GLOBAL 无目标 | 发送按钮禁用 | ✅ `SideChatPanel.tsx:578` |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 展开或收起 | 无 | 切换宽度，写入存储 | localStorage `star-chat-rail-open` | ✅ |
| 切换 WORKTREE / GLOBAL | 无 | 写入 `chatScope` | chatStore 持久化 | ✅ |
| 选择模型或 effort | 无 | 写入 `agentSettings` | chatStore，无消费者 | 🟡 |
| 切换思考模式或自动模式 | 无 | 布尔切换 | chatStore，无消费者 | 🟡 |
| 选择 GLOBAL 授权目标 | 处于 GLOBAL | 写入 `globalAuthTargetId` | chatStore 持久化；候选来自本地 seed（`SideChatPanel.tsx:73`） | 🟡 |
| 发送 | 草稿非空，门控为真，GLOBAL 目标有效 | 本地写入消息（`SideChatPanel.tsx:226`、`:231`） | chatStore，无后端 | 🟡 |
| 引用回复 | 消息非系统消息 | 显示引用横幅并以 `replyTo` 写入 | 本地状态 | ✅ |
| 新建话题或会话 | — | 本地新建 | chatStore | 🟡 |

数据: chatStore 的 `topics`、`chatScope`、`activeTopicId`、`agentSettings`、`globalAuthTargetId`、`globalSessions`；工作区 store 的 `worktrees` 作为 GLOBAL 候选（本地 seed）。无 REST 数据来源。

原型对照: 2b 的右侧"协作"面板（协作组、合并、验证三个页签）对应 4.7.1 的原型对照表；本栏自身无独立原型。

与文档设计的差距:
- 默认收起，与 AGENTS.md:22 冲突（FR-05-101）。
- 发送不触达后端（FR-05-103、FR-05-107）。
- 未接入徽标与发送可用状态不一致（FR-05-108）。
- Agent 设置无消费者（FR-05-119）；上下文压缩为计时器，store 动作无 UI 引用（FR-05-117）。
- 消息状态不前进（FR-05-120）。
- 顶层路由未挂载右栏（FR-05-99）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 协同页 `/nema` | `frontend/src/app/(app)/nema/page.tsx` | 🟡 | 接线真实 store；样例与真实数据混排（`page.tsx:105-118`、`:170`、`:528-560`） |
| `.nema` 侧车 store | `frontend/src/lib/nema/nemaStore.ts` | ✅ | 注册、开卡、编辑者变更、痕迹；浏览器持久化（`:470`） |
| 编辑者状态与身份 | `frontend/src/lib/nema/nemaCollaboration.ts` | 🟡 | 诚实降级（`:70-87`）；live 源未接入（`:61`） |
| 磁盘监听 | `frontend/src/lib/nema/nemaWatcher.ts` | 🟡 | 本地模式 20 秒轮询（`:137`、`:164`） |
| `.nema` 解析与痕迹 | `frontend/src/lib/nema/nema.ts` | ✅ | `readNemaEditTrail`；WASM 渐进加载 |
| 本地文件浏览 | `frontend/src/components/nema/LocalFolderBrowser.tsx`；`frontend/src/lib/localFiles.ts` | 🟡 | 调用 workspace-files，网页版降级 |
| 本地文件 API | `crates/star-api-rest/src/workspace_files.rs`；`lib.rs:242` | ✅ | 生产挂载，受控只读 |
| `.nema` 编解码 | `crates/nema-codec/src/lib.rs`；`crates/nema-codec-wasm/src/lib.rs` | 🟡 | 编解码经 WASM 使用；租约仲裁器未导出 |
| 领域协作 crate | `crates/domain-collaboration/src/lib.rs` | 🟡 | 内存服务，17 个测试；无持久适配器、无路由、无消费者 |
| 文件协调与租约内核 | `crates/ide-collab-core/src/coordinator.rs` | 🟡 | 库存在；无路由；无测试 |
| 协作会话内核 | `crates/ide-collab-core/src/collaboration.rs` | 🟡 | 库；3 个测试；仅演示端点使用 |
| 协同演示端点 | `crates/star-api-rest/src/routes/integrations.rs:40-86`；`lib.rs:277-280` | 🟡 | 生产挂载，无鉴权，返回演示数据 |
| NEMA 所有权仲裁器 | `crates/nema-codec/src/lib.rs:3429` | 🟡 | 库；1 个测试（`:3775`）；未导出到 WASM |
| 设备撤权 inbox | `db/migrations/2026-11-14-w17-device-outbox-inbox.sql:53-59` | 🟡 | 表存在；与协同 presence、订阅、草稿、冲突无关 |
| 画布事件流（F06 所有） | `crates/star-api-rest/src/group_api/canvas_event_stream.rs` | ✅ | 生产挂载；本功能的复用候选 |
| 收件箱页面 | `frontend/src/app/(app)/inbox/page.tsx` | 🟡 | 真实接入、三态、已读切换为 ✅；分类与外链为 🟡 |
| 通知客户端 | `frontend/src/lib/notifications/notificationsApi.ts` | 🟡 | 列表与已读切换 ✅；计数与评论客户端无调用方 |
| 通知类型 | `frontend/src/types/notifications.ts` | ✅ | 类型定义 |
| real-mode 通道 | `frontend/src/mocks/real-mode.ts` | ✅ | 真实 API 通道 |
| 状态提示组件 | `frontend/src/components/status/StatusNotice.tsx` | ✅ | 未接入、未授权、失败、空态呈现 |
| 通知与评论 REST | `crates/star-api-rest/src/routes/notifications.rs` | 🟡 | 端点已挂载并验证；持久化依赖 `DATABASE_URL`，生产表 DDL 不随启动建立 |
| IM REST | `crates/star-api-rest/src/routes/im.rs` | 🟡 | 端点已挂载并验证；PG 与内存回退；presence 占位；前端未调用 |
| 生产路由组合 | `crates/star-api-rest/src/lib.rs:136-137`、`:170-183`、`:230-262`；`crates/star-api-rest/src/main.rs:157` | ✅ | `build_production_app` 合并 supplemental 路由 |
| 领域通知 | `crates/domain-notification/src/lib.rs` | 🟡 | 投递规则、降噪、已读、模板权限；内存仓储；无生产调用方 |
| 领域通知测试 | `crates/domain-notification/tests/integration_test.rs` | ✅ | 21 个用例，仅内存服务 |
| MCP 通知资源 | `crates/star-mcp/src/handlers/notification.rs:29` | 🟡 | Phase H mock |
| 旧收件箱接口 | `frontend/src/app/api/notifications/route.ts`；`[id]/route.ts` | ❓ | 返回值未复核 |
| 收件箱 MSW mock | `frontend/src/mocks/handlers/inbox.ts`；`mocks/data/inbox.ts` | 🟡 | 路径 `/api/notifications` 与页面 `/api/v1/notifications` 不一致 |
| 侧栏收件箱条目 | `frontend/src/lib/nav/registry.ts:173-182` | 🟡 | 计数硬编码 5 |
| 旧入口重定向 | `frontend/src/lib/redirects.ts:104-120`；`frontend/src/lib/redirects.shim.cjs` | ✅ | 六个入口指向 `/inbox`，`type` 不生效 |
| 即时通信面板 | `frontend/src/components/chat/DmCenterPanel.tsx`；`RightChatRail.tsx:217` | 🟡 | 本地模式，状态诚实 |
| 私聊状态 | `frontend/src/lib/chat/dmStore.ts` | 🟡 | 本地会话、消息与 localStorage 持久化 |
| IM 网关客户端 | `frontend/src/lib/chat/imGateway.ts` | 🟡 | 客户端实现；服务端不在仓内 |
| 反馈领域 | `crates/domain-feedback/src/` | 🟡 | 已编译，18 个测试；无生产调用方 |
| 评论领域 | `crates/domain-comment/src/lib.rs` | 🟡 | 已编译，19 个测试；`src/` 下同名文件（entity.rs 等）未被 `lib.rs` 声明，不参与编译 |
| 评论 REST | `crates/star-api-rest/src/routes/notifications.rs:2242-2375` | 🟡 | 已挂载；不经 `domain-comment` |
| 标注注册表 | `crates/agent-bridge/src/annotate.rs` | 🟡 | 内存，15 个测试；无 HTTP 挂载 |
| 标注 HTTP 路由 | `crates/api/src/diff_annotation.rs:307-321` | 🟡 | 路由定义存在，未挂载；12 个测试 |
| star-mcp Feedback 资源 | `crates/star-mcp/src/handlers/feedback.rs:56-84` | 🟡 | 读取恒为 None |
| star-mcp Comment 资源 | `crates/star-mcp/src/handlers/comment.rs:30-41` | 🟡 | 硬编码 mock |
| Feedback 页面 | `frontend/src/app/feedback/page.tsx` | 🟡 | 路由已重定向，本地 store |
| Comment 页面 | `frontend/src/app/comment/page.tsx` | 🟡 | 路由已重定向，只读列表 |
| 通知旧页面 | `frontend/src/app/notification/page.tsx` | 🟡 | 路由已重定向，seed 数据 |
| 标注页面与组件 | `frontend/src/app/development/annotate/page.tsx`；`frontend/src/components/DiffAnnotator.tsx` | 🟡 | 依赖 MSW mock |
| 标注 API 客户端与 store | `frontend/src/lib/api/annotations.ts`；`frontend/src/lib/hooks/use-annotations.ts` | 🟡 | 契约 `/api/v2`，仅 MSW 实现 |
| 评论 MSW mock 与 Next route | `frontend/src/mocks/handlers/comments.ts`；`frontend/src/app/api/comments/route.ts` | 🟡 | mock |
| 工作项评论抽屉 | `frontend/src/components/board/WorkItemDetailDrawer.tsx:975` | 🟡 | 评论区为占位文案 "暂无评论" |
| 右侧聊天栏 | `frontend/src/components/chat/RightChatRail.tsx` | 🟡 | 默认收起；范围切换与 Agent 设置 |
| 聊天面板 | `frontend/src/components/chat/SideChatPanel.tsx` | 🟡 | 发送门控；本地写入 |
| 客户端聊天存储 | `frontend/src/lib/chat/chatStore.ts` | 🟡 | 本地 topics 与会话；明文持久化；无上限 |
| 聊天页 | `frontend/src/app/worktree/chat/page.tsx` | 🟡 | 无门控；本地写入 |
| 任务卡聊天入口 | `frontend/src/components/board/KanbanCard.tsx:192` | ✅ | 链接 `/worktree/chat?task=` |
| 群组页授权目标调用 | `frontend/src/app/worktree/[id]/group/page.tsx:1013` | ✅ | 调用 `listGlobalChatTargets` |
| Group API 聊天路由 | `crates/star-api-rest/src/group_api/scoped_chat.rs:164-173` | ✅ targets；🟡 messages | messages 在 workflow 缺失时返回 503 |
| scoped chat 存储 | `crates/star-api-rest/src/group_api/scoped_chat_store.rs:57-88` | 🟡 | `PgScopedChatWorkflow` 未装配；`TranscriptBodyProtector` 无实现 |
| 聊天持久化迁移 | `db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql` | 🟡 | 七张表与 RLS 已定义；未被运行时使用 |
| `crates/api` 聊天路由 | `crates/api/src/chat.rs:178-284` | 🟡 | LLM 分发；未挂载 |
| BFF 聊天路由 | `bff/src/routes/chat.rs:240` | 🟡 | 固定桩文本；`bff` 无可执行入口 |
| 上下文压缩 | `RightChatRail.tsx:46-49`；chatStore 中的 `compressContext` | ⬜ | 估算用于显示；压缩无 UI 引用 |
| L0 意图解析 | `scripts/automation/task_ops/nodes/bulk_node.py:32` | ⬜ | 仅引用，无定义 |
| Engineering Run 聊天路由 | `crates/star-api-rest` | ⬜ | 无实现 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| `.nema` 写入路径无租约门禁（FR-05-27） | 两人同时修改同一侧车互相覆盖 | 把 `ide-collab-core` 的 claim 与 commit 接到 `.nema` 写路径，并为 coordinator 补测试（当前 0 个） |
| 编辑者变更与登记无授权核验（FR-05-16） | 任何人可改协作者名单 | 写入路径取服务端会话并复验 owner 授权 |
| `.nema` 持久化仅在浏览器 localStorage（FR-05-34） | 协作者之间互不可见 | 建立 owner 表与事务写入，经服务端端点读写 |
| 示例内容与真实数据混排（FR-05-36、FR-05-22、FR-05-29） | 用户把示例当作真实状态 | 以 nemaTasks 驱动所有区块；无数据时显示未接入占位；示例移入测试夹具 |
| 流水线固定第 2 步，推进按钮无处理（FR-05-23） | 流水线不反映状态，按钮看似可用 | 由状态驱动阶段；无处理函数时禁用并标注未接入 |
| 邀请 Agent 与在 CLI 中打开按钮无处理（FR-05-25、FR-05-26） | 操作无反馈 | 禁用并标注未接入原因；接入后再启用 |
| 无 presence 与订阅实现；领域阈值 30 秒，设计值 60 秒（FR-05-02、FR-05-03、FR-05-13） | 在线状态只能显示未接入 | 统一为 60 秒阈值；经 WebSocket `star.v1` 推送（设计目标，待定）；领域服务接入带适配器的 owner 端口 |
| 冲突与草稿协议未实现（FR-05-08 至 FR-05-10） | 重叠编辑静默覆盖（`nemaStore.ts:412-468`） | 在 owner 事务中实现草稿封存与冲突记录，经显式 CAS 解决 |
| `.nema` 磁盘扫描每 20 秒轮询（FR-05-05、FR-05-21） | 违反非轮询要求 | 改为 owner 事件唤醒，复用画布唤醒模式 |
| 演示端点生产挂载且无鉴权（FR-05-04，第 4.5 节） | 对外暴露演示光标与标识 | 移除，或加鉴权并标注为演示 |
| 顶栏实时点恒为绿色（FR-05-13） | 与"实时协作未接入"矛盾 | 绑定真实连接状态（与 F01 共同闭合） |
| 单人登记静默关闭表单（FR-05-19） | 用户误以为已登记 | 检查注册返回值并给出提示 |
| 开卡写死租户、项目、报告人（FR-05-01、FR-05-20） | 数据归属错误，跨租户风险 | 从会话与 Project 上下文取值 |
| NEMA 所有权仲裁器未导出到 WASM（FR-05-27） | 前端无法使用 Observer、Lease、Epoch 状态机 | 导出绑定，并接入写路径 |
| 语义合并、代码生成、验证无后端（FR-05-28 至 FR-05-30） | 流水线第 ③–⑤ 步不可用 | 依据复用计划移植，移植前完成许可审查 |
| 常量 `CODE_FILES`、`DOC_FILES` 未使用（FR-05-32） | 死代码，文档与代码列表混放 | 删除未使用常量；列表按类型过滤 |
| 原型"在线人数"语义与代码不一致（第 4.7.1 节） | 用户可能误解在线状态 | 不采用在线人数语义，直到有真实 presence 源 |
| 原型右侧协作面板（协作组、合并、验证）未实现（第 4.7.1 节） | 布局与原型偏离 | 补齐右侧面板，或在设计中确认主区布局为正式形态 |
| 通知仅由手工 POST 产生（FR-05-45） | 生产收件箱无真实来源 | 在评审请求、评论、提及事件路径接入 `dispatch` 或 outbox，并提供收件人 |
| 通知表 DDL 不随生产启动建立（FR-05-58） | 生产 PG 模式下表可能缺失 | 将 `NOTIFY_PG_DDL` 与 `IM_PG_DDL` 纳入 `db/migrations` |
| 渠道发送、后台投递与重试调度缺失（FR-05-51 至 FR-05-53） | 站外渠道不可用；死信无生产触发 | 引入 worker 与渠道适配器；实现定时重试 |
| 分类为文本正则，未用后端 `kind`；`type` 参数未消费（FR-05-38、FR-05-43、FR-05-44） | 分类与服务端不一致；旧入口不过滤 | 以 `kind` 为准；页面读取 `type` |
| 侧栏计数硬编码 5（FR-05-42） | 与真实未读数不符 | 调用 `fetchUnreadCount` 并由侧栏读取 |
| 在 Branch 中打开仅为外链（FR-05-41） | 无法回到应用内对象 | 为 `target_type` 与 `target_id` 建立应用内路由映射 |
| 原型"位置"字段（Branch）无后端来源（第 4.7.2 节） | 列表与详情缺少位置信息 | 在通知模型中增加应用内 target 路由字段 |
| 广播通知对同租户可见（FR-05-56） | 与 INV-N-03 的个人可见要求不完全一致 | 明确广播权限，或限定收件人 |
| 通知列表固定 200 条，无翻页界面（FR-05-59） | 大量通知被截断 | 实现翻页 |
| 收件箱 MSW mock 路径与页面不一致（第 4.3 节） | mock 模式下收件箱不可用 | 对齐路径，或删除旧 mock |
| 私聊与群聊仅本地（FR-05-63 至 FR-05-65） | 其他用户看不到消息；刷新与换设备不同步 | `dmStore` 接入 `/api/v1/im`，以服务端会话为准 |
| IM 身份为常量 `usr-001`（FR-05-71） | 登录用户无法映射到 IM 用户 | 接入登录态，身份以 JWT 为准 |
| IM 网关服务端不在仓内，面板展开即尝试连接（FR-05-67） | 后台重连请求持续产生；端口与路径无法在本仓核对 | 网关就绪前延迟连接；在网关仓核对端口与路径（❓） |
| IM 服务端无 DATABASE_URL 时允许内存写入（FR-05-65） | 重启丢失数据，与通知的拒绝写入策略不一致 | 与通知统一为拒绝写入，或明确定义开发模式 |
| 评论 REST 与 `domain-comment` 分离；删除为物理删除（FR-05-85、FR-05-86） | 两套规则并存；无历史 | 替换为 `CommentCommandPort` 调用并改为软删除 |
| @提及不写 Mention、不发通知（FR-05-88） | 提及无效 | `create_comment` 写 Mention 并发布事件；通知域订阅 |
| 评论生产路径不提供 `notify_recipients`（FR-05-89） | 评论不产生收件人通知 | 由评论接口解析收件人并填入 outbox payload |
| Feedback 无 REST、无生产调用（FR-05-84） | 反馈功能无入口 | 挂载 `/api/v1/feedbacks`，注入服务实现与 `ActorContext` 鉴权 |
| 反馈状态集合页面与领域不一致（FR-05-73） | 过滤与显示错误状态 | 统一为 6 状态，更新 `ids.ts` 与 Feedback 页面 |
| Feedback Target 与 Type 数量与需求不一致（FR-05-74） | 无法表达需求类别 | 拍板 Target 与 Type 集合后更新 `value_object.rs` |
| 反馈迁移无角色校验，创建路径不校验 worktree（FR-05-81） | 任意成员可拒绝或取代反馈 | 增加权限检查，创建时传入 actor worktree |
| 标注 HTTP 路径分裂（FR-05-95） | 前后端契约无法对接 | 以 `/api/v2/annotations` 为准，将 `crates/api/src/diff_annotation.rs` 改为该路径并挂载 |
| 标注注册表内存态；回喂 prompt 未实装（FR-05-93） | 重启丢失；标注不影响下一轮提示 | 增加持久化层；将 prompt 构建接入 `feed_to_agent` |
| 附件无大小上限与预签名下载（FR-05-91） | 超大文件可上传；下载不安全 | `register_attachment` 校验 50 MB；接入对象存储预签名 |
| 评论与反馈无数据库表（FR-05-96） | 无持久化，无 RLS | 按设计建表并附 RLS |
| 聊天发送不触达后端；scoped chat workflow 未装配（FR-05-103、FR-05-109） | 对话不到达 Agent；提交返回 503 | 在生产装配 `PgScopedChatWorkflow` 与 `TranscriptBodyProtector`；右栏接入 `submitScopedChatMessage` |
| 门控在默认 Web 构建中恒为假（FR-05-108） | 发送永远禁用 | 明确宿主会话装配，或以 `chat/targets` 可用性探测替代 |
| `/worktree/chat` 无门控，直接写入本地（FR-05-108、FR-05-123） | 与右栏行为不一致，写入不提示 | 复用门控，或直接复用 `SideChatPanel` |
| 聊天作者字面量 `"Ulysses"`（FR-05-121） | 所有消息归属固定用户 | 从登录会话取 actor 标识 |
| 聊天正文明文、无上限、无加密与到期删除（FR-05-113、FR-05-116） | 违反 90 天保留与加密要求 | 实现 `TranscriptBodyProtector` 与到期清理；本地存储限量 |
| 默认收起（FR-05-101） | 与 AGENTS.md:22 不一致 | 将默认值改为展开，或修订 AGENTS.md:22 |
| 种子会话冒充真实会话（FR-05-122） | 违反 AGENTS.md:22 | 移除，或明确标注为演示 |
| Agent 设置无消费者；上下文压缩为计时器（FR-05-119、FR-05-117） | 设置无效；代码误导读者 | 随提交请求传递设置；删除假压缩 |
| 任务卡话题 key 与 id 不统一（FR-05-105） | 同一任务出现两个话题 | 统一为任务 id 或 key，并在所有入口一致 |
| L0 `parse_intent` 未实现（FR-05-115） | 底栏无法驱动 TMO | 实现解析节点并接入提交路径 |
| 聊天消息状态与未读计数未实现（FR-05-120、第 4.7.8 节） | 状态标签永久为"发送"；徽标不表示未读 | 在提交回执后前进状态；维护未读计数 |

## 7. 验收与测试

| 范围 | 位置 | 数量 | 覆盖 |
|---|---|---|---|
| 收件箱页面 | `frontend/src/app/(app)/inbox/__tests__/inbox.test.tsx` | 7 | real-mode 未开启、加载、拉取与分类过滤、空态、后端不可达、已读切换失败回滚与成功（MSW 拦截 `/api/v1/notifications`，不接真实后端） |
| 收件箱 mock | `frontend/src/mocks/__tests__/inbox.test.ts`；`handlers.test.ts` | — | mock 数据与守卫，与生产路径无关 |
| 通知 REST | `crates/star-api-rest/tests/notifications_endpoints.rs` | 12 | 创建后列表往返、未读计数、kind 过滤与分页、标记已读幂等、404、字段校验、评论增删与所有权、按租户隔离（隔离路由与内存状态，不经生产合并路由） |
| 通知与 IM 生产语义 | `crates/star-api-rest/tests/notify_im_endpoints.rs` | 12 | 收件人隔离、重复事件单通知、未读与列表一致、生产路由要求 Bearer、IM 网关未连接状态、DM 按租户幂等、outbox 退避与死信，以及 PostgreSQL 重启恢复（需测试数据库） |
| 评论 REST | `crates/star-api-rest/tests/comment_endpoints.rs` | 9 | 评论 CRUD、所有权、outbox 投递、扇出、存储不可用 |
| IM REST | `crates/star-api-rest/tests/im_endpoints.rs` | 11 | 私聊与群聊、幂等、分页、404、非成员拒绝、已读单调、presence 占位、legacy 头部校验 |
| 领域通知 | `crates/domain-notification/tests/integration_test.rs` | 21 | 生命周期、列表与未读过滤、模板幂等与管理员限制、INV-N-07 抑制与突破、跨租户拒绝、他人不可读、终态 |
| 领域协作 | `crates/domain-collaboration/src/lib.rs` | 17 | 会话开始与结束、跨租户拒绝、presence 心跳、光标、白板、管理员结束会话 |
| 协作会话内核 | `crates/ide-collab-core/src/collaboration.rs` | 3 | 颜色确定性、按键广播、锚点偏移 |
| 协调器 | `crates/ide-collab-core/src/coordinator.rs` | 0 | 无测试 |
| NEMA 仲裁器 | `crates/nema-codec/src/lib.rs:3775` | 1 | Observer 初始角色、epoch 与幂等 |
| `.nema` 协同前端 | `frontend/src/lib/nema/nemaCollaboration.test.ts` | 8 | 诚实降级、增删编辑者、痕迹、开卡回写、legacy 不升级 |
| `/nema` 页面 | `frontend/src/app/(app)/nema/__tests__/nemaPage.collaboration.test.tsx` | 2 | 未接入提示、登记后显示"未开始" |
| IM 网关客户端 | `frontend/src/lib/chat/imGateway.test.ts` | 30 | 帧形状、状态机与退避、心跳、断线队列（注入 socket） |
| 私聊存储 | `frontend/src/lib/chat/dmStore.test.ts` | 20 | 会话幂等、发送序号与状态、网关回退、持久化 |
| 即时通信面板 | `frontend/src/components/chat/DmCenterPanel.test.tsx` | 12 | 本地模式状态条、新建会话、发送、未读徽标 |
| 聊天面板（孤立组件） | `frontend/src/components/chat/ChatPanel.test.tsx` | 4 | 孤立组件，不覆盖右侧栏 |
| 反馈领域 | `crates/domain-feedback/src/lib.rs:75` 起 | 18 | 状态机、不变量、服务基本路径 |
| 评论领域 | `crates/domain-comment/src/lib.rs:1140` 起；`crates/domain-comment/tests/integration_test.rs` | 19；19 | 作者规则、软删除、反应唯一、附件前缀、跨租户、RBAC 检查 |
| 标注注册表 | `crates/agent-bridge/src/annotate.rs` 测试块 | 15 | add 校验、索引、删除、feed |
| 标注路由（未挂载） | `crates/api/src/diff_annotation.rs` 测试块 | 12 | 路由处理函数 |
| 标注前端 API | `frontend/src/lib/api/__tests__/annotations.test.ts` | 14 | 行号工具与 API 客户端（MSW） |
| 标注组件 | `frontend/src/components/__tests__/DiffAnnotator.test.tsx` | 7 | 渲染、添加、扩选、禁用、删除、错误 |
| 应用层错误映射 | `crates/application/tests/p03_app_error_mapping.rs` | — | FeedbackError、CommentError 到 ApplicationError 的映射（未逐条核对） |

已验证（静态读取）:
- 通知与评论的 JWT 验签、租户过滤、收件人校验、所有权检查的代码位置（第 4.5 节）。
- 编辑者状态推导分支与登记、变更的数据流（`nemaCollaboration.ts:70-87`；`nemaStore.ts:255-263`、`:412-468`）。
- 聊天右栏发送门控与生产路由的 503 分支（`SideChatPanel.tsx:202-205`；`scoped_chat.rs:330-334`）。

未验证:
- 以上测试均未在代码基线上运行，结论基于静态读取。
- PostgreSQL 路径（需 `DATABASE_URL` 与已建表的 schema）未执行。
- `/nema`、`/inbox`、右侧栏、`/worktree/chat` 的浏览器运行时表现未核对；无 Playwright 端到端用例覆盖上述页面。
- `scoped_chat.rs` 与 `scoped_chat_store.rs` 的测试覆盖未核对（❓）。
- 评论附件、预签名、反馈端到端、标注后端、IM 网关服务端：无可用测试。
- 跨用户访问在 REST 层的覆盖以收件人隔离测试为主；跨租户评论与 IM 的完整矩阵未核对。

## 8. 来源与裁决

| 源文档或代码 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| 功能文档 `F11-collaboration-space.md`（代码基线 637ed19d） | 需求 FR-11-01 至 FR-11-35 的分配规则与判定规则；概念模型；诚实降级；编辑者与痕迹；库层租约与冲突协议的设计 | 文档基线为 637ed19d，状态以 68ac4b8f 重新核对；`/collaboration` 重定向目标为 `/projects?tab=worktrees`（`frontend/src/lib/redirects.shim.cjs:37`） | 状态以代码为准；设计意图保留为 ⬜ 或 🟡 |
| 功能文档 `F15-inbox-notification-im.md`（代码基线 637ed19d） | 需求 FR-15-01 至 FR-15-36；`/inbox` 设计；通知与 IM 的接口与状态划分 | 文档称通知与 IM 无鉴权、内存态、领域无生产调用方；68ac4b8f 中 REST 已接入 JWT、租户与收件人过滤，存储按 `DATABASE_URL` 选择；领域层仍无生产调用方 | 以 68ac4b8f 代码为准；文档 2026-11-27 复核段所指 `docs/implementation-plans/AUDIT-CLOSURE-20261127.md` 未读取，所述事实以代码核对 |
| 功能文档 `F35-feedback-comment.md`（代码基线 637ed19d） | 需求 FR-35-01 至 FR-35-22；Feedback 状态机与 Target；评论与标注设计；页面状态矩阵 | 文档称 Target 11 类、Type 7 类；需求与规范列数不同（需求 14 类、规范 13 类） | 设计目标以 domain-feedback 规范的 13 类为准，代码现状 11 类，差异列入 FR-05-74 与第 6 节（待拍板） |
| 功能文档 `F45-chat-rail.md`（代码基线 637ed19d） | 需求 FR-45-01 至 FR-45-21；右栏与底栏的范围语义；scoped chat 契约与表结构；页面状态矩阵 | 文档称发送在门控就绪时仍写入本地；68ac4b8f 中门控提前返回，就绪路径仍为本地写入，但默认构建不就绪；`/worktree/chat` 无门控（一致） | 以代码为准 |
| 原型 `docs/prototypes/2b · 协同（文件即任务 · 多人多 Agent）-html/Docs.dc.html` 与 `README.md` | 布局、工作集、五步流水线、协作组、语义合并、验证面板、租约说明文案 | 原型为示意稿，内容为样例；"在线人数"语义与代码不一致；Branch 选择器与顶栏页签不在本页 | 作为 UX 设计意图；不作为实现状态证据；在线人数语义不采用（R10） |
| 原型 `docs/prototypes/3 · 收件箱-html/Inbox.dc.html` 与 `README.md` | 三栏布局、四个分类标签、"在 Branch 中打开"、"标为已读"、"收件箱 · 5" | 页面无项目折叠列表；侧栏计数为硬编码 5；README 明确其为设计参考，不是生产代码 | 作为设计参考；布局与分类以页面为准；项目列表记为 ❓ |
| 原型运行时 `support.js`、`vendor/react.js`、`vendor/react-dom.js`（2b 与 3 各一份） | 无 | 运行时，不含设计内容 | 舍弃，理由：不属于设计 |
| `AGENTS.md`（68ac4b8f）第 22、42、46 行 | 未接通授权数据须显示未接入；右侧默认显示聊天；底栏保留 WORKTREE/GLOBAL 范围；实时协作以 owner 事务与 Outbox 推送，冲突以 owner revision/CAS 判定，不做 last-write-wins；Agent/Task CLI 闭环验收 | 第 22 行的"右侧默认显示聊天"与代码默认收起不一致 | 产品约束，用于 §3 与 §4.5；不作为状态证据 |
| `docs/specs/domain-collaboration-spec.md`（v1.6，经功能文档转引） | Presence、RealtimeSubscription、INV-CB-01 至 09、§13 草稿与冲突协议、AC-COLLAB-01 至 09 | 未读取；INV-CB-03 的 60 秒阈值与领域代码 30 秒不一致 | 设计意图采用 INV-CB-03 的 60 秒（直接约束）；代码 30 秒列为差距；规范原文未核实（❓） |
| `docs/specs/domain-notification-spec.md`（经功能文档转引） | 职责、实体、INV-N-01 至 07、端口、订阅者、RLS、错误码、流程图 | 未读取；端口多于代码，错误码与权限串在代码中无匹配 | 设计意图保留为 ⬜；状态以代码为准 |
| `docs/specs/domain-feedback-spec.md` 与 `docs/specs/domain-comment-spec.md`（经功能文档转引） | 实体、INV-FB、INV-C、端口、事件 subject、错误码 | 未读取；转引的差异（如附件前缀）未核实 | 设计意图保留；状态以代码为准 |
| `docs/requirements.md` §10、§25；`docs/api-design.md` §3.10、§3.23；`docs/data-design.md` §4.9、§4.22（经功能文档转引） | REQ-COLLAB-001、REQ-FBK-001/002、Feedback 与 Comment 端点、表结构 | 未读取；端点与表结构在代码中未实现 | 目标设计；标注为 ⬜ |
| `docs/basic-design.md`（经功能文档转引，含 §4.3 与 4459-4500 行） | Feedback 职责、Run 壳层底栏、七张表、幂等与审计规则、规范路由 | 未读取；设计使用 Engineering Run 命名，`AGENTS.md:22` 对外名称为 Lane | 语义与表结构作为设计意图；规范路由标注为 ⬜ |
| `docs/architecture/2026-09-03-langgraph/01-requirements.md`、`02-basic-design.md`；`docs/architecture/2026-08-26-upgrade/adr/0046-langgraph-task-management-operations.md`（经功能文档转引） | L0 统一入口、底栏 scope、TMO 节点 | 未读取；代码中 `parse_intent` 仅被引用 | 设计意图标注为 ⬜ |
| `docs/data-design/WLD-7-COLLABORATION-DATA-DESIGN.md`、`docs/data-design/ipa-detail/tables/collaboration_presence.md`（经功能文档转引） | owner-local 目标结构与 presence 表设计，TTL 5 分钟 | 未读取；TTL 与规范 60 秒不一致 | 作为目标设计，标注为 ⬜；不采用为阈值 |
| `docs/architecture/2026-11-14-ops-console/REUSE-MAP-COLLAB-SANDBOX-001.md`（经功能文档转引） | 流水线复用计划（nema_pipeline、coordinator 适配） | 未读取；源仓不在本仓 | 作为复用意图；不作为状态证据 |
| `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md`（经功能文档转引） | 聊天列表有界化未完成的记录 | 未读取 | 不作为状态证据；FR-05-116 以代码为准 |
| `docs/features/F06`、`F08`、`F01`、`F02`、`F04`、`F12`（归属边界，经功能文档转引） | 画布事件流、A12 BFF、顶栏、群组页右栏、看板、FileSession 的归属 | 未读取 | 仅用于范围外归属 |
| `docs/implementation-plans/AUDIT-CLOSURE-20261127.md`（经功能文档转引） | M5 复核说明 | 未读取 | 不采用；事实以代码核对 |
| 代码与测试（68ac4b8f） | 全部端点、类型、状态、测试与行号 | 与功能文档的差异见上 | 作为本文件的主要事实依据 |
