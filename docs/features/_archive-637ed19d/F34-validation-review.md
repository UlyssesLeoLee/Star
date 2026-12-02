# F34 验证与评审

> 状态摘要: 验证侧已有 `domain-validation` 内存领域实现（ValidationResult、AcceptanceCoverage、ValidationPolicy、ValidationOverride 及部分不变量），但生产路径中没有任何入口写入 ValidationResult，四重门与 READY_FOR_REVIEW 门禁未接线，`/validation` 与 `/review` 页面只渲染内存或 mock 数据。评审侧仅 SCM PR review（request、list、decide）已接入 REST；ReviewRecord 领域对象（SelfReview / CrossReview / AgentAssistedReview）未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- AI 或 Agent 的"完成"不以自我报告成立。完成条件为 `ValidationPassed && AcceptanceCoverage==100 && FeedbackResolved && GateApproved` 四重门（docs/specs/domain-validation-spec.md §3 INV-VL-01/02；docs/requirements.md:991-998 §27.3）。
- 每个 ValidationResult 必须携带证据引用，证据不得由 Agent 自报；Object Storage Key 必须带 tenant_id 前缀（INV-VL-04、INV-VL-08）。
- 将 Acceptance Criteria 映射到 ValidationEvidence，派生覆盖率（docs/requirements.md:987-989 §27.2）。
- 评审以 ReviewRecord 为一等对象，区分 SelfReview、CrossReview、AgentAssistedReview；CrossReview 要求 Reviewer 与 Author 不同（docs/requirements.md:1000-1035 §27.4-27.5；RVW-001/002）。

### 1.2 范围

范围内:

- `crates/domain-validation`（实体、端口、不变量、内存服务、事件）。
- `crates/domain-scm` 中的 PR Review 部分（`ReviewState`、`Review`、`request_review`、`list_reviews_for_pr`、`decide_review`）。
- `crates/star-api-rest` 的 `validations`、`submissions`、`reviews` 路由。
- `crates/star-mcp` 的 `run_validation`、`request_review`、`submit` 工具及 `validation://` 资源。
- `frontend/src/app/(app)/review/page.tsx`、`frontend/src/app/validation/page.tsx`，以及 `frontend/src/app/api/validation/results/route.ts` 和 `frontend/src/mocks/` 下的验证 mock。

范围外:

- Build、Test 的实际执行（由 Local Runtime 或 CI 触发，docs/specs/domain-validation-spec.md §1）。
- WorkItem、Worktree 状态机（分别归 domain-work-item、domain-worktree；本功能只定义其门禁接口）。
- DesignArtifact、IncidentRecord 的专属页面（本功能只引用其评审与守卫函数）。
- Feedback 状态机（归 domain-feedback）。

## 2. 用户与场景

角色:

- Developer、project_admin、tenant_admin：查看、Override、创建 Policy、提交评审请求。
- service_internal（CI、Local Runtime 服务身份）：提交 ValidationResult、变更状态。
- AgentSession：产出完成声明（is_ai_complete_claim），不得自我放行。
- Reviewer：对 PR 或 ChangeSet 做 Approve、RequestChanges 或 Comment 裁决。

主要场景:

| 场景 | 说明 |
|---|---|
| S1 | CI 提交校验结果并附日志引用，状态由 Running 迁移到 Passed 或 Failed |
| S2 | 查看 WorkItem 的 AcceptanceCriteria 覆盖率，判断是否可进入 READY_FOR_REVIEW |
| S3 | 人类对失败的 ValidationResult 执行 Override，并留下理由与审批人 |
| S4 | 作者发起 PR 评审请求，Reviewer 裁决，裁决不可重复提交 |
| S5 | 在 `/review` 按状态查看 ReviewRecord 列表，IN_PROGRESS 置顶 |
| S6 | 在 `/validation` 查看校验用例的结果、覆盖率与关联 WorkItem |

## 3. 需求

