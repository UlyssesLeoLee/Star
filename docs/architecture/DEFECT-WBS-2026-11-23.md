# DEFECT-WBS — 缺陷管理模块交付工作分解结构

版本：v1.7 · 2026-12-04 · 当前源码/测试基线 dev@4f8cc2c8e241b06294ac7e068b4e29b1c558053d · 设计文档：SRS v1.6 / BD v1.8 / DD v1.7
适用：`crates/domain-defect`、前端 `/defect` 页面、`star-api-rest` 路由、SRS/BD/DD 设计文档（IPA 模板对齐版）  
发布门禁：稳定版在所需门禁通过前维持 NO-GO（per 用户发布门禁）。  
状态判定口径：基本设计 §3.5.2 四项判定（调用可达 / 物理持久化 / 授权真实 / 数据同源）。

> **当前快照口径（2026-12-04）：** 当前源码按 dev@4f8cc2c8e241b06294ac7e068b4e29b1c558053d 核对；cargo test -p domain-defect --all-targets -j 4 在此候选上 19 个单元与 18 个生命周期测试通过，4 个 PostgreSQL 测试因缺少 disposable DB URL 而 ignored。目标 PostgreSQL/Neon、REST 契约、浏览器 E2E、生产部署和稳定发布均未验收，保持 NOT_RUN / NO-GO。SRS/BD/DD 文档同步登记为 WBS-CA-04 COMPLETE；其余验收门状态不因此改变。

---

## 总览

| 阶段 | 目标 | 状态 | 验收标准 |
|------|------|------|----------|
| Phase A | PostgreSQL 持久化（缺陷/验证/建议表 + 迁移） | **部分完成** | PG schema、15 表迁移、`PgDefectService` 与事务写入已有源码；迁移未在目标 PG 执行。Lane/Worktree 归属校验与真实 PG 测试仍开；必需 CAS 代码和单测已完成，PG 集成验收仍开（WBS-CA-01/02）。 |
| Phase B | 审计 + Outbox 接线 | **部分完成** | 审计和 Outbox 写入位于 PG owner 事务，物理 envelope 列已在迁移中；请求摘要比较与完整原回执回放源码及单测已集成，PG/目标 DB 验收仍未运行；旧活跃回执可能因摘要格式变化在过期前返回 409（WBS-CA-03）。 |
| Phase C | `defects.rs` 路由接入 `star-api-rest` | **实现部分完成，集成验收未运行** | 六个端点、已验证 `AuthUser` 提取、PG pool 注入与缺 PG 时 503 fail-closed 已有源码；REST 契约测试文件存在，但当前未执行；真实 PG/Neon 未验证。 |
| Phase D | 前端缺陷页面完善（P0-3） | **实现部分完成，验收未运行** | Bug 类型锁定、owner 创建回执、扩展字段三态与多 Worktree 部分失败已有源码和对应 Vitest 用例；权限/恢复、完整浏览器流程和本轮定向测试未验收。 |
| Phase E | 剩余模块整合（P1：Lane/BI/CLI/Agent/通知/插件深链） | **进行中** | E.5.1 插件设置深链已完成；Lane Backlog、任务详情 CLI/Agent 闭环、统一统计、授权通知与 Hooks/策略深链仍开。 |
| Phase F | 测试与交付 | **部分完成** | 当前 dev@4f8cc2c8 定向 domain-defect all-targets 为 37 passed（19 unit + 18 lifecycle）/ 4 PG ignored；旧基线 rustfmt、全包 fmt/clippy/REST 阻塞证据须重跑确认。目标 PG/Neon、浏览器 E2E 与发布门仍未验收；AC-DI-01～08 保持 NOT_RUN / NO-GO。 |

---

## Phase A — PostgreSQL 持久化（用户已绑定 Neon，立即开始）

