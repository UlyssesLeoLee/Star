# F35 反馈、评论与标注

> 状态摘要: 反馈、评论与标注在领域层各有实现 (`domain-feedback` 6 状态机、`domain-comment` 内存服务、`agent-bridge` 标注注册表), 但运行时入口只有 `star-api-rest` 内存态的 `/api/v1/comments`。前端页面以 MSW mock 或 store 本地状态运行, `/feedback` 与 `/comment` 路由已重定向到 `/inbox`。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 把人类对 Agent 产出的修正指令建模为一级领域对象 Feedback, 与普通协作评论 Comment 语义分离 docs/requirements.md §25.1; docs/specs/domain-feedback-spec.md §1)。
- 提供评论 (Comment) 的协作能力: 纯文本正文、父对象挂载、@提及、附件、表情反应、软删除 docs/requirements.md:361-363 (REQ-COLLAB-001)。
- 在 AI 生成的 diff 上逐行写标注 (Diff Annotation), 标注作为结构化反馈回到下一轮 Agent 提示 docs/ecosystem-survey/orca-design-survey.md:483-485 (FR-ORCA-035)。

### 1.2 范围内 / 范围外

范围内:
- `crates/domain-feedback`、`crates/domain-comment` 的实体、端口、内存服务与不变量。
- `crates/agent-bridge/src/annotate.rs` 的标注注册表与 `feed_to_agent`。
- `crates/api/src/diff_annotation.rs` 的 `/v1/diff-annotations` 路由定义 (未挂载)。
- `crates/star-api-rest` 的 `/api/v1/comments` (内存态)。
- 前端 `app/feedback`、`app/comment`、`app/development/annotate`, `frontend/src/components/DiffAnnotator.tsx`, `frontend/src/lib/api/annotations.ts`, `frontend/src/lib/hooks/use-annotations.ts`, MSW 与 Next 评论 mock。

范围外:
- 收件箱的通知模型 (`app/(app)/inbox`), 仅涉及其与反馈、评论相关的分类。
- 画布注释工具 (`frontend/src/components/CanvasView.tsx` 的 `comment` 工具、`is_comment` 贴纸), 与评论域无数据关系。
- Agent steering 消息链路, 仅记录其与 `domain-comment` 的胶水代码。
- `lib/agent-view/annotation*.ts`, 未纳入本功能。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 人类开发者 / 项目负责人 | 对 Agent 产出的代码、工作项、Worktree 提交结构化反馈 (Expected / Preserve / Prohibit), 查看反馈状态 |
| 人类评审者 | 在 diff 的具体行写评注, 评注回喂给 Agent |
| 协作成员 | 在工作项中讨论、@提及、附加文件、点表情反应、删除自己的评论 |
| Agent 会话 (AI 作者) | 提交 Feedback 或 Comment 时记录 `author_agent_id`; 拉取 OPEN 反馈并推进状态 |
| 评论接收者 | 通过 @提及 收到通知 (目标行为, 当前未实现) |

## 3. 需求