优先级说明：源文档标注为 P0 的需求沿用 P0（VAL-001、RVW-001/002）；其余由本文档按依赖顺序标注为 P1 或 P2，并在 §8 说明。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-34-01 | ValidationResult 提交时必须带非空日志证据引用（INV-VL-04） | P0 | 🟡 | 领域校验 `crates/domain-validation/src/service.rs:143-148`；生产无调用方（见 §5 行 11） |
| FR-34-02 | ValidationKind 包含 SOW 7 类与 3 类附加 | P0 | ✅ | `crates/domain-validation/src/value_object.rs:30-64` |
| FR-34-03 | ValidationStatus 状态机严格迁移（INV-VL-03） | P0 | 🟡 | 代码 5 状态 `value_object.rs:118-129`、迁移表 `value_object.rs:169-191`；设计 6 状态含 ERRORED（docs/basic-design.md:3710-3724） |
| FR-34-04 | AI 自我声明完成不构成完成（INV-VL-01） | P0 | 🟡 | 单维检查 `invariants.rs:18-39`；通过路径被封死，见 §4.4 |
| FR-34-05 | 四重门在 READY_FOR_REVIEW 前统一校验 | P0 | ⬜ | 无调用方：`invariants.rs:45-48` 为占位；`crates/domain-worktree/src/lib.rs:111` 仅为枚举标签；`crates/star-mcp/src/tools/submit.rs:285` 为写死的 OK |
| FR-34-06 | AcceptanceCoverage 派生与 100% 判定（INV-VL-05） | P0 | 🟡 | 实体 `entity.rs:98-145`；服务 `service.rs:338-428`、`service.rs:628-667`；无 REST 路由；`invariants.rs:92-102` 无调用方 |
| FR-34-07 | AcceptanceCoverage 四种状态 Covered / Partial / Uncovered / Disputed | P1 | 🟡 | 类型 `value_object.rs:263-272`；服务仅产生 Covered 与 Uncovered，`service.rs:382-386` |
| FR-34-08 | AC 关联时校验 WorkItem 与 Project 归属（VL-007） | P1 | 🟡 | 仅校验 tenant 与 Passed 状态，`service.rs:343-358`；未比对 `cmd.work_item_id` 与 `ValidationResult.work_item_id` |
| FR-34-09 | 证据 storage_ref 必须带 tenant_id 前缀（INV-VL-08） | P0 | ✅ | `invariants.rs:146-157`；`service.rs:504-517`；`crates/domain-validation/tests/integration_test.rs:430` |
| FR-34-10 | 证据下载为短期预签名 URL（Object Storage） | P1 | 🟡 | `service.rs:621-625` 返回 `https://signed.example.com/...` 的假 URL |
| FR-34-11 | Override 仅限人类，并写审计事件（INV-VL-06） | P0 | 🟡 | `service.rs:286-336`；检查只排除 service_internal，`invariants.rs:108-120`；未检查 `is_agent_session`（`crates/star-context/src/actor.rs:82`） |
| FR-34-12 | Override 改变校验结果的门禁状态 | P1 | 🟡 | Override 只写入 `overrides` 并发事件（`service.rs:319-334`），不修改 ValidationResult 状态 |
| FR-34-13 | ValidationPolicy 创建，默认 allow_ai_self_claim=false（INV-VL-09） | P1 | 🟡 | `service.rs:525-553`；`invariants.rs:164-174`；仅领域层，无 REST 或 MCP 入口 |
| FR-34-14 | ValidationPolicy 的 required_kinds、policy_required、override_allow 参与门禁判定 | P1 | ⬜ | 字段存储但不参与判定：`entity.rs:160-168`、`entity.rs:177-179`（helper 无调用）、`service.rs:174` |
| FR-34-15 | ValidationFailed 自动产生 P0 Feedback 请求 | P0 | 🟡 | 事件产生 `service.rs:255-279`，优先级写死为 0（`service.rs:276`）；无 domain-feedback 消费者 |
| FR-34-16 | 领域事件按 subject 发布到消息总线 | P1 | 🟡 | subject 字符串 `event.rs:125-131`；传输为进程内 `mpsc::UnboundedSender`，`service.rs:54`、`service.rs:196`；无 NATS 或 outbox 接线 |
| FR-34-17 | 跨 tenant 访问拒绝（INV-VL-07） | P0 | ✅ | `service.rs:101-106`、`service.rs:602-604`；`integration_test.rs:310`、`integration_test.rs:330` |
| FR-34-18 | 权限字符串与角色门禁（validation:read、validation:override、validation_policy:*；submit_result 限 service_internal） | P1 | ⬜ | `value_object.rs:284-291` 仅定义角色常量；`invariants.rs:112` 之外无角色判定；`service.rs:135-140` 仅校验 tenant |
| FR-34-19 | 验证 REST 接口（列表、详情、提交、Override、coverage、policy、证据） | P1 | 🟡 | 仅 `POST /api/v1/validations`，`crates/star-api-rest/src/lib.rs:265`，`routes/validations.rs:35-108`；其余端点在 `docs/api-design.md:1037-1052` 中设计但无路由 |
| FR-34-20 | 校验结果由 CI 或 Local Runtime 写入（Service-Internal 提交端点） | P0 | ⬜ | 无生产调用 `submit_result`（仅测试：`crates/domain-validation/tests/integration_test.rs:67` 等） |
| FR-34-21 | 提交门禁汇总：按工作项或 worktree 判定是否可提交 | P1 | 🟡 | MCP `submit` step 5 计算 `validation_passed = failed == 0 && passed > 0`，`crates/star-mcp/src/tools/submit.rs:187-215`；REST `submissions` 只读列出，`routes/submissions.rs:38-81` |
| FR-34-22 | `validation://{id}` MCP 资源返回真实校验数据 | P2 | 🟡 | 硬编码 `result: "pass"`，`crates/star-mcp/src/handlers/validation.rs:28-37`；注册于 `handlers/mod.rs:74` |
| FR-34-23 | `/validation` 页面展示校验用例列表与汇总 | P2 | 🟡 | `frontend/src/app/validation/page.tsx:9-70`；数据源为空数组，见 §4.7.2 |
| FR-34-24 | ReviewRecord 领域对象（Kind、Status、Decision、Findings、Evidence） | P0 | ⬜ | docs/requirements.md:1002-1018 设计；`crates/` 下无 ReviewRecord 类型（grep 无结果） |
| FR-34-25 | SelfReview 与 CrossReview 区分，CrossReview 的 Reviewer ≠ Author（RVW-002，Segregation of Duties） | P0 | ⬜ | `crates/domain-scm/src/lib.rs:1539-1596` 不比对 PR 作者与 reviewer，`Review` 无 Kind 字段（`lib.rs:951-970`） |
| FR-34-26 | PR 评审请求与裁决（reviewer 本人裁决，不可重复） | P1 | ✅ | `lib.rs:1539-1596`、`lib.rs:1692-1729`（`lib.rs:1713-1723`）；REST `routes/reviews.rs:93-99`、`routes/reviews.rs:183-190`、`routes/reviews.rs:222-227`；测试 `crates/star-api-rest/tests/scm_endpoints.rs:358`、`scm_endpoints.rs:589` |
| FR-34-27 | PR 评审列表按 Project 成员资格过滤（INV-SCM-04） | P1 | ✅ | `lib.rs:1632-1664`；测试 `scm_endpoints.rs:517`、`scm_endpoints.rs:554-585`（outsider 403） |
| FR-34-28 | `/review` 落地页：ReviewRecord 按 Status 分组，IN_PROGRESS 置顶 | P1 | 🟡 | 分组渲染 `frontend/src/app/(app)/review/page.tsx:106-177`；数据为 `MOCK_REVIEWS`（`review/page.tsx:37-102`）；设计 `docs/frontend/design/ui-3pane-arch.md:94` |
| FR-34-29 | AgentAssistedReview：AgentSession 作为 Reviewer，只读审查并产出 Finding 与 ValidationResult | P2 | ⬜ | docs/requirements.md:1027-1035；代码无 AgentAssisted 类型（仅 `review/page.tsx:20`、`review/page.tsx:81` 的前端 mock） |
| FR-34-30 | ReviewRecord 完成后产生 ValidationResult(Type=Review) 并挂接证据链 | P1 | ⬜ | docs/requirements.md:1024；`ValidationKind::Review` 存在（`value_object.rs:48-49`）但无生产者 |
| FR-34-31 | 测试层级 Level 维度（REQ-TST-001/002） | P2 | 🟡 | 前端 schema `frontend/src/mocks/schemas/validation.ts:64-80`；mock 数据为空（`frontend/src/mocks/data/validation.ts:10`）；后端 `ValidationResult` 无 level 字段（`entity.rs:23-54`） |
| FR-34-32 | DesignArtifact 评审决定（Approve、RequestChanges） | P2 | 🟡 | 仅 mock：`frontend/src/mocks/handlers/design-artifacts.ts:189-200`；后端 ⬜ |
| FR-34-33 | READY_FOR_REVIEW 前守卫：所有 DesignArtifact 已批准 | P1 | ⬜ | 纯函数 `frontend/src/lib/workitem-guard.ts:64` 无页面或 API 调用方 |
| FR-34-34 | validation 与 review 数据持久化（PostgreSQL schema、RLS） | P0 | ⬜ | 设计 `docs/data-design.md:4107-4272`、`docs/data-design/ipa-detail/tables/validation_validation_result.md`；`db/migrations` 无 validation schema 建表语句 |