### A.1 依赖与表设计
- [x] A.1.1 `crates/domain-defect/Cargo.toml` 添加 `sqlx`（workspace 版本，features: postgres/uuid/chrono/json/macros/runtime-tokio-rustls）
- [x] A.1.2 新增 `crates/domain-defect/src/pg_schema.rs`：定义 `defect.work_items`、`defect.verifications`、`defect.suggestions`、`defect.command_idempotency`、`defect.audit_events`、`defect.outbox` 表 DDL（按 `multica.*` 命名空间惯例，使用 `defect.*`）
- [x] A.1.3 新增 defect 迁移脚本：`db/migrations/2026-11-25-defect-domain-phase-a.sql` 当前存在，含 15 张表、15 张表的 `ENABLE`/`FORCE ROW LEVEL SECURITY`、审计/状态事件 append-only 触发器及 Outbox envelope 列。**只证明迁移文件已落地；未证明目标 PostgreSQL/Neon 已应用。** G-11/G-12 中迁移/schema 子项的代码侧缺口关闭；幂等回执缺口单列为 WBS-CA-03。

### A.2 PG 服务实现（参考 `crates/infrastructure/src/run_task_card_pg.rs` 模式）
- [x] A.2.1 `PgDefectService` 实现 `DefectCommandPort` / `DefectQueryPort`；写命令开 PG 事务并设置 tenant/actor scope，再授权检查、幂等锁、写事实和提交（`crates/domain-defect/src/pg_service.rs`）。**真实数据库事务行为仍待 PG 验收。**
- [ ] A.2.2 `create_defect` 已检查 actor tenant 与 Project，但请求中的 `lane_id` / `worktree_id` 被直接写入缺陷表，当前实现未核验它们与已授权 Project/Lane/Worktree 的 owner 关联。补齐版本化 owner 校验或从已授权上下文导出绑定，并覆盖跨 Project、跨租户及无权 Lane/Worktree 拒绝。见 WBS-CA-01。
- [x] A.2.3 状态机、行锁与必需 CAS 已实现；缺失 `expected_version` 在幂等查询前拒绝，过期/匹配/PG `i32` 范围溢出由安全转换处理。4 项单测通过；PG 集成验收仍开放（A.3.3 / WBS-CA-02）。
- [x] A.2.4 `submit_verification` 写入验证者、修复版本、方法、结果和证据，并按实际 `fixer_id` 执行独立性检查；管理员例外需要显式理由（源码：`pg_service.rs` 与 `check_defect_verify_capability`）。DB 行为尚未在本轮验证。
- [x] A.2.5 PG 命令路径在同一事务内写审计与 Outbox；禁止跨 owner 直接写表（源码：`pg_service.rs` 的 `insert_defect_audit` / `emit_defect_outbox`）。真实投递与恢复仍待验证。

### A.3 集成与降级
- [x] A.3.1 `InMemoryDefectService` 仅作为显式测试实现；生产 `service()` 从 `STAR_DEFECT_DATABASE_URL` / `DATABASE_URL` 构造 PG pool 并注入 `PgDefectService`，缺少 pool 时 fail-closed 返回 503（`routes/defects.rs`）。**运行环境是否有配置及 PG 是否可达未验证。** G-16 代码侧关闭。
- [x] A.3.2 `cargo check -p domain-defect` 通过（2 个 dead_code warning，非新增错误）
- [ ] A.3.3 PG 集成测试仍未运行：`crates/domain-defect/tests/defect_independence_pg.rs` 用例标记 `ignore` 并要求 `STAR_DEFECT_TEST_DATABASE_URL`；本轮未提供目标 DB 执行证据。迁移文件和连接配置代码已存在，不能再以“无迁移文件”解释阻塞。

---

## Phase B — 审计与 Outbox 接线