优先级依据: docs/requirements.md §25.1 标注 FBK-001/002 为 P0; 其余优先级按依赖关系标注。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-35-01 | Feedback 为一级领域对象, 含 intent、expected_behavior、preserve、prohibit 与作者 user / agent, 禁止降级为 Comment | P0 | 🟡 | `crates/domain-feedback/src/entity.rs:26-71`; 运行时无创建入口, `crates/star-mcp/src/handlers/feedback.rs:31-84` 仅读取 |
| FR-35-02 | Feedback 6 状态机与迁移规则 | P0 | 🟡 | `crates/domain-feedback/src/value_object.rs:65-120`; 迁移逻辑 `service.rs:258-343` 无运行时调用方 |
| FR-35-03 | Feedback Target 类型覆盖 (requirements §25.1 列 14 类, domain-feedback-spec §2 列 13 类) | P0 | 🟡 | `value_object.rs:222-259` 仅 11 个变体; `value_object.rs:211-216` 注明缺 RuntimeLog、PullRequest、ReviewFinding |
| FR-35-04 | Target 创建时必须可解析到存在的对象 (INV-FB-02, FB-003) | P0 | ⬜ | `invariants.rs:16-20` 为占位函数; `service.rs:120-161` 无存在性检查 |
| FR-35-05 | Supersede 必须显式引用 successor (INV-FB-04, FB-006) | P1 | 🟡 | `service.rs:285-288`; `invariants.rs:28-34`; 仅内存服务路径 |
| FR-35-06 | Feedback 与 Comment 语义分离 (INV-FB-08, INV-C-02) | P0 | 🟡 | 两 crate 独立: `crates/domain-feedback/src/lib.rs:35-42`, `crates/domain-comment/src/lib.rs:1-20`; 两条前端路由均重定向到 `/inbox`, `frontend/src/lib/redirects.ts:106-116` |
| FR-35-07 | 租户隔离, 必带 tenant_id, 跨租户拒绝 (INV-FB-06, INV-C-01) | P0 | 🟡 | `service.rs:77-82`; `crates/domain-comment/src/lib.rs:559-569`; 无 RLS 或数据库表定义, 见 4.2 |
| FR-35-08 | AI 作者记录 author_agent_id (INV-FB-07, INV-C-05) | P1 | 🟡 | Feedback: `service.rs:129-131` 在 `is_agent` 时生成 `AgentId::new()`, 注释称真实实现应来自 session; Comment: `lib.rs:147-173` |
| FR-35-09 | 每次状态迁移写入审计 (INV-FB-03) | P1 | ⬜ | `invariants.rs:22-26` 为占位; `service.rs:340` 仅向 mpsc 通道发事件, 未调用 domain-audit |
| FR-35-10 | 跨 Worktree 禁止自动修改 (INV-FB-05, FB-007) | P1 | 🟡 | 仅 `service.rs:289-296` 在迁移时校验; `service.rs:126` 创建时传入 `None` |
| FR-35-11 | 消费追踪 FeedbackConsumedEvent (REQ-FBK-002) | P1 | 🟡 | `service.rs:434-462`、`562-581` 为内存实现; 无调用方 |
| FR-35-12 | Feedback Inbox 按 severity 与 created_at 排序, 排除终态 (requirements §25.4) | P1 | 🟡 | `service.rs:516-560` (排序 `546-550`); 收件箱无 feedback 分类, `frontend/src/app/(app)/inbox/page.tsx:47-48` |
| FR-35-13 | Feedback REST 接口 (api-design §3.23, 12 个端点) | P0 | ⬜ | `crates/star-api-rest/src/lib.rs:100-180` 挂载表无 `/feedbacks`; star-api-rest 内 feedback 仅出现于 `error.rs:250-289` |
| FR-35-14 | Feedback 前端页面 (Open Feedback 列表、状态机图、历史) | P1 | 🟡 | `frontend/src/app/feedback/page.tsx:14-20, 29-48, 149`; 路由已重定向 (`redirects.ts:112-116`); 状态集合与 `FEEDBACK_SM` 不一致 |
| FR-35-15 | Comment 聚合: 正文、父对象、作者 user 或 agent、编辑、软删除 (REQ-COLLAB-001; api-design §3.10) | P0 | 🟡 | 内存态 REST 已挂载: `crates/star-api-rest/src/lib.rs:175`、`main.rs:164`; handlers `crates/star-api-rest/src/routes/notifications.rs:664-758`; 与 `domain-comment` 未连接 |
| FR-35-16 | @提及生成 Mention 记录并触发通知 (INV-C-06) | P1 | ⬜ | `lib.rs:239-248` 的 `Mention` 未被 `create_comment` (`lib.rs:559-595`) 写入; `crates/star-api-rest/src/routes/notifications.rs:59-60` 明确未联动通知 |
| FR-35-17 | 同一 (comment, user, emoji) 反应唯一 (INV-C-03, C-006) | P2 | 🟡 | `crates/domain-comment/src/lib.rs:676-705`; 仅被 `crates/domain-comment/tests/integration_test.rs` 调用 |
| FR-35-18 | 附件: object_key 带租户前缀, 大小上限 50MB, 预签名下载 (INV-C-03/04, C-004/005) | P2 | 🟡 | 前缀校验 `lib.rs:273-279` (`tenants/{id}/`); 上传 `lib.rs:707-735` 无大小校验; live 代码无预签名 URL |
| FR-35-19 | 评论软删除并保留历史, 列表默认隐藏已删除 | P1 | 🟡 | 领域层 `lib.rs:636-674`、`lib.rs:782`; REST 删除为物理删除, `crates/star-api-rest/src/routes/notifications.rs:754` (`store.remove`), 与软删除语义不一致 |
| FR-35-20 | 在 AI 生成 diff 的任意行写标注 (FR-ORCA-035) | P1 | 🟡 | UI `frontend/src/components/DiffAnnotator.tsx:146-158`; 页面 `frontend/src/app/development/annotate/page.tsx:40-60`; 后端 HTTP 未挂载, 见 4.3 |
| FR-35-21 | 标注回喂 Agent 下一轮 prompt | P1 | 🟡 | `crates/agent-bridge/src/annotate.rs:268-275` `feed_to_agent`; 注释称 prompt 重组未实装 `annotate.rs:15-19` |
| FR-35-22 | 标注行号为 1-based 半开区间, start 不小于 1 且不大于 end | P2 | 🟡 | 后端 `annotate.rs:187-197`; 前端 `frontend/src/lib/api/annotations.ts:131-140`; 后端路由未挂载 |

## 4. 设计

### 4.1 概念模型

```
Feedback (聚合根, domain-feedback)
  ├─ target: FeedbackTarget (11 变体)
  ├─ type: FeedbackType (7 类)    severity: Severity (P0-P3)
  ├─ status: FeedbackStatus (6 状态)
  ├─ resolution_evidence: ResolutionEvidence[]
  ├─ FeedbackResolution (实体, 证据引用集合)
  ├─ FeedbackConsumedEvent (投影, 消费追踪)
  └─ FeedbackInboxItem (投影, 收件箱)

Comment (聚合根, domain-comment)
  ├─ parent_type: ParentType (WorkItem | PullRequest | Discussion | AgentSession)
  ├─ author: user 或 agent (二选一)
  ├─ status: CommentStatus (Open | Edited | Deleted)
  └─ Mention (实体) / Attachment (实体) / Reaction (实体)

DiffAnnotation (值, agent-bridge)
  ├─ file_path, line_range (1-based 半开), body, agent_run_id, author (user | agent)
  └─ AnnotationRegistry (内存索引: 按 id、按 agent_run、按 file)
```

Feedback 与 Comment 为两个独立聚合 (`crates/domain-feedback/src/lib.rs:35-42`; `crates/domain-comment/src/lib.rs:1-20`)。

### 4.2 数据模型

**领域结构 (已编译)**

| 结构 | 关键字段 | 证据 |
|---|---|---|
| `Feedback` | id, tenant_id, project_id, work_item_id, agent_session_id, target, type, severity, intent, expected_behavior, preserve, prohibit, author_user_id, author_agent_id, acceptance_criteria_id, predecessor_id, successor_id, status, resolution_evidence, created_at, resolved_at, lock_version; `FIELD_COUNT = 20` | `crates/domain-feedback/src/entity.rs:26-75` |
| `FeedbackResolution` | id, tenant_id, feedback_id, resolver_user_id, resolver_agent_id, resolved_status, evidence_refs, note, created_at | `entity.rs:153-179` |
| `FeedbackConsumedEvent` | event_id, feedback_id, tenant_id, consumed_by, consumed_by_id, consumed_at | `entity.rs:192-224` |
| `Comment` | id, tenant_id, project_id, parent_type, parent_id, body, author_user_id (Option), author_agent_id (Option), mentions, attachment_ids, status, created_at, updated_at, deleted_at | `crates/domain-comment/src/lib.rs:89-120` |
| `Mention` | id, tenant_id, comment_id, user_id, notified_at (Option) | `lib.rs:239-248` |
| `Attachment` | id, tenant_id, uploader_user_id, filename, content_type, size_bytes, object_key, uploaded_at | `lib.rs:252-269` |
| `Reaction` | id, comment_id, user_id, emoji, created_at | `lib.rs:284-294` |
| `DiffAnnotation` | id, file_path, line_range, body, agent_run_id, created_at, author | `crates/agent-bridge/src/annotate.rs:51-66` |