## 4. 设计

### 4.1 概念模型

- ValidationResult（聚合根）：一次校验执行的结果，关联 WorkItem、Worktree、AgentSession、ChangeSet、Commit、Policy。
- ValidationEvidence（子实体）：证据引用，`storage_ref` 指向 Object Storage。
- AcceptanceCriterion 与 AcceptanceCoverage：AC 到 ValidationResult 的映射，派生覆盖状态。
- ValidationPolicy（聚合根）：必需与可选 kind、阈值、是否允许 AI 自报、是否允许 Override。
- ValidationOverride（实体）：人类对某次失败结果的放行记录，含理由与审批人。
- ReviewRecord（设计，未实现）：Target（ChangeSet 或 DesignArtifact）、Kind、Author、Reviewer、Checklist、Findings、Status、Decision、Evidence（docs/requirements.md:1004-1017）。
- PR Review（已实现，SCM 域）：`Review` 绑定 PullRequest，状态为 Pending、Approved、ChangesRequested、Commented（`crates/domain-scm/src/lib.rs:334-343`）。

ReviewRecord 与 PR Review 是两个概念：前者是设计中的统一评审对象，后者是 SCM 已有的 PR 评审。现有代码只有后者。

### 4.2 数据模型

领域实体（代码）：

| 实体 | 代码字段 | 设计依据 | 状态 |
|---|---|---|---|
| ValidationResult | 22 个字段：`id`、`tenant_id`、`project_id`、`work_item_id`、`worktree_id`、`agent_session_id`、`change_set_id`、`commit_id`、`triggered_by`、`triggered_by_id`、`kind`、`status`、`started_at`、`completed_at`、`failure_summary`、`log_excerpt_ref`、`evidence_ids`、`policy_id`、`policy_required`、`is_ai_complete_claim`、`created_at`、`updated_at`（`crates/domain-validation/src/entity.rs:24-54`）；`FIELD_COUNT` 常量为 19（`entity.rs:58`） | docs/data-design.md:4114，表 T90 | 🟡：字段与常量不一致；status 为 5 值 |
| ValidationEvidence | `entity.rs:75-86`（9 字段，常量 9 一致） | data-design §4.24.2 | 🟡 |
| AcceptanceCoverage | `entity.rs:98-110`（10 字段，常量 10 一致）；含 `validation_result_ids`、`coverage_status`、`human_acknowledged_by` | data-design §4.24.3（含 `review_finding_ids`） | 🟡：缺 `review_finding_ids` |
| ValidationPolicy | `entity.rs:154-171`（11 字段；`FIELD_COUNT` 常量为 9，`entity.rs:174`） | data-design §4.24.4 | 🟡：字段与常量不一致 |
| ValidationOverride | `entity.rs:188-195`（6 字段，常量 6 一致） | spec §2 | 🟡 |
| ReviewRecord | 无 | docs/requirements.md:1004-1017 | ⬜ |
| PR Review | `Review` 9 字段（`crates/domain-scm/src/lib.rs:951-970`，常量 9） | docs/data-design/ipa-detail/tables/scm_review.md（T59） | 🟡：状态集合不同，见 §6 |

字段计数的单元测试只断言常量（`crates/domain-validation/src/lib.rs:126-132`），不对结构体字段数做校验，因此不一致未被发现。

持久化: 当前全部为 `InMemoryValidationService` 中的 HashMap（`service.rs:45-55`），没有 SQL 实现。设计要求 `validation` schema 启用 RLS，`storage_ref` 带 tenant_id 前缀（data-design.md:4112）。

### 4.3 接口

REST（实际挂载路径为 `/api/v1`）：

| 接口 | 位置 | 设计来源 | 状态 |
|---|---|---|---|
| `POST /api/v1/validations` | `routes/validations.rs:35-108`；挂载 `lib.rs:265`，经 `lib.rs:182` 嵌套 | api-design §3.25 的 `POST /v1/validation-results`（路径与语义不同） | 🟡：只按 kinds 列结果，不执行校验；无鉴权 |
| `POST /api/v1/submissions` | `routes/submissions.rs:38-81`；`lib.rs:267` | 无直接设计 | 🟡：只读汇总，kind 固定为 Build（`submissions.rs:54`） |
| `POST /api/v1/reviews` | `routes/reviews.rs:93-99`；`routes/reviews.rs:222-227`（生产）；`lib.rs:264`（兼容，无鉴权） | docs/requirements.md:1000-1035 | ✅（PR review）；重复注册见 §6 |
| `GET /api/v1/reviews?mr_id=` | `routes/reviews.rs:152-158` | — | ✅ |
| `POST /api/v1/reviews/{id}/decision` | `routes/reviews.rs:183-190`、`routes/reviews.rs:225` | — | ✅ |
| `GET /v1/validation-results`、`GET /{id}`、`GET /{id}/evidence`、`POST /{id}:override`、`GET /v1/work-items/{id}/acceptance-coverage`、`GET|POST /v1/validation-policies`、`POST .../acceptance-criteria/{ac_id}/link`、`POST /{id}/evidence` | 无 | docs/api-design.md:1041-1050 | ⬜ |

MCP:

| 接口 | 位置 | 状态 |
|---|---|---|
| `run_validation` | 定义 `crates/star-mcp/src/transport.rs:225-234`（描述仍写 "mock"，见 §6）；分发 `transport.rs:367`；实现 `tools/run_validation.rs:53-135` | 🟡：只列结果 |
| `request_review` | 定义 `transport.rs:214-224`；分发 `transport.rs:366`；实现 `tools/request_review.rs:49-99`，调用 `domain-scm` | ✅（经 domain-scm） |
| `submit` | `tools/submit.rs`，step 5 `:187-215`，最终状态 `:289-292` | 🟡 |
| `validation://{id}` 资源 | `handlers/validation.rs:20-41`；注册 `handlers/mod.rs:74` | 🟡：硬编码 mock |

