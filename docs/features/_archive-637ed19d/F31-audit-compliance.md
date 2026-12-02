# F31 审计与合规

> 状态摘要: 审计领域层 `crates/domain-audit` 以纯内存实现提供记录、查询、AI 元数据与导出 Job 创建，尚无生产调用方、无持久化、无 REST 或 MCP 数据源；前端 `/audit` 页面文件存在但被路由重定向遮蔽，且没有数据写入来源。各业务域自有的审计表（worktree 归档、hook policy、group chat 等）已在写路径落库，但未汇入统一审计模型。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 为 Star 各业务域提供统一的只追加（append-only）审计记录，覆盖普通操作、AI 代理决策的 9 个必答问题元数据、跨租户访问尝试（设计依据: `docs/specs/domain-audit-spec.md` §1、§3）。
- 审计查询与导出只对授权角色开放（INV-AU-07，spec §3、§7），并保证租户隔离。
- 保留策略: 审计记录保留 7 年（INV-AU-05）；AI 内容默认保留 90 天（INV-AU-06）；敏感 Prompt/Code 不进入普通审计，只存哈希与对象引用（INV-AU-04）。
- onboarding 的 LLM key 测试连续失败时写入审计，并可由前端追溯（设计依据: `docs/architecture/2026-08-26-upgrade/adr/0043-audit-onboarding-failed.md` §0、§2）。
- 用户可在 `/audit` 页查看审计事件流（设计入口，见 4.7）。

### 1.2 范围

范围内:

- `crates/domain-audit`：实体、不变量、端口、内存实现与测试。
- 审计在 HTTP、MCP 与前端的暴露面。
- onboarding 失败审计链路（前端 `retry.ts` 到审计端点）。
- 现行各业务域的 owner-local 审计表写入路径。

范围外:

- 各业务域自身的审计字段与事件（各域 F 文档负责）。
- Object Storage 中 Prompt/Response 原文的存储（spec §6 INV-AU-04 只定义引用）。
- KMS 集成与租户策略可配置保留期（spec §12 J-AU-03 为开放问题）。

优先级规则（本文件裁定，spec 未给出优先级）: P0 = INV-AU-01 至 INV-AU-04、INV-AU-07 与写入、查询端口，缺失即整体不成立；P1 = 导出、AI 报告、保留与清理、onboarding 闭环、审计页；P2 = 事件发布、哈希链、扩展字段、清理 worker。

## 2. 用户与场景

| 角色 | 说明 | 主要场景 |
|---|---|---|
| 租户管理员 `tenant_admin` | spec §7 定义的内置角色 | 查询本租户审计事件，按 action 与时间过滤 |
| 合规官 `compliance_officer` | spec §7 可由租户管理员授予 | 导出审计（CSV/Parquet）用于外部审计 |
| 租户审计师 `tenant_auditor` | spec §7 只读审计角色（`lib.rs:207` 定义常量） | 查看 AI 代理会话的 9 个必答问题 |
| 业务域 | 各域写入操作的服务端调用方 | 写操作留痕（worktree 归档、hook policy 变更等） |
| 系统 `system` | 后台与 onboarding 行为 | 记录 onboarding 5 次测试失败 |
| 普通用户 | 前端使用者 | 在审计页查看事件流；onboarding 时看到失败记录 |

主要用户故事:

- S1 管理员查询最近 7 天的审计事件，按 action 过滤，分页浏览。
- S2 合规官发起导出，异步获得 Job 与下载链接。
- S3 审计师查看某 agent session 的 9 个必答问题。
- S4 跨租户访问被拒绝时，该尝试被记录（INV-AU-03）。
- S5 onboarding 中 LLM key 连续 5 次测试失败，失败记录写入审计。

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-31-01 | 审计事件实体: tenant_id、actor、action、resource、before/after、cross_tenant、immutable_hash、occurred_at；只追加 | P0 | 🟡 | 实体 `crates/domain-audit/src/lib.rs:261-288` 含 12 个字段；`FIELD_COUNT = 11` 与实际字段数不符（`lib.rs:292`）；缺 trace_id（spec §2）；仅内存存储（`lib.rs:907-911`） |
| FR-31-02 | 写入端口: 普通记录、跨租户尝试记录、AI 元数据记录 | P0 | 🟡 | trait `AuditRecorder` `lib.rs:799-819`；唯一实现 `InMemoryAuditService` `lib.rs:984-1128`；无生产调用方（见 4.6） |
| FR-31-03 | INV-AU-01 只追加: 领域层不暴露更新与删除；数据库角色 REVOKE UPDATE/DELETE | P0 | 🟡 | 领域端口无 update/delete 方法（`lib.rs:799-819`、`lib.rs:873-900`）；数据库侧 REVOKE 未在迁移中检出，见 FR-31-23 |
| FR-31-04 | INV-AU-02 必答问题: AI 元数据覆盖 9 个问题并完整性校验 | P0 | 🟡 | 字段齐备 `lib.rs:296-340`；校验 `has_complete_9_questions` 仅检查 agent_session_id 与 agent_id 非 nil、时间顺序、两个 64 位哈希（`lib.rs:344-358`）；context_packet_id、change_set_id、approver_user_id 为 `Option`（`lib.rs:305-321`），与 spec §3 INV-AU-02 "必填" 不一致 |
| FR-31-05 | INV-AU-03 跨租户访问 100% 记录（包括被拒绝的读取） | P0 | 🟡 | 跨租户尝试写入并标记 `cross_tenant = true`（`lib.rs:1029-1078`，标记见 `lib.rs:1052`）；读取跨租户被拒绝时不写审计（`lib.rs:1139-1141`、`lib.rs:1172-1174`、`lib.rs:1185-1187`）；自动触发的调用方 ⬜（spec T8） |
| FR-31-06 | INV-AU-04 敏感 Prompt/Code 不进入普通审计，只存哈希与对象引用 | P0 | 🟡 | AI 元数据只存 `prompt_hash`、`response_hash` 与 `full_prompt_ref`、`full_response_ref`（`lib.rs:328-335`）；`check_invariant_04_no_sensitive_plaintext` 仅检查 before/after 中键名为 `prompt` 且长度超过 256 的值（`lib.rs:504-526`），未覆盖 `response`、`code` 的长文本 |
| FR-31-07 | INV-AU-05 审计保留 7 年，按月分区 | P1 | ⬜ | `retention` 字段在 `lib.rs:913` 赋值为 7 年，仅在构造与克隆中复制（`lib.rs:926`、`lib.rs:978`），无读取方；分区 DDL 只在设计文档中（`docs/data-design.md:1744-1749`），未在 `db/migrations` 中检出 |
| FR-31-08 | INV-AU-06 AI 元数据默认保留 90 天，可由请求覆盖 | P1 | 🟡 | `record_ai` 计算 `retention_until`，默认 90 天（`lib.rs:1088-1092`），单元测试断言 90 天（`crates/domain-audit/src/lib.rs:1397`）；过期清理 ⬜（FR-31-21） |
| FR-31-09 | INV-AU-07 查询与导出仅限授权角色 | P0 | 🟡 | 读取要求角色字符串 `audit_reader` 或平台管理员（`lib.rs:951-956`）；导出要求 `audit_exporter` 或平台管理员（`lib.rs:957-962`）；spec §7 的 `tenant_admin`、`compliance_officer`、`tenant_auditor` 常量（`lib.rs:201-208`）未被任何检查引用 |
| FR-31-10 | 审计事件列表与详情: 租户过滤、分页、按 action 与时间范围过滤 | P0 | 🟡 | `list_events` `lib.rs:1132-1159`（limit、offset、action、since、until）；`get_event` `lib.rs:1161-1176`；无 HTTP 路由（见 FR-31-25） |
| FR-31-11 | AI 审计列表与 AI 审计报告（回答 9 个问题） | P1 | 🟡 | `list_ai_audit` 按 agent_session_id 过滤 `lib.rs:1178-1197`；`get_ai_audit_report` 未在 `AuditQueryPort` 中声明（`lib.rs:873-900`，spec §4 第 100-101 行要求） ⬜ |
| FR-31-12 | 导出为异步 Job（CSV、Parquet；Pending、Running、Completed、Failed；下载链接） | P1 | 🟡 | 只创建 Pending Job `lib.rs:1199-1228`；格式枚举 `lib.rs:393-401`；状态枚举 `lib.rs:409-421`；无 worker、无文件生成、无通知；Running、Completed、Failed 无设置点 |
| FR-31-13 | 错误码与 HTTP 映射（SEC-001、SEC-007、AU-001 至 AU-004） | P1 | 🟡 | `AuditError` 五个变体 `lib.rs:216-232`，码字符串为 `AUDIT_*`（`lib.rs:236-244`）；无 HTTP 映射；AU-003（非法过滤）与 AU-004（重复 Job）无产生点；`Conflict` 变体在非测试代码中未被构造 |
| FR-31-14 | 领域事件发布: `star.events.audit.*.v1` 主题，经 NATS 分发 | P2 | 🟡 | 事件经进程内 `mpsc::unbounded_channel` 发送（`lib.rs:911`、`lib.rs:1021`、`lib.rs:1070`）；主题字符串 `lib.rs:653-658`；NATS 发布与订阅 ⬜（spec §5） |
| FR-31-15 | onboarding 5 次测试失败后写入审计（action `onboarding.test_key.failed`，actor 为 system） | P1 | 🟡 | 第 5 次失败触发写入 `frontend/src/lib/onboarding/retry.ts:186-188`；前端写入函数 `retry.ts:199-226`；领域命令 `RecordOnboardingFailedCommand` 与转换 `crates/domain-audit/src/lib.rs:821-870`；后端持久化 ⬜（见 FR-31-24）；失败时回落 localStorage `retry.ts:228-254` |
| FR-31-16 | 审计页展示事件流，支持分类过滤与 AI 过滤，显示哈希链列 | P1 | 🟡 | 页面 `frontend/src/app/audit/page.tsx:10-106`；路由被重定向遮蔽（`frontend/next.config.js:39-45`；`frontend/src/lib/redirects.shim.cjs:56`）；数据源为空（`frontend/src/lib/store.ts:436`），详见 4.7.1 |
| FR-31-17 | 每条记录带不可篡改摘要 `immutable_hash`（64 位十六进制） | P1 | 🟡 | `compute_immutable_hash` `lib.rs:546-587` 使用标准库 `DefaultHasher` 并填充为 64 位；`lib.rs:544-545` 注释自述 "演示用"，生产应使用 SHA-256；校验 `check_invariant_03_immutable_hash` 只检查长度与十六进制字符（`lib.rs:468-486`） |
| FR-31-18 | 哈希链（prev_hash 串接，检测删除与篡改） | P2 | ⬜ | 领域实体无 prev_hash 字段（`lib.rs:261-288`）；前端类型声明了 `prev_hash` 与 `hash`（`frontend/src/types/ids.ts:978-979`），但无数据源 |
| FR-31-19 | 业务域写操作的 owner-local 审计留痕（各域自有表） | P1 | ✅ | worktree 归档确认写入 `multica.worktree_management_audit`（`crates/star-api-rest/src/group_api/worktrees.rs:709-716`，处理函数 `confirm_management_plan` 在 `worktrees.rs:596`，路由在 `worktrees.rs:228`；DDL `db/migrations/2026-09-29-worktree-group-phase-2d.sql:65`）；hook policy 写入 `insert_audit`（`crates/star-api-rest/src/group_api/hook_policies.rs:2188-2202`，调用点 `hook_policies.rs:1162`、`:1511`、`:1583`、`:1753`；DDL `db/migrations/2026-09-30-multica-hook-policy.sql:121`）；group chat 写入 `group_chat_audit_event`（`crates/star-api-rest/src/group_api/scoped_chat_store.rs:319`、`:405`）。以上均未汇入 `domain-audit` |
| FR-31-20 | 请求级审计中间件（每个请求写入 T 类表 `api_key_audit_log`） | P1 | 🟡 | 中间件 `audit_layer_stub` 已挂到路由（`crates/star-api-rest/src/lib.rs:142-144`）与测试路由（`lib.rs:374-376`），实现为直通（`crates/star-api-rest/src/middleware/audit.rs:18-26`）；`api_key_audit_log` 无 DDL（仅注释引用，`middleware/audit.rs:8`、`lib.rs:57`） |
| FR-31-21 | AI 内容保留期到期物理删除（Full Prompt 90 天，Sensitive Code 0 天），并写入 `ai_retention_purged` 审计 | P2 | ⬜ | `AiRetentionPurged` 变体存在（`lib.rs:143-144`）但无产生方；无清理 worker（spec 任务 T7、验收 `docs/specs/domain-audit-spec.md:225-229`） |
| FR-31-22 | 审计字段 trace_id、request_id、client_ip、user_agent | P2 | ⬜ | `RecordOnboardingFailedCommand` 含 `client_ip`、`request_id`（`lib.rs:842-844`），但 `into_record_command` 不转写（`lib.rs:849-869`）；`AuditEvent` 与 `RecordAuditCommand` 无这些字段（`lib.rs:261-288`、`lib.rs:667-686`） |
| FR-31-23 | 持久化: 审计表、月分区、RLS、REVOKE、索引 | P0 | ⬜ | 设计见 `docs/data-design.md:1709-1760` 与 `docs/data-design/ipa-detail/tables/audit_audit_event.md:28-80`；迁移目录中无 CREATE 审计表语句（见 4.2）；仅有权限授予 `db/migrations/2026-09-10-platform-admin-role.sql:47` |
| FR-31-24 | onboarding 失败审计端点 `POST /api/audit/onboarding-failed`（201，返回 `audit_event_id`） | P1 | ⬜ | 服务端路由未检出；前端 Mock 返回 201（`frontend/src/mocks/handlers/audit.ts:32-54`），仅当 `NEXT_PUBLIC_API_MOCKING=enabled` 时启动（`frontend/src/instrumentation.ts:10-11`）；`frontend/next.config.js:48-57` 只重写 `/api/v1/*` |
| FR-31-25 | 审计 REST 接口 `/v1/audit-events`（列表、详情、导出，spec §8 与验收 `docs/specs/domain-audit-spec.md:219-223`） | P1 | ⬜ | `crates/star-api-rest/src/lib.rs` 的路由注册（`lib.rs:136-137` 与 `lib.rs:226-227` 起）中未检出审计路径；全仓 grep 无审计路由 |