**持久化 (未实现)**

- crates 与 migrations 中无 `feedback.feedback`、`comment.comment` 等表的 DDL, 状态 ⬜。
- 设计依据: docs/data-design.md §4.9 (`comment.comment`, `docs/data-design.md:1523-1545`) 与 §4.22 (`feedback.feedback`, `docs/data-design.md:3740-3760`)。

**内存态**

- `InMemoryFeedbackService` 持有 feedbacks、resolutions、consumed_events 三张 HashMap (`crates/domain-feedback/src/service.rs:45-50`)。
- `InMemoryCommentService` 持有 comments、reactions、attachments 与 repo (`crates/domain-comment/src/lib.rs:532-537`)。
- star-api-rest 评论状态为 `NotificationsApiState.comments` (`crates/star-api-rest/src/routes/notifications.rs:187-200`), 与领域服务无关, 服务重启即失 (`notifications.rs:53`)。

### 4.3 接口 (routes, APIs, ports)

**领域端口 (已编译)**

| 端口 | 方法 | 证据 |
|---|---|---|
| `FeedbackCommandPort` | create_feedback, update_feedback, delete_feedback, transition_status, submit_resolution, mark_applied, mark_verified, record_consumed | `crates/domain-feedback/src/port.rs:122-188` |
| `FeedbackQueryPort` | get_by_id, list_by_project, inbox, list_consumed_events, list_resolutions | `port.rs:191-231` |
| `FeedbackRepository` | insert / save / find / list 系列 | `port.rs:233-248` |
| `CommentCommandPort` | create_comment, edit_comment, delete_comment, add_reaction, register_attachment | `crates/domain-comment/src/lib.rs:444-481` |
| `CommentQueryPort` | get, list_by_parent | `lib.rs:483-495` |
| `CommentRepository` | insert / get / update / list / reaction_exists / insert_attachment | `lib.rs:497-530` |
| `SteeringCommentSink` | dispatch_steering (steering 评论投递) | `lib.rs:880-895`; 胶水 `crates/application/src/lib.rs:970-1040` |

**HTTP 接口**

| 接口 | 状态 | 证据 |
|---|---|---|
| `GET/POST /api/v1/comments`, `DELETE /api/v1/comments/{id}` (内存态) | ✅ | 挂载 `crates/star-api-rest/src/lib.rs:175`; `main.rs:164`; handlers `crates/star-api-rest/src/routes/notifications.rs:238-248, 664-758` |
| api-design §3.10 `/v1/work-items/{id}/comments`、`/v1/comments/{id}` (PATCH, reactions) | ⬜ | `docs/api-design.md:703-712`; 无对应路由 |
| api-design §3.23 `/v1/feedbacks` 全部端点 | ⬜ | `docs/api-design.md:989-1020`; 无路由 |
| `/api/v2/annotations` (add / get / list / delete / feed) | 🟡 | 契约 `frontend/src/lib/api/annotations.ts:25, 185-200`; 仅 MSW 实现 `frontend/src/mocks/handlers/annotations.ts:27`; 后端无路由 |
| `/v1/diff-annotations` (create / list / get / delete / refeed) | 🟡 | 路由定义 `crates/api/src/diff_annotation.rs:307-321`; `crates/api/src/lib.rs:62` 声明模块; 未被任何服务器挂载 |
| `/api/comments` (MSW 与 Next route) | 🟡 | MSW `frontend/src/mocks/handlers/comments.ts:21-40`; Next `frontend/src/app/api/comments/route.ts` |

**MCP 资源 (star-mcp)**

- `feedback://{id}`: `crates/star-mcp/src/handlers/feedback.rs:56-84`。读取时使用随机 tenant 的 nil actor (`:66`), 结果恒为 `PermissionDenied`, 映射为 `Ok(None)` (`:81`)。状态 🟡。
- `comment://{id}`: `crates/star-mcp/src/handlers/comment.rs:30-41` 返回硬编码 mock (`body: "mock comment body"`), 状态 🟡。

### 4.4 状态机与关键流程

**Feedback 6 状态迁移 (`value_object.rs:107-120`)**

| 从 | 到 | 条件 |
|---|---|---|
| OPEN | ACKNOWLEDGED | Agent 拉取 |
| ACKNOWLEDGED | APPLIED | ChangeSet 提交 |
| APPLIED | VERIFIED | Validation 通过 |
| OPEN / ACKNOWLEDGED / APPLIED | REJECTED | 拒绝 (终态) |
| OPEN / ACKNOWLEDGED / APPLIED / VERIFIED | SUPERSEDED | 必须有 successor (终态) |

- `update_feedback` 仅允许 OPEN / ACKNOWLEDGED (`service.rs:205-207`, `entity.rs:83-88`)。
- `delete_feedback` 仅允许 OPEN (`service.rs:251-253`)。
- 迁移不校验 `lock_version` (`service.rs:258-343`)。

**Comment 状态 (`lib.rs:213-219`, `559-674`)**

- 创建: `Open`。
- 编辑: `Open` 或 `Edited` 变为 `Edited` (`lib.rs:629`); `Deleted` 拒绝编辑 (`lib.rs:621-623`)。
- 删除: 置 `status = Deleted` 与 `deleted_at` (`lib.rs:668-669`)。重复删除返回 `InvalidState` (`lib.rs:665-667`)。

**Annotation (无状态机)**

