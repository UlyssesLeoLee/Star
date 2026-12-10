# Star 要件定义总索引

> 整理日期：2026-12-04（缺陷专题入口同步；其余全局对账范围不变）。本文组织入口和冲突裁决，不代表实现或验收通过。主需求为 [统合需求](../requirements.md)；各专题下的需求 ID、版本、设计、测试和证据仍以专题原文为准。

## 使用规则

1. 现行产品与安全边界以仓库 [AGENTS.md](../../AGENTS.md) 及统合需求为准；专题中的 2026-11-24「现行适用说明」覆盖其冲突旧条款。各文件的历史修订、原型描述和旧测试应保留为当时证据，不倒推为当前实现。
2. 产品导航为 Project → Lane → Worktree → Branch。Lane 可独立于远端 Branch 管理；内部 Run 标识和授权契约在兼容迁移前仍有效。选择 Worktree 后进入 Lane 应用；任务是 Branch 子项，在 Backlog 可关闭子窗口中打开，CLI 绑定获授权 Worktree。
3. Project owner 管理成员授权与 0..N Repository 关联；默认项只用于排序/预选。读取、写入、订阅和恢复以当前授权为前提；Repository 解绑须完成跨 owner 迁移和回执，不得以 UI 快照代替授权事实。
4. 安全关键 Hook 由 Rust 原生执行并 fail closed；Agent/CLI 需受控执行、版本化 profile、预算、隔离、取消恢复、独立验证及证据回写。Schedule 固定 run-as 并在每次触发/重试/恢复时复验；Project 与 Host/cluster 分属不同 owner 预留容量。缺失依赖时保持执行关闭。
5. 协作以 owner revision/CAS、事务事实和 Outbox 推送为基础；完整语义重叠草稿立即形成冲突并保留双方，显式解决。连接后不得依赖固定轮询；首次加载、重连及 gap 可用游标恢复。提交后的冲突通知及首个有界差异页 p99 ≤ 1 秒是目标，不能当成已测结果。
6. 缺陷、任务和看板共享授权任务事实；BI、导出、分享、缓存和下钻均受当前资源授权约束。Mock、seed、dry-run、单项测试和浏览器预览只证明各自范围。生产完成须有可追溯的需求 ID、设计、测试、环境、结果和未关闭项；未运行标记为 NOT_RUN/OPEN，而非通过。
7. 需求变更应同步对应基本设计、详细设计、测试及 WBS；本文整理未逐份完成这些下游对账，也未重跑产品、目标环境或性能验收。关联设计的旧实现方案与本文冲突时不得作为放行依据，须在实现前单独修订并验证。

## 专题索引

