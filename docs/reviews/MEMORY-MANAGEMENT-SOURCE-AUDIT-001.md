# MEMORY-MANAGEMENT-SOURCE-AUDIT-001 — 源码与资源 Owner 审计

> 审计基线：STAR 仓库 D:\Star，本 lane 以 dev@e18d913841824f9970e2d0a19d59e1a55ce33b8b 为基线。
> 状态：源码审计草稿；不构成需求批准、生产安全认可或实现授权。
> 日期：2026-12-03。

## §0 目的与范围

核对 Memory 管理 Phase 10 所依赖的当前源码事实：Memory 记录和 API、Project/Lane/Worktree/Task Card/Canvas/Run/Agent 的身份与授权边界、持久化迁移和现有测试证据。此报告只记录源码中能证实的内容；未检查目标环境的迁移应用状态，也未运行测试。

## §1 证据与发现矩阵

| ID / 严重度 | 发现 | 当前源码证据 | 限制 |
|---|---|---|---|
| F-01 / P0，生产启用阻断 | /api/v1/memory 被生产组装挂载，但 Memory handler 没有请求身份/授权 extractor，生产组装也没有覆盖该 supplemental router 的鉴权层。 | crates/star-api-rest/src/lib.rs:170-190 将 routes::memory::router() 挂到 build_supplemental_routers()；lib.rs:230-248 将它 merge 进 build_production_app()；crates/star-api-rest/src/main.rs:155-163,193-195 将该 app 直接交给 axum::serve。Memory handler 的参数只有 State/Json/Path：crates/star-api-rest/src/routes/memory.rs:168-171,210-213,239-242,263-266。 | 结论是进程内 Axum 源码装配没有显示该路由的授权边界；未对部署、反向代理或运行环境发请求。不得扩大为已观测到外部攻击。 |
| F-02 / P0，数据隔离阻断 | Memory 写入固定 tenant_id = Uuid::nil()，写入者可提交任意 agent_id；列表可枚举当前进程已知 agent 的全部记录，agent 列表与删除也仅按用户提供的 ID/record ID 访问。 | routes/memory.rs:182-202,210-257,263-291。共享 Memory 状态由 OnceLock 保存：routes/memory.rs:83-100。 | 这是当前实现边界，不是已运行攻击验证。 |
| F-03 / P1，Owner 契约冲突 | Phase 10 写明“Task Card 是 Branch 子项、Canvas 是 Lane 资源且 Worktree binding 可选”；现有 Run Task Card 数据契约则以 tenant + Project + Engineering Run 为 canonical owner，Repository/Branch/workspace 是可选上下文。当前 Group Canvas 主表按 tenant + worktree + canvas 定位，且有必需 Worktree 外键，没有 lane_id。必须先定义是否为不同对象或需要迁移，不能把两套语义直接视作相同。 | WBS docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md:115；Task Card owner db/migrations/2026-10-15-run-host-independent-task-owner.sql:21-50；Canvas registry db/migrations/2026-09-29-worktree-group-phase-3-canvas.sql:20-45；Group Canvas 路由 crates/star-api-rest/src/group_api/canvas.rs:922-985。 | 源码只证明当前 Group Canvas 和 Run Task Card 的契约，不能替设计决策选择新 Memory scope 的目标 owner。 |
| F-04 / P1，Memory 身份与持久化不足 | MemoryRecord 只有 tenant、agent、kind、内容、创建时间和权重，没有 Project/Lane/Worktree/Task/Canvas/Run scope identity、source lineage、审批、revision、expiry。Short-term 与 Long-term 都是进程内 RwLock<HashMap>；没有 Memory 专用数据库迁移。 | crates/star-memory/src/lib.rs:32-49,71-88,90-117；crates/star-memory/src/short_term.rs:11-40；crates/star-memory/src/long_term.rs:11-29,40-60,91-96。SQL 文本检索未发现 CREATE TABLE/CREATE SCHEMA 命名为 Memory 的迁移。 | db/migrations 不在 Codebase Memory 索引范围；此负面结论来自直接 SQL 文本检索，不代表证明不存在使用其他名称的实现。 |
| F-05 / P1，TTL/forget 语义不足 | Short-term 注释称“短 TTL”，实际实现仅按每 agent 的 ring-buffer 数量淘汰最旧记录，不按时间过期；Long-term 只拒绝物理删除，没有 durable archive/forget、来源撤权、失效 receipt 或审计链。 | crates/star-memory/src/short_term.rs:1,11-16,27-41,75-86；crates/star-memory/src/long_term.rs:11-29,40-60,91-96；记录没有 expiry 字段见 crates/star-memory/src/lib.rs:32-49。 | 现有注释不能充当 TTL 或保留周期验收证据。 |
| F-06 / P1，Agent Runtime 只是引用 | Runtime MemoryRef 只有 memory_id 与 memory_type；ECS World 把 ref 放在进程内 HashMap 中。没有 scope、授权 receipt、Profile digest、Memory 内容 Store 或 Memory API 集成。 | crates/star-agent-runtime/src/components.rs:86-95；crates/star-agent-runtime/src/ecs.rs:55-68,191-197。 | 这证明 ECS 引用形状，不证明未来 provider 的设计不可实现。 |
| F-07 / P2，UI 不代表 user-global owner | MemorySettingsPanel 当前只将 GLOBAL.md 与 Project AGENTS.md 内容保存在浏览器 localStorage；代码明确注明后端 Memory API 未接入。这个 global 是浏览器本地键，不是经身份验证的账户级 user-global Memory Owner。没有 Task Card/Canvas scope 面板。 | frontend/src/components/settings/MemorySettingsPanel.tsx:25-33,37-75,79-85。 | 本审计只核验此组件，不代表全仓 UI 功能清单审计。 |