## 4. 设计

### 4.1 概念模型

- **AuditEvent**（聚合根，只追加）: 一次可审计动作的记录。`Actor` 为 `User`、`Agent`、`System` 三态枚举（`crates/domain-audit/src/lib.rs:183-197`）。`AuditAction` 为 13 个值的枚举（`lib.rs:124-151`），序列化为 SCREAMING_SNAKE_CASE。
- **AIAuditMetadata**（与 AuditEvent 并列的独立实体）: 记录 agent session 的 9 个必答问题字段（`lib.rs:296-340`）。它与 AuditEvent 之间没有外键或 id 关联，只通过 `agent_session_id` 与 `tenant_id` 分组查询（`lib.rs:1192-1194`）。spec §2 将其嵌入 AuditEvent，代码未采用此形态（见第 8 节）。
- **AuditExportJob**（异步导出任务）: 记录导出请求、格式、时间范围与申请人（`lib.rs:367-391`）。
- **租户边界**: `TenantId` 为强类型 ID（`lib.rs:105`），所有查询入口比较 viewer 的 tenant_id 与查询的 tenant_id（见 4.5）。

### 4.2 数据模型

**领域层（现行）**

| 实体 | 字段（代码位置） |
|---|---|
| AuditEvent | id, tenant_id, actor, action, resource_type, resource_id, context_refs, before_state, after_state, cross_tenant, immutable_hash, occurred_at（`lib.rs:261-288`，12 字段） |
| AIAuditMetadata | id, tenant_id, agent_session_id, context_packet_id, change_set_id, agent_id, worktree_id, started_at, ended_at, validation_result_ids, feedback_consumed_ids, approver_user_id, data_categories_sent, provider_boundary_ref, risk_signals, full_prompt_ref, full_response_ref, prompt_hash, response_hash, retention_until, created_at（`lib.rs:296-340`，21 字段） |
| AuditExportJob | id, tenant_id, format, range_start, range_end, filter_action, requested_by, status, download_url, created_at, completed_at（`lib.rs:367-391`，11 字段） |
| 查询参数 | AuditListQuery（tenant_id、limit 默认 100、offset、action、since、until，`lib.rs:700-727`） |

**持久化层（现行）**

- 迁移目录中没有 `CREATE TABLE` 语句创建 `audit.audit_event` 或 `audit_audit_event`。以下语句在 `db/migrations` 中只引用该表:
  - `db/migrations/2026-09-08-ops-cluster.sql:112` 写入列 `(event_type, resource_id, tenant_id, payload, occurred_at)`。
  - `db/migrations/2026-09-10-p3d6-13-tables.sql:76-87` 写入列 `(id, tenant_id, source_kind, source_id, action, row_data, actor_id, created_at)`。
  - 两种列形态互不相同，也与设计的 16 列不同。
- 测试中由 `crates/star-ops/tests/it_db_integration.rs:268-275` 创建的 `audit_audit_event` 使用 `ops` 形态（`event_type`、`payload`），仅用于集成测试。
- 设计层（未落地）: `docs/data-design.md:1709-1741` 定义 `audit.audit_event` 16 列，按 `occurred_at` 月分区，索引见 `:1754-1760`；`docs/data-design/ipa-detail/tables/audit_audit_event.md` 第 2 节列出同样 16 列并标注 `ck_audit_action_v0_2`（第 58 行，应用层约束）。

**现行 owner-local 审计表（各域自有，已有 DDL）**

| 表 | DDL 位置 |
|---|---|
| `multica.worktree_management_audit` | `db/migrations/2026-09-29-worktree-group-phase-2d.sql:65` |
| `multica.hook_policy_audit_event` | `db/migrations/2026-09-30-multica-hook-policy.sql:121` |
| `multica.group_chat_audit_event` | `db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql:161` |
| `plugin.group_app_audit_event` | `db/migrations/2026-09-29-worktree-group-phase-6-plugin-registry.sql:140` |
| `multica.agent_execution_profile_audit_event` | `db/migrations/2026-10-01-multica-agent-execution-profile.sql:86` |
| `multica.agent_execution_catalog_audit_event` | `db/migrations/2026-10-01-multica-agent-execution-catalog.sql:182` |
| `multica.project_execution_resource_quota_audit_event` | `db/migrations/2026-10-01-multica-run-resource-reservations.sql:131` |
| `credential_audit_event` | `crates/star-credential/src/db.rs:129-141` |

**前端层**

- `AuditEvent`（`frontend/src/types/ids.ts:963-981`）字段: id、tenant_id、actor_id、category（9 个值，`ids.ts:959-961`）、action（字符串）、target_kind、target_id、payload、ai_metadata（agent_session_id、prompt_hash、decision_id、confidence）、prev_hash、hash、created_at。它与领域层的字段集合不同（领域层没有 category、prev_hash，action 为枚举）。
- onboarding 本地记录（`frontend/src/lib/onboarding/retry.ts:240-245`）字段: id、action、detected_key_id、provider、label、attempts、status_code、error_message、tenant_id、timestamp。

### 4.3 接口（routes、APIs、ports）