### B.1 真实端口实现
- [x] B.1.1 PG audit writer 写入 `defect.audit_events`（事件类型、actor、tenant、Project、目标、payload、时间）并与业务事实同事务提交（`pg_service.rs:991`）。
- [x] B.1.2 PG outbox writer 写入 `defect.outbox` envelope；迁移已有 envelope 列和序列约束（`pg_service.rs:1028`；migration §Outbox）。投递 consumer / 恢复仍单独验收。
- [x] B.1.3 `NoopAuditPort` / `NoopOutboxPort` 只留在内存测试实现；生产路由不回退到内存实现，缺 PG 时 503 fail-closed。

### B.2 事务内幂等与回执
- [x] B.2.1 同 actor/tenant/key 通过事务 advisory lock 去重；同键避免重复写入（pg_service.rs）。同键异请求比较 request digest 的源码路径与单测已集成，PG 验收仍见 WBS-CA-03。
- [x] B.2.2 已集成命令类型、目标 defect ID 与规范化命令字段生成 SHA-256 摘要；同 key 不同摘要拒绝；命中时从 typed response_body 反序列化原始回执，不依赖不存在的 defect_id 列。当前 dev 定向测试 19 unit + 18 lifecycle passed，4 PG ignored；真实 PG replay/changed-command 验收仍 NOT_RUN。旧活跃回执（最长 24 小时）可能保存结果派生摘要，新算法下相同命令可能在旧行过期前返回 409；目标 DB 是否有旧行未知，部署前调查兼容/滚动策略，不预设迁移。
- [x] B.2.3 并发修改：读取行时 `FOR UPDATE`；缺失版本在幂等查询前返回 `Conflict`，非回执重放路径按当前生命周期版本 CAS（`pg_service.rs`）；PG 并发行为仍待 A.3.3 验收。
- [ ] B.2.4 跨 tenant/Project 的拒绝分支已有源码；但 `actor_from_session` 使用已验签 `AuthUser` claims，当前撤权后是否即时失效取决于身份 middleware/issuer 的实时性，本轮没有运行证据。验收时覆盖撤权后的下一次写入，且不得用旧 claims 静默放行；Lane/Worktree owner 关联另见 WBS-CA-01。
- [x] B.2.5 跨租户/跨 Project 拒绝测试通过（领域层测试覆盖；PG 层未跑）

---

## Phase C — `defects.rs` 路由接入 `star-api-rest`

### C.1 路由与授权
- [x] C.1.1 `routes/defects.rs` 注册 create/get/list/transition/submit_verification/list_verifications 六个端点；生产 `router()` 挂载已验证 JWT middleware。
- [x] C.1.2 会话身份来自 `VerifiedDefectActor` 中间件注入的 `AuthUser`；缺 extension 返回 401，不读取 header 兜底、不生成随机身份。G-15 代码侧关闭；认证当前性仍需真实会话环境验收。
- [x] C.1.3 缺陷 REST 没有暴露 CLI/sessionId 执行端点；生产 PG pool 缺失或无法构造时返回 `STORAGE_UNAVAILABLE` 503 并提供配置原因，不回退到 InMemory（`routes/defects.rs:71-78, 217-254`）。若后续增加 sessionId 执行能力，必须新增授权与失效验收。

### C.2 契约验证
- [ ] C.2.1 `crates/star-api-rest/tests/defect_endpoints.rs` 当前有 10 个以上的路由、401、分页、降级、错误码与 fail-closed 用例；本轮未运行，不能记为通过。旧版 `E0463` 结果只保留为历史记录，不作为当前结论；当前 `star-api-rest` 测试执行另受 `group_api/worktrees.rs` 未解析 `StatusCode` 编译错误阻塞（见当前执行门禁）。

---

## Phase D — 前端缺陷页面完善（P0-3）

### D.1 新建与详情
- [x] D.1.1 缺陷页创建窗口传入并锁定 `defaultKind="bug"`；`WorkItemDetailDrawer` 消费 `defaultKind` / `lockKind`。源码与 `page.test.tsx` 用例存在；本轮未执行 Vitest。
- [x] D.1.2 缺陷创建调用 `POST /api/v1/defects`，用 owner 响应更新列表；失败时明确展示原因，不静默写入本地 store。源码与成功/失败用例存在；本轮未执行 Vitest。
- [x] D.1.3 详情扩展字段来自缺陷 REST 读模型；`latest_verification` 是验证结论来源；缺字段显示“未接入”，显式 `null` 显示“未填写”，不从看板 `done` 推断已验证。源码与三态用例存在；真实后端响应映射与端到端行为未验收。