### 1.1 现有资源 Owner/授权事实（仅按源码证据）

| 资源 | 可确认的当前事实 | Memory 对接缺口 |
|---|---|---|
| Project | domain-project::ProjectRepository 抽象存在；在 crates 范围内仅发现 InMemoryProjectRepository 实现（crates/domain-project/src/lib.rs:415-439,445-460,683-755，impl ProjectRepository for 检索只找到 line 711）。另有持久的 permission.project_role_binding SCD2 membership 与 tenant RLS（db/migrations/2026-09-29-worktree-group-phase-2b.sql:10-48,102-109），Group APIs 会直接用它授权。当前源码未证实 Project identity、0..N Repository association 与成员事实由一个 Project Owner API 统一管理。 | Memory 不可把 Project ID、JWT claim 或 membership 快照当作 Memory 授权回执；需确认 canonical Project owner/API 及当前 ACL 读取契约。 |
| Lane | Group API 有 /projects/{project_id}/lanes，创建时校验 project:write、当前 project_role_binding 与管理员角色（crates/star-api-rest/src/group_api/worktrees.rs:1547-1600）。有 PgLaneRepository 和 lane/Worktree binding SQL（crates/worktree-service/src/lane_repository.rs:20-92,110-150）。 | crates/worktree-service/migrations/2026-11-20-lane.sql:4-5 明确写明迁移尚未注册到 db/migrations/ 链，实际 apply 是集成待办；目标 DB 是否具备表未验证。Memory scope 还未绑定 Lane ID/ACL receipt。 |
| Worktree | multica.worktree_project_binding 是有有效期的 Project→Worktree 关系，Worktree 的 project_id 被注释为投影（db/migrations/2026-09-29-worktree-group-phase-2b.sql:50-109）；Group APIs 在事务中复核当前 Project/Run/Worktree 权限。 | Memory 仍无 worktree identity/lineage；不可从 agent_id 或本地 checkout 推断授权。 |
| Run | multica.engineering_run 是 collaboration workspace identity，与 task_execution_run.run_id 不同；目录迁移注释指出该阶段没有 admission snapshot（db/migrations/2026-10-01-engineering-run-directory.sql:126-138）。Group API 按当前 Project 与 Run role binding 查询授权（crates/star-api-rest/src/group_api/engineering_runs.rs:376-429）。 | WBS 的“Run snapshot”须明确是 Engineering Run 还是执行 Run，并定义固定 profile/version/digest、授权撤销处理与 owner receipt。当前 Memory 不接任一 Run owner。 |
| Task Card | PgRunTaskCardAdapter 是 PostgreSQL 写入适配器；创建/审计/幂等回执在 owner transaction 中写入（crates/infrastructure/src/run_task_card_pg.rs:147-212）。Group API 构造 context 前会校验当前 Run 与可选 Worktree binding（crates/star-api-rest/src/group_api/work_items.rs:1275-1328）。SQL 当前 canonical owner 是 tenant+Project+Engineering Run，Branch 可空/可选（db/migrations/2026-10-15-run-host-independent-task-owner.sql:21-50）。 | 需厘清 WBS“Branch 子项”与当前 Run Task Card 是否为同一对象；Memory 不得绕过 Run Task Card owner 写 task scope。 |
| Canvas | Group Canvas 走授权 Worktree、Project/Run role、device generation，再在事务中读写 Postgres（crates/star-api-rest/src/group_api/canvas.rs:772-823,922-985,1942-1995）；其表主键版本以 tenant/worktree/canvas 定位（db/migrations/2026-09-29-worktree-group-phase-3-canvas.sql:20-45）。 | 现有 Group Canvas 没有 Lane ID；WBS 的 Lane Canvas/可选 Worktree binding 需单独决策或兼容迁移。Memory 不得直接写 Canvas 表。 |
| Agent | MemoryRef 是 Agent ECS 里的引用组件，不是授权主体或内容 owner（crates/star-agent-runtime/src/components.rs:86-95、crates/star-agent-runtime/src/ecs.rs:55-68）。 | 需要区分用户提交的 agent_id、Agent Runtime entity、执行 Run 与 memory owner。 |