| 领域 | 要件 | 重点与状态解释 |
|---|---|---|
| 任务、缺陷与工作流 | [看板与 Sprint](SRS-KANBAN-001.md) · [智能缺陷 SRS v1.6](SRS-DEFECT-INTELLIGENCE-001.md) · [任务生命周期](SRS-MULTICA-TASK-001.md) · [工作流模板](SRS-WORKFLOW-TEMPLATE-001.md) | 共用授权任务事实；缺陷当前对账见 [WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md)：CA-01/05 OPEN、CA-02/03 PARTIAL、CA-04 文档 COMPLETE；4 个 PG 用例 ignored，AC-DI-01～08 NOT_RUN。 |
| 画布和协作 | [Canvas 总册](SRS-CANVAS-001.md) · [Canvas Agent](SRS-CANVAS-AGENT-001.md) · [Canvas Workflow](SRS-CANVAS-WORKFLOW-001.md) · [Canvas 游戏化](SRS-CANVAS-GAMIFY-001.md) · [Worktree Canvas](SRS-WORKTREE-CANVAS-001.md) | Lane 画布与 Project 级汇总是不同资源；协作和授权边界参见各专题当前条款。 |
| Agent 与执行 | [Agent Runtime 与核心要件](SRS-STAR-AGENT-RUNTIME-001.md) · [Runtime 探测](SRS-MULTICA-RUNTIME-001.md) · [Agent 关系](SRS-AGENT-RELATIONSHIP-001.md) · [Agent 视图](SRS-AGENT-VIEW-001.md) · [Skill](SRS-MULTICA-SKILL-001.md) · [会话恢复](SRS-MULTICA-POISON-001.md) · [设计借鉴](SRS-PI-BORROW-001.md) · [CLI](SRS-STAR-CLI-001.md) | [Agent 核心基本设计](../basic-design/BD-AGENT-CORE-001.md)统一编排、工具、流、子 Agent、提问和用量；执行、恢复、独立验证仍需各自验收。 |
| 自动化、安全与隔离 | [Schedule API](SRS-AUTOMATION-SCHEDULE-API-001.md) · [Autopilot](SRS-MULTICA-AUTOPILOT-001.md) · [Hook](SRS-MULTICA-HOOK-001.md) · [工具调用守卫](SRS-PRE-TOOL-USE-GUARD-001.md) · [Sandbox 界面](SRS-SANDBOX-001.md) · [Sandbox 隔离](SRS-SANDBOX-002.md) · [载荷安全](SRS-W16-PAYLOAD-SECURITY-001.md) | 原生安全门不可降级；run-as、owner 事务及独立 sandbox 均须分别验证。 |
| 身份、登录与多租户 | [Google 登录、多租户与成员授权 v0.2](SRS-GOOGLE-TENANT-AUTH-001.md) | 首次 Google 登录创建个人租户；team tenant 显式创建、成员仅邀请加入；邮箱不是身份主键/角色来源，tenant membership 不替代 Project owner 授权。Phase 11 Rust/PG/frontend 切片与 verifier tests 6/6 已集成；Google JWT 只有 Worktree scopes，Project 列表需 `project:read`；canonical Project owner currentness API 未接通。AC-GTA-01..13、目标 DB/RLS/grants、OAuth/browser 仍 OPEN/NOT_RUN。 |
| 记忆与上下文 | [记忆范围与生命周期 v0.4](SRS-MEMORY-MANAGEMENT-001.md) · [聊天撤回与上下文](SRS-CHAT-CONTEXT-CONTROL-001.md) · [Agent Runtime](SRS-STAR-AGENT-RUNTIME-001.md#13-ecs-component-memoryref-req-ecs-005) | 六类持久 scope 与五类 kind 分离；Run owner 固定 Memory snapshot。user-global 逻辑 scope 按 actor，物理 RLS anchor 为 Identity owner 的不可变 personal/home tenant；Phase 10.7.2 已授权且 PARTIAL：contract 10/10、anchor focused tests 7/7、adapter all-targets 42 unit + 1 non-DB integration passed/9 DB ignored。trusted owner authorization/storage、migration apply、RLS/grants、Runtime/UI 与 AC-MM-01..08 仍 OPEN/NOT_RUN。 |
| 管理与可视化 | [设置](SRS-SETTINGS-001.md) · [收件箱](SRS-INBOX-001.md) · [聊天撤回与上下文](SRS-CHAT-CONTEXT-CONTROL-001.md) · [分析](SRS-ANALYTICS-001.md) · [图表与报告](charts-and-reports.md) · [原型生成](SRS-PROTOTYPE-001.md) · [NEMA](SRS-NEMA-001.md) | 设置、授权可见范围和历史原型与真实数据接入分开验收；聊天撤回与上下文失效分别留证。 |
| 个人配置与存储 | [指令配置](SRS-INSTRUCTION-PROFILE-001.md) · [记忆模块](SRS-MEMORY-MODULE-001.md) · [存储位置](SRS-STORAGE-LOCATION-001.md) | 三者当前只保存在浏览器本地（localStorage），并提供校验与预览；执行注入、真实读写、服务端同步和云盘授权均未接入，验收状态以各专题 §8/§9 为准。 |
| 基础设施和部署 | [Repository 边界](SRS-WLD1-REPOSITORY-BOUNDARY-001.md) · [运维控制台](SRS-OPS-CONSOLE-001.md) · [运维服务](SRS-STAR-OPS-001.md) · [Vercel 部署](SRS-STAR-VERCEL-DEPLOY-001.md) | Project/Repository 生命周期、可信 Host Manager、cluster 身份、容量与部署证据分别验收。 |
| 历史专题 | [旧 Canvas](SRS-STAR-CANVAS-001.md) · [已退役 Canvas 游戏](SRS-STAR-CANVAS-GAME-001.md) | 保留各文件已有 SUPERSEDED/退役标记，不作为现行功能完成证明。 |

## 目录外专题与相关设计

以下架构专题含独立要件，仍须按其具体状态使用；与上面的现行边界冲突时以统合需求和本索引为准，不能因列入索引推定其实现已验收：

- [LangGraph](../architecture/2026-09-03-langgraph/01-requirements.md)、[Agent 关系图](../architecture/2026-09-03-arg/01-requirements.md)、[Worktree 图](../architecture/2026-09-03-treesitter-worktree-graph/01-requirements.md)。
- [子任务绑定](../architecture/2026-09-09-subtask-binding/01-requirements.md)、[排他与幂等](../architecture/2026-09-07-exclusion-idempotency/01-requirements.md)、[文件与会话管理](../architecture/file-session-management/01-requirements.md)。
- [基本设计总册](../basic-design.md)、[专题基本设计](../basic-design/)、[详细设计](../detailed-design/)、[测试设计](../test-design.md) 与 [文档导航](../INDEX.md)。

其中 File-Based Session Management 仍为未裁决提案，不得作为实施授权；具体归属和存储边界待设计审查。`docs/architecture/2026-08-26-upgrade/spec/` 下的性能与运维需求属于该升级包，应结合其自身版本及适用范围引用；不能把专题索引当作对该包逐条复核的证明。

## 待完成的跨文档对账

| 优先级 | 待办 | 完成条件 |
|---|---|---|
| P0 | 将任务、缺陷、工作流模板的 FR/AC 与 owner API、授权、列身份和冲突解决设计逐项关联 | 每条有稳定 ID、设计位置、测试及目标环境结果；未接入的条目保持 OPEN/NOT_RUN。 |
| P0 | 对账 Hook、工具调用守卫、Sandbox 和 Schedule 的基本/详细设计 | 不存在可绕过的 fail-open、自动重放或跨 owner 事务；故障注入与恢复验收分别留证。 |
| P0 | 对账导航、Worktree/Branch 绑定、Canvas 与任务卡入口 | 需求、基本设计、详细设计、前端和 CLI 使用同一 Lane 边界；内部 Run 兼容迁移明确记录。 |
| P1 | 核查 Agent、Skill、插件、BI、Inbox 和图表的授权、预算、缓存及撤权行为 | 按资源和 actor 建立正反用例，区分真实事实、历史原型和未接入视图。 |
| P1 | 统一其余专题的修订履历、需求 ID 与设计/测试追踪 | 逐份核对引用、版本和旧冲突条款，补全责任、证据、未决项与状态，不改写历史验收。 |
| P2 | 复核目录外升级包、架构专题及历史资料的适用关系 | 确定保留、替代或继续评审的边界；保留归档文档原始证据。 |

`docs/INDEX.md` 已标注为 archive 的报告、评审、PoC 和移动原型是历史资料；本次不改写其历史结论。专题文件的逐项旧状态以及基本设计、详细设计、验收矩阵仍需继续按需求 ID 对账，不能将此索引等同于全量下游同步完成。