### D.2 上下文与多 Worktree
- [x] D.2.1 保留 Project/Lane/Worktree/Branch 上下文；四级树选择联动过滤（`defect/page.tsx` 读 `navStore.selectedLaneId`/`selectedWorktreeId`/`selectedProjectId`）
- [x] D.2.2 多 Worktree 部分失败在 UI 显示失败 Worktree、范围与原因，局部结果不冒充完整集合；源码及 `page.test.tsx` 有断言。G-17 代码侧关闭；本轮未执行 Vitest。

### D.3 权限与异常场景
- [ ] D.3.1 覆盖：无 Worktree 的 Lane、两个 Project、同名 Branch、不同权限用户、切换上下文、迟到响应、401/403、草稿恢复 —— **未完成**：无对应测试
- [ ] D.3.2 未授权/未接入时创建/移动按钮禁用并说明原因 —— **未完成**：当前无诚实三态实现；验证状态仍由 `status==="done"` 反推“已验证”。缺口 **G-14**

---

## Phase E — 剩余模块整合（P1）

### E.1 Lane/看板收敛
- [ ] E.1.1 Lane Backlog、Sprint、独立看板入口收敛，保留原有深链、看板列、拖动、Sprint 与任务详情能力
- [ ] E.1.2 统一授权范围和写入路径（与缺陷模块共享同一 WorkItem ID/状态规则）

### E.2 任务详情
- [ ] E.2.1 任务详情接通已授权的 CLI、Agent、取消/恢复、独立验证
- [ ] E.2.2 空 sessionId 路径核对，依赖缺失时保持禁用并说明原因

### E.3 统一统计口径
- [ ] E.3.1 任务列表、日历、时间线、燃尽图、BI 统一范围与统计口径
- [ ] E.3.2 用不同 Project/Lane/Worktree 和未绑定任务核对列表、计数与钻取

### E.4 AI 更新与授权通知
- [ ] E.4.1 接通 AI 更新与授权通知事件；验证断线补缺、重复投递、慢消费者、权限撤销
- [ ] E.4.2 核对 Team 的 Runtime/Daemon 和 Worker/Router 管理操作是否真实接入

### E.5 Lane 插件页深链
- [x] E.5.1 修复 Lane 插件页 `/settings?tab=integrations` 落到 MCP 页的问题（`LEGACY_TAB_MAP` 已映射 `integrations -> plugins`、`permissions -> permission`、`members -> identity`、`workspace -> tenant`；v1.4 记录了 Vitest 证据）。
- [ ] E.5.2 Hooks 保持"高级设置"；验证插件及策略深链

---

## Phase F — 测试与交付

### F.1 domain-defect 测试（当前 dev@4f8cc2c8；19 unit + 18 lifecycle passed / 4 PG ignored）
- [x] F.1.1 跨 tenant/Project 拒绝
- [x] F.1.2 任意状态跳转拒绝（返回具体原因）
- [x] F.1.3 首次提交修复版本（fix_version 字段）
- [x] F.1.4 当前源码按实际 `fixer_id` 校验验证独立性并要求 `fix_version` 匹配；源码/测试存在，目标 PostgreSQL 行为仍待验收。旧报告者比较逻辑只保留在历史快照。
- [x] F.1.5 版本 CAS：缺失、过期、匹配及超出 PG `i32` 范围（4 项单元测试；目标 PG 测试未运行）
- [x] F.1.6 当前代码按规范化命令摘要区分同 key 不同命令，并从已保存的 typed response_body 回放原回执；定向单测通过，PostgreSQL 回放验收仍 NOT_RUN。旧活跃回执可能保留旧摘要并在到期前造成 409，目标 DB 是否有该类行未知。