- 创建: `add` 依次校验 file_path 非空、body 非空、agent_run 已注册、start 不为 0、start 不大于 end (`annotate.rs:174-197`)。
- 删除: `delete(id)` (`annotate.rs:240`)。
- 回喂: `feed_to_agent` 拼接同一 agent_run 的标注, 以 `\n---\n\n` 分隔 (`annotate.rs:268-275`); 无标注返回 `None`。

**关键流程 (设计)**

- 反馈生命周期: 创建 → Agent 拉取并确认 → ChangeSet 提交 → Validation 通过 → VERIFIED (domain-feedback-spec.md 附录 A)。运行时仅内存服务中存在对应方法。
- @提及: 创建评论时为每个 mention 写 `Mention` 并发布 `MentionNotified` (domain-comment-spec.md 附录 A)。live `create_comment` 不写 Mention 也不发事件 (`lib.rs:559-595`)。

### 4.5 权限与安全

| 动作 | 规则 (代码) | 证据 | 设计目标 |
|---|---|---|---|
| Feedback 创建 | 仅校验 tenant | `service.rs:125` | `feedback:create` (api-design §3.23.1) |
| Feedback 更新 | 作者或 tenant_admin; 仅 OPEN/ACK; lock_version 匹配 | `service.rs:201-214` | `feedback:update` |
| Feedback 删除 | 作者或 tenant_admin; 仅 OPEN | `service.rs:247-253` | Protected |
| Feedback 迁移 | 仅 tenant 校验, 无角色校验 | `service.rs:258-343` | `feedback:reject` / `feedback:resolve` 等 Policy |
| Feedback 读取 | tenant 匹配 | `service.rs:481-483, 492-494, 521-523` | Policy |
| Comment 创建 | tenant 校验 (CrossTenantDenied) | `lib.rs:564-569` | `comment:create` |
| Comment 编辑 | 仅作者 (无 admin 例外) | `lib.rs:625-627` | 作者或 admin (domain-comment-spec §7) |
| Comment 删除 | 作者或 `project_admin` | `lib.rs:661-663` | 作者或 admin |
| 附件上传 | uploader 必须等于 actor | `lib.rs:718-720` | `attachment:upload` |
| 附件 object_key | 前缀 `tenants/{tenant_id}/` | `lib.rs:273-279` | INV-C-03 |
| 评论 REST 删除 | 作者, 以 `X-User-Id` 请求头判断 | `crates/star-api-rest/src/routes/notifications.rs:57, 751-752` | 身份来自鉴权上下文 |

- 评论 REST 身份取自请求头 `X-User-Id` (`crates/star-api-rest/src/routes/notifications.rs:44, 57`), 未绑定鉴权主体。生产鉴权中间件是否覆盖该路由: ❓。

### 4.6 依赖关系

- `domain-feedback` 依赖 `star-context::ActorContext` (`crates/domain-feedback/src/lib.rs:66`)。
- `domain-comment` 依赖 `star-context::ActorContext` (`crates/domain-comment/src/lib.rs:28`)。
- `application` 依赖两 crate (`crates/application/Cargo.toml:34, 36`) 并提供错误映射: `FeedbackError` → `ApplicationError` (`crates/application/src/lib.rs:574-604`), `CommentError` → `ApplicationError` (`lib.rs:654-680`); 测试 `crates/application/tests/p03_app_error_mapping.rs`。
- `application` 提供 steering 胶水 (`crates/application/src/lib.rs:970-1040`), 调用 `domain_comment::CommentServiceAdapter`。
- `star-mcp` 依赖 `domain-feedback` 并注册 `FeedbackHandler` (`crates/star-mcp/src/handlers/mod.rs:63`, `feedback.rs:13-14`)。
- `domain-notification` 定义 `FeedbackCreated` 与 `FeedbackRequired` 变体 (`crates/domain-notification/src/lib.rs:59-62`); 是否订阅 Feedback 事件: ❓。
- `agent-bridge` 承载 `AnnotationRegistry` (`crates/agent-bridge/src/lib.rs:19, 25`); `crates/api` 依赖 `agent_bridge` 构建 `/v1/diff-annotations` 路由 (`crates/api/src/diff_annotation.rs:40`)。
- 前端: `frontend/src/lib/api/annotations.ts` 与 `frontend/src/lib/hooks/use-annotations.ts` (zustand) 驱动 `frontend/src/components/DiffAnnotator.tsx`; MSW 注册于 `frontend/src/mocks/handlers/index.ts:23, 30, 44, 51, 67, 74`。

### 4.7 页面设计

### 4.7.1 /feedback

- 文件: `frontend/src/app/feedback/page.tsx`
- 运行时可达性: 重定向至 `/inbox?type=feedback` (`frontend/src/lib/redirects.ts:112-116`), 由 `frontend/next.config.js:39-43` 接入 `redirects()`。导航项 "Agent Feedback" 指向同一地址 (`frontend/src/lib/nav/registry.ts:341-344`)。收件箱页面不读取 `type` 查询参数, 分类仅有 all / review / comment / notice (`frontend/src/app/(app)/inbox/page.tsx:47-55`)。
- 布局: 页面位于 `frontend/src/app/feedback/page.tsx`, 不在 `(app)` 路由组内, 不经过 `frontend/src/app/(app)/layout.tsx`。根布局 `frontend/src/app/layout.tsx:86-93` 只挂载 `MobileHeader`, 注释称 ≥768px 顶栏由页面内 `AppShell` 提供; 该页面文件未引用 `AppShell`。桌面顶栏与侧栏因此未由本页提供 (🟡)。
- 组件树: `FeedbackPage` (`page.tsx:29`) → `PageHeader`、`Stat`、`SectionTitle` (`page.tsx:5`) → `Tabs` 三页签 inbox / statemachine / history (`page.tsx:14-20, 64-67`) → 列表与详情卡 (`page.tsx:73-158`) → `StateMachineDiagram` 绑定 `FEEDBACK_SM` (`page.tsx:167`) → Review History 列表 (`page.tsx:181-188`)。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有 feedbacks | 统计卡、列表、详情 | 🟡 数据来自 store 初始空数组 (`frontend/src/lib/store.ts:413`) 与 seed |
| 加载 | 无 | 无加载态 | ⬜ |
| 空 | openFeedbacks 为空 | "No open feedback. All agent queries answered." (`page.tsx:81`) | 🟡 |
| 错误 | 无 | 无错误态 | ⬜ |
| 未授权 | 无 | 无权限判断 | ⬜ |
| 未接入 | 无后端接口 | 无未接入提示 | ⬜ |
| 禁用 | 未选中 | "Select a feedback item to inspect." (`page.tsx:158`) | 🟡 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 选中列表项 | 存在 feedback | 详情展示 | store | 🟡 |
| 状态迁移按钮 | 详情中存在允许的迁移 (`page.tsx:36, 149`) | 调用 `transitionFeedback` | store 本地 map (`store.ts:475-477`) | 🟡 无后端写入 |
| 切换页签 | 无 | 切换内容 | 本地 state | 🟡 |

