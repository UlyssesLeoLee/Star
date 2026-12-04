# BD-DEFECT-INTELLIGENCE-001

> **智能缺陷管理 — 基本設計書 v1.8** (per 日本 IPA SEC 標準 / 基本設計書 テンプレート)
>
> - 状态: 🟡 Draft v1.8 (2026-12-04 · 当前源码/验收映射按 WBS v1.7 对账；CA-02/03 PARTIAL，CA-01/05 OPEN；AC-DI-01～08 NOT_RUN)
> - 目标阶段: 基本設計 → 詳細設計 → 実装 → テスト → リリース
> - 上游: [`docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md`](../requirements/SRS-DEFECT-INTELLIGENCE-001.md) v1.6 (34 FR / 6 BR / 10 NFR / 8 AC / 13 表 W/T-M / 4 决策点)
> - 下游: 詳細設計 `docs/detailed-design/DD-DEFECT-INTELLIGENCE-001.md` v1.7 + 实装 (`crates/domain-defect/` + `crates/star-api-rest/src/routes/defects.rs` + `frontend/src/app/(app)/defect/page.tsx`)
> - 关联实装基线: `crates/domain-defect/src/` (领域 + PG owner 事务) + `crates/star-api-rest/src/defect_outbox/` (Outbox 契约层) + `frontend/src/app/(app)/defect/page.tsx` (缺陷页)
> - 守门基线: 守门 #1+#5+#9+#10+#11+#12+#13+#14 v4 共 8 项必过 (守门 #13 W/T/M 横展 100% 覆盖、#11 缺标比错标为本专题硬约束)
> - 上位文書: `AGENTS.md` §0 一句话硬约束 + §4 守门硬约束 + `docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` v1.6
> - 平行参考: `docs/basic-design/SANDBOX-BASIC-DESIGN-002.md` v0.1.2 (IPA 基本設計書 模板参考)
> - 修订人: `Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手`
> - 审批: `架构师 (Mavis 接手 agent per DEC-008)` (per 守门 #14 v4 反转 v0.62)
> - 日期: 2026-12-04 JST
> - 受众: 詳細設計エンジニア / 実装エンジニア / QA Lead / SRE Lead
> - 対象範囲: 缺陷域的逻辑上下文、事实所有权、模块划分、接口契约、非功能设计、阶段交付物与已知缺口
> - 対象バージョン: 缺陷域 v1.0 (P0) → v2.0 (P2)
> - 適用プラットフォーム: Web (Next.js / Vercel 呈现层) + Rust (`star-api-rest`) + Neon PostgreSQL
> - 機能数: 12 模块 (DI-List ~ DI-Archive) 覆盖 34 FR；数据模型 13 表 W/T/M 横展 (T 8 / M 3 / W 2)
> - 当前源码/验收状态: [缺陷 WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md)；2026-11-24 候选记录保留为历史快照
>
> 配套设计文档：
> - 需求：`docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` v1.6（2026-12-04 状态口径）
> - 详细设计：`docs/detailed-design/DD-DEFECT-INTELLIGENCE-001.md` v1.7（本配套）
> - 验收：`docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` §7 AC-DI-01～08（当前全部 NOT_RUN）
> - 统合边界与状态：`docs/requirements/README.md`（缺陷、任务与看板共享授权任务事实）

---

## §-1 文書情報 / 文档信息

| 項目 | 内容 |
|---|---|
| 文書 ID | BD-DEFECT-INTELLIGENCE-001 |
| 文書名 | 智能缺陷管理 — 基本設計書 |
| バージョン | v1.8 |
| 作成日 | 2026-11-24 |
| 作成者 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手 |
| 承認者 | 架构师 (Mavis 接手 agent per DEC-008) |
| 対象範囲 | 缺陷域基本设计：逻辑上下文、事实所有权、模块与接口、物理接线判定、非功能设计、阶段交付物 |
| 対象バージョン | 缺陷域 v1.0 (P0) → v2.0 (P2) |
| 適用プラットフォーム | Web (Next.js / Vercel 呈现层) + Rust (`star-api-rest`) + Neon PostgreSQL |
| 上位文書 | `docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md` v1.6 + `AGENTS.md` §0/§4 |
| 関連文書 | `docs/detailed-design/DD-DEFECT-INTELLIGENCE-001.md` v1.7 + `docs/architecture/DEFECT-WBS-2026-11-23.md` v1.7 |
| 機能数 | 12 模块 (DI-List ~ DI-Archive)，覆盖 SRS 34 FR / 10 NFR |
| データモデル | 13 表 W/T/M 横展 (T 8 / M 3 / W 2)，100% 覆盖 per 守门 #13；物理落地状态见 §2.1 |

---

## §0 设计目标和约束

### 0.1 设计目标

在 Star Lane 工作空间内建立**可信的缺陷闭环**：报告者在工作上下文中记录问题，处理者在已授权 Lane/Worktree 中修复，验证者独立确认，Project 成员在授权范围内看到缺陷风险、趋势与待办。智能辅助减少信息整理与重复检查，所有建议可追溯到证据与版本。

### 0.2 核心约束（不可违背）

| 约束 | 内容 | 出处 |
|------|------|------|
| 导航不变 | 主导航保持 `Project → Lane → Worktree → Branch`；缺陷在 Lane 的 Backlog/Sprint 视图中打开，复用可关闭任务详情窗口 | SRS §1.3 |
| 统合事实源 | 智能缺陷、Backlog、Sprint 与看板共享同一套授权任务事实及写入路径；缺陷不新造第二套权威列表，不新造第二条写入通道 | SRS §1.3、2026-11-24 现行适用说明 |
| 所有权隔离 | 已绑定 Branch 的记录和 CLI 上下文按授权范围隔离；跨 Branch 引用/互传须显式授权与 handoff。无 Worktree 的 Lane 可保存未绑定记录，不推断 Branch。 | SRS §2、FR-DI-002/010 |
| 授权优先 | 401 使会话能力失效，403 只关闭被拒绝范围；未授权内容不得送入模型，不以缓存/预览/示例冒充生产事实 | SRS §5.2、AGENTS.md §0 |
| 幂等与版本 | 修改使用 owner revision/CAS + 幂等命令；冲突返回最新版本与可恢复草稿，禁止自动重放 | SRS FR-DI-020 |
| 复用优先 | 复用 WorkItem、看板、验证、评论、附件、审计、通知、授权组件；不新造第二套权威缺陷列表 | SRS §1、§1.3 |
| 证据诚实 | 未接入的持久化字段、扩展字段与验证结论必须显式标注"未知/未接入"，不得由界面状态反推业务事实 | SRS FR-DI-006、009 |
| 物理事实优先 | 设计的落地状态以**物理事实**（表、列、RLS、迁移文件、调用点）为准，不以 Rust 常量、类型声明或 prop 声明推定；代码存在但未被调用链消费的实现按"未接入"登记 | 守门 #11 缺标比错标、#12 实证引用 |

---

## §1 逻辑上下文

```
Project Owner (Star-native domain-project boundary)
  ├── Project identity + durable membership authorization (M)
  └── Lane context (selectedLaneId / selectedWorktreeId / selectedBranch)

Lane / Worktree / Branch 上下文（navStore）
  └── 选中 Worktree 后，Lane 级 Backlog/Sprint 中打开“缺陷”视图

缺陷情报模块（本模块）
  ├── 缺陷列表（分页、筛选、排序、保存查询）
  ├── 缺陷创建与详情（可关闭子窗口，Bug WorkItem）
  ├── 缺陷生命周期（待分诊→已确认→处理中→待验证→已关闭，±补充/重复/不处理/重开）
  ├── 证据与验证（验证记录、证据引用、附件、评论、历史）
  ├── 跨 branch 显式互传（handoff，target_branch_id + expected_version）
  ├── 智能辅助（摘要、重复候选、原因与修复建议、Agent 工作流启动）
  ├── 通知与订阅（Owner Outbox 推送，重复投递幂等）
  └── 质量分析与治理（现象/原因统计、SLA、归档）

外部 owner（不跨 owner 写表）
  ├── WorkItem owner（缺陷权威事实、历史、审计）
  ├── 工作流/策略 owner（状态、字段、枚举、SLA 策略版本）
  ├── 通知 owner（Outbox/Inbox，事件推送）
  ├── 附件/证据 owner（最小 scope 桥接，可审计）
  ├── Agent 运行 owner（Agent 工作流启动、sandbox、Hook、预算）
  └── AI 模型 provider owner（固定 provider/profile/endpoint digest，重试沿用）
```

### 1.1 模块边界

- **内部**：缺陷列表/详情/创建、生命周期状态机、证据附件、评论、历史、智能建议草稿、验证记录、分诊操作、质量分析投影。
- **外部（只读/按契约调用）**：WorkItem 权威事实、工作流策略、通知 Outbox、附件证据、Agent 执行、AI provider。
- **不做**：外部问题系统导入或双向同步（列为后续可选连接能力，另行定义连接授权、许可、字段映射、冲突策略）。

---

## §2 事实所有权（W/T/M 表）

每个表必须标注主分类 W（Work，短 TTL）/T（Transaction，业务事实/审计/Append-only）/M（Master，参考/设定/慢变 SCD2）。禁止混合分类。

| 表 | 主分类 | 内容摘要 | Owner | 生命周期与边界 |
|----|--------|----------|-------|--------------|
| `defect_work_item` | T | 缺陷核心事实：ID、标题、现象、预期/实际、重现步骤、状态、严重度、优先级、发现阶段、原因类别、发现版本、修复版本、负责人、报告者、Lane/Worktree/Branch 引用、修订号 | WorkItem owner | SCD2，业务事实禁止物理删除，历史保留 |
| `defect_field_value` | T | 可自定义字段值（类型、范围、必填、只读、检索规则） | WorkItem owner | 字段定义变更不破坏已有值，无法转换显示迁移错误 |
| `defect_relation` | T | 父子、关联、重复、阻塞/被阻塞；禁止自引用、父子环、无权关系 | WorkItem owner | 重复标记保留来源与指向，不自动删除/改写原报告 |
| `defect_status_event` | T | 状态、字段、负责人、关系、验证变更事件（actor、服务端时间、版本、原因、审计） | WorkItem owner | Append-only，支持有权限历史读取 |
| `defect_verification_record` | T | 验证者、固定修复版本、方法、结果、证据 ID、摘要 | WorkItem owner | 验证事实所属 owner 保存，关联失效显示不可访问 |
| `defect_evidence_attachment` | T | 附件与证据：文件名、大小、类型、上传时间、访问授权、摘要 | 附件/证据 owner | 上传前受限大小/类型，内容访问经授权，敏感数据按部署策略处理 |
| `defect_comment` | T | 评论：作者、内容、时间、目标缺陷 ID | WorkItem owner | 按时间和服务端顺序展示，失败保留用户草稿 |
| `defect_ai_suggestion` | T | 智能建议：输入 revision、模型/profile、来源、内容摘要、状态、审阅者、采纳/修改/拒绝 | WorkItem owner | 建议固定输入版本与证据，权限撤销后标过期 |
| `defect_workflow_strategy` | M | 工作流、字段、枚举、通知、SLA 策略：Project/Lane、策略版本、有效期、授权规则 | 工作流/策略 owner | 版本化生效及历史追溯，变更不改写既有操作所用策略 |
| `defect_notification_subscription` | M | 订阅：报告者/负责人/验证者/关注者、事件类型、通道 | 通知 owner | 通知基于 owner 已提交事实及 Outbox，重复投递幂等 |
| `defect_draft` | W | 待上传草稿：范围、revision、到期时间、状态 | 当前会话 | 有界大小和 TTL，来源重建或过期清理 |
| `defect_quality_projection` | W | 质量分析投影：新增、关闭、重开、积压、处理时长、验证失败 | 分析 owner | 筛选条件与授权范围贯穿明细钻取，TTL 清理 |
| `defect_sla_policy` | M | SLA/目标时限：自然时间/工作日历/时区/暂停/起止事件/策略版本 | 工作流/策略 owner | 版本化生效，缺省不设未经确认的统一时限 |

### 2.1 W/T/M 横展 100% 覆蓋自審 (per 守门 #13)

13 表逐一登记主分类与物理落地状态。**主分类单计，禁止混合**；待 DDD Review 确认的混合分类显式列入已知缺口。
物理落地判定沿用 §3.5.2 四项（调用可达 / 物理持久化 / 授权真实 / 数据同源），此处只记"物理表是否存在"与"DDL 位置"。

| # | 表（逻辑名） | 主分类 | Owner | 物理表 | DDL 位置 | 物理状态 |
|---|---|---|---|---|---|---|
| 1 | `defect_work_item` | T | WorkItem owner | `defect.work_items` | migration file | migration 文件存在；目标 DB 应用 NOT_RUN，Lane/Worktree 归属校验 OPEN（CA-01） |
| 2 | `defect_field_value` | T | WorkItem owner | `defect.field_values` | migration file | migration 文件存在；DB 应用与字段写策略验收未确认 |
| 3 | `defect_relation` | T | WorkItem owner | `defect.relations` | migration file | migration 文件存在；DB 应用与 owner 关联验收未确认 |
| 4 | `defect_status_event` | T | WorkItem owner | `defect.status_events` | migration file | 独立表已在 migration 文件声明；DB 应用及写路径验收未确认 |
| 5 | `defect_verification_record` | T | WorkItem owner | `defect.verifications` | migration file | migration 文件存在；目标 DB 应用 NOT_RUN |
| 6 | `defect_evidence_attachment` | T | 附件/证据 owner | — | — | **未落地**：属外部 owner，按版本化契约协作（G-23） |
| 7 | `defect_comment` | T | WorkItem owner | `defect.comments` | migration file | migration 文件存在；DB 应用与 owner 写入验收未确认 |
| 8 | `defect_ai_suggestion` | T | WorkItem owner | `defect.suggestions` | migration file | migration 文件存在；目标 DB 应用 NOT_RUN |
| 9 | `defect_workflow_strategy` | M | 工作流/策略 owner | — | — | **未落地**：属外部 owner（G-23） |
| 10 | `defect_notification_subscription` | M | 通知 owner | — | — | **未落地**：属外部 owner（G-23） |
| 11 | `defect_draft` | W | WorkItem owner | `defect.drafts` | migration file | migration 文件存在且有 TTL 列；清理作业与目标 DB 应用仍待验证 |
| 12 | `defect_quality_projection` | W | 分析 owner | — | — | **未落地**：属外部 owner（G-23） |
| 13 | `defect_sla_policy` | M | 工作流/策略 owner | — | — | **未落地**：属外部 owner（G-23） |

**自审结论**：
- **主分类覆盖 13/13 = 100%**，无混合分类（守门 #13 横展要求满足）。
- **8/13 个本专题逻辑表在当前 migration 中有物理表声明；migration 文件共含 15 张表（另有 4 张通知 Inbox 支撑表）。Migration 中的 ENABLE/FORCE RLS 只证明源文件声明，目标 DB 实际应用仍为 NOT_RUN。
- **缺陷域自有表 vs 外部 owner 表**：#1～5、#7～8、#11 的缺陷域 migration 表声明已存在；
  #6/#9/#10/#12/#13 属其他 owner，本专题按契约协作而非自行建表（G-23，不算本域缺口）；
  #4 映射到独立 `defect.status_events` migration 表；数据库应用及该事件表写入可达性仍未验收。
- **W 类缺 retention 定义**：#11 `defect_draft` 与 #12 `defect_quality_projection` 需明确 TTL 与清理策略
  （per SRS §5.1「有界大小和 TTL，来源重建或过期清理」）→ G-24。

---

## §3 模块划分与接口

### 3.1 模块列表

| 模块 | 职责 | 关联 FR |
|------|------|---------|
| DI-List | 缺陷列表：分页、筛选（状态/严重度/优先级/负责人/报告者/Lane/Worktree/Branch/版本/标签/发现阶段/时间/文本）、排序、保存查询 | FR-DI-004/005/006 |
| DI-Create | 缺陷创建表单：标题/现象/预期/实际/重现/影响/阶段/严重度/优先级/环境/附件 | FR-DI-002/003 |
| DI-Drawer | 缺陷详情可关闭子窗口：现象、预期/实际、复现、环境、附件、关系、修复与验证、历史 | FR-DI-001/010/011/012/013 |
| DI-Lifecycle | 生命周期状态机：分诊/确认/处理/提交验证/关闭/重开/补充/重复/不处理 | FR-DI-015/016/019 |
| DI-FixLink | 修复关联：关联已有任务卡或创建绑定缺陷的修复任务，固定修复标识与证据 | FR-DI-017/018 |
| DI-Verify | 验证：独立验证通过/失败、测试方法与证据，独立性策略强制 | FR-DI-018/019 |
| DI-Evidence | 证据与附件：上传、访问授权、敏感数据处理、失败保留草稿 | FR-DI-012 |
| DI-Suggestion | 智能建议：摘要、重复候选、原因与修复建议、Agent 工作流启动 | FR-DI-021～028 |
| DI-Notify | 通知与订阅：分派/补充/验证/重开/关闭事件推送，幂等重投 | FR-DI-029/030 |
| DI-Quality | 质量分析报表：按状态/严重度/发现阶段/版本/Lane/时间/负责人筛选，现象/原因统计 | FR-DI-031/032/033 |
| DI-Archive | 归档与恢复：保留、审计、权限策略 | FR-DI-034 |

### 3.2 接口契约（摘要）

| 接口 | 输入 | Owner 事务/读取 | 输出 |
|------|------|----------------|------|
| 列表查询 | Project/Lane/Worktree 选择、筛选条件、分页游标 | 当前授权；服务端分页，权限过滤 | 分页缺陷列表 + 总计数 + 数据来源标识 |
| 创建缺陷 | 标题、现象、预期/实际、重现步骤等 | 验证必填；Project/Lane/报告者/授权上下文；可绑定 Worktree | 稳定缺陷 ID + revision + 幂等回执 |
| 状态流转 | 缺陷 ID、目标状态、expected_version、理由 | 工作流版本 + 角色 + 字段必填性校验；CAS | 新状态版本 + 审计事件 |
| 验证提交 | 缺陷 ID、修复标识、验证结果、证据 ID | 验证者身份校验；固定修复版本 | 验证记录 + 状态变更或阻断原因 |
| 智能建议 | 输入缺陷 revision、证据摘要 | 权限校验；最小必要输入范围 | 建议内容 + 来源 + revision + 不确定性标记 |
| 质量报表 | 筛选条件、时间窗口、统计口径 | 授权范围贯穿明细钻取 | 统计图表 + 明细钻取入口 + 更新时间 |

### 3.3 幂等与版本（与 SRS FR-DI-020 一致）

- 修改命令携带 `expected_version`（task_lifecycle 当前版本）与 `idempotency_key`。
- 冲突时返回最新版本与可恢复草稿；结果未知时按同一操作身份查询回执，或经用户确认重试。
- 授权失败后不自动重放写入。

### 3.4 缺陷创建、查询与验证的统一契约

1. **入口和身份**：Lane Backlog 的缺陷列表、独立视图和任务详情抽屉复用同一创建命令。创建请求显式携带 `kind=bug`、Project/Lane、当前 actor、授权上下文及可选 Worktree/本地 Branch；前端表单默认值和类型锁必须传至命令实际读取的位置。后端生成或确认稳定 ID，以权威回执和 revision 驱动刷新；不能以本地 store 写入或抽屉关闭当作创建成功。
2. **Owner 与映射**：裁决见 `docs/adr/0029-defect-workitem-owner-boundary.md`（2026-11-27）。WorkItem owner 是**任务/看板状态**的唯一权威事实源；缺陷生命周期由 **Defect owner** 独立维护，`defect.*` 不是任务表的副本，也不得复制任务状态字段。两者以 1:1 版本化链接关联（`work_item_id` + `work_item_revision`），跨域只读带 revision 的快照，落后即显示"未接入/可能过期"；双写与隐式跨域事务禁止。链接列落地前，缺陷行标记 `unlinked`，不进入统一看板与统计。该裁决不依据表名推定，而依据两侧自有状态机、审计/Outbox/幂等与验证记录的实际归属。
3. **查询和部分失败**：列表按当前授权服务端分页、过滤并返回同范围计数；结果包含已覆盖范围与失败/失权范围。任何部分读取失败须可见，不把局部结果标为完整；401 使当前会话能力失效，403 只拒绝对应范围，不以 seed 或旧缓存冒充当前数据。缺失扩展字段显示未知或未接入。
4. **验证和关闭**：修复提交固定修复者、版本/标识及证据；验证 owner 依据生效策略核验实际修复者与验证者独立性，持久记录验证人、方法、结果、证据和关联 revision。关闭检查当前权限、必填字段、阻塞关系与有效验证。`done` 只表示映射后的任务状态，不能单独产生或显示验证通过。
5. **错误和恢复**：写命令使用 owner revision/CAS 和幂等键；冲突保留草稿，未知结果以同一操作身份查询回执，授权失败不得自动重放。Outbox 推送、通知与 BI 使用当前授权范围；未经验证的数据不能进入模型上下文或统计。

### 3.4.1 完整追踪矩阵 (FR → BR → 模块 → 机制 → AC)

上表为压缩视图；下表逐条覆盖 SRS 全部 34 条 FR，确保无遗漏。**每行都必须能落到 §3.1 的某个模块与某个 AC**。

| FR | BR | 模块 | 基本设计机制（章节） | AC |
|---|---|---|---|---|
| FR-DI-001 | BR-DI-01 | DI-List / DI-Create | §3.5 单一写入路径；§3.4.1 创建回执驱动 revision | AC-DI-01 |
| FR-DI-002 | BR-DI-01 | DI-Create | §3.2 创建命令输入；归属校验与可选 Worktree 绑定 | AC-DI-01 |
| FR-DI-003 | BR-DI-01 | DI-Create | §3.1 DI-Create 表单字段；标题/现象必填 | AC-DI-01 |
| FR-DI-004 | BR-DI-03 | DI-List | §3.2 列表查询；服务端分页 + 权限过滤 | AC-DI-01 |
| FR-DI-005 | BR-DI-03 | DI-List | §3.1 DI-List 保存查询；查询本身与结果受权限过滤 | AC-DI-02 |
| FR-DI-006 | BR-DI-03 | DI-List | §0.2 证据诚实约束；§3.4 查询与部分失败 | AC-DI-01 |
| FR-DI-007 | BR-DI-03 | DI-List | §3.2 批量操作逐条回执；不伪称整体成功 | AC-DI-02 |
| FR-DI-008 | BR-DI-01 | DI-Drawer / DI-Lifecycle | §2 事实所有权；生效策略约束字段定义与可写性 | AC-DI-01 |
| FR-DI-009 | BR-DI-01 | DI-Drawer | §0.2 证据诚实；未知值明确展示，服务端时间为准 | AC-DI-01 |
| FR-DI-010 | BR-DI-03 | DI-Drawer | §3.4 验证与关闭；关系两端同 Project 且各自授权 | AC-DI-02 |
| FR-DI-011 | BR-DI-03 | DI-Drawer | §2 `defect_relation`；禁自引用/环/无权关系 | AC-DI-02 |
| FR-DI-012 | BR-DI-03 | DI-Evidence | §2 附件/评论事实；失败保留草稿 | AC-DI-02 |
| FR-DI-013 | BR-DI-02 | DI-Lifecycle | §2 `defect_status_event`；actor/时间/版本/原因留痕 | AC-DI-02 |
| FR-DI-014 | BR-DI-03 | DI-Drawer | §2 `defect_field_value`；版本化自定义字段 | AC-DI-02 |
| FR-DI-015 | BR-DI-02 | DI-Lifecycle | §3.4 状态流转；角色与版本一致时记录理由 | AC-DI-03 |
| FR-DI-016 | BR-DI-02 | DI-Lifecycle | §3.4 受控流转表；阻断原因可理解 | AC-DI-03 |
| FR-DI-017 | BR-DI-02 | DI-FixLink | §3.4 修复与验证；任务执行与缺陷是不同事实 | AC-DI-03 |
| FR-DI-018 | BR-DI-02 | DI-FixLink / DI-Verify | §5.2 D-DI-02 独立性基准；证据与固定版本 | AC-DI-03 |
| FR-DI-019 | BR-DI-02 | DI-Verify | §3.4 验证和关闭；关闭前检查与可重开 | AC-DI-03 |
| FR-DI-020 | BR-DI-02 | DI-Lifecycle | §3.3 幂等与版本；CAS + 幂等回执，禁止自动重放 | AC-DI-03 |
| FR-DI-021 | BR-DI-04 | DI-Suggestion | §3.2 智能建议输入范围；标记来源与不确定性 | AC-DI-04 |
| FR-DI-022 | BR-DI-04 | DI-Suggestion | §3.2 最小必要输入；无权记录不泄露 | AC-DI-04 |
| FR-DI-023 | BR-DI-04 | DI-Suggestion | §3.2 建议依据与置信含义；采纳/修改/拒绝记录 | AC-DI-04 |
| FR-DI-024 | BR-DI-04 | DI-Suggestion | §3.2 原因/影响/修复建议；不自动写入最终结论 | AC-DI-04 |
| FR-DI-025 | BR-DI-04 | DI-Suggestion | §3.2 固定输入 revision 与 profile 版本；过期重授权 | AC-DI-04 |
| FR-DI-026 | BR-DI-04 | DI-Suggestion | §3.1 DI-Suggestion 受控 Agent 工作流启动 | AC-DI-05 |
| FR-DI-027 | BR-DI-04 | DI-Suggestion | §0.2 授权优先；未授权内容不入模型 | AC-DI-04 |
| FR-DI-028 | BR-DI-04 | DI-Suggestion | §3.1 建议生命周期记录；推理失败保留草稿 | AC-DI-04 |
| FR-DI-029 | BR-DI-05 | DI-Notify | §2 `defect_notification_subscription`；Outbox 幂等 | AC-DI-06 |
| FR-DI-030 | BR-DI-05 | DI-Notify | §3.2 游标补缺；有界队列与慢消费者恢复 | AC-DI-06 |
| FR-DI-031 | BR-DI-05 | DI-Quality | §3.2 质量报表；筛选贯穿钻取 | AC-DI-06 |
| FR-DI-032 | BR-DI-05 | DI-Quality | §3.1 DI-Quality 现象/原因分开统计 | AC-DI-06 |
| FR-DI-033 | BR-DI-06 | DI-Quality | §2 `defect_sla_policy`；策略版本化生效 | AC-DI-07 |
| FR-DI-034 | BR-DI-06 | DI-Archive | §2 归档保留/审计/权限策略 | AC-DI-07 |

**追踪完整性自审**：34/34 FR 有归属模块与 AC；FR→AC 覆盖与 SRS §7 的 8 条 AC 无孤儿。

### 3.5 单一写入路径与物理接线判定（per 2026-11-24 物理事实核对）

SRS §1.3 要求缺陷、Backlog、Sprint 与看板**共享同一套授权任务事实及写入路径**。本节把该要求落为可判定的设计约束，供实现与验收逐项核对。

**3.5.1 历史快照：2026-11-24 写入路径状态**

| 写入口 | 应写入的 owner 事实 | 当前物理接线 | 判定 |
|---|---|---|---|
| Lane Backlog 缺陷视图新建 | `Bug` WorkItem（缺陷扩展字段随 owner 事务写入） | 抽屉 `handleCreate` → 本地 `store.addWorkItem`（`localOnly=true`） | **未接入**：只写本地 store，无 owner 回执、无 revision 驱动刷新 |
| 缺陷页 `/defect` 新建 | 同上 | 同上（共用 `WorkItemDetailDrawer`） | **未接入**（同上） |
| 任务详情抽屉新建 | 同上 | 同上（同一 `handleCreate` 路径） | **未接入**（同上） |
| `POST /api/v1/defects` | `defect.work_items`（PG owner 事务） | `routes/defects.rs` 已注册，但 `DEFECT_SERVICE` 恒为 `DefectService::new(None)` → 恒走 `InMemoryDefectService` | **未接入**：PG 适配器从未被实例化 |

**3.5.2 物理接线判定规则（写入验收前逐条核对）**

一个能力记为"已接入"必须同时满足下列四项，缺一即按"未接入"登记：

1. **调用可达**：存在从真实请求入口到该实现的生产调用链（路由注册 ≠ 调用链；常量声明 ≠ 被消费）。
2. **物理持久化**：目标表已存在于迁移文件中，且带 RLS 策略与必要索引；仅有 Rust 中的 DDL 常量字符串不构成物理表。
3. **授权真实**：actor 身份来自已验证会话，不得由桩函数随机生成；授权校验使用该真实身份的 tenant/Project。
4. **数据同源**：返回给前端的对象来自该 owner 的持久化读取，不来自另一条并行写入通道。

**3.5.3 历史判定依据（2026-11-24，`dev@b1db1c99`）**

| 项 | 物理证据 | 判定 |
|---|---|---|
| `defect.*` 六表物理存在 | `db/migrations/` 无 `defect` 迁移文件；DDL 仅存在于 `crates/domain-defect/src/pg_schema.rs` 常量 | 未接入 |
| 六表 RLS | `pg_schema.rs` 搜 `ROW LEVEL SECURITY` / `CREATE POLICY` 零命中（对比 `multica.*` 见 `db/migrations/2026-09-29-worktree-group-phase-2c.sql:139` 起逐表 `ENABLE` + `FORCE` + `CREATE POLICY`） | 未接入 |
| PG 服务可达 | `routes/defects.rs:149` — `DEFECT_SERVICE.get_or_init` 的回退参数为 `DefectService::new(None)` → `pg` 恒 `None` | 未接入 |
| actor 身份真实 | `routes/defects.rs:actor_from_headers` 每次 `Uuid::new_v4()` 生成随机 user/tenant，与请求携带的 tenant 永不相等 | 未接入（任何跨 tenant 校验在真实会话下不可达） |
| 抽屉 kind 锁定 | `WorkItemDetailDrawer` 声明 `defaultKind`/`lockKind` prop 但函数签名未解构（`WorkItemDetailDrawer.tsx:112-114`）；draft 读 `open.defaultKind`（:206），而缺陷页 `handleCreate` 只传 `{ kind:"new", defaultStatus:"todo" }`（`defect/page.tsx:240`） | 未接入：实际创建 kind 为 `"task"` 而非 `"bug"` |
| Outbox 物理可投递 | `defect.outbox` 表列无 `event_id`/`sequence`/`correlation_id`/`digest`/`stream_id`，与 `defect_outbox::contract::Envelope` 所需字段不匹配 | 未接入 |
| 幂等回执完整性 | `pg_service.rs:687` 幂等命中返回 `build_defect_stub`（空标题/空现象/nil reporter），非缓存的原始回执 | 部分：去重成立，回执内容不保真（FR-DI-020 要求回执可恢复） |

以上判定仅记录 2026-11-24 快照，不代表当前源码状态。当前源码与验收门按 §3.5.4 及缺陷 WBS v1.7 核对。

| 需求 / 差异 | 基本设计机制 | 验收 |
|---|---|---|
| FR-DI-001～009：Bug 身份、授权、可选绑定 | 创建回执、统一 owner 和按范围分页 | AC-DI-01：跨 Project/Lane、同名 Branch、无 Worktree、刷新与撤权 |
| FR-DI-007/010～014：部分失败与历史 | 逐范围/逐项结果、授权关系、版本化历史 | AC-DI-02：成功、403、冲突、无权关系及草稿恢复 |
| FR-DI-015～020：修复和独立验证 | 版本化状态、修复者/验证者策略、证据与 CAS | AC-DI-03：通过、失败、关闭阻断、重开与重复提交 |
| FR-DI-021～032：智能、通知、BI | 输入 revision、最小权限、Outbox 与同范围投影 | AC-DI-04～06：权限隔离、执行门、重投和统计一致 |

以上均为目标设计；AC-DI-01～08 仍按现有验收记录为 NOT_RUN，不因单项源码存在而改变。

---

### 3.5.4 当前源码与验收状态（2026-12-04）

现行状态以 [缺陷 WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md) 为准；本设计维持目标契约，不把源文件存在写成目标环境验收。

| WBS | 当前源码证据 | 状态与验收边界 |
|---|---|---|
| WBS-CA-01 | `pg_service.rs::create_defect_on_connection` 校验 tenant/Project，随后写入命令提供的 lane/worktree ID；没有 owner association 校验 | OPEN；AC-DI-01 未运行 |
| WBS-CA-02 | TransitionDefectCommand.expected_version 在幂等查找前必填；版本匹配和 i32 范围拒绝有 4 个单测 | PARTIAL；dev@4f8cc2c8 定向测试 19 unit + 18 lifecycle 通过，4 个 PG 用例 ignored，AC-DI-03 未运行 |
| WBS-CA-03 | 当前 dev@4f8cc2c8 已集成规范化 request digest、同键摘要比较、typed response_body 原始回执回放与重放授权后续修正；19 unit + 18 lifecycle 测试通过 | PARTIAL；4 个 PG 测试 ignored，目标 DB/Neon 未执行。旧活跃回执最长 24h 可能存结果派生摘要；换算法后同请求可能在旧行过期前返回 409。目标 DB 是否有旧行未知，须调查兼容/滚动策略，不预设迁移 |
| WBS-CA-04 | SRS、BD、DD 与 WBS 的 CA 状态和证据等级已同步 | COMPLETE；仅文档对账 |
| WBS-CA-05 | 每请求验签 JWT、subject/tenant 和可选 DeviceBinding，但不从 Project owner 刷新 memberships；actor_from_session 复制 claims roles/projects。未找到可复用的版本化 Project 授权 currentness owner API；Group API Lane 辅助/成员列表直接查 permission.project_role_binding，不是 owner 契约 | OPEN；JWT 验签或 Group API 直查 SQL 均不等于撤权即时复验；AC-DI-01/03 未运行 |

代码核验与定向测试基线：dev@4f8cc2c8。cargo test -p domain-defect --all-targets -j 4 通过 19 unit + 18 lifecycle；4 个 PG 用例因未配置 STAR_DEFECT_TEST_DATABASE_URL 而 ignored。目标 PostgreSQL/Neon、REST contract、浏览器 E2E 和发布状态仍未验收。

### 3.6 状態遷移設計（基本設計レベル）

基本设计规定**允许的状态集合与受控流转**，具体状态机实现、不变量与逐条迁移表见
[詳細設計 §2.2](../detailed-design/DD-DEFECT-INTELLIGENCE-001.md#22-状態遷移設計--state-machine-design)。
両者の状態集合必须**逐值一致**（per 守门 #12 commit-time docs 同步）。

| 状態 | 意味 | 允许转移到 | 制约 |
|---|---|---|---|
| 待分诊 `triage` | 新建初始态 | 已确认 / 待补充 / 重复 / 不处理 | 标题、现象必填（FR-DI-003） |
| 待补充 `pending_info` | 等待报告者补充 | 待分诊 / 已确认 | 保留原报告与历史（FR-DI-012） |
| 已确认 `confirmed` | 分诊完成 | 处理中 | 已设严重度与优先级（FR-DI-015） |
| 处理中 `in_progress` | 修复执行中 | 待验证 | 需有效 Worktree 绑定（FR-DI-002） |
| 待验证 `pending_verify` | 修复已提交 | 已关闭 / 重新打开 | **关闭须有通过的独立验证**（FR-DI-018/019） |
| 已关闭 `closed` | 验证通过并关闭 | 重新打开 | 需再现证据（FR-DI-019） |
| 重新打开 `reopened` | 验证失败或复发 | 处理中 | 保留原验证与关闭历史（FR-DI-013） |
| 重复 `duplicate` | 指向已有缺陷 | — | **终态**；须保留来源记录与指向（FR-DI-011） |
| 不处理 `no_action` | 不予处理 | — | **终态**；须记录理由（FR-DI-015） |

**基本设计层的流转约束**：
1. **终态不可离开**（重复 / 不处理）；
2. **禁止跳级关闭**——任意状态直接到"已关闭"不成立；
3. **每次流转单调递增版本**，并同事务产生审计与事件（FR-DI-013/020）；
4. **授权失败不产生流转**，不自动重放（FR-DI-020）；
5. **生效策略决定必填条件**，策略不满足时返回可理解阻断原因（FR-DI-016）。

> 状态取值共 9 个，与 `crates/domain-defect/src/lib.rs` 的 `DefectStatus::as_str()` 逐值一致。
> 物理实现的差异（独立性判据不符 FR-DI-018、关闭前置校验缺）登记为缺口 G-20、G-25。


## §4 数据库设计（摘要，详细设计展开）

### 4.1 核心表（DDL 摘要）

> **2026-11-24 实施对齐**：实际实现落在 `defect.*` schema（`crates/domain-defect/src/pg_schema.rs`），
> 表名为 `defect.work_items` / `defect.verifications` / `defect.suggestions` /
> `defect.command_idempotency` / `defect.audit_events` / `defect.outbox`。
> 下表 `defect_work_item` 等名称为逻辑名，物理实现见详细设计 §4。现有物理表与 WorkItem owner 的关系仍待 §3.4 对账，不能仅凭命名视为同一权威事实或验收完成。

```sql
-- 缺陷核心事实 (T，SCD2)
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

-- 状态/事件日志 (T，Append-only)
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
    status TEXT DEFAULT 'pending', -- pending/accepted/modified/rejected/expired
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 工作流策略 (M，SCD2)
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
```

### 4.2 索引策略

- `defect_work_item(tenant_id, project_id, lane_id, status)` —— 列表查询主索引
- `defect_work_item(branch_id, branch_name)` —— branch 级隔离过滤
- `defect_status_event(defect_id, event_time DESC)` —— 历史读取
- `defect_verification_record(defect_id)` —— 验证历史
- `defect_ai_suggestion(defect_id, status)` —— 建议查询

### 4.3 RLS 与审计

- 所有表开启 RLS，按 `tenant_id` / `project_id` / `lane_id` 隔离。
- `app.actor_id` / `app.correlation_id` GUC 用于 Outbox 触发器与审计。
- 敏感字段（附件内容、日志、AI 输入）按部署策略加密存储。

### 4.4 物理 DDL 落地要求（per §3.5.2 判定规则）

上述 RLS/索引要求必须由 `db/migrations/` 下的**迁移文件**落地，并由仓库迁移 runner 应用（每行一条语句，不含 `BEGIN`/`COMMIT`，per `device_outbox` 迁移的既有约定与 `crates/star-api-rest/src/device_outbox/mod.rs:74` 的结构测试）。

缺陷域迁移文件的最小内容（**当前不存在，属缺口 G-11**）：

| 要求 | 内容 | 参照 |
|---|---|---|
| schema 与六表 | `defect.work_items` / `verifications` / `suggestions` / `command_idempotency` / `audit_events` / `outbox` | `crates/domain-defect/src/pg_schema.rs` 的 `CREATE_ALL_TABLES` |
| RLS | 每表 `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` + 按 `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::UUID` 的 SELECT/INSERT/UPDATE 策略 | `db/migrations/2026-09-29-worktree-group-phase-2c.sql:139-186` |
| 幂等唯一键 | `(tenant_id, actor_id, idempotency_key)` 主键 + `expires_at` 索引 | `pg_schema.rs` `CREATE_TABLE_DEFECT_COMMAND_IDEMPOTENCY` |
| Outbox 可投递字段 | 增补 `event_id UUID UNIQUE`、`stream_id`、`source_sequence BIGINT`、`correlation_id`、`event_digest BYTEA(32)`、`schema_version`、`occurred_at`，并建 `(stream_id, source_sequence)` 唯一约束 | `device_outbox` 迁移的 outbox 主键与 digest 约束（`device_outbox/mod.rs:112-127` 的结构测试断言） |
| 审计不可变 | `defect.audit_events` 挂 `reject_*_mutation` 触发器，禁止 UPDATE/DELETE | `db/migrations/2026-09-29-worktree-group-phase-2c.sql:137` 的 `multica.reject_task_audit_mutation()` |

**Outbox 物理字段增补的必要性**：`defect_outbox::contract::Envelope` 与 `validate_envelope`（`crates/star-api-rest/src/defect_outbox/contract.rs:167`）要求 `schema_version`、`event_id`、`correlation_id`、`sequence`、`digest` 全部非空且 digest 与 payload 匹配。当前 `defect.outbox` 表仅有 `aggregate_type/aggregate_id/event_type/payload/status/created_at/sent_at`，**无法承载 envelope**，故 Outbox 消费者即使代码存在也无法消费生产事件。这是 G-8 之外必须先关闭的前置条件（登记为 G-12）。

---

## §4.5 制約・前提・依存（基本設計レベル）

| 種別 | ID | 内容 | 基本設計での反映 |
|---|---|---|---|
| 制約 | CON-DI-01 | 缺陷与普通任务共享授权事实与写入路径 | §3.5 单一写入路径判定规则 |
| 制約 | CON-DI-02 | 缺陷不新造主导航 | §1 逻辑上下文，缺陷页挂在现有 Project/Lane 下 |
| 制約 | CON-DI-03 | 401 会话失效 / 403 拒绝范围不得混用 | §3.2 接口契约的错误语义 |
| 制約 | CON-DI-04 | CAS + 幂等键；冲突不自动重放 | §3.3 幂等与版本 |
| 制約 | CON-DI-05 | 未接入字段显式标注"未知" | §0.2 核心约束第 4 条 |
| 制約 | CON-DI-06 | 未授权内容不入模型 | §5 非功能设计 §5.3 |
| 制約 | CON-DI-07 | 跨 owner 只经版本化 API/事件 | §1.1 模块边界、§2 事实所有权 |
| 制約 | CON-DI-08 | Vercel 仅承载 Web/BFF，业务权威在 Star 侧 | §0.1 设计目标 |
| 前提 | PRE-DI-01 | WorkItem owner 的 Bug 身份与状态映射已确认 | 决策 D-DI-01 |
| 前提 | PRE-DI-02 | 已有授权会话可提供 tenant/Project/能力 | §3.5 判定规则第 3 项（授权真实） |
| 前提 | PRE-DI-03 | 目标 PG 可达且迁移已应用 | §4.4 物理 DDL 落地要求 |
| 前提 | PRE-DI-04 | 验证独立性策略已确定 | 决策 D-DI-02 |
| 依存 | DEP-DI-01～09 | 见 [SRS §8.3](../requirements/SRS-DEFECT-INTELLIGENCE-001.md#83-依存关系-dependencies) | §2 事实所有权分工 |

> 完整清单在 [SRS §8](../requirements/SRS-DEFECT-INTELLIGENCE-001.md#8-制约条件前提依存--制約前提依存関係)；
> 本表只登记**影响基本设计决策**的项。

## §4.6 テスト設計方針（基本設計レベル）

基本设计规定**测试策略与分层**，具体用例与执行在
[詳細設計 §6.3 テスト設計 5 階梯](../detailed-design/DD-DEFECT-INTELLIGENCE-001.md#63-テスト設計-5-階梯per-ipa-詳細設計書-テスト設計-章。

| 阶梯 | 被测层级 | 基本设计要求 | 验收挂钩 |
|---|---|---|---|
| 単元テスト (UT) | 领域纯逻辑（状态机、枚举映射、digest、幂等判定、三态渲染） | 状态机 15 条迁移全覆盖；未知值不静默降级 | AC-DI-01/03 |
| 結合テスト (IT) | PG owner 事务 + REST 契约 | 授权拒绝不留事实；CAS 并发一成一败；幂等回放保真；RLS 生效；401/403/409/422 可区分 | AC-DI-01/02/03 |
| E2E テスト | 浏览器端到端 | 真实授权 + 真实持久化下跑通"创建 → 修复 → 独立验证 → 关闭" | AC-DI-01/02/03 |
| 性能测试 (PT) | 读/写 p95、错误率、资源上限 | 按 NFR-DI-02/09 目标值测量并记录可复现结果 | AC-DI-08 |
| 利用者受入 (UAT) | 布局可用性、报表钻取一致、通知补缺、归档恢复 | 桌面/窄屏/缩放/键盘检查；汇总与明细一致 | AC-DI-06/07/08 |

**测试设计的四条硬约束**（per §0.2 证据诚实）：
1. **未执行 ≠ 通过**：任何 AC 在实际跑出结果前保持 `NOT_RUN`；
2. **单元测试不替代集成验证**：内存实现通过不等于 PG 路径通过；
3. **前端全量回归通过不等于缺陷域通过**：两者覆盖集合不同，需分别记录；
4. **测试独立性**：验证者必须是与实际修复者不同的主体（per FR-DI-018），否则不构成独立验证。


## §5 非功能设计

| ID | 类别 | 设计决策 |
|----|------|----------|
| NFR-DI-01 | 可用性 | owner 不可用/授权目录不可用/结果未知时故障关闭写入；读取展示真实错误；重连通过持久游标补缺并去重 |
| NFR-DI-02 | 性能 | 授权列表首屏 p95 ≤ 1 秒（10,000 条缺陷、20 并发用户、每页 50 条）；客户端端到端 p95 ≤ 2 秒 |
| NFR-DI-03 | 容量 | 每 Project/Lane/Agent/用户配置并发、token、执行、上传、缓存、事件队列预算；超限提供可恢复错误 |
| NFR-DI-04 | 安全 | owner 授权 + RLS/服务端能力校验；跨租户/跨 Project/撤权/引用失权正负测试；审计不泄露凭据 |
| NFR-DI-05 | 一致性 | owner revision/CAS + 幂等回执 + Outbox；语义重叠草稿由 owner 在冲突事务中固定双方修订；冲突提交后 p99 ≤ 1 秒收到同一 `conflict_id` |
| NFR-DI-06 | 可访问性 | 核心流程支持键盘、可见焦点、屏幕阅读器、非颜色独占状态、窄窗口、200% 缩放 |
| NFR-DI-07 | 可观测性 | 提交失败、延迟、队列深度、投递/恢复、AI provider 不可用、验证失败等指标 |
| NFR-DI-08 | 迁移 | 历史 Bug WorkItem 保留 ID、权限、关系、历史；旧状态/字段映射有版本、预检、可恢复方案 |
| NFR-DI-09 | 交付 | Web/Vercel 与 Rust 桌面分别记录支持环境及验证结果 |
| NFR-DI-10 | AI 质量 | 固定、获授权、可复现的人工标注样本测试重复候选/摘要准确性/证据引用/分类建议/越权泄露 |

---

## §5.1 跟现有守门关系 (per 守门 #11 缺标比错标 显式列)

| 守门 | 跟缺陷域基本设计的联动 |
|---|---|
| **#1 实证 / 禁回溯叙事** | §6 当前状态以缺陷 WBS v1.7 为准；2026-11-24 候选与更早结论只保留为带日期历史快照 |
| **#5 env 安全** | 缺陷域不读取进程 env 取凭据；模型 provider 凭据由 KMS owner 管理，缺陷域只持有 provider/profile 版本引用（per SRS FR-DI-027） |
| **#9 子代理 dispatch / git 实证** | §3.5 的判定表逐条附 `文件:行号` 物理证据，可用 `git grep` / `search_files` 复现 |
| **#10 代签 author=Ulysses** | 头部与 §7 签字栏按一人公司编制记代签 |
| **#11 缺标比错标** | §6 缺口表 24 项（G-1~G-24），每项含可验证的关闭条件；代码存在但未接线者一律按"未接入"登记 |
| **#12 commit-time docs 同步** | 本 BD 与 SRS/DD/WBS 同 commit 落档；§3.5 判定口径在四份文档间一致 |
| **#13 T/M 横展** | §2.1 13 表 W/T/M 100% 覆盖自审表，主分类单计无混合；物理落地状态逐表登记 |
| **#14 v4 Mavis 永久代签** | §7 签字栏按代签流程记录，不虚构真人签字 |

---

## §5.2 决策点 (跟 SRS §8.5 对齐，per 守门 #28 拍板必带推荐项)

基本设计层面的正式决策记录。每项带推荐项；默认按推荐推进（per 用户"按推荐"即执行的既有约定）。

| ID | 决策点 | 推荐项 | 备选 1 | 备选 2 | 状态 | 影响 |
|---|---|---|---|---|---|---|
| D-DI-01 | `defect.*` 表与 WorkItem owner 的权威归属 | 视为 WorkItem owner 的持久化适配器，扩展字段随 owner 事务写入 | 独立缺陷 owner + 版本化协议关联 | 放弃扩展列回落通用字段 | 待拍板（默认按推荐） | §2.1 权威边界；G-13 写入路径 |
| D-DI-02 | 验证独立性的比较基准 | 比较实际修复者/执行者，管理员豁免须记录理由 | 修复者 + 报告者双重排除 | 比较报告者（2026-11-24 历史实现快照；当前源码使用 fixer_id） | 设计决议待确认；源码已采用推荐判据 | FR-DI-018；PG 验收仍开放 |
| D-DI-03 | 缺陷扩展字段读模型形态 | 新增缺陷专属读模型 `GET /defects`（含 `latest_verification`） | 扩充 `GroupWorkItemView` 通用投影 | 暂不提供真实来源，保持"未接入" | 待拍板（默认按推荐） | G-14；前端数据契约 |
| D-DI-04 | 缺陷写入口收敛形态 | 三入口统一调用同一 owner 创建命令，本地 store 仅显式降级 | 保留本地 store 为主 | 缺陷页独立入口，看板不新建 | 待拍板（默认按推荐） | §1.3 统合边界；G-13 范围 |
| D-DI-05 | `defect_status_event` 是否独立建表 | **推荐**：独立建表（FR-DI-013 要求状态/字段/负责人/关系/验证变化各自留痕，审计事件合并承载无法区分事件类型） | 合并到 `defect.audit_events` + `event_type` 区分 | 合并到 WorkItem owner 的通用审计 | 待拍板（默认按推荐） | G-22；FR-DI-013 |
| D-DI-06 | 缺陷扩展字段缺失时的前端降级 | **推荐**：三态渲染（值 / "（未填写）" / "（未接入）"）+ 顶部标注来源不可用 | 统一显示"（未接入）" | 隐藏该字段区块 | 待拍板（默认按推荐） | G-14；BD §0.2 证据诚实约束 |

---

## §6 已知缺口（显式列，per 缺标比错标）

### 2026-12-04 当前源码与验收状态（WBS v1.7）

当前状态以缺陷 WBS v1.7 为准；下方 2026-11-24/25 G-* 实现表为历史快照。源码证据、已执行单测、数据库应用与端到端验收分别记录。

| WBS | 需求映射 | 当前证据 | 状态 | 未完成门禁 |
|---|---|---|---|---|
| WBS-CA-01 | FR-DI-002 | PG create 路径仅校验 tenant/Project，未验证命令提供的 Lane/Worktree owner 关联 | OPEN | AC-DI-01 与 owner association 负向/正向验收 |
| WBS-CA-02 | FR-DI-020 | 必需 expected_version 在幂等 lookup 前拒绝；匹配/过期/i32 溢出有 4 个单测 | PARTIAL | dev@4f8cc2c8 的定向命令 19 unit + 18 lifecycle passed；4 PG ignored，数据库并发验收 NOT_RUN |
| WBS-CA-03 | FR-DI-020 | dev@4f8cc2c8 已集成 request-bound digest、stored hash 比较、typed response replay 与重放授权后续修正；定向测试 19+18 passed，4 PG ignored。旧活跃回执最长 24h 可能含旧摘要，新算法可能令同命令提前收到 409；目标 DB 记录未知，需调查兼容/滚动策略 | PARTIAL | disposable PG 幂等 replay/changed-command 与授权验收；目标 DB NOT_RUN |
| WBS-CA-04 | FR-DI-001～034 | SRS/BD/DD/WBS 的状态、证据层级与链接已同步 | COMPLETE | 仅文档工作；不代表运行门禁完成 |
| WBS-CA-05 | FR-DI-002/006/020 | 每请求验 JWT 签名、subject/tenant 和可选 DeviceBinding，不刷新 Project owner memberships；actor_from_session 复制 claims。未找到可复用的版本化 Project 授权 currentness owner API；Group API Lane helper/member listing 直接读 permission.project_role_binding | OPEN | JWT 验签或 Group API 直查 SQL均不能代替撤权实时复验；AC-DI-01/03 未运行 |

目标 PostgreSQL/Neon migration 应用、REST contract、浏览器 E2E 与发布/生产验收仍 NOT_RUN/NO-GO。

### 2026-11-24 实现状态与设计对照

按 2026-11-24 现行适用说明（缺陷、Backlog、看板共享授权任务事实及写入路径），
本节保留 2026-11-24 当时的候选实现记录，不改变前文目标契约；该时点以后出现的候选路由或其他工作区改动须重新检查，不能沿用下文的“无路由”作为当前事实。

**已具备（代码级）**
- `crates/domain-defect` 领域骨架：`DefectStatus` 受控流转表（`Triage→Confirmed→InProgress→PendingVerify→Closed`，
  `Duplicate`/`NoAction` 终态，禁止任意状态直接跳 Closed）、租户/Project/能力校验、
  修复版本字段、独立验证记录（验证主体/修复版本/方法/结果/证据）、幂等键去重、
  `lifecycle_version` 乐观锁。生命周期测试 14/14 通过。
- PostgreSQL 持久化层：`crates/domain-defect/src/pg_schema.rs`（`defect.*` 六表 DDL）与
  `crates/domain-defect/src/pg_service.rs`（owner 事务：设 tenant/actor GUC → 授权校验 →
  幂等锁 → 幂等查询 → 写事实 + audit + outbox → 保存幂等回执 → COMMIT）。
- `star-api-rest` 缺陷路由：`crates/star-api-rest/src/routes/defects.rs` 6 个端点
  （create/list/get/transition/verify/list-verifications）已注册于
  `build_legacy_mirror_routes`（`src/lib.rs:215-220`），`DefectService` 实现
  `DefectCommandPort`/`DefectQueryPort`；`RestError` 已加 `From<domain_defect::DefectError>`
  映射（`src/error.rs:863-892`，含 CROSS_TENANT_DENIED / CROSS_PROJECT_DENIED /
  INVALID_STATE_TRANSITION / CONFLICT / VERIFICATION_MISMATCH 等 9 变体）。
- 缺陷 Outbox 契约层：`crates/star-api-rest/src/defect_outbox/` 四文件
  （contract / consumer / relay / mod），含 envelope 校验、`decide_apply` 决策矩阵
  （Accept/Replay/DigestConflict/SequenceGap/StaleCursor/InvalidEnvelope）、
  `InMemoryDefectInbox` 与有界退避 `BoundedRelay`。
- 前端：缺陷页 `/defect` 接入统一 `WorkItemDetailDrawer`，卡片使用 jira 风格字段
  （key/优先级/SP 顶行，kind+status，负责人/聊天/架构，labels，关联文档）；
  看板卡片同步重写；任务看板为 `/kanban` 第一个标签页，甘特图与燃尽图位于看板标签页内。

**未接入（保持 fail-closed，不冒充生产能力）**

按 §3.5.2 的四项判定（调用可达 / 物理持久化 / 授权真实 / 数据同源）逐条核对：

| 能力 | 当前物理状态 | 判定 |
|---|---|---|
| PG 持久化写路径 | `defect.*` 六表仅存在于 `pg_schema.rs` 的 DDL 常量；`db/migrations/` 无 defect 迁移文件 → Neon 中不存在这些表 | 未接入 |
| 六表 RLS | `pg_schema.rs` 无任何 `ENABLE/FORCE ROW LEVEL SECURITY` 与 `CREATE POLICY` | 未接入 |
| PG 服务接线 | `routes/defects.rs:149` `DefectService::new(None)` → `pg` 恒 `None`，生产流量全部走 `InMemoryDefectService` | 未接入 |
| 会话身份 | `actor_from_headers` 随机生成 user/tenant UUID，与请求 tenant 永不相等 → 跨 tenant 拒绝路径在真实会话下不可达 | 未接入 |
| Outbox 投递 | `defect.outbox` 缺 envelope 所需列（`event_id`/`sequence`/`correlation_id`/`digest`/`stream_id`），消费者无法消费生产事件 | 未接入 |
| 审计投递与幂等回执 | 审计/Outbox 写逻辑在 PG 事务内；但幂等命中返回 `build_defect_stub`（空标题/空现象/nil reporter），回执内容不保真 | 部分：去重成立，回执内容待修 |
| 缺陷创建 kind | 抽屉 `defaultKind`/`lockKind` prop 未被解构消费；缺陷页 `handleCreate` 只传 `{ kind:"new", defaultStatus:"todo" }` → 实际 kind 为 `"task"` | 未接入（FR-DI-001 未满足） |
| 缺陷扩展字段来源 | 前端 `severity` 恒为 `"unknown"`、`actual_result`/`expected_result`/`fix_version` 恒 `undefined`；验证状态由 `status === "done"` 反推“已验证” | 未接入（违反证据诚实约束） |
| 多 Worktree 部分失败 | `defect/page.tsx:138` 单个 worktree 读取失败被 `catch {}` 吞掉，无失败范围与原因展示 | 未接入（FR-DI-006） |
| 验证独立性 | 比较“验证人 vs 报告人”，未按策略校验实际修复者/执行者 | 未接入（FR-DI-018） |
| 单一写入路径 | Lane Backlog / 缺陷页 / 抽屉三处新建均走本地 `store.addWorkItem`（`localOnly=true`），与 `/defects` REST 路由并行 | 未接入（§1.3 统合边界） |
| 其余模块整合 | Task 详情 CLI/Agent/取消/恢复/独立验证、AI 通知事件、BI 统计口径统一、设置深链修复均未完成 | 未接入 |

**验收状态**
AC-DI-01～08 全部为 `NOT_RUN`。上一轮 `dev@ddb0b6a6` 的失败结论、`dev@df672de7` 的源码复核
与本节实现状态分列，不得以任何一节的结论替代候选提交的端到端证据。

### 2026-11-23 实现与验收对照

- `dev@ddb0b6a6` 的模块整合验收未通过，问题包括缺陷创建入口、内存服务写入授权和状态/验证边界。四组前端测试 37 项通过；看板 5 项通过时 NEMA WASM 被临时替换为 JS 回退；Rust 缺陷 crate 编译通过但有 0 个测试。真实数据库、授权和浏览器端到端未验收。
- 随后 `dev@df672de7` 已在缺陷页接入统一任务抽屉，并加入租户/Project 检查、状态迁移检查及验证记录结构。创建模式仍未将 `defaultKind` 放入 `open`，抽屉读取 `open.defaultKind`；创建仍经本地 `addWorkItem`。缺陷数据汇总仍吞掉部分 Worktree 读取错误，扩展字段和验证状态缺少真实来源。
- 历史 `main@4f54b2c9` 在当时 dev 基线上增加内存迁移命令的修复版本字段和测试文件；该记录是历史比较，不代表当前工作区或生产部署。未重跑测试不能据此关闭生产门禁。
- 设计目标仍为 WorkItem owner 的 Bug 身份及授权事实。落地前须补齐创建/流转的身份和范围复验、修复版本及独立验证持久化、事务审计/Outbox 和失败恢复，并以同一候选提交执行 AC-DI-01～03。

| # | 缺口 | 状态 |
|---|------|------|
| G-1 | 外部问题系统导入或双向同步（连接授权、许可、字段映射、冲突策略） | 后续可选，不作为本期闭环前提 |
| G-2 | 真实 AI provider 接入（OpenAI/Anthropic 等） | 本仓不涉，走 `crates/star-llm/` |
| G-3 | 真实持久化（PostgreSQL writer/API） | ✅ **闭合**（G-11/G-15/G-16 三个子项均已闭合，见下） |
| G-4 | 工作流策略版本化 UI 配置 | 基本设计确定后实施，当前为策略数据结构 |
| G-5 | 桌面/窄屏/缩放/键盘/屏幕阅读器验收 | 以实际页面和辅助技术测试，失败提供文本原因 |
| G-6 | Tab 感知跳转消费逻辑（`router.replace('/?tab=...')`） | `GuardedLink` 消费 `targetTab`；新增 `ShortcutButtons.tsx` 提供渲染位（此前 shortcutButtons 只在 store、无 UI）+ 4 项测试 |
| G-7 | AI 数据出站与模型 profile | 部署前确认数据边界与 provider 策略 |
| G-8 | 审计/Outbox 投递端（消费者） | ✅ **闭合**：`PgDefectInboxStore` 真实实现（inbox 行 + 投影 + 游标同事务提交，冲突/缺口 → 挂起 fail-closed）；`OutboxRelay` + `run_relay_worker` 在 `main.rs` 启动（有 PG 才启动，无 PG 显式告警） |
| G-9 | Lane Backlog / Sprint / 独立看板入口收敛 | 🟡 **部分闭合**：Sprint Backlog quick-add 已改走 owner 创建命令（失败显式报错不落本地）；**Lane Backlog 与独立看板入口仍各有其路径** |
| G-10 | 缺陷扩展字段与验证结论的真实来源 | ✅ **闭合**（随 G-14） |
| G-11 | `defect.*` 六表的物理迁移文件与 RLS 策略 | ✅ **闭合**（2026-11-25）：`db/migrations/2026-11-25-defect-domain-phase-a.sql` — 15 表全 `ENABLE`+`FORCE ROW LEVEL SECURITY` + tenant 策略 + 审计禁改触发器；`pg_schema.rs` 与迁移逐表逐列一致 |
| G-12 | `defect.outbox` 增补 envelope 物理列 | ✅ **闭合**：迁移与 `pg_schema.rs` 补齐 envelope 全列 + `(stream_id, source_sequence)` 唯一 + `event_digest` 32B CHECK；写入端同事务写全列 |
| G-13 | 缺陷新建统一走 owner 写入路径 | ✅ **闭合**：抽屉新增 `onCreate` 接管回调；缺陷页 → `POST /api/v1/defects`（带幂等键）+ 回执刷新；`defaultKind`/`lockKind` 已解构，锁定时 Kind 只读 |
| G-14 | 缺陷扩展字段与验证状态接真实来源 | ✅ **闭合**：删除 `status==="done"` → "已验证" 反推，改用 `latest_verification`；三态渲染 + 来源不可用横幅 |
| G-15 | REST 路由使用真实会话身份 | ✅ **闭合**：`VerifiedDefectActor` extractor（fail-closed，缺已验证会话 → 401，无 header 兜底）；路由挂真实 JWT middleware |
| G-16 | `DefectService` 注入真实 `PgPool` | ✅ **闭合**：`STAR_DEFECT_DATABASE_URL`/`DATABASE_URL` → `connect_lazy`；无池时显式降级并标注 `degraded` + 原因 |
| G-17 | 多 Worktree 部分失败显式化 | ✅ **闭合**：逐 worktree 结果回执进 UI，失败可见，局部结果不标为完整 |
| G-18 | 缺陷错误码 → HTTP 状态码映射 | ✅ **闭合**：5 码全登记（403/403/409/409/422）+ 5 项契约测试 |
| G-19 | `fix_version` 与状态流转同语句原子写 | ✅ **闭合**：合并为单条 `UPDATE ... SET status, lifecycle_version, fix_version=COALESCE(...)` |
| G-20 | 验证独立性按实际修复者/执行者校验 | ✅ **闭合**：`Defect.fixer_id` 新字段（进入修复态时由已验证会话写入）；判据改为 `fixer_id` |
| G-21 | 缺陷域自有 4 表缺目标 DDL | ✅ **闭合**：迁移补 `defect.field_values`/`relations`/`comments`/`drafts`（含 `expires_at` TTL） |
| G-22 | `defect_status_event` 独立表缺失 | ✅ **闭合**（按 D-DI-05 推荐）：独立建表 `defect.status_events`（11 列，Append-only） |
| G-23 | 5 张外部 owner 表的协作契约未定 | ⬜ **仍未做**：属外部 owner，需逐表确认版本化契约与授权范围；本专题不自行建表 |
| G-24 | W 类表 retention 未定义 | ✅ **闭合**：`defect.drafts` 含 `expires_at`（默认 7 天）+ payload 1MiB 上限 CHECK |
| G-25 | `transition` 可直接置 `closed` 绕过验证 | ✅ **闭合**：PG 与 InMemory 两条路径在 `transition` 入口校验"须有通过的独立验证且 fix_version 匹配" |
| G-26 | 字段可写性策略与枚举↔PG 映射测试缺失 | 🟡 **部分闭合**：枚举↔PG 映射已有 9 项 UT（未知值不静默降级）；**字段可写性策略仍未实现** |
| G-5 | 桌面/窄屏/缩放/键盘/屏幕阅读器验收 | 🟡 **部分闭合**：缺陷页 10 项前端测试到位；辅助技术实测与浏览器 E2E 未做 |
| G-6 | Tab 感知跳转消费逻辑 | ✅ **闭合**：`GuardedLink` 消费 `targetTab`；新增 `ShortcutButtons.tsx` 提供渲染位（此前 shortcutButtons 只在 store、无 UI）+ 4 项测试 |
| G-9 | Lane Backlog / Sprint / 独立看板入口收敛 | 🟡 **部分闭合**：Sprint Backlog quick-add 已走 owner 创建命令；Lane Backlog 与独立看板仍各有路径 |

> **闭合汇总（2026-11-25）**：✅ 完全闭合 18 项（G-3、G-6、G-8、G-10～G-22、G-24、G-25）·
> 🟡 部分闭合 3 项（G-5、G-9、G-26）· ⬜ 仍未做/非本期 5 项（G-1、G-2、G-4、G-7、G-23）。
> 完整逐条状态与证据见 [DD §7 已知缺口](../detailed-design/DD-DEFECT-INTELLIGENCE-001.md#7-已知缺口显式列per-缺标比错标)。
> **闭合 ≠ 验收通过**：AC-DI-01～08 仍全部 `NOT_RUN`。
---

## §6.1 跟 SRS + DD 对齐自審 (per IPA 基本設計書 对齐自审)

| 对齐维度 | SRS 锚点 | BD 锚点 | DD 锚点 | 结论 |
|---|---|---|---|---|
| 业务目标 | §1.1.1 BR-DI-01～06 | §3.4.1 追踪矩阵 BR 列 | §2.3 追踪表 BR 列 | ✅ 三文档 BR 编号一致 |
| 功能要件 | §3 FR-DI-001～034 | §3.4.1 34 行 | §2.3 34 行 | ✅ 34/34，无缺号 |
| 非功能要件 | §6 NFR-DI-01～10 | §5 非功能设计 | §6.3 PT/UAT 阶 | ✅ 10/10 |
| 状態遷移設計 | §2.2 状態遷移設計 | §3.6 状態遷移設計（9 状态逐值） | §2.2 状態機全图 + 15 条迁移表 | ✅ 状态集合一致（9 值）；迁移表在 DD 展开 |
| 数据模型 | §5.1 逻辑数据清单 | §2 + §2.1 W/T/M 100% 自審 | §0 + §4.2 + §4.3 + §4.4 | ⚠️ 逻辑 13 表全覆盖，物理 DDL 6/13（G-21/G-22/G-23） |
| 接口契约 | §5.2 接口与授权 | §3.2 接口契约摘要 | §1.0 已接线 + §1.0.1 目标 | ⚠️ 契约一致；已接线 6 条均走内存（G-16） |
| 画面 | §4 画面与操作要件 | §1 逻辑上下文 | §3.2～§3.2.4 | ✅ 映射完整（G-14/G-17 未接线） |
| テスト設計 | §7 AC-DI-01～08 | §4.6 テスト設計方針（5 阶梯） | §6.3 テスト設計 5 階梯 | ✅ 策略与阶梯一致；**实际执行 0** |
| 制约/前提/依存 | §8.1～§8.3 | §4.5 制約・前提・依存 | §0.2 制約・前提・依存 | ✅ 三层一致 |
| 决策点 | §8.5 D-DI-01～04 | §5.2 D-DI-01～06 | §0.3 D-DI-01～06 | ✅ 同编号同推荐项 |
| 缺口登记 | §8.3 缺口编号登记 | §6 G-1～G-24 | §7 G-1～G-26 | ✅ 编号口径一致，总数 26 |

**自审结论**：BD 与 SRS / DD 在编号、状态集合、契约、决策与缺口口径上**一致**；
差异全部集中在**物理落地程度**，且已在 §6 与 DD §7 显式登记为可验证缺口（无隐藏差异）。


## §7 阶段交付物

| 阶段 | 交付目标 | 出口 |
|------|----------|------|
| P0 — 缺陷闭环 | Bug WorkItem、授权列表/详情、分诊、修复关联、验证、历史、并发与幂等 | 明确 WorkItem/RunTaskCard owner 与状态映射，打通真实持久化和授权；AC-01～03 通过 |
| P1 — 智能与协作 | 可追溯建议、重复候选、受控 Agent、推送与 BI | P0 的权威版本、证据和权限契约可用；AC-04～06 通过 |
| P2 — 治理增强 | SLA、批量治理和外部连接 | 工作日历、迁移与连接契约；AC-07/08 及对应接口专项通过 |

> WBS 阶段映射（实施排期见 `docs/architecture/DEFECT-WBS-2026-11-23.md`）：
> WBS Phase A（PG 持久化）+ Phase B（审计/Outbox）+ Phase C（`defects.rs` 路由）对应 P0；
> Phase D（缺陷页面完善）+ Phase E（其余模块整合）对应 P0 尾段与 P1；
> Phase F（测试与交付）覆盖 AC-DI-01～08 的证据登记与发布门禁。

---

## §8 签字栏 (Sign-off)

| 角色 | 姓名 | 状态 | 日期 |
|---|---|---|---|
| 修订人 (author) | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手 | ✅ 2026-11-24 JST | 2026-11-24 JST |
| 审批 (架构师) | 架构师 (Mavis 接手 agent per DEC-008) | ✅ 2026-11-24 JST | 2026-11-24 JST |
| QA Lead | 未到位（per DEC-008 一人公司编制） | ⏳ 待人到位后追溯 | — |
| SRE Lead | 未到位 | ⏳ 待人到位后追溯 | — |

> 签字栏不代表验收通过；验收状态以 SRS §7 AC 表的 `NOT_RUN` 登记为准。

---

## 修订历史

| 日期 | 版本 | 内容 |
|------|------|------|
| 2026-11-22 | v1.0 | 建立智能缺陷管理基本设计：逻辑上下文、W/T/M 事实所有权、模块与接口、数据库设计、非功能设计、已知缺口、阶段交付物 |
| 2026-11-23 | v1.1 | 补充历史验收、dev 与 main 后续实现差异及未关闭的生产门禁。 |
| 2026-11-24 | v1.2 | 对齐 SRS 2026-11-24 现行适用说明（统合事实源、证据诚实约束）；登记 `defect.*` schema 实现映射、PG 适配器 owner 事务设计、jira 风格卡片与看板标签页布局；新增缺口 G-8～G-10 与 WBS 阶段映射。 |
| 2026-11-24 | v1.3 | 补充创建身份、部分失败、独立验证和 FR/AC 追踪；明确新物理表与 WorkItem owner 关系待裁决，限定历史实现记录时点。 |
| 2026-11-24 | v1.4 | 新增 §0.2 “物理事实优先”约束与 §3.5 单一写入路径及四项物理接线判定规则；§4.4 增补物理 DDL 落地要求（RLS、Outbox envelope 列）；§6 按四项判定重写实现状态表并新增缺口 G-11～G-20。 |
| 2026-11-24 | v1.5 | 按 IPA SEC 標準 基本設計書 模板补齐：头部 IPA 模板声明 + 守门基线 + 改訂人/承認/日付/受众/対象範囲/対象バージョン/適用プラットフォーム/機能数/データモデル；新增 §-1 文書情報 表；新增 §2.1 13 表 W/T/M 100% 覆蓋自審表（含物理落地状态）；新增 §3.4.1 完整追踪矩阵（34 FR → BR → 模块 → 机制 → AC）；新增 §5.1 跟现有守门关系表；新增 §5.2 决策点 D-DI-01～06（每项带推荐项）；新增 §7 签字栏；§6 新增缺口 G-21～G-24。 |
| 2026-11-24 | v1.6 | IPA 自审第二轮补齐：新增 §3.6 状態遷移設計（9 状态逐值 + 5 条基本设计层流转约束，与 DD §2.2 状态集合一致）；新增 §4.5 制約・前提・依存（基本设计级）；新增 §4.6 テスト設計方針（5 阶梯 + 4 条测试硬约束）；新增 §6.1 跟 SRS + DD 对齐自審表（11 个维度）。版本号与头部声明同步升 v1.6。 |
| 2026-11-25 | v1.7 | 缺口补缺后同步：§6 缺口表按 DD §7 权威状态重写（G-11～G-26 逐条标注闭合证据，并补入 G-25/G-26/G-5/G-6/G-9）；新增闭合汇总（18 完全闭合 / 3 部分闭合 / 5 仍未做或非本期）。§2.1 W/T/M 自审表的物理落地状态按 15 表实际迁移更新。版本号与头部声明同步升 v1.7。 |
| 2026-12-04 | v1.8 | 对齐 SRS v1.6、DD v1.7 与 WBS v1.7：更新 13 个逻辑表的 migration 物理状态，新增 CA-01～05 当前 crosswalk 并标记历史快照；按 dev@4f8cc2c8 更新 CA03 digest/replay/授权修正与 19+18 测试结果，保留 4 PG ignored 和旧回执兼容风险；CA-05 OPEN，目标环境未验收。 |