Rust 端口（设计来源：docs/specs/domain-validation-spec.md §4）:

| 端口 | 方法 | 位置 | 状态 |
|---|---|---|---|
| ValidationCommandPort | `submit_result`、`mark_status`、`override_result`、`link_to_acceptance_criterion`、`link_evidence`、`add_evidence`、`create_policy`（7 个） | `crates/domain-validation/src/port.rs:123-173` | 🟡：spec 为 4 个，代码多 3 个 |
| ValidationQueryPort | `list_results`、`get_result`、`get_evidence_url`、`get_acceptance_coverage`、`list_policies`、`list_evidence`（6 个） | `port.rs:181-211` | 🟡 |
| ValidationRepository | 仓储接口 | `port.rs:218-267` | 🟡：仅内存实现 |
| 实现 | `InMemoryValidationService` | `service.rs:45-55` | 🟡 |

事件: `ValidationEvent` 枚举含 Submitted、Passed、Failed、Overridden、CoverageAchieved、FeedbackRequired、EvidenceLinked、AcceptanceCoverageLinked（`crates/domain-validation/src/event.rs:113-121`）。subject 字符串见 `event.rs:125-131`。事件经 mpsc 发出（`service.rs:196`、`service.rs:253`）。无消费者：domain-feedback 不引用 domain-validation，domain-notification 只定义同名枚举值（`crates/domain-notification/src/lib.rs:58`、`lib.rs:102`）。

错误: `ValidationError` 6 个变体（`crates/domain-validation/src/error.rs:5-20`）；code 字符串为 `VL_*`（`error.rs:23-33`）。REST 映射见 `crates/star-api-rest/src/error.rs:219-237`。设计错误码为 `VL-001` 到 `VL-007`（docs/specs/domain-validation-spec.md §8），未采用。

前端:

| 接口 | 位置 | 状态 |
|---|---|---|
| `GET /api/validation/results` | `frontend/src/app/api/validation/results/route.ts:14-16`，返回 `MOCK_VALIDATION_RESULTS`（空数组，`frontend/src/mocks/data/validation.ts:10`） | 🟡 |
| `POST /api/validation/results` | `route.ts:18-21`，回显 body，不持久化 | 🟡 |
| MSW `GET /api/validation/results`、`GET /api/validation/coverage/:id`、`POST /api/validation/results` | `frontend/src/mocks/handlers/validation.ts:61-110`；`maybeReal` 短路 `validation.ts:38-41` | 🟡：coverage 因数据为空恒返回 404（`validation.ts:92-97`） |

### 4.4 状态机与关键流程

ValidationResult 状态（代码）：

```
PENDING --> RUNNING --> PASSED | FAILED
PENDING --> SKIPPED | PASSED | FAILED   （代码允许，见 value_object.rs:182-185）
RUNNING --> SKIPPED
终态 (PASSED / FAILED / SKIPPED) 不可迁出
```

- 代码：`crates/domain-validation/src/value_object.rs:169-191`。
- 设计（docs/basic-design.md:3710-3724，A.5）：PENDING → RUNNING；RUNNING → PASSED / FAILED / ERRORED；PENDING → SKIPPED。ERRORED 为终态，代码中不存在。

关键流程（代码现状）:

1. submit_result（`service.rs:135-198`）：校验 tenant；`log_excerpt_ref` 为空则拒绝；创建为 Pending；发 Submitted 事件。
2. mark_status（`service.rs:200-284`）：`check_status_transition` 在变更前执行（`service.rs:216`）；Passed 要求非空 log 引用（`service.rs:218-225`）；Failed 时发 ValidationFailed，若有 work_item_id 再发 FeedbackRequired，优先级为 0（`service.rs:255-279`）。
3. AI 自我声明：`check_status_transition` 对 `to` 为 Passed 或 Failed 时调用 `check_ai_self_claim_status(r)`（`invariants.rs:209-212`），而 `r` 仍为迁移前状态（`service.rs:213-216` 在变更前检查，`service.rs:227` 才写入新状态）。`check_ai_self_claim_status` 要求 `r.status == Passed`（`invariants.rs:31-39`）。因此 `is_ai_complete_claim=true` 的结果不能通过 mark_status 进入 Passed 或 Failed。代码中没有该路径的正向测试（`crates/domain-validation/src/lib.rs:529-580` 只测 evidence 缺失时被拒）。 ❓ 需领域负责人确认期望语义。
4. override_result（`service.rs:286-336`）：`check_invariant_06_override_human_only`；reason 非空；Validation 存在且同 tenant；写入 ValidationOverride；发 Overridden 事件。不改变 ValidationResult 状态。
5. link_to_acceptance_criterion（`service.rs:338-428`）：要求 Validation 为 Passed；按 `acceptance_criterion_id` 写入 coverage（`service.rs:362-388`）；全部 coverage 为 Covered 时发 CoverageAchieved（`service.rs:405-426`）。
6. link_evidence（`service.rs:430-486`）：先写入 `evidence_links` 与结果的 `evidence_ids`（`service.rs:456-468`），再检查 evidence 是否存在（`service.rs:483-485`）。证据不存在时返回错误，但链接已写入。

设计中的完成判定链（docs/basic-design.md:1431-1451，docs/requirements.md:991-998）：

```
Agent Result → ValidationPassed → AcceptanceCoverage==100 → FeedbackResolved → GateApproved → READY_FOR_REVIEW
```

代码中：ValidationPassed 为领域内状态；AcceptanceCoverage 有派生函数但无门禁调用；FeedbackResolved 与 GateApproved 无实现；READY_FOR_REVIEW 无守卫。

### 4.5 权限与安全