数据: store `feedbacks: Feedback[]` (`store.ts:157`); 类型字段 `status / severity / category / question / answer / asked_by` (`frontend/src/types/ids.ts:536-550`)。

与文档设计的差距:
- FR-35-01: 页面类型为 question/answer 模型, 领域为 intent/expected_behavior (`ids.ts:536-550`)。
- FR-35-02: 页面状态集合为 `open / acknowledged / in_progress / resolved / wontfix / reopened` (`ids.ts:528-529`), 与 `FEEDBACK_SM` 6 状态 (`ids.ts:1103`) 及领域枚举 (`value_object.rs:65-78`) 不一致; 列表过滤使用 `in_progress` 与 `resolved` (`page.tsx:39-48`)。
- FR-35-13: 无 REST 调用。
- FR-35-14: 路由不可达, 数据不持久。

### 4.7.2 /comment

- 文件: `frontend/src/app/comment/page.tsx`
- 运行时可达性: 重定向至 `/inbox?type=comment` (`frontend/src/lib/redirects.ts:106-110`)。
- 布局: `ListPage` (`@/lib/page-builders`, `frontend/src/app/comment/page.tsx:4`); 页面不在 `(app)` 路由组内, 同 4.7.1 经根布局 `frontend/src/app/layout.tsx:86-93`; 页面文件未引用 `AppShell`, `ListPage` 是否提供外壳: ❓。
- 组件树: `CommentPage` → `ListPage` (title、subtitle、icon、items、searchKeys、columns) (`page.tsx:9-34`); 列使用 `StatusPill` (`page.tsx:24`)。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store comments 非空 | 列表: ID / Target / Author / Body / @mentions / Created | 🟡 |
| 加载 | 无 | 无 | ⬜ |
| 空 | store.comments 为空 (初始 `store.ts:406`) | `ListPage` 默认空态 | 🟡 |
| 错误 | 无 | 无 | ⬜ |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 无后端写入 | 无提示 | ⬜ |
| 禁用 | 无 | 无 | ⬜ |

交互: 仅列表与搜索 (`searchKeys={["body"]}`), 无创建、编辑、删除、反应或 @提及操作 (⬜)。副标题声明的 thread_root 嵌套回复与 mentions 通知未实现 (⬜)。

数据: store `comments: Comment[]` (`store.ts:150`); 工作项抽屉读取 store 并按 `target_kind === "work_item"` 过滤 (`frontend/src/components/board/WorkItemDetailDrawer.tsx:258-262`), 其评论时间线为只读 mock 列表 (`WorkItemDetailDrawer.tsx:881-889`)。

与文档设计的差距:
- FR-35-15: 无创建与编辑交互。
- FR-35-16: 无 @提及 数据来源。
- 页面数据源为本地 store, 未经过 star-api-rest 的 `/api/v1/comments`。

### 4.7.3 /development/annotate

- 文件: `frontend/src/app/development/annotate/page.tsx`
- 运行时可达性: 未被重定向; 未找到导航链接引用, 入口: ❓。
- 布局: 页面不在 `(app)` 路由组内, 同 4.7.1 经根布局 `frontend/src/app/layout.tsx:86-93`; 页面文件未引用 `AppShell`; 页面容器 `div.mx-auto.max-w-5xl` (`page.tsx:42`)。
- 组件树: `DiffAnnotatePage` (`page.tsx:40`) → `PageHeader` 标题 "Diff 标注" (`page.tsx:43-49`) → `DiffAnnotator` (`filePath`, `agentRunId`, `lines`, `page.tsx:52-56`)。演示数据来自 `@/mocks/data/annotations` (`page.tsx:33-38`)。