### F.2 前端与 Rust 检查
- [x] F.2.1 全量 Vitest 历史记录：170 文件 / 1535 用例通过（`dev@b1db1c99`）；该结果不是当前 `dev@233734cc` 的运行证明，缺陷页和设置深链定向重跑仍待执行。
- [ ] F.2.2 使用真实 NEMA WASM 路径单独验证 —— 未执行
- [ ] F.2.3 Rust 定向门：dev@4f8cc2c8 的 cargo test -p domain-defect --all-targets -j 4 通过（19 unit + 18 lifecycle；4 PG 用例因未设置 STAR_DEFECT_TEST_DATABASE_URL 而 ignored）。rustfmt 对 pg_service.rs 的通过证据来自祖先候选 744b5b63；全包 fmt、clippy -D warnings 与 REST 编译阻塞最后在旧基线检查，须在当前 dev 复跑后更新。PG/Neon、REST 契约和浏览器验收仍未完成。

### F.3 浏览器端到端验收
- [ ] F.3.1 真实授权与持久化环境完成一条：缺陷创建 → 修复 → 独立验证 → 关闭
- [ ] F.3.2 记录提交、环境、命令和证据

### F.4 设计文档逐项标记
- [x] F.4.1 已同步 SRS/BD/DD 与本 WBS 的当前 FR→源码→测试→验收状态；CA-01～05 逐项保留 OPEN/PARTIAL/COMPLETE 边界。历史快照保留日期标记；AC-DI-01～08 仍 NOT_RUN，目标环境与发布门未改变。
- [x] F.4.2 形成 v1.7 当前阶段快照，按 dev@4f8cc2c8 记录 19+18 项通过、4 项 PG ignored、格式/clippy/REST 阻塞及目标 PG/Neon、浏览器 E2E 和发布门未验收；历史报告继续按其当时证据保留。

### F.5 缺口总表（历史快照：2026-11-25；共 26 项，不作为当前执行状态）

| # | 缺口 | 阻塞的阶段 | 状态（2026-11-25 代码核验） |
|---|------|-----------|------|
| G-1 | 外部问题系统导入或双向同步 | — | ⬜ 本期不做（非缺陷） |
| G-2 | 真实 AI provider 接入 | — | ⬜ 本仓不涉（非缺陷） |
| G-3 | 真实持久化（PG writer/API） | A | ✅ 闭合（G-11/G-15/G-16 均闭合） |
| G-4 | 工作流策略版本化 UI 配置 | E | ⬜ 仍未做（需先定策略模型） |
| G-5 | 桌面/窄屏/缩放/键盘/屏幕阅读器验收 | F | 🟡 部分（前端测试到位，辅助技术实测未做） |
| G-6 | Tab 感知跳转消费逻辑 | E | ✅ 闭合（GuardedLink + ShortcutButtons 渲染位） |
| G-7 | AI 数据出站与模型 profile | E | ⬜ 仍未做（依赖 G-2） |
| G-8 | 审计/Outbox 投递端（消费者） | B | ✅ 闭合（PgDefectInboxStore + OutboxRelay + worker） |
| G-9 | Lane Backlog / Sprint / 独立看板入口收敛 | E | 🟡 部分（Sprint Backlog 已走 owner；Lane Backlog 未） |
| G-10 | 缺陷扩展字段与验证结论的真实来源 | D | ✅ 闭合（随 G-14） |
| G-11 | 六表物理迁移 + RLS + 审计触发器 | A | ✅ 闭合（15 表全 RLS + 触发器） |
| G-12 | `defect.outbox` 增补 envelope 物理列 | B | ✅ 闭合（envelope 全列 + 唯一约束） |
| G-13 | 缺陷新建统一走 owner 写入路径 | D | ✅ 闭合（onCreate + POST /defects + kind 锁定） |
| G-14 | 扩展字段与验证状态接真实来源 | D | ✅ 闭合（latest_verification + 三态渲染） |
| G-15 | REST 路由使用真实会话身份 | C | ✅ 闭合（VerifiedDefectActor fail-closed 401） |
| G-16 | `DefectService` 注入真实 `PgPool` | A/C | ✅ 闭合（connect_lazy + 显式降级标注） |
| G-17 | 多 Worktree 部分失败显式化 | D | ✅ 闭合（逐 worktree 结果可见） |
| G-18 | 错误码 → HTTP 状态码映射 | C | ✅ 闭合（5 码 403/409/422 + 契约测试） |
| G-19 | `fix_version` 同语句原子写 | B | ✅ 闭合（单条 UPDATE） |
| G-20 | 验证独立性按实际修复者 | B | ✅ 闭合（fixer_id 字段 + 判据切换） |
| G-21 | 缺陷域自有 4 表缺 DDL | A | ✅ 闭合（field_values/relations/comments/drafts） |
| G-22 | `defect_status_event` 独立表 | A | ✅ 闭合（status_events 独立建表） |
| G-23 | 5 张外部 owner 表协作契约 | E | ⬜ 仍未做（需外部 owner 确认） |
| G-24 | W 类表 retention | D/E | ✅ 闭合（drafts.expires_at 7d + 1MiB CHECK） |
| G-25 | `transition` 绕过验证直接关闭 | B | ✅ 闭合（入口校验通过的独立验证） |
| G-26 | 字段可写性策略 + 枚举映射测试 | B/D | 🟡 部分（枚举映射 UT 9 项已补；可写性策略未实现） |