| 接口 | 形态与位置 | 状态 | 说明 |
|---|---|---|---|
| `AuditRecorder::record` | Rust port `crates/domain-audit/src/lib.rs:799-806` | 🟡 | 仅内存实现；无调用方 |
| `AuditRecorder::record_cross_tenant_attempt` | `lib.rs:808-812` | 🟡 | 仅内存实现；无自动触发 |
| `AuditRecorder::record_ai` | `lib.rs:814-818` | 🟡 | 内存实现；测试 stub 返回 Internal 错误（`lib.rs:1293-1301`） |
| `AuditQueryPort::list_events`、`get_event`、`list_ai_audit`、`export` | `lib.rs:873-900` | 🟡 | 仅内存实现 |
| `AuditQueryPort::get_ai_audit_report` | spec §4 第 100-101 行 | ⬜ | 未声明于 `lib.rs:873-900` |
| `/v1/audit-events`（list、get、export） | spec §8、§10 | ⬜ | `star-api-rest` 路由表未检出审计路径（`crates/star-api-rest/src/lib.rs:136-137`、`:226-227`） |
| `POST /api/audit/onboarding-failed` | 前端调用 `frontend/src/lib/onboarding/retry.ts:212`；Mock `frontend/src/mocks/handlers/audit.ts:32` | ⬜ | 服务端未实现；`frontend/next.config.js:48-57` 仅代理 `/api/v1/*` |
| star-mcp `audit://{id}` 资源 | `crates/star-mcp/src/handlers/audit.rs:21-38` | 🟡 | 固定返回 mock 数据（`handlers/audit.rs:29-38`，TODO 指向 domain-audit） |
| MCP 查询 `GET /api/mcp/audit-event` | 前端 e2e 夹具 `frontend/e2e/mcp-16-tool-coverage.spec.ts:43` | ⬜ | 服务端路由未检出 |
| 凭证审计 `POST /api/v2/credentials/:id/audit` | `crates/star-credential/src/api.rs:69`；处理函数 `api.rs:331-345`（注释写 GET） | ❓ | 路由注册为 POST；`star_credential` 在 `crates/star-api-rest` 的 `lib.rs` 与 `Cargo.toml` 中未检出引用，挂载位置未确认。前端调用 `frontend/src/lib/api/credentials.ts:104-105` |
| 环境变量契约 `AUDIT_*` | `.env.example:64-84`（6 个变量） | 🟡 | 已声明，无代码读取（在 `crates/` 与 `frontend/src` 中无引用） |

### 4.4 状态机与关键流程

**导出 Job 状态**（`ExportStatus`，`lib.rs:412-421`）: 现行仅 `Pending` 被设置（`lib.rs:1218`）。Pending 到 Running、Running 到 Completed 或 Failed 的转换 ⬜，无 worker。

**普通记录流程**（`InMemoryAuditService::record`，`lib.rs:985-1027`）:
1. 生成 `AuditEventId`，取得 `immutable_hash`（命令提供或由 `compute_immutable_hash` 计算）。
2. 依次执行不变量 `ALL_INVARIANT_CHECKS`（`lib.rs:529-534`）。
3. 写入 HashMap，发送 `AuditRecorded` 到进程内通道（`lib.rs:1021`）。

**跨租户尝试流程**（`record_cross_tenant_attempt`，`lib.rs:1029-1078`）:
1. tenant 取自 viewer（`lib.rs:1038`），actor 为 `User`（`lib.rs:1039-1041`）。
2. 设置 `cross_tenant = true` 与 `action = CrossTenantAttempt`（`lib.rs:1046-1052`）。
3. 发送 `CrossTenantAttempted` 事件（`lib.rs:1070-1076`）。
4. 跨租户读取被拒绝时，该流程不被调用（见 FR-31-05）。

**AI 元数据流程**（`record_ai`，`lib.rs:1080-1128`）: 计算 `retention_until`（默认 90 天，`lib.rs:1088-1092`）后执行 `has_complete_9_questions`（`lib.rs:1117-1121`）。

**查询流程**（`list_events`，`lib.rs:1132-1159`）: 角色检查（`lib.rs:1137`）→ viewer tenant 与查询 tenant 比较（`lib.rs:1139-1141`）→ 过滤 → 按 occurred_at 降序 → offset、limit 分页。

**onboarding 失败流程**:
1. 每次测试失败后，`attempt === MAX_RETRY_ATTEMPTS - 1` 时触发写入（`frontend/src/lib/onboarding/retry.ts:186-189`）。
2. `writeAuditLog` 组装 payload（`retry.ts:201-209`，不含密钥值）并 `fetch` 到 `/api/audit/onboarding-failed`（`retry.ts:212-216`）。
3. 请求失败、非 2xx 或网络异常时回落 localStorage（`retry.ts:221-225`）。
4. `getTenantId` 返回固定字符串（`retry.ts:260-264`）。

### 4.5 权限与安全

- **角色**: 读取需要 `audit_reader` 或平台管理员（`lib.rs:951-956`）；导出需要 `audit_exporter` 或平台管理员（`lib.rs:957-962`）。`roles` 模块定义的 `tenant_admin`、`compliance_officer`、`tenant_auditor`（`lib.rs:201-208`）不参与检查。测试通过同时添加 `TENANT_ADMIN`、`audit_reader`、`audit_exporter` 三个角色满足检查（`lib.rs:1314-1319`）。
- **租户隔离**: `list_events`（`lib.rs:1139-1141`）、`get_event`（`lib.rs:1172-1174`）、`list_ai_audit`（`lib.rs:1185-1187`）、`export`（`lib.rs:1205-1207`）在角色检查之后比较 tenant。拒绝时不记录审计（FR-31-05）。
- **写入鉴权**: `record` 忽略 `_actor_ctx`（`lib.rs:988`），写入无权限检查。
- **敏感内容**: AI 元数据只存哈希与对象引用（`lib.rs:328-335`）。onboarding 的 payload 只含 detected_key_id、provider、label、attempts、status_code、error_message、tenant_id（`retry.ts:201-209`）。`error_message` 进入 localStorage 时未做脱敏（`retry.ts:243`）。
- **防篡改**: `immutable_hash` 为非密码学摘要（FR-31-17），无哈希链（FR-31-18），数据库 REVOKE 未落地（FR-31-23）。
- **页面门控**: `frontend/src/app/audit/page.tsx` 无角色检查（全文无 role 判断）。
- **租户来源**: `getTenantId` 返回硬编码字符串（`retry.ts:263`），未取自 ActorContext。

### 4.6 依赖关系

- **上游依赖**: `crates/domain-audit` 依赖 `star-context`（`crates/domain-audit/Cargo.toml`），并作为 workspace 成员注册（`Cargo.toml:7`）。
- **下游调用方**: 全仓的 Cargo.toml 中没有其他 crate 依赖 `domain-audit`。源码中的引用仅为注释或 TODO:
  - `crates/star-mcp/src/handlers/audit.rs:7`（"TODO 接入 crates/domain-audit"）。
  - `crates/domain-feedback/src/invariants.rs:23`（注释）。
  - `crates/domain-report/src/domain/c21_heatmap.rs:11`（注释，V2 计划）。
  - `crates/domain-cli/src/api_monitor.rs:7`、`:10`（注释，计划接入）。
