# DD-DEFECT-INTELLIGENCE-001

> **2026-12-04 对账说明**：现行设计契约见 SRS v1.6 / BD v1.8；当前源码、测试与环境验收按 dev@4f8cc2c8、§2.3.1、§6.4、§7.0 登记。CA-01/05 仍 OPEN，CA-02/03 为 PARTIAL，AC-DI-01～08 为 NOT_RUN。CA-03 digest、typed response_body replay 和重放授权后续修正已集成并通过定向单测；4 个 PG 用例 ignored。旧活跃回执最长 24h 可能保存结果派生摘要，目标 DB 是否有此类记录未知，需调查兼容/滚动策略，不预设迁移。CA-05 仍缺可复用 Project 授权 currentness owner 契约；JWT 验签与 Group API 直查 SQL 均不代表此门已关闭。

> **智能缺陷管理 — 詳細設計書 v1.7** (per 日本 IPA SEC 標準 / 詳細設計書 テンプレート)
>
> - 状态: 🟡 Draft v1.7 (2026-12-04 · 当前源码/验收 crosswalk 按 WBS v1.7 对账；CA-02/03 PARTIAL、CA-01/05 OPEN；AC-DI-01～08 NOT_RUN)
> - 目标阶段: 詳細設計 → 実装 → テスト → リリース
> - 上游: [`docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md`](../requirements/SRS-DEFECT-INTELLIGENCE-001.md) v1.6 + [`docs/basic-design/BD-DEFECT-INTELLIGENCE-001.md`](../basic-design/BD-DEFECT-INTELLIGENCE-001.md) v1.8 (12 模块 / 13 表 W/T/M / 6 决策点)
> - 下游: 实装代码 (`crates/domain-defect/` + `crates/star-api-rest/src/routes/defects.rs` + `crates/star-api-rest/src/defect_outbox/` + `frontend/src/app/(app)/defect/page.tsx`) + 测试 + 验收报告
> - 关联实装基线: `crates/domain-defect/src/pg_schema.rs` + `pg_service.rs` (owner 事务) + `crates/star-api-rest/src/defect_outbox/` (contract/consumer/relay) + `frontend/src/components/board/WorkItemDetailDrawer.tsx`
> - 守门基线: 守门 #1+#5+#9+#10+#11+#12+#13+#14 v4 共 8 项必过 (守门 #13 W/T/M 横展 100% 覆盖、#11 缺标比错标为本专题硬约束)
> - 上位文書: `docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` v1.6 + `docs/basic-design/BD-DEFECT-INTELLIGENCE-001.md` v1.8 + `AGENTS.md` §0/§4
> - 平行参考: `docs/detailed-design/DD-SANDBOX-002.md` v0.1.1 (IPA 詳細設計書 模板参考)
> - 修订人: `Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手`
> - 审批: `架构师 (Mavis 接手 agent per DEC-008)` (per 守门 #14 v4 反转 v0.62)
> - 日期: 2026-12-04 JST
> - 受众: 実装エンジニア / QA Lead / 詳細設計エンジニア
> - 対象範囲: 缺陷域的实体与版本、API 契约、Owner 事务、模块/时序/状态迁移/测试 5 维设计、数据库 DDL、前端代码片段、验收映射
> - 対象バージョン: 缺陷域 v1.0 (P0) → v2.0 (P2)
> - 適用プラットフォーム: Web (Next.js / Vercel 呈现层) + Rust (`star-api-rest`) + Neon PostgreSQL
> - データモデル: 13 表 W/T/M 横展 (T 8 / M 3 / W 2)；本 DD 给出 6 张 `defect.*` 表 DDL，其余 7 张按 §4.3 分流
> - 当前源码/验收状态: [缺陷 WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md)；旧候选提交保留为带日期历史证据
>
> 部署边界：Vercel 仅承载 Web 呈现与同源 BFF（`docs/adr/vercel/ADR-STAR-VERCEL-DEPLOY-001.md` v0.2 草案，未批准）；业务 Owner、持久化与执行权威仍在 Star 侧。
> 本设计不启动生产部署，实体与版本、API 契约、Project owner 事务、前端模块映射、数据库 DDL、前端代码片段、测试钩子、已知缺口均已显式列出。

---

## §-1 文書情報 / 文档信息

| 項目 | 内容 |
|---|---|
| 文書 ID | DD-DEFECT-INTELLIGENCE-001 |
| 文書名 | 智能缺陷管理 — 詳細設計書 |
| バージョン | v1.7 |
| 作成日 | 2026-11-24 |
| 作成者 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手 |
| 承認者 | 架构师 (Mavis 接手 agent per DEC-008) |
| 対象範囲 | 缺陷域详细设计：实体/版本、API 契约、Owner 事务、5 维设计、DDL、前端片段、测试与验收 |
| 対象バージョン | 缺陷域 v1.0 (P0) → v2.0 (P2) |
| 適用プラットフォーム | Web (Next.js / Vercel 呈现层) + Rust (`star-api-rest`) + Neon PostgreSQL |
| 上位文書 | `docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` v1.6 + `docs/basic-design/BD-DEFECT-INTELLIGENCE-001.md` v1.8 |
| 関連文書 | `docs/architecture/DEFECT-WBS-2026-11-23.md` v1.7 + `crates/domain-defect/tests/defect_lifecycle_test.rs` |
| 設計 5 維 | モジュール設計 (§3) / クラス設計 (§0, §2) / 時序設計 (§2.1, §3.4) / 状態遷移設計 (§2.2) / テスト設計 (§6) |
| データモデル | 6 张 `defect.*` 表 DDL (§4.2)；其余 7 张按 §4.3 分流 |
| 関連 commit | 历史候选 `dev@b1db1c99`；当前源码/验收状态见 WBS v1.7 |

---

> **2026-12-04 当前边界**：本文件的历史状态表与测试矩阵保留为 dated evidence；当前 CA/AC 状态见 §2.3.1、§6.4 和 §7.0。目标 PostgreSQL/Neon、REST contract、浏览器 E2E 与生产验收不能由迁移文件或单测代替。

## §0 实体与版本

| Logical aggregate | Owner | Identity / version | State |
|-------------------|-------|--------------------|-------|
| `defect_work_item` | WorkItem owner (`domain-work-item` boundary) | `defect_id, revision` | triage / waiting_info / confirmed / in_progress / awaiting_verification / closed / reopened / duplicate / not_processed; 事务事实与事件历史（T） |
| `defect_field_value` | WorkItem owner | `field_id, defect_id, value_revision` | active / superseded |
| `defect_relation` | WorkItem owner | `relation_id, source_defect_id, target_defect_id, relation_type, relation_revision` | active / revoked |
| `defect_status_event` | WorkItem owner | `event_id, event_revision` | Append-only; immutable after commit |
| `defect_verification_record` | WorkItem owner | `verification_id, verification_revision` | pending / passed / failed |
| `defect_evidence_attachment` | Attachment owner | `evidence_id, evidence_revision` | uploaded / archived / revoked |
| `defect_comment` | WorkItem owner | `comment_id, comment_revision` | active / deleted (logical) |
| `defect_ai_suggestion` | WorkItem owner | `suggestion_id, suggestion_revision` | pending / accepted / modified / rejected / expired |
| `defect_workflow_strategy` | Strategy owner | `strategy_id, strategy_version` | active / retired |
| `defect_notification_subscription` | Notification owner | `subscription_id, subscription_revision` | active / unsubscribed |
| `defect_draft` | Session owner | `draft_id, draft_revision` | open / submitted / expired |
| `defect_quality_projection` | Analysis owner | `projection_id, generation` | fresh / stale |
| `defect_sla_policy` | Strategy owner | `sla_id, sla_version` | active / expired |
| `defect_command_idempotency` | Defect owner | `tenant_id, actor_id, idempotency_key` | 24h TTL；命中返回缓存回执（T） |
| `defect_audit_event` | Defect owner | `event_id` | Append-only；与事实同事务提交（T） |
| `defect_outbox` | Defect owner | `event_id` | pending / sent / failed；投递端未实现（T） |

> **2026-11-24 实施对齐**：最后三行为 `crates/domain-defect/src/pg_schema.rs` 中实际建表的
> `defect.command_idempotency` / `defect.audit_events` / `defect.outbox`，
> 用于承载 SRS FR-DI-013（审计）、FR-DI-020（幂等回执）与 §5.2（owner 事务 Outbox）。
>
> **2026-11-24 物理事实核对**：上表三行的**目标**身份与物理实现存在缺口，登记为缺口 G-11/G-12：
> - `defect.command_idempotency` 物理列齐备，但 PG 幂等命中时 `pg_service.rs:687` 返回
>   `build_defect_stub`（空标题/空现象/nil reporter/固定 `lifecycle_version=1`），
>   而非缓存的原始响应体 `response_body` → 去重成立但**回执内容不保真**（FR-DI-020）。
> - `defect.audit_events` 物理列齐备，但缺 `reject_*_mutation` 不可变触发器（对比
>   `multica.task_lifecycle_audit`，见 `db/migrations/2026-09-29-worktree-group-phase-2c.sql:137`）。
> - `defect.outbox` 物理列**缺** envelope 必需字段：`event_id`/`stream_id`/`source_sequence`/
>   `correlation_id`/`event_digest`/`schema_version`/`occurred_at`；现有列仅
>   `aggregate_type`/`aggregate_id`/`event_type`/`payload`/`status`/`created_at`/`sent_at`。
>   `defect_outbox::contract::Envelope`（`crates/star-api-rest/src/defect_outbox/contract.rs:67`）
>   与 `validate_envelope`（同文件 :168）要求上述字段全部非空且 digest 与 payload 匹配，
>   故**当前物理表无法承载 envelope**，消费者即便存在也无法消费生产事件。
>
> 补齐后的目标身份（per §4.2）：

| 表 | 目标主键 | 目标关键列 |
|---|---|---|
| `defect.command_idempotency` | `(tenant_id, actor_id, idempotency_key)` | `request_hash BYTEA`（请求摘要，用于同键不同请求判定）、`response_body JSONB`（**原样回放**，不得重建 stub） |
| `defect.audit_events` | `id UUID` | + `reject_defect_audit_mutation()` 触发器，禁 UPDATE/DELETE |
| `defect.outbox` | `(stream_id, source_sequence)` + `event_id UNIQUE` | `schema_version`、`event_id`、`correlation_id`、`event_digest BYTEA(32)`、`occurred_at`、`tenant_id`、`actor_id`、`payload JSONB` |

> 投递语义为 **at-least-once**，不宣称 exactly-once（per `device_outbox` 既有合约）。

Association/binding revisions are monotonically increasing owner versions. An API client may submit expected version and idempotency key, but may not select actor/tenant identity, modify owner version, or assert current authorization.

### 0.1 部署边界对缺陷域的约束

- 缺陷事实、验证记录、审计与 Outbox 由 Star 侧 Owner 持久化；Vercel 上的 Web/BFF 只做呈现与同源转发，
  不形成第二套业务 Owner、数据库权威或迁移权威（per ADR-STAR-VERCEL-DEPLOY-001 §2、§4）。
- Neon PostgreSQL 是缺陷 PG 适配器的目标数据库之一（用户已绑定），但"测试环境或一次性数据库通过"
  不代表生产部署已验收（per SRS NFR-DI-09）。
- `defects.rs` 路由部署在 Star 的 `star-api-rest`，不部署为 Vercel Function（Rust HTTP Functions
  不在当前 ADR 批准的范围内，per ADR §2）。

---

### 0.2 制約・前提・依存（詳細設計レベル, per SRS §8）

| 種別 | ID | 内容 | 詳細設計での反映位置 |
|---|---|---|---|
| 制約 | CON-DI-01 | 缺陷与普通任务共享授权事实与写入路径 | §2.1 owner 事务唯一入口；§3.2.3 kind 锁定 |
| 制約 | CON-DI-03 | 401 会话失效 / 403 拒绝范围不得混用 | §1.0 错误映射；缺口 G-18 |
| 制約 | CON-DI-04 | CAS + 幂等键；冲突不自动重放 | §1.1、§2.1 幂等段 |
| 制約 | CON-DI-05 | 未接入字段显式标注"未知"，不由界面状态反推 | §3.2.2 三态渲染；缺口 G-14 |
| 制約 | CON-DI-07 | 跨 owner 只经版本化 API/事件 | §4.3 外部 owner 分流 |
| 前提 | PRE-DI-02 | 需已验证会话提供 tenant/Project/能力 | §1.0；缺口 G-15 |
| 前提 | PRE-DI-03 | 目标 PG 可达且迁移已应用 | §4.2 目标 DDL；缺口 G-11 |
| 前提 | PRE-DI-04 | 验证独立性策略已确定 | §2.2.3 INV-SM-03；决策 D-DI-02 |
| 依存 | DEP-DI-02 | `star-context`（ActorContext） | §1.0、§2.1 GUC 设置 |
| 依存 | DEP-DI-04 | `domain-notification`（通知 owner） | §2.1 Outbox 写入；缺口 G-8、G-12 |
| 依存 | DEP-DI-08 | `domain-kms`（凭据） | §3.4 智能辅助 provider 凭据不落缺陷域 |

> 完整清单见 [SRS §8](../requirements/SRS-DEFECT-INTELLIGENCE-001.md#8-制约条件前提依存--制約前提依存関係)；
> 本表只登记**影响详细设计具体决策**的项。

### 0.3 决策点（詳細設計レベル, per 守门 #28 拍板必带推荐项）

| ID | 决策点 | 推荐项 | 备选 1 | 备选 2 | 状态 | 影响 |
|---|---|---|---|---|---|---|
| D-DI-01 | `defect.*` 表与 WorkItem owner 的权威归属 | 视为 WorkItem owner 的持久化适配器 | 独立缺陷 owner + 版本化协议 | 放弃扩展列回落通用字段 | 待拍板（默认按推荐） | §2.1 事务边界；§4.2 DDL 归属 |
| D-DI-02 | 验证独立性的比较基准 | 比较实际修复者/执行者，豁免须记理由 | 修复者 + 报告者双重排除 | 比较报告者（2026-11-24 历史实现快照；当前源码使用 fixer_id） | 设计决议待确认；源码已采用推荐判据 | §2.2.3 INV-SM-03；FR-DI-018，PG 验收开放 |
| D-DI-03 | 缺陷扩展字段读模型形态 | 新增 `GET /defects` 专属读模型（含 `latest_verification`） | 扩充 `GroupWorkItemView` 通用投影 | 暂不提供真实来源 | 待拍板（默认按推荐） | §3.2.2；G-14 |
| D-DI-04 | 缺陷写入口收敛形态 | 三入口统一调用同一 owner 创建命令 | 保留本地 store 为主 | 缺陷页独立入口 | 待拍板（默认按推荐） | §3.2.3；G-13 |
| D-DI-05 | `defect_status_event` 是否独立建表 | 独立建表 | 合并 + `event_type` 区分 | 合并到通用审计 | 待拍板（默认按推荐） | §4.3、§4.4；G-22 |
| D-DI-06 | 扩展字段缺失时的前端降级 | 三态渲染 + 顶部标注来源不可用 | 统一"未接入" | 隐藏字段区块 | 待拍板（默认按推荐） | §3.2.2；G-14 |

> 与 [BD §5.2](../basic-design/BD-DEFECT-INTELLIGENCE-001.md#52-决策点-跟-srs-85-对齐per-守门-28-拍板必带推荐项)、
> [SRS §8.5](../requirements/SRS-DEFECT-INTELLIGENCE-001.md#85-决策点-待拍板--per-守门-28-拍板必带推荐项) 同编号同内容，
> 三份文档一致。


## §1 API contracts

Logical routes are mounted under existing Project/Lane/Worktree API groups. Exact route names must be reconciled with current route conventions during implementation; they must preserve the command semantics below.

### 1.0 历史 REST 契约快照（2026-11-24，候选 `dev@b1db1c99`）

以下 6 条端点已注册于 `build_legacy_mirror_routes`（`crates/star-api-rest/src/lib.rs:215-220`），
实现位于 `crates/star-api-rest/src/routes/defects.rs`，路径前缀 `/api/v1`（per `src/lib.rs:91`）。

| Method | Path | Handler | 请求体 / 查询 | 响应 | 物理状态 |
|---|---|---|---|---|---|
| POST | `/defects` | `create_defect` | `CreateDefectCommand`（含 `idempotency_key`/`tenant_id`/`project_id`/`title`/`phenomenon`/…） | `RestResponse<Defect>` | 恒走 InMemory（G-16） |
| GET | `/defects` | `list_defects` | query `project_id`（必填）、`lane_id`、`page`、`page_size` | `RestResponse<Vec<DefectListItem>>` | 恒走 InMemory；`page`/`page_size` **当前未被使用**（无分页实现） |
| GET | `/defects/{id}` | `get_defect` | path UUID | `RestResponse<Defect>` | 恒走 InMemory |
| PATCH | `/defects/{id}/transition` | `transition_defect` | `TransitionDefectCommand`（`target_status`/`expected_version`/`fix_version`/`idempotency_key`） | `RestResponse<Defect>` | 恒走 InMemory |
| POST | `/defects/{id}/verify` | `submit_verification` | `SubmitVerificationCommand`（`fix_version`/`result`/`verification_method`/`evidence_id`） | `RestResponse<(Defect, DefectVerification)>` | 恒走 InMemory |
| GET | `/defects/{id}/verifications` | `list_verifications` | path UUID | `RestResponse<Vec<DefectVerification>>` | 恒走 InMemory |

**当前端点的诚实边界**（per 基本设计 §3.5.2 判定）：

- `actor_from_headers`（`routes/defects.rs:153`）为桩实现，每次请求随机生成 `user_id`/`tenant_id`；
  客户端**无法**选择 actor/tenant 身份，但服务端也**无法**从会话取得真实身份。
  因此所有跨租户/跨 Project 拒绝路径在真实会话下不可达（G-15）。
- `DefectService::new(None)`（`routes/defects.rs:149`）→ `pg` 恒 `None`，六条端点全部走
  `InMemoryDefectService`，**没有任何生产流量经过 PostgreSQL**（G-16）。
- `routes/defects.rs:251` 挂载 `auth_layer_stub`（`src/middleware/auth.rs:23`），非真实鉴权。
- 错误映射：`From<domain_defect::DefectError> for RestError`（`src/error.rs:863-892`）
  已覆盖 9 个变体，但 `IntoResponse` 的 code→HTTP status 表（`src/error.rs:866+`）**尚未登记**
  `CROSS_TENANT_DENIED` / `CROSS_PROJECT_DENIED` / `INVALID_STATE_TRANSITION` /
  `IDEMPOTENCY_KEY_USED` / `VERIFICATION_MISMATCH` → 这 5 类当前落到默认分支，
  须补齐映射后才能区分 401/403/409/422（G-18）。

### 1.0.1 目标 API 契约（尚未接线）

| Operation | Input | Owner transaction / read | Output |
|-----------|-------|-------------------------|--------|
| List defects | Project/Lane/Worktree selection, filter conditions, page cursor, page size | Current authorization; server-side pagination, permission filtering | Paginated defect list + total count + data source identifier |
| Get defect detail | Defect ID | Fresh authorization; read defect + events + relations + evidence + comments | Defect detail + history + linked items |
| Create defect | Title, phenomenon, expected/actual, reproduction, impact, stage, severity, priority, environment, attachments | Validate required fields; Project/Lane/reporter/authorization context; optional Worktree binding | Stable defect ID + revision + idempotency receipt |
| Update draft | Draft ID, field patch, expected draft revision | Session owner CAS + audit | Draft revision |
| State transition | Defect ID, target state, expected_version, idempotency key, reason | Workflow version + role + field requiredness check; CAS | New state version + audit event |
| Link fix task | Defect ID, task ID or new fix task, expected defect revision | Validate same Project; fix task and defect are different facts | Fix task ID + defect revision |
| Submit verification | Defect ID, fix version, verification method, result, evidence ID | Verifier identity check; fixed defect version pinned | Verification record + state change or block reason |
| Verify result (pass/fail) | Verification ID, result, evidence | Verifier authorization; record through/failed | Verification record revision |
| Reopen defect | Defect ID, failure/reoccurrence evidence, expected revision | Verify authorization + current state allows reopen | Reopened defect + history preserved |
| Mark duplicate/not_processed | Defect ID, target defect ID (for duplicate), reason, expected revision | Authorization; duplicate target must be readable; preserve original report | Terminal result + link |
| Get AI suggestion | Defect ID, input revision | Permission check; minimal necessary input scope | Suggestion content + source + revision + uncertainty flag |
| Accept/modify/reject suggestion | Suggestion ID, decision, modified content, expected suggestion revision | User authorization; record decision | Suggestion decision record |
| List quality projection | Filter conditions, time window, statistics scope | Authorization scope carried through detail drill-down | Statistics chart + detail drill-down entry + update time |
| List notifications | Subscription, since cursor | Authorization recheck on read | Notification events + cursor |

> §1.0 与 §1.0.1 的差别是**接线状态**，不是契约冲突：§1.0.1 是目标能力，§1.0 是当前可达且
> 尚未满足目标的部分实现。两者都不得被当作“已完成”的证据。

### 1.1 Idempotency and version (consistent with SRS FR-DI-020)

- Modification commands carry `expected_version` (task_lifecycle current version) and `idempotency_key`.
- Conflict returns latest version and recoverable draft; unknown result queried by same operation identity receipt, or retried after user confirmation.
- Authorization failure does not auto-replay writes.

---

## §2 Project owner transaction (for workflow/strategy)

```text
BEGIN (Strategy owner)
  resolve ActorContext from authenticated middleware
  lock Project/Lane scope + expected strategy revision
  authorize strategy manager capability
  compute request digest; reserve exact idempotency identity
  CAS strategy current projection
  append Audit fact + Strategy Outbox event
  persist idempotent result receipt
COMMIT
```

- Scope key: `(tenant_id, project_id, lane_id?)`; history has unique revision per strategy.
- Active uniqueness prevents duplicate active strategy per Project/Lane. Retiring is an admission fence: new operations referencing it are denied; existing operations remain resolvable until migration/retirement verified.
- Strategy owner never writes `scm.repository_master` or WorkItem core; it references stable IDs and current master revision for validation.
- The actor cannot write/read relations by tenant membership alone. Events include identity/revision/status/correlation only, no path or content.

### 2.1 缺陷 Owner 事务（PG 适配器，per FR-DI-013/019/020、NFR-DI-05）

实现：`crates/domain-defect/src/pg_service.rs`（`PgDefectService`）。
参考实现：`crates/infrastructure/src/run_task_card_pg.rs`（同一 owner 事务模式）。

```text
BEGIN
  set_config('app.tenant_id', actor.tenant_id, true)
  set_config('app.actor_id',  actor.user_id,  true)
  authorize:
    - cmd.tenant_id 必须 == actor.tenant_id        否则 CrossTenantDenied
    - actor.can_access_project(project_id)        否则 CrossProjectDenied
    - 写能力: platform_admin / tenant_admin / project_admin / developer
  lock_idempotency_key:
    pg_advisory_xact_lock(hashtextextended(tenant:actor:key))
  lookup_idempotency:
    命中且未过期 → 返回缓存回执（replayed），不产生重复事实
  [create]  INSERT defect.work_items (status='triage', lifecycle_version=1)
  [transition]
    SELECT ... FOR UPDATE (读取 status/tenant/project/lifecycle_version)
    expected_version 不匹配 → Conflict（返回期望/当前版本）
    DefectStatus::can_transition(from, to) 不通过 → InvalidTransition（携带具体原因）
    UPDATE defect.work_items SET status, lifecycle_version+1
    进入 in_progress/pending_verify 时写入 fix_version
  [submit_verification]
    SELECT ... FOR UPDATE（含 fix_version、reporter_id、fixer_id）
    验证独立性: 验证人 != fixer_id（非管理员）；fixer_id NULL 时拒绝（管理员须 exemption_reason）
    fix_version 必须已设定且与提交值一致，否则 VerificationMismatch
    INSERT defect.verifications (verifier_id, fix_version, method, result, evidence_id)
    UPDATE defect.work_items SET status(closed|reopened), fix_version, lifecycle_version+1
  INSERT defect.audit_events (event_type, actor_user_id, tenant_id, project_id, target_id, payload)
  INSERT defect.outbox (aggregate_type, aggregate_id, event_type, payload, status='pending')
  save_idempotency:
    INSERT ... ON CONFLICT DO UPDATE INTO defect.command_idempotency (expires_at = now()+24h)
COMMIT
```

不变量：
- **禁止跨 owner 直接写表**：缺陷域只写 `defect.*`；附件/证据、通知、策略、Agent 运行各归其 owner，
  经版本化 API/事件协作（per SRS §5.1、§5.2）。
- **版本单调**：`lifecycle_version` 每命令 +1，`expected_version` 为乐观锁基线。
- **失败不留半事实**：审计与 Outbox 与业务事实同事务，任一失败整体回滚。
- **授权失败不重放**：403/401 直接返回，不自动重试写入（per SRS §5.2、FR-DI-020）。
- **Outbox 投递端未实现**：事件停留在 `pending`；投递、重复消费、断线补缺属未接入（G-8）。

#### 2.1.1 历史物理实现差异（2026-11-24 核对）

| 设计要求 | 实现位置 | 物理差异 | 缺口 |
|---|---|---|---|
| 设 `app.tenant_id` / `app.actor_id` GUC | `pg_service.rs:148` `set_transaction_scope` | 已实现 | — |
| 幂等锁 `pg_advisory_xact_lock(hashtextextended(...))` | `pg_service.rs:657` | 已实现 | — |
| 幂等查询命中返回**缓存回执** | `pg_service.rs:665-691` | 命中后返回 `build_defect_stub`（空标题/空现象/nil reporter/固定 `lifecycle_version=1`），**未回放 `response_body`** | G-11 |
| `request_hash` 用于同键不同请求判定 | `pg_schema.rs:83` `request_hash BYTEA NOT NULL` | 写入时绑的是 `serde_json::to_vec(&key.0)`（即 key 本身，非请求摘要），**从不比对** | G-11 |
| `FOR UPDATE` 行锁 + `expected_version` CAS | `pg_service.rs:268-294` | 已实现 | — |
| 状态机 `can_transition` 受控流转 | `pg_service.rs:298` | 已实现；`from_pg_str` 对未知状态报 `Internal` 不静默降级 | — |
| 进入 `in_progress`/`pending_verify` 写 `fix_version` | `pg_service.rs:324-338` | 已实现，但为**独立的第二条 UPDATE**，非同一语句 → 与状态 UPDATE 之间存在中间态窗口 | G-19 |
| 验证独立性按**实际修复者/执行者** | `pg_service.rs`（SELECT `fixer_id`）/ `lib.rs::check_defect_verify_capability` | 已实现：`fixer_id` = 进入 in_progress 的会话声明（缺省经办人，仅管理员可代记，pending_verify 后冻结）；NULL 即拒绝非管理员 | — |
| 验证要求 `fix_version` 已设定且匹配 | `pg_service.rs` `submit_verification_on_connection` | 已实现 | — |
| 审计与 Outbox 同事务写入 | `pg_service.rs:720-767` | 已实现 | — |
| 六表 RLS | — | **完全缺失**（`pg_schema.rs` 无 `ROW LEVEL SECURITY` / `CREATE POLICY`） | G-11 |
| 物理迁移文件 | — | **缺失**（`db/migrations/` 无 defect 迁移） | G-11 |
| `defect.outbox` 可承载 envelope | — | **缺列** | G-12 |
| PG 服务被实例化 | `routes/defects.rs:149` `DefectService::new(None)` | `pg` 恒 `None` | G-16 |
| actor 来自已验证会话 | `routes/defects.rs:153` `actor_from_headers` | 随机 UUID | G-15 |

> 上表只登记**差异**，不改变 §2.1 的目标事务序列。每条差异的关闭条件见 §7 缺口表；
> 在缺口关闭前，本节描述的事务**不得**被当作生产已接通。

---

### 2.2 状態遷移設計 / State Machine Design

#### 2.2.1 状态机全图（受控流转表）

物理实现：`crates/domain-defect/src/lib.rs` 的 `DefectStatus::can_transition`。
枚举取值 9 个（`as_str()`）：`triage` / `pending_info` / `confirmed` / `in_progress` /
`pending_verify` / `closed` / `reopened` / `duplicate` / `no_action`。

```text
                        ┌──────────────────────────────┐
                        ▼                              │
   ┌─────────┐  pending_info   ┌───────────┐            │
   │ triage  │───────────────▶│  confirmed │            │
   │ (新建)   │◀───────────────│           │            │
   └────┬────┘                └─────┬─────┘            │
        │                             │ in_progress      │
        │                             ▼                 │
        │                      ┌─────────────┐          │
        │                      │ in_progress │          │
        │                      └──────┬──────┘          │
        │                             │ pending_verify  │
        │                             ▼                 │
        │                    ┌────────────────┐          │
        │                    │ pending_verify │          │
        │                    └───┬────────┬───┘          │
        │        验证通过 ↓       │        │ 验证失败/需返工 ↓
        │                  ┌─────┴──┐  ┌──┴─────────┐   │
        │                  │ closed │  │  reopened  │───┘
        │                  └────┬───┘  └─────┬─────┘
        │                       │  重开/复发      │ in_progress
        │                       ▼                │
        │                  (closed → reopened) ───┘

   终态（不可再流转）：duplicate、no_action
   禁止：任意状态直接跳到 closed（必须经过 pending_verify）
```

#### 2.2.2 迁移表（逐条，含触发条件与副作用）

| # | from | to | 允许 | 触发条件 / 校验 | 副作用（同一事务） | 缺口 |
|---|---|---|---|---|---|---|
| T-01 | —（新建） | `triage` | ✅ | 必填校验：标题、现象、Project、报告者 | `lifecycle_version=1`；写审计 + Outbox | — |
| T-02 | `triage` | `confirmed` | ✅ | 分诊者权限 + 严重度/优先级已设 | 状态 + 版本 +1 | — |
| T-03 | `triage` | `pending_info` | ✅ | 需补充信息；记录理由 | 状态 + 版本 +1 | — |
| T-04 | `triage` | `duplicate` | ✅ | 目标缺陷 ID 已给且同 Project 可读 | 写关系（duplicate）+ 保留原报告 | — |
| T-05 | `triage` | `no_action` | ✅ | 记录不处理理由 | 状态 + 版本 +1 | — |
| T-06 | `pending_info` | `triage` | ✅ | 报告者补充后回退 | 状态 + 版本 +1 | — |
| T-07 | `pending_info` | `confirmed` | ✅ | 补充信息后直接确认 | 状态 + 版本 +1 | — |
| T-08 | `confirmed` | `in_progress` | ✅ | 分派到负责人 | 状态 + 版本 +1；**写 `fix_version`** | G-19（两语句非原子） |
| T-09 | `in_progress` | `pending_verify` | ✅ | 提交修复 | 状态 + 版本 +1；**写 `fix_version`** | G-19 |
| T-10 | `pending_verify` | `closed` | ✅ | **仅当存在通过的独立验证记录**且验证 `fix_version` 与当前一致 | 状态 + 版本 +1；写验证记录 | G-20（独立性判据不符 FR-DI-018） |
| T-11 | `pending_verify` | `reopened` | ✅ | 验证失败 | 状态 + 版本 +1；写验证记录（failed） | G-20 |
| T-12 | `closed` | `reopened` | ✅ | 复发证据 + 授权 | 状态 + 版本 +1 | — |
| T-13 | `reopened` | `in_progress` | ✅ | 再次修复 | 状态 + 版本 +1；**写 `fix_version`** | G-19 |
| T-14 | `duplicate` / `no_action` | 任意 | ❌ | 终态 | 拒绝，返回可理解阻断原因 | — |
| T-15 | 任意 | `closed`（跳过 `pending_verify`） | ❌ | 必须经过待验证 | 拒绝 | — |

> T-10 的"仅当存在通过的独立验证记录"在物理实现中依赖 `submit_verification`
> 同一事务内同时写验证记录并流转状态；**若走其它路径直接置 `closed`，无此保证** → 缺口 G-25。
> 关闭条件：在 `transition` 命令入口显式校验"存在最新通过的验证且 `fix_version` 匹配"，
> 否则拒绝并返回阻断原因。

#### 2.2.3 状态迁移不变量

| ID | 不变量 | 校验点 |
|---|---|---|
| INV-SM-01 | `lifecycle_version` 单调 +1，每命令一次 | §2.1 owner 事务 |
| INV-SM-02 | 终态（duplicate / no_action）不可离开 | `matches_terminal_transition` |
| INV-SM-03 | `closed` 必须有通过的验证记录且 `fix_version` 匹配 | T-10（当前缺，缺口 G-25） |
| INV-SM-04 | `fix_version` 一旦设定，在下一次验证提交前不可变更 | §2.1 `[submit_verification]` |
| INV-SM-05 | 每次状态变更同事务产生审计事件 + Outbox 事件 | §2.1 不变量 |
| INV-SM-06 | 授权失败不产生状态变更，不自动重放写入 | §1.1 |

### 2.3 历史 FR 追踪表快照（2026-11-24；FR → DD 章节 → 物理位置 → 缺口）

逐条覆盖 SRS 全部 34 条 FR。**每条 FR 必须能落到本 DD 的某个章节和某个物理位置**；
未接线者显式标"未接线"并指向缺口，不以"代码存在"充当覆盖。

| FR | BR | DD 章节 | 物理位置 | 状态 | 缺口 |
|---|---|---|---|---|---|
| FR-DI-001 | BR-DI-01 | §3.2.3 kind 锁定；§2.1 | `WorkItemDetailDrawer.tsx` `defaultKind`/`lockKind` | **未接线**（实际 kind=`"task"`） | G-13 |
| FR-DI-002 | BR-DI-01 | §2.1 事务授权段 | `pg_service.rs` `set_transaction_scope` | 部分（PG 路径有；REST 走内存） | G-16 |
| FR-DI-003 | BR-DI-01 | §3.2.1 卡片字段 | `defect/page.tsx` 表单字段 | 部分（字段有，无真实来源） | G-14 |
| FR-DI-004 | BR-DI-03 | §1.0 `GET /defects` | `routes/defects.rs` `list_defects` | **未接线**（`page`/`page_size` 未使用） | G-16 |
| FR-DI-005 | BR-DI-03 | §1.0.1 目标契约 | — | 未接线 | G-16 |
| FR-DI-006 | BR-DI-03 | §3.2.4 部分失败 | `WorkItemDetailDrawer.tsx` 多 Worktree 分支 | **未满足**（单 worktree 失败被吞） | G-17 |
| FR-DI-007 | BR-DI-03 | §2.1 owner 事务（逐条回执） | `pg_service.rs` 逐命令事务 | 部分（逐命令有，无批量端点） | G-16 |
| FR-DI-008 | BR-DI-01 | §2.2 状态机 + §0 实体表 | `lib.rs` `DefectStatus::can_transition` | 部分（枚举齐备，无字段可写性策略） | G-26 |
| FR-DI-009 | BR-DI-01 | §3.2.2 扩展字段真实来源 | `defect/page.tsx` 扩展字段渲染 | **未满足**（占位值 + 由 `done` 反推） | G-14 |
| FR-DI-010 | BR-DI-03 | §3.2.2 关系展示 | `defect_field_value` / `defect_relation` | **未落地**（表无 DDL） | G-21 |
| FR-DI-011 | BR-DI-03 | §2.2 T-04 重复 + §0 `defect_relation` | `pg_service.rs` 关系校验 | **未落地**（表无 DDL） | G-21 |
| FR-DI-012 | BR-DI-03 | §3.2.2 评论/附件区 | 附件/评论 owner 契约 | **未落地**（外部 owner 未确认） | G-23 |
| FR-DI-013 | BR-DI-02 | §2.1 审计写入 + §0 `defect.audit_events` | `pg_service.rs:720-767` | 部分（列齐备，缺不可变触发器） | G-11 |
| FR-DI-014 | BR-DI-03 | §0 `defect_field_value` | — | **未落地**（表无 DDL） | G-21 |
| FR-DI-015 | BR-DI-02 | §2.2 T-02/T-03 | `pg_service.rs` `transition` | 部分（内存实现有，PG 路径未接线） | G-16 |
| FR-DI-016 | BR-DI-02 | §2.2.3 不变量 | `lib.rs` `can_transition` | 部分（阻断原因有，字段要求校验缺） | G-26 |
| FR-DI-017 | BR-DI-02 | §1.0.1 Link fix task | — | 未接线 | G-16 |
| FR-DI-018 | BR-DI-02 | §2.2.3 INV-SM-03 | `lib.rs` `check_defect_verify_capability` / `pg_service.rs` `fixer_id` | 已满足（身份未知 = 拒绝；管理员豁免须记录理由） | — |
| FR-DI-019 | BR-DI-02 | §2.2 T-10/T-12 | `pg_service.rs` `submit_verification` | 部分 | G-25 |
| FR-DI-020 | BR-DI-02 | §1.1 幂等与版本 | `pg_service.rs:657-691` | 部分（幂等成立，回执不保真） | G-11 |
| FR-DI-021 | BR-DI-04 | §3.4 智能辅助（DD 目标） | — | 未接线 | G-2 |
| FR-DI-022 | BR-DI-04 | §3.4 最小必要输入 | — | 未接线 | G-2 |
| FR-DI-023 | BR-DI-04 | §3.4 建议依据与采纳记录 | — | 未接线 | G-2 |
| FR-DI-024 | BR-DI-04 | §3.4 不自动写入最终结论 | — | 未接线 | G-2 |
| FR-DI-025 | BR-DI-04 | §3.4 固定输入 revision + profile | — | 未接线 | G-2 |
| FR-DI-026 | BR-DI-04 | §3.4 受控 Agent 工作流 | — | 未接线 | G-8 |
| FR-DI-027 | BR-DI-04 | §3.4 授权优先 + 不可信内容处理 | — | 未接线 | G-2 |
| FR-DI-028 | BR-DI-04 | §3.4 建议生命周期与失败降级 | — | 未接线 | G-2 |
| FR-DI-029 | BR-DI-05 | §2.1 Outbox 写入 | `pg_service.rs:720-767` | 部分（写 pending，投递端缺） | G-8、G-12 |
| FR-DI-030 | BR-DI-05 | §1.0.1 游标补缺 | — | 未接线 | G-8 |
| FR-DI-031 | BR-DI-05 | §3.4 质量报表 | — | 未接线 | G-8 |
| FR-DI-032 | BR-DI-05 | §3.4 现象/原因分开统计 | — | 未接线 | G-8 |
| FR-DI-033 | BR-DI-06 | §0 `defect_sla_policy` | — | **未落地**（外部 owner） | G-23 |
| FR-DI-034 | BR-DI-06 | §0 归档/审计/权限策略 | — | 未接线 | G-23 |

**追踪完整性自审**：34/34 FR 有 DD 章节归属（覆盖 100%）；
其中 **完全未接线 13 条 / 部分满足 9 条 / 未满足 2 条**（FR-DI-006、FR-DI-009），
无一例外均指向 §7 缺口表条目。


### 2.3.1 当前 FR/WBS 源码与验收 crosswalk（2026-12-04）

当前状态按 [缺陷 WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md) 核对；下表只更新本轮 CA-01～05 相关的 FR 事实。完整目标设计仍见 §2.3 历史矩阵，未验收条目不得以源码存在标为完成。

| WBS / FR | 当前候选源码或测试证据 | 当前状态 | 验收 / 缺口 |
|---|---|---|---|
| WBS-CA-01 / FR-DI-
| WBS-CA-02 / FR-DI-020 | CAS 在幂等 lookup 前要求 expected_version；4 个 CAS 单测覆盖缺失/过期/匹配/i32 溢出 | PARTIAL | dev@4f8cc2c8 定向命令 19 unit + 18 lifecycle passed，4 PG ignored；AC-DI-03 的 PG 验收 NOT_RUN |
| WBS-CA-03 / FR-DI-020 | dev@4f8cc2c8 已集成规范化 request digest、stored hash 比较、typed response_body 原回执 replay 与重放授权后续修正；19 unit + 18 lifecycle 测试通过 | PARTIAL | 4 个 PG 测试 ignored，目标 DB 未执行。旧活跃回执最长 24h 可能存结果派生摘要，新摘要下同请求可能在旧行过期前返回 409；目标 DB 是否有旧行未知，需调查兼容/滚动策略，不预设迁移 |
| WBS-CA-04 / FR-DI-001～034 | 本轮同步了 SRS/BD/DD/WBS 状态与追踪；不更改实现结论 | COMPLETE（文档工作） | 不改变 AC-DI-01～08 的执行状态 |
| WBS-CA-05 / FR-DI-002/006/020 | 验签 middleware 注入 JWT claims；`actor_from_session` 拷贝 roles/projects。未找到可复用、版本化的 Project 授权 currentness port/API；Group API Lane 辅助/成员查询直接读 `permission.project_role_binding` | OPEN | AC-DI-01/03；需真实撤权当前性契约和验收；签名校验或直接 SQL 均不关闭此门 |
| FR-DI-018 | 当前源码使用 fixer_id 比较验证者与实际修复者；单测路径存在，PG/目标环境独立验证未运行 | SOURCE IMPLEMENTATION PRESENT | 设计/策略确认及 AC-DI-03 仍待目标 PG 和端到端证据 |

核验基线：dev HEAD 与测试候选均为 4f8cc2c8；cargo test -p domain-defect --all-targets -j 4 通过 19 unit + 18 lifecycle，4 个 PG 测试 ignored。

## §3 Frontend module mapping

### 3.1 Kanban page integration (`frontend/src/app/(app)/kanban/page.tsx`)

| View tab | Module | Data source | Create entry |
|----------|--------|-------------|--------------|
| 任务看板 (first tab) | DI-List | `visibleWorkItems` (server + localOnly separated) | Top create bar |
| Sprint | DI-List (filtered by sprint) | Sprint board items | SprintBoardView onQuickAdd |
| 时间线 | DI-List (GanttView) | serverItems / visibleWorkItems | Calendar onDayClick → due_date override |
| 日历 | DI-List (CalendarView) | serverItems / visibleWorkItems | onDayClick → draft due_date |
| 燃尽图 | DI-Quality (Chart01Burndown) | visibleWorkItems | Read-only |

Key integration points already in place:
- `VIEW_TABS = ["任务看板", "Sprint", "IPA 流程图", "按文件开卡", "时间线", "日历", "燃尽图"]` — 任务看板 first.
- `visibleWorkItems` single authoritative set (server items filtered by branch/worktree + local items with `localOnly=true`).
- `idempotencyKey` stable per user action for create/move.
- `unavailableState` honest empty/unauthorized/disconnected states.
- `toStoreWorkItem` throws on missing `tenant_id`/`project_id`/`reporter_id` — no `tn-001`/`usr-002`/`prj-physis` fakes.

### 3.2 Drawer integration (`frontend/src/components/board/WorkItemDetailDrawer.tsx`)

| Tab | Content | Module |
|-----|---------|--------|
| 详情 | Title, Status, Priority, Kind, Assignee, Worktree, Description, Labels, Branch truth | DI-Drawer / DI-Lifecycle |
| CLI | TaskCardCommand + writeLine; card/worktree/global send target | DI-Suggestion (FR-DI-026) |
| 评论 | Mock comment list (Phase 2+ connect store.comments) | DI-Evidence |
| 历史 | Created/updated time, reporter, kind, status transition badges | DI-Lifecycle (defect_status_event) |

> **2026-11-24 实施对齐**：`WorkItemDrawerMode` 的 `"new"` 分支新增 `defaultKind` / `lockKind`
> 字段；抽屉初始化消费 `open.defaultKind ?? "task"`。缺陷页以 `defaultKind="bug"` + `lockKind=true`
> 打开，确保新建走 Bug 类型（per SRS FR-DI-001）。

Drawer save:
- New mode: `Create` → `handleCreate` → `addWorkItem` with `branch_id=null`, `branch_name=selectedBranch`, `localOnly=true`.
- View mode: `Save` → `handleSave` → per-field `updateWorkItemField` (title/status/priority/kind/description/assignee_id/worktree_id/labels).

### 3.2.1 缺陷页与看板卡片（jira 风格字段布局）

`frontend/src/app/(app)/defect/page.tsx` 与 `frontend/src/components/board/KanbanCard.tsx`
共用同一套卡片字段布局（per 用户要求"jira 那种几个字段的设计"）：

| 行 | 内容 | 说明 |
|----|------|------|
| Row 1 | key（`//KEY`）+ 故事点 + 优先级徽标 | jira 风格顶行；优先级带 p0/p1/p2/p3 配色 |
| Row 2 | 标题（line-clamp-2） | 主要信息 |
| Row 3 | kind + status 徽标 | `StatusPill` |
| Row 4 | 负责人 + 聊天按钮 + 架构图按钮 | 交互入口 |
| Row 5 | 标签（前 2 个） | `#label` |
| Row 6 | 关联文档（最多 3 个 + 溢出计数） | 点击直接打开文档 |

### 3.2.2 缺陷页扩展字段的真实来源（目标契约 + 当前物理状态）

per SRS FR-DI-006、FR-DI-009、FR-DI-019 与 BD §0.2 证据诚实约束，缺陷扩展字段必须
来自 owner 持久化读取；未接入时显式显示“未接入/未知”，**不得**由界面状态反推业务事实。

| 字段 | 目标来源 | 当前物理来源（`defect/page.tsx`） | 判定 |
|---|---|---|---|
| 现象 `phenomenon` | `defect.work_items.phenomenon` | `item.description`（WorkItem 描述，非缺陷专有列） | 部分：来源非缺陷扩展字段 |
| 预期结果 `expected_result` | `defect.work_items.expected_result` | `undefined`（`:176`） | 未接入 |
| 实际结果 `actual_result` | `defect.work_items.actual_result` | `undefined`（`:175`） | 未接入 |
| 重现步骤 `reproduction_steps` | `defect.work_items.reproduction_steps` | `undefined`（`:177`） | 未接入 |
| 严重度 `severity` | `defect.work_items.severity` | 常量 `"unknown"`（`:179`） | 未接入 |
| 修复版本 `fix_version` | `defect.work_items.fix_version` | `undefined`（`:186`） | 未接入 |
| 验证状态 | `defect.verifications` 最近一条 `result` | `status === "done" ? "已验证" : "（未提交）"`（`:425`） | **未接入且违反证据诚实约束**：`done` 是看板列状态，非验证事实 |
| 负责人 / 报告者 / Lane | `defect.work_items.assignee_id`/`reporter_id`/`lane_id` | `assignee_id: undefined`（`:180`）、`lane_id: undefined`（`:182`） | 未接入 |
| 创建/更新时间 | `defect.work_items.created_at`/`updated_at` | `created_at: ""`/`updated_at: ""`（`:189-190`） | 未接入 |

**当前列表的数据来源**：`worktreeGroupApi.listWorkItems<GroupWorkItemView[]>` 按 worktree
拉取 WorkItem 投影，过滤 `item.kind === "bug"`（`:145`）。`GroupWorkItemView`
（`frontend/src/lib/group/groupProjection.tsx:120-140`）**不含任何缺陷扩展字段**
（无 `severity`/`fix_version`/`expected_result`/`actual_result`/`reproduction_steps`），
故扩展字段在当前数据契约下**无法**从该投影取得 —— 这是 G-14 的结构性成因，
需要缺陷专属读模型（`GET /defects`）而非扩充 WorkItem 投影。

**目标读模型**（G-14 的关闭条件）：

```ts
// frontend/src/lib/defect/defectApi.ts（目标新增）
export interface DefectDetailView {
  id: string;
  tenant_id: string;
  project_id: string;
  lane_id: string | null;
  worktree_id: string | null;
  branch_id: string | null;
  branch_name: string | null;
  title: string;
  phenomenon: string;
  expected_result: string | null;
  actual_result: string | null;
  reproduction_steps: string | null;
  impact_scope: string | null;
  discovery_stage: string | null;
  severity: "S1" | "S2" | "S3" | "S4" | "unknown";
  priority: "P0" | "P1" | "P2" | "P3" | "unscheduled";
  status: string;                       // 缺陷领域状态，非看板列
  reporter_id: string;
  assignee_id: string | null;
  environment: string | null;
  labels: string[];
  discovery_version: string | null;
  fix_version: string | null;
  lifecycle_version: number;
  created_at: string;
  updated_at: string;
  /** 最近验证结论；null = 未提交验证（不得由 status 推断） */
  latest_verification: {
    verifier_id: string;
    fix_version: string;
    method: string | null;
    result: "passed" | "failed";
    evidence_id: string | null;
    created_at: string;
  } | null;
}
```

**诚实三态渲染规则**（per BD §0.2 / WBS D.3.2）：

| 状态 | 渲染 | 依据 |
|---|---|---|
| 字段已接入且有值 | 显示值 | owner 持久化读取 |
| 字段已接入但为 `null` | 显示“（未填写）” | owner 明确返回空 |
| 字段未接入（读模型缺失该列或请求失败） | 显示“（未接入）”并在该区块顶部标注来源不可用 | 不得回退到占位常量 |

> **验证状态专条**：`latest_verification === null` → “（未提交）”；存在且 `result === "passed"`
> → “已验证（{fix_version}）”；存在且 `result === "failed"` → “验证失败（{fix_version}）”。
> 任何情况下都**不得**由看板 `status === "done"` 推断验证结论。

### 3.2.3 缺陷创建的 kind 锁定（FR-DI-001 未满足项）

`WorkItemDetailDrawer` 已声明 `defaultKind`/`lockKind` prop
（`frontend/src/components/board/WorkItemDetailDrawer.tsx:93-96`），且 `WorkItemDrawerMode`
的 `"new"` 变体带 `defaultKind?`/`lockKind?`（`:82`），draft 初始化读 `open.defaultKind ?? "task"`
（`:206`）。但：

- 函数签名（`:112-114`）**未解构** `defaultKind`/`lockKind` → 作为 prop 传入无效；
- 缺陷页 `handleCreate` 只传 `{ kind: "new", defaultStatus: "todo" }`
  （`frontend/src/app/(app)/defect/page.tsx:240`）→ `open.defaultKind` 为 `undefined`
  → draft kind 落到 `"task"`；
- Kind 下拉（`:584-591`）未按 `lockKind` 禁用 → 即便 kind 正确也可被改回其他类型。

**目标行为**：缺陷页新建必须得到 `kind === "bug"` 且不可切换。两种落地方式（择一实现）：

| 方案 | 改动 | 优点 |
|---|---|---|
| A（推荐） | `WorkItemDetailDrawer` 解构 `defaultKind`/`lockKind`，draft 初始化改为 `kind: defaultKind ?? open.defaultKind ?? "task"`，Kind 下拉在 `lockKind` 时 `disabled` + 只读文本 | 与既有 prop 声明一致，无需改调用方签名 |
| B | 缺陷页 `handleCreate` 传 `{ kind:"new", defaultStatus:"todo", defaultKind:"bug", lockKind:true }`，抽屉同时消费 mode 级与 prop 级 | 保留 mode 级语义，但两处来源需统一优先级 |

无论采用哪种，创建提交路径（`handleCreate` → `addWorkItem`）都必须改为调用 owner 创建命令
（`POST /defects`）并以回执 + revision 刷新列表；本地 `store.addWorkItem` 仅可作为
“未接入”降级，且降级时必须在 UI 标注（per G-13、WBS D.1.2）。

### 3.2.4 多 Worktree 部分失败（FR-DI-006）

当前 `defect/page.tsx:131-142` 对每个 worktree 的 `listWorkItems` 调用用 `catch {}` 静默吞掉
失败，失败范围与原因完全不可见，且局部结果被当作完整结果渲染。

**目标契约**：加载结果须携带**逐 worktree 的范围状态**：

```ts
interface WorktreeLoadOutcome {
  worktree_id: string;
  ok: true;
  items: GroupWorkItemView[];
} | {
  worktree_id: string;
  ok: false;
  /** 401 = 会话能力失效；403 = 该范围被拒；其他 = 该范围不可用 */
  reason: "unauthorized" | "forbidden" | "unavailable";
  message: string;
}

interface DefectListLoad {
  outcomes: WorktreeLoadOutcome[];
  /** 全部成功才为 true；任一失败即 false */
  complete: boolean;
}
```

渲染规则：

- `complete === true` → 正常列表，不额外提示。
- `complete === false` → 列表上方显示失败范围摘要（“2 个工作区读取失败：wt-003（403 权限不足）、wt-007（服务不可用）”），
  **不得**只展示成功部分而不加说明。
- 出现 `reason === "unauthorized"` → 会话能力失效，按 SRS §5.2 提示重新登录。
- 出现 `reason === "forbidden"` → 该范围被拒，其余范围仍可用（403 只关闭被拒绝范围）。

### 3.3 团队页面（`frontend/src/app/team/page.tsx`）

| Tab | 内容 | 状态 |
|-----|------|------|
| 成员与身份 | 人类 / Agent 分区身份列表、状态徽标 | 移除/邀请未接后端 → 禁用并标注原因 |
| Agent 供应商 | 每个 Agent 的 model / baseUrl / 启用开关 | 保存写入 `store.agentSettings`（`initAgentSettings` + `updateAgentSetting`） |
| 小队 | 人机混合小队卡片 | 新建为本地草稿；后端调度未接入 → 标注原因 |
| Agent 会话 | 14 状态机、worktree 绑定、token/cost | 只读表格 |

Tab 切换由 `activeTab` state 驱动，各 section 按 `activeTab !== <id>` 隐藏（原先全部 `hidden` 常驻，
切换无效）。

### 3.4 IPA Skill Workflow Board integration

- `createTaskCard` calls `addWorkItem` with `ipa_skill_ids: [skill.id]`, `labels: ["ipa-skill", skill.phase]`, `onOpenTaskCard(id)`.
- Save button is effective (real `addWorkItem` call, no stub).

### 3.5 Tab-aware shortcut navigation

- `ShortcutButton.targetTab` field defined in navStore.
- Consumer logic (`router.replace('/?tab=...')`) **not yet implemented** — known gap (G-6 in BD).

---

## §4 Database DDL (canonical, matches BD §4)

> **2026-11-24 实现对齐**：下列 `defect_work_item` 等为逻辑名；实际物理实现位于 `defect.*` schema，
> 由 `crates/domain-defect/src/pg_schema.rs` 的 `CREATE_ALL_TABLES` 提供（Neon 兼容）。
> 物理表：`defect.work_items`、`defect.verifications`、`defect.suggestions`、
> `defect.command_idempotency`、`defect.audit_events`、`defect.outbox`。
> 逻辑名 → 物理名映射：缺陷核心事实 → `defect.work_items`；验证记录 → `defect.verifications`；
> 智能建议 → `defect.suggestions`；幂等回执 → `defect.command_idempotency`；
> 审计事件 → `defect.audit_events`；Outbox 事件 → `defect.outbox`。

```sql
-- 缺陷核心事实 (T, SCD2)
CREATE TABLE defect_work_item (
    defect_id UUID PRIMARY KEY,
    tenant_id UUID NOT NULL,
    project_id UUID NOT NULL,
    lane_id UUID,
    worktree_id UUID,
    branch_id UUID,
    branch_name TEXT,
    title TEXT NOT NULL,
    phenomenon TEXT NOT NULL,
    expected_result TEXT,
    actual_result TEXT,
    reproduction_steps TEXT,
    impact_scope TEXT,
    discovery_stage TEXT,
    severity TEXT CHECK (severity IN ('S1','S2','S3','S4','unknown')),
    priority TEXT CHECK (priority IN ('P0','P1','P2','P3','unscheduled')),
    status TEXT NOT NULL DEFAULT 'triage',
    reporter_id UUID NOT NULL,
    assignee_id UUID,
    environment TEXT,
    labels TEXT[],
    ipa_skill_ids UUID[],
    discovery_version TEXT,
    fix_version TEXT,
    lifecycle_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT fk_project FOREIGN KEY (project_id) REFERENCES project(project_id)
);

-- 状态/事件日志 (T, Append-only)
CREATE TABLE defect_status_event (
    event_id UUID PRIMARY KEY,
    defect_id UUID NOT NULL REFERENCES defect_work_item(defect_id),
    actor_id UUID NOT NULL,
    event_time TIMESTAMPTZ NOT NULL DEFAULT now(),
    from_status TEXT,
    to_status TEXT,
    changed_fields JSONB,
    reason TEXT,
    lifecycle_version INTEGER NOT NULL,
    idempotency_key UUID NOT NULL,
    request_hash TEXT NOT NULL
);

-- 验证记录 (T)
CREATE TABLE defect_verification_record (
    verification_id UUID PRIMARY KEY,
    defect_id UUID NOT NULL REFERENCES defect_work_item(defect_id),
    verifier_id UUID NOT NULL,
    fix_version TEXT NOT NULL,
    verification_method TEXT,
    result TEXT CHECK (result IN ('pass','fail')),
    evidence_id UUID,
    summary TEXT,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 智能建议 (T)
CREATE TABLE defect_ai_suggestion (
    suggestion_id UUID PRIMARY KEY,
    defect_id UUID NOT NULL REFERENCES defect_work_item(defect_id),
    input_revision TEXT NOT NULL,
    model_profile TEXT NOT NULL,
    suggestion_type TEXT,
    content_summary TEXT,
    status TEXT DEFAULT 'pending',
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 工作流策略 (M, SCD2)
CREATE TABLE defect_workflow_strategy (
    strategy_id UUID PRIMARY KEY,
    project_id UUID NOT NULL,
    lane_id UUID,
    strategy_version INTEGER NOT NULL,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_until TIMESTAMPTZ,
    status_rules JSONB,
    field_rules JSONB,
    sla_rules JSONB,
    authorization_rules JSONB,
    created_by UUID NOT NULL
);

-- 索引
CREATE INDEX idx_defect_list ON defect_work_item(tenant_id, project_id, lane_id, status);
CREATE INDEX idx_defect_branch ON defect_work_item(branch_id, branch_name);
CREATE INDEX idx_defect_event ON defect_status_event(defect_id, event_time DESC);
CREATE INDEX idx_defect_verify ON defect_verification_record(defect_id);
CREATE INDEX idx_defect_suggestion ON defect_ai_suggestion(defect_id, status);
```

### 4.1 实际物理 DDL（`defect.*` schema，Neon 兼容）

来源：`crates/domain-defect/src/pg_schema.rs`（`CREATE_ALL_TABLES`）。

```sql
CREATE SCHEMA IF NOT EXISTS defect;

CREATE TABLE IF NOT EXISTS defect.work_items (
    defect_id          UUID PRIMARY KEY,
    tenant_id          UUID NOT NULL,
    project_id         UUID NOT NULL,
    lane_id            UUID,
    worktree_id        UUID,
    branch_id          UUID,
    branch_name        TEXT,
    title              TEXT NOT NULL,
    phenomenon         TEXT NOT NULL,
    expected_result    TEXT,
    actual_result      TEXT,
    reproduction_steps TEXT,
    impact_scope       TEXT,
    discovery_stage    TEXT,
    severity           TEXT NOT NULL DEFAULT 'unknown',
    priority           TEXT NOT NULL DEFAULT 'unscheduled',
    status             TEXT NOT NULL DEFAULT 'triage',
    reporter_id        UUID NOT NULL,
    assignee_id        UUID,
    environment        TEXT,
    labels             TEXT[] NOT NULL DEFAULT '{}',
    discovery_version  TEXT,
    fix_version        TEXT,
    lifecycle_version  INTEGER NOT NULL DEFAULT 1,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_tenant_project
    ON defect.work_items(tenant_id, project_id);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_lane
    ON defect.work_items(lane_id);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_status
    ON defect.work_items(status);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_fix_version
    ON defect.work_items(fix_version);

CREATE TABLE IF NOT EXISTS defect.verifications (
    id             UUID PRIMARY KEY,
    defect_id      UUID NOT NULL REFERENCES defect.work_items(defect_id) ON DELETE CASCADE,
    verifier_id    UUID NOT NULL,
    fix_version    TEXT NOT NULL,
    method         TEXT,
    result         TEXT NOT NULL CHECK (result IN ('passed','failed')),
    evidence_id    UUID,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_defect_verifications_defect
    ON defect.verifications(defect_id);
CREATE INDEX IF NOT EXISTS idx_defect_verifications_verifier
    ON defect.verifications(verifier_id);

CREATE TABLE IF NOT EXISTS defect.suggestions (
    id                     UUID PRIMARY KEY,
    defect_id              UUID NOT NULL REFERENCES defect.work_items(defect_id) ON DELETE CASCADE,
    suggested_severity     TEXT,
    suggested_priority     TEXT,
    suggested_discovery_stage TEXT,
    reason                 TEXT,
    status                 TEXT NOT NULL DEFAULT 'draft',
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_defect_suggestions_defect
    ON defect.suggestions(defect_id);

CREATE TABLE IF NOT EXISTS defect.command_idempotency (
    tenant_id      UUID NOT NULL,
    actor_id       UUID NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash   BYTEA NOT NULL,
    response_body  JSONB NOT NULL,
    expires_at     TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (tenant_id, actor_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_defect_idempotency_expires
    ON defect.command_idempotency(expires_at);

CREATE TABLE IF NOT EXISTS defect.audit_events (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type     TEXT NOT NULL,
    actor_user_id  UUID NOT NULL,
    tenant_id      UUID NOT NULL,
    project_id     UUID,
    target_id      TEXT,
    payload        JSONB NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_defect_audit_events_tenant
    ON defect.audit_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_defect_audit_events_project
    ON defect.audit_events(project_id);
CREATE INDEX IF NOT EXISTS idx_defect_audit_events_created
    ON defect.audit_events(created_at);

CREATE TABLE IF NOT EXISTS defect.outbox (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type TEXT NOT NULL,
    aggregate_id   TEXT NOT NULL,
    event_type     TEXT NOT NULL,
    payload        JSONB NOT NULL,
    status         TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','sent','failed')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at        TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_defect_outbox_status
    ON defect.outbox(status);
CREATE INDEX IF NOT EXISTS idx_defect_outbox_created
    ON defect.outbox(created_at);
```

> `defect.work_items.deleted_at` 为软删除位；业务事实禁止物理删除（per SRS §5.1）。
> `defect.command_idempotency` 以 `(tenant_id, actor_id, idempotency_key)` 为主键，
> 保证重复命令在 owner 事务内唯一（per SRS FR-DI-020、NFR-DI-05）。

### 4.2 历史目标 DDL 草案（2026-11-24；现行迁移文件已存在）

以下 SQL 是当时的目标 DDL 草案，不是当前 migration 文件内容。当前物理 schema 位于 `db/migrations/2026-11-25-defect-domain-phase-a.sql`：文件声明 15 张表并对 15 张表启用/强制 RLS；目标 PostgreSQL/Neon 实际应用仍为 NOT_RUN。
落地要求（per BD §4.4）：每行一条语句，不含 `BEGIN`/`COMMIT`（迁移 runner 自带事务）；
表名与 `crates/domain-defect/src/pg_schema.rs` 的 `CREATE_ALL_TABLES` 一致；
RLS 与触发器参照 `db/migrations/2026-09-29-worktree-group-phase-2c.sql` 的既有写法。

```sql
CREATE SCHEMA IF NOT EXISTS defect;

-- 缺陷核心事实 (T, SCD2；业务事实禁止物理删除)
CREATE TABLE IF NOT EXISTS defect.work_items (
    defect_id          UUID PRIMARY KEY,
    tenant_id          UUID NOT NULL,
    project_id         UUID NOT NULL,
    lane_id            UUID,
    worktree_id        UUID,
    branch_id          UUID,
    branch_name        TEXT,
    title              TEXT NOT NULL,
    phenomenon         TEXT NOT NULL,
    expected_result    TEXT,
    actual_result      TEXT,
    reproduction_steps TEXT,
    impact_scope       TEXT,
    discovery_stage    TEXT,
    severity           TEXT NOT NULL DEFAULT 'unknown' CHECK (severity IN ('S1','S2','S3','S4','unknown')),
    priority           TEXT NOT NULL DEFAULT 'unscheduled' CHECK (priority IN ('P0','P1','P2','P3','unscheduled')),
    status             TEXT NOT NULL DEFAULT 'triage' CHECK (status IN ('triage','confirmed','in_progress','pending_verify','closed','pending_info','duplicate','no_action','reopened')),
    reporter_id        UUID NOT NULL,
    assignee_id        UUID,
    environment        TEXT,
    labels             TEXT[] NOT NULL DEFAULT '{}',
    discovery_version  TEXT,
    fix_version        TEXT,
    lifecycle_version  INTEGER NOT NULL DEFAULT 1,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at         TIMESTAMPTZ
);

-- 验证记录 (T)
CREATE TABLE IF NOT EXISTS defect.verifications (
    id             UUID PRIMARY KEY,
    defect_id      UUID NOT NULL REFERENCES defect.work_items(defect_id) ON DELETE CASCADE,
    verifier_id    UUID NOT NULL,
    fix_version    TEXT NOT NULL,
    method         TEXT,
    result         TEXT NOT NULL CHECK (result IN ('passed','failed')),
    evidence_id    UUID,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at     TIMESTAMPTZ
);

-- 智能建议草稿 (T)
CREATE TABLE IF NOT EXISTS defect.suggestions (
    id                        UUID PRIMARY KEY,
    defect_id                 UUID NOT NULL REFERENCES defect.work_items(defect_id) ON DELETE CASCADE,
    suggested_severity        TEXT,
    suggested_priority        TEXT,
    suggested_discovery_stage TEXT,
    reason                    TEXT,
    status                    TEXT NOT NULL DEFAULT 'draft',
    created_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 幂等回执 (T；同键不同请求按 request_hash 判定)
CREATE TABLE IF NOT EXISTS defect.command_idempotency (
    tenant_id       UUID NOT NULL,
    actor_id        UUID NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash    BYTEA NOT NULL,
    response_body   JSONB NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (tenant_id, actor_id, idempotency_key)
);

-- 审计事件 (T；Append-only，禁 UPDATE/DELETE)
CREATE TABLE IF NOT EXISTS defect.audit_events (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type    TEXT NOT NULL,
    actor_user_id UUID NOT NULL,
    tenant_id     UUID NOT NULL,
    project_id    UUID,
    target_id     TEXT,
    payload       JSONB NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Outbox 事件 (T；增补 envelope 列后方可被 defect_outbox 消费者消费)
CREATE TABLE IF NOT EXISTS defect.outbox (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stream_id        UUID NOT NULL,
    source_sequence  BIGINT NOT NULL,
    event_id         UUID NOT NULL UNIQUE,
    event_type       TEXT NOT NULL,
    schema_version   INTEGER NOT NULL DEFAULT 1,
    producer_id      TEXT NOT NULL,
    consumer_id      TEXT NOT NULL,
    tenant_id        UUID NOT NULL,
    actor_id         UUID,
    correlation_id   UUID NOT NULL,
    event_digest     BYTEA NOT NULL CHECK (octet_length(event_digest) = 32),
    payload          JSONB NOT NULL,
    occurred_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at          TIMESTAMPTZ,
    UNIQUE (stream_id, source_sequence)
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_defect_work_items_tenant_project ON defect.work_items(tenant_id, project_id);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_lane ON defect.work_items(lane_id);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_status ON defect.work_items(status);
CREATE INDEX IF NOT EXISTS idx_defect_work_items_fix_version ON defect.work_items(fix_version);
CREATE INDEX IF NOT EXISTS idx_defect_verifications_defect ON defect.verifications(defect_id);
CREATE INDEX IF NOT EXISTS idx_defect_verifications_verifier ON defect.verifications(verifier_id);
CREATE INDEX IF NOT EXISTS idx_defect_suggestions_defect ON defect.suggestions(defect_id);
CREATE INDEX IF NOT EXISTS idx_defect_idempotency_expires ON defect.command_idempotency(expires_at);
CREATE INDEX IF NOT EXISTS idx_defect_audit_events_tenant ON defect.audit_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_defect_audit_events_project ON defect.audit_events(project_id);
CREATE INDEX IF NOT EXISTS idx_defect_audit_events_created ON defect.audit_events(created_at);
CREATE INDEX IF NOT EXISTS idx_defect_outbox_status ON defect.outbox(status);
CREATE INDEX IF NOT EXISTS idx_defect_outbox_created ON defect.outbox(created_at);

-- RLS：逐表 ENABLE + FORCE + tenant 策略
ALTER TABLE defect.work_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect.work_items FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_work_items_tenant_scope ON defect.work_items USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID);
ALTER TABLE defect.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect.verifications FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_verifications_tenant_scope ON defect.verifications USING (EXISTS (SELECT 1 FROM defect.work_items w WHERE w.defect_id = defect.verifications.defect_id AND w.tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID)) WITH CHECK (EXISTS (SELECT 1 FROM defect.work_items w WHERE w.defect_id = defect.verifications.defect_id AND w.tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID));
ALTER TABLE defect.suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect.suggestions FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_suggestions_tenant_scope ON defect.suggestions USING (EXISTS (SELECT 1 FROM defect.work_items w WHERE w.defect_id = defect.suggestions.defect_id AND w.tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID)) WITH CHECK (EXISTS (SELECT 1 FROM defect.work_items w WHERE w.defect_id = defect.suggestions.defect_id AND w.tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID));
ALTER TABLE defect.command_idempotency ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect.command_idempotency FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_idempotency_tenant_scope ON defect.command_idempotency USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID);
ALTER TABLE defect.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect.audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_audit_events_tenant_scope ON defect.audit_events USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID);
ALTER TABLE defect.outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect.outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_outbox_tenant_scope ON defect.outbox USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID);
```

> **枚举 CHECK 约束的来源**：缺陷状态取值来自 `domain_defect::DefectStatus::as_str()`
> （`crates/domain-defect/src/lib.rs`，共 9 个：`triage`/`confirmed`/`in_progress`/`pending_verify`/
> `closed`/`pending_info`/`duplicate`/`no_action`/`reopened`）；严重度 5 个、优先级 5 个。
> 迁移中的 CHECK 列表必须与代码枚举**逐值一致**，新增枚举值时同步迁移与 `from_pg_str`
> （`crates/domain-defect/src/pg_service.rs:951`），否则 PG 写入被 CHECK 拒绝而读侧报
> `Internal`（未知状态不静默降级，per §2.1.1）。
>
> **审计不可变触发器**：`defect.audit_events` 须挂禁 UPDATE/DELETE 的触发器，
> 参照 `multica.reject_task_audit_mutation()`（`db/migrations/2026-09-29-worktree-group-phase-2c.sql:137`）。
>
> **Outbox 序列分配**：`source_sequence` 由 `COALESCE(MAX(source_sequence),0)+1` 在同 stream 内分配，
> 参照 `identity_device_outbox` 的写法（`crates/star-api-rest/src/device_outbox/identity_owner.rs:179-185`）；
> `(stream_id, source_sequence)` 唯一约束保证 owner 单调重放顺序。

---

### 4.3 数据表分流（13 表 → 本 DD 覆盖范围）

BD §2.1 登记的 13 表中，本 DD 只对**缺陷域自有**表出 DDL；外部 owner 表按契约协作，
不在本专题建表（避免第二套权威）。

| 表（逻辑名） | 分流 | 本 DD 位置 | 说明 |
|---|---|---|---|
| `defect_work_item` | 缺陷域自有 | §4.1 + §4.2 DDL | `defect.work_items` |
| `defect_verification_record` | 缺陷域自有 | §4.1 + §4.2 DDL | `defect.verifications` |
| `defect_ai_suggestion` | 缺陷域自有 | §4.1 + §4.2 DDL | `defect.suggestions` |
| `defect_command_idempotency` | 缺陷域自有 | §4.1 + §4.2 DDL | 幂等回执 + `request_hash` |
| `defect_audit_event` | 缺陷域自有 | §4.1 + §4.2 DDL | 审计 + 不可变触发器 |
| `defect_outbox` | 缺陷域自有 | §4.1 + §4.2 DDL | 补 envelope 列 |
| `defect_field_value` | 缺陷域自有 | **本 DD 未出 DDL** | 缺口 G-21 |
| `defect_relation` | 缺陷域自有 | **本 DD 未出 DDL** | 缺口 G-21 |
| `defect_comment` | 缺陷域自有 | **本 DD 未出 DDL** | 缺口 G-21 |
| `defect_draft` | 缺陷域自有（W） | **本 DD 未出 DDL** | 缺口 G-21 + G-24（缺 TTL） |
| `defect_status_event` | 缺陷域自有 | **本 DD 未出独立 DDL** | 由 `defect.audit_events` 合并承载；缺口 G-22 + 决策 D-DI-05 |
| `defect_evidence_attachment` | 外部 owner | 契约协作 | 缺口 G-23 |
| `defect_workflow_strategy` | 外部 owner | 契约协作 | 缺口 G-23 |
| `defect_notification_subscription` | 外部 owner | 契约协作 | 缺口 G-23 |
| `defect_quality_projection` | 外部 owner（W） | 契约协作 | 缺口 G-23 + G-24（缺 TTL） |
| `defect_sla_policy` | 外部 owner | 契约协作 | 缺口 G-23 |

> 分流口径：**缺陷域自有 = 本专题负责出 DDL 与接线；外部 owner = 本专题只消费契约**。
> 两者都不得被当作"已落地"。

### 4.4 W/T/M 横展 100% 覆蓋自審 (per 守门 #13)

| # | 表 | 主分类 | 本 DD DDL（历史目标草案） | 当前 migration 文件 | 文件内 RLS 声明 | 缺口 / 运行状态 |
|---|---|---|---|---|---|---|
| 1 | defect_work_item | T | §4.2（历史） | 有 | 有 | 目标 DB 未执行；Lane/Worktree owner 绑定 CA-01 OPEN |
| 2 | defect_field_value | T | — | 有 | 有 | 目标 DB 未执行；字段可写性策略仍待确认 |
| 3 | defect_relation | T | — | 有 | 有 | 目标 DB 未执行；关系 owner 验收未运行 |
| 4 | defect_status_event | T | 历史草案曾合并承载 | 有，独立表声明 | 有 | 独立表存在于文件；写入可达与 DB 验收未运行 |
| 5 | defect_verification_record | T | §4.2（历史） | 有 | 有 | 目标 DB 与独立验证验收未运行 |
| 6 | defect_evidence_attachment | T | 外部 owner | — | — | 外部 owner 契约未完成（G-23） |
| 7 | defect_comment | T | — | 有 | 有 | 目标 DB/owner 写入验收未运行 |
| 8 | defect_ai_suggestion | T | §4.2（历史） | 有 | 有 | 目标 DB 未执行 |
| 9 | defect_workflow_strategy | M | 外部 owner | — | — | 外部 owner 契约未完成（G-23） |
| 10 | defect_notification_subscription | M | 外部 owner | — | — | 外部 owner 契约未完成（G-23） |
| 11 | defect_draft | W | — | 有 | 有 | migration 文件含 TTL 列；清理及目标 DB 验收未运行 |
| 12 | defect_quality_projection | W | 外部 owner | — | — | 外部 owner 契约及 retention 待确认（G-23） |
| 13 | defect_sla_policy | M | 外部 owner | — | — | 外部 owner 契约未完成（G-23） |
| + | defect_command_idempotency | T | §4.2（历史） | 有 | 有 | schema 不含 defect_id 列；当前实现从 typed response_body 取实体 ID并比较 request hash；PG 回放验收仍 NOT_RUN（CA-03 PARTIAL） |
| + | defect_audit_event | T | §4.2（历史） | 有 | 有 | 文件声明审计触发器；目标 DB 未执行 |
| + | defect_outbox | T | §4.2（历史 envelope） | 有 | 有 | 文件声明 envelope 列；投递与目标 DB 验收未运行 |

**自审结论**：主分类单计、无混合（守门 #13 横展满足）。13 个专题逻辑表中，8 个缺陷域表在当前 migration 文件中有物理表声明；此外文件还含 3 张缺陷域支撑表和 4 张通知 Inbox 表，共 15 张表。15 张表均有 ENABLE/FORCE RLS 源码声明；这不证明目标 PostgreSQL/Neon 已执行或授权策略已验收。

> Migration/RLS 标记只代表当前 SQL 文件声明，不代表目标数据库 schema 已应用或读写策略已验收。



> **Physical evidence boundary**：本表的 migration/RLS ✅ 只代表当前 SQL 文件声明；不代表目标 PostgreSQL/Neon schema 已应用或读写策略已验收。

## §5 前端关键代码片段（摘要，与实现保持一致）

### 5.1 Local create — branch_id null, branch_name records branch

```ts
addWorkItem({
  tenant_id: tenantId,
  project_id: projectId,
  title: draft.title.trim(),
  status: draft.status,
  kind: draft.kind,
  priority: draft.priority,
  reporter_id: reporterId,
  description: draft.description,
  assignee_id: draft.assignee_id,
  labels: draft.labels,
  worktree_id: draft.worktree_id,
  // branch_id 保留为服务端 UUID（本地任务无，设 null）；branch_name 记录本地分支名
  branch_id: null,
  branch_name: useNavStore.getState().selectedBranch || null,
  localOnly: true as any,
});
```

### 5.2 Local task filter — uses branch_name, not branch_id

```ts
const localItemsFiltered = boardWorkItems.filter(
  (w) =>
    w.branch_name === selectedBranch &&
    (!selectedWorktreeId || w.worktree_id === selectedWorktreeId) &&
    (w as WorkItem & { localOnly?: boolean }).localOnly === true,
);
```

### 5.3 Charts — use unified visible set

```ts
const charts = useMemo(
  () => buildAnalyticsData(sprints, visibleWorkItems),
  [serverMode, sprints, visibleWorkItems],
);
```

---

## §6 测试钩子与验收映射

| AC | 覆盖要件 | 测试钩子 | 通过条件 |
|----|---------|---------|---------|
| AC-DI-01 | FR-DI-001～006、008～009 | 两个 Project、两个 Lane、同名 Branch 及无 Worktree Lane 下创建/筛选/刷新 | ID 与归属正确，用户只看到有权结果，未接入或断线不显示生产缓存 |
| AC-DI-02 | FR-DI-007、010～014 | 批量操作含成功、403、版本冲突；逐条回执准确 | 关联跨 Project、失权、循环和重复均受约束；历史、附件及草稿可恢复 |
| AC-DI-03 | FR-DI-015～020 | 分诊→修复→独立验证→关闭→重开 | 验证失败、未关闭阻塞项、策略不满足与无权限时返回阻断原因；冲突、重复提交和回执丢失不产生重复事实 |
| AC-DI-04 | FR-DI-021～025、027～028 | 输入受限日志并生成候选，记录来源及 revision | 无权数据不出现在候选或计数；证据修改或撤权后建议过期；用户拒绝不改变正式字段 |
| AC-DI-05 | FR-DI-026、NFR-DI-03～05 | 真实受控环境证明身份、Worktree、预算、Hook、sandbox、执行、取消、独立验证和回写 | 缺任一依赖时执行禁用并给出原因 |
| AC-DI-06 | FR-DI-029～032、NFR-DI-01/05/07 | 两个权限不同的客户端接收变更 | 断线补缺、重投及慢消费者恢复；通知不重复；汇总数字与明细一致 |
| AC-DI-07 | FR-DI-033～034、NFR-DI-08 | 配置不同时区/工作日历并校验暂停、重开和超时 | 归档恢复和历史迁移遇冲突/未知状态可追溯、可恢复 |
| AC-DI-08 | NFR-DI-02/03/06/09/10 | 按指定数据量和负载测量 p95、错误率与资源上限 | 桌面/窄屏/缩放/键盘检查；每种部署及固定 AI 样本上记录可复现结果 |

### 6.1 历史自动化测试记录（2026-11-24，候选 `dev@b1db1c99`）

| 测试 | 位置 | 覆盖 | 结果 |
|---|---|---|---|
| 缺陷生命周期 18 项 | `crates/domain-defect/tests/defect_lifecycle_test.rs` | 跨 tenant/Project 拒绝、任意状态跳转拒绝、首次提交修复版本、独立验证（验证人 ≠ 实际修复者；未知修复者拒绝；管理员豁免须留理由并被审计；非管理员不得代记修复者）、版本冲突、幂等重试（create/transition） | **18 passed / 0 failed** |
| Outbox 契约单元测试 | `crates/star-api-rest/src/defect_outbox/contract.rs` `mod tests` | digest 长度与稳定性、envelope 校验（正常 / 摘要不符 / 未知类型）、`decide_apply`（Accept / SequenceGap） | 随 `cargo check` 编译通过（用例在 lib 内） |
| 前端全量回归 | `frontend` `vitest run` | 170 文件 / 1535 用例 | **1535 passed / 0 failed** |

### 6.2 尚缺的自动化测试（AC 关闭前必须补）

| 目标 | 缺失内容 | 阻塞项 |
|---|---|---|
| PG 下的 owner 事务 | 跨 tenant/Project 拒绝、`FOR UPDATE` 并发、幂等回放（真 `response_body`）、RLS 策略生效 | G-11、G-15、G-16 |
| REST 契约 | 6 端点的授权/边界场景（含 401/403/409/422 状态码区分） | G-15、G-16、G-18 |
| Outbox 消费回路 | envelope 校验 → `decide_apply` → 幂等 inbox 写入 → 游标推进 → 重复投递/摘要冲突/序列缺口/断线补缺 | G-12 |
| 前端缺陷页 | kind 锁定、多 Worktree 部分失败范围展示、扩展字段三态渲染、验证状态不由 `done` 反推 | G-13、G-14、G-17 |
| 浏览器端到端 | 真实授权与持久化环境下“创建 → 修复 → 独立验证 → 关闭”一条完整链路 | 上述全部 + Neon 环境 |


### 6.3 历史测试设计状态快照（2026-11-24；阶梯设计仍适用）

缺陷域测试分 5 阶梯，每阶有明确**被测层级**、**环境前提**、**通过条件**与**阻塞缺口**。
本节中的 UT/IT/E2E/PT/UAT「现状」和覆盖计数是 2026-11-24 状态快照，不作为当前执行结论；当前执行证据见 §6.4。任一阶未执行即不得关闭对应 AC。

**任一阶未执行即不得关闭对应 AC**；本节登记"未执行"而非省略。

#### 6.3.1 単元テスト (UT) — 领域层纯逻辑

| UT-ID | 被测单元 | 位置 | 覆盖要点 | 通过条件 | 现状 |
|---|---|---|---|---|---|
| UT-DI-01 | `DefectStatus::can_transition` | `domain-defect/src/lib.rs` | 15 条迁移全覆盖 + 禁止路径返回可理解原因 | 全部 allowed/disallowed 组合断言通过 | ✅ 已被 `defect_lifecycle_test.rs` 覆盖 |
| UT-DI-02 | 终态守卫 `matches_terminal_transition` | 同上 | duplicate/no_action 不可离开 | 两条终态各 1 断言 | ✅ 同上 |
| UT-DI-03 | 枚举 ↔ PG 字符串双向映射 | `pg_service.rs` `from_pg_str` | 9 状态 + 5 严重度 + 5 优先级 | 未知值报 `Internal` 不静默降级 | ⚠️ 未覆盖（G-26） |
| UT-DI-04 | `Envelope::validate` / digest | `defect_outbox/contract.rs` | 字段非空、digest 与 payload 匹配、schema_version | 正常/摘要不符/未知类型三路径 | ✅ 已有 |
| UT-DI-05 | `decide_apply` 幂等决策 | 同上 | Accept/Duplicate/Conflict 三分支 | 分支全覆盖 | ✅ 已有 |
| UT-DI-06 | `RequestHash` 计算 | `pg_service.rs` | 同键不同请求判定 | digest 稳定且不等于裸 key | ❌ 缺（G-11：当前绑的是 key 本身） |
| UT-DI-07 | 三态渲染判定 | `frontend/.../defect/page.tsx` | 值 / 未填写 / 未接入三态互斥 | 3 组合断言 | ❌ 缺（G-14） |
| UT-DI-08 | kind 锁定 | `WorkItemDetailDrawer.tsx` | `lockKind` 生效时 kind 不可改 | 锁定态输入被拒 | ❌ 缺（G-13） |

#### 6.3.2 結合テスト (IT) — PG 事务 + REST 契约

| IT-ID | 被测单元 | 环境前提 | 覆盖要点 | 通过条件 | 现状 |
|---|---|---|---|---|---|
| IT-DI-01 | `PgDefectService` 授权 | Neon + 迁移 + RLS | 跨 tenant/跨 Project 拒绝 | 拒绝且**不产生事实** | ❌ 缺（G-11/G-15/G-16） |
| IT-DI-02 | `FOR UPDATE` + CAS 并发 | 同上 | 两请求竞争同 revision | 一成一败，败方返回期望/当前版本 | ❌ 缺（G-11） |
| IT-DI-03 | 幂等回放保真 | 同上 | 同键重复提交 | 回放**原 `response_body`**，非 stub | ❌ 缺（G-11） |
| IT-DI-04 | 审计不可变触发器 | 同上 | UPDATE/DELETE `defect.audit_events` | 触发器拒绝 | ❌ 缺（G-11） |
| IT-DI-05 | RLS 策略生效 | 同上 | 直接 SQL 越权读写 | 被 RLS 拒绝 | ❌ 缺（G-11） |
| IT-DI-06 | REST 6 端点状态码 | 同上 | 401/403/409/422 区分 | 5 个错误码映射正确 | ❌ 缺（G-18） |
| IT-DI-07 | Outbox 同事务写入 | 同上 | 业务失败时 outbox/audit 不留痕 | 整体回滚 | ⚠️ 已有代码路径，未集成验证 |

#### 6.3.3 E2E テスト — 浏览器端到端

| E2E-ID | 场景 | 环境前提 | 覆盖要点 | 通过条件 | 现状 |
|---|---|---|---|---|---|
| E2E-DI-01 | 创建 → 分诊 → 修复 → 独立验证 → 关闭 | Neon + 真实会话 + 迁移 | 完整闭环 | 状态序列正确、审计齐全、验证独立 | ❌ 缺（阻塞：G-11/G-15/G-16/G-20） |
| E2E-DI-02 | 多 Worktree 部分失败 | 同上 | 逐 worktree 结果 + 部分结果提示 | 局部失败可见、不标为完整 | ❌ 缺（G-17） |
| E2E-DI-03 | 缺陷扩展字段三态 | 同上 | 真实来源 / 未填写 / 未接入 | 不由 `done` 反推"已验证" | ❌ 缺（G-14） |
| E2E-DI-04 | 抽屉新建缺陷 kind=bug | 同上 | `defaultKind`/`lockKind` 被消费 | 实际 kind 为 `bug` | ❌ 缺（G-13） |
| E2E-DI-05 | 撤权后内容隐藏 | 同上 | 撤权即时生效 | 受限内容不再可见 | ❌ 缺（G-15） |

#### 6.3.4 性能テスト (PT)

| PT-ID | 指标 | 目标（NFR-DI-02） | 测量方法 | 现状 |
|---|---|---|---|---|
| PT-DI-01 | 缺陷列表 p95 | 见 SRS §6 NFR-DI-02 | 固定数据量 + 并发读 | ❌ 未测（无真实持久化） |
| PT-DI-02 | 缺陷写入 p95 | 同上 | 固定并发写 | ❌ 未测 |
| PT-DI-03 | 错误率 | 同上 | 失败请求占比 | ❌ 未测 |
| PT-DI-04 | 资源上限 | NFR-DI-09 | 内存/连接数/队列深度 | ❌ 未测 |

#### 6.3.5 利用者受入テスト (UAT)

| UAT-ID | 场景 | 受入标准 | 现状 |
|---|---|---|---|
| UAT-DI-01 | 缺陷页字段布局与可读性 | jira 风格布局可读、桌面/窄屏/缩放/键盘检查通过 | ❌ 未测（G-5） |
| UAT-DI-02 | 质量报表钻取一致性 | 汇总数与明细一致 | ❌ 未测（G-8） |
| UAT-DI-03 | 通知订阅与补缺 | 断线补齐、慢消费者恢复、不重复 | ❌ 未测（G-8） |
| UAT-DI-04 | 归档恢复 | 归档/恢复可追溯、可恢复 | ❌ 未测（G-23） |

#### 6.3.6 测试设计自审（覆盖率与缺口对照）

| 阶梯 | 应覆盖 FR 条数 | 已覆盖 | 未覆盖 |
|---|---|---|---|
| UT | 34（按模块抽样） | 6 / 8 用例已实现 | UT-DI-03、06、07、08 |
| IT | 授权+事务+契约类 FR（约 12 条） | 0 / 7 | 全部 7 项 |
| E2E | 用户可见闭环类 FR（约 10 条） | 0 / 5 | 全部 5 项 |
| PT | NFR-DI-02/09 类 | 0 / 4 | 全部 4 项 |
| UAT | NFR-DI-08 + 可用性 | 0 / 4 | 全部 4 项 |

**历史自审结论（2026-11-24）**：测试设计 5 阶梯已定义完整，但当时的覆盖计数与执行率如上；当前 AC-DI-01～08 仍维持 NOT_RUN，细节见 §6.4。

> 以上测试缺口与 §7 缺口表一一对应；在对应缺口关闭前，AC-DI-01～08 保持 `NOT_RUN`。

---

### 6.4 当前测试执行与环境验收状态（2026-12-04）

以下状态区分源码/测试文件、实际命令结果与目标环境验收；不因 migration 文件或候选分支存在而升级。

| 项目 | 当前证据 | 状态 / 边界 |
|---|---|---|
| WBS-CA-02/03 定向测试 | dev@4f8cc2c8、Rust 1.99.1：cargo test -p domain-defect --all-targets -j 4，19 unit + 18 lifecycle passed；4 个 PG 用例因缺 STAR_DEFECT_TEST_DATABASE_URL ignored | CA-02/03 PARTIAL；只支持代码/单测，PG 未运行 |
| Rust 格式检查 | 同候选 rustfmt --edition 2021 --check crates/domain-defect/src/pg_service.rs 通过；全包 fmt 被未修改测试文件格式差异阻塞 | 全包 fmt 未通过/未完成 |
| Clippy / REST | clippy -D warnings 受既有依赖/包内 lint 阻塞；REST contract 未运行，存在当前编译阻塞 | NOT_RUN / BLOCKED；详见 WBS v1.7 |
| CA-03 集成 UT | digest/replay 与授权后续修正已集成；定向单元测试在当前 dev 命令内通过 | PG replay/changed-command NOT_RUN；不表示目标数据库已验收 |
| Migration 与 RLS | 当前 SQL 文件声明 15 张表及对应 ENABLE/FORCE RLS；文件状态不证明目标数据库执行 | PostgreSQL/Neon NOT_RUN |
| Browser / production | 真实授权浏览器 E2E、生产部署、稳定发布证据未提供 | NOT_RUN / NO-GO |
| AC-DI-01～08 | 真实 PG、REST、浏览器、性能与 UAT 条件尚未全部执行 | 全部 NOT_RUN |

---

## §7 已知缺口（显式列，per 缺标比错标）

### 7.0 当前 WBS/源码与验收 crosswalk（2026-12-04）

| WBS / FR | 当前源码或测试证据 | 状态 | 仍需验收 |
|---|---|---|---|
| WBS-CA-01 / FR-DI-
| WBS-CA-02 / FR-DI-020 | 缺失 expected_version 在幂等查询前拒绝；版本匹配/i32 溢出有 4 个单测，dev@4f8cc2c8 测试 19+18 passed、4 PG ignored | PARTIAL | disposable PG 并发/持久化验收 NOT_RUN；AC-DI-03 NOT_RUN |
| WBS-CA-03 / FR-DI-020 | dev@4f8cc2c8 已集成规范化 request digest、stored hash 比较、typed response_body 原回执 replay 与重放授权后续修正；19 unit + 18 lifecycle 测试通过 | PARTIAL | 4 个 PG 测试 ignored，目标 DB 未执行。旧活跃回执最长 24h 可能存结果派生摘要，新摘要下同请求可能在旧行过期前返回 409；目标 DB 是否有旧行未知，需调查兼容/滚动策略，不预设迁移 |
| WBS-CA-04 / FR-DI-001～034 | SRS/BD/DD/WBS 已同步当前证据及状态 | COMPLETE（文档工作） | 不改变 AC 执行状态 |
| WBS-CA-05 / FR-DI-002/006/020 | middleware 每请求只验 JWT 签名、subject/tenant 与可选 DeviceBinding；actor_from_session 复制 claims roles/projects。未找到可复用版本化 Project 授权 currentness owner API；Group API Lane helper/member list 直接查 permission.project_role_binding | OPEN | 建立 owner 当前授权契约并做撤权后下一请求拒绝测试；JWT 验签和直查 SQL不关闭此门 |
| FR-DI-018 | 当前源码用 fixer_id 比较验证者与实际修复者；相关源码/测试存在 | SOURCE PRESENT | 策略确认与 PG/端到端独立验证未运行 |

Migration 源文件声明 15 张表及 RLS；目标 PostgreSQL/Neon 未执行。REST contract、浏览器 E2E、生产和 AC-DI-01～08 均 NOT_RUN；稳定发布 NO-GO。当前源码与定向测试基线 dev@4f8cc2c8。

### 2026-11-24 历史实现状态与部署边界（本节快照不作为现行结论）

本历史小节登记当时候选提交（dev@b1db1c99）的实现状态，不改变前文目标契约；其中未接入结论不覆盖当前源码。现行状态见 §7.0。
判定规则见基本设计 §3.5.2（调用可达 / 物理持久化 / 授权真实 / 数据同源）。

**已具备（代码级）**
- 领域骨架（`crates/domain-defect/src/lib.rs`）：受控状态流转表（9 状态，`Duplicate`/`NoAction` 终态，
  禁止任意状态直接跳 Closed）、租户/Project/能力校验、`fix_version` 字段、独立验证记录、
  幂等去重、`lifecycle_version` 乐观锁；`ActorContext` 改为复用 `star_context` 权威定义
  （`pub use star_context::ActorContext`），不再自造副本。生命周期测试 14/14 通过。
- PG 适配器（`pg_schema.rs` + `pg_service.rs`）：`defect.*` 六表 DDL 常量 + owner 事务适配器
  （设 GUC → 授权校验 → 幂等锁 → 幂等查询 → 写事实 + audit + outbox → 保存幂等回执）。
- REST 路由（`crates/star-api-rest/src/routes/defects.rs`）：6 端点已注册于
  `build_legacy_mirror_routes`（`src/lib.rs:215-220`）；`DefectService` 实现
  `DefectCommandPort`/`DefectQueryPort` 并在 PG/InMemory 间分派。
- 错误映射（`src/error.rs:863-892`）：`From<domain_defect::DefectError> for RestError`
  覆盖 9 个变体。
- Outbox 契约层（`crates/star-api-rest/src/defect_outbox/`）：`contract.rs`（envelope +
  `validate_envelope` + `decide_apply`）、`consumer.rs`（`DefectInboxStore` +
  `InMemoryDefectInbox` + `PgDefectInboxStore` 占位）、`relay.rs`（`BoundedRelay` +
  `RelayBackoffPolicy` + `ProfileSwitchOutcome`）。
- 前端：缺陷页接入统一 `WorkItemDetailDrawer`；jira 风格卡片字段（§3.2.1）；
  团队页 Tab 切换接上 state、供应商保存接 `store.agentSettings`；任务看板为 `/kanban` 第一个标签页。

**未接入（保持 fail-closed）**

| 能力 | 物理证据 | 缺口 |
|---|---|---|
| 六表物理存在 + RLS | `db/migrations/` 无 defect 迁移；`pg_schema.rs` 无 `ROW LEVEL SECURITY`/`CREATE POLICY` | G-11 |
| 幂等回执保真 | `pg_service.rs:687` 幂等命中返回 `build_defect_stub`（空字段）；`request_hash` 绑的是 key 本身而非请求摘要，从不比对 | G-11 |
| 审计不可变 | 无禁 UPDATE/DELETE 的触发器 | G-11 |
| Outbox 可承载 envelope | `defect.outbox` 缺 `event_id`/`stream_id`/`source_sequence`/`correlation_id`/`event_digest`/`schema_version`/`occurred_at` | G-12 |
| PG 服务被实例化 | `routes/defects.rs:149` `DefectService::new(None)` → `pg` 恒 `None` | G-16 |
| 真实会话身份 | `routes/defects.rs:153` `actor_from_headers` 随机 UUID；`auth_layer_stub` 为桩 | G-15 |
| HTTP 状态码区分 | `IntoResponse` 的 code→status 表未登记 `CROSS_TENANT_DENIED`/`CROSS_PROJECT_DENIED`/`INVALID_STATE_TRANSITION`/`IDEMPOTENCY_KEY_USED`/`VERIFICATION_MISMATCH` | G-18 |
| 缺陷创建 kind | 抽屉 `defaultKind`/`lockKind` 未被解构消费；缺陷页只传 `{kind:"new",defaultStatus:"todo"}` → 实际 kind 为 `"task"` | G-13 |
| 缺陷扩展字段来源 | `severity` 恒 `"unknown"`、`actual_result`/`expected_result`/`fix_version` 恒 `undefined`；`GroupWorkItemView`（`groupProjection.tsx:120-140`）不含缺陷扩展字段 | G-14 |
| 验证状态诚实性 | `defect/page.tsx:425` 由 `status === "done"` 反推“已验证” | G-14 |
| 多 Worktree 部分失败 | `defect/page.tsx:138` 单 worktree 失败被 `catch {}` 吞掉 | G-17 |
| 验证独立性（真实 PG） | 内存版已覆盖本人验证/未知修复者/管理员豁免；**真实 PostgreSQL 并发关闭场景未跑**（需 `STAR_PG_ACCEPTANCE=1`） | OPEN |
| `fix_version` 原子性 | `pg_service.rs:324-338` 为独立第二条 UPDATE，与状态 UPDATE 之间存在中间态窗口 | G-19 |
| 单一写入路径 | Lane Backlog / 缺陷页 / 抽屉三处新建均走本地 `store.addWorkItem`，与 `/defects` REST 并行 | G-13 |
| 其余模块整合 | Task 详情 CLI/Agent/取消/恢复/独立验证、AI 通知事件、BI 统计口径统一、设置深链修复 | G-9（Phase E） |

**部署边界**
Vercel 承载 Web 呈现与同源 BFF，业务 Owner 与持久化仍在 Star 侧；缺陷域不部署为
Vercel Function（per §0.1、ADR-STAR-VERCEL-DEPLOY-001 §2）。`defects.rs` 路由部署在
`star-api-rest`（Rust 侧）。

**验收状态**
AC-DI-01～08 全部 `NOT_RUN`。本节不得替代候选提交在真实环境取得的端到端证据。

### 2026-11-23 验收与实现差异

本节记录实现差异，不改变前文目标契约。上一轮 `dev@ddb0b6a6` 验收未通过；后续 `dev@df672de7` 的缺陷页已打开 `WorkItemDetailDrawer`，但创建模式只设置 `defaultStatus`，独立 `defaultKind="bug"` 未由抽屉初始化消费，且创建走本地 `addWorkItem`。缺陷列表对单个 Worktree 读取错误静默继续，扩展字段仍为未知值，不能依据 `done` 显示验证已通过。

`dev@df672de7` 的 `InMemoryDefectService` 新增租户/Project 检查、状态迁移、验证记录和幂等结构，仍为内存实现，默认 audit/outbox 为 Noop；其验证要求当前 `fix_version` 已存在，而该 dev 版本未提供设置修复版本的状态命令。`main@4f54b2c9` 新增状态迁移命令的 `fix_version` 字段与测试文件，尚未在本次文档同步中执行测试，亦不证明该改动已进入 dev 或生产 owner。

该 dev 版本的状态表允许 `PendingVerify → Closed`，需在命令入口确认通过持久化独立验证才能关闭；现有验证独立性检查比较验证者和报告者，尚须按策略校验实际修复者/执行者。以上为代码审阅中发现的后续验收条件，不视为已在生产入口触发。

实现前必须核对并补齐：Bug WorkItem 权威身份和缺陷扩展的事务边界；租户、Project/Lane、Worktree 及身份的实时授权；完整状态/版本校验；独立验证身份、固定版本和证据；持久化审计、幂等与 Outbox；部分失败和草稿恢复。所有 AC-DI-01～08 保持 `NOT_RUN`，直至在固定候选提交与实际部署环境取得对应验收证据。

| # | 缺口 | 状态（2026-11-25 代码核验） |
|---|------|------|
| G-1 | 外部问题系统导入或双向同步（连接授权、许可、字段映射、冲突策略） | ⬜ 本期不做（非缺陷）：全仓 0 引用，已确认不在本期范围 |
| G-2 | 真实 AI provider 接入 | ⬜ 本仓不涉（非缺陷）：`crates/star-llm/` 不在本仓 |
| G-3 | 真实持久化（PostgreSQL writer/API） | ✅ **闭合**（G-11/G-15/G-16 三个子项均已闭合，见下） |
| G-4 | 工作流策略版本化 UI 配置 | ⬜ **仍未做**：`defect_workflow_strategy` 全仓 0 引用；需先定策略模型再出 UI |
| G-5 | 桌面/窄屏/缩放/键盘/屏幕阅读器验收 | 🟡 **部分闭合**：缺陷页已有 10 项前端测试（三态渲染/降级/部分失败/写入路径）；**辅助技术实测与真实浏览器 E2E 未做** |
| G-6 | Tab 感知跳转消费逻辑 | ✅ **闭合**：`GuardedLink` 消费 `targetTab`（拼 `?tab=` + `router.push`）；新增 `ShortcutButtons.tsx` 提供**渲染位**（此前 shortcutButtons 只在 store、无 UI）+ 4 项测试 |
| G-7 | AI 数据出站与模型 profile | ⬜ **仍未做**：`model_profile` 全仓 0 引用；依赖 G-2 的 provider 接入 |
| G-8 | 审计/Outbox 投递端（消费者） | ✅ **闭合**：`PgDefectInboxStore` 真实实现（inbox 行 + 投影 + 游标同事务提交，冲突/缺口 → 挂起 fail-closed）；`OutboxRelay` + `run_relay_worker` 在 `main.rs` 启动（有 PG 才启动，无 PG 显式告警） |
| G-9 | Lane Backlog / Sprint / 独立看板入口收敛 | 🟡 **部分闭合**：Sprint Backlog quick-add 已改走 owner 创建命令（失败显式报错不落本地）；**Lane Backlog 与独立看板入口仍各有其路径** |
| G-10 | 缺陷扩展字段与验证结论的真实来源 | ✅ **闭合**（随 G-14） |
| G-11 | `defect.*` 物理迁移文件、RLS 与不可变触发器 | ✅ **闭合**：`db/migrations/2026-11-25-defect-domain-phase-a.sql`（15 表全 `ENABLE`+`FORCE` RLS + tenant 策略 + 审计禁改触发器）；`pg_schema.rs` 与迁移逐表逐列一致（脚本核验 15/15） |
| G-12 | `defect.outbox` 增补 envelope 物理列 | ✅ **闭合**：迁移与 `pg_schema.rs` 均补 `stream_id`/`source_sequence`/`event_id`/`schema_version`/`correlation_id`/`event_digest`(32B CHECK)/`occurred_at` + `(stream_id,source_sequence)` 唯一约束；写入端 `emit_defect_outbox` 同事务写全列 |
| G-13 | 缺陷新建统一走 owner 写入路径 | ✅ **闭合**：抽屉新增 `onCreate` 接管回调；缺陷页 → `POST /api/v1/defects`（带幂等键）+ 回执刷新；`defaultKind`/`lockKind` 已解构，锁定时 Kind 只读 |
| G-14 | 缺陷扩展字段与验证状态接真实来源 | ✅ **闭合**：删除 `status==="done"` → "已验证" 反推，改用 `latest_verification`；三态渲染（值/未填写/未接入）+ 来源不可用横幅 |
| G-15 | REST 路由使用真实会话身份 | ✅ **闭合**：`VerifiedDefectActor` extractor（fail-closed，缺已验证会话 → 401，无 header 兜底、不生成随机 UUID）；路由改挂真实 JWT middleware |
| G-16 | `DefectService` 注入真实 `PgPool` | ✅ **闭合**：`STAR_DEFECT_DATABASE_URL` / `DATABASE_URL` → `connect_lazy`；无池时显式降级并在响应标注 `degraded` + `degradation_reason` |
| G-17 | 多 Worktree 部分失败显式化 | ✅ **闭合**：逐 worktree 结果回执（成功/失败范围/原因）进 UI，失败 worktree 可见，局部结果不标为完整 |
| G-18 | 缺陷错误码 → HTTP 状态码映射 | ✅ **闭合**：5 码全登记（`CROSS_TENANT_DENIED`/`CROSS_PROJECT_DENIED`→403、`INVALID_STATE_TRANSITION`/`IDEMPOTENCY_KEY_USED`→409、`VERIFICATION_MISMATCH`→422）+ 5 项契约测试 |
| G-19 | `fix_version` 与状态流转同语句原子写 | ✅ **闭合**：合并为单条 `UPDATE ... SET status, lifecycle_version, fix_version=COALESCE(...)` |
| G-20 | 验证独立性按实际修复者/执行者校验 | ✅ **闭合**：`Defect.fixer_id` 由进入 in_progress 的会话声明（缺省 = 经办人，仅管理员可代记，pending_verify 后冻结）；判据改为 `fixer_id`。身份未知时非管理员一律拒绝（不再回落报告人放行），管理员豁免须非空 `exemption_reason` 并写入审计 |
| G-21 | 缺陷域自有 4 表缺 DDL | ✅ **闭合**：迁移补 `defect.field_values`/`relations`/`comments`/`drafts`（含 `expires_at` TTL） |
| G-22 | `defect_status_event` 无独立表 | ✅ **闭合**（按 D-DI-05 推荐）：独立建表 `defect.status_events`（11 列，Append-only） |
| G-23 | 5 张外部 owner 表的协作契约未定 | ⬜ **仍未做**：属外部 owner，需逐表确认版本化契约与授权范围；本专题不自行建表 |
| G-24 | W 类表 retention 未定义 | ✅ **闭合**：`defect.drafts` 含 `expires_at`（默认 7 天）+ payload 1MiB 上限 CHECK；清理策略随表定义落地 |
| G-25 | `transition` 可直接置 `closed` 绕过验证 | ✅ **闭合**：PG 与 InMemory 两条路径在 `transition` 入口校验"须有通过的独立验证且 fix_version 匹配"，否则返回 `VerificationMismatch` |
| G-26 | 字段可写性策略与枚举↔PG 映射测试缺失 | 🟡 **部分闭合**：枚举↔PG 映射已有 9 项 UT（未知值不静默降级）；**字段可写性策略仍未实现**（`FieldDefinition`/`FieldValue` 类型尚不存在） |

### 7.0.1 缺口闭合汇总（2026-11-25）

| 类别 | 数量 | 编号 |
|---|---|---|
| ✅ 完全闭合 | 18 | G-3、G-6、G-8、G-10、G-11、G-12、G-13、G-14、G-15、G-16、G-17、G-18、G-19、G-20、G-21、G-22、G-24、G-25 |
| 🟡 部分闭合 | 3 | G-5、G-9、G-26 |
| ⬜ 仍未做/非本期 | 5 | G-1、G-2（本期范围外）、G-4、G-7、G-23（需外部决策或依赖） |
| **合计** | **26** | — |

> **闭合 ≠ 验收通过**：以上是**代码层缺口**的关闭状态。
> AC-DI-01～08 的受理条件仍需真实 PostgreSQL + 真实浏览器 E2E 执行，
> 全部维持 `NOT_RUN`（per §6.3 测试阶梯的实测执行率）。

---

## §7.1 历史守门关系自审（2026-11-24）

| 守门 | 跟缺陷域详细设计的联动 |
|---|---|
| **#1 实证 / 禁回溯叙事** | §7 只登记候选 `dev@b1db1c99` 的物理事实；`dev@ddb0b6a6` / `dev@df672de7` / `main@4f54b2c9` 的历史结论分列于 §7 的历史小节 |
| **#5 env 安全** | 缺陷域不读进程 env 取凭据；模型 provider 凭据走 KMS，缺陷域只持 provider/profile 版本引用 |
| **#9 子代理 dispatch / git 实证** | §1.0 / §2.1.1 / §3.2.2～§3.2.4 每条判定附 `文件:行号`，可用 `git grep` 复现 |
| **#10 代签 author=Ulysses** | §8 签字栏按一人公司编制记代签 |
| **#11 缺标比错标** | §7 缺口表 26 项（G-1～G-26），每项含可验证关闭条件；代码存在但未接线者一律记"未接线" |
| **#12 commit-time docs 同步** | 本 DD 与 SRS/BD/WBS 同 commit 落档；追踪表编号口径一致 |
| **#13 T/M 横展** | §4.4 13 表 W/T/M 100% 覆蓋自審表，主分类单计无混合，DDL/迁移/RLS 逐列登记 |
| **#14 v4 Mavis 永久代签** | §8 签字栏按代签流程记录，不虚构真人签字 |

## §7.2 历史 SRS + BD 对齐自审（2026-11-24）

| 对齐维度 | SRS 锚点 | BD 锚点 | DD 锚点 | 结论 |
|---|---|---|---|---|
| 业务目标 | §1.1.1 BR-DI-01～06 | §3.4.1 追踪矩阵 BR 列 | §2.3 追踪表 BR 缺列（以 FR 为主） | ✅ BR 全覆盖（BD 侧） |
| 功能要件 | §3 FR-DI-001～034 | §3.4.1 34 行 | §2.3 34 行 | ✅ 34/34，编号一致无缺号 |
| 非功能要件 | §6 NFR-DI-01～10 | §5 非功能设计 | §6.3 PT/UAT 阶 | ✅ 10/10，PT/UAT 阶未执行已登记 |
| 数据模型 | §5.1 逻辑数据清单 | §2 + §2.1 W/T/M | §0 + §4.2 + §4.3 + §4.4 | ⚠️ 逻辑清单 13 表全覆盖，物理 DDL 仅 6/13（G-21/G-22/G-23） |
| 接口契约 | §5.2 接口与授权 | §3.2 接口契约摘要 | §1.0 已接线 + §1.0.1 目标 | ⚠️ 契约一致；已接线 6 条但均走内存（G-16） |
| 画面 | §4 画面与操作要件 | §1 逻辑上下文 | §3.2～§3.2.4 | ✅ 映射完整，扩展字段来源未接线（G-14） |
| 状态流转 | §2.1 默认分级和流转条件 | §3.5 判定 | §2.2 状态机 + §2.2.3 不变量 | ⚠️ 流转表一致；`closed` 前置校验缺（G-25） |
| 验收条件 | §7 AC-DI-01～08 | §3.4 验收列 | §6 测试钩子 + §6.3 5 阶梯 | ✅ 8/8 有测试设计，**实际执行 0** → AC 维持 NOT_RUN |
| 制约/前提/依存 | §8.1～§8.3 | §3.5 判定规则 | §2.1.1 差异表 + §7 缺口表 | ✅ 全部落为可验证缺口 |
| 决策点 | §8.5 D-DI-01～04 | §5.2 D-DI-01～06 | §2.2 T-10/§4.3 引用 | ✅ 编号一致，DD 增补依赖 D-DI-05/06 |

**历史自审结论（2026-11-24）**：此结论仅代表当时的编号、追踪和契约状态；当前差异与验收门见 §7.0 和 WBS v1.7。

## §8 签字栏 (Sign-off)

| 角色 | 姓名 | 状态 | 日期 |
|---|---|---|---|
| 修订人 (author) | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手 | ✅ 2026-11-24 JST | 2026-11-24 JST |
| 审批 (架构师) | 架构师 (Mavis 接手 agent per DEC-008) | ✅ 2026-11-24 JST | 2026-11-24 JST |
| QA Lead | 未到位（per DEC-008 一人公司编制） | ⏳ 待人到位后追溯 | — |
| 実装担当 | 未到位 | ⏳ 待人到位后追溯 | — |

> 签字栏不代表验收通过；验收状态以 SRS §7 AC 表的 `NOT_RUN` 登记为准。

---


## 修订历史

| 日期 | 版本 | 内容 |
|------|------|------|
| 2026-11-22 | v1.0 | 建立智能缺陷管理详细设计：实体与版本、API 契约、Project owner 事务、前端模块映射、数据库 DDL、前端代码片段、测试钩子与验收映射、已知缺口 |
| 2026-11-23 | v1.1 | 对照 dev 与 main 的实际缺陷实现和上一轮验收，登记未闭环接口与证据限制。 |
| 2026-11-24 | v1.2 | 对齐 SRS 2026-11-24 现行适用说明；新增 §0.1 部署边界（Vercel 仅 Web/BFF）、§2.1 缺陷 Owner 事务、§3.2.1 jira 风格卡片字段、§3.3 团队页、§4.1 `defect.*` 物理 DDL；登记 G-8～G-10 与实现状态。 |
| 2026-11-24 | v1.3 | 按物理事实核对更新：§0 实体表补 envelope/幂等回执/审计触发器的目标身份差异；§1.0 登记已接线 REST 契约与诚实边界、§1.0.1 保留目标契约；§2.1.1 增补 owner 事务与物理实现的逐条差异表；§3.2.2～§3.2.4 新增扩展字段真实来源与三态渲染、kind 锁定、多 Worktree 部分失败契约；§4.2 增补目标物理 DDL（迁移文件内容，含 RLS 与 Outbox envelope 列）；§6.1/§6.2 登记已有测试证据与缺口；§7 新增缺口 G-11～G-20。 |
| 2026-11-24 | v1.4 | 按 IPA SEC 標準 詳細設計書 模板补齐：头部 IPA 模板声明 + 守门基线 + 改訂人/承認/日付/受众/対象範囲/対象バージョン/適用プラットフォーム/設計 5 維；新增 §-1 文書情報 表；新增 §2.2 状態遷移設計（状态机全图 + 15 条迁移表 + 6 条不变量）；新增 §2.3 詳細追跡表（34 FR → DD 章节 → 物理位置 → 缺口，覆盖 100%）；新增 §4.3 数据表分流（13 表 → 本 DD 覆盖范围）；新增 §4.4 W/T/M 横展 100% 覆蓋自審；新增 §6.3 テスト設計 5 階梯（UT 8 + IT 7 + E2E 5 + PT 4 + UAT 4，含执行率自审）；新增 §7.1 跟现有守门关系表；新增 §7.2 跟 SRS + BD 对齐自審表；新增 §8 签字栏；§7 新增缺口 G-21～G-26。AC-DI-01～08 维持 NOT_RUN。 |
| 2026-11-24 | v1.5 | IPA 自审第二轮补齐：新增 §0.2 制約・前提・依存（詳細設計级，11 项）；新增 §0.3 决策点 D-DI-01～06（详细设计级，与 SRS §8.5 / BD §5.2 同编号同推荐项）；§2.3 追踪表增加 BR 列，形成 FR → BR → DD 章节 → 物理位置 → 缺口完整链路；§4.4 W/T/M 自審表补齐 `defect_status_event` 与 3 张辅助表的分流行。版本号与头部声明同步升 v1.5，配套 SRS 升 v1.4、BD 升 v1.6。AC-DI-01～08 维持 NOT_RUN。 |
| 2026-11-25 | v1.6 | 缺口补缺后同步：§7 缺口表按代码核验结果逐条重写（18 完全闭合 / 3 部分闭合 / 5 仍未做或非本期），每条附闭合证据；新增 §7.0.1 缺口闭合汇总；§4.2 目标 DDL 与 `db/migrations/2026-11-25-defect-domain-phase-a.sql` 对齐（15 表，含 4 张通知 Inbox 表 + `fixer_id` 列）；§2.2 T-10 标注关闭前置校验已落地；§2.3 追踪表 G-11～G-26 的物理位置与缺口状态同步。版本号与头部声明同步升 v1.6，配套 SRS 升 v1.5、BD 升 v1.7。**AC-DI-01～08 维持 NOT_RUN**（缺口闭合是代码层事实，受理仍需真实 PG + 浏览器 E2E）；稳定版维持 NO-GO。 |
| 2026-12-04 | v1.7 | 以 dev@4f8cc2c8 核对当前源码；新增 CA/WBS 当前 crosswalk、当前测试/环境验收状态与 2026-11 历史快照标记；记录 CA03 digest、typed receipt replay、授权后续修正已集成，19+18 定向测试通过、4 PG ignored，并保留旧回执摘要兼容风险。AC 全部 NOT_RUN，稳定发布 NO-GO。 |