**闭合汇总**：✅ 完全闭合 18 项 · 🟡 部分闭合 3 项 · ⬜ 仍未做/非本期 5 项 = 26 项。
**闭合 ≠ 验收通过**：AC-DI-01～08 仍全部 `NOT_RUN`（真实 PG + 浏览器 E2E 未执行）。


### F.5.1 当前 dev 对账与剩余验收项（2026-12-04，dev@4f8cc2c8）

| ID | 当前状态 | 剩余工作与关闭条件 |
|---|---|---|
| G-11 / G-12 | **迁移/schema 代码侧子项关闭；DB 未验收** | migration 含 15 张表、15 张表均声明 ENABLE+FORCE RLS，并包含 envelope 与 append-only 触发器；幂等摘要/typed receipt 源码缺口已移至 WBS-CA-03（当前代码/UT 完成，PG 仍 PARTIAL）。在 disposable PostgreSQL 应用迁移并验证角色、RLS、触发器和 Outbox schema 后，才可关闭 PG 验收门。Neon/生产环境另需真实执行记录。 |
| G-13 / G-14 / G-17 | **代码侧关闭；UI 测试 NOT_RUN** | Bug 创建 owner 路径、字段三态、真实验证字段和多 Worktree 失败范围已有源码/测试用例；重跑缺陷页定向 Vitest 并完成浏览器验收。 |
| G-15 / G-16 / G-18 | **代码侧关闭；REST 测试 NOT_RUN** | JWT 注入身份、PG pool 注入、缺存储 503 与 HTTP 错误映射已有源码/测试用例；修复当前 `star-api-rest` 编译阻塞后运行端点契约测试，再以真实会话和 PG 环境验收。 |
| G-23 | **OPEN / 等待外部 owner 契约** | 明确 5 张外部 owner 表的版本化读写 API、授权、revision、Outbox/回执与恢复边界；在各 owner 可用测试环境完成调用/撤权/重放验收，不跨 owner 直接写表。 |
| G-26 | **PARTIAL** | 9 项 enum 映射用例已有；补齐字段可写性策略、授权角色与正负测试，并同步 BD/DD。 |
| WBS-CA-01 | **OPEN** | 创建缺陷时，服务端必须从当前授权上下文确认 `lane_id` / `worktree_id` 属于该 Project 且 actor 可访问；拒绝请求体伪造的跨租户、跨 Project 或无权绑定。若需跨 owner 查询，使用版本化 owner API。增加合法、缺失、跨域和撤权用例。 |
| WBS-CA-02 | **PARTIAL：代码与单测完成；PG 集成未运行** | 缺失 expected_version 在幂等回执查询前返回可恢复 Conflict；非回执重放路径比较当前生命周期版本并拒绝超出 PostgreSQL i32 范围。4 项 CAS 单测已通过；dev@4f8cc2c8 定向结果为 19 unit + 18 lifecycle passed、4 PG ignored；disposable PostgreSQL 并发/持久化验收仍 NOT_RUN。 |
| WBS-CA-03 | **PARTIAL** | 请求摘要比较、完整 typed receipt replay、schema 兼容及重放授权后续修正已集成于 dev@4f8cc2c8；当前 19 个单测与 18 个生命周期测试通过，4 个 PG 测试 ignored。migration/PG 未执行，changed-command、持久回执和授权环境验收仍 NOT_RUN。旧活跃回执最长 24 小时可能使用结果派生摘要；新摘要可能令相同重试在旧行过期前返回 409。目标 DB 是否有旧行未知，需调查兼容/滚动策略，不预设迁移。 |
| WBS-CA-04 | **COMPLETE（文档工作）** | SRS v1.6 / BD v1.8 / DD v1.7 与本 WBS v1.7 已同步当前源码、测试证据及 AC 状态；历史快照已标日期。此状态不关闭 CA-01/02/03/05，也不改变目标 PG/Neon、REST、浏览器 E2E、生产和发布门的 NOT_RUN/NO-GO。 |
| WBS-CA-05 | **OPEN** | 当前请求 middleware 验 JWT 签名、subject/tenant 与可选 DeviceBinding；不会从 Project owner 刷新 memberships。`actor_from_session` 将已验签 claims 中 roles/projects 复制到 ActorContext；未找到可复用的版本化 Project 授权 currentness owner API。Group API Lane 辅助和成员列表直接查询 `permission.project_role_binding`，不构成 owner 契约。仍需实现并验收撤权后下一请求按当前 owner 事实拒绝。 |
| AC-DI-01～08 | **NOT_RUN** | 使用 disposable PostgreSQL 应用 migration，执行领域/REST PG 用例，再在真实授权会话与真实持久化环境跑缺陷创建→修复→独立验证→关闭，并记录 SHA、环境、命令与结果。浏览器 E2E 未通过前不得标为验收完成。 |
| G-4 / G-5 / G-9 与 E.1～E.4 / E.5.2 | **OPEN / PARTIAL** | 版本化工作流策略与 UI、辅助技术/窄屏实测、Lane Backlog/Sprint 入口与统一写入、CLI/Agent/取消恢复/独立验证闭环、统计口径、授权通知/慢消费者恢复、Hooks/策略深链按各自 AC 分拆验收；不把预览常量或静态入口计为完成。 |