`DiffAnnotator` (`frontend/src/components/DiffAnnotator.tsx`):
- 数据钩子 `useFileAnnotations`、`useAnnotationsLoading`、`useFeedToAgent` (`DiffAnnotator.tsx:89-94`); store 见 `frontend/src/lib/hooks/use-annotations.ts:70-77`。
- 仅新文件侧有行号的行可标注 (`DiffAnnotator.tsx:191-192`); gutter 测试标识与 aria 标签 (`DiffAnnotator.tsx:214-215`)。
- composer 位于选区末行之后 (`DiffAnnotator.tsx:161`)。
- 计数文本 "载入中…" 或 "N 条标注" (`DiffAnnotator.tsx:174-175`); 错误以 `role="alert"` 显示 (`DiffAnnotator.tsx:180`); 角标 `annotation-marker-N` (`DiffAnnotator.tsx:232`)。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 文件有 diff 行 | diff 行、gutter、角标 | 🟡 数据为 mock 演示数据 |
| 加载 | `loadingFile[filePath]` | "载入中…" (`DiffAnnotator.tsx:175`) | 🟡 |
| 空 | 无标注 | "0 条标注"; 回喂按钮禁用 (测试 `DiffAnnotator.test.tsx:130`) | 🟡 |
| 错误 | 后端或 MSW 返回错误 | `role="alert"` (`DiffAnnotator.tsx:180`; 测试 `DiffAnnotator.test.tsx:160`) | 🟡 |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 后端无 `/api/v2/annotations` 路由 | 由 MSW 承接, 生产环境无后端 | 🟡 |
| 禁用 | body 为空 (`DiffAnnotator.tsx:147`; 测试 `DiffAnnotator.test.tsx:115`) | 提交禁用 | 🟡 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击行号 | 行可标注 | 打开 composer (`anchor`) | 本地 state (`DiffAnnotator.tsx:97-100`) | 🟡 |
| Shift+点击 | 已有 anchor | 扩展为半开区间 | 本地 state | 🟡 (测试 `DiffAnnotator.test.tsx:91`) |
| 提交标注 | body 非空, selection 有效 | `addAnnotation` 后关闭 composer (`DiffAnnotator.tsx:146-158`) | `POST /api/v2/annotations` (`frontend/src/lib/api/annotations.ts:185-196`), MSW 实现 | 🟡 |
| 删除标注 | 标注存在 | 从 store 移除 | `annotationsApi.delete` 与 `deleteAnnotation` (`frontend/src/lib/hooks/use-annotations.ts:41-57`) | 🟡 |
| 回喂 Agent | 存在标注 | 生成 prompt fragment | `feedToAgent` (`frontend/src/lib/hooks/use-annotations.ts:59`) 与 `/annotations/feed` (`frontend/src/lib/api/annotations.ts:8, 67`) | 🟡 MSW 实现 |

数据: `DiffAnnotation` 字段 id、file_path、line_range、body、agent_run_id、created_at、author (`frontend/src/lib/api/annotations.ts:44-56`); 行号为 `{start, end}` 半开区间 (`frontend/src/lib/api/annotations.ts:31-35`)。