- 租户隔离：所有写操作调用 `check_tenant`（`service.rs:101-106`）；读操作在 get_result、get_evidence_url、list_evidence 中校验（`service.rs:602-604`、`service.rs:618-620`、`service.rs:693-695`）。
- 角色：`roles` 常量定义于 `value_object.rs:284-291`，但领域内只有 `check_invariant_06_override_human_only` 读取角色（`invariants.rs:112`，且仅判断 DEVELOPER 与 nil user）。submit_result、mark_status、create_policy 均不检查角色。
- Override：设计要求人类 Protected 动作并写审计（INV-VL-06；spec §7，§11）。当前检查只排除 `is_service_internal()`（`invariants.rs:112-118`）。AgentSession 的标识是 `is_agent_session`（`crates/star-context/src/actor.rs:82`），未被检查。
- 未决问题：Override 是否需要双签（Project Admin 与 Tenant Admin）（docs/specs/domain-validation-spec.md §12 J-VL-01）。
- 公开入口：`POST /api/v1/validations`（`lib.rs:265`，`routes/validations.rs:36` 无鉴权参数）与 `POST /api/v1/submissions`（`lib.rs:267`，`routes/submissions.rs:38`）在生产组合中不经过 auth 层：`crates/star-api-rest/src/main.rs:164` 合并的 `build_supplemental_routers()`（`lib.rs:165-183`）未挂 layer，而 `build_router()` 的 auth 层（`lib.rs:138`）只在 legacy 预览路由上。这两个入口只返回列表，但仍是未鉴权的读入口。

### 4.6 依赖关系

- domain-validation 只依赖 `star-context::ActorContext`（`crates/domain-validation/src/lib.rs:78`），不依赖其他 domain-* crate（与 spec §1 一致）。
- 消费者：`star-api-rest`（`routes/validations.rs`、`routes/submissions.rs`）、`star-mcp`（`tools/run_validation.rs`、`tools/submit.rs`、`handlers/validation.rs`）、`application`（仅错误映射，`crates/application/src/lib.rs:515-535`）、`api`（仅错误映射，`crates/api/src/lib.rs:359`）。
- domain-scm 与 domain-validation 互不依赖；PR Review 不写 ValidationResult。
- 设计依赖：domain-worktree（READY_FOR_REVIEW 转换）、domain-feedback（自动 Feedback）、domain-notification（ValidationFailed 通知）、domain-audit（事件追加），均未接线。

### 4.7 页面设计

本功能拥有两个页面路由，分别见 §4.7.1 `/review` 与 §4.7.2 `/validation`。

### 4.7.1 /review

文件: `frontend/src/app/(app)/review/page.tsx`。

布局（由 `frontend/src/app/(app)/layout.tsx:43-49` 提供 AppShell，`frontend/src/components/AppShell.tsx`）:

- 侧栏: 根布局 `frontend/src/app/layout.tsx:77-79` 的 Sidebar。
- 顶栏: `AppShell.tsx:48-50` 的 AppHeader。
- 主区: `AppShell.tsx:57-74`。
- 右侧栏: `AppShell.tsx:77` 的 RightChatRail。
- 底栏: 无（`app/layout.tsx:99` 的 MobileBottomNav 仅在窄屏出现）。

组件树:

- `ReviewPage`（`review/page.tsx:106`）
  - 标题区（`review/page.tsx:117-121`，文案来自 i18n `t.review`）
  - 分组 `section`（`review/page.tsx:123-177`，`data-testid="review-group-*"`）
    - 状态标签（`review/page.tsx:126-131`）
    - `li` 列表项（`review/page.tsx:134-175`，`data-testid="review-item-*"`）

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 有记录 | 按状态分组，IN_PROGRESS 置顶（`STATUS_ORDER` 在 `review/page.tsx:104`） | 🟡：数据为 mock |
| 加载 | 请求后端 | 无 | ⬜ |
| 空 | 某状态无记录 | 该分组不渲染（`review/page.tsx:113`），整页无空态文案 | ⬜ |
| 错误 | 请求失败 | 无 | ⬜ |
| 未授权 | 无权限 | 无 | ⬜ |
| 未接入 | 后端未接通 | 仅代码注释说明（`review/page.tsx:36`），界面无标识 | ⬜ |
| 禁用 | — | 无 | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看列表 | 页面加载 | 渲染 mock | `MOCK_REVIEWS` | 🟡 |
| 裁决（Approve、RequestChanges、Reject） | 当前用户为 reviewer | 无按钮 | 前端无 `POST /api/v1/reviews/{id}/decision` 调用 | ⬜ |
| 打开详情 | 点击记录 | 无 | 无 | ⬜ |

数据: 来源为模块级常量 `MOCK_REVIEWS`（`review/page.tsx:37-102`），字段为本地 `ReviewRecord` 接口（`review/page.tsx:22-34`）：`id`、`worktreeId`、`workItemId`、`target`、`kind`、`author`、`reviewer`、`decision`、`status`、`startedAt`、`completedAt`。

与文档设计的差距:

- FR-34-24：没有后端 ReviewRecord，页面数据全为 mock。
- FR-34-25：界面展示 kind 标签，但无法由后端判定 SelfReview 或 CrossReview。
- FR-34-28：分组与 IN_PROGRESS 置顶已实现，但数据不是真实的。
- 设计 `docs/frontend/design/ui-3pane-arch.md:94` 中的 Review 入口已在导航注册表 `frontend/src/lib/nav/registry.ts:623-633` 中实现。
- 后端 `/api/v1/reviews`（`lib.rs:264`、`routes/reviews.rs:222-227`）是 PR review，与该页面的 ReviewRecord 语义不同，前端无任何调用方。

### 4.7.2 /validation

文件: `frontend/src/app/validation/page.tsx`。

布局: 该路由不在 `(app)` 组内，不经过 `AppShell`（`frontend/src/app/(app)/layout.tsx` 不覆盖），因此没有 AppHeader（`AppShell.tsx:48-50`）和 RightChatRail。由根布局提供:

- 侧栏: `frontend/src/app/layout.tsx:77-79`。
- 窄屏顶栏: `app/layout.tsx:92`（MobileHeader）。
- 主区: `app/layout.tsx:93`（children）。
- 底栏: 无页面级底栏（窄屏 `app/layout.tsx:99`）。

组件树:

- `ValidationPage`（`validation/page.tsx:9`）
  - `PageHeader`（`validation/page.tsx:21-27`，`frontend/src/components/PageHeader.tsx`，副标题硬编码于 `:23`）
  - 统计行 `Stat` × 5（`validation/page.tsx:29-35`）
  - 表格（`validation/page.tsx:37-70`）；状态与类型使用 `StatusPill`（`:50-51`）

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `validationCases` 非空 | 统计与表格 | 🟡：数据源为空，正常态无法在默认状态下触发 |
| 加载 | 无异步加载 | 无 | ⬜ |
| 空 | `validationCases = []` | 表格无行；Avg coverage 计算为 0/0，显示为 `NaN%`（由 `validation/page.tsx:17`、`:34` 推导，❓ 未在浏览器运行） | 🟡 |
| 错误 | 无请求 | 无 | ⬜ |
| 未授权 | 无 | 无 | ⬜ |
| 未接入 | 数据来自 store，未接后端 | 无标识 | ⬜ |
| 禁用 | 无 | 无 | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看列表 | 页面加载 | 表格与统计 | Zustand store `validationCases` | 🟡 |
| 查看覆盖率 | 有用例 | 进度条 | 本地计算 | 🟡 |
| 点击 Work-item、Changeset | — | 无链接 | 无 | ⬜ |
| Override、重新运行 | — | 无 | 无 | ⬜ |