### F.6 发布门禁
- [ ] F.6.1 Vercel 生产分支（旧域名 `starcanvas.vercel.app`）构建通过并载入最新代码
- [ ] F.6.2 稳定版在所需门禁通过前维持 NO-GO
- [ ] F.6.3 所有本期范围内缺口及 WBS-CA-01～05 关闭并留证；明确标记非本期项和外部 owner 依赖，不得把未运行项改写成“已关闭”。

---

## 当前执行指令

按依赖顺序继续推进，且每个阶段分别记录代码实现、测试执行和目标环境验收：

1. 继续补齐 **WBS-CA-01 / WBS-CA-05** 的 owner 绑定与授权 currentness；WBS-CA-02/03 的代码和单测已完成，仍需在 disposable PostgreSQL 验证 CAS、幂等回执和同键不同命令，并调查旧回执兼容风险。
2. 清理已记录的全包 fmt/clippy 债务并修复 `star-api-rest` 编译阻塞后，运行 REST 契约及 Vitest D.1/D.2/E.5.1 定向验收。
3. 在 disposable PostgreSQL 应用当前 migration，执行 RLS/审计/Outbox/幂等 PG 测试；记录具体数据库版本、角色和命令。该项不代替 Neon 运行证明。
4. **WBS-CA-04 文档对账已完成**；后续在真实授权 + PG 环境运行浏览器 E2E，覆盖创建→修复→独立验证→关闭及 401/403/撤权/结果未知恢复。
5. 按 E 阶段工作项闭合外部 owner、Lane/BI/CLI/Agent/通知/插件深链；稳定版持续 NO-GO，直到稳定发布 WBS 的每项门禁都有实际证据。