与文档设计的差距:
- FR-35-20: 无真实后端; `agentRunId` 来自演示常量 (`page.tsx:54`)。
- FR-35-21: 回喂格式在前端本地复刻 (`frontend/src/lib/api/annotations.ts:146-155`), Rust 侧 prompt 重组未实装 (`annotate.rs:15-19`)。
- FR-35-22: 前端校验与后端同源 (`frontend/src/lib/api/annotations.ts:131-140` 对应 `annotate.rs:187-197`), 后端未挂载。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| domain-feedback 领域层 | `crates/domain-feedback/src/` | 🟡 已编译, 18 个 lib 测试; 无生产调用方 | `lib.rs:35-67`, `lib.rs:75` |
| domain-comment 领域层 | `crates/domain-comment/src/lib.rs` | 🟡 已编译, 19 个 lib 测试; 无生产 HTTP 调用方 | `lib.rs:1140` 起测试模块 |
| domain-comment 同名文件 | `crates/domain-comment/src/{entity,error,event,invariants,macros,port,service,value_object}.rs` | ❓ 未被 `lib.rs` 声明 (无 `mod entity` 等), 不参与编译; 本表不计入实现 | `lib.rs:22-30` |
| 评论内存 REST | `crates/star-api-rest/src/routes/notifications.rs` | ✅ 已挂载于生产 router, 内存态 | `lib.rs:175`; `main.rs:164` |
| Feedback 错误映射 (REST) | `crates/star-api-rest/src/error.rs:250-289` | 🟡 无路由使用 | 无 feedback 路由 |
| Comment 错误映射 (REST) | `crates/star-api-rest/src/error.rs:328-357` | 🟡 与 notifications 路由独立 | `notifications.rs` 不引用 domain-comment |
| 应用层错误映射 | `crates/application/src/lib.rs:574-680` | 🟡 有测试 `crates/application/tests/p03_app_error_mapping.rs` (24 个测试) | 同左 |
| steering 评论胶水 | `crates/application/src/lib.rs:970-1040` | 🟡 生产调用方 ❓ | 测试 `crates/application/src/lib.rs:1267-1313` |
| 标注注册表 | `crates/agent-bridge/src/annotate.rs` | 🟡 内存, 15 个测试, 无 HTTP 挂载 | `annotate.rs:132-275` |
| 标注 HTTP 路由 | `crates/api/src/diff_annotation.rs` | 🟡 路由定义存在, 未挂载 (12 个测试) | `diff_annotation.rs:307-321` |
| star-mcp Feedback 资源 | `crates/star-mcp/src/handlers/feedback.rs` | 🟡 读取恒返回 None | `feedback.rs:58-84` |
| star-mcp Comment 资源 | `crates/star-mcp/src/handlers/comment.rs` | 🟡 硬编码 mock 数据 | `comment.rs:30-41` |
| Feedback 页面 | `frontend/src/app/feedback/page.tsx` | 🟡 路由已重定向, 本地状态 | `redirects.ts:112-116` |
| Comment 页面 | `frontend/src/app/comment/page.tsx` | 🟡 路由已重定向, 只读列表 | `redirects.ts:106-110` |
| 标注页面与组件 | `frontend/src/app/development/annotate/page.tsx`, `frontend/src/components/DiffAnnotator.tsx` | 🟡 依赖 MSW mock | `page.tsx:40-60`; `DiffAnnotator.tsx:82-166` |
| 标注 API 客户端与 store | `frontend/src/lib/api/annotations.ts`, `frontend/src/lib/hooks/use-annotations.ts` | 🟡 | `frontend/src/lib/api/annotations.ts:25-200`; `frontend/src/lib/hooks/use-annotations.ts:70-77` |
| 第二个 DiffAnnotator | `frontend/src/components/diff/DiffAnnotator.tsx` | ❓ 受控组件, 调用方未核实 | `frontend/src/components/diff/DiffAnnotator.tsx:14-15` |
| 评论 MSW mock 与 Next route | `frontend/src/mocks/handlers/comments.ts`, `frontend/src/app/api/comments/route.ts` | 🟡 mock | `comments.ts:21-40`; `route.ts:15-17` |
| 工作项评论抽屉 | `frontend/src/components/board/WorkItemDetailDrawer.tsx:258-262, 881-889` | 🟡 只读 mock 列表 | 文案 "暂无评论 (Phase 2+ 接 store.comments 写)" |
| notifications 前端 API 注释 | `frontend/src/lib/notifications/notificationsApi.ts:45-48` | ❓ 契约注释, 调用点未核实 | 同左 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| domain-feedback 与 domain-comment 无生产 HTTP 路由 (FR-35-13) | 反馈功能无入口 | 在 star-api-rest 挂载 `/api/v1/feedbacks` (api-design §3.23), 注入服务实现与 `ActorContext` 鉴权 |
| 评论 REST 与 domain-comment 分离 | 两套评论模型并存, 规则不一致 | 将 `crates/star-api-rest/src/routes/notifications.rs` 评论 handlers 替换为 `CommentCommandPort` 调用, 统一错误映射 |
| star-mcp Feedback 资源以随机 tenant 读取 (`feedback.rs:66`) | 读取恒为空 | 用请求上下文 tenant 构造 actor |
| Feedback Target 存在性未校验 (FR-35-04) | 可指向不存在对象 | create 路径调用各目标域查询端口 (INV-FB-02) |
| 状态迁移无审计 (FR-35-09) | 违反 INV-FB-03 | `transition_status` 调用 domain-audit recorder |
| Feedback 迁移无角色校验 | 任意成员可拒绝或取代反馈 | reject / supersede 增加 `feedback:reject`、`feedback:create` 检查 |
| 跨 Worktree 创建不校验 (`service.rs:126` 传 None) | INV-FB-05 在创建路径失效 | 创建时传入 actor worktree 并校验 |
| 页面状态集合与领域不一致 (`ids.ts:528-529` 对 `ids.ts:1103`) | 过滤与显示错误状态 | 统一为 6 状态, 更新 `ids.ts` 与 `frontend/src/app/feedback/page.tsx:39-48` |
| /feedback、/comment 重定向且收件箱不读取 `type` | 无专用视图 | 收件箱增加 feedback 分类并读取 `type`, 或恢复专用页面路由 |
| @提及不写 Mention、不发通知 (FR-35-16) | 提及无效 | `create_comment` 写 Mention 并发布 `MentionNotified`; 通知域订阅 |
| 评论 REST 身份取自 `X-User-Id` (`notifications.rs:57`) | 可伪造作者 | 从鉴权上下文取 user_id; 确认生产中间件覆盖 `/api/v1/comments` (❓) |
| `/api/comments` 的 GET 在 MSW 与 Next route 返回不同 (`comments.ts:24` 返回 `[]`, `route.ts:15-17` 返回 `MOCK_COMMENTS`) | 测试期望冲突 | 统一 mock 行为; 核对 `five-domain-feedback-loop.spec.ts:89` 与 `frontend/src/mocks/__tests__/uat/uat-business-flow.test.ts:112-113` |
| 标注 HTTP 路径分裂 (`/api/v2/annotations` vs `/v1/diff-annotations`) | 前后端契约无法对接 | 以 `/api/v2/annotations` 为准, 将 `crates/api/src/diff_annotation.rs` 改为该路径并挂载 |
| 标注注册表内存态 (`annotate.rs:15-17`) | 重启丢失 | 增加持久化层 |
| 回喂 prompt 重组未实装 (`annotate.rs:15-19`) | 标注不影响下一轮提示 | prompt_builder 接入 `feed_to_agent` |
| 附件大小上限与预签名 URL 缺失 (FR-35-18) | 超大文件可上传; 无安全下载 | `register_attachment` 校验 50MB; 接入 Object Storage 预签名 |
| 评论与反馈无数据库表 (4.2) | 无持久化, 无 RLS | 按 data-design §4.9、§4.22 建表并附 RLS |
| Feedback 类型与 Target 与需求不一致 (FR-35-03) | 无法表达需求类别 | 拍板 Type 与 Target 最终集合后更新 `value_object.rs` |
| `domain-comment` 同名未编译文件 | 代码与设计混淆 | 拍板后删除或并入 `lib.rs` |
| `frontend/src/components/diff/DiffAnnotator.tsx` 调用方 | 重复组件 | 核实调用点, 合并或删除 |
| REST 删除为物理删除 (`crates/star-api-rest/src/routes/notifications.rs:754`) | 与软删除与历史 (FR-35-19) 不一致 | 改为软删除, 列表过滤已删除项 |

## 7. 验收与测试

**现有测试 (静态列出, 未执行)**

| 范围 | 位置 | 数量 | 覆盖 |
|---|---|---|---|
| domain-feedback 单元测试 | `crates/domain-feedback/src/lib.rs` (`:75`) | 18 | 状态机、不变量、服务基本路径 |
| domain-comment 单元测试 | `crates/domain-comment/src/lib.rs` (`:1140` 起) | 19 | 作者规则、软删除、反应唯一、附件前缀、跨租户 |
| domain-comment 集成测试 | `crates/domain-comment/tests/integration_test.rs` | 19 | 生命周期、跨租户、反应、附件、RBAC 检查 |
| 应用层错误映射 | `crates/application/tests/p03_app_error_mapping.rs` | 24 | FeedbackError、CommentError 映射 |
| 标注注册表 | `crates/agent-bridge/src/annotate.rs` (测试块) | 15 | add 校验、索引、删除、feed |
| 标注路由 | `crates/api/src/diff_annotation.rs` (测试块) | 12 | 路由处理函数 (未挂载) |
| 评论 REST | `crates/star-api-rest/tests/notifications_endpoints.rs` | 12 | 内存态 CRUD |
| 标注前端 API | `frontend/src/lib/api/__tests__/annotations.test.ts` | 14 | 行号工具、API 客户端 (MSW) |
| 标注 store | `frontend/src/lib/hooks/__tests__/use-annotations.test.ts` | 至少 9 | store 投影与排序 |
| 标注组件 | `frontend/src/components/__tests__/DiffAnnotator.test.tsx` | 7 | 渲染、添加、扩选、禁用、删除、错误 |
| 标注端到端 | `frontend/e2e/diff-annotation.spec.ts` | 3 | 添加、刷新后列表、回喂 |
| MSW 评论 | `frontend/src/mocks/__tests__/handlers-5d.test.ts` (`:137` 起) | 若干 | DELETE 返回形态 |
| 五域反馈循环端到端 | `frontend/e2e/five-domain-feedback-loop.spec.ts:89` | 1 | 期望 social 评论 ≥ 6 行 |