### 1.2 Phase 10 源码验收对应表

| WBS 项 | 当前源码结论 | 阻断项 | 当前状态 |
|---|---|---|---|
| 10.1 Scope 与 owner contract | Project、Lane、Worktree、Run、Task Card、Canvas 各有不同程度的身份/授权来源；Task Card 与 Canvas 现有持久化 owner 和 WBS 拟定语义有差异。 | 需要确认 Project/Repository owner API；明确 Branch Task Card 是否与 Run Task Card 同一对象；明确 Lane Canvas 与 Worktree Canvas 的关系；固定每个 Memory scope 的 canonical ID/owner receipt。 | OPEN / NOT_RUN |
| 10.2 授权过滤、继承与隔离 | Group API 存在按当前项目、Run、Worktree、scope 的授权检查；Memory endpoints 没有 Actor/owner 校验，tenant 为 nil，列表跨当前 MemoryStore。 | Memory 必须接入各 source owner 的当前 ACL；先授权再检索；定义 GLOBAL chat 与 user-global 的分界，scope 缺失/授权未知时 fail closed。 | OPEN / NOT_RUN |
| 10.3 Candidate、审批、晋升与 forget | Memory API 只有普通写/读/列表/删除；长期删除为拒绝；没有候选审批、跨 scope 目标确认或 receipt。 | 定义 owner 参与的显式审批、来源摘要、拒绝/禁用/forget 与幂等 receipt；候选 expiry 必须按时钟执行，不可用容量 eviction 替代。 | OPEN / NOT_RUN |
| 10.4 Lineage、保留与 invalidation | Record 无 lineage/revision/expiry/approval 字段；无 Memory migration 或 durable audit。 | 定义 source identity/revision/digest、W/T/M retention、owner transaction/receipt、撤权/归档/删除后的失效与重建。 | OPEN / NOT_RUN |
| 10.5 Run snapshot、预算与取消 | Runtime MemoryRef 不含 scope/profile/digest；Engineering Run 与 execution Run 身份不同；Memory API 不参与 Run snapshot。 | 先确定 Run 类型与 snapshot owner，固定 allowlist/profile/version/digest/budget/cancel/drain，以及提交点 live re-authorization。 | OPEN / NOT_RUN |
| 10.6 UI 入口与范围提示 | MemorySettingsPanel 只保存本地 Global/Project 文件，不包含 Task Card/Canvas、来源审批或服务器 owner 状态。 | 需要在授权的 Task Card 子窗口、Canvas、Project/Lane/Worktree 上下文中设计入口，并明确 local-only / connected / denied 状态。 | OPEN / NOT_RUN |
| 10.7 验收和实施门 | crates/star-api-rest/tests/memory_endpoints.rs:30-50,83-172 直接组装 isolated in-memory router；测试覆盖 CRUD，不证明生产认证、DB/RLS、scope owner 或撤权。crates/star-api-rest/tests/production_router.rs:452-492 只用带 token 请求确认 supplemental route 不是 404，不断言访问控制。 | AC-MM-01～08 仍需逐条映射到 owner contract、DB/ACL/失效集成证据与目标环境；须先关闭 10.1-10.6 的阻断门。 | OPEN / NOT_RUN |