严格按 `git add -- <显式文件列表>` 提交，不整体暂存或清理用户工作树改动（`snapshot.test.ts.snap` 修改与 `鍏朵腑` 等保留不动）。
稳定版在所需门禁通过前维持 **NO-GO**。

---

## 修订历史

| 日期 | 版本 | 内容 |
|------|------|------|
| 2026-11-23 | v1.0 | 建立缺陷管理模块交付工作分解结构：Phase A～F、依赖顺序、验收标准与门禁。 |
| 2026-11-24 | v1.1 | 按物理事实复核重标各阶段状态，新增缺口 G-11～G-20 与发布门禁。 |
| 2026-11-24 | v1.2 | 设计文档 IPA 模板对齐后同步：新增缺口 G-21～G-26（4 表缺 DDL / 状态事件表 / 外部 owner 契约 / W 类 retention / closed 前置校验 / 字段可写性策略）；头部登记 SRS v1.4 / BD v1.6 / DD v1.5 版本口径。稳定版维持 NO-GO。 |
| 2026-11-25 | v1.3 | 缺口补缺执行后同步：F.5 缺口总表按代码核验重写（18 完全闭合 / 3 部分闭合 / 5 仍未做或非本期）；Phase A/B/C/D 状态按闭合结果更新；头部登记 SRS v1.5 / BD v1.7 / DD v1.6 版本口径。AC-DI-01～08 维持 NOT_RUN，稳定版维持 NO-GO。 |
| 2026-12-02 | v1.4 | 闭合 E.5.1（`/settings?tab=integrations` 及重定向 `?tab=permissions|members|workspace` 映射与 Vitest 验证）；同步 `sandboxd --all-targets` 测试债务修复说明；F.2.2/F.2.3/F.6 稳定版仍维持 NO-GO / Open。 |
| 2026-12-03 | v1.5 | 按 `dev@233734cc` 重核 Phase A～F：纠正已存在的 defect migration、PG service/REST/JWT 与前端实现状态；保留真实 PG、Neon、当前测试执行、浏览器 E2E 和发布门禁未验收结论；将幂等摘要/回执、Lane/Worktree 绑定、必需 CAS、撤权当前性与 SRS/BD/DD 同步拆为 WBS-CA-01～05。 |
| 2026-12-04 | v1.6 | 按 `dev@744b5b63` 复核本轮 CAS 改动与定向证据：缺失版本在幂等查询前拒绝，当前/过期/范围溢出由安全转换校验；新增 4 项单测，领域 all-targets 35 passed、4 个 PG 用例保持 ignored；同步记录 fmt/clippy/REST 阻塞及真实 PG、E2E、发布门未验收。 |
| 2026-12-04 | v1.7 | 按 dev@4f8cc2c8 同步 SRS v1.6 / BD v1.8 / DD v1.7；CA-03 的 request digest、typed receipt replay 与授权后续修正已集成，19+18 定向测试通过、4 个 PG 用例 ignored，CA-03 仍 PARTIAL；保留旧活跃回执 24 小时摘要兼容风险及目标 PG/Neon、AC 和发布门未验收状态。 |