**静态确认**

- 状态机迁移表与 `can_transition_to` 一致 (`value_object.rs:107-120` 对 `service.rs:298`)。
- 标注行号校验前后端同源 (`annotate.rs:187-197` 与 `frontend/src/lib/api/annotations.ts:131-140`)。
- 领域事件 subject 字符串与 domain-feedback-spec §5 一致 (`crates/domain-feedback/src/event.rs:113-118`)。

**未验证**

- 上述测试在当前基线是否通过: 未运行。
- 五域 e2e 与 MSW 行为冲突 (见第 6 节): 运行时哪个断言生效: ❓。
- 生产鉴权中间件是否覆盖 `/api/v1/comments`: ❓。
- 反馈与评论的端到端路径 (创建、迁移、通知): 无测试覆盖, 因为运行时无入口。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| docs/specs/domain-feedback-spec.md | 实体、6 状态、INV-FB-01~08、端口、事件 subject、错误码 FB-001~007 | §2 列 11 类 Type, 代码 7 类 (`value_object.rs:132-147`); §2 列 13 类 Target, 代码 11 类; §5 写 "任意 → REJECTED", 代码仅 OPEN/ACK/APPLIED 可拒绝 (`value_object.rs:116`) | 当前状态以代码为准; 13 类与任意 → REJECTED 记为目标 |
| docs/specs/domain-comment-spec.md | 实体、INV-C-01~06、端口 (含 update_comment、remove_reaction、get_attachment_url)、错误码 C-001~006 | live 端口为 edit_comment、add_reaction、register_attachment; 无 remove_reaction、get_attachment_url; 错误变体 9 个 (`lib.rs:303-331`); 附件前缀 spec 为 `{tenant_id}/`, live 为 `tenants/{id}/` (`lib.rs:274`) | 代码为准; spec 的 update、删除反应、签名 URL 记为目标 |
| docs/requirements.md §10、§25 | REQ-COLLAB-001; §25.1 Feedback 字段、Target 14 类、Type 11 类; §25.3 状态; §25.4 收件箱 | Type 与 Target 数量与代码不同; 状态与代码一致 | 需求作为目标; 差异列入 FR-35-03 与第 6 节 |
| docs/basic-design.md §4.3 (1058-1190) | Feedback 职责、实体、不变量、REQ-FBK-001/002 索引 | 与 spec 基本一致 | 作为设计依据 |
| docs/api-design.md §3.10 (703-712)、§3.23 (989-1020)、§8.3.3 (1967-1976) | Comment 与 Feedback 端点、状态迁移端点、FB 错误码 | 端点未实现; §8.3.3 标题为 FB- 前缀, 第 1976 行为 FBK- 前缀 | 端点为目标 (⬜); 错误码以 spec 的 FB- 为准 |
| docs/data-design.md §4.9 (1523-1545)、§4.22 (3740-3760) | comment 与 feedback 表结构 | comment 表含 visibility、reactions JSONB、parent 取值含 decision; 代码无 visibility, parent 含 AgentSession | 表结构为目标; 代码未落库 |
| docs/frontend-design.md:363、568 | Feedback 状态 `in_progress / open / wontfix` | 与领域 6 状态不一致 | 以领域 6 状态为准 (与 `ids.ts:1103` 一致) |
| frontend/src/types/ids.ts:526-550、1098-1118 | 页面类型与 FEEDBACK_SM | 状态集合与 FEEDBACK_SM 不一致 (528-529 对 1103) | FEEDBACK_SM 为正确定义, 页面类型待统一 |
| docs/ecosystem-survey/orca-design-survey.md:483-485 | FR-ORCA-035 在 Diff 上写注释回喂 Agent | 无冲突 | 作为标注功能来源 |
| crates/agent-bridge/src/annotate.rs 模块说明 (1-25) | 标注 MVP 范围与 P1 followup (持久化、前端 UI、prompt 接入) | 前端 UI 已存在而后端未接入 | 按代码现状记录 |
| crates/api/src/diff_annotation.rs 模块说明 (1-25) | `/v1/diff-annotations` 路由契约, 标注 "ULYS-165 v2" | 前端 `/api/v2/annotations` 的契约声明编号为 ULYS-211; 本路由未挂载 | 选择 `/api/v2/annotations` 为目标路径: 前端契约文件自称 wire contract 单一真源, 且 ULYS-211 晚于 ULYS-165 |
| frontend/src/lib/api/annotations.ts 模块说明 (1-25) | 类型逐字段镜像 annotate.rs, API_BASE `/api/v2` | 与 `frontend/src/components/diff/DiffAnnotator.tsx:14-15` 的 `/v1` 路径不一致 | 同上, `/v1` 视为过时 |
| frontend/src/components/diff/DiffAnnotator.tsx 模块说明 (1-22) | 旧版受控组件, 引用 `/v1/diff-annotations` | 调用方未核实 | 列为 ❓ |
| docs/basic-design-feedback.md | 未纳入本文 | 本文不引用其内容 | 设计依据以 docs/basic-design.md §4.3 为准 |
| docs/briefs/contextpanel-comment.md | 未纳入本文 | 与 Comment 相关但非本功能主干 | 不吸收 |
| frontend/src/lib/agent-view/annotationApi.ts, annotationHistory.ts | 未纳入本文 | 与 DiffAnnotation 同名前缀, 属 agent-view 视图 | 排除于范围外 |