数据: 来源为 `useStore((s) => s.validationCases)`（`validation/page.tsx:11`）；store 类型 `frontend/src/lib/store.ts:160`，初始值 `[]`（`store.ts:416`），seed `frontend/src/lib/seed.ts:269` 为空数组。字段类型 `ValidationCase`（`frontend/src/types/ids.ts:588-600`）：`id`、`tenant_id`、`project_id`、`work_item_id`、`changeset_id`、`name`、`kind`（unit、integration、contract、e2e、policy、security）、`result`（pass、fail、skipped、feedback_required）、`coverage`、`feedback_id`、`executed_at`。

导航: 导航注册表中的 validation 项指向 `/canvas/canvas-001?tab=agent`（`frontend/src/lib/nav/registry.ts:320-329`），无指向 `/validation` 的入口。`frontend/e2e/redirects.spec.ts:110-122` 断言 `/validation` 不重定向。

与文档设计的差距:

- FR-34-23：页面可渲染，但数据源为空，未接入 `GET /api/validation/results`（`frontend/src/app/api/validation/results/route.ts:14-16` 返回空数组）。
- 状态与类型词汇与后端不一致（`types/ids.ts:586`、`:595` 对比 `value_object.rs:30-52`、`:118-129`）。
- 副标题写死为 "7 实体 + 5 状态机"（`validation/page.tsx:23`），与 basic-design A.5 的 6 状态不一致。
- 设计要求的 `/validation` 入口未在导航中出现（FR-34-23）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 1 domain-validation 实体与值对象 | `crates/domain-validation/src/entity.rs`、`value_object.rs` | 🟡 | 字段与枚举存在；状态 5 值；ValidationResult 与 ValidationPolicy 的 FIELD_COUNT 与字段数不一致 |
| 2 domain-validation 不变量 | `crates/domain-validation/src/invariants.rs` | 🟡 | INV-VL-03、04、07、08、09 有检查；INV-VL-01、02、05、06 部分 |
| 3 InMemoryValidationService | `crates/domain-validation/src/service.rs` | 🟡 | 内存实现，无持久化 |
| 4 领域事件 | `crates/domain-validation/src/event.rs` | 🟡 | subject 字符串；进程内 mpsc |
| 5 domain-validation 集成测试 | `crates/domain-validation/tests/integration_test.rs` | ✅ | 10 个用例（代码级，未运行） |
| 6 domain-validation 单元测试 | `crates/domain-validation/src/lib.rs:91-587` | ✅ | 13 个用例（代码级，未运行） |
| 7 domain-scm PR Review | `crates/domain-scm/src/lib.rs:334-343`、`:951-970`、`:1539-1729` | ✅ | request、list、decide 已实现 |
| 8 SCM Review REST | `crates/star-api-rest/src/routes/reviews.rs` | ✅ | 生产挂载 `main.rs:166`；重复注册见 §6 |
| 9 验证 REST | `crates/star-api-rest/src/routes/validations.rs` | 🟡 | 仅列表 |
| 10 提交 REST | `crates/star-api-rest/src/routes/submissions.rs` | 🟡 | 只读汇总 |
| 11 生产写入 ValidationResult | 无 | ⬜ | 无生产调用 `submit_result` |
| 12 MCP run_validation、submit、request_review | `crates/star-mcp/src/tools/run_validation.rs`、`submit.rs`、`request_review.rs` | 🟡（request_review 为 ✅） | 见 §4.3 |
| 13 MCP validation 资源 | `crates/star-mcp/src/handlers/validation.rs` | 🟡 | 硬编码 mock |
| 14 四重门 | 无 | ⬜ | 见 FR-34-05 |
| 15 ReviewRecord | 无 | ⬜ | 见 FR-34-24 |
| 16 前端 /review | `frontend/src/app/(app)/review/page.tsx` | 🟡 | 渲染完成，数据为 mock |
| 17 前端 /validation | `frontend/src/app/validation/page.tsx` | 🟡 | 渲染完成，数据为空 |
| 18 前端验证 API 路由 | `frontend/src/app/api/validation/results/route.ts` | 🟡 | 空数组 |
| 19 前端 MSW 验证 handler | `frontend/src/mocks/handlers/validation.ts` | 🟡 | mock 模式 |
| 20 前端守卫函数 | `frontend/src/lib/workitem-guard.ts:64` | 🟡 | 纯函数，无调用方 |
| 21 数据库 schema | `db/migrations/` 中无 validation 建表语句 | ⬜ | 见 FR-34-34 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 生产无入口写入 ValidationResult（`submit_result` 仅测试调用） | 校验、提交、评审门禁永远无数据；`run_validation` 与 `submit` 的结果恒为空 | 新增 Service-Internal 提交端点（api-design §3.25 的 `POST /v1/validation-results`），接入 CI 与 Local Runtime 的 Idempotency-Key |
| 四重门与 READY_FOR_REVIEW 守卫未实现（FR-34-05） | 任何 Agent 或人工都可绕过 AC、Feedback、Gate 直接完成 | 在 domain-worktree 的 READY_FOR_REVIEW 转换中调用统一的四重门函数，参数由各域提供 |
| AI 自我声明无法进入 Passed 或 Failed（§4.4 第 3 点） | 合法的 AI 声明路径被封死，或被误以为已受门禁约束 | 检查改为校验 `to` 状态与四重门结果；补正向与负向测试 |
| Override 不改变门禁状态，且未拒绝 AgentSession | 人类放行无效；Agent 可能以非 service 身份 Override | Override 写回结果的 gate 字段；检查 `is_agent_session`；确认 J-VL-01 双签决定 |
| ValidationPolicy 字段不参与判定（FR-34-14） | Policy 配置无效果 | 在四重门中加入 required_kinds 与 policy_required 的判定 |
| AcceptanceCoverage 无 REST 暴露，Partial 与 Disputed 不产生，AC 关联不校验 WorkItem 归属（FR-34-06、07、08） | UI 无法查看覆盖率，覆盖判定语义不完整，可能跨 WorkItem 误关联 | 增加 `GET /v1/work-items/{id}/acceptance-coverage`；补齐状态计算；在 link 时校验 work_item_id 与 project_id |
| 事件仅为进程内，无消费者（FR-34-15、16） | ValidationFailed 不会创建 Feedback 或通知；事件丢失 | 接入 outbox，由 domain-feedback 订阅 `validation_result.failed.v1` 并创建 P0 Feedback |
| 证据下载返回假 URL（FR-34-10） | 证据不可访问 | 替换为 Object Storage 预签名 URL，并校验 tenant_id 前缀 |
| 无权限字符串与角色门禁（FR-34-18） | 任何 tenant 内身份可提交、变更状态、创建 Policy | 定义 `validation:*` 权限，在 `ValidationCommandPort` 方法中校验 |
| 无持久化与 RLS（FR-34-34） | 重启即丢数据；设计要求的 RLS 无法验证 | 按 data-design §4.24 建 `validation` schema，实现 SQL 仓储 |
| ValidationStatus 缺 ERRORED，代码多出 PENDING→PASSED/FAILED 边（§4.4） | 与 basic-design A.5 不一致 | 以 A.5 为准补 ERRORED，或在设计中记录取舍（§8 裁决） |
| 结构体字段数与 FIELD_COUNT 常量不一致（ValidationResult 22 对 19，`entity.rs:58`；ValidationPolicy 11 对 9，`entity.rs:174`） | 字段审计测试不能发现结构变化 | 由字段数对结构体做编译期或测试校验，修正常量 |
| 错误码为 `VL_*` 字符串，设计为 `VL-001..007` | 客户端无法按设计码处理 | 增加映射表，或修订 spec §8 |
| `link_evidence` 先写入链接，证据不存在时再报错（`service.rs:456-485`） | 产生悬挂链接 | 先校验证据存在，再写入 |
| `POST /api/v1/validations` 与 `POST /api/v1/submissions` 无鉴权（§4.5） | 公开读入口 | 挂载到 group 路由的 JWT 鉴权之下，或在 supplemental 组合中加 auth 层 |
| `POST /api/v1/reviews` 在生产组合中可能重复注册（`main.rs:164` 与 `main.rs:166`；`lib.rs:264` 与 `routes/reviews.rs:224`） | 启动失败或路由覆盖，需验证 ❓ | 增加组合 `build_scm_router` 与 `build_supplemental_routers` 的 oneshot 测试；如重复则删除 `lib.rs:264` 的兼容路由 |
| `request_review` 无 SoD 检查，reviewer 解析失败时静默回退为 actor（`lib.rs:1564-1567`） | 作者可评审自己的 PR；错误的 reviewer ID 被替换 | 增加 PR author 与 reviewer 的不等校验；解析失败返回错误 |
| PR Review 状态集合与设计不一致（代码 PENDING、无 DISMISSED；设计 DISMISSED、无 PENDING，`scm_review.md:22`、`:52`） | 数据语义不一致 | 确定状态集合后统一代码与设计 |
| ReviewRecord 整体未实现（FR-34-24、25、29、30） | `/review` 只能展示 mock，SelfReview、CrossReview 无法区分 | 在 domain-review（或在 domain-scm 扩展）中实现 ReviewRecord，含 Kind 判定与 Reviewer ≠ Author 校验 |
| 前端 `/review` 数据为 mock，无加载、空、错误状态（§4.7.1） | 页面不反映真实状态 | 接入 ReviewRecord API；补充状态与空态 |
| 前端 `/validation` 空数据时 Avg coverage 为 NaN（`validation/page.tsx:17`、`:34`，推导 ❓） | 显示 `NaN%` | 空数组时显示占位文案 |
| 前端 `ValidationResult` 类型为 pass/fail/skipped/feedback_required，后端为 PENDING/RUNNING/PASSED/FAILED/SKIPPED（`types/ids.ts:586` 对比 `value_object.rs:118-129`） | 前后端不能直接对接 | 以后端状态为准，前端做映射 |
| MCP `validation://` 资源硬编码 `pass`（`handlers/validation.rs:28-37`） | 返回假数据 | 接入 ValidationQueryPort 的 get_result |
| `transport.rs:216`、`:227` 描述仍写 "mock" | 文档与实现不一致 | 更新描述 |
| Test Level 与 Frontend 测试 mock 无后端对应（FR-34-31） | 测试层级只在前端可见 | 在后端 ValidationResult 增加 level 字段，或确认 level 仅属于前端 |
| `checkAllArtifactsApproved` 无调用方（FR-34-33） | DesignArtifact 守卫未接入 WorkItem 转换 | 在 WorkItem 状态转换 API 中调用 |

