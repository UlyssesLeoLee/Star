# 详细设计索引

> 更新：2026-12-04；索引快照基线：`dev@e3204e55`。各专题的源码/测试证据 SHA 按行记录；设计、源码实现、测试执行和目标环境验收是不同证据层级。

| 主题 | 要件定义 | 基本设计 | 详细设计 | 测试设计 | WBS / 当前状态 |
|---|---|---|---|---|---|
| 智能缺陷管理 | [SRS v1.6](../requirements/SRS-DEFECT-INTELLIGENCE-001.md) | [BD v1.8](../basic-design/BD-DEFECT-INTELLIGENCE-001.md) | [DD v1.7](DD-DEFECT-INTELLIGENCE-001.md) | 专题测试设计见 DD §6 | [WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md)；源码/定向测试证据 dev@4f8cc2c8：CA-01/05 OPEN、CA-02/03 PARTIAL、CA-04 文档工作 COMPLETE；19 个单元与 18 个生命周期测试通过，4 个 PostgreSQL 用例 ignored；AC-DI-01～08 NOT_RUN |
| 记忆范围与生命周期 | [SRS v0.4](../requirements/SRS-MEMORY-MANAGEMENT-001.md) | [BD v0.6](../basic-design/BD-MEMORY-MANAGEMENT-001.md) | [DD v0.4](DD-MEMORY-MANAGEMENT-001.md) | [TD v0.3](../test-design/TD-MEMORY-MANAGEMENT-001.md) | [Lane Workspace WBS v1.22](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md) Phase 10：10.7.1 设计复核完成、10.7.2 已授权且 PARTIAL；actor-global scope 使用 immutable home-tenant RLS anchor。contract tests 10/10；Identity anchor tests 7/7，adapter checks 通过（9 DB tests ignored）。Cargo.lock、trusted Memory Owner authorization/storage/RLS/KMS/profile/Runtime/UI 与 AC-MM-01..08 仍 OPEN/NOT_RUN |
| Google 登录、多租户与成员授权 | [SRS v0.2](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md) | [BD v0.2](../basic-design/BD-GOOGLE-TENANT-AUTH-001.md) | [DD v0.2](DD-GOOGLE-TENANT-AUTH-001.md) | [TD v0.2](../test-design/TD-GOOGLE-TENANT-AUTH-001.md) | [Lane Workspace WBS v1.22](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md) Phase 11 Rust/PG/frontend code slice compiled; Google verifier tests 6/6. Project owner currentness API is missing; DB/RLS/grants, OAuth/browser/integration and AC-GTA-01..13 remain OPEN/NOT_RUN |

## 缺陷管理验收边界

缺陷源码与定向测试证据仍以 dev@4f8cc2c8 为准；CA-03 的 schema 兼容、request digest、typed response replay 与重放授权修正已集成，4 个 PG 用例仍 ignored。旧活跃回执最长 24 小时可能保留结果派生摘要，目标数据库是否存在此类记录未知；需调查兼容/滚动策略，不预设迁移。migration 文件声明的 15 张表及 RLS 尚未在目标 PostgreSQL/Neon 执行；REST contract、浏览器 E2E、生产和稳定发布仍为 NOT_RUN/NO-GO。

## Memory Phase 10 验收边界

Phase 10 的 SRS/BD/DD/TD 设计产物及独立复核已完成；用户已明确授权实施。`dev@dd938a23` 含 Memory versioned contract code slice，包级测试 9/9；隔离的 owner-storage lane 增加 actor-scope/home-anchor contract validation，包级测试 10/10，clippy/fmt/CGG 通过。另有独立 Identity owner anchor lane 的提交 `b995ae29`，尚未集成，且没有 anchor repository test 或目标 DB migration 证据。上述证据只证明合同代码和定向 Rust 门禁，不表示 durable Memory owner/storage、RLS、Runtime/UI 或完整功能验收已完成。Memory 路由源码证据基线为 `dev@e92ed619`（含 `437d700c`）：Memory CRUD 已从 legacy 与 production router assembly 排除，`production_router` 源码含 GET/POST 404 回归断言；断言执行仍 NOT_RUN，且该证据不覆盖 scoped durable Memory capability 或部署 ingress/proxy 安全。

Project/Task Card/Canvas/Lane/Worktree 等 canonical owner API 与 currentness receipts、Memory Owner 持久化 schema/index/RLS、profile/KMS、Runtime snapshot 和 UI 接线仍 OPEN；目标 PostgreSQL/Neon、REST、浏览器 E2E、性能与生产验收均未完成。AC-MM-01..08 保持 NOT_RUN，缺少 owner、授权或持久化证据时继续 fail closed。Phase 11 的已知阻断是 Project canonical owner current-authorization API 未接线；tenant membership/JWT snapshot 不得代替它，AC-GTA-01..13 与目标环境验收仍 OPEN/NOT_RUN。
