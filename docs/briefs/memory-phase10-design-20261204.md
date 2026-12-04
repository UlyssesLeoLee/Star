# Brief: memory-phase10-design-20261204

**Agent**: codex-memory-phase10-designer
**Phase**: WBS Phase 10.1–10.7
**Created**: 2026-12-04

---

## 目的

完成记忆管理 Phase 10 的需求与设计交付：把当前 SRS/基本设计中的逻辑范围、owner、审批、血缘、失效、Run 快照、UI 与验收合同收敛为可评审的详细设计和测试设计，并同步 Lane Workspace WBS 的“设计完成”和“实施未接入”状态。

## lane 与授权

用户已明确要求继续完成 WBS，且已授权使用隔离 worktree 和子代理。本 lane 独占以下路径：

- `docs/requirements/SRS-MEMORY-MANAGEMENT-001.md`
- `docs/basic-design/BD-MEMORY-MANAGEMENT-001.md`
- `docs/detailed-design/DD-MEMORY-MANAGEMENT-001.md`
- `docs/test-design/TD-MEMORY-MANAGEMENT-001.md`
- `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md`
- `docs/briefs/memory-phase10-design-20261204.*`

工作区：`D:\Star\.worktrees\memory-phase10-design-20261204`；分支：`codex/memory-phase10-design-20261204`；起始基线：`dev@35e7e7225b2f80cc110eb1076c438a9c4973505d`。

你与其他代理并行工作。不得回滚、覆盖或清理其他 lane 的改动；只提交本 manifest 路径内的必要改动。不得读取或改动 `docs/implementation-plans/**`，不得释放任何现有 lane 登记。

## 当前证据与限制

1. 现有 `SRS-MEMORY-MANAGEMENT-001.md` v0.2 与 `BD-MEMORY-MANAGEMENT-001.md` v0.2 已定义六种持久 scope、五种独立 kind、Task Card/Canvas 隔离、owner receipt、candidate、provenance、auth-first retrieval、invalidation/forget、RunMemorySnapshot、W/T/M 逻辑分类和 AC-MM-01..08；二者都仍标 Draft / NOT_RUN，且没有 Memory 管理详细设计或测试设计文件。
2. `WBS-LANE-WORKSPACE-001.md` 当前 Phase 10.1–10.7 均 OPEN/NOT_RUN，明确记录当前 Task Card/Canvas owner 与目标模型不一致、Project canonical owner API/Memory schema/TTL-forget receipt/Runtime snapshot 未被源码证实；在实施门关闭前不授权代码实现。
3. `docs/reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md`、`docs/reviews/MEMORY-MANAGEMENT-DESIGN-REVIEW-001.md` 与 `docs/reviews/MEMORY-DESIGN-REMEDIATION-REVIEW-001.md` 是现有证据入口。已知 `dev` 中 legacy `/api/v1/memory` 生产路由卸载只关闭不安全入口，不能证明 scoped durable capability 已实现。
4. Codebase Memory MCP 在此前读取中返回 `Transport closed`，CodeGraph 项目两次查询额度已用完；不得声称图索引或 coverage 完整。此 lane 是文档设计，不对未验证的当前代码实现作结论。

## 工作内容

1. 细化 SRS 和基本设计，消除可由产品/架构硬约束确定的歧义；分清定义完成、实现接入、运行验收三个状态。将审批策略定为保守设计默认：Agent 永远不能批准自己产生的 candidate；共享 Task Card/Canvas/Worktree/Lane/Project scope 的提议者与审批者必须是不同 actor；user-global 只允许该 actor 对本人明确逐字审阅/编辑的通用偏好作显式确认，Agent 生成内容仍须该 actor 显式审批。标记这是 Mavis 的设计选择，不伪称此前 Ulysses 拍板。
2. 新建 DD，定义版本化 owner contract 与 API/event/receipt 逻辑接口，Memory Owner / Source Owner / Context Owner / Run Owner 责任界线，读写状态机、事务边界、idempotency、授权当前性、故障语义、Run snapshot/cancel-drain、UI 交互合同和安全/性能预算；缺失 Project owner API 时只定义所需契约，不冒称已有接口。
3. 新建 TD，将 FR-MM-001..010 与 AC-MM-01..08 映射至单元、owner integration、PostgreSQL/RLS、多 owner 故障注入、UI、E2E、性能和目标环境验收；写清 prerequisite、证据格式、NOT_RUN 条件与不能用 mock 代替的 gate。
4. 覆盖详细设计中的全部逻辑数据对象并按 AGENTS.md 分类 W/T/M：候选/缓存/lease 为短 TTL Work；memory revisions、lineage/receipts、invalidation/forget、Run snapshot 与审计为 Transaction；scope/kind/retention/profile/policy 为 Master。明确实际物理表、索引、RLS、目标 owner API/receipt 若未验证仍为 implementation blocker。
5. 更新 WBS Phase 10：可将已经完整定义并有 SRS/BD/DD/TD 追踪的**设计子项**标记为设计产物完成；任何需要 owner API、存储/索引、profile、UI 真实连接、运行时行为或目标环境的项必须保留实施 OPEN、AC NOT_RUN。若 WBS 主项混合设计和实现，应拆分子项，避免把设计文档完成写成产品能力完成。修正 header/history 版本冲突但不得编造历史；历史形态需 `git log -p --follow <file>` 实证。

## 硬约束

- 遵守仓库 `AGENTS.md` 中 Worktree/Lane/Branch 层级、Task Card 为 Branch 子项、Canvas 为 Lane 资源、Worktree binding 可选、owner 本地事务、版本化 profile/digest、授权 currentness 与 W/T/M 100% 分类规则。
- 不修改源代码、schema/migration、API implementation 或 UI；不声称 PostgreSQL/Neon、RLS、owner currentness、Runtime、E2E、性能、生产或发布已验证。
- 不把 GLOBAL chat 解释为 user-global authorization；不把 RunMemorySnapshot 或历史 receipt 当作当前授权。
- 所有因缺少真实 Project/Task Card/Canvas/Run owner 合同而不能实现的工作明确列为 fail-closed gate，不用 mock/seed 补齐。
- 文档逐条追踪 10.1..10.7、FR、AC 与 W/T/M；内部版本/日期和索引链接一致；保留未决环境与外部 owner 项。

## 交付与验证

- 仅交付本 brief manifest 内文件；对 Markdown 执行 `git diff --check`、相对链接目标检查、FR/AC/WBS 覆盖审计、W/T/M 100% 逻辑对象检查。
- 不运行测试或目标数据库命令；此 lane 只产出文档设计和测试计划，不把计划当执行证据。
- 先检查 diff 与状态，再提交。commit author 使用 `Ulysses <ulysses@mavis.local>`；commit message 的 subject/body 必须包含 `docs/briefs/memory-phase10-design-20261204.md` 与 `scripts/automation/dispatcher.py`。
- 不 rebase、merge、push、release lane 或清理 worktree；交由父代理独立审查后集成。
- 输出列明交付、验证、未决实施门、任何因历史/源证据不足而保留的状态。

## Codebase graph and coverage note

Codebase Memory MCP (`list_projects` / `check_index_coverage`) previously returned `Transport closed`; CodeGraph's two-call project budget is exhausted. Parent supplied current document evidence and the bounded source audit result above. Treat graph coverage as unknown; cite exact local documents for design claims.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