## 7. 验收与测试

测试位置与覆盖情况（以下为源码级判断，核对时未运行测试）:

| 测试 | 位置 | 覆盖内容 | 未覆盖 |
|---|---|---|---|
| 领域单元测试（13 个） | `crates/domain-validation/src/lib.rs:126-529` | 字段数审计（仅断言常量，`lib.rs:126-132`）、7 类 kind、状态迁移表、7 类提交、INV-VL-04、INV-VL-05（coverage 派生）、INV-VL-06、INV-VL-08、INV-VL-09、跨 tenant、Failed 触发 FeedbackRequired 事件、AI 声明缺 evidence 被拒 | 四重门、AI 声明的 Passed 正向路径、Override 对门禁的影响、结构体字段数 |
| 领域集成测试（10 个） | `crates/domain-validation/tests/integration_test.rs:60-431` | submit → get → list、缺 log 拒绝、Running→Passed、Override 需人类、Policy 拒绝 AI 自报、AC 关联需 Passed、跨 tenant get 与 list、事件总线、证据 tenant 前缀 | Coverage 的 REST 路径；Feedback 创建 |
| SCM 端点测试 | `crates/star-api-rest/tests/scm_endpoints.rs:358`（链式调用共享 service）、`:517`（project 可见性）、`:589`（仅 reviewer 裁决）、`:554-585`（outsider 403） | PR review 请求、列表、裁决及权限 | — |
| 生产组合测试 | `crates/star-api-rest/tests/production_router.rs:68-108` | `/api/v1/validations` 与 `/api/v1/reviews` 的 POST-only 路由可达（非 404） | 与 `build_scm_router` 同时组合时的冲突（测试未组合该路由） |
| MCP 工具测试 | `crates/star-mcp/src/tools/run_validation.rs:148-242`（3 个）、`request_review.rs:101-187`（4 个） | run_validation 返回空列表，不返回 mock；request_review 的 MR 校验与 scm 错误 | submit step 5 的通过路径 |
| 前端 MSW 测试 | `frontend/src/mocks/__tests__/validation-level.test.ts`（19 个 `it`） | schema、handler、level 过滤、mock 数据 | 真实后端 |
| 前端守卫与页面 | 无 `/review`、`/validation` 页面测试；`frontend/e2e/redirects.spec.ts:110-122` 只断言 `/validation` 不重定向 | — | 页面渲染、状态 |