- **api crate 占位**: `crates/api/src/agent/audit.rs:5-7` 与 `crates/api/src/canvas_collab/audit.rs:6`、`:78` 声明为占位日志，未写入数据库。
- **前端消费方**: `frontend/src/app/audit/page.tsx:12`、`frontend/src/app/development/page.tsx:19`、`:24`、`frontend/src/components/settings/IdentityPanels.tsx:60-68` 读取同一 store 的 `auditEvents`，该数组在代码中无写入路径（见 4.7.1）。
- **UI 声称的依赖**: `frontend/src/app/(app)/settings/api-keys/page.tsx:257` 文案称 "所有 API Key 访问走 audit log (domain-audit)"，代码中无对应接线。

### 4.7 页面设计

本功能有一个页面路由 `/audit`，见下节。

### 4.7.1 /audit

**文件**: `frontend/src/app/audit/page.tsx`（106 行，`"use client"`，默认导出 `AuditPage`，`page.tsx:10`）。

**路由可达性**: `/audit` 在 Next.js 配置中被 307 重定向到 `/inbox?type=audit`（`frontend/next.config.js:39-45` 通过 `frontend/src/lib/redirects.shim.cjs:56` 加载；规范列表 `frontend/src/lib/redirects.ts:111`）。`frontend/src/app/(app)/inbox/page.tsx` 中未检出 `searchParams` 或 `useSearchParams`，也未检出 `audit` 字符串，因此重定向目标不过滤审计事件。导航注册项 `frontend/src/lib/nav/registry.ts:490-499` 指向 `/audit`。

**布局**（页面不属于 `(app)` 路由组）:

| 区域 | 状态 | 证据 |
|---|---|---|
| 顶栏（桌面） | 无 | `(app)/layout.tsx:49` 的 `AppShell` 仅包裹 `(app)` 下的页面；`app/audit/page.tsx` 未引用 `AppShell`。`frontend/src/app/layout.tsx:89-91` 注释说明桌面顶栏由各页面内部 AppShell 提供 |
| 顶栏（移动端） | 有 | `frontend/src/app/layout.tsx:92`（MobileHeader） |
| 侧栏 | 有 | `frontend/src/app/layout.tsx:77-79`（Sidebar，Suspense 包裹） |
| 主区 | 有 | `frontend/src/app/layout.tsx:93`（children，即 AuditPage） |
| 右侧栏 | 无 | 根布局与页面均未提供 |
| 底栏（移动端） | 有 | `frontend/src/app/layout.tsx:99`（MobileBottomNav） |
| 全局 | 有 | `frontend/src/app/layout.tsx:107`（OnboardingGuard）、`:101-105` PWA 组件 |

**组件树**:

- `RootLayout` `frontend/src/app/layout.tsx:63`
  - `Sidebar` `frontend/src/app/layout.tsx:78`
  - `MobileHeader` `frontend/src/app/layout.tsx:92`
  - `AuditPage` `frontend/src/app/audit/page.tsx:10`
    - `PageHeader`（title、subtitle、icon、track、count）`page.tsx:27-33`，subtitle 为内联字符串 `page.tsx:29`
    - `Stat` ×4 `page.tsx:35-40`
    - 筛选栏: `select`（分类）`page.tsx:44-47`，`input[type=checkbox]`（AI only）`page.tsx:48-51`，计数文本 `page.tsx:52`
    - 表格 `page.tsx:55-103`，表头 `page.tsx:58-67`，行 `page.tsx:70-100`，`StatusPill` `page.tsx:73`
    - 每行时间 `new Date(e.created_at).toLocaleString()` `page.tsx:98`

**状态矩阵**:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中存在 `auditEvents` 条目 | 表格逐行展示 | 🟡 条目只能来自已持久化的 store 数据（`frontend/src/lib/store.ts:1754` 仅过滤回填）；代码中无写入路径（`store.ts:179` 类型、`store.ts:436` 初始为空数组） |
| 加载 | 请求数据 | 加载指示 | ⬜ 无加载状态（数据为同步读取） |
| 空 | 无事件 | 表格无行，无空态文案 | 🟡 页面在 `store.ts:436` 的初始状态下即为空表，无说明文字（`page.tsx:69-101` 无条件分支） |
| 错误 | 读取失败 | 错误提示 | ⬜ 无错误分支 |
| 未授权 | 当前用户无审计角色 | 拒绝或隐藏 | ⬜ 页面无门控，任何可访问的用户都能看到页面 |
| 未接入 | 数据源未接入 | 明确标注未接入 | ⬜ 未标注；第 39 行把 "Hash chain" 固定显示为 valid 字样（`page.tsx:39`），第 83 行对 seed 哈希 `0x7710` 做特判（`page.tsx:83`），呈现了未经校验的状态 |
| 禁用 | 不适用 | - | 不适用 |

**交互**:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换分类筛选 | 有条目 | 按 category 过滤 | 仅本地 store | 🟡 可用，但条目为空时无内容 |
| 勾选 AI only | 有条目 | 仅显示 `ai_metadata` 存在的条目（`page.tsx:18`） | 仅本地 store | 🟡 过滤只判断字段是否存在，不展示 9 个必答问题 |
| 查看事件详情 | 有条目 | 展开详情 | 无 | ⬜ 无详情交互 |
| 分页 | 条目多 | 翻页 | 无（应为 AuditQueryPort.list_events 的 limit/offset） | ⬜ 无分页 |
| 导出 | 有权限 | 创建导出 Job | 无（应为 export 端点） | ⬜ 无导出入口 |
| 查看 AI 审计报告 | 有 agent session | 显示 9 问答案 | 无（应为 get_ai_audit_report） | ⬜ 无入口 |

**数据**: 来源为 `useStore((s) => s.auditEvents)`（`page.tsx:12`），初始值 `[]`（`store.ts:436`）。`store.ts:36` 与 `store.ts:394` 的注释说明 store 不再以 seed 兜底，"未接入、空数据一律以空数组呈现"。页面读取的字段: id、category、action、actor_id、target_kind、target_id、prev_hash、hash、ai_metadata.agent_session_id、ai_metadata.confidence、created_at（`page.tsx:72-98`）。REST 与 MSW 均未提供审计列表接口（`frontend/src/mocks/handlers/audit.ts` 只有 POST）。`frontend/src/lib/seed.ts:496` 的 `auditEvents` 数组由代码导出，但不被 store 初始化引用。

**与文档设计的差距**:

- FR-31-16: 页面不可达（重定向遮蔽），且重定向目标不处理审计过滤。
- FR-31-16: 数据源为空，无 REST 或 MSW 列表接口（FR-31-10、FR-31-25）。
- FR-31-17、FR-31-18: 页面显示的哈希链与 "valid" 状态无校验来源（`page.tsx:39`、`page.tsx:79-85`）。
- FR-31-11: AI 过滤只判断字段存在，无 9 个必答问题视图（spec §4 `get_ai_audit_report`）。
- FR-31-12、FR-31-09: 无导出入口，无角色门控。
- FR-31-16 与 INV-AU-01 至 INV-AU-07: 页面副标题（`page.tsx:29`）声称 "INV-AU-01~07 保证不可篡改"，但这些保证在代码中不成立（见 FR-31-03、FR-31-18、FR-31-23）。
- 布局: 桌面端无顶栏，与 `(app)` 页面的 AppShell 布局不一致（`frontend/src/app/layout.tsx:89-91`）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| domain-audit 实体与不变量 | `crates/domain-audit/src/lib.rs` | 🟡 | 实体 `lib.rs:261-391`；不变量 `lib.rs:428-542`；仅内存，无调用方 |
| domain-audit 端口与内存实现 | `crates/domain-audit/src/lib.rs` | 🟡 | 端口 `lib.rs:799-900`；实现 `lib.rs:906-1229` |
| domain-audit 测试 | `crates/domain-audit/src/lib.rs:1309-1651`；`crates/domain-audit/tests/audit_integration.rs` | 🟡 | 单元 12 个、集成 33 个测试（见第 7 节） |
| domain-audit workspace 成员 | `Cargo.toml:7`；`crates/domain-audit/Cargo.toml` | 🟡 | 编译于 workspace 中；无其他 crate 依赖 |
| star-api-rest 审计中间件 | `crates/star-api-rest/src/middleware/audit.rs:18-26`；挂载 `crates/star-api-rest/src/lib.rs:142-144` | 🟡 | 直通实现，不写库 |
| star-api-rest 审计 REST 路由 | `crates/star-api-rest/src/lib.rs` | ⬜ | 路由表中无审计路径 |
| star-mcp 审计资源 | `crates/star-mcp/src/handlers/audit.rs:21-38` | 🟡 | 固定 mock 返回 |
| api crate 审计占位 | `crates/api/src/agent/audit.rs:5-7`；`crates/api/src/canvas_collab/audit.rs:6`、`:78` | 🟡 | 占位日志，不落库 |
| worktree 归档审计写入 | `crates/star-api-rest/src/group_api/worktrees.rs:596`、`:709-716`、`:228` | ✅ | 写入 `multica.worktree_management_audit` |
| hook policy 审计写入与读取 | `crates/star-api-rest/src/group_api/hook_policies.rs:1162`、`:1511`、`:1583`、`:1753`、`:2066-2076`、`:2188-2202`；`crates/star-api-rest/src/group_api.rs:827` | ✅ | 写入与读取；UI 展示 `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx:633-637` |
| group chat 审计写入 | `crates/star-api-rest/src/group_api/scoped_chat_store.rs:319`、`:405` | ✅ | 写入 `multica.group_chat_audit_event` |
| 凭证审计 | `crates/star-credential/src/db.rs:129-141`、`:269`；`crates/star-credential/src/api.rs:69`、`:331-345`；前端 `frontend/src/lib/api/credentials.ts:104-105`、`frontend/src/app/(app)/settings/credentials/page.tsx:272-279` | ❓ | 表与写入存在；路由方法与挂载待核对（见 4.3） |
| onboarding 失败审计（前端） | `frontend/src/lib/onboarding/retry.ts:186-273` | 🟡 | 客户端请求与 localStorage 回落；服务端 ⬜ |
| onboarding 审计 Mock | `frontend/src/mocks/handlers/audit.ts:31-56`；注册 `frontend/src/mocks/handlers/index.ts:26`、`:47`、`:70` | 🟡 | 仅开发环境 Mock |
| 审计页面 | `frontend/src/app/audit/page.tsx:10-106` | 🟡 | 文件存在，路由被重定向，数据为空 |
| 前端审计类型与 seed | `frontend/src/types/ids.ts:959-981`；`frontend/src/lib/seed.ts:496` | 🟡 | 类型存在；seed 不被 store 加载 |
| 审计数据库表与迁移 | `db/migrations/`（全目录） | ⬜ | 无 CREATE 语句；仅 INSERT、TRIGGER 与 GRANT 引用（`db/migrations/2026-09-08-ops-cluster.sql:112`、`db/migrations/2026-09-10-p3d6-13-tables.sql:76-87`、`db/migrations/2026-09-10-platform-admin-role.sql:47`） |
| AUDIT_* 环境变量契约 | `.env.example:64-84` | 🟡 | 已声明，代码未读取 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| domain-audit 无生产调用方，各业务域未经统一端口写审计（FR-31-02） | 统一审计不产生持久记录，域内 owner-local 审计互不关联 | 在 application 或 api 层注入 `AuditRecorder`，由业务写路径调用；决定 owner-local 表与统一表的关系 |
| 无数据库持久化（FR-31-23）；迁移未创建审计表 | 只追加、保留期、分区、RLS 均不成立（FR-31-03、FR-31-07） | 建立审计表迁移，列集采用 T30 v0.2 的 16 列，加 REVOKE、月分区、RLS 与索引 |
| 三种表形态并存（迁移 `ops`、`p3d6` 与设计 16 列）且表名不一致（`audit.audit_event` 与 `audit_audit_event`） | 迁移间互写会失败；审计查询无统一来源 | 裁决物理表名与列集；修正 `ops-cluster.sql:112` 与 `p3d6-13-tables.sql:76-87` 的写入列 |
| 查询无 HTTP 或 MCP 数据源（FR-31-10、FR-31-25） | 审计页与 MCP 资源无真实数据 | 增加 `/api/v1/audit-events` 路由，调用 `AuditQueryPort` 的实现 |
| 角色模型不一致（`audit_reader`、`audit_exporter` 与 spec 的 `tenant_admin`、`compliance_officer`）（FR-31-09） | 按 spec 配置的管理员角色无法读取或导出 | 按 spec §7 映射角色，或在 spec 中改为代码角色名，二者择一并记录 |
| 读取拒绝不写审计（FR-31-05） | 跨租户探测不留痕，INV-AU-03 不成立 | 在 `list_events`、`get_event`、`list_ai_audit`、`export` 的拒绝分支调用 `record_cross_tenant_attempt` |
| 哈希非密码学，无哈希链（FR-31-17、FR-31-18） | "不可篡改" 承诺不成立 | 用 SHA-256 计算；加入 prev_hash 链与校验接口 |
| 导出仅创建 Pending Job（FR-31-12） | 导出能力不可用 | 实现 job runner、文件存储与 `star.events.audit.export.completed.v1` 通知 |
| `get_ai_audit_report` 缺失（FR-31-11） | AI 审计的 9 问答案无法输出 | 在 `AuditQueryPort` 增加方法并聚合 AIAuditMetadata 与关联实体 |
| 无保留清理 worker，`AiRetentionPurged` 未产生（FR-31-21） | 90 天承诺未执行 | 实现 retention worker，物理删除后写入 `ai_retention_purged` |
| onboarding 端点不存在，前端默认回落 localStorage（FR-31-15、FR-31-24）；`getTenantId` 为硬编码字符串（`retry.ts:263`） | 失败记录不入库；租户取值不正确 | 实现 `POST /api/v1/audit/onboarding-failed`；租户从 ActorContext 获取 |
| 审计页被重定向遮蔽，数据为空，显示固定 valid（FR-31-16、FR-31-17） | 用户看到的审计状态与真实状态不符 | 删除固定状态文本；接入真实数据；裁决 `/audit` 页与 `/inbox?type=audit` 的去留 |
| 事件通道为进程内，未接 NATS（FR-31-14） | 业务域无法订阅审计事件 | 通过 outbox 发布到 NATS，主题按 spec §5 命名并裁决 |
| action 命名不一致（枚举 `ONBOARDING_TEST_KEY_FAILED`、字符串 `onboarding.test_key.failed`、前端 category）（第 8 节） | 查询与前端过滤失配 | 统一 action 词表，ADR-0043 与代码同步 |
| 字段缺口与计数不符（`FIELD_COUNT = 11`，实际 12；trace_id、request_id、client_ip 缺失）（FR-31-01、FR-31-22） | 无法关联请求链路；常量误导 | 补字段并修正常量，或删除常量 |
| `AuditLayer` 为直通（FR-31-20） | 请求级审计不存在 | 实现写 `api_key_audit_log` 的中间件并落 DDL |
| 凭证审计路由方法与注释不一致，挂载未确认（4.3） | 前端调用可能失败或无路由 | 核对挂载与方法，统一为 GET 或 POST |
| UI 文案声称 domain-audit 已接入（`frontend/src/app/(app)/settings/api-keys/page.tsx:257`） | 用户对安全能力产生误解 | 接入前修正文案 |
| 环境变量 `AUDIT_*` 无代码读取（FR-31-24） | 配置项不生效 | 在对应实现中读取；未实现前从契约中标注为未生效 |