## §2 验证摘要

- 已直接读取本 lane 当前 checkout 中上述 Rust/TypeScript/SQL 文件和 Phase 10 WBS 项，依据路径与行号记录证据。
- Codebase Memory 项目 STAR-D-Star 根为 D:/Star，索引 generation 为 2026-11-15T15:38:24Z；候选源码路径显示 metadata_changed，Lane 仓储和其 crate migration 为 not_tracked。因此对这些源码使用了当前 checkout 直接读取。
- Codebase Memory 将 docs 与 db/migrations 报告为 not_indexed_dir。已直接读取 WBS、owner SQL migrations 与 lane crate migration；覆盖信号是 best-effort，不视为完整性证明。
- SQL 文本检索未发现 Memory 命名的 schema/table migration；Memory Owner 的目标数据库迁移状态未检查。
- 未运行测试、数据库迁移或部署验证。

## §3 已知缺口

1. 本审计未检查 SRS/BD 中每项设计是否彼此一致；该工作由 design-review lane 处理。文档索引未被 Codebase Memory 收录。
2. 未连接目标 PostgreSQL，不能证明 lane、canvas、task、Run migrations 已在目标环境应用；Lane migration 自述仍未注册到统一 migration 链。
3. 未检查线上网关/代理是否提供额外认证；生产 app 本身的 Memory route 组合没有可见授权边界。
4. E:\AssetsLake 当前不存在于此环境；未对外部资产作复用/许可结论。

## §4 子代理失败接手清单

本 lane 未派生额外子代理，无子代理失败或散落源码改动。输出仅为本报告；未触碰实现、SRS、BD 或 WBS。

## §5 守门与建议关闭顺序

1. 在生产路由具有真实 ActorContext、owner-scoped 查询和回执前，先对 Memory CRUD fail closed 或禁用生产挂载；不得用 Uuid::nil() 或 agent_id 代替 tenant/user/owner 授权。
2. 先裁定 Project/Repository owner、Task Card（Branch 子项与 Project+Run Task Card 是否同一对象）、Canvas（Lane 资源与当前 Worktree owner 是否同一对象）及 Engineering Run/执行 Run 的契约。
3. 再定义 Memory Owner API、owner 当前 ACL 复核、显式 scope allowlist、Memory record schema/lineage/W-T-M retention 与 durable receipt。
4. 对 source owner 只经 owner API/transaction 读取或写入；不让 Memory 跨 owner 写表，不把 JWT membership 快照、UI localStorage、mock/seed 当作持久授权证据。
5. 最后接入 Run snapshot 与 Agent MemoryRef，并设计 owner 撤权、forget/invalidation、资源预算与独立验收。任何未完成 owner/profile/storage gate 的 WBS 行继续 OPEN/NOT_RUN。

## §6 审核状态

此文为源码审计结果，不是 Mavis 终审、需求批准或实施授权。需要由根代理结合 design-review 报告复核后再集成。

## §7 修订历史

| 日期 | 版本 | 修订人 | 内容与触发 |
|---|---|---|---|
| 2026-12-03 | v0.1 | Ulysses（一人公司 12 角色 per DEC-008） | 新增 Memory 管理源码/Owner/授权审计，响应 Memory Phase 10 关闭准备；待根代理 Mavis 复核。 |