已验证（源码级）:
- 领域层的 tenant 隔离、证据前缀、Passed 前需证据、Policy 禁止 AI 自报等局部不变量有测试。
- SCM PR review 的请求、列表、裁决与权限有端点测试。

未验证:
- 四重门、READY_FOR_REVIEW 守卫、Policy 判定、Override 对门禁的影响，无测试。
- AI 声明完成的正向路径，无测试。
- 结构体字段数与 FIELD_COUNT 常量的一致性，无测试。
- 任何生产写入路径，无测试。
- `/review`、`/validation` 页面的渲染与空态，无测试。
- 组合 `build_scm_router` 与 `build_supplemental_routers` 时的路由冲突，无测试。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| docs/specs/domain-validation-spec.md（seed，存在） | §1 职责边界；§2 实体；§3 INV-VL-01~08；§4 端口；§5 事件 subject；§7 权限；§8 错误码；§9 任务；§10 Gherkin 验收；§11 风险；§12 Open Issues；附录 A、B | 状态 6 值 vs 代码 5 值；端口方法数不同；事件为 NATS subject，代码为进程内；错误码 VL-001..007 vs VL_* | 设计意图保留并标注；状态以代码为现状，设计 A.5 为目标；错误码以代码为现状，设计保留 |
| docs/basic-design.md §4.5（:1362-1460）、A.5（:3710-3724） | 实体清单、ValidationKind 表、Coverage 端口、AI 完成判定链；状态机含 ERRORED | ERRORED 代码缺失；4.5.4 的 `AcceptanceCoveragePort` 与代码端口名不同 | 设计为目标；ERRORED 记为 ⬜（§6） |
| docs/api-design.md §3.25（:1037-1052） | REST 端点表与强制规则 | 路径 `/v1` vs 代码 `/api/v1`；大多数端点无路由 | 端点记为 ⬜；现有 `/api/v1/validations` 的语义与设计不同，记为 🟡 |
| docs/data-design.md §4.24（:4107-4272）、docs/data-design/ipa-detail/tables/validation_validation_result.md（T90） | 表结构、RLS、10 kind、6 状态 | 无 DDL；代码 5 状态 | 持久化记为 ⬜（FR-34-34） |
| docs/data-design/ipa-detail/tables/scm_review.md（T59） | PR review 4 状态（APPROVED、CHANGES_REQUESTED、COMMENTED、DISMISSED） | 代码为 Pending、Approved、ChangesRequested、Commented | 代码为现状，差异记入 §6 |
| docs/requirements.md §27.1-27.5（:983-1036）、§22.7（:747）、RVW 与 VAL 索引（:1505-1507）、Review 与 Feedback 链（:1437）、Review 关系（:1024） | ValidationResult 类型、AC 映射、AI 完成判定、ReviewRecord 结构、SelfReview、CrossReview、AgentAssisted 的边界 | 代码无 ReviewRecord | 需求保留，状态记为 ⬜ |
| docs/frontend/design/ui-3pane-arch.md（:85-100） | Home 核心区含 Validation 与 Review，Review 落地页为按 Status 分组的列表 | 导航注册表的 validation 项指向 canvas（`registry.ts:321-329`），非 `/validation` | 设计为目标；registry 为现状 |
| docs/test-design.md（部分：:11、:30-45） | REQ-TST-001/002 的 Level 维度（前端 mock 引用） | 文档自述存在引用错位，本文件未通读 | 仅作为 FR-34-31 的来源；未核实其章节 |
| docs/architecture/2026-08-26-upgrade/spec/agents/02-data-sources-spec.md（仅 star-mcp 注释引用，未读） | 无 | — | 未读，不作为依据 |
| docs/briefs/*review*、docs/architecture/file-session-management/SELF-REVIEW.md、docs/architecture/2026-11-15-lane-workspace/REVIEW-2026-11-14-IMPLEMENTATION.md、docs/design/DDD-REVIEW-AGENT-RELATIONSHIP-001.md、docs/reports/2026-09-03-blue-team-26-items-review.md | 过程或实现评审文档，非功能设计 | — | 搁置：不是功能设计来源 |
| 代码：`crates/domain-validation/src/*.rs`、`tests/integration_test.rs` | 实体、端口、不变量、服务、事件、测试 | — | 现状依据 |
| 代码：`crates/star-api-rest/src/lib.rs`、`main.rs`、`routes/validations.rs`、`routes/submissions.rs`、`routes/reviews.rs`、`tests/production_router.rs`、`tests/scm_endpoints.rs` | 路由挂载与测试 | — | 现状依据 |
| 代码：`crates/star-mcp/src/handlers/validation.rs`、`tools/run_validation.rs`、`request_review.rs`、`submit.rs`、`transport.rs` | MCP 工具与资源 | — | 现状依据 |
| 代码：`crates/domain-scm/src/lib.rs`（PR review） | Review 实体与 API | — | 现状依据 |
| 代码：`crates/star-context/src/actor.rs` | ActorContext 字段与角色判定 | — | 现状依据 |
| 代码：`frontend/src/app/(app)/review/page.tsx`、`frontend/src/app/validation/page.tsx`、`frontend/src/app/api/validation/results/route.ts`、`frontend/src/mocks/`、`frontend/src/lib/workitem-guard.ts`、`frontend/src/lib/nav/registry.ts`、`frontend/src/types/ids.ts`、`frontend/src/lib/store.ts`、`frontend/src/app/layout.tsx`、`frontend/src/app/(app)/layout.tsx`、`frontend/src/components/AppShell.tsx` | 页面、数据、布局 | — | 现状依据 |