## 7. 验收与测试

**现有测试及位置**

| 测试 | 位置 | 数量 | 覆盖内容 |
|---|---|---|---|
| domain-audit 单元测试 | `crates/domain-audit/src/lib.rs:1331-1651` | 12 | 字段计数（`:1332`）、普通记录（`:1337`）、AI 记录 9 问与 90 天保留（`:1359`、`:1397`）、跨租户标记（`:1401`）、只追加计数与哈希长度（`:1424`）、导出权限（`:1452`）、列表权限（`:1479`）、INV-AU-03 哈希校验（`:1517`）、跨租户标记一致性（`:1541`）、onboarding 失败记录（`:1568`、`:1602`、`:1627`） |
| domain-audit 集成测试 | `crates/domain-audit/tests/audit_integration.rs` | 33 | 类型往返与序列化、不变量各分支、哈希确定性、记录与查询、跨租户拒绝（`:675-693`，断言错误码，不断言审计写入）、导出 Job Pending、onboarding 命令形态（`:827`） |
| API 中间件直通测试 | `crates/star-api-rest/src/middleware/audit.rs:38-60` | 1 | 中间件返回 200（pass-through） |
| star-mcp 审计资源测试 | `crates/star-mcp/src/handlers/audit.rs:45-54` | 1 | mock 返回 id 回显 |
| onboarding 前端测试 | `frontend/src/lib/onboarding/onboarding.test.ts:96-118` | 1 | 5 次失败后 `audit_event_id` 已定义（MSW） |

**已核对的断言**: domain-audit 单元测试的断言行（AI 元数据 90 天保留、跨租户标记、导出 Job 为 Pending、onboarding 命令的 after_state 字段），以及集成测试 `crates/domain-audit/tests/audit_integration.rs:560-585`（跨租户事件发布与标记）、`:675-693`（跨租户读取拒绝的错误码）的断言，与上文描述一致。

**未验证**:

- 测试未在此基线上执行；本文件的依据为源码与配置的静态读取。
- 无数据库集成测试；`it_db_integration.rs` 仅为其他模块创建测试表。
- 无 `/audit` 页面的渲染或 e2e 测试；`frontend/e2e/redirects.spec.ts` 中未检出 `/audit` 断言。
- 无角色映射（`tenant_admin` 读取）测试。
- 无 INV-AU-01 数据库层测试。
- 无 NATS 发布测试与导出文件测试。
- 无跨租户读取拒绝后审计写入的测试。
- 无 `immutable_hash` 的 SHA-256 测试。

## 8. 来源与裁决

| 源 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-audit-spec.md`（seed，314 行，已读） | 职责边界、实体字段（§2）、INV-AU-01 至 INV-AU-07（§3）、端口（§4）、事件主题（§5）、RLS 与索引（§6）、角色（§7）、错误码（§8）、任务 T1–T11（§9）、AC（§10）、与其他域的接触面（§15） | 端口方法与参数不同（`record_ai` 与 `AIAuditEventInput` vs `RecordAIAuditCommand`）；查询端口少 `get_ai_audit_report`；角色名不同（§7 vs `lib.rs:951-962`）；错误码为 `SEC-*`、`AU-*`，代码为 `AUDIT_*`；跨租户主题 `star.audit.cross_tenant_attempt.v1`（§5 第 113 行）vs 代码 `star.events.audit.cross_tenant_attempt.v1`（`lib.rs:656`）；§2 将 ai_metadata 嵌入 AuditEvent，代码为独立实体；`crates/domain-audit/src/lib.rs:3` 引用 "§17"，spec 实际仅到 §15 | 逻辑模型与 INV 编号采用 spec；状态以代码为准；差异列入第 6 节。事件主题与错误码暂保留 spec 值，待 FR-31-13、FR-31-14 闭合时裁决 |
| `docs/architecture/2026-08-26-upgrade/adr/0043-audit-onboarding-failed.md`（seed，188 行，已读） | 复用既有审计表、新增 1 个 action、1 个端点、前端桥接、6 个环境变量、6 步增量计划（§2、§4） | 表名 `audit.audit_event`（第 22 行、第 45 行）与 `audit_audit_event`（第 10 行，以及 onboarding.md §6.3 第 385 行）并存；action 为 `onboarding.test_key.failed`（§2.2 第 52-54 行）而 `Display` 输出 `ONBOARDING_TEST_KEY_FAILED`（`lib.rs:173`）；§3 列 3 个变量，`.env.example:64-84` 列 6 个；§1 所称 "既存" 表的 DDL 未在迁移中检出 | 采用 ADR-0043 作为 onboarding 失败审计的最近已接受决策（2026-09-02）；表名与 action 字符串列为待裁决差距（第 6 节）；现行实现以代码 enum 为准 |
| `docs/data-design.md` §4.11（第 1702-1760 行，已读） | `audit.audit_event` 16 列、月分区、索引与 BRIN | 物理名与 ADR-0043 不同；与 T30 详细设计列集相同 | 列集与分区采用；物理名与 ADR-0043 的差异列入待裁决 |
| `docs/data-design/ipa-detail/tables/audit_audit_event.md`（前 120 行，已读） | T30 基础信息（第 12-24 行）、16 列（第 28-48 行）、约束与 `ck_audit_action_v0_2`（第 58 行）、索引（第 64-71 行）、REVOKE（第 77-80 行）、分区（第 88-93 行） | 第 15 行物理名为 `audit.audit_event`，与 ADR-0043 的 `audit_audit_event` 不同 | 采纳为列集与权限的详细设计；物理名待裁决 |
| `docs/architecture/2026-08-26-upgrade/spec/agent-api/onboarding.md` §6.3（第 361-406 行，已读） | 请求与响应结构、后端 INSERT 映射、前端桥接、6 个环境变量 | 文字写 "10 字段"，实际列出 9 个字段（第 365-375 行） | 以列出的字段为准；其余内容作为端点契约 |
| `crates/domain-audit/src/lib.rs`、`crates/domain-audit/tests/audit_integration.rs`、`crates/domain-audit/Cargo.toml`（已读） | 实现现状（第 3 节、第 5 节证据） | - | 状态以代码为准 |
| `crates/star-api-rest/src/lib.rs`、`crates/star-api-rest/src/middleware/audit.rs`（已读） | 中间件挂载、路由表检查 | - | 状态以代码为准 |
| `crates/star-mcp/src/handlers/audit.rs`（已读） | mock 资源 | - | 状态以代码为准 |
| `crates/api/src/agent/audit.rs`（前 30 行，已读）、`crates/api/src/canvas_collab/audit.rs`（经 grep） | 占位声明 | - | 标为 🟡 占位 |
| `frontend/src/app/audit/page.tsx`（已读） | 页面结构、状态与交互 | - | 第 4.7.1 节 |
| `frontend/src/lib/onboarding/retry.ts`（第 186-273 行，已读） | 写入流程、回落、租户取值 | - | 状态以代码为准 |
| `frontend/src/mocks/handlers/audit.ts`、`frontend/src/instrumentation.ts`（已读） | Mock 范围与启动条件 | - | 仅开发 Mock |
| `frontend/src/lib/store.ts`（第 36、43、179、394、436、1754 行，经 grep 与读取）、`frontend/src/types/ids.ts`（第 959-981 行，已读）、`frontend/src/lib/seed.ts`（第 494-497 行，已读） | 数据源与类型 | - | 数据源为空 |
| `frontend/next.config.js`（第 39-57 行，已读）、`frontend/src/lib/redirects.shim.cjs`（第 27-60 行，已读）、`frontend/src/lib/redirects.ts`（第 100-116 行，已读）、`frontend/src/lib/nav/registry.ts`（第 490-499 行，已读） | 路由重定向与导航 | - | 重定向遮蔽页面 |
| `frontend/src/app/layout.tsx`（第 63-107 行，已读）、`frontend/src/app/(app)/layout.tsx`（经 grep） | 布局区域 | - | 第 4.7.1 节 |
| `db/migrations/*`（经 grep 与个别文件读取：`2026-09-08-ops-cluster.sql:112`、`2026-09-10-p3d6-13-tables.sql:76-87`、`2026-09-10-platform-admin-role.sql:45-47`、`2026-09-29-worktree-group-phase-2d.sql:65`、`2026-09-30-multica-hook-policy.sql:121`、`2026-09-29-worktree-group-phase-5-chat-store.sql:161` 等） | 现行写路径与 DDL 缺失证据 | - | 现行表以 DDL 为准 |
| `crates/star-ops/tests/it_db_integration.rs`（第 264-285 行，已读） | 测试 DDL | 仅测试用途 | 不计为生产 schema |
| `crates/star-api-rest/src/group_api/worktrees.rs`、`hook_policies.rs`、`scoped_chat_store.rs`、`group_api.rs`（经 grep 与个别行读取） | owner-local 审计写入 | - | 第 5 节 ✅ 行 |
| `crates/star-credential/src/api.rs`、`db.rs`（经 grep 与个别行读取）、`frontend/src/lib/api/credentials.ts`（第 100-108 行，已读） | 凭证审计路径 | 路由 POST 与注释 GET 不一致；挂载未确认 | ❓ |
| `frontend/src/app/(app)/inbox/page.tsx`（经 grep，未检出 audit 与 searchParams） | 重定向目标的过滤能力 | - | 重定向目标不过滤 |
| `frontend/src/app/development/page.tsx`、`frontend/src/components/settings/IdentityPanels.tsx`、`frontend/src/app/(app)/settings/api-keys/page.tsx`（经 grep） | 前端消费方与文案 | - | 同一空数据源；api-keys 文案声称已接入 |
| `frontend/src/app/(app)/settings/advanced/[tab]/HookPolicyPage.tsx`、`frontend/src/app/(app)/settings/credentials/page.tsx`（经 grep） | 现行审计 UI | - | 第 5 节 |
| `frontend/e2e/mcp-16-tool-coverage.spec.ts`（第 43 行，经 grep）、`frontend/e2e/redirects.spec.ts`（经 grep，未检出 /audit 断言）、`frontend/e2e/uat-business-acceptance.spec.ts`（经 grep，不相关） | e2e 夹具与断言范围 | 夹具声明的 `/api/mcp/audit-event` 服务端未检出 | 仅作证据，不据此判定现状 |
| `frontend/src/lib/onboarding/onboarding.test.ts`（第 96-118 行，已读） | onboarding 测试 | - | 第 7 节 |
| `.env.example`（第 64-84 行，经 grep 读取） | 环境变量契约 | - | 第 5 节 🟡 |
| `docs/features/` 目录 | 仅列出文件名 | 未读取内容 | 不作为事实来源 |
| `docs/basic-design.md`、`docs/api-design.md`、`docs/security-design.md`、需求文档 §17（spec 中被引用） | 上游设计引用 | 未读取，不据其作现状判断 | 设计意图以 spec 与 ADR 为准 |
| `scripts/automation/*`（经 grep） | 测试前置 DDL | 非产品代码 | 不计为生产 schema |
| `crates/application/src/lib.rs:29`、`crates/star-saga/src/manager.rs`（经 grep） | 注释提及或无审计调用 | - | 不计为调用方 |
